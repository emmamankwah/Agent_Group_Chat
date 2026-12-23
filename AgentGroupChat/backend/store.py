"""JSON-backed persistence for AgentGroupChat rooms, projects, and global settings."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import time
from pathlib import Path
from uuid import uuid4

from .models import GlobalAccessSettings, Project, Room, RoomSettings

logger = logging.getLogger("agentgroupchat.store")


def _path_key(path: str) -> str:
    """Compare workspace paths using the host OS path rules."""
    return os.path.normcase(os.path.normpath(path.strip()))


def safe_room_id(room_id: str) -> str:
    """Return a filesystem-safe room ID or raise ValueError."""
    safe = "".join(ch for ch in room_id if ch.isalnum() or ch in ("-", "_"))
    if not safe:
        raise ValueError(f"Invalid room id: {room_id!r}")
    return safe


def _atomic_write_text(path: Path, text: str) -> None:
    """Atomically write UTF-8 text using a unique temp file with Windows replace retry."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f".{path.name}.{uuid4().hex[:8]}.tmp")
    try:
        tmp_path.write_text(text, encoding="utf-8")
        last_err: OSError | None = None
        for attempt in range(5):
            try:
                os.replace(tmp_path, path)
                return
            except PermissionError as exc:
                last_err = exc
                time.sleep(0.02 * (attempt + 1))
        if last_err is not None:
            raise last_err
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def cleanup_room_uploads(uploads_dir: Path, room_id: str) -> int:
    """Delete all uploaded files belonging to `room_id`. Returns count of removed files."""
    try:
        safe = safe_room_id(room_id)
    except ValueError:
        return 0
    root = uploads_dir.resolve()
    target = (root / safe).resolve()
    if root not in target.parents or not target.exists():
        return 0
    removed = sum(1 for p in target.rglob("*") if p.is_file())
    shutil.rmtree(target, ignore_errors=True)
    return removed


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
        return self.rooms_dir / f"{safe_room_id(room_id)}.json"

    def list_rooms(self) -> list[Room]:
        """Load all saved rooms sorted by creation time."""
        rooms: list[Room] = []
        for path in sorted(self.rooms_dir.glob("*.json")):
            try:
                rooms.append(Room.model_validate_json(path.read_text(encoding="utf-8")))
            except Exception as exc:
                logger.warning("Skipping corrupt room file %s: %s", path.name, exc)
                continue
        rooms.sort(key=lambda r: r.created_at)
        return rooms

    def get_room(self, room_id: str) -> Room | None:
        """Load one room by ID, or None if missing."""
        try:
            path = self._room_path(room_id)
        except ValueError:
            return None
        if not path.exists():
            return None
        return Room.model_validate_json(path.read_text(encoding="utf-8"))

    def save_room(self, room: Room) -> Room:
        """Atomically persist a room to disk."""
        path = self._room_path(room.id)
        _atomic_write_text(path, room.model_dump_json(indent=2))
        return room

    def delete_room(self, room_id: str) -> bool:
        """Delete a room JSON file if it exists."""
        try:
            path = self._room_path(room_id)
        except ValueError:
            return False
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
        self.lock = asyncio.Lock()
        self._cache: list[Project] | None = None

    def list_projects(self) -> list[Project]:
        if self._cache is not None:
            return list(self._cache)
        if not self.projects_file.exists():
            self._cache = []
            return []
        try:
            payload = json.loads(self.projects_file.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Failed to parse projects file %s: %s", self.projects_file, exc)
            return []
        projects: list[Project] = []
        for item in payload:
            try:
                projects.append(Project.model_validate(item))
            except Exception as exc:
                logger.warning("Skipping invalid project entry: %s", exc)
        self._cache = projects
        return list(projects)

    def save_projects(self, projects: list[Project]) -> None:
        payload = json.dumps(
            [project.model_dump(mode="json") for project in projects],
            indent=2,
            ensure_ascii=False,
        )
        _atomic_write_text(self.projects_file, payload)
        self._cache = list(projects)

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

    def update_project(
        self,
        project_id: str,
        *,
        name: str | None = None,
        workspace_path: str | None = None,
    ) -> Project | None:
        projects = self.list_projects()
        target: Project | None = None
        for idx, project in enumerate(projects):
            if project.id == project_id:
                updated = project.model_copy(
                    update={
                        "name": name.strip() if name is not None else project.name,
                        "workspace_path": (
                            workspace_path if workspace_path is not None else project.workspace_path
                        ),
                    }
                )
                projects[idx] = updated
                target = updated
                break
        if target is None:
            return None
        self.save_projects(projects)
        return target

    def delete_project(self, project_id: str) -> bool:
        projects = self.list_projects()
        remaining = [p for p in projects if p.id != project_id]
        if len(remaining) == len(projects):
            return False
        self.save_projects(remaining)
        return True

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
        self.lock = asyncio.Lock()
        self._cache: GlobalAccessSettings | None = None

    def get(self) -> GlobalAccessSettings:
        if self._cache is not None:
            return self._cache
        if not self.settings_file.exists():
            self._cache = GlobalAccessSettings()
            return self._cache
        try:
            self._cache = GlobalAccessSettings.model_validate_json(
                self.settings_file.read_text(encoding="utf-8")
            )
            return self._cache
        except Exception as exc:
            logger.warning("Corrupt global settings file %s: %s", self.settings_file, exc)
            return GlobalAccessSettings()

    def save(self, settings: GlobalAccessSettings) -> GlobalAccessSettings:
        _atomic_write_text(self.settings_file, settings.model_dump_json(indent=2))
        self._cache = settings
        return settings
