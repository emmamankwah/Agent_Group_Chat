"""Unit tests for agy, codex, and opencode JSON/NDJSON parsers."""

from __future__ import annotations

import asyncio
import json

from backend.adapters import (
    AgyAdapter,
    CodexAdapter,
    OpenCodeAdapter,
    parse_agy_output,
    parse_codex_output,
    parse_opencode_output,
)
from backend.adapters.base import run_cli_process, truncate_prompt_preserving_header


def test_parse_agy_output_result_and_deltas() -> None:
    stdout = "\n".join(
        [
            json.dumps({"event": "init", "conversation_id": "agy-conv-123"}),
            json.dumps(
                {
                    "event": "step_update",
                    "step_update": {
                        "conversation_id": "agy-conv-123",
                        "step_type": "agent_response",
                        "text_delta": "Hello @codex",
                    },
                }
            ),
            json.dumps(
                {
                    "event": "result",
                    "result": {
                        "conversation_id": "agy-conv-123",
                        "status": "SUCCESS",
                        "response": "Hello @codex!\n",
                    },
                }
            ),
        ]
    )
    res = parse_agy_output(stdout, "", 0)
    assert res.error is None
    assert res.session_id == "agy-conv-123"
    assert res.text == "Hello @codex!"


def test_parse_codex_output_thread_and_agent_message() -> None:
    stdout = "\n".join(
        [
            "WARNING: non-json noise",
            json.dumps({"type": "thread.started", "thread_id": "codex-thread-99"}),
            json.dumps({"type": "turn.started"}),
            json.dumps(
                {
                    "type": "item.completed",
                    "item": {"id": "item_0", "type": "agent_message", "text": "Looks good @opencode"},
                }
            ),
        ]
    )
    res = parse_codex_output(stdout, "", 0)
    assert res.error is None
    assert res.session_id == "codex-thread-99"
    assert res.text == "Looks good @opencode"


def test_parse_opencode_output_session_and_parts() -> None:
    stdout = "\n".join(
        [
            json.dumps({"type": "step_start", "sessionID": "ses_abc123"}),
            json.dumps(
                {
                    "type": "text",
                    "sessionID": "ses_abc123",
                    "part": {"type": "text", "text": "Agreed with @agy!"},
                }
            ),
            json.dumps({"type": "step_finish", "sessionID": "ses_abc123"}),
        ]
    )
    res = parse_opencode_output(stdout, "", 0)
    assert res.error is None
    assert res.session_id == "ses_abc123"
    assert res.text == "Agreed with @agy!"


def test_parsers_handle_nonzero_exit_error() -> None:
    assert parse_agy_output("", "boom", 1).error == "boom"
    assert parse_codex_output("", "auth failed", 1).error == "auth failed"
    assert parse_opencode_output("", "bad args", 1).error == "bad args"


def test_adapters_unrestricted_vs_restricted_flags(monkeypatch) -> None:
    captured_cmds: list[list[str]] = []

    async def fake_run_cli_process(cmd, cwd, stdin_text, timeout_seconds, active_procs=None):
        captured_cmds.append(list(cmd))
        return 0, "", ""

    monkeypatch.setattr("backend.adapters.agy_adapter.run_cli_process", fake_run_cli_process)
    monkeypatch.setattr("backend.adapters.codex_adapter.run_cli_process", fake_run_cli_process)
    monkeypatch.setattr("backend.adapters.opencode_adapter.run_cli_process", fake_run_cli_process)

    async def _run() -> None:
        agy = AgyAdapter("agy")
        codex = CodexAdapter("codex")
        opencode = OpenCodeAdapter("opencode")

        await agy.run_turn(
            "check external",
            r"C:\ws",
            read_only=False,
            restrict_to_workspace=False,
            extra_dirs=[r"C:\other"],
        )
        await agy.run_turn("check locked", r"C:\ws", read_only=True, restrict_to_workspace=True)

        await codex.run_turn(
            "edit external",
            r"C:\ws",
            read_only=False,
            restrict_to_workspace=False,
            extra_dirs=[r"C:\other"],
        )
        await codex.run_turn(
            "resume external",
            r"C:\ws",
            session_id="thr-1",
            read_only=False,
            restrict_to_workspace=False,
        )
        await codex.run_turn("locked", r"C:\ws", read_only=True, restrict_to_workspace=True)

        await opencode.run_turn("edit external", r"C:\ws", read_only=False, restrict_to_workspace=False)

    asyncio.run(_run())

    agy_unrestricted, agy_locked, codex_unrestricted, codex_resume, codex_locked, oc_unrestricted = captured_cmds

    assert "--sandbox" not in agy_unrestricted
    assert "--mode=auto" in agy_unrestricted
    assert "--dangerously-skip-permissions" in agy_unrestricted
    assert agy_unrestricted[agy_unrestricted.index("--add-dir") + 1] == r"C:\other"
    assert "--sandbox" in agy_locked

    assert "--dangerously-bypass-approvals-and-sandbox" in codex_unrestricted
    assert codex_unrestricted[codex_unrestricted.index("--add-dir") + 1] == r"C:\other"
    assert "--dangerously-bypass-approvals-and-sandbox" in codex_resume
    assert "-s" in codex_locked and "read-only" in codex_locked

    assert "--auto" in oc_unrestricted


def test_codex_workspace_write_when_restricted_and_resume_sandbox(monkeypatch) -> None:
    captured: list[list[str]] = []

    async def fake_run_cli_process(cmd, cwd, stdin_text, timeout_seconds, active_procs=None):
        captured.append(list(cmd))
        return 0, "", ""

    monkeypatch.setattr("backend.adapters.codex_adapter.run_cli_process", fake_run_cli_process)

    async def _run() -> None:
        codex = CodexAdapter("codex")
        await codex.run_turn("edit scoped", r"C:\ws", read_only=False, restrict_to_workspace=True)
        await codex.run_turn(
            "resume readonly", r"C:\ws", session_id="thr-2", read_only=True, restrict_to_workspace=True
        )
        await codex.run_turn(
            "resume scoped write",
            r"C:\ws",
            session_id="thr-3",
            read_only=False,
            restrict_to_workspace=True,
        )

    asyncio.run(_run())
    scoped_new, resume_ro, resume_scoped = captured
    assert "-s" in scoped_new and scoped_new[scoped_new.index("-s") + 1] == "workspace-write"
    assert 'sandbox_mode="read-only"' in resume_ro
    assert 'sandbox_mode="workspace-write"' in resume_scoped


def test_truncate_prompt_preserves_header_and_latest_tail() -> None:
    header = "SYSTEM RULES: Workspace is in READ-ONLY mode.\n"
    middle = "older line\n" * 1000
    tail = "\n[You]: LATEST QUESTION"
    trimmed = truncate_prompt_preserving_header(header + middle + tail, max_chars=800)
    assert len(trimmed) <= 800
    assert trimmed.startswith("SYSTEM RULES: Workspace is in READ-ONLY mode.")
    assert trimmed.endswith("[You]: LATEST QUESTION")
    assert "earlier messages omitted" in trimmed


def test_run_cli_process_missing_executable_and_cwd(tmp_path) -> None:
    async def _run() -> None:
        rc1, _, err1 = await run_cli_process(
            ["definitely_nonexistent_cli_binary_xyz_999"], str(tmp_path), None, 5
        )
        assert rc1 == -1
        assert "CLI executable not found" in err1

        rc2, _, err2 = await run_cli_process(
            ["cmd"], str(tmp_path / "does_not_exist"), None, 5
        )
        assert rc2 == -1
        assert "Workspace directory does not exist" in err2

    asyncio.run(_run())


def test_adapters_stream_live_deltas(monkeypatch) -> None:
    agy_lines = [
        json.dumps({"event": "init", "conversation_id": "agy-s1"}) + "\n",
        json.dumps(
            {
                "event": "step_update",
                "step_update": {"step_type": "agent_response", "text_delta": "Hel"},
            }
        )
        + "\n",
        json.dumps(
            {
                "event": "step_update",
                "step_update": {"step_type": "agent_response", "text_delta": "lo!"},
            }
        )
        + "\n",
        json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": "Hello!"}}) + "\n",
    ]

    async def fake_run(cmd, cwd, stdin_text, timeout_seconds, active_procs=None, on_stdout_line=None):
        for line in agy_lines:
            if on_stdout_line:
                await on_stdout_line(line)
        return 0, "".join(agy_lines), ""

    monkeypatch.setattr("backend.adapters.agy_adapter.run_cli_process", fake_run)

    async def _run() -> None:
        seen: list[str] = []

        async def on_delta(text: str) -> None:
            seen.append(text)

        res = await AgyAdapter("agy").run_turn("hi", r"C:\ws", on_delta=on_delta)
        assert res.text == "Hello!"
        assert seen[0] == "Hel"
        assert "Hello!" in seen

    asyncio.run(_run())
