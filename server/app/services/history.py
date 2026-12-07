"""Saved conversations, one JSON file per chat in data/history."""

import json
from datetime import UTC, datetime
from pathlib import Path

from .. import config


def _path(chat_id: str) -> Path:
    return config.HISTORY_DIR / f"{chat_id}.json"


def list_chats() -> list[dict]:
    chats = []
    for fp in config.HISTORY_DIR.glob("*.json"):
        try:
            d = json.loads(fp.read_text(encoding="utf-8"))
            chats.append(
                {
                    "id": d["id"],
                    "title": d["title"],
                    "messageCount": len(d.get("messages", [])),
                    "updatedAt": d.get("updatedAt", ""),
                }
            )
        except Exception:
            continue
    chats.sort(key=lambda c: c["updatedAt"], reverse=True)
    return chats


def get_chat(chat_id: str) -> dict | None:
    fp = _path(chat_id)
    if not fp.exists():
        return None
    return json.loads(fp.read_text(encoding="utf-8"))


def save_chat(chat_id: str, title: str, messages: list[dict]) -> dict:
    data = {
        "id": chat_id,
        "title": title,
        "messages": messages,
        # UTC timestamp with a Z suffix, e.g. 2026-10-23T08:15:00.123456Z
        "updatedAt": datetime.now(UTC).replace(tzinfo=None).isoformat() + "Z",
    }
    _path(chat_id).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def delete_chat(chat_id: str) -> None:
    fp = _path(chat_id)
    if fp.exists():
        fp.unlink()
