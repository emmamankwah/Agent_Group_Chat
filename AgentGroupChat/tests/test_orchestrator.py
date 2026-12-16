"""Unit tests for mention routing, delta prompts, parallel runs, and follow-up caps."""

from __future__ import annotations

import asyncio

from backend.adapters.base import AdapterResult
from backend.models import AgentId, Message, Room, RoomSettings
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
