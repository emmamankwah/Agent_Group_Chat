"""JSON-backed persistence for AgentGroupChat rooms."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
from uuid import uuid4

from .models import GlobalAccessSettings, Project, Room, RoomSettings


def _path_key(path: str) -> str:
    """Compare workspace paths using the host OS path rules."""
    return os.path.normcase(os.path.normpath(path.strip()))


class RoomStore:
    """Async-safe file store mapping room IDs to JSON files."""

    def __init__(self, rooms_dir: Path) -> None:
        self.rooms_dir = rooms_dir
        self.rooms_dir.mkdir(parents=True, exist_ok=True)
        self._locks: dict[str, asyncio.Lock] = {}

    def lock_for(self, room_id: str) -> asyncio.Lock:
        """Return a dedicated asyncio lock for a given room ID."""
        if room_id not in self._locks:
            self._locks[room_id] = asyncio.Lock()
        return self._locks[room_id]

    def _room_path(self, room_id: str) -> Path:
        safe_id = "".join(ch for ch in room_id if ch.isalnum() or ch in ("-", "_"))
        if not safe_id:
            raise ValueError(f"Invalid room id: {room_id!r}")
        return self.rooms_dir / f"{safe_id}.json"

    def list_rooms(self) -> list[Room]:
        """Load all saved rooms sorted by creation time."""
        rooms: list[Room] = []
        for path in sorted(self.rooms_dir.glob("*.json")):
            try:
                rooms.append(Room.model_validate_json(path.read_text(encoding="utf-8")))
            except Exception:
                continue
        rooms.sort(key=lambda r: r.created_at)
        return rooms

    def get_room(self, room_id: str) -> Room | None:
        """Load one room by ID, or None if missing."""
        path = self._room_path(room_id)
        if not path.exists():
            return None
        return Room.model_validate_json(path.read_text(encoding="utf-8"))

    def save_room(self, room: Room) -> Room:
        """Atomically persist a room to disk."""
        path = self._room_path(room.id)
        tmp_path = path.with_suffix(".json.tmp")
        tmp_path.write_text(room.model_dump_json(indent=2), encoding="utf-8")
        os.replace(tmp_path, path)
        return room

    def delete_room(self, room_id: str) -> bool:
        """Delete a room JSON file if it exists."""
        path = self._room_path(room_id)
        if not path.exists():
            return False
        path.unlink()
        self._locks.pop(room_id, None)
        return True

    def ensure_default_room(self) -> Room:
        """Return existing rooms' first entry or create a default 4-way room."""
        existing = self.list_rooms()
        if existing:
            return existing[0]
        default_workspace = str(Path.cwd())
        room = Room(
            id="agentgroupchat-chat",
            name="AgentGroupChat Session",
            settings=RoomSettings(workspace_path=default_workspace),
        )
        return self.save_room(room)


class ProjectStore:
    """JSON-backed global registry of named workspace folders."""

    def __init__(self, projects_file: Path) -> None:
        self.projects_file = projects_file
        self.projects_file.parent.mkdir(parents=True, exist_ok=True)

    def list_projects(self) -> list[Project]:
        if not self.projects_file.exists():
            return []
        payload = json.loads(self.projects_file.read_text(encoding="utf-8"))
        return [Project.model_validate(item) for item in payload]

    def save_projects(self, projects: list[Project]) -> None:
        tmp_path = self.projects_file.with_suffix(".json.tmp")
        payload = json.dumps(
            [project.model_dump(mode="json") for project in projects],
            indent=2,
            ensure_ascii=False,
        )
        tmp_path.write_text(payload, encoding="utf-8")
        os.replace(tmp_path, self.projects_file)

    def get_project(self, project_id: str) -> Project | None:
        return next((p for p in self.list_projects() if p.id == project_id), None)

    def find_by_path(self, workspace_path: str) -> Project | None:
        key = _path_key(workspace_path)
        return next(
            (p for p in self.list_projects() if _path_key(p.workspace_path) == key),
            None,
        )

    def add_project(self, project: Project) -> Project:
        projects = self.list_projects()
        existing = next(
            (p for p in projects if _path_key(p.workspace_path) == _path_key(project.workspace_path)),
            None,
        )
        if existing:
            return existing
        projects.append(project)
        self.save_projects(projects)
        return project

    def ensure_for_rooms(self, rooms: list[Room], room_store: RoomStore) -> list[Project]:
        """Import legacy room folders and bind each room to a named project."""
        projects = self.list_projects()
        projects_changed = False

        for room in rooms:
            project = next((p for p in projects if p.id == room.project_id), None)
            if project is None:
                project = next(
                    (
                        p
                        for p in projects
                        if _path_key(p.workspace_path) == _path_key(room.settings.workspace_path)
                    ),
                    None,
                )
            if project is None:
                workspace_path = room.settings.workspace_path.strip() or str(Path.cwd())
                project = Project(
                    id=f"project-{uuid4().hex[:8]}",
                    name=Path(workspace_path).name or workspace_path,
                    workspace_path=workspace_path,
                )
                projects.append(project)
                projects_changed = True

            room_changed = (
                room.project_id != project.id
                or room.project_name != project.name
                or room.settings.workspace_path != project.workspace_path
            )
            if room_changed:
                room.project_id = project.id
                room.project_name = project.name
                room.settings.workspace_path = project.workspace_path
                room_store.save_room(room)

        if projects_changed:
            self.save_projects(projects)
        return projects


class GlobalSettingsStore:
    """JSON-backed persistence for app-wide global folder/edit access settings."""

    def __init__(self, settings_file: Path) -> None:
        self.settings_file = settings_file
        self.settings_file.parent.mkdir(parents=True, exist_ok=True)

    def get(self) -> GlobalAccessSettings:
        if not self.settings_file.exists():
            return GlobalAccessSettings()
        try:
            return GlobalAccessSettings.model_validate_json(
                self.settings_file.read_text(encoding="utf-8")
            )
        except Exception:
            return GlobalAccessSettings()

    def save(self, settings: GlobalAccessSettings) -> GlobalAccessSettings:
        tmp_path = self.settings_file.with_suffix(".json.tmp")
        tmp_path.write_text(settings.model_dump_json(indent=2), encoding="utf-8")
        os.replace(tmp_path, self.settings_file)
        return settings
