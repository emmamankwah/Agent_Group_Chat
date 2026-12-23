"""OpenCode (`opencode.cmd`) CLI adapter."""

from __future__ import annotations

import asyncio

from .base import (
    AdapterResult,
    OnDeltaCallback,
    parse_json_line,
    parse_json_lines,
    resolve_executable,
    run_cli_process,
)


def parse_opencode_output(stdout: str, stderr: str, returncode: int) -> AdapterResult:
    """Extract sessionID and assistant text from `opencode run --format json` output."""
    events = parse_json_lines(stdout)
    session_id: str | None = None
    texts: list[str] = []
    error_msg: str | None = None

    for ev in events:
        sid = ev.get("sessionID") or ev.get("session_id")
        if isinstance(sid, str):
            session_id = sid

        ev_type = ev.get("type")
        if ev_type == "text" and isinstance(ev.get("part"), dict):
            part_text = ev["part"].get("text")
            if isinstance(part_text, str) and part_text.strip():
                texts.append(part_text)
        elif ev_type == "error":
            err = ev.get("error") or ev.get("message")
            if isinstance(err, dict):
                err = err.get("message") or str(err)
            if err:
                error_msg = str(err)

    text = "\n\n".join(t.strip() for t in texts if t.strip()).strip()
    if returncode != 0 and not text:
        err = error_msg or stderr.strip() or stdout.strip() or f"opencode exited with code {returncode}"
        return AdapterResult(text="", session_id=session_id, error=err)
    if not text and error_msg:
        return AdapterResult(text="", session_id=session_id, error=error_msg)
    return AdapterResult(text=text or "(no response)", session_id=session_id)


class OpenCodeAdapter:
    """Adapter invoking local `opencode.cmd run --format json`."""

    agent_id = "opencode"

    def __init__(self, executable: str | None = None) -> None:
        self.executable = executable or resolve_executable("opencode.cmd", "opencode")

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
        cmd = [
            self.executable,
            "run",
            "--format",
            "json",
            "--dir",
            workspace_path,
        ]
        if session_id:
            cmd.extend(["--session", session_id])
        if not read_only:
            cmd.append("--auto")

        texts: list[str] = []

        async def _on_line(line: str) -> None:
            if on_delta is None:
                return
            ev = parse_json_line(line)
            if not ev:
                return
            if ev.get("type") == "text" and isinstance(ev.get("part"), dict):
                part_text = ev["part"].get("text")
                if isinstance(part_text, str) and part_text.strip():
                    texts.append(part_text.strip())
                    await on_delta("\n\n".join(texts))

        kwargs: dict = {
            "cmd": cmd,
            "cwd": workspace_path,
            "stdin_text": prompt,
            "timeout_seconds": timeout_seconds,
            "active_procs": active_procs,
        }
        if on_delta is not None:
            kwargs["on_stdout_line"] = _on_line

        rc, stdout, stderr = await run_cli_process(**kwargs)
        return parse_opencode_output(stdout, stderr, rc)
