"""Un adaptateur par façon de parler à un modèle. Tous rendent la même chose : un texte, des outils demandés, des jetons comptés.

- `claude` : API Messages d'Anthropic.
- `openai` : API Chat Completions, utilisée par OpenAI et par la plupart des autres (Mistral, Ollama, llama.cpp…) : seule l'adresse change.
- `computer` : le même format, mais la question passe par l'ordinateur relié (Veanio Local) et n'est envoyée à aucun prestataire.
Une réponse inattendue lève `Down` : le routeur essaie le modèle suivant.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import httpx

ANTHROPIC, VERSION = "https://api.anthropic.com/v1/messages", "2026-10-21"
MAX_TOKENS, TIMEOUT = 2000, 60


class Down(Exception):
    """Ce modèle n'a pas répondu. Le message ne contient jamais la question."""


class NoCredit(Down):
    """Refus du fournisseur : plus de crédit, ou limite de dépense atteinte. Le message reste le même qu'une panne : une entreprise n'a pas à le savoir."""


@dataclass(frozen=True)
class Model:
    key: str                          # « claude:claude-haiku-5-5 »
    provider: str                     # claude, openai, autre, local
    name: str                         # nom attendu par le fournisseur
    label: str
    place: str                        # où la question est traitée
    strong: bool = False              # pour les demandes complexes
    usd_in: float | None = None       # par million de jetons ; vide : tarif inconnu
    usd_out: float | None = None
    context: int | None = None        # taille maximale, en jetons
    url: str = ""
    secret: str = field(default="", repr=False)
    computer: Any = None              # identifiant de l'ordinateur, pour un modèle local

    def cost(self, a: int, b: int) -> float | None:
        if self.usd_in is None or self.usd_out is None:
            return None
        return (a * self.usd_in + b * self.usd_out) / 1_000_000


@dataclass
class Call:
    id: str
    name: str
    args: dict


@dataclass
class Out:
    text: str
    calls: list[Call]
    tokens_in: int
    tokens_out: int
    raw: Any = None                   # rendu tel quel au même modèle, au tour suivant


def _no_credit(r: httpx.Response) -> bool:
    """Claude : 402 `billing_error`, ou limite de dépense (400 ou 429). OpenAI : 429 `credit_balance_exhausted` ou une limite de dépense."""
    if r.status_code == 402:
        return True
    try:
        e = r.json()["error"]
        code = {str(e.get("type")), str(e.get("code")), str((e.get("details") or {}).get("error_code"))}
        said = str(e.get("message", "")).lower()
    except (ValueError, KeyError, TypeError, AttributeError):
        return False
    return bool(code & {"billing_error", "insufficient_quota", "credit_balance_exhausted"}) or any(c.endswith(("spend_limit_reached", "spend_limit_exceeded", "_usage_limit_exceeded")) for c in code) \
        or "credit balance" in said or "api usage limits" in said


async def _post(url: str, headers: dict, body: dict) -> dict:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as c:
            r = await c.post(url, headers=headers, json=body)
    except httpx.HTTPError as exc:
        raise Down(type(exc).__name__) from None
    if r.status_code != 200:
        raise (NoCredit if _no_credit(r) else Down)(f"réponse {r.status_code}")
    try:
        return r.json()
    except ValueError:
        raise Down("réponse illisible") from None


# ----------------------------------------------------------------------------- Claude

def _claude_messages(turns: list[dict]) -> list[dict]:
    out: list[dict] = []
    for t in turns:
        if t["role"] == "tools":
            out.append({"role": "user", "content": [{"type": "tool_result", "tool_use_id": r["id"], "content": r["text"]} for r in t["results"]]})
        elif t["role"] == "assistant" and t.get("raw"):
            out.append({"role": "assistant", "content": t["raw"]})
        else:
            out.append({"role": t["role"], "content": t["text"]})
    return out


async def claude(m: Model, system: str, turns: list[dict], tools: list[dict]) -> Out:
    d = await _post(ANTHROPIC, {"Authorization": f"Bearer {m.secret}", "anthropic-version": VERSION},
                    {"model": m.name, "max_tokens": MAX_TOKENS, "system": system, "messages": _claude_messages(turns),
                     "tools": [{"name": t["name"], "description": t["description"], "input_schema": t["schema"]} for t in tools]})
    blocks = d.get("content") or []
    return Out("\n".join(b["text"] for b in blocks if b.get("type") == "text").strip(), [Call(b["id"], b["name"], b.get("input") or {}) for b in blocks if b.get("type") == "tool_use"],
               int(d.get("usage", {}).get("input_tokens", 0)), int(d.get("usage", {}).get("output_tokens", 0)), blocks)


# ----------------------------------------------------------------------------- format « Chat Completions »

def chat_body(m: Model, system: str, turns: list[dict], tools: list[dict]) -> dict:
    messages: list[dict] = [{"role": "system", "content": system}]
    for t in turns:
        if t["role"] == "tools":
            messages += [{"role": "tool", "tool_call_id": r["id"], "content": r["text"]} for r in t["results"]]
        elif t["role"] == "assistant" and t.get("raw"):
            messages.append(t["raw"])
        else:
            messages.append({"role": t["role"], "content": t["text"]})
    body: dict[str, Any] = {"model": m.name, "messages": messages, "stream": False}
    body["max_completion_tokens" if m.provider == "openai" else "max_tokens"] = MAX_TOKENS   # OpenAI a renommé ce réglage, les autres non
    if tools:
        body["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["schema"]}} for t in tools]
    return body


def chat_out(d: dict) -> Out:
    try:
        msg = d["choices"][0]["message"]
    except (KeyError, IndexError, TypeError):
        raise Down("réponse illisible") from None
    calls = []
    for i, c in enumerate(msg.get("tool_calls") or []):
        f = c.get("function") or {}
        try:
            args = json.loads(f.get("arguments") or "{}") if isinstance(f.get("arguments"), str | None) else f["arguments"]
        except ValueError:   # certains modèles écrivent un JSON invalide : l'outil répondra « valeur invalide »
            args = {}
        calls.append(Call(c.get("id") or f"appel_{i}", str(f.get("name", "")), args if isinstance(args, dict) else {}))
    raw = {"role": "assistant", "content": msg.get("content") or ""}
    if calls:
        raw["tool_calls"] = [{"id": c.id, "type": "function", "function": {"name": c.name, "arguments": json.dumps(c.args, ensure_ascii=False)}} for c in calls]
    u = d.get("usage") or {}
    return Out((msg.get("content") or "").strip(), calls, int(u.get("prompt_tokens") or 0), int(u.get("completion_tokens") or 0), raw)


async def openai(m: Model, system: str, turns: list[dict], tools: list[dict]) -> Out:
    return chat_out(await _post(f"{m.url.rstrip('/')}/chat/completions", {"Authorization": f"Bearer {m.secret}"}, chat_body(m, system, turns, tools)))


async def computer(m: Model, system: str, turns: list[dict], tools: list[dict]) -> Out:
    from ..modules import computers
    return chat_out(await computers.think(m.computer, chat_body(m, system, turns, tools)))


ADAPTERS = {"claude": claude, "openai": openai, "autre": openai, "local": computer}


async def complete(m: Model, system: str, turns: list[dict], tools: list[dict]) -> Out:
    return await ADAPTERS[m.provider](m, system, turns, tools)
