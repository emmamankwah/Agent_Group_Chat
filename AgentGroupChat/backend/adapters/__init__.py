"""CLI adapters package."""

from .agy_adapter import AgyAdapter, parse_agy_output
from .base import AdapterResult, AgentAdapter
from .codex_adapter import CodexAdapter, parse_codex_output
from .opencode_adapter import OpenCodeAdapter, parse_opencode_output

__all__ = [
    "AdapterResult",
    "AgentAdapter",
    "AgyAdapter",
    "CodexAdapter",
    "OpenCodeAdapter",
    "parse_agy_output",
    "parse_codex_output",
    "parse_opencode_output",
]
