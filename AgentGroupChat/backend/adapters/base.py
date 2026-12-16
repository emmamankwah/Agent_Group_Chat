"""Shared CLI adapter primitives, process management, and JSONL parsing helpers."""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from typing import Protocol


@dataclass
class AdapterResult:
    """Result returned by a single agent CLI turn."""

    text: str
    session_id: str | None = None
    error: str | None = None


class AgentAdapter(Protocol):
    """Protocol implemented by each AI CLI adapter."""

    agent_id: str

    async def run_turn(
        self,
        prompt: str,
        workspace_path: str,
        session_id: str | None = None,
        read_only: bool = True,
        timeout_seconds: int = 180,
        active_procs: set[asyncio.subprocess.Process] | None = None,
        restrict_to_workspace: bool = False,
        extra_dirs: list[str] | None = None,
    ) -> AdapterResult:
        """Execute one turn against the CLI and return parsed text + session ID."""
        ...


def resolve_executable(*candidates: str) -> str:
    """Resolve the first available executable on PATH (preferring .exe/.cmd on Windows)."""
    for candidate in candidates:
        found = shutil.which(candidate)
        if found:
            return found
    return candidates[0]


def parse_json_lines(raw: str) -> list[dict]:
    """Parse newline-delimited JSON objects, ignoring non-JSON log lines."""
    events: list[dict] = []
    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped.startswith("{"):
            continue
        try:
            obj = json.loads(stripped)
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            events.append(obj)
    return events


async def terminate_process_tree(proc: asyncio.subprocess.Process) -> None:
    """Terminate a subprocess (and its Windows child tree if applicable)."""
    if proc.returncode is not None:
        return
    if os.name == "nt":
        try:
            killer = await asyncio.create_subprocess_exec(
                "taskkill",
                "/PID",
                str(proc.pid),
                "/T",
                "/F",
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await asyncio.wait_for(killer.wait(), timeout=5)
            return
        except Exception:
            pass
    try:
        proc.terminate()
        await asyncio.wait_for(proc.wait(), timeout=3)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


async def run_cli_process(
    cmd: list[str],
    cwd: str,
    stdin_text: str | None,
    timeout_seconds: int,
    active_procs: set[asyncio.subprocess.Process] | None = None,
) -> tuple[int, str, str]:
    """Run a CLI subprocess asynchronously with clean stdin handling and cancellation."""
    creationflags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=cwd if os.path.isdir(cwd) else None,
        stdin=asyncio.subprocess.PIPE if stdin_text is not None else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        creationflags=creationflags,
    )
    if active_procs is not None:
        active_procs.add(proc)

    try:
        stdin_bytes = stdin_text.encode("utf-8") if stdin_text is not None else None
        stdout_b, stderr_b = await asyncio.wait_for(
            proc.communicate(input=stdin_bytes),
            timeout=timeout_seconds,
        )
        return (
            proc.returncode or 0,
            stdout_b.decode("utf-8", errors="replace"),
            stderr_b.decode("utf-8", errors="replace"),
        )
    except asyncio.TimeoutError:
        await terminate_process_tree(proc)
        return (-1, "", f"Timed out after {timeout_seconds}s")
    except asyncio.CancelledError:
        await terminate_process_tree(proc)
        raise
    finally:
        if active_procs is not None:
            active_procs.discard(proc)
