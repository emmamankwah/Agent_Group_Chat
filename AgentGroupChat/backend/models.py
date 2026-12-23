"""Data models for AgentGroupChat rooms, messages, and settings."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

AgentId = Literal["agy", "codex", "opencode"]
SenderId = Literal["user", "agy", "codex", "opencode"]
ExecutionMode = Literal["parallel", "sequential"]

ALL_AGENTS: tuple[AgentId, ...] = ("agy", "codex", "opencode")

PARTICIPANT_META: dict[SenderId, dict[str, str]] = {
    "user": {"name": "You", "handle": "@you", "color": "#00a884"},
    "agy": {"name": "Antigravity", "handle": "@agy", "color": "#53bdeb"},
    "codex": {"name": "Codex", "handle": "@codex", "color": "#34d399"},
    "opencode": {"name": "OpenCode", "handle": "@opencode", "color": "#f59e0b"},
}


def utc_now_iso() -> str:
    """Return an ISO-8601 UTC timestamp."""
    return datetime.now(timezone.utc).isoformat()


class Project(BaseModel):
    """A named workspace that group-chat sessions can target."""

    id: str = Field(default_factory=lambda: uuid4().hex[:10])
    name: str = Field(min_length=1, max_length=80)
    workspace_path: str = Field(min_length=1)
    created_at: str = Field(default_factory=utc_now_iso)


class CreateProjectRequest(BaseModel):
    """Payload for adding a workspace to the global project list."""

    name: str = Field(min_length=1, max_length=80)
    workspace_path: str = Field(min_length=1)


class UpdateProjectRequest(BaseModel):
    """Partial update payload for renaming or repointing a workspace project."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    workspace_path: str | None = None


class RoomSettings(BaseModel):
    """Per-room orchestration and safety configuration."""

    workspace_path: str = Field(default_factory=lambda: str(Path.cwd()))
    extra_workspace_paths: list[str] = Field(default_factory=list)
    execution_mode: ExecutionMode = "parallel"
    max_followup_rounds: int = Field(default=0, ge=0, le=5)
    read_only: bool = False
    restrict_to_workspace: bool = False
    turn_timeout_seconds: int = Field(default=180, ge=15, le=900)


class Attachment(BaseModel):
    """A file or image uploaded and attached to a chat message."""

    id: str = Field(default_factory=lambda: uuid4().hex[:12])
    name: str = Field(min_length=1, max_length=255)
    stored_name: str = Field(min_length=1, max_length=300)
    mime_type: str = "application/octet-stream"
    size: int = 0
    is_image: bool = False
    url: str = ""
    local_path: str = ""


class UploadAttachmentRequest(BaseModel):
    """Base64 upload payload for attaching a file or image to a room."""

    name: str = Field(min_length=1, max_length=255)
    mime_type: str = "application/octet-stream"
    content_base64: str = Field(min_length=1)


class Message(BaseModel):
    """A single chat bubble in a group room."""

    id: str = Field(default_factory=lambda: uuid4().hex[:12])
    sender: SenderId
    text: str = ""
    timestamp: str = Field(default_factory=utc_now_iso)
    reply_to_id: str | None = None
    mentions: list[str] = Field(default_factory=list)
    attachments: list[Attachment] = Field(default_factory=list)
    round_index: int = 0
    is_error: bool = False


class Room(BaseModel):
    """Persisted group chat room with agent sessions and read cursors."""

    id: str = Field(default_factory=lambda: uuid4().hex[:10])
    name: str
    project_id: str | None = None
    project_name: str | None = None
    created_at: str = Field(default_factory=utc_now_iso)
    settings: RoomSettings = Field(default_factory=RoomSettings)
    messages: list[Message] = Field(default_factory=list)
    session_ids: dict[AgentId, str | None] = Field(
        default_factory=lambda: {"agy": None, "codex": None, "opencode": None}
    )
    seen_msg_ids: dict[AgentId, list[str]] = Field(
        default_factory=lambda: {"agy": [], "codex": [], "opencode": []}
    )


class CreateRoomRequest(BaseModel):
    """Payload to create a new group chat room."""

    name: str = Field(min_length=1, max_length=80)
    project_id: str | None = None
    settings: RoomSettings = Field(default_factory=RoomSettings)


class UpdateRoomSettingsRequest(BaseModel):
    """Partial update payload for room settings."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    workspace_path: str | None = None
    extra_workspace_paths: list[str] | None = None
    execution_mode: ExecutionMode | None = None
    max_followup_rounds: int | None = Field(default=None, ge=0, le=5)
    read_only: bool | None = None
    restrict_to_workspace: bool | None = None
    turn_timeout_seconds: int | None = Field(default=None, ge=15, le=900)


class GlobalAccessSettings(BaseModel):
    """App-wide folder and edit access defaults applied across rooms."""

    unrestricted_folders: bool = True
    allow_edits: bool = True


class UpdateGlobalAccessRequest(BaseModel):
    """Partial update payload for app-wide global access settings."""

    unrestricted_folders: bool | None = None
    allow_edits: bool | None = None
    apply_to_existing_rooms: bool = True
