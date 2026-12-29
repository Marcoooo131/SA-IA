"""Coût de l'IA au back-office : chaque dépense comptée une fois, crédit restant estimé, refus du fournisseur, et rien de personnel."""
from datetime import date, datetime, timedelta, timezone

import asyncpg
import httpx
import pytest

from conftest import signup
from test_brain import _claude, ai  # noqa: F401
from test_crm import _sql, _staff
from test_lots import _pro
from venio.brain import adapters, router
from venio.brain.adapters import REFUSALS, Down, Refused
from venio.config import get_settings
from venio.modules import lots
from venio.modules.ai_costs import credit, pace_of
from venio.modules.pilotage import _today

API, BRAIN = "/api/crm/ia", "/api/assistant/brain"
FREE = "Combien j'ai de clients fidèles à Lyon"      # simple, mais hors des règles : part au modèle économique


async def said(pro, text: str) -> dict:
    r = await pro.post("/api/assistant/ask", json={"turns": [{"role": "user", "text": text}]})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(autouse=True)
async def clean(database):
    """Compteur de plateforme : commun à toute la base, vidé entre deux tests."""
    await _sql(database, "TRUNCATE ai_spend, pilot_setting")


async def _spend(database, days_ago: int, model: str, cost: float, n: int = 1, **more):
    at = {"last_ok_at": datetime.now(timezone.utc), **more}
    await _sql(database, "INSERT INTO ai_spend (day, model, questions, tokens_in, tokens_out, cost_usd, last_ok_at, last_refused_at) VALUES ($1, $2, $3, 1000, 100, $4, $5, $6)",
               _today() - timedelta(days=days_ago), model, n, cost, at["last_ok_at"], at.get("last_refused_at"))


async def test_each_question_is_counted_then_taken_from_the_credit(client_factory, database, ai):  # noqa: F811
    script, _ = ai
    boss, _, _ = await _staff(client_factory, database)
    out = (await boss.get(API)).json()
    assert out["ready"] and out["configured"] and out["cost_month_usd"] == 0 and out["per_question_usd"] is None and len(out["days"]) == 30      # rien de dépensé : rien d'inventé
    assert [(c["provider"], c["level"], c["left_usd"]) for c in out["credits"]] == [("claude", "inconnu", None), ("openai", "inconnu", None)]

    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = [_claude("Douze.", a=1_000_000, b=200_000)]       # 0,10 + 0,10 dollar
    assert (await said(pro, FREE))["text"] == "Douze."
    assert (await boss.get(API)).json()["cost_today_usd"] == pytest.approx(.2)

    # Le solde relevé maintenant contient déjà cette dépense : seule la suite est retirée.
    assert (await boss.put(API + "/solde", json={"provider": "claude", "usd": 5})).status_code == 200
    c = (await boss.get(API)).json()["credits"][0]
    assert (c["amount_usd"], c["left_usd"], c["level"], c["used_usd"]) == (5, 5, "ok", 0)
    await said(pro, FREE)
    out = (await boss.get(API)).json()
    assert out["credits"][0]["left_usd"] == pytest.approx(4.8) and out["cost_month_usd"] == pytest.approx(.4) and out["questions_month"] == 2 and out["per_question_usd"] == pytest.approx(.2)
    assert out["days"][-1] == {"day": _today().isoformat(), "cost_usd": pytest.approx(.4), "questions": 2}
    top = out["models"][0]
    assert (top["name"], top["provider"], top["questions"], top["tokens_in"], top["tokens_out"]) == ("claude-haiku-5-5", "Claude", 2, 2_000_000, 400_000)

    # Ce que les règles savent faire ne coûte rien et n'est pas compté.
    await said(pro, "Rappelle-moi demain à 9 h de commander du shampoing")
    assert (await pro.post("/api/assistant/quick", json={"key": "aujourdhui"})).status_code == 200
    assert (await boss.get(API)).json()["questions_month"] == 2
    # L'entreprise disparaît, la dépense reste.
    await _sql(database, "DELETE FROM assistant_log")
    assert (await boss.get(API)).json()["cost_month_usd"] == pytest.approx(.4)
    audit = await _sql(database, "SELECT data FROM staff_audit WHERE action = 'ia.balance' ORDER BY created_at DESC LIMIT 1", fetch=True)
    assert '"claude"' in str(audit[0]["data"])
    assert (await boss.put(API + "/solde", json={"provider": "claude", "usd": None})).status_code == 200
    assert (await boss.get(API)).json()["credits"][0]["level"] == "inconnu"


async def test_a_failed_attempt_costs_too(client_factory, database, ai):  # noqa: F811
    """Un modèle qui tombe après un premier échange a déjà consommé des jetons."""
    script, _ = ai
    boss, _, _ = await _staff(client_factory, database)
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = [_claude("", ("chercher_client", {"nom": "Zed"}), a=1_000_000, b=0), Down("réponse 529")]
    script["claude-sonnet-5-6"] = [_claude("Aucun.", a=1_000_000, b=0)]
    await said(pro, FREE)
    out = (await boss.get(API)).json()
    assert out["cost_month_usd"] == pytest.approx(2.1) and out["questions_month"] == 1 and out["failed_month"] == 1
    assert [m["name"] for m in out["models"][:2]] == ["claude-sonnet-5-6", "claude-haiku-5-5"]      # le plus cher d'abord


async def test_refused_for_lack_of_credit(client_factory, database, ai):  # noqa: F811
    script, _ = ai
    boss, _, _ = await _staff(client_factory, database)
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = script["claude-sonnet-5-6"] = [Refused("réponse 402", "credit")]
    r = await said(pro, FREE)
    assert "crédit" not in str(r).lower()                                            # l'entreprise a une réponse sans IA, pas nos comptes
    c = (await boss.get(API)).json()["credits"][0]
    assert c["level"] == "vide" and c["refusal"]["kind"] == "credit"
    await boss.put(API + "/solde", json={"provider": "claude", "usd": 10})            # rechargé et relevé
    c = (await boss.get(API)).json()["credits"][0]
    assert c["level"] == "ok" and c["refusal"] is None
    card = next(m for m in (await pro.get(BRAIN)).json()["models"] if m["name"] == "claude-haiku-5-5")
    assert card["note"] == "réponse 402"


async def test_a_key_without_a_workspace_is_named_until_an_answer_comes(client_factory, database, ai, monkeypatch, caplog):  # noqa: F811
    script, seen = ai
    boss, _, _ = await _staff(client_factory, database)
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = script["claude-sonnet-5-6"] = [Refused("réponse 400", "espace")]
    await boss.put(API + "/solde", json={"provider": "claude", "usd": 5})
    await said(pro, FREE)
    assert "réponse 400, espace" in caplog.text and "Lyon" not in caplog.text
    await boss.put(API + "/solde", json={"provider": "claude", "usd": 5})             # noter le solde ne répare pas une clé
    c = (await boss.get(API)).json()["credits"][0]
    assert (c["level"], c["refusal"]["kind"]) == ("ok", "espace") and "anthropic-workspace-id" not in seen[-1]["headers"]
    router._state.clear()
    monkeypatch.setattr(get_settings(), "ai_workspace_id", "wrkspc_essai")
    script["claude-haiku-5-5"] = [_claude("Douze.")]
    assert (await said(pro, FREE))["text"] == "Douze." and seen[-1]["headers"]["anthropic-workspace-id"] == "wrkspc_essai"
    assert (await boss.get(API)).json()["credits"][0]["refusal"] is None


NO_SPACE = "This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use."


@pytest.mark.parametrize("status,body,kind", [
    (402, {"type": "error", "error": {"type": "billing_error", "message": "x"}}, "credit"), (402, None, "credit"),
    (400, {"type": "error", "error": {"type": "invalid_request_error", "message": "You have reached your specified API usage limits."}}, "credit"),
    (400, {"type": "error", "error": {"type": "invalid_request_error", "message": "Your credit balance is too low."}}, "credit"),
    (429, {"type": "error", "error": {"type": "rate_limit_error", "message": "x", "details": {"error_code": "enforced_spend_limit_reached"}}}, "credit"),
    (429, {"error": {"type": "insufficient_quota", "code": "credit_balance_exhausted", "message": "x"}}, "credit"),
    (429, {"error": {"type": "insufficient_quota", "code": "project_spend_limit_exceeded", "message": "x"}}, "credit"),
    (400, {"type": "error", "error": {"type": "invalid_request_error", "message": NO_SPACE}}, "espace"),
    (401, {"type": "error", "error": {"type": "authentication_error", "message": "x"}}, "cle"), (403, None, "cle"), (404, None, "modele"),
    (400, {"type": "error", "error": {"type": "invalid_request_error", "message": "tools.3.input_schema: Nora est absente"}}, "demande"), (400, ["?"], "demande"),
    (429, {"error": {"type": "requests", "code": "rate_limit_exceeded", "message": "x"}}, None), (529, None, None), (500, None, None)])
async def test_why_a_provider_refuses(monkeypatch, status, body, kind):
    class Fixed(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            return httpx.Response(status, json=body) if body is not None else httpx.Response(status, text="panne")
    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **k: real(transport=Fixed()))
    with pytest.raises(Down) as e:
        await adapters._post("https://exemple.fr", {}, {})
    assert getattr(e.value, "kind", None) == kind and str(e.value) == f"réponse {status}" and (kind is None or kind in REFUSALS)
    assert getattr(e.value, "where", "") in ("", "tools.3.input_schema")              # l'endroit, jamais ce qui a été écrit


def test_credit_levels():
    now = datetime.now(timezone.utc)
    kept = {"usd": 10.0, "at": (now - timedelta(days=2)).isoformat(), "before": 3.0}
    look = lambda total, pace=None, no=None, ok=None: (lambda c: (c["level"], c["left_usd"], c["days_left"]))(credit(kept, total, pace, no and ("credit", no), ok))   # noqa: E731
    assert look(3) == ("ok", 10, None) and look(11) == ("bas", 2, None) and look(13) == ("vide", 0, None) and look(20) == ("vide", 0, None)
    assert look(5, pace=.5) == ("ok", 8, 16) and look(5, pace=2) == ("bas", 8, 4)
    assert look(5, no=now)[0] == "vide" and look(5, no=now - timedelta(hours=1), ok=now)[0] == "ok" and look(5, no=now - timedelta(days=3))[0] == "ok"
    assert credit(None, 5, None, None, None)["level"] == "inconnu" and credit(None, 5, None, ("credit", now), None)["level"] == "vide"
    c = credit(kept, 5, None, ("cle", now - timedelta(days=3)), None)
    assert c["level"] == "ok" and c["refusal"]["kind"] == "cle" and credit(kept, 5, None, ("cle", now - timedelta(hours=1)), now)["refusal"] is None


def test_pace_needs_three_days():
    d = date(2026, 12, 29)
    row = lambda ago, cost: {"day": d - timedelta(days=ago), "cost_usd": cost}   # noqa: E731
    assert pace_of([], d) is None and pace_of([row(0, 1), row(1, 1), row(2, 0)], d) is None
    assert pace_of([row(0, 1), row(1, 1), row(3, 2)], d) == pytest.approx(1)
    assert pace_of([row(40, 100), row(5, 7), row(0, 7)], d) == pytest.approx(1)      # deux semaines au plus


async def test_unknown_price_months_and_local_models(client_factory, database, monkeypatch):
    boss, _, _ = await _staff(client_factory, database)
    monkeypatch.setattr(get_settings(), "ai_api_key", "")
    out = (await boss.get(API)).json()
    assert out["configured"] is False and out["credits"] == [] and out["models"] == []
    await _spend(database, 0, "claude:claude-haiku-5-5", .5, 10)
    await _spend(database, 0, "local:llama", 0, 4)
    first = _today().replace(day=1)
    await _spend(database, (_today() - first).days + 1, "claude:claude-haiku-5-5", 1.25, 5)     # dernier jour du mois d'avant
    out = (await boss.get(API)).json()
    assert out["cost_month_usd"] == .5 and out["cost_previous_usd"] == 1.25 and out["questions_month"] == 14 and out["per_question_usd"] == .05
    assert {(m["name"], m["free"]) for m in out["models"]} == {("claude-haiku-5-5", False), ("llama", True)}
    assert [c["provider"] for c in out["credits"]] == ["claude"] and out["credits"][0]["configured"] is False


async def test_team_only_and_nobody_writes_the_counter(client_factory, database, monkeypatch):
    pro, viewer = client_factory(), (await _staff(client_factory, database, role="viewer"))[0]
    await signup(pro)
    support = (await _staff(client_factory, database, role="support"))[0]
    assert (await client_factory().get(API)).status_code == 401 and (await pro.get(API)).status_code == 403
    assert (await viewer.get(API)).status_code == 200
    for c in (pro, viewer, support):
        assert (await c.put(API + "/solde", json={"provider": "claude", "usd": 5})).status_code == 403
    boss = (await _staff(client_factory, database))[0]
    for bad in ({"provider": "claude", "usd": -1}, {"provider": "gemini", "usd": 1}, {"provider": "claude"}, {"provider": "claude", "usd": 1e9}):
        assert (await boss.put(API + "/solde", json=bad)).status_code == 422
    # En SQL direct, l'application ne lit rien sans être de l'équipe et ne peut rien écrire. Aucune colonne ne parle d'une entreprise ou d'une personne.
    await _spend(database, 0, "claude:x", 1)
    conn = await asyncpg.connect(database["app_url"].replace("postgresql+asyncpg://", "postgresql://"))
    try:
        assert await conn.fetch("SELECT * FROM ai_spend") == []
        for q in ("UPDATE ai_spend SET cost_usd = 0", "DELETE FROM ai_spend", "INSERT INTO ai_spend (day, model) VALUES (current_date, 'x')"):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await conn.execute(q)
    finally:
        await conn.close()
    cols = {r["column_name"] for r in await _sql(database, "SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_spend'", fetch=True)}
    assert not {c for c in cols if "tenant" in c or "user" in c or "question" == c}

    async def late(conn):
        return False
    monkeypatch.setattr(lots, "ready54", late)
    assert (await boss.get(API)).json() == {"ready": False}
    assert (await boss.put(API + "/solde", json={"provider": "claude", "usd": 5})).status_code == 503


async def test_a_restored_backup_does_not_count_twice(client_factory, database, ai):  # noqa: F811
    script, _ = ai
    boss, _, mail = await _staff(client_factory, database)
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = [_claude("Douze.", a=1_000_000, b=200_000)]
    await said(pro, FREE)
    await boss.put(API + "/solde", json={"provider": "claude", "usd": 5})
    await said(pro, FREE)
    label = (await _sql(database, "SELECT backup.take_snapshot(7) AS n", fetch=True))[0]["n"]
    await _sql(database, "SELECT backup.restore_snapshot($1)", label)
    assert (await boss.post("/api/auth/login", json={"email": mail, "password": "motdepasse-solide"})).status_code == 200      # la restauration ferme les sessions
    out = (await boss.get(API)).json()
    assert out["cost_month_usd"] == pytest.approx(.4) and out["questions_month"] == 2 and out["credits"][0]["left_usd"] == pytest.approx(4.8)


async def test_script_can_run_twice(database):
    from pathlib import Path
    sql = Path("venio/migrations/0054_cout_ia.sql").read_text()
    slug_tenant = (await _sql(database, "SELECT id FROM tenant LIMIT 1", fetch=True))[0]["id"]
    await _sql(database, "INSERT INTO assistant_log (tenant_id, model, cost_usd, tokens_in, outcome) VALUES ($1, 'claude:essai', 0.25, 10, 'ok')", slug_tenant)
    for _ in range(2):
        await _sql(database, sql)
    rows = await _sql(database, "SELECT questions, cost_usd FROM ai_spend WHERE model = 'claude:essai'", fetch=True)
    assert [(r["questions"], float(r["cost_usd"])) for r in rows] == [(1, .25)]
    await _sql(database, "TRUNCATE ai_spend")                                         # avant ce script : tout est repris du journal, une fois
    await _sql(database, sql)
    rows = await _sql(database, "SELECT questions, cost_usd FROM ai_spend WHERE model = 'claude:essai'", fetch=True)
    assert [(r["questions"], float(r["cost_usd"])) for r in rows] == [(1, .25)]
    await _sql(database, "DELETE FROM assistant_log WHERE model = 'claude:essai'")
