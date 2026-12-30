"""Un adaptateur par façon de parler à un modèle. Tous rendent la même chose : un texte, des outils demandés, des jetons comptés.

- `claude` : API Messages d'Anthropic.
- `openai` : API Chat Completions, utilisée par OpenAI et par la plupart des autres (Mistral, Ollama, llama.cpp…) : seule l'adresse change.
- `computer` : le même format, mais la question passe par l'ordinateur relié (Veanio Local) et n'est envoyée à aucun prestataire.
Une réponse inattendue lève `Down` : le routeur essaie le modèle suivant.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

import httpx

from ..config import get_settings

ANTHROPIC, VERSION = "https://api.anthropic.com/v1/messages", "2026-10-21"
MAX_TOKENS, TIMEOUT = 4000, 60


class Down(Exception):
    """Ce modèle n'a pas répondu. Le message ne contient jamais la question."""


REFUSALS = ("credit", "espace", "cle", "modele", "demande")   # mêmes valeurs que la migration 0054


class Refused(Down):
    """Refus net du fournisseur, à corriger par l'équipe. Le message reste celui d'une panne : une entreprise n'a pas à connaître nos comptes."""

    def __init__(self, message: str, kind: str, where: str = ""):
        super().__init__(message)
        self.kind, self.where = kind, where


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


def _refusal(r: httpx.Response) -> Refused | None:
    """Pourquoi le fournisseur refuse. Rien pour une surcharge ou une panne passagère : la question suivante peut aboutir.

    Claude : 402 `billing_error`, limite de dépense en 400 ou 429, clé sans espace de travail en 400. OpenAI : 429 `credit_balance_exhausted` ou une limite de dépense.
    """
    try:
        e = r.json()["error"]
        code = {str(e.get("type")), str(e.get("code")), str((e.get("details") or {}).get("error_code"))}
        said = str(e.get("message", ""))
    except (ValueError, KeyError, TypeError, AttributeError):
        code, said = set(), ""
    low = said.lower()
    if r.status_code == 402 or code & {"billing_error", "insufficient_quota", "credit_balance_exhausted"} or "credit balance" in low or "api usage limits" in low \
            or any(c.endswith(("spend_limit_reached", "spend_limit_exceeded", "_usage_limit_exceeded")) for c in code):
        kind = "credit"
    elif "anthropic-workspace-id" in low:
        kind = "espace"
    elif r.status_code in (401, 403):
        kind = "cle"
    elif r.status_code == 404:
        kind = "modele"
    elif 400 <= r.status_code < 500 and r.status_code not in (408, 409, 429):
        kind = "demande"
    else:
        return None
    where = re.match(r"[\w.\[\]-]{1,60}(?=: )", said)      # « tools.3.input_schema » : l'endroit fautif, jamais ce qui a été écrit
    return Refused(f"réponse {r.status_code}", kind, where.group() if where and kind == "demande" else "")


async def _post(url: str, headers: dict, body: dict) -> dict:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as c:
            r = await c.post(url, headers=headers, json=body)
    except httpx.HTTPError as exc:
        raise Down(type(exc).__name__) from None
    if r.status_code != 200:
        raise _refusal(r) or Down(f"réponse {r.status_code}")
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
        elif t.get("images"):
            out.append({"role": t["role"], "content": [*({"type": "image", "source": {"type": "base64", "media_type": x["mime"], "data": x["data"]}} for x in t["images"]), {"type": "text", "text": t["text"]}]})
        else:
            out.append({"role": t["role"], "content": t["text"]})
    return out


async def claude(m: Model, system: str, turns: list[dict], tools: list[dict], size: int = MAX_TOKENS) -> Out:
    space = get_settings().ai_workspace_id   # demandé par une clé qui n'est liée à aucun espace de travail
    d = await _post(ANTHROPIC, {"Authorization": f"Bearer {m.secret}", "anthropic-version": VERSION, **({"anthropic-workspace-id": space} if space else {})},
                    {"model": m.name, "max_tokens": size, "system": system, "messages": _claude_messages(turns),
                     "tools": [{"name": t["name"], "description": t["description"], "input_schema": t["schema"]} for t in tools]})
    blocks = d.get("content") or []
    return Out("\n".join(b["text"] for b in blocks if b.get("type") == "text").strip(), [Call(b["id"], b["name"], b.get("input") or {}) for b in blocks if b.get("type") == "tool_use"],
               int(d.get("usage", {}).get("input_tokens", 0)), int(d.get("usage", {}).get("output_tokens", 0)), blocks)


# ----------------------------------------------------------------------------- format « Chat Completions »

def chat_body(m: Model, system: str, turns: list[dict], tools: list[dict], size: int = MAX_TOKENS) -> dict:
    messages: list[dict] = [{"role": "system", "content": system}]
    for t in turns:
        if t["role"] == "tools":
            messages += [{"role": "tool", "tool_call_id": r["id"], "content": r["text"]} for r in t["results"]]
        elif t["role"] == "assistant" and t.get("raw"):
            messages.append(t["raw"])
        elif t.get("images"):
            messages.append({"role": t["role"], "content": [*({"type": "image_url", "image_url": {"url": f"data:{x['mime']};base64,{x['data']}"}} for x in t["images"]), {"type": "text", "text": t["text"]}]})
        else:
            messages.append({"role": t["role"], "content": t["text"]})
    body: dict[str, Any] = {"model": m.name, "messages": messages, "stream": False}
    body["max_completion_tokens" if m.provider == "openai" else "max_tokens"] = size   # OpenAI a renommé ce réglage, les autres non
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


async def openai(m: Model, system: str, turns: list[dict], tools: list[dict], size: int = MAX_TOKENS) -> Out:
    return chat_out(await _post(f"{m.url.rstrip('/')}/chat/completions", {"Authorization": f"Bearer {m.secret}"}, chat_body(m, system, turns, tools, size)))


async def computer(m: Model, system: str, turns: list[dict], tools: list[dict], size: int = MAX_TOKENS) -> Out:
    from ..modules import computers
    return chat_out(await computers.think(m.computer, chat_body(m, system, turns, tools, size)))


ADAPTERS = {"claude": claude, "openai": openai, "autre": openai, "local": computer}


async def complete(m: Model, system: str, turns: list[dict], tools: list[dict], size: int = MAX_TOKENS) -> Out:
    return await ADAPTERS[m.provider](m, system, turns, tools, size)
