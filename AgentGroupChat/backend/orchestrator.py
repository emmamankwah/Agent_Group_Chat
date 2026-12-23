"""Group chat orchestrator: mention routing, delta prompts, parallel turns, and follow-up hops."""

from __future__ import annotations

import asyncio
import inspect
import logging
import os
import re
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from uuid import uuid4

from .adapters import AgyAdapter, CodexAdapter, OpenCodeAdapter
from .adapters.base import AdapterResult, AgentAdapter
from .models import ALL_AGENTS, PARTICIPANT_META, AgentId, Message, Room, SenderId

logger = logging.getLogger("agentgroupchat.orchestrator")

BroadcastCallback = Callable[[dict], Awaitable[None]]
_STALE_SESSION_RE = re.compile(
    r"(session|conversation|thread).*(not found|expired|invalid|does not exist|unknown|missing)"
    r"|(not found|invalid|unknown).*(session|conversation|thread)",
    re.IGNORECASE,
)

_MENTION_ALIASES: dict[str, str] = {
    "agy": "agy",
    "antigravity": "agy",
    "codex": "codex",
    "opencode": "opencode",
    "all": "all",
    "everyone": "all",
}
_MENTION_RE = re.compile(r"(?<![A-Za-z0-9_])@([A-Za-z0-9_]+)")
_FENCED_CODE_RE = re.compile(r"```[\s\S]*?```")
_INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
_QUOTED_WIN_PATH_RE = re.compile(r"""["'`]([A-Za-z]:[\\/][^"'`\r\n]+)["'`]""")
_UNQUOTED_WIN_PATH_RE = re.compile(r"""(?<![A-Za-z0-9_])([A-Za-z]:[\\/][^\s"'`<>|*?\r\n]+)""")


def extract_pointed_dirs(room: Room, messages: list[Message]) -> list[str]:
    """Collect valid external directories from room settings and chat messages."""
    primary_key = os.path.normcase(os.path.normpath(room.settings.workspace_path))
    seen: set[str] = {primary_key}
    dirs: list[str] = []

    def _add_if_dir(raw_path: str) -> None:
        cleaned = raw_path.strip().rstrip(".,;:!?)]}")
        if not cleaned:
            return
        try:
            candidate = Path(cleaned).expanduser()
            if candidate.is_file():
                candidate = candidate.parent
            if not candidate.is_dir():
                return
            resolved = str(candidate.resolve())
        except OSError:
            return
        key = os.path.normcase(os.path.normpath(resolved))
        if key not in seen:
            seen.add(key)
            dirs.append(resolved)

    for configured in room.settings.extra_workspace_paths:
        _add_if_dir(configured)

    # Always grant read access to directories containing files/images uploaded directly into chat.
    for msg in messages:
        for att in msg.attachments:
            if att.local_path:
                _add_if_dir(att.local_path)

    if not room.settings.restrict_to_workspace:
        for msg in messages:
            for match in _QUOTED_WIN_PATH_RE.finditer(msg.text):
                _add_if_dir(match.group(1))
            for match in _UNQUOTED_WIN_PATH_RE.finditer(msg.text):
                _add_if_dir(match.group(1))

    return dirs


def parse_mentions(text: str) -> list[str]:
    """Extract normalized unique targets ('agy', 'codex', 'opencode', 'all') from text."""
    seen: list[str] = []
    for match in _MENTION_RE.finditer(text):
        key = _MENTION_ALIASES.get(match.group(1).lower())
        if key and key not in seen:
            seen.append(key)
    return seen


def resolve_user_targets(text: str, reply_to_sender: SenderId | None = None) -> list[AgentId]:
    """Determine which agents should respond to a user message."""
    mentions = parse_mentions(text)
    if "all" in mentions:
        return list(ALL_AGENTS)
    explicit: list[AgentId] = [m for m in mentions if m in ALL_AGENTS]  # type: ignore[misc]
    if explicit:
        return explicit
    if reply_to_sender in ALL_AGENTS:
        return [reply_to_sender]  # type: ignore[list-item]
    return list(ALL_AGENTS)


def _strip_code_spans(text: str) -> str:
    """Remove fenced code blocks and inline code spans before scanning for live mentions."""
    without_fences = _FENCED_CODE_RE.sub(" ", text)
    return _INLINE_CODE_RE.sub(" ", without_fences)


def resolve_followup_targets(
    round_messages: list[Message],
    exclude_agents: set[AgentId] | None = None,
) -> list[AgentId]:
    """Determine which agents were @mentioned by other agents in the finished round."""
    excluded = exclude_agents or set()
    targets: list[AgentId] = []
    for msg in round_messages:
        if msg.is_error or msg.sender == "user":
            continue
        mentions = parse_mentions(_strip_code_spans(msg.text))
        if "all" in mentions:
            for agent in ALL_AGENTS:
                if agent != msg.sender and agent not in excluded and agent not in targets:
                    targets.append(agent)
            continue
        for m in mentions:
            if m in ALL_AGENTS and m != msg.sender and m not in excluded and m not in targets:
                targets.append(m)  # type: ignore[arg-type]
    return targets


def build_agent_prompt(
    room: Room,
    agent_id: AgentId,
    snapshot_messages: list[Message],
    has_session: bool,
) -> tuple[str, list[str]]:
    """Build the delta prompt from unseen messages and return `(prompt, consumed_msg_ids)`."""
    seen_set = set(room.seen_msg_ids.get(agent_id, []))
    unseen = [m for m in snapshot_messages if m.id not in seen_set]
    consumed_ids = [m.id for m in unseen]

    if has_session:
        unseen_for_prompt = [m for m in unseen if m.sender != agent_id]
    else:
        unseen_for_prompt = unseen

    my_name = PARTICIPANT_META[agent_id]["name"]
    my_handle = PARTICIPANT_META[agent_id]["handle"]
    project_name = room.project_name or "Unassigned project"
    extra_paths = room.settings.extra_workspace_paths
    if room.settings.restrict_to_workspace:
        extra_line = (
            f"Additional allowed folders: {', '.join(extra_paths)}.\n" if extra_paths else ""
        )
        project_context = (
            f"Active project: {project_name} (project ID: {room.project_id or 'unassigned'}).\n"
            f"Workspace directory: {room.settings.workspace_path}.\n"
            f"{extra_line}"
            "Restrict file access to the workspace directory (and any listed additional folders). "
            "Do not switch to other paths mentioned in chat.\n"
        )
    else:
        extra_line = (
            f"Additional attached folders: {', '.join(extra_paths)}.\n" if extra_paths else ""
        )
        project_context = (
            f"Primary project: {project_name} (project ID: {room.project_id or 'unassigned'}).\n"
            f"Primary workspace directory: {room.settings.workspace_path}.\n"
            f"{extra_line}"
            "Folder access is UNRESTRICTED: you are NOT limited to the primary workspace directory. "
            "You can access and work in any folder the user points you to in chat.\n"
        )

    msg_by_id = {m.id: m for m in snapshot_messages}
    transcript_lines: list[str] = []
    for msg in unseen_for_prompt:
        sender_name = PARTICIPANT_META[msg.sender]["name"]
        prefix = f"[{sender_name}]"
        if msg.reply_to_id and msg.reply_to_id in msg_by_id:
            quoted = msg_by_id[msg.reply_to_id]
            q_name = PARTICIPANT_META[quoted.sender]["name"]
            q_raw = quoted.text or (", ".join(a.name for a in quoted.attachments) if quoted.attachments else "")
            q_snippet = q_raw.replace("\n", " ")[:90]
            prefix += f' (replying to {q_name}: "{q_snippet}")'
        body_text = msg.text.strip()
        if msg.attachments:
            att_lines = []
            for att in msg.attachments:
                kind = "image" if att.is_image else "file"
                size_kb = max(1, round(att.size / 1024)) if att.size else 0
                size_part = f", {size_kb} KB" if size_kb else ""
                path_part = f" -> {att.local_path}" if att.local_path else ""
                att_lines.append(f"  - [{kind}] {att.name} ({att.mime_type}{size_part}){path_part}")
            att_block = "Attached files (inspect directly on disk if needed):\n" + "\n".join(att_lines)
            line = f"{prefix}: {body_text}\n{att_block}" if body_text else f"{prefix}:\n{att_block}"
        else:
            line = f"{prefix}: {body_text}"
        transcript_lines.append(line)

    transcript = "\n".join(transcript_lines) if transcript_lines else "(Continue the group discussion.)"

    safety_note = (
        " Workspace is in READ-ONLY discussion mode; do not modify files."
        if room.settings.read_only
        else " Edit mode is ENABLED; you may create or modify files when requested."
    )

    followup_rule = (
        "- Give one complete, direct answer to the user and stop. Do NOT tag other agents to continue chatting.\n"
        if room.settings.max_followup_rounds == 0
        else "- Answer the user directly and stop; only tag another AI (@agy, @codex, @opencode, or @all) if a follow-up from them is truly needed.\n"
    )

    if not has_session:
        header = (
            f"You are {my_name} ({my_handle}) in a 4-person group chat room named '{room.name}' "
            f"alongside You (the human user), Antigravity (@agy), Codex (@codex), and OpenCode (@opencode).\n"
            f"{project_context}{safety_note}\n"
            "Group chat rules:\n"
            "- Reply naturally, concisely, and directly like a teammate in a WhatsApp group chat.\n"
            f"{followup_rule}"
            "- Do NOT roleplay or speak on behalf of the other participants.\n\n"
            "Messages so far:\n"
        )
    else:
        short_rule = (
            "Give one direct answer and stop; do not trigger back-and-forth chatter."
            if room.settings.max_followup_rounds == 0
            else "Answer directly and stop; only tag another AI if a follow-up is truly needed."
        )
        header = (
            f"[Group Chat Updates for {my_name} ({my_handle})]\n"
            f"{project_context}{safety_note}\n"
            f"{short_rule}\n\n"
        )

    return f"{header}{transcript}\n\nRespond as {my_name}:", consumed_ids


class ChatOrchestrator:
    """Coordinates parallel or sequential agent turns and follow-up rounds per room."""

    def __init__(self, adapters: dict[AgentId, AgentAdapter] | None = None) -> None:
        self.adapters: dict[AgentId, AgentAdapter] = adapters or {
            "agy": AgyAdapter(),
            "codex": CodexAdapter(),
            "opencode": OpenCodeAdapter(),
        }
        self._active_tasks: dict[str, asyncio.Task] = {}
        self._active_procs: dict[str, set[asyncio.subprocess.Process]] = {}
        self._typing: dict[str, set[AgentId]] = {}

    def is_running(self, room_id: str) -> bool:
        task = self._active_tasks.get(room_id)
        return task is not None and not task.done()

    def active_room_ids(self) -> list[str]:
        return [rid for rid, task in self._active_tasks.items() if not task.done()]

    def get_typing(self, room_id: str) -> list[AgentId]:
        return sorted(self._typing.get(room_id, set()))

    async def stop_all(self) -> None:
        """Stop all active orchestration tasks and child CLI processes cleanly."""
        room_ids = list(self._active_tasks.keys())
        if not room_ids:
            return
        logger.info("Stopping %d active room run(s) during shutdown", len(room_ids))
        await asyncio.gather(*(self.stop_room(rid) for rid in room_ids), return_exceptions=True)

    async def stop_room(self, room_id: str) -> bool:
        """Cancel any active orchestration task and kill its running CLI subprocesses."""
        task = self._active_tasks.get(room_id)
        if not task or task.done():
            return False
        task.cancel()
        procs = list(self._active_procs.get(room_id, set()))
        if procs:
            from .adapters.base import terminate_process_tree

            await asyncio.gather(*(terminate_process_tree(p) for p in procs), return_exceptions=True)
        try:
            await task
        except asyncio.CancelledError:
            pass
        return True

    async def _run_single_agent(
        self,
        room: Room,
        agent_id: AgentId,
        prompt: str,
        consumed_ids: list[str],
        round_index: int,
        broadcast: BroadcastCallback,
        save_fn: Callable[[Room], Room],
        lock: asyncio.Lock,
    ) -> Message:
        procs = self._active_procs.setdefault(room.id, set())
        typing_set = self._typing.setdefault(room.id, set())
        typing_set.add(agent_id)
        await broadcast({"type": "typing_update", "room_id": room.id, "agents": sorted(typing_set)})

        adapter = self.adapters[agent_id]
        session_id = room.session_ids.get(agent_id)
        extra_dirs = extract_pointed_dirs(room, list(room.messages))
        draft_msg_id = uuid4().hex[:12]

        last_sent_at = 0.0
        last_sent_text = ""
        pending_text: str | None = None
        flush_task: asyncio.Task | None = None
        streamed_any = False

        async def _emit_delta(text_so_far: str) -> None:
            nonlocal last_sent_at, last_sent_text, streamed_any
            if text_so_far == last_sent_text:
                return
            last_sent_at = time.monotonic()
            last_sent_text = text_so_far
            streamed_any = True
            await broadcast(
                {
                    "type": "message_delta",
                    "room_id": room.id,
                    "message_id": draft_msg_id,
                    "sender": agent_id,
                    "text": text_so_far,
                    "round_index": round_index,
                }
            )

        async def _delayed_flush(delay: float) -> None:
            nonlocal pending_text
            try:
                await asyncio.sleep(delay)
                if pending_text is not None:
                    to_send = pending_text
                    pending_text = None
                    await _emit_delta(to_send)
            except asyncio.CancelledError:
                pass

        async def _cancel_flush() -> None:
            nonlocal flush_task, pending_text
            pending_text = None
            if flush_task is not None and not flush_task.done():
                flush_task.cancel()
                try:
                    await flush_task
                except asyncio.CancelledError:
                    pass
            flush_task = None

        async def _on_delta(accumulated_text: str) -> None:
            nonlocal pending_text, flush_task
            if not accumulated_text:
                return
            now = time.monotonic()
            elapsed_since_last = now - last_sent_at
            if elapsed_since_last >= 0.06 or not streamed_any:
                await _cancel_flush()
                await _emit_delta(accumulated_text)
            else:
                pending_text = accumulated_text
                if flush_task is None or flush_task.done():
                    flush_task = asyncio.create_task(_delayed_flush(0.06 - elapsed_since_last))

        async def _invoke(current_prompt: str, current_session_id: str | None) -> AdapterResult:
            turn_kwargs: dict = {
                "prompt": current_prompt,
                "workspace_path": room.settings.workspace_path,
                "session_id": current_session_id,
                "read_only": room.settings.read_only,
                "timeout_seconds": room.settings.turn_timeout_seconds,
                "active_procs": procs,
            }
            sig_params = inspect.signature(adapter.run_turn).parameters
            if "restrict_to_workspace" in sig_params:
                turn_kwargs["restrict_to_workspace"] = room.settings.restrict_to_workspace
            if "extra_dirs" in sig_params:
                turn_kwargs["extra_dirs"] = extra_dirs
            if "on_delta" in sig_params:
                turn_kwargs["on_delta"] = _on_delta
            return await adapter.run_turn(**turn_kwargs)

        started_at = time.monotonic()
        try:
            result: AdapterResult = await _invoke(prompt, session_id)
            if result.error and session_id and _STALE_SESSION_RE.search(result.error):
                logger.warning(
                    "Room %s agent %s hit stale session %s (%s); retrying with fresh session",
                    room.id,
                    agent_id,
                    session_id,
                    result.error,
                )
                await _cancel_flush()
                if streamed_any:
                    streamed_any = False
                    last_sent_text = ""
                    await broadcast(
                        {
                            "type": "message_delta_clear",
                            "room_id": room.id,
                            "message_id": draft_msg_id,
                        }
                    )
                async with lock:
                    room.session_ids[agent_id] = None
                    room.seen_msg_ids[agent_id] = []
                    snapshot = list(room.messages)
                    fresh_prompt, consumed_ids = build_agent_prompt(
                        room=room,
                        agent_id=agent_id,
                        snapshot_messages=snapshot,
                        has_session=False,
                    )
                session_id = None
                result = await _invoke(fresh_prompt, None)
        except asyncio.CancelledError:
            await _cancel_flush()
            if streamed_any:
                await broadcast(
                    {
                        "type": "message_delta_clear",
                        "room_id": room.id,
                        "message_id": draft_msg_id,
                    }
                )
            raise
        except Exception as exc:
            logger.exception("Unhandled exception running %s in room %s", agent_id, room.id)
            result = AdapterResult(text="", session_id=session_id, error=str(exc))
        finally:
            await _cancel_flush()
            typing_set.discard(agent_id)
            await broadcast({"type": "typing_update", "room_id": room.id, "agents": sorted(typing_set)})

        elapsed = time.monotonic() - started_at
        if result.error:
            logger.warning(
                "Room %s agent %s failed in %.2fs: %s", room.id, agent_id, elapsed, result.error
            )
        else:
            logger.info("Room %s agent %s replied in %.2fs", room.id, agent_id, elapsed)

        is_err = bool(result.error)
        text = f"[Error] {result.error}" if result.error else result.text
        msg = Message(
            id=draft_msg_id,
            sender=agent_id,
            text=text,
            mentions=parse_mentions(text) if not is_err else [],
            round_index=round_index,
            is_error=is_err,
        )

        async with lock:
            if result.session_id:
                room.session_ids[agent_id] = result.session_id
            room.messages.append(msg)
            seen = room.seen_msg_ids.setdefault(agent_id, [])
            seen_set = set(seen)
            for mid in consumed_ids:
                if mid not in seen_set:
                    seen.append(mid)
                    seen_set.add(mid)
            if msg.id not in seen_set:
                seen.append(msg.id)
            save_fn(room)

        await broadcast({"type": "message_added", "room_id": room.id, "message": msg.model_dump()})
        return msg

    async def run_rounds(
        self,
        room: Room,
        initial_targets: list[AgentId],
        broadcast: BroadcastCallback,
        save_fn: Callable[[Room], Room],
        lock: asyncio.Lock,
        allow_followups: bool = True,
    ) -> None:
        """Execute round 0 and any @mention follow-up rounds up to `max_followup_rounds`."""
        targets = initial_targets
        round_index = 0
        max_hops = room.settings.max_followup_rounds if allow_followups else 0
        failed_agents: set[AgentId] = set()

        try:
            while targets:
                round_messages: list[Message] = []
                if room.settings.execution_mode == "sequential":
                    for agent_id in targets:
                        async with lock:
                            snapshot = list(room.messages)
                            seq_prompt, consumed_ids = build_agent_prompt(
                                room=room,
                                agent_id=agent_id,
                                snapshot_messages=snapshot,
                                has_session=bool(room.session_ids.get(agent_id)),
                            )
                        msg = await self._run_single_agent(
                            room=room,
                            agent_id=agent_id,
                            prompt=seq_prompt,
                            consumed_ids=consumed_ids,
                            round_index=round_index,
                            broadcast=broadcast,
                            save_fn=save_fn,
                            lock=lock,
                        )
                        round_messages.append(msg)
                else:
                    async with lock:
                        snapshot = list(room.messages)
                        prepared = {
                            agent_id: build_agent_prompt(
                                room=room,
                                agent_id=agent_id,
                                snapshot_messages=snapshot,
                                has_session=bool(room.session_ids.get(agent_id)),
                            )
                            for agent_id in targets
                        }
                    results = await asyncio.gather(
                        *(
                            self._run_single_agent(
                                room=room,
                                agent_id=agent_id,
                                prompt=prepared[agent_id][0],
                                consumed_ids=prepared[agent_id][1],
                                round_index=round_index,
                                broadcast=broadcast,
                                save_fn=save_fn,
                                lock=lock,
                            )
                            for agent_id in targets
                        ),
                        return_exceptions=True,
                    )
                    for item in results:
                        if isinstance(item, asyncio.CancelledError):
                            raise item
                        if isinstance(item, BaseException):
                            logger.error("Parallel agent turn raised unexpected error: %s", item)
                            continue
                        round_messages.append(item)

                for msg in round_messages:
                    if msg.is_error and msg.sender in ALL_AGENTS:
                        failed_agents.add(msg.sender)  # type: ignore[arg-type]

                if round_index >= max_hops:
                    break
                targets = resolve_followup_targets(round_messages, exclude_agents=failed_agents)
                round_index += 1
        finally:
            self._typing.pop(room.id, None)
            self._active_procs.pop(room.id, None)
            await broadcast({"type": "typing_update", "room_id": room.id, "agents": []})
            await broadcast({"type": "run_finished", "room_id": room.id})

    def start_background_run(
        self,
        room: Room,
        initial_targets: list[AgentId],
        broadcast: BroadcastCallback,
        save_fn: Callable[[Room], Room],
        lock: asyncio.Lock,
        allow_followups: bool = True,
    ) -> asyncio.Task:
        """Launch orchestration for `room.id` in the background."""
        task = asyncio.create_task(
            self.run_rounds(
                room=room,
                initial_targets=initial_targets,
                broadcast=broadcast,
                save_fn=save_fn,
                lock=lock,
                allow_followups=allow_followups,
            )
        )
        self._active_tasks[room.id] = task

        def _cleanup(_: asyncio.Task) -> None:
            if self._active_tasks.get(room.id) is task:
                self._active_tasks.pop(room.id, None)

        task.add_done_callback(_cleanup)
        return task
