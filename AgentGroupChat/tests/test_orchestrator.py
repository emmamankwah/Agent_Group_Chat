"""Unit tests for mention routing, delta prompts, parallel runs, and follow-up caps."""

from __future__ import annotations

import asyncio

from backend.adapters.base import AdapterResult
from backend.models import AgentId, Attachment, Message, Room, RoomSettings
from backend.orchestrator import (
    ChatOrchestrator,
    build_agent_prompt,
    extract_pointed_dirs,
    parse_mentions,
    resolve_followup_targets,
    resolve_user_targets,
)


class FakeAdapter:
    """In-memory fake CLI adapter for deterministic orchestration tests."""

    def __init__(self, agent_id: AgentId, replies: list[str], delay: float = 0.0) -> None:
        self.agent_id = agent_id
        self._replies = list(replies)
        self._delay = delay
        self.prompts: list[str] = []
        self.sessions_received: list[str | None] = []

    async def run_turn(
        self,
        prompt: str,
        workspace_path: str,
        session_id: str | None = None,
        read_only: bool = True,
        timeout_seconds: int = 180,
        active_procs=None,
    ) -> AdapterResult:
        self.prompts.append(prompt)
        self.sessions_received.append(session_id)
        if self._delay:
            await asyncio.sleep(self._delay)
        text = self._replies.pop(0) if self._replies else "done"
        return AdapterResult(text=text, session_id=f"{self.agent_id}-sess-1")


def test_parse_mentions_and_user_targets() -> None:
    assert parse_mentions("Hey @Codex and @antigravity, check email a@b.com") == ["codex", "agy"]
    assert resolve_user_targets("hello everyone") == ["agy", "codex", "opencode"]
    assert resolve_user_targets("@opencode thoughts?") == ["opencode"]
    assert resolve_user_targets("why?", reply_to_sender="codex") == ["codex"]
    assert resolve_user_targets("@all thoughts?", reply_to_sender="codex") == [
        "agy",
        "codex",
        "opencode",
    ]


def test_resolve_followup_targets_ignores_self_mention() -> None:
    msgs = [
        Message(sender="agy", text="I agree with @agy and want @codex to verify."),
        Message(sender="codex", text="No follow-up needed."),
    ]
    assert resolve_followup_targets(msgs) == ["codex"]


def test_parallel_run_with_followup_preserves_unseen_messages() -> None:
    async def _run() -> None:
        agy = FakeAdapter("agy", ["Hey @codex check this!", "Got it."], delay=0.01)
        codex = FakeAdapter("codex", ["Initial codex take.", "Saw your ping @agy!"], delay=0.03)
        opencode = FakeAdapter("opencode", ["Initial opencode take."], delay=0.02)

        orch = ChatOrchestrator(adapters={"agy": agy, "codex": codex, "opencode": opencode})
        room = Room(
            id="test-room",
            name="Test Room",
            settings=RoomSettings(execution_mode="parallel", max_followup_rounds=2),
            messages=[Message(sender="user", text="@all let's test")],
        )
        lock = asyncio.Lock()
        events: list[dict] = []

        async def broadcast(ev: dict) -> None:
            events.append(ev)

        await orch.run_rounds(
            room=room,
            initial_targets=["agy", "codex", "opencode"],
            broadcast=broadcast,
            save_fn=lambda r: r,
            lock=lock,
            allow_followups=True,
        )

        # Round 0: all 3 replied. Round 1: codex replied to agy's @codex.
        # Round 2: agy replied to codex's @agy. Max hops=2 stops there.
        assert len(agy.prompts) == 2
        assert len(codex.prompts) == 2
        assert len(opencode.prompts) == 1

        # Critical check: even though agy finished BEFORE codex in Round 0,
        # codex MUST still receive agy's Round 0 message in Round 1!
        assert "Hey @codex check this!" in codex.prompts[1]
        assert "Initial opencode take." in codex.prompts[1]
        assert "Initial codex take." not in codex.prompts[1]
        assert codex.sessions_received == [None, "codex-sess-1"]

    asyncio.run(_run())


def test_build_agent_prompt_includes_quote_context() -> None:
    m1 = Message(id="m1", sender="opencode", text="We should cache tokens in Redis.")
    m2 = Message(id="m2", sender="user", text="@codex agree?", reply_to_id="m1")
    room = Room(id="r1", name="R1", messages=[m1, m2])
    prompt, consumed = build_agent_prompt(room, "codex", [m1, m2], has_session=False)
    assert consumed == ["m1", "m2"]
    assert 'replying to OpenCode: "We should cache tokens in Redis."' in prompt
    assert "Folder access is UNRESTRICTED" in prompt


def test_extract_pointed_dirs_and_restricted_prompt(tmp_path) -> None:
    primary = tmp_path / "FocusFlow"
    external = tmp_path / "hackerrank"
    extra = tmp_path / "shared"
    primary.mkdir()
    external.mkdir()
    extra.mkdir()
    target_file = external / "problem_statement.md"
    target_file.write_text("hi", encoding="utf-8")

    room = Room(
        id="r2",
        name="R2",
        settings=RoomSettings(
            workspace_path=str(primary),
            extra_workspace_paths=[str(extra)],
            restrict_to_workspace=False,
        ),
        messages=[Message(sender="user", text=f"Please inspect `{target_file}` and {primary}")],
    )
    dirs = extract_pointed_dirs(room, room.messages)
    assert str(extra.resolve()) in dirs
    assert str(external.resolve()) in dirs
    assert str(primary.resolve()) not in dirs

    room.settings.restrict_to_workspace = True
    assert extract_pointed_dirs(room, room.messages) == [str(extra.resolve())]
    restricted_prompt, _ = build_agent_prompt(room, "agy", room.messages, has_session=False)
    assert "Restrict file access to the workspace directory" in restricted_prompt


def test_build_agent_prompt_and_dirs_include_attachments(tmp_path) -> None:
    ws = tmp_path / "ws"
    uploads = tmp_path / "uploads" / "room1"
    ws.mkdir()
    uploads.mkdir(parents=True)
    img_file = uploads / "abc_diagram.png"
    img_file.write_bytes(b"\x89PNG\r\n\x1a\n")

    att = Attachment(
        id="abc",
        name="diagram.png",
        stored_name="abc_diagram.png",
        mime_type="image/png",
        size=2048,
        is_image=True,
        url="/api/rooms/room1/attachments/abc_diagram.png",
        local_path=str(img_file),
    )
    msg = Message(sender="user", text="Check this image", attachments=[att])
    room = Room(
        id="room1",
        name="Design",
        settings=RoomSettings(workspace_path=str(ws), restrict_to_workspace=True),
        messages=[msg],
    )

    dirs = extract_pointed_dirs(room, room.messages)
    assert str(uploads.resolve()) in dirs

    prompt, _ = build_agent_prompt(room, "codex", room.messages, has_session=False)
    assert "[image] diagram.png" in prompt
    assert str(img_file) in prompt


def test_stale_session_auto_retries_with_fresh_session() -> None:
    class FlakyResumeAdapter:
        agent_id = "codex"

        def __init__(self) -> None:
            self.calls: list[tuple[str | None, str]] = []

        async def run_turn(
            self,
            prompt: str,
            workspace_path: str,
            session_id: str | None = None,
            read_only: bool = True,
            timeout_seconds: int = 180,
            active_procs=None,
        ) -> AdapterResult:
            self.calls.append((session_id, prompt))
            if session_id == "expired-thread-1":
                return AdapterResult(text="", session_id=session_id, error="Thread not found")
            return AdapterResult(text="Recovered cleanly!", session_id="fresh-thread-2")

    async def _run() -> None:
        adapter = FlakyResumeAdapter()
        orch = ChatOrchestrator(adapters={"codex": adapter})
        room = Room(
            id="r-stale",
            name="Stale Test",
            session_ids={"agy": None, "codex": "expired-thread-1", "opencode": None},
            messages=[Message(sender="user", text="@codex ping")],
        )
        events: list[dict] = []

        async def broadcast(ev: dict) -> None:
            events.append(ev)

        await orch.run_rounds(
            room=room,
            initial_targets=["codex"],
            broadcast=broadcast,
            save_fn=lambda r: r,
            lock=asyncio.Lock(),
            allow_followups=False,
        )
        assert len(adapter.calls) == 2
        assert adapter.calls[0][0] == "expired-thread-1"
        assert adapter.calls[1][0] is None
        assert room.session_ids["codex"] == "fresh-thread-2"
        assert room.messages[-1].text == "Recovered cleanly!"
        assert room.messages[-1].is_error is False

    asyncio.run(_run())


def test_orchestrator_streams_deltas_with_matching_final_message_id() -> None:
    class StreamingAdapter:
        agent_id = "agy"

        async def run_turn(
            self,
            prompt: str,
            workspace_path: str,
            session_id: str | None = None,
            read_only: bool = True,
            timeout_seconds: int = 180,
            active_procs=None,
            on_delta=None,
        ) -> AdapterResult:
            if on_delta:
                await on_delta("Hello")
                await asyncio.sleep(0.08)
                await on_delta("Hello world")
            return AdapterResult(text="Hello world", session_id="agy-s99")

    async def _run() -> None:
        orch = ChatOrchestrator(adapters={"agy": StreamingAdapter()})
        room = Room(
            id="r-stream",
            name="Stream Test",
            messages=[Message(sender="user", text="@agy hi")],
        )
        events: list[dict] = []

        async def broadcast(ev: dict) -> None:
            events.append(ev)

        await orch.run_rounds(
            room=room,
            initial_targets=["agy"],
            broadcast=broadcast,
            save_fn=lambda r: r,
            lock=asyncio.Lock(),
            allow_followups=False,
        )

        deltas = [ev for ev in events if ev["type"] == "message_delta"]
        added = [ev for ev in events if ev["type"] == "message_added"]
        assert len(deltas) >= 1
        assert deltas[0]["text"] == "Hello"
        assert len(added) == 1
        assert added[0]["message"]["id"] == deltas[0]["message_id"]
        assert added[0]["message"]["text"] == "Hello world"

    asyncio.run(_run())


def test_default_settings_stop_after_single_answer_without_looping() -> None:
    async def _run() -> None:
        agy = FakeAdapter("agy", ["Here is the answer. @codex @opencode"])
        codex = FakeAdapter("codex", ["Agreed! @agy"])
        opencode = FakeAdapter("opencode", ["Sounds good @all"])

        orch = ChatOrchestrator(adapters={"agy": agy, "codex": codex, "opencode": opencode})
        room = Room(
            id="r-no-loop",
            name="No Loop",
            messages=[Message(sender="user", text="Explain this function")],
        )
        assert room.settings.max_followup_rounds == 0

        events: list[dict] = []

        async def broadcast(ev: dict) -> None:
            events.append(ev)

        await orch.run_rounds(
            room=room,
            initial_targets=["agy", "codex", "opencode"],
            broadcast=broadcast,
            save_fn=lambda r: r,
            lock=asyncio.Lock(),
            allow_followups=True,
        )

        # Each agent answers once and stops — zero follow-up loop!
        assert len(agy.prompts) == 1
        assert len(codex.prompts) == 1
        assert len(opencode.prompts) == 1
        assert any(ev["type"] == "run_finished" for ev in events)

    asyncio.run(_run())


def test_followup_targets_ignore_code_mentions_and_failed_agents() -> None:
    msgs = [
        Message(
            sender="agy",
            text="Use `@codex` in inline code or:\n```js\n// @opencode @all\n```\nDone.",
        ),
        Message(sender="codex", text="[Error] Quota reached", is_error=True),
        Message(sender="opencode", text="Handing over to @codex now."),
    ]
    assert resolve_followup_targets(msgs[:1]) == []
    assert resolve_followup_targets(msgs, exclude_agents={"codex"}) == []
