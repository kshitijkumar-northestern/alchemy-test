"""Spreadsheet uploads: summaries for the chat prompt, and validation."""

import io

import pandas as pd
from starlette.datastructures import UploadFile

from app import config
from app.services import uploads


def _xlsx(df):
    buf = io.BytesIO()
    df.to_excel(buf, index=False)
    return buf.getvalue()


def test_csv_summary():
    result = uploads.summarize(b"a,b,label\n1,2.5,x\n3,,y\n", "data.csv")
    assert (result["rows"], result["columns"], result["column_names"]) == (2, 3, ["a", "b", "label"])
    summary = result["text_summary"]
    assert summary.startswith("File: data.csv\nShape: 2 rows x 3 columns\nColumns: a, b, label")
    assert "  - b (float64, 1 nulls)" in summary
    assert "Numeric summary:" in summary and "Sample (first 10 rows):" in summary


def test_xlsx_summary():
    result = uploads.summarize(_xlsx(pd.DataFrame({"q": ["x", "y", "z"]})), "book.xlsx")
    assert (result["rows"], result["columns"]) == (3, 1)
    assert "Numeric summary:" not in result["text_summary"]


def test_long_summaries_are_truncated():
    wide = ",".join(f"column_{i}" for i in range(300)) + "\n" + ",".join("1" for _ in range(300)) + "\n"
    summary = uploads.summarize(wide.encode(), "wide.csv")["text_summary"]
    assert len(summary) == uploads.MAX_SUMMARY_CHARS + len("\n... (truncated)")
    assert summary.endswith("\n... (truncated)")


def test_unsupported_type_is_rejected(client):
    r = client.post("/api/upload", files={"file": ("notes.txt", b"hello", "text/plain")})
    assert (r.status_code, r.json()["detail"]) == (400, "Unsupported type '.txt'. Use .xlsx, .xls, or .csv.")


def test_large_files_are_rejected(client, monkeypatch):
    monkeypatch.setattr(config, "MAX_UPLOAD_BYTES", 10)
    r = client.post("/api/upload", files={"file": ("big.csv", b"a,b\n" + b"1,2\n" * 10, "text/csv")})
    assert (r.status_code, r.json()["detail"]) == (400, "File too large (max 10MB).")


def test_large_files_are_never_read_whole(client, monkeypatch):
    monkeypatch.setattr(config, "MAX_UPLOAD_BYTES", 10)
    requested = []
    read = UploadFile.read

    async def recording_read(self, size=-1):
        requested.append(size)
        return await read(self, size)

    monkeypatch.setattr(UploadFile, "read", recording_read)
    r = client.post("/api/upload", files={"file": ("big.csv", b"a,b\n" + b"1,2\n" * 1000, "text/csv")})
    assert (r.status_code, r.json()["detail"]) == (400, "File too large (max 10MB).")
    assert requested == [config.MAX_UPLOAD_BYTES + 1]


def test_files_at_the_limit_are_accepted(client, monkeypatch):
    content = b"a,b\n1,2\n"
    monkeypatch.setattr(config, "MAX_UPLOAD_BYTES", len(content))
    r = client.post("/api/upload", files={"file": ("ok.csv", content, "text/csv")})
    assert r.status_code == 200, r.text


def test_unreadable_files_are_rejected(client):
    r = client.post(
        "/api/upload", files={"file": ("broken.xlsx", b"not a spreadsheet", "application/octet-stream")}
    )
    assert r.status_code == 400 and r.json()["detail"].startswith("Parse failed:")
