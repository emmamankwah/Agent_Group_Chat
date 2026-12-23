"""FastAPI server and WebSocket hub for AgentGroupChat."""

from __future__ import annotations

import asyncio
import base64
import binascii
import hashlib
import json
import logging
import mimetypes
import os
import re
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from .adapters.base import inspect_executable
from .models import (
    ALL_AGENTS,
    PARTICIPANT_META,
    Attachment,
    CreateProjectRequest,
    CreateRoomRequest,
    GlobalAccessSettings,
    Message,
    Project,
    Room,
    UpdateGlobalAccessRequest,
    UpdateProjectRequest,
    UpdateRoomSettingsRequest,
    UploadAttachmentRequest,
)
from .orchestrator import ChatOrchestrator, parse_mentions, resolve_user_targets
from .store import (
    GlobalSettingsStore,
    ProjectStore,
    RoomStore,
    _path_key,
    cleanup_room_uploads,
    safe_room_id,
)

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
logger = logging.getLogger("agentgroupchat.server")

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "rooms"
UPLOADS_DIR = BASE_DIR / "data" / "uploads"
FRONTEND_DIR = BASE_DIR / "frontend"

MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_ATTACHMENTS_PER_MESSAGE = 10
MAX_MESSAGE_CHARS = 50_000
_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg", ".ico", ".avif"}
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")

store = RoomStore(DATA_DIR)
project_store = ProjectStore(BASE_DIR / "data" / "projects.json")
global_settings_store = GlobalSettingsStore(BASE_DIR / "data" / "global_settings.json")
orchestrator = ChatOrchestrator()
_rooms_cache: dict[str, Room] = {}
_ws_clients: dict[str, set[WebSocket]] = defaultdict(set)
_server_started_at = time.monotonic()


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.ensure_default_room()
    project_store.ensure_for_rooms(store.list_rooms(), store)
    for room in store.list_rooms():
        _rooms_cache[room.id] = room
    logger.info(
        "AgentGroupChat started with %d room(s) and %d project(s)",
        len(_rooms_cache),
        len(project_store.list_projects()),
    )
    try:
        yield
    finally:
        await orchestrator.stop_all()
        all_sockets = [ws for sockets in _ws_clients.values() for ws in list(sockets)]
        for ws in all_sockets:
            try:
                await ws.close(code=1001, reason="Server shutting down")
            except Exception:
                pass
        _ws_clients.clear()
        logger.info("AgentGroupChat shutdown complete")


app = FastAPI(title="AgentGroupChat", version="0.1.0", lifespan=lifespan)


def get_cached_room(room_id: str) -> Room | None:
    """Return the in-memory Room instance, loading from disk if needed."""
    if room_id in _rooms_cache:
        return _rooms_cache[room_id]
    room = store.get_room(room_id)
    if room is not None:
        _rooms_cache[room_id] = room
    return room


def get_all_rooms_cached() -> list[Room]:
    """Return cached rooms sorted by creation time, lazily hydrating from disk if empty."""
    if not _rooms_cache:
        for room in store.list_rooms():
            _rooms_cache[room.id] = room
    return sorted(_rooms_cache.values(), key=lambda r: r.created_at)


def save_and_cache(room: Room) -> Room:
    """Persist and keep cache synchronized."""
    _rooms_cache[room.id] = room
    return store.save_room(room)


async def broadcast_room(room_id: str, payload: dict) -> None:
    """Send a JSON event to all WebSocket clients connected to `room_id`."""
    clients = list(_ws_clients.get(room_id, set()))
    if not clients:
        return
    dead: list[WebSocket] = []
    for ws in clients:
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        _ws_clients[room_id].discard(ws)


_asset_hash_cache: dict[str, tuple[int, int, str]] = {}


def _frontend_asset_version(filename: str) -> str:
    """Return a short content hash for a frontend asset, cached by mtime_ns + size."""
    path = FRONTEND_DIR / filename
    try:
        st = path.stat()
    except OSError:
        return "0"
    cached = _asset_hash_cache.get(filename)
    if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
        return cached[2]
    digest = hashlib.sha1(path.read_bytes()).hexdigest()[:8]
    _asset_hash_cache[filename] = (st.st_mtime_ns, st.st_size, digest)
    return digest


@app.middleware("http")
async def disable_frontend_cache(request: Request, call_next):
    """Ensure Edge and other browsers never serve stale/mismatched local UI bundles."""
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        response.headers["Pragma"] = "no-cache"
    return response


@app.get("/")
async def serve_index() -> HTMLResponse:
    html = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    css_v = _frontend_asset_version("styles.css")
    js_v = _frontend_asset_version("app.js")
    html = html.replace('href="/static/styles.css"', f'href="/static/styles.css?v={css_v}"')
    html = html.replace('src="/static/app.js"', f'src="/static/app.js?v={js_v}"')
    return HTMLResponse(
        content=html,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache"},
    )


app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


@app.get("/api/meta")
async def get_meta() -> dict:
    return {"participants": PARTICIPANT_META, "agents": list(ALL_AGENTS)}


@app.get("/api/health")
async def get_health() -> dict:
    agents_status: dict[str, dict] = {}
    for agent_id, adapter in orchestrator.adapters.items():
        exe = getattr(adapter, "executable", None)
        agents_status[agent_id] = (
            inspect_executable(exe)
            if isinstance(exe, str)
            else {"available": True, "configured": None, "resolved": None}
        )
    return {
        "status": "ok",
        "uptime_seconds": round(time.monotonic() - _server_started_at, 2),
        "room_count": len(get_all_rooms_cached()),
        "project_count": len(project_store.list_projects()),
        "active_runs": orchestrator.active_room_ids(),
        "ws_connections": sum(len(clients) for clients in _ws_clients.values()),
        "agents": agents_status,
    }


@app.get("/api/global-settings")
async def get_global_settings() -> dict:
    return global_settings_store.get().model_dump()


@app.patch("/api/global-settings")
async def update_global_settings(req: UpdateGlobalAccessRequest) -> dict:
    async with global_settings_store.lock:
        current = global_settings_store.get()
        updated = GlobalAccessSettings(
            unrestricted_folders=(
                req.unrestricted_folders
                if req.unrestricted_folders is not None
                else current.unrestricted_folders
            ),
            allow_edits=(
                req.allow_edits if req.allow_edits is not None else current.allow_edits
            ),
        )
        global_settings_store.save(updated)

    updated_room_ids: list[str] = []
    if req.apply_to_existing_rooms:
        target_read_only = not updated.allow_edits
        target_restrict = not updated.unrestricted_folders
        for disk_room in store.list_rooms():
            room = get_cached_room(disk_room.id) or disk_room
            changed = (
                room.settings.read_only != target_read_only
                or room.settings.restrict_to_workspace != target_restrict
            )
            if not changed:
                continue
            if orchestrator.is_running(room.id):
                await orchestrator.stop_room(room.id)
            async with store.lock_for(room.id):
                room.settings.read_only = target_read_only
                room.settings.restrict_to_workspace = target_restrict
                room.session_ids = {"agy": None, "codex": None, "opencode": None}
                room.seen_msg_ids = {"agy": [], "codex": [], "opencode": []}
                save_and_cache(room)
                updated_room_ids.append(room.id)
            await broadcast_room(
                room.id,
                {
                    "type": "room_updated",
                    "room_id": room.id,
                    "name": room.name,
                    "project_id": room.project_id,
                    "project_name": room.project_name,
                    "settings": room.settings.model_dump(),
                },
            )

    return {
        "settings": updated.model_dump(),
        "updated_room_ids": updated_room_ids,
    }


@app.get("/api/projects")
async def list_projects() -> list[dict]:
    return [project.model_dump() for project in project_store.list_projects()]


def _resolve_existing_dir(raw_path: str, label: str = "Workspace folder") -> Path:
    """Validate that `raw_path` is an existing absolute directory and return its resolved Path."""
    workspace = Path(raw_path.strip()).expanduser()
    if not workspace.is_absolute():
        raise HTTPException(status_code=422, detail=f"{label} must be an absolute path.")
    if not workspace.is_dir():
        raise HTTPException(status_code=404, detail=f"{label} does not exist.")
    return workspace.resolve()


def _normalize_extra_paths(raw_paths: list[str], primary_workspace: str) -> list[str]:
    """Resolve, validate, and deduplicate additional workspace directory paths."""
    primary_key = _path_key(primary_workspace)
    seen_keys: set[str] = {primary_key}
    resolved: list[str] = []
    for raw in raw_paths:
        stripped = raw.strip()
        if not stripped:
            continue
        folder = str(_resolve_existing_dir(stripped, label="Additional folder"))
        key = _path_key(folder)
        if key not in seen_keys:
            seen_keys.add(key)
            resolved.append(folder)
    return resolved


@app.post("/api/projects")
async def create_project(req: CreateProjectRequest) -> dict:
    workspace_path = str(_resolve_existing_dir(req.workspace_path))
    async with project_store.lock:
        existing = project_store.find_by_path(workspace_path)
        if existing:
            return existing.model_dump()

        project = Project(name=req.name.strip(), workspace_path=workspace_path)
        return project_store.add_project(project).model_dump()


@app.patch("/api/projects/{project_id}")
async def update_project(project_id: str, req: UpdateProjectRequest) -> dict:
    resolved_path: str | None = None
    if req.workspace_path is not None:
        resolved_path = str(_resolve_existing_dir(req.workspace_path))

    async with project_store.lock:
        updated = project_store.update_project(
            project_id, name=req.name, workspace_path=resolved_path
        )
    if not updated:
        raise HTTPException(status_code=404, detail="Project not found.")

    for disk_room in store.list_rooms():
        room = get_cached_room(disk_room.id) or disk_room
        if room.project_id != project_id:
            continue
        path_changed = _path_key(room.settings.workspace_path) != _path_key(updated.workspace_path)
        if path_changed and orchestrator.is_running(room.id):
            await orchestrator.stop_room(room.id)
        async with store.lock_for(room.id):
            room.project_name = updated.name
            if path_changed:
                room.settings.workspace_path = updated.workspace_path
                room.session_ids = {"agy": None, "codex": None, "opencode": None}
                room.seen_msg_ids = {"agy": [], "codex": [], "opencode": []}
            save_and_cache(room)
        await broadcast_room(
            room.id,
            {
                "type": "room_updated",
                "room_id": room.id,
                "name": room.name,
                "project_id": room.project_id,
                "project_name": room.project_name,
                "settings": room.settings.model_dump(),
            },
        )
    return updated.model_dump()


@app.delete("/api/projects/{project_id}")
async def delete_project(project_id: str, force: bool = Query(default=False)) -> dict:
    assigned_rooms = [r for r in store.list_rooms() if r.project_id == project_id]
    if assigned_rooms and not force:
        raise HTTPException(
            status_code=409,
            detail=f"Project has {len(assigned_rooms)} assigned session(s). Delete sessions first or pass force=true.",
        )

    async with project_store.lock:
        deleted = project_store.delete_project(project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Project not found.")

    if assigned_rooms and force:
        for disk_room in assigned_rooms:
            room = get_cached_room(disk_room.id) or disk_room
            async with store.lock_for(room.id):
                room.project_id = None
                room.project_name = None
                save_and_cache(room)
    return {"ok": True, "detached_rooms": len(assigned_rooms)}


@app.get("/api/rooms")
async def list_rooms() -> list[dict]:
    rooms = get_all_rooms_cached()
    result = []
    for cached in rooms:
        last_msg = cached.messages[-1].model_dump() if cached.messages else None
        result.append(
            {
                "id": cached.id,
                "name": cached.name,
                "project_id": cached.project_id,
                "project_name": cached.project_name,
                "created_at": cached.created_at,
                "settings": cached.settings.model_dump(),
                "message_count": len(cached.messages),
                "last_message": last_msg,
                "is_running": orchestrator.is_running(cached.id),
            }
        )
    return result


@app.post("/api/rooms")
async def create_room(req: CreateRoomRequest) -> dict:
    if req.project_id:
        project = project_store.get_project(req.project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")
    else:
        workspace = _resolve_existing_dir(req.settings.workspace_path)
        workspace_path = str(workspace)
        project = project_store.find_by_path(workspace_path)
        if not project:
            project = project_store.add_project(
                Project(name=workspace.name or workspace_path, workspace_path=workspace_path)
            )

    global_settings = global_settings_store.get()
    extra_paths = _normalize_extra_paths(req.settings.extra_workspace_paths, project.workspace_path)
    settings_update: dict = {
        "workspace_path": project.workspace_path,
        "extra_workspace_paths": extra_paths,
    }
    if "read_only" not in req.settings.model_fields_set:
        settings_update["read_only"] = not global_settings.allow_edits
    if "restrict_to_workspace" not in req.settings.model_fields_set:
        settings_update["restrict_to_workspace"] = not global_settings.unrestricted_folders
    settings = req.settings.model_copy(update=settings_update)
    room = Room(
        name=req.name.strip(),
        project_id=project.id,
        project_name=project.name,
        settings=settings,
    )
    save_and_cache(room)
    return room.model_dump()


@app.get("/api/rooms/{room_id}")
async def get_room(room_id: str) -> dict:
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    data = room.model_dump()
    data["is_running"] = orchestrator.is_running(room_id)
    data["typing"] = orchestrator.get_typing(room_id)
    return data


@app.patch("/api/rooms/{room_id}/settings")
async def update_room_settings(room_id: str, req: UpdateRoomSettingsRequest) -> dict:
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    resolved_workspace_path: str | None = None
    if req.workspace_path is not None:
        resolved_workspace_path = str(_resolve_existing_dir(req.workspace_path))

    will_change_sandbox = (
        (
            resolved_workspace_path is not None
            and _path_key(resolved_workspace_path) != _path_key(room.settings.workspace_path)
        )
        or (req.read_only is not None and req.read_only != room.settings.read_only)
        or (
            req.restrict_to_workspace is not None
            and req.restrict_to_workspace != room.settings.restrict_to_workspace
        )
        or (req.extra_workspace_paths is not None)
    )
    if will_change_sandbox and orchestrator.is_running(room_id):
        await orchestrator.stop_room(room_id)

    async with store.lock_for(room_id):
        sandbox_changed = False
        if resolved_workspace_path is not None:
            if _path_key(resolved_workspace_path) != _path_key(room.settings.workspace_path):
                async with project_store.lock:
                    project = project_store.find_by_path(resolved_workspace_path)
                    if not project:
                        project = project_store.add_project(
                            Project(
                                name=Path(resolved_workspace_path).name or resolved_workspace_path,
                                workspace_path=resolved_workspace_path,
                            )
                        )
                room.project_id = project.id
                room.project_name = project.name
                room.settings.workspace_path = project.workspace_path
                room.settings.extra_workspace_paths = [
                    p
                    for p in room.settings.extra_workspace_paths
                    if _path_key(p) != _path_key(project.workspace_path)
                ]
                sandbox_changed = True
        if req.extra_workspace_paths is not None:
            normalized_extra = _normalize_extra_paths(
                req.extra_workspace_paths, room.settings.workspace_path
            )
            if normalized_extra != room.settings.extra_workspace_paths:
                room.settings.extra_workspace_paths = normalized_extra
                sandbox_changed = True
        if req.name is not None:
            room.name = req.name.strip()
        if req.execution_mode is not None:
            room.settings.execution_mode = req.execution_mode
        if req.max_followup_rounds is not None:
            room.settings.max_followup_rounds = req.max_followup_rounds
        if req.read_only is not None and req.read_only != room.settings.read_only:
            room.settings.read_only = req.read_only
            sandbox_changed = True
        if (
            req.restrict_to_workspace is not None
            and req.restrict_to_workspace != room.settings.restrict_to_workspace
        ):
            room.settings.restrict_to_workspace = req.restrict_to_workspace
            sandbox_changed = True
        if req.turn_timeout_seconds is not None:
            room.settings.turn_timeout_seconds = req.turn_timeout_seconds
        if sandbox_changed:
            # Reset CLI sessions so agents pick up the new folder/sandbox permissions immediately.
            room.session_ids = {"agy": None, "codex": None, "opencode": None}
            room.seen_msg_ids = {"agy": [], "codex": [], "opencode": []}
        save_and_cache(room)

    await broadcast_room(
        room_id,
        {
            "type": "room_updated",
            "room_id": room_id,
            "name": room.name,
            "project_id": room.project_id,
            "project_name": room.project_name,
            "settings": room.settings.model_dump(),
        },
    )
    return room.model_dump()


@app.post("/api/rooms/{room_id}/reset-sessions")
async def reset_sessions(room_id: str) -> dict:
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if orchestrator.is_running(room_id):
        await orchestrator.stop_room(room_id)
    async with store.lock_for(room_id):
        room.session_ids = {"agy": None, "codex": None, "opencode": None}
        room.seen_msg_ids = {"agy": [], "codex": [], "opencode": []}
        save_and_cache(room)
    return {"ok": True}


@app.post("/api/rooms/{room_id}/clear-messages")
async def clear_messages(room_id: str) -> dict:
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if orchestrator.is_running(room_id):
        await orchestrator.stop_room(room_id)
    async with store.lock_for(room_id):
        room.messages = []
        room.session_ids = {"agy": None, "codex": None, "opencode": None}
        room.seen_msg_ids = {"agy": [], "codex": [], "opencode": []}
        save_and_cache(room)
    removed_files = cleanup_room_uploads(UPLOADS_DIR, room_id)
    if removed_files:
        logger.info("Removed %d uploaded file(s) while clearing room %s", removed_files, room_id)
    await broadcast_room(room_id, {"type": "room_state", "room": room.model_dump()})
    return {"ok": True, "removed_attachments": removed_files}


def _safe_room_dir_name(room_id: str) -> str:
    try:
        return safe_room_id(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid room id.") from exc


def _sanitize_filename(raw_name: str) -> str:
    base = Path(raw_name).name.strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        return "file"
    return cleaned[:120]


def _persist_attachment_bytes(
    room_id: str,
    raw_name: str,
    mime_type: str,
    raw_bytes: bytes,
) -> dict:
    if len(raw_bytes) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 15 MB limit.")

    safe_room = _safe_room_dir_name(room_id)
    original_name = Path(raw_name).name.strip() or "file"
    safe_name = _sanitize_filename(original_name)
    att_id = uuid4().hex[:12]
    stored_name = f"{att_id}_{safe_name}"

    room_upload_dir = (UPLOADS_DIR / safe_room).resolve()
    room_upload_dir.mkdir(parents=True, exist_ok=True)
    dest_path = (room_upload_dir / stored_name).resolve()
    if room_upload_dir not in dest_path.parents:
        raise HTTPException(status_code=400, detail="Invalid attachment filename.")

    tmp_path = dest_path.with_name(f".{dest_path.name}.{uuid4().hex[:6]}.tmp")
    try:
        tmp_path.write_bytes(raw_bytes)
        os.replace(tmp_path, dest_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    guessed_mime, _ = mimetypes.guess_type(original_name)
    resolved_mime = (mime_type or "").strip() or guessed_mime or "application/octet-stream"
    ext = Path(original_name).suffix.lower()
    is_image = resolved_mime.startswith("image/") or ext in _IMAGE_EXTS

    attachment = Attachment(
        id=att_id,
        name=original_name,
        stored_name=stored_name,
        mime_type=resolved_mime,
        size=len(raw_bytes),
        is_image=is_image,
        url=f"/api/rooms/{safe_room}/attachments/{stored_name}",
        local_path=str(dest_path),
    )
    return attachment.model_dump()


@app.post("/api/rooms/{room_id}/attachments/raw")
async def upload_attachment_raw(
    room_id: str,
    request: Request,
    name: str = Query(min_length=1, max_length=255),
) -> dict:
    """Fast zero-base64 binary attachment upload endpoint."""
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 15 MB limit.")

    raw_bytes = await request.body()
    mime_type = (request.headers.get("content-type") or "").split(";", 1)[0].strip()
    return _persist_attachment_bytes(room_id, name, mime_type, raw_bytes)


@app.post("/api/rooms/{room_id}/attachments")
async def upload_attachment(room_id: str, req: UploadAttachmentRequest) -> dict:
    room = get_cached_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    b64_payload = req.content_base64.strip()
    if "," in b64_payload and b64_payload.startswith("data:"):
        b64_payload = b64_payload.split(",", 1)[1]

    try:
        raw_bytes = base64.b64decode(b64_payload, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Invalid base64 file content.") from exc

    return _persist_attachment_bytes(room_id, req.name, req.mime_type, raw_bytes)


@app.get("/api/rooms/{room_id}/attachments/{stored_name}")
async def get_attachment(room_id: str, stored_name: str) -> FileResponse:
    safe_room = _safe_room_dir_name(room_id)
    if Path(stored_name).name != stored_name or "/" in stored_name or "\\" in stored_name:
        raise HTTPException(status_code=400, detail="Invalid attachment name.")

    room_upload_dir = (UPLOADS_DIR / safe_room).resolve()
    file_path = (room_upload_dir / stored_name).resolve()
    if room_upload_dir not in file_path.parents or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Attachment not found.")

    guessed_mime, _ = mimetypes.guess_type(str(file_path))
    return FileResponse(file_path, media_type=guessed_mime or "application/octet-stream")


@app.delete("/api/rooms/{room_id}")
async def delete_room(room_id: str) -> dict:
    if orchestrator.is_running(room_id):
        await orchestrator.stop_room(room_id)
    _rooms_cache.pop(room_id, None)
    if not store.delete_room(room_id):
        raise HTTPException(status_code=404, detail="Room not found")

    removed_files = cleanup_room_uploads(UPLOADS_DIR, room_id)
    await broadcast_room(room_id, {"type": "room_deleted", "room_id": room_id})
    for ws in list(_ws_clients.pop(room_id, set())):
        try:
            await ws.close(code=1000, reason="Room deleted")
        except Exception:
            pass
    logger.info("Deleted room %s (removed %d uploaded file(s))", room_id, removed_files)
    return {"ok": True, "removed_attachments": removed_files}


@app.websocket("/ws/{room_id}")
async def websocket_room(websocket: WebSocket, room_id: str) -> None:
    room = get_cached_room(room_id)
    if not room:
        await websocket.close(code=4404, reason="Room not found")
        return

    await websocket.accept()
    _ws_clients[room_id].add(websocket)

    try:
        await websocket.send_json(
            {
                "type": "room_state",
                "room": room.model_dump(),
                "is_running": orchestrator.is_running(room_id),
                "typing": orchestrator.get_typing(room_id),
            }
        )

        while True:
            try:
                raw_text = await websocket.receive_text()
            except WebSocketDisconnect:
                raise
            try:
                payload = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "Invalid JSON payload."})
                continue
            if not isinstance(payload, dict):
                await websocket.send_json({"type": "error", "message": "Payload must be a JSON object."})
                continue

            action = payload.get("type")

            if action == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if action == "stop_run":
                await orchestrator.stop_room(room_id)
                continue

            if action == "discuss_round":
                if orchestrator.is_running(room_id):
                    await websocket.send_json(
                        {"type": "error", "message": "Agents are currently replying. Stop or wait first."}
                    )
                    continue
                orchestrator.start_background_run(
                    room=room,
                    initial_targets=list(ALL_AGENTS),
                    broadcast=lambda ev: broadcast_room(room_id, ev),
                    save_fn=save_and_cache,
                    lock=store.lock_for(room_id),
                    allow_followups=False,
                )
                continue

            if action == "send_message":
                text = str(payload.get("text") or "").strip()
                if len(text) > MAX_MESSAGE_CHARS:
                    await websocket.send_json(
                        {"type": "error", "message": f"Message exceeds {MAX_MESSAGE_CHARS} character limit."}
                    )
                    continue

                raw_attachments = payload.get("attachments") or []
                valid_attachments: list[Attachment] = []
                if isinstance(raw_attachments, list):
                    safe_room = _safe_room_dir_name(room_id)
                    room_upload_dir = (UPLOADS_DIR / safe_room).resolve()
                    for item in raw_attachments[:MAX_ATTACHMENTS_PER_MESSAGE]:
                        if not isinstance(item, dict):
                            continue
                        try:
                            att = Attachment.model_validate(item)
                        except Exception:
                            continue
                        if Path(att.stored_name).name != att.stored_name:
                            continue
                        disk_file = (room_upload_dir / att.stored_name).resolve()
                        if room_upload_dir in disk_file.parents and disk_file.is_file():
                            att.local_path = str(disk_file)
                            att.url = f"/api/rooms/{safe_room}/attachments/{att.stored_name}"
                            att.size = disk_file.stat().st_size
                            valid_attachments.append(att)

                if not text and not valid_attachments:
                    continue
                if orchestrator.is_running(room_id):
                    await websocket.send_json(
                        {"type": "error", "message": "Wait for the current round to finish or click Stop."}
                    )
                    continue

                reply_to_id = payload.get("reply_to_id")
                reply_to_sender = None

                async with store.lock_for(room_id):
                    if reply_to_id:
                        for existing in room.messages:
                            if existing.id == reply_to_id:
                                reply_to_sender = existing.sender
                                break
                    user_msg = Message(
                        sender="user",
                        text=text,
                        reply_to_id=reply_to_id,
                        mentions=parse_mentions(text),
                        attachments=valid_attachments,
                        round_index=0,
                    )
                    room.messages.append(user_msg)
                    save_and_cache(room)

                client_id = payload.get("client_id")
                event_payload: dict = {
                    "type": "message_added",
                    "room_id": room_id,
                    "message": user_msg.model_dump(),
                }
                if isinstance(client_id, str) and client_id:
                    event_payload["client_id"] = client_id
                await broadcast_room(room_id, event_payload)

                targets = resolve_user_targets(text, reply_to_sender=reply_to_sender)
                orchestrator.start_background_run(
                    room=room,
                    initial_targets=targets,
                    broadcast=lambda ev: broadcast_room(room_id, ev),
                    save_fn=save_and_cache,
                    lock=store.lock_for(room_id),
                    allow_followups=True,
                )
                continue

            await websocket.send_json({"type": "error", "message": f"Unknown action: {action}"})
    except WebSocketDisconnect:
        pass
    finally:
        _ws_clients[room_id].discard(websocket)
