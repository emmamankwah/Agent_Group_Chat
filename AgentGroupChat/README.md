# AgentGroupChat

A local, WhatsApp-style **4-way AI group chat** web application that brings **You**, **Antigravity (`@agy`)**, **Codex (`@codex`)**, and **OpenCode (`@opencode`)** into the same shared conversation around your local project workspaces.

Built with a **FastAPI + WebSocket** backend, **zero-build vanilla HTML/CSS/JS** frontend, and local JSON persistence.

---

## Features

- **4-Way Real-Time Group Chat**: Chat simultaneously with three local AI coding CLIs in a familiar group-chat interface with live typing indicators, reply-to message quoting, Markdown rendering, fenced code blocks with one-click copy, and `@mention` autocomplete.
- **Mention Routing & Agent-to-Agent Follow-Up Hops**:
  - Send a message without a mention (or tag `@all` / `@everyone`) to ask all three agents.
  - Tag specific agents (`@agy` / `@antigravity`, `@codex`, `@opencode`) or reply directly to one agent's bubble to route only to them.
  - When agents `@mention` each other in their replies, the orchestrator automatically runs follow-up rounds (configurable from `0` to `5` hops).
  - Trigger an extra round anytime with **Discuss (+1)**, or abort an in-progress round and terminate running CLI subprocesses with **Stop**.
- **Parallel & Sequential Turn Modes**:
  - **Parallel** *(default)*: All targeted agents execute concurrently on the same conversation snapshot.
  - **Sequential**: Agents reply one after another so each agent sees earlier replies from the same round.
- **Persistent CLI Sessions & Delta Prompts**:
  - Maintains each agent's native CLI conversation/session ID per room alongside per-agent read cursors (`seen_msg_ids`).
  - Resumed turns send only unseen group-chat updates rather than replaying the full transcript.
- **Multi-Project & Workspace Controls**:
  - Register named workspace folders under **Projects** and create multiple chat sessions per project.
  - Attach additional directories (`extra_workspace_paths`) or keep folder access unrestricted so agents can also inspect directories referenced directly in chat messages.
  - Configure per-room **Read-only safe discussion mode** and **Restrict agents to workspace folder only**, or toggle **Global access** across all rooms.
- **Zero-Database Local Persistence**: Rooms, projects, and global settings are stored atomically as JSON files under `data/`.

---

## Prerequisites

- **Python 3.10+**
- Local AI agent CLIs installed, authenticated, and available on your `PATH`:
  - **Antigravity CLI**: `agy.exe` / `agy`
  - **Codex CLI**: `codex.cmd` / `codex`
  - **OpenCode CLI**: `opencode.cmd` / `opencode`

*(You can still chat with any subset of installed CLIs by tagging them directly; missing CLIs report an inline error bubble without crashing the room.)*

---

## Quick Start

### 1. Install Dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Run the App

**Windows (PowerShell helper script):**

```powershell
.\start.ps1
```

Optional flags:

```powershell
.\start.ps1 -Port 4173 -NoBrowser
```

**Cross-platform / Manual start:**

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 4173
```

Then open **http://127.0.0.1:4173** in your browser.

---

## Usage Guide

### Mentioning & Replying

| Input | Who Responds |
| --- | --- |
| `What do you think of this refactor?` | All 3 agents (`@agy`, `@codex`, `@opencode`) |
| `@all` or `@everyone` | All 3 agents |
| `@agy` or `@antigravity` | Antigravity only |
| `@codex` | Codex only |
| `@opencode` | OpenCode only |
| `@agy @codex compare these approaches` | Antigravity and Codex |
| Reply to a specific agent's message (no `@mention`) | That agent only |

Press **Enter** to send, **Shift+Enter** for a newline, and type `@` in the composer to open the mention picker.

### Projects, Sessions & Settings

- **Projects**: Click **+ Add** in the sidebar to register an absolute workspace directory. New sessions inherit the currently selected project.
- **Global Access**: Controls app-wide defaults for unrestricted folder access and file edits, and can apply changes across all existing rooms.
- **Session Settings** (per room):
  - **Primary Workspace** & **Extra Folders**: Absolute folder paths accessible to the agents.
  - **Turn mode**: `Parallel` or `Sequential`.
  - **Follow-up hops**: Maximum automatic agent-to-agent `@mention` follow-up rounds (`0`–`5`, default `2`).
  - **Read-only safe discussion mode**: Instructs and configures CLIs to avoid modifying files.
  - **Restrict agents to workspace folder only**: Limits agent access to the primary workspace (and listed extra folders) and disables auto-detection of external paths mentioned in chat.
  - **Reset Sessions**: Clears stored CLI session IDs and read cursors so agents start fresh on the next turn (also happens automatically whenever workspace or sandbox permissions change).
  - **Clear**: Deletes all messages and resets sessions in the active room.

> **Security & Permissions Note**  
> By default, **Global access** allows file edits and unrestricted folder access across rooms. In that mode, the adapters pass permissive CLI flags (`--mode=auto --dangerously-skip-permissions` for Antigravity, `--dangerously-bypass-approvals-and-sandbox` for Codex, and `--auto` for OpenCode). If you only want discussion or are working with sensitive repositories, enable **Read-only safe discussion mode** and/or **Restrict agents to workspace folder only**.

---

## Architecture & Project Structure

```text
AgentGroupChat/
├── backend/
│   ├── main.py                  # FastAPI app, REST endpoints, WebSocket hub, static frontend hosting
│   ├── models.py                # Pydantic schemas for rooms, messages, projects, and settings
│   ├── orchestrator.py          # Mention routing, delta prompt builder, parallel/sequential runner
│   ├── store.py                 # Atomic JSON persistence (rooms, projects, global settings)
│   └── adapters/
│       ├── base.py              # Adapter protocol, subprocess lifecycle, NDJSON parser, tree termination
│       ├── agy_adapter.py       # Antigravity CLI adapter (`agy --output-format=stream-json`)
│       ├── codex_adapter.py     # Codex CLI adapter (`codex exec --json` / `exec resume --json`)
│       └── opencode_adapter.py  # OpenCode CLI adapter (`opencode run --format json`)
├── frontend/
│   ├── index.html               # App layout, sidebar, modals, composer
│   ├── app.js                   # WebSocket client, mention popup, Markdown renderer, settings UI
│   └── styles.css               # WhatsApp-inspired dark theme styling
├── tests/
│   ├── test_adapters.py         # CLI output parser and adapter command tests
│   ├── test_orchestrator.py     # Mention routing, delta prompts, parallel turns, follow-up caps
│   └── test_api.py              # REST API and WebSocket round-trip tests (mocked adapters)
├── data/                        # Local JSON storage created/updated at runtime
│   ├── global_settings.json
│   ├── projects.json
│   └── rooms/
├── requirements.txt
└── start.ps1
```

### How the Adapters Work

Each adapter implements the `AgentAdapter` protocol in [backend/adapters/base.py](backend/adapters/base.py) and invokes its respective CLI asynchronously as a subprocess:

- **Antigravity** ([backend/adapters/agy_adapter.py](backend/adapters/agy_adapter.py)): Runs `agy --output-format=stream-json --disable-slash-commands` with `--resume=<conversation_id>`, `--add-dir` for extra directories, and mode/sandbox flags based on room settings.
- **Codex** ([backend/adapters/codex_adapter.py](backend/adapters/codex_adapter.py)): Runs `codex exec --json` (or `codex exec resume --json <thread_id> -`), passing the prompt over `stdin` and applying `-s` / approval flags according to room settings.
- **OpenCode** ([backend/adapters/opencode_adapter.py](backend/adapters/opencode_adapter.py)): Runs `opencode run --format json --dir <workspace>` with `--session <session_id>` and `--auto` when edit mode is enabled.

---

## API & WebSocket Reference

### REST Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/meta` | Participant metadata and agent IDs |
| `GET` | `/api/global-settings` | Retrieve app-wide folder/edit access settings |
| `PATCH` | `/api/global-settings` | Update global access settings (optionally applying to existing rooms) |
| `GET` | `/api/projects` | List registered workspace projects |
| `POST` | `/api/projects` | Register a new workspace project |
| `GET` | `/api/rooms` | List all chat rooms with summary metadata |
| `POST` | `/api/rooms` | Create a new chat room |
| `GET` | `/api/rooms/{room_id}` | Fetch full room state, messages, running status, and typing state |
| `PATCH` | `/api/rooms/{room_id}/settings` | Update room name, workspace, extra folders, turn mode, or safety flags |
| `POST` | `/api/rooms/{room_id}/reset-sessions` | Stop active runs and reset CLI sessions/read cursors |
| `POST` | `/api/rooms/{room_id}/clear-messages` | Stop active runs, delete messages, and reset sessions |
| `DELETE` | `/api/rooms/{room_id}` | Stop active runs and delete a room |

### WebSocket (`/ws/{room_id}`)

- **Client → Server events**:
  - `send_message`: `{ "type": "send_message", "text": "...", "reply_to_id": null }`
  - `discuss_round`: `{ "type": "discuss_round" }`
  - `stop_run`: `{ "type": "stop_run" }`
- **Server → Client events**:
  - `room_state`, `room_updated`, `message_added`, `typing_update`, `run_finished`, `error`

---

## Running Tests

The test suite uses mocked adapters, so it runs fast without invoking live AI CLIs:

```bash
pytest
```
