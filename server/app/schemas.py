"""Request and response models for the HTTP API."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str = Field(max_length=20_000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8_000)
    file_context: str | None = Field(default=None, max_length=200_000)
    mode: str | None = None
    model: str | None = Field(default=None, max_length=100)
    history: list[HistoryMessage] | None = Field(default=None, max_length=100)


class ChatResponse(BaseModel):
    reply: str
    skills_used: list[str] | None = None
    sources: list[dict] | None = None
    # Set when the local fallback answered: who answered, and the Gemini error code that triggered it
    answered_by: str | None = None
    fallback_reason: str | None = None


class PairsRequest(BaseModel):
    stock1: str
    stock2: str
    start_date: str | None = None
    end_date: str | None = None
    # Trades open beyond +/-z_threshold and close inside +/-exit_z.
    z_threshold: float = Field(default=1.0, gt=0, allow_inf_nan=False)
    exit_z: float = Field(default=0.25, ge=0, allow_inf_nan=False)
    # The rolling mean and std need at least 2 points (a cleared form field arrives as 0).
    rolling_window: int = Field(default=60, ge=2)


class SavedMessage(BaseModel):
    """One message of a saved chat.

    Only the speaker and text are checked. Whatever else the chat page stores with a message
    (the tools run, the sources, an attached file, who answered) is kept as sent.
    """

    model_config = ConfigDict(extra="allow")

    role: Literal["user", "assistant"]
    content: str


class ChatSaveRequest(BaseModel):
    id: str | None = None
    title: str
    messages: list[SavedMessage]
