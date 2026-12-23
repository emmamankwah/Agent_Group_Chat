"""Codex (`codex.cmd`) CLI adapter."""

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


def parse_codex_output(stdout: str, stderr: str, returncode: int) -> AdapterResult:
    """Extract thread_id and final agent_message text from `codex exec --json` output."""
    events = parse_json_lines(stdout)
    session_id: str | None = None
    messages: list[str] = []
    error_msg: str | None = None

    for ev in events:
        ev_type = ev.get("type")
        if ev_type == "thread.started" and isinstance(ev.get("thread_id"), str):
            session_id = ev["thread_id"]
        elif ev_type == "item.completed" and isinstance(ev.get("item"), dict):
            item = ev["item"]
            if item.get("type") == "agent_message" and isinstance(item.get("text"), str):
                messages.append(item["text"])
        elif ev_type in ("error", "turn.failed"):
            err = ev.get("message") or (ev.get("error") or {}).get("message")
            if err:
                error_msg = str(err)

    text = "\n\n".join(m.strip() for m in messages if m.strip()).strip()
    if returncode != 0 and not text:
        err = error_msg or stderr.strip() or stdout.strip() or f"codex exited with code {returncode}"
        return AdapterResult(text="", session_id=session_id, error=err)
    if not text and error_msg:
        return AdapterResult(text="", session_id=session_id, error=error_msg)
    return AdapterResult(text=text or "(no response)", session_id=session_id)


class CodexAdapter:
    """Adapter invoking local `codex.cmd exec --json` / `resume --json`."""

    agent_id = "codex"

    def __init__(self, executable: str | None = None) -> None:
        self.executable = executable or resolve_executable("codex.cmd", "codex")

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
        if session_id:
            cmd = [
                self.executable,
                "exec",
                "resume",
                "--json",
                "--skip-git-repo-check",
            ]
            if not read_only and not restrict_to_workspace:
                cmd.append("--dangerously-bypass-approvals-and-sandbox")
            else:
                sandbox_mode = "read-only" if read_only else "workspace-write"
                cmd.extend(["-c", f'sandbox_mode="{sandbox_mode}"', "-c", 'approval_policy="never"'])
            cmd.extend([session_id, "-"])
        else:
            cmd = [
                self.executable,
                "exec",
                "--json",
                "--skip-git-repo-check",
            ]
            if not read_only and not restrict_to_workspace:
                cmd.append("--dangerously-bypass-approvals-and-sandbox")
            else:
                sandbox_mode = "read-only" if read_only else "workspace-write"
                cmd.extend(["-s", sandbox_mode, "-c", 'approval_policy="never"'])
            if not read_only:
                for extra_dir in extra_dirs or []:
                    cmd.extend(["--add-dir", extra_dir])
            cmd.extend(["-C", workspace_path, "-"])

        completed_messages: list[str] = []
        live_chunks: list[str] = []

        async def _on_line(line: str) -> None:
            if on_delta is None:
                return
            ev = parse_json_line(line)
            if not ev:
                return
            ev_type = ev.get("type")
            if ev_type == "item.completed" and isinstance(ev.get("item"), dict):
                item = ev["item"]
                if item.get("type") == "agent_message" and isinstance(item.get("text"), str):
                    txt = item["text"].strip()
                    if txt:
                        completed_messages.append(txt)
                        live_chunks.clear()
                        await on_delta("\n\n".join(completed_messages))
            elif ev_type == "item.updated" and isinstance(ev.get("item"), dict):
                item = ev["item"]
                if item.get("type") == "agent_message" and isinstance(item.get("text"), str):
                    prefix = "\n\n".join(completed_messages)
                    cur = item["text"].strip()
                    combined = f"{prefix}\n\n{cur}" if prefix and cur else (cur or prefix)
                    if combined:
                        await on_delta(combined)
            elif ev_type in ("item.agent_message.delta", "agent_message_delta") and isinstance(
                ev.get("delta"), str
            ):
                live_chunks.append(ev["delta"])
                prefix = "\n\n".join(completed_messages)
                cur = "".join(live_chunks)
                combined = f"{prefix}\n\n{cur}" if prefix and cur else (cur or prefix)
                if combined:
                    await on_delta(combined)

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
        return parse_codex_output(stdout, stderr, rc)
