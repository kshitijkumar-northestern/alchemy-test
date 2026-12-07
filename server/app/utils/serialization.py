"""Coerce numpy / pandas values into JSON-safe Python types."""

import math

import numpy as np


def to_float(val) -> float | None:
    """A finite float, or None for NaN, inf, and anything non-numeric."""
    try:
        v = val.item() if hasattr(val, "item") else val
        f = float(v)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except Exception:
        return None


def to_native(v):
    """Coerce numpy / pandas scalars to native Python types for JSON (NaN becomes None)."""
    if v is None:
        return None
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, (float, np.floating)):
        fv = float(v)
        return None if fv != fv else fv
    return v
