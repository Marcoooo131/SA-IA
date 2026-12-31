"""Quel modèle pour quelle demande, et que faire quand il ne répond pas.

Ordre des décisions, toujours lisible (`why` est gardé dans le journal) :
1. ce que des règles savent faire (rendez-vous, prix, stock…) n'arrive jamais ici : aucune IA, aucun coût ;
2. seuls les fournisseurs configurés par Veanio ET acceptés par le propriétaire sont possibles ;
3. « ordinateur d'abord » : le modèle local passe avant tous les autres ; « ordinateur seulement » : aucune question ne sort ;
4. demande simple : le moins cher ; demande complexe : un modèle avancé, tant que le budget du mois le permet ;
5. un modèle en panne est écarté cinq minutes, et la question repart au suivant.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from datetime import date

from ..config import get_settings
from ..modules.understand import plain
from .adapters import Down, Model, Out, complete

# Tarifs publics, en dollars par million de jetons (entrée, sortie), et taille de contexte.
PRICES_ON = date(2026, 12, 28)   # jour du relevé, affiché au back-office
PRICES: dict[str, tuple[float, float, int]] = {
    "claude-haiku-5-5": (0.10, 0.50, 1_000_000), "claude-sonnet-5-6": (2, 10, 1_000_000), "claude-opus-5-6": (4, 20, 1_000_000),
    "gpt-6-luna": (0.10, 0.50, 272_000), "gpt-6-sol": (2, 10, 272_000),
}
PROVIDERS = {"claude": ("Claude", "Anthropic, États-Unis"), "openai": ("OpenAI", "OpenAI, États-Unis"), "autre": ("Autre fournisseur", ""), "local": ("Modèle local", "votre ordinateur")}
MODES = {"auto": "Automatique", "local_dabord": "Mon ordinateur d'abord", "local": "Mon ordinateur seulement"}
REST = 300   # secondes d'écart après une panne


@dataclass
class State:
    until: float = 0.0          # écarté jusqu'à (horloge monotone)
    note: str = ""
    ms: float | None = None     # délai de réponse mesuré, moyenne glissante


_state: dict[str, State] = {}


def state(m: Model) -> State:
    return _state.setdefault(m.key, State())


def _model(provider: str, name: str, *, strong: bool, url: str = "", secret: str = "", place: str = "", prices: tuple | None = None) -> Model:
    a, b, size = prices or PRICES.get(name, (None, None, None))
    return Model(f"{provider}:{name}", provider, name, name, place or PROVIDERS[provider][1], strong, a, b, size, url, secret)


def configured() -> list[Model]:
    """Les modèles dont Veanio a la clé. Sans clé, un modèle n'existe pas : il n'est jamais présenté comme disponible."""
    s, out = get_settings(), []
    if s.ai_api_key:
        out += [_model("claude", s.ai_model, strong=False, secret=s.ai_api_key), _model("claude", s.ai_model_strong, strong=True, secret=s.ai_api_key)]
    if s.openai_api_key:
        out += [_model("openai", n, strong=k, url=s.openai_url, secret=s.openai_api_key) for n, k in ((s.openai_model, False), (s.openai_model_strong, True))]
    if s.other_ai_url and s.other_ai_model:
        price = (s.other_ai_usd_in, s.other_ai_usd_out, None) if s.other_ai_usd_in is not None and s.other_ai_usd_out is not None else None
        out.append(_model("autre", s.other_ai_model, strong=False, url=s.other_ai_url, secret=s.other_ai_key, place=s.other_ai_place, prices=price))
    return out


def policy(settings: dict | None) -> dict:
    """Ce que le propriétaire a accepté. L'ancien réglage « assistant » valait accord pour Claude seulement."""
    s = settings or {}
    ia = s.get("ia") or {}
    ok = ia.get("fournisseurs") if isinstance(ia.get("fournisseurs"), list) else ["claude"] if s.get("assistant") else []
    return {"providers": [p for p in ok if p in PROVIDERS], "mode": ia.get("mode") if ia.get("mode") in MODES else "auto"}


HARD = re.compile(r"\b(?:pourquoi|compare\w*|analyse\w*|explique\w*|strateg\w+|conseil\w*|que me conseilles|propose[- ]moi (?:un|une|des) (?:plan|strategie|idees?)|plan d'action|ameliorer|optimis\w+|synthese|resume\w*|priorit\w+|prevision\w*|et si)\b")


def difficulty(question: str) -> str:
    """« complexe » : il faut raisonner ou enchaîner. Sinon « simple »."""
    t = plain(question)
    verbs = len(re.findall(r"\b(?:puis|ensuite|apres ca|en meme temps)\b|;", t))
    return "complexe" if HARD.search(t) or verbs or len(t) > 260 else "simple"


@dataclass
class Choice:
    models: list[Model]
    level: str
    why: str
    refused: list[str] = field(default_factory=list)


def choose(models: list[Model], settings: dict | None, question: str, *, spent: float = 0.0, budget: float = 0.0, now: float | None = None, level: str | None = None) -> Choice:
    """La liste des modèles à essayer, dans l'ordre, et la raison du premier choix."""
    p, now, level = policy(settings), time.monotonic() if now is None else now, level or difficulty(question)
    out = [m for m in models if m.provider == "local" or m.provider in p["providers"]]
    if p["mode"] == "local":
        out = [m for m in out if m.provider == "local"]
    tight = bool(budget) and spent >= budget * 0.8
    if budget and spent >= budget:
        out = [m for m in out if m.provider == "local"]
    elif tight:
        out = [m for m in out if not m.strong]
    up = [m for m in out if state(m).until <= now]
    down = [m.label for m in out if m not in up]
    price = lambda m: (m.usd_in if m.usd_in is not None else 1.0) + (m.usd_out if m.usd_out is not None else 5.0)   # noqa: E731
    first_local = p["mode"] != "auto"
    up.sort(key=lambda m: (not (first_local and m.provider == "local"), m.provider == "local" and not first_local, m.strong != (level == "complexe"), price(m)))
    if not up:
        why = "aucun modèle disponible"
    elif up[0].provider == "local":
        why = "votre ordinateur passe en premier" if first_local else "seul votre ordinateur est disponible"
    elif up[0].strong:
        why = "demande complexe, modèle avancé"
    elif level == "complexe":
        why = "demande complexe, mais budget du mois presque atteint" if tight else "demande complexe, seul modèle disponible"
    else:
        why = "demande simple, modèle économique"
    return Choice(up, level, why + (f" ; écarté{'s' if len(down) > 1 else ''} après une panne : {', '.join(down)}" if down else ""), down)


async def call(m: Model, system: str, turns: list[dict], tools: list[dict], **size: int) -> Out:
    """Un appel, chronométré. Une panne écarte le modèle quelques minutes. `size` : réponse plus longue que d'habitude, en jetons."""
    s, t0 = state(m), time.monotonic()
    try:
        out = await complete(m, system, turns, tools, **size)
    except Down as exc:
        s.until, s.note = time.monotonic() + REST, str(exc)[:120]
        raise
    ms = (time.monotonic() - t0) * 1000
    s.ms, s.until, s.note = ms if s.ms is None else s.ms * 0.7 + ms * 0.3, 0.0, ""
    return out


def card(m: Model, settings: dict | None) -> dict:
    """La fiche du modèle dans le registre : seulement ce qui est vrai maintenant."""
    s, p, now = state(m), policy(settings), time.monotonic()
    return {"key": m.key, "name": m.label, "provider": PROVIDERS[m.provider][0], "place": m.place, "strong": m.strong, "usd_in": m.usd_in, "usd_out": m.usd_out, "context": m.context,
            "ms": round(s.ms) if s.ms else None, "allowed": m.provider == "local" or m.provider in p["providers"], "state": "panne" if s.until > now else "pret", "note": s.note if s.until > now else ""}
