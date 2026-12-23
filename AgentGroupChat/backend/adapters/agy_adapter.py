"""Antigravity (`agy.exe`) CLI adapter."""

from __future__ import annotations

import asyncio

from .base import (
    AdapterResult,
    OnDeltaCallback,
    parse_json_line,
    parse_json_lines,
    resolve_executable,
    run_cli_process,
    truncate_prompt_preserving_header,
)


def parse_agy_output(stdout: str, stderr: str, returncode: int) -> AdapterResult:
    """Extract assistant response text and conversation_id from `agy --output-format=stream-json`."""
    events = parse_json_lines(stdout)
    session_id: str | None = None
    result_text: str | None = None
    deltas: list[str] = []
    error_msg: str | None = None

    for ev in events:
        if isinstance(ev.get("conversation_id"), str):
            session_id = ev["conversation_id"]

        event_type = ev.get("event")
        if event_type == "result" and isinstance(ev.get("result"), dict):
            res = ev["result"]
            if isinstance(res.get("conversation_id"), str):
                session_id = res["conversation_id"]
            if isinstance(res.get("response"), str):
                result_text = res["response"]
            if res.get("status") not in (None, "SUCCESS"):
                error_msg = str(res.get("error") or res.get("status"))
        elif event_type == "step_update" and isinstance(ev.get("step_update"), dict):
            su = ev["step_update"]
            if isinstance(su.get("conversation_id"), str):
                session_id = su["conversation_id"]
            if su.get("step_type") == "agent_response" and isinstance(su.get("text_delta"), str):
                deltas.append(su["text_delta"])

    text = (result_text if result_text is not None else "".join(deltas)).strip()
    if returncode != 0 and not text:
        err = error_msg or stderr.strip() or stdout.strip() or f"agy exited with code {returncode}"
        return AdapterResult(text="", session_id=session_id, error=err)
    if not text and error_msg:
        return AdapterResult(text="", session_id=session_id, error=error_msg)
    return AdapterResult(text=text or "(no response)", session_id=session_id)


class AgyAdapter:
    """Adapter invoking local `agy.exe` via stream-json stdin/stdout."""

    agent_id = "agy"

    def __init__(self, executable: str | None = None) -> None:
        self.executable = executable or resolve_executable("agy.exe", "agy")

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
        # Pass prompt attached to --print= so --print never swallows adjacent flags.
        # Keep --disable-slash-commands so chat text containing '/...' isn't expanded as a CLI command.
        # Preserve the opening header (workspace/safety rules) when trimming long prompts.
        safe_prompt = truncate_prompt_preserving_header(prompt, 6500)
        cmd = [
            self.executable,
            "--output-format=stream-json",
            "--disable-slash-commands",
        ]
        if read_only:
            if restrict_to_workspace:
                cmd.append("--sandbox")
            else:
                cmd.append("--mode=plan")
        else:
            if restrict_to_workspace:
                cmd.append("--mode=accept-edits")
            else:
                cmd.extend(["--mode=auto", "--dangerously-skip-permissions"])
        for extra_dir in extra_dirs or []:
            cmd.extend(["--add-dir", extra_dir])
        if session_id:
            cmd.append(f"--resume={session_id}")
        cmd.append(f"--print={safe_prompt}")

        deltas: list[str] = []

        async def _on_line(line: str) -> None:
            if on_delta is None:
                return
            ev = parse_json_line(line)
            if not ev:
                return
            event_type = ev.get("event")
            if event_type == "step_update" and isinstance(ev.get("step_update"), dict):
                su = ev["step_update"]
                if su.get("step_type") == "agent_response" and isinstance(su.get("text_delta"), str):
                    deltas.append(su["text_delta"])
                    await on_delta("".join(deltas))
            elif event_type == "result" and isinstance(ev.get("result"), dict):
                resp = ev["result"].get("response")
                if isinstance(resp, str) and resp.strip():
                    await on_delta(resp.strip())

        kwargs: dict = {
            "cmd": cmd,
            "cwd": workspace_path,
            "stdin_text": None,
            "timeout_seconds": timeout_seconds,
            "active_procs": active_procs,
        }
        if on_delta is not None:
            kwargs["on_stdout_line"] = _on_line

        rc, stdout, stderr = await run_cli_process(**kwargs)
        return parse_agy_output(stdout, stderr, rc)
