"""Saved conversations: create, list, read, delete, and id validation."""

import re

import pytest

MESSAGES = [{"role": "user", "content": "What is reflexivity?"}, {"role": "assistant", "content": "A loop."}]

# Every message shape the chat page saves (client/src/pages/ChatPage.jsx): user turns, some
# with an attached file, and assistant turns with the tools run, the sources used, and who
# answered when the local fallback stepped in. Error cards are never saved.
FRONTEND_MESSAGES = [
    {
        "role": "user",
        "content": "Is NVDA in a bubble?",
        "file": {"filename": "prices.csv", "rows": 2, "columns": 2},
    },
    {
        "role": "assistant",
        "content": "Reflexivity suggests...",
        "skills_used": ["assess_reflexivity", "get_market_snapshot"],
        "sources": [{"question": "Q1", "score": 0.712}, {"question": "Q2", "score": 0.6}],
    },
    {"role": "user", "content": "And the risk?"},
    {
        "role": "assistant",
        "content": "Local answer.",
        "sources": [{"question": "Q3", "score": 0.55}],
        "answeredBy": "Gemma 3",
        "fallbackReason": "rate_limited",
    },
]


def test_round_trip(client):
    saved = client.post(
        "/api/history", json={"id": "abc_1", "title": "Reflexivity", "messages": MESSAGES}
    ).json()
    assert saved["id"] == "abc_1" and saved["messages"] == MESSAGES
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z", saved["updatedAt"])

    assert client.get("/api/history/abc_1").json() == saved
    assert client.get("/api/history").json() == [
        {"id": "abc_1", "title": "Reflexivity", "messageCount": 2, "updatedAt": saved["updatedAt"]}
    ]

    assert client.delete("/api/history/abc_1").json() == {"ok": True}
    assert client.get("/api/history/abc_1").status_code == 404
    assert client.delete("/api/history/abc_1").json() == {"ok": True}  # deleting twice is fine


def test_list_is_newest_first_and_skips_unreadable_files(client, data_dirs):
    client.post("/api/history", json={"id": "older", "title": "1", "messages": MESSAGES})
    client.post("/api/history", json={"id": "newer", "title": "2", "messages": MESSAGES})
    history, _ = data_dirs
    (history / "broken.json").write_text("{not json")
    assert [c["id"] for c in client.get("/api/history").json()] == ["newer", "older"]


def test_missing_id_gets_a_generated_one(client):
    saved = client.post("/api/history", json={"title": "t", "messages": MESSAGES}).json()
    assert re.fullmatch(r"[0-9a-f-]{36}", saved["id"])


@pytest.mark.parametrize("bad_id", ["has space", "x" * 65, "dots.dots"])
def test_unsafe_ids_are_rejected(client, bad_id):
    assert client.get(f"/api/history/{bad_id}").status_code == 400
    assert client.delete(f"/api/history/{bad_id}").status_code == 400
    r = client.post("/api/history", json={"id": bad_id, "title": "t", "messages": MESSAGES})
    assert (r.status_code, r.json()["detail"]) == (400, "Invalid chat id.")


def test_missing_chat_is_404(client):
    r = client.get("/api/history/nope")
    assert (r.status_code, r.json()["detail"]) == (404, "Chat not found.")


def test_frontend_message_shapes_round_trip(client):
    r = client.post(
        "/api/history", json={"id": "nvda", "title": "Is NVDA in a bubble?", "messages": FRONTEND_MESSAGES}
    )
    assert r.status_code == 200, r.text
    assert r.json()["messages"] == FRONTEND_MESSAGES
    assert client.get("/api/history/nvda").json()["messages"] == FRONTEND_MESSAGES


@pytest.mark.parametrize(
    "message",
    [
        {"role": "admin", "content": "x"},  # only chat speakers
        {"role": "user"},  # content is required
        {"content": "x"},  # role is required
        {"role": "user", "content": ["not", "text"]},
    ],
)
def test_malformed_messages_are_rejected(client, message):
    r = client.post("/api/history", json={"id": "bad", "title": "t", "messages": [message]})
    assert r.status_code == 422
