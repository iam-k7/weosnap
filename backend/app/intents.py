"""The fixed set of voice intents. LLM output is validated against this and nothing else runs."""

from typing import Literal

from pydantic import BaseModel, Field, ValidationError

# Intents the app can run today, and ones it understands but ships in a later phase.
READY = {"new_photo", "set_theme", "rename_chat", "delete_chat", "confirm", "cancel", "help"}
COMING_SOON = {"undo", "redo", "take_photo", "save", "remove_background", "apply_filter", "add_text", "resize", "crop"}
KNOWN = READY | COMING_SOON
DESTRUCTIVE = {"delete_chat"}
MIN_CONFIDENCE = 0.6


class SetTheme(BaseModel):
    mode: Literal["dark", "light"]


class RenameChat(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class ApplyFilter(BaseModel):
    preset: Literal["warm", "cool", "black_and_white", "golden_hour", "vintage"]
    strength: float = Field(default=0.6, ge=0, le=1)


# Intents not listed here take no parameters.
PARAMS: dict[str, type[BaseModel]] = {"set_theme": SetTheme, "rename_chat": RenameChat, "apply_filter": ApplyFilter}


class Parsed(BaseModel):
    """Shape the LLM must return (see the parse prompt)."""

    intent: str
    params: dict = {}
    confidence: float = Field(ge=0, le=1)
    needs_confirmation: bool = False


class Intent(BaseModel):
    intent: str
    params: dict
    confidence: float
    needs_confirmation: bool


def validate(p: Parsed) -> Intent | None:
    """Known intent with in-range params, or None (rejected). Unknown params are dropped, never passed on."""
    if p.intent not in KNOWN:
        return None
    try:
        params = PARAMS[p.intent](**p.params).model_dump() if p.intent in PARAMS else {}
    except ValidationError:
        return None
    return Intent(
        intent=p.intent,
        params=params,
        confidence=p.confidence,
        # The server decides confirmation; the model can ask for more, never less.
        needs_confirmation=p.needs_confirmation or p.intent in DESTRUCTIVE or p.confidence < MIN_CONFIDENCE,
    )
