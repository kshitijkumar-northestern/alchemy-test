"""Tools ("skills") Gemini can call while answering: live market data and Soros-style analysis.

Each skill is a plain function returning a JSON-able dict. Failures come back as
``{"error": ...}`` so the model can explain them instead of the chat request failing.
"""

from .declarations import DECLARATIONS
from .registry import SKILL_NAMES, execute_skill

__all__ = ["DECLARATIONS", "SKILL_NAMES", "execute_skill"]
