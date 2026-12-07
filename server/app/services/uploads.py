"""Spreadsheet uploads: a text summary for the chat prompt, plus a copy on disk."""

import io
import uuid
from pathlib import Path

import pandas as pd

from .. import config

MAX_SUMMARY_CHARS = 4000


def summarize(content: bytes, name: str) -> dict:
    ext = Path(name).suffix.lower()
    if ext in (".xlsx", ".xls"):
        df = pd.read_excel(io.BytesIO(content))
    elif ext == ".csv":
        df = pd.read_csv(io.BytesIO(content))
    else:
        raise ValueError(f"Unsupported: {ext}")

    lines = [
        f"File: {name}",
        f"Shape: {df.shape[0]} rows x {df.shape[1]} columns",
        f"Columns: {', '.join(df.columns.astype(str))}",
        "",
        "Column types:",
    ]
    for col in df.columns:
        lines.append(f"  - {col} ({df[col].dtype}, {int(df[col].isna().sum())} nulls)")

    nums = df.select_dtypes(include="number").columns.tolist()
    if nums:
        lines += ["", "Numeric summary:", df[nums].describe().round(2).to_string()]

    lines += ["", "Sample (first 10 rows):", df.head(10).fillna("N/A").to_string(index=False)]

    summary = "\n".join(lines)
    if len(summary) > MAX_SUMMARY_CHARS:
        summary = summary[:MAX_SUMMARY_CHARS] + "\n... (truncated)"

    return {
        "filename": name,
        "rows": df.shape[0],
        "columns": df.shape[1],
        "column_names": df.columns.tolist(),
        "text_summary": summary,
    }


def store(content: bytes, ext: str) -> str:
    """Keep a copy of the upload; returns its id."""
    file_id = str(uuid.uuid4())
    (config.UPLOADS_DIR / f"{file_id}{ext}").write_bytes(content)
    return file_id
