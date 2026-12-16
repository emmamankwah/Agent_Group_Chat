"""FastAPI REST and WebSocket endpoint tests using mocked orchestrator adapters."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend import main as server_main
from backend.adapters.base import AdapterResult
from backend.orchestrator import ChatOrchestrator
from backend.store import GlobalSettingsStore, ProjectStore, RoomStore


class StubAdapter:
    def __init__(self, agent_id: str, reply: str) -> None:
        self.agent_id = agent_id
        self.reply = reply

    async def run_turn(
        self,
        prompt: str,
        workspace_path: str,
        session_id: str | None = None,
        read_only: bool = True,
        timeout_seconds: int = 180,
        active_procs=None,
    ) -> AdapterResult:
        return AdapterResult(text=self.reply, session_id=f"{self.agent_id}-s1")


def test_rest_and_websocket_roundtrip(tmp_path: Path, monkeypatch) -> None:
    test_store = RoomStore(tmp_path / "rooms")
    test_projects = ProjectStore(tmp_path / "projects.json")
    test_global = GlobalSettingsStore(tmp_path / "global_settings.json")
    test_orch = ChatOrchestrator(
        adapters={
            "agy": StubAdapter("agy", "Hi from @agy"),
            "codex": StubAdapter("codex", "Hi from @codex"),
            "opencode": StubAdapter("opencode", "Hi from @opencode"),
        }
    )
    monkeypatch.setattr(server_main, "store", test_store)
    monkeypatch.setattr(server_main, "project_store", test_projects)
    monkeypatch.setattr(server_main, "global_settings_store", test_global)
    monkeypatch.setattr(server_main, "orchestrator", test_orch)
    monkeypatch.setattr(server_main, "_rooms_cache", {})

    with TestClient(server_main.app) as client:
        res_home = client.get("/")
        assert res_home.status_code == 200
        assert "AgentGroupChat" in res_home.text

        rooms = client.get("/api/rooms").json()
        assert len(rooms) == 1
        room_id = rooms[0]["id"]

        upd = client.patch(
            f"/api/rooms/{room_id}/settings",
            json={"max_followup_rounds": 1, "execution_mode": "parallel"},
        )
        assert upd.status_code == 200
        assert upd.json()["settings"]["max_followup_rounds"] == 1

        with client.websocket_connect(f"/ws/{room_id}") as ws:
            initial = ws.receive_json()
            assert initial["type"] == "room_state"

            ws.send_json({"type": "send_message", "text": "@all hello team"})

            seen_messages = []
            while True:
                ev = ws.receive_json()
                if ev["type"] == "message_added":
                    seen_messages.append(ev["message"]["sender"])
                elif ev["type"] == "run_finished":
                    break

            assert "user" in seen_messages
            assert set(seen_messages) == {"user", "agy", "codex", "opencode"}


def test_update_room_settings_allows_switching_workspace_and_sandbox(tmp_path: Path, monkeypatch) -> None:
    ws_a = tmp_path / "FocusFlow"
    ws_b = tmp_path / "hackerrank"
    ws_extra = tmp_path / "extra"
    ws_a.mkdir()
    ws_b.mkdir()
    ws_extra.mkdir()

    test_store = RoomStore(tmp_path / "rooms")
    test_projects = ProjectStore(tmp_path / "projects.json")
    test_global = GlobalSettingsStore(tmp_path / "global_settings.json")
    monkeypatch.setattr(server_main, "store", test_store)
    monkeypatch.setattr(server_main, "project_store", test_projects)
    monkeypatch.setattr(server_main, "global_settings_store", test_global)
    monkeypatch.setattr(server_main, "_rooms_cache", {})

    with TestClient(server_main.app) as client:
        created = client.post(
            "/api/rooms",
            json={"name": "Cross Folder", "settings": {"workspace_path": str(ws_a)}},
        ).json()
        room_id = created["id"]
        assert created["settings"]["read_only"] is False
        assert created["settings"]["restrict_to_workspace"] is False

        # Simulate existing agent sessions before changing sandbox/workspace settings.
        room_obj = server_main.get_cached_room(room_id)
        assert room_obj is not None
        room_obj.session_ids["codex"] = "old-thread"

        upd = client.patch(
            f"/api/rooms/{room_id}/settings",
            json={
                "workspace_path": str(ws_b),
                "extra_workspace_paths": [str(ws_extra)],
                "read_only": False,
                "restrict_to_workspace": False,
            },
        )
        assert upd.status_code == 200
        body = upd.json()
        assert body["settings"]["workspace_path"] == str(ws_b.resolve())
        assert body["settings"]["extra_workspace_paths"] == [str(ws_extra.resolve())]
        assert body["project_name"] == "hackerrank"
        assert body["session_ids"]["codex"] is None
