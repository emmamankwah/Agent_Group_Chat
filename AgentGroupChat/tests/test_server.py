"""Server-side endpoint, attachment, project CRUD, and storage tests."""

from __future__ import annotations

import asyncio
import base64
from pathlib import Path

import pytest
from fastapi import HTTPException

from backend import main as server_main
from backend.models import (
    CreateProjectRequest,
    CreateRoomRequest,
    UpdateProjectRequest,
    UploadAttachmentRequest,
)
from backend.orchestrator import ChatOrchestrator
from backend.store import GlobalSettingsStore, ProjectStore, RoomStore


def _setup_isolated_server(tmp_path: Path, monkeypatch) -> tuple[Path, Path]:
    rooms_dir = tmp_path / "rooms"
    uploads_dir = tmp_path / "uploads"
    ws_dir = tmp_path / "workspace_alpha"
    ws_dir.mkdir(parents=True)

    monkeypatch.setattr(server_main, "store", RoomStore(rooms_dir))
    monkeypatch.setattr(server_main, "project_store", ProjectStore(tmp_path / "projects.json"))
    monkeypatch.setattr(
        server_main, "global_settings_store", GlobalSettingsStore(tmp_path / "global_settings.json")
    )
    monkeypatch.setattr(server_main, "UPLOADS_DIR", uploads_dir)
    monkeypatch.setattr(server_main, "orchestrator", ChatOrchestrator())
    monkeypatch.setattr(server_main, "_rooms_cache", {})
    monkeypatch.setattr(server_main, "_ws_clients", server_main.defaultdict(set))
    return ws_dir, uploads_dir


def test_health_endpoint_reports_server_and_agents(tmp_path: Path, monkeypatch) -> None:
    _setup_isolated_server(tmp_path, monkeypatch)
    health = asyncio.run(server_main.get_health())
    assert health["status"] == "ok"
    assert isinstance(health["uptime_seconds"], float)
    assert set(health["agents"].keys()) == {"agy", "codex", "opencode"}
    assert health["active_runs"] == []


def test_attachment_upload_fetch_and_cleanup_on_clear_and_delete(
    tmp_path: Path, monkeypatch
) -> None:
    ws_dir, uploads_dir = _setup_isolated_server(tmp_path, monkeypatch)

    async def _run() -> None:
        proj = await server_main.create_project(
            CreateProjectRequest(name="Alpha", workspace_path=str(ws_dir))
        )
        room = await server_main.create_room(
            CreateRoomRequest(name="Uploads Room", project_id=proj["id"])
        )
        room_id = room["id"]

        payload = base64.b64encode(b"hello attachment").decode("ascii")
        att = await server_main.upload_attachment(
            room_id,
            UploadAttachmentRequest(
                name="../evil/notes.txt", mime_type="text/plain", content_base64=payload
            ),
        )
        assert att["name"] == "notes.txt"
        assert att["is_image"] is False
        assert att["size"] == len(b"hello attachment")
        assert Path(att["local_path"]).is_file()

        resp = await server_main.get_attachment(room_id, att["stored_name"])
        assert Path(resp.path).read_bytes() == b"hello attachment"

        # Path traversal attempt must be rejected.
        with pytest.raises(HTTPException) as exc:
            await server_main.get_attachment(room_id, "..\\secret.txt")
        assert exc.value.status_code == 400

        # Clearing messages removes orphaned uploaded files.
        cleared = await server_main.clear_messages(room_id)
        assert cleared["removed_attachments"] == 1
        assert not Path(att["local_path"]).exists()

        # Upload another file and verify deleting the room cleans it up too.
        att2 = await server_main.upload_attachment(
            room_id,
            UploadAttachmentRequest(
                name="shot.png",
                mime_type="image/png",
                content_base64="data:image/png;base64," + payload,
            ),
        )
        assert att2["is_image"] is True
        assert Path(att2["local_path"]).is_file()

        deleted = await server_main.delete_room(room_id)
        assert deleted["ok"] is True
        assert deleted["removed_attachments"] == 1
        assert not (uploads_dir / room_id).exists()

    asyncio.run(_run())


def test_project_update_and_delete_protection(tmp_path: Path, monkeypatch) -> None:
    ws_dir, _ = _setup_isolated_server(tmp_path, monkeypatch)
    ws_dir_2 = tmp_path / "workspace_beta"
    ws_dir_2.mkdir()

    async def _run() -> None:
        proj = await server_main.create_project(
            CreateProjectRequest(name="Alpha", workspace_path=str(ws_dir))
        )
        room = await server_main.create_room(
            CreateRoomRequest(name="Session 1", project_id=proj["id"])
        )

        # Rename & repoint project -> room stays synchronized.
        updated = await server_main.update_project(
            proj["id"],
            UpdateProjectRequest(name="Alpha Renamed", workspace_path=str(ws_dir_2)),
        )
        assert updated["name"] == "Alpha Renamed"
        room_after = await server_main.get_room(room["id"])
        assert room_after["project_name"] == "Alpha Renamed"
        assert room_after["settings"]["workspace_path"] == str(ws_dir_2.resolve())

        # Deleting a project with assigned rooms fails with 409 unless force=True.
        with pytest.raises(HTTPException) as exc:
            await server_main.delete_project(proj["id"], force=False)
        assert exc.value.status_code == 409

        forced = await server_main.delete_project(proj["id"], force=True)
        assert forced["ok"] is True
        assert forced["detached_rooms"] == 1

        detached_room = await server_main.get_room(room["id"])
        assert detached_room["project_id"] is None

    asyncio.run(_run())


def test_raw_binary_attachment_upload_and_store_caching(tmp_path: Path, monkeypatch) -> None:
    ws_dir, _ = _setup_isolated_server(tmp_path, monkeypatch)

    class DummyRequest:
        def __init__(self, body: bytes, content_type: str) -> None:
            self._body = body
            self.headers = {"content-type": content_type, "content-length": str(len(body))}

        async def body(self) -> bytes:
            return self._body

    async def _run() -> None:
        proj = await server_main.create_project(
            CreateProjectRequest(name="FastProj", workspace_path=str(ws_dir))
        )
        # ProjectStore should now serve from in-memory cache.
        assert server_main.project_store._cache is not None
        assert len(server_main.project_store.list_projects()) == 1

        room = await server_main.create_room(
            CreateRoomRequest(name="Fast Room", project_id=proj["id"])
        )
        raw_png = b"\x89PNG\r\n\x1a\nBINARYDATA"
        att = await server_main.upload_attachment_raw(
            room["id"],
            DummyRequest(raw_png, "image/png"),  # type: ignore[arg-type]
            name="fast.png",
        )
        assert att["is_image"] is True
        assert att["size"] == len(raw_png)
        assert Path(att["local_path"]).read_bytes() == raw_png

        rooms_list = await server_main.list_rooms()
        assert len(rooms_list) == 1
        assert rooms_list[0]["id"] == room["id"]

    asyncio.run(_run())


def test_serve_index_injects_asset_versions_and_nocache_headers() -> None:
    resp = asyncio.run(server_main.serve_index())
    body = resp.body.decode("utf-8")
    assert "no-store" in resp.headers.get("cache-control", "")
    assert "/static/styles.css?v=" in body
    assert "/static/app.js?v=" in body
