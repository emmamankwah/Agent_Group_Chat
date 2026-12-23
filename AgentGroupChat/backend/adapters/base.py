"""Shared CLI adapter primitives, process management, and JSONL parsing helpers."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import subprocess
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger("agentgroupchat.adapters")

OnDeltaCallback = Callable[[str], Awaitable[None]]
OnStdoutLineCallback = Callable[[str], Awaitable[None]]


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
        on_delta: OnDeltaCallback | None = None,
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


def inspect_executable(executable: str) -> dict[str, str | bool | None]:
    """Check whether a configured CLI executable exists and return diagnostics."""
    resolved = executable if os.path.isfile(executable) else shutil.which(executable)
    return {
        "configured": executable,
        "resolved": resolved,
        "available": bool(resolved),
    }


def truncate_prompt_preserving_header(prompt: str, max_chars: int) -> str:
    """Trim oversized prompts by preserving the header (rules/workspace) and newest tail."""
    if len(prompt) <= max_chars:
        return prompt
    marker = "\n\n...[earlier messages omitted for length]...\n\n"
    budget = max_chars - len(marker)
    if budget <= 200:
        return prompt[-max_chars:]
    head_len = min(int(budget * 0.35), 2200)
    tail_len = budget - head_len
    return f"{prompt[:head_len].rstrip()}{marker}{prompt[-tail_len:].lstrip()}"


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


def parse_json_line(line: str) -> dict | None:
    """Parse a single NDJSON line into a dict, or return None."""
    stripped = line.strip()
    if not stripped.startswith("{"):
        return None
    try:
        obj = json.loads(stripped)
    except json.JSONDecodeError:
        return None
    return obj if isinstance(obj, dict) else None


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


async def _read_stream_lines(
    stream: asyncio.StreamReader,
    on_line: OnStdoutLineCallback,
    chunks_out: list[str],
) -> None:
    """Incrementally read UTF-8 lines of arbitrary length without hitting StreamReader line limits."""
    buf = bytearray()
    while True:
        chunk = await stream.read(8192)
        if not chunk:
            break
        buf.extend(chunk)
        while True:
            nl = buf.find(b"\n")
            if nl < 0:
                break
            raw_line = bytes(buf[: nl + 1])
            del buf[: nl + 1]
            decoded = raw_line.decode("utf-8", errors="replace")
            chunks_out.append(decoded)
            try:
                await on_line(decoded)
            except Exception as exc:
                logger.debug("Ignoring stdout line callback error: %s", exc)
    if buf:
        decoded = bytes(buf).decode("utf-8", errors="replace")
        chunks_out.append(decoded)
        try:
            await on_line(decoded)
        except Exception as exc:
            logger.debug("Ignoring final stdout line callback error: %s", exc)


async def run_cli_process(
    cmd: list[str],
    cwd: str,
    stdin_text: str | None,
    timeout_seconds: int,
    active_procs: set[asyncio.subprocess.Process] | None = None,
    on_stdout_line: OnStdoutLineCallback | None = None,
) -> tuple[int, str, str]:
    """Run a CLI subprocess asynchronously with optional real-time stdout line streaming."""
    if not cmd:
        return (-1, "", "Empty CLI command.")
    if cwd and not os.path.isdir(cwd):
        logger.warning("Workspace directory missing before CLI launch: %s", cwd)
        return (-1, "", f"Workspace directory does not exist: {cwd}")

    creationflags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=cwd or None,
            stdin=asyncio.subprocess.PIPE if stdin_text is not None else asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=creationflags,
        )
    except FileNotFoundError:
        logger.error("CLI executable not found: %s", cmd[0])
        return (
            -1,
            "",
            f"CLI executable not found: '{cmd[0]}'. Ensure it is installed and available on PATH.",
        )
    except PermissionError as exc:
        logger.error("Permission denied launching CLI %s: %s", cmd[0], exc)
        return (-1, "", f"Permission denied launching '{cmd[0]}': {exc}")

    if active_procs is not None:
        active_procs.add(proc)

    try:
        if on_stdout_line is None or proc.stdout is None or proc.stderr is None:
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

        async def _stream_exchange() -> tuple[int, str, str]:
            if stdin_text is not None and proc.stdin is not None:
                try:
                    proc.stdin.write(stdin_text.encode("utf-8"))
                    await proc.stdin.drain()
                except BrokenPipeError:
                    pass
                finally:
                    try:
                        proc.stdin.close()
                    except Exception:
                        pass

            stdout_chunks: list[str] = []
            stderr_task = asyncio.create_task(proc.stderr.read())
            stdout_task = asyncio.create_task(
                _read_stream_lines(proc.stdout, on_stdout_line, stdout_chunks)
            )
            await asyncio.gather(stdout_task, stderr_task)
            rc = await proc.wait()
            stderr_b = stderr_task.result()
            return (
                rc or 0,
                "".join(stdout_chunks),
                stderr_b.decode("utf-8", errors="replace"),
            )

        return await asyncio.wait_for(_stream_exchange(), timeout=timeout_seconds)
    except asyncio.TimeoutError:
        logger.warning("CLI process timed out after %ss: %s", timeout_seconds, cmd[0])
        await terminate_process_tree(proc)
        return (-1, "", f"Timed out after {timeout_seconds}s")
    except asyncio.CancelledError:
        await terminate_process_tree(proc)
        raise
    finally:
        if active_procs is not None:
            active_procs.discard(proc)
