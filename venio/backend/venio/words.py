"""Petites tournures partagées par les messages."""


def chez(name: str) -> str:
    """« chez Studio Nora », et « chez Maëlle » quand l'entreprise s'appelle déjà « Chez Maëlle »."""
    return f"chez {name[5:].strip()}" if name.lower().startswith("chez ") else f"chez {name}"
