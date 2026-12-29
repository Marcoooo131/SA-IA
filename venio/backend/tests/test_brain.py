"""Le cerveau multi-modèles : choix, repli en cas de panne, budget, accord du propriétaire, et confidentialité."""
import json

import httpx
import pytest

from test_lots import _pro, _t, _visit, db, said  # noqa: F401
from venio.brain import adapters, router
from venio.brain.adapters import Down, Model
from venio.config import get_settings

BRAIN = "/api/assistant/brain"


@pytest.fixture
def ai(monkeypatch):
    """Deux fournisseurs configurés, dont les réponses sont écrites par le test. Aucun appel extérieur."""
    s, seen = get_settings(), []
    for k, v in {"ai_api_key": "cle-claude", "openai_api_key": "cle-openai", "ai_monthly_usd": 1.0}.items():
        monkeypatch.setattr(s, k, v)
    router._state.clear()
    script: dict[str, list] = {}

    async def post(url, headers, body):
        seen.append({"url": url, "headers": headers, "body": body})
        out = script.get(body["model"], [Down("réponse 500")])
        out = out.pop(0) if len(out) > 1 else out[0]
        if isinstance(out, Exception):
            raise out
        return out
    monkeypatch.setattr(adapters, "_post", post)
    yield script, seen
    router._state.clear()


def _claude(text="", *tools, a=1000, b=100):
    return {"content": [*([{"type": "text", "text": text}] if text else []), *({"type": "tool_use", "id": f"t{i}", "name": n, "input": x} for i, (n, x) in enumerate(tools))], "usage": {"input_tokens": a, "output_tokens": b}}


def _chat(text="", *tools, a=1000, b=100):
    msg = {"role": "assistant", "content": text or None}
    if tools:
        msg["tool_calls"] = [{"id": f"c{i}", "type": "function", "function": {"name": n, "arguments": json.dumps(x)}} for i, (n, x) in enumerate(tools)]
    return {"choices": [{"message": msg}], "usage": {"prompt_tokens": a, "completion_tokens": b}}


HARD = "Explique-moi pourquoi mes clients partent et propose-moi un plan"


@pytest.mark.parametrize("q,level", [("Combien j'ai de clients fidèles à Lyon", "simple"), (HARD, "complexe"), ("Regarde mes chiffres puis dis-moi quoi changer", "complexe"), ("mot " * 90, "complexe")])
def test_difficulty(q, level):
    assert router.difficulty(q) == level


def test_choice_follows_consent_cost_budget_and_failures():
    router._state.clear()
    small, big = Model("claude:p", "claude", "p", "p", "US", usd_in=.1, usd_out=.5), Model("claude:g", "claude", "g", "g", "US", True, 2, 10)
    other, pc = Model("openai:o", "openai", "o", "o", "US", usd_in=.05, usd_out=.2), Model("local:l", "local", "l", "l", "ici", usd_in=0, usd_out=0)
    every, ok = [small, big, other, pc], {"ia": {"fournisseurs": ["claude", "openai"], "mode": "auto"}}
    names = lambda s, q="Bonjour", **k: [m.name for m in router.choose(every, s, q, **k).models]   # noqa: E731
    assert names({}) == ["l"]                                              # rien d'accepté : seul l'ordinateur, d'où rien ne sort
    assert names({"assistant": True}) == ["p", "g", "l"]                   # l'ancien accord valait pour Claude seulement
    assert names(ok) == ["o", "p", "g", "l"] and names(ok, HARD) == ["g", "o", "p", "l"]
    assert names({"ia": {**ok["ia"], "mode": "local_dabord"}})[0] == "l" and names({"ia": {**ok["ia"], "mode": "local"}}, HARD) == ["l"]
    assert names(ok, HARD, spent=.85, budget=1) == ["o", "p", "l"] and names(ok, HARD, spent=1, budget=1) == ["l"]
    router.state(other).until = 10 ** 12
    c = router.choose(every, ok, "Bonjour")
    assert [m.name for m in c.models] == ["p", "g", "l"] and "écarté" in c.why and router.card(other, ok)["state"] == "panne"
    router._state.clear()
    assert small.cost(1_000_000, 1_000_000) == pytest.approx(.6) and Model("x", "autre", "x", "x", "").cost(5, 5) is None


async def test_nothing_leaves_without_the_owners_yes(client_factory, ai):
    script, seen = ai
    pro, _ = await _pro(client_factory)
    script["claude-haiku-5-5"] = [_claude("Bonjour !")]
    r = (await pro.post("/api/assistant/ask", json=said("Raconte-moi une blague de coiffeur"))).json()
    assert not seen and "model" not in r
    d = (await pro.get(BRAIN)).json()
    assert [(m["name"], m["allowed"]) for m in d["models"]] == [("claude-haiku-5-5", False), ("claude-sonnet-5-6", False), ("gpt-6-luna", False), ("gpt-6-sol", False)] and d["providers"] == []
    assert (await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})).status_code == 200
    r = (await pro.post("/api/assistant/ask", json=said("Raconte-moi une blague de coiffeur"))).json()
    assert r["text"] == "Bonjour !" and r["model"]["name"] == "claude-haiku-5-5" and "Anthropic" in r["model"]["place"]
    assert {x["url"] for x in seen} == {adapters.ANTHROPIC} and seen[0]["headers"]["Authorization"] == "Bearer cle-claude"
    d = (await pro.get(BRAIN)).json()
    assert d["used"] == 1 and d["spent_usd"] == pytest.approx(.0001, abs=.0001) and d["last"][0]["model"] == "claude:claude-haiku-5-5"
    assert "cle-claude" not in json.dumps(d) + repr(router.configured())


async def test_a_broken_provider_hands_over_and_leaves_no_card(client_factory, ai, db):  # noqa: F811
    script, seen = ai
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    key = str(await _visit(db, t, "Nora", -3, "nora@exemple.fr", "0611223344"))
    await pro.put(BRAIN, json={"providers": ["claude", "openai"], "mode": "auto"})
    message = ("preparer_message", {"client_id": key, "canal": "email", "texte": "À bientôt"})
    script["claude-haiku-5-5"] = [_claude("", message), Down("réponse 529")]   # tombe après avoir préparé une carte
    script["gpt-6-luna"] = [_chat("", message), _chat("C'est prêt, à vous de confirmer.")]
    r = (await pro.post("/api/assistant/ask", json=said("Dis à Nora que je pense à elle"))).json()
    assert r["model"]["name"] == "gpt-6-luna" and len(r["actions"]) == 1
    rows = await db.fetch("SELECT status FROM assistant_action WHERE tenant_id = $1 ORDER BY created_at", t)
    assert [x["status"] for x in rows] == ["cancelled", "pending"]
    openai = [x for x in seen if "openai" in x["url"]]
    assert openai[-1]["url"].endswith("/v1/chat/completions") and openai[-1]["body"]["messages"][-1]["role"] == "tool" and "max_completion_tokens" in openai[-1]["body"]
    sent = json.dumps([x["body"] for x in seen], ensure_ascii=False)
    assert "nora@exemple.fr" not in sent and "0611223344" not in sent and "Nora Test" not in sent
    seen.clear()
    await pro.post("/api/assistant/ask", json=said("Raconte-moi une blague"))
    assert "openai" in seen[0]["url"]   # Claude est écarté quelques minutes, sans nouvel essai inutile


async def test_when_every_model_is_down_the_rules_answer(client_factory, ai):
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude", "openai"], "mode": "auto"})
    r = await pro.post("/api/assistant/ask", json=said("Mes rendez-vous de demain"))
    assert r.status_code == 200 and r.json()["text"].startswith("Aucun rendez-vous") and r.json()["model"]["name"] is None and "sans IA" in r.json()["model"]["why"]


async def test_the_model_can_use_the_whole_site_without_seeing_names(client_factory, ai, db):  # noqa: F811
    script, seen = ai
    pro, slug = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Nora", -3, "nora@exemple.fr", "0611223344")
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-sonnet-5-6"] = [_claude("", ("demander_a_veanio", {"phrase": "Note sur Nora Test : préfère le matin"}), ("demander_a_veanio", {"phrase": "Quand un client annule, préviens-moi"})), _claude("Deux cartes vous attendent.")]
    r = (await pro.post("/api/assistant/ask", json=said("Fais-moi une synthèse et prépare ce qu'il faut pour mieux suivre mes clientes"))).json()
    assert len(r["actions"]) == 2 and r["model"]["name"] == "claude-sonnet-5-6" and "Nora Test" in r["actions"][0]["summary"]
    back = json.dumps(seen[-1]["body"]["messages"][-1], ensure_ascii=False)
    assert "carte préparée" in back and "Nora" not in back


async def test_only_the_owner_chooses_and_unknown_providers_are_ignored(client_factory, ai, monkeypatch):
    pro, _ = await _pro(client_factory)
    monkeypatch.setattr(get_settings(), "openai_api_key", "")
    assert (await pro.put(BRAIN, json={"providers": ["claude", "openai", "autre"], "mode": "auto"})).status_code == 200
    assert (await pro.get(BRAIN)).json()["providers"] == ["claude"]   # pas de clé, pas d'accord enregistré
    assert (await pro.put(BRAIN, json={"providers": ["gemini"], "mode": "auto"})).status_code == 422
    assert (await pro.put("/api/assistant/settings", json={"enabled": False})).status_code == 200
    assert (await pro.get(BRAIN)).json()["providers"] == []


async def test_a_provider_error_never_quotes_the_question():
    class Broken(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            return httpx.Response(400, text="la question de Nora")
    real = httpx.AsyncClient
    try:
        httpx.AsyncClient = lambda **k: real(transport=Broken())
        with pytest.raises(Down) as e:
            await adapters._post("https://exemple.fr", {}, {})
    finally:
        httpx.AsyncClient = real
    assert str(e.value) == "réponse 400"


async def test_formatting_marks_never_reach_the_screen_or_the_voice(client_factory, ai):
    script, seen = ai
    pro, _ = await _pro(client_factory)
    await pro.put(BRAIN, json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = [_claude("## Mes idées\n\n**Constaté :**\n- 2 créneaux à 3 * 20 €\n1. **Relancer** : voir [la page](/app/clients) et `Clients`")]
    want = "Mes idées\n\nConstaté :\n• 2 créneaux à 3 * 20 €\n1. Relancer : voir la page et Clients"
    r = (await pro.post("/api/assistant/ask", json=said("Raconte-moi une blague de coiffeur"))).json()
    assert r["text"] == want and "voix haute" in json.dumps(seen[0]["body"], ensure_ascii=False)
    assert (await pro.get("/api/assistant/history")).json()[0]["text"] == want
