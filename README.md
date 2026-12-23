# AgentGroupChat

A local, WhatsApp-style **4-way AI group chat** web app that puts **You**, **Antigravity (`@agy`)**, **Codex (`@codex`)**, and **OpenCode (`@opencode`)** in one shared conversation around your local workspaces.

It combines a **FastAPI + WebSocket** backend, a **zero-build vanilla HTML/CSS/JS** frontend, and atomic **local JSON** persistence. No database or build step is required.

---

## Highlights

- **4-way real-time group chat**: message the three local AI coding CLIs in a familiar chat UI with typing indicators, reply quoting, Markdown rendering, fenced code blocks with copy buttons, and `@mention` autocomplete.
- **Chat-like layout**:
  - **Left panel**: projects, workspace selection, global access, and per-session settings.
  - **Center pane**: active conversation with agent avatars and bubbles.
  - **Right panel**: ChatGPT-style **Chat History** grouped into collapsible workspace folders, with search, thread previews, timestamps, active highlight, and running indicator.
- **Read Only / Read & Write toggle**: a prominent segmented button in the left panel controls whether agents may only inspect files or also edit/create them. Changes apply immediately to the active session.
- **Mention routing and follow-up rounds**:
  - No mention (or `@all` / `@everyone`) asks all three agents.
  - Mention one or more agents (`@agy`, `@antigravity`, `@codex`, `@opencode`) to target only them.
  - Replying to a message targets that sender.
  - When agents `@mention` each other, the orchestrator runs automatic follow-up rounds (configurable from `0` to `5`).
  - **Discuss (+1)** requests another round; **Stop** aborts the current round and terminates running CLI subprocesses.
- **Parallel or sequential turns**: in Parallel mode targeted agents run concurrently on the same snapshot; in Sequential mode each agent sees earlier replies from the same round.
- **Persistent CLI sessions and delta prompts**: each agent's native CLI conversation/session ID is stored per room, and resumed turns send only unseen group-chat updates.
- **Multi-project support**: register named workspace folders, create multiple sessions per project, add extra folders, and optionally restrict agent access to the workspace.
- **Local JSON storage**: rooms, projects, and global settings are saved atomically under `AgentGroupChat/data/`.

---

## Repository Layout

```text
Agent_Group_Chat/
├── README.md                          # This file
└── AgentGroupChat/
    ├── backend/
    │   ├── main.py                    # FastAPI app, REST endpoints, WebSocket hub, static frontend hosting
    │   ├── models.py                  # Pydantic schemas for rooms, messages, projects, settings
    │   ├── orchestrator.py            # Mention routing, delta prompt builder, parallel/sequential runner
    │   ├── store.py                   # Atomic JSON persistence
    │   └── adapters/
    │       ├── base.py                # Adapter protocol, subprocess lifecycle, NDJSON parser, tree termination
    │       ├── agy_adapter.py         # Antigravity CLI adapter
    │       ├── codex_adapter.py       # Codex CLI adapter
    │       └── opencode_adapter.py    # OpenCode CLI adapter
    ├── frontend/
    │   ├── index.html                 # App layout, sidebars, modals, composer
    │   ├── app.js                     # WebSocket client, routing UI, Markdown renderer, history panel, settings
    │   └── styles.css                 # Dark theme styling and responsive layout
    ├── tests/
    │   ├── test_adapters.py           # CLI output parser and adapter command tests
    │   ├── test_orchestrator.py       # Mention routing, delta prompts, turn orchestration tests
    │   └── test_api.py                # REST API and WebSocket round-trip tests (mocked adapters)
    ├── data/                          # Runtime JSON storage (created/updated automatically)
    │   ├── global_settings.json
    │   ├── projects.json
    │   └── rooms/
    ├── requirements.txt
    ├── start.ps1                      # Windows PowerShell launcher
    └── README.md                      # Original app-focused README
```

---

## Prerequisites

- **Python 3.10+** (tested with Python 3.13)
- The following local AI agent CLIs installed, authenticated, and available on your `PATH`:
  - **Antigravity CLI**: `agy.exe` / `agy`
  - **Codex CLI**: `codex.cmd` / `codex`
  - **OpenCode CLI**: `opencode.cmd` / `opencode`

You can still chat with any subset of installed CLIs by tagging them directly. Missing CLIs report an inline error bubble without crashing the room.

---

## Quick Start

Run these commands from the `AgentGroupChat/` directory.

### 1. Install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Start the backend and frontend

**Windows helper script** (recommended):

```powershell
.\start.ps1
```

Optional flags:

```powershell
.\start.ps1 -Port 4173 -NoBrowser
```

**Manual / cross-platform start:**

```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 4173
```

Then open **http://127.0.0.1:4173**. The FastAPI server hosts both the API and the static frontend.

---

## Using the App

### Layout

- **Left panel**: brand and participant pills, **Projects** list (`+ Add` to register a workspace), **Global access** toggle, and **Session Settings** for the active room.
- **Center pane**: active chat, typing subtitle, mode badge, header actions (**history toggle**, **Discuss (+1)**, **Stop**), reply banner, and message composer.
- **Right panel: Chat History**: conversations grouped into collapsible project folders. Click a folder to collapse/expand it, use the search box to filter by session name, project, or message text, and click any thread to open that session. On desktop the header button collapses/expands the panel; on mobile it becomes a slide-in drawer.

### Mentioning and replying

| Input | Who responds |
| --- | --- |
| `What do you think of this refactor?` | All 3 agents |
| `@all` or `@everyone` | All 3 agents |
| `@agy` or `@antigravity` | Antigravity only |
| `@codex` | Codex only |
| `@opencode` | OpenCode only |
| `@agy @codex compare these approaches` | Antigravity and Codex |
| Reply to a specific agent's message (no mention) | That agent only |

Press **Enter** to send, **Shift+Enter** for a newline, and type `@` in the composer to open the mention picker (arrow keys / Tab / Enter to select, Escape to dismiss).

### File permissions: Read Only vs Read & Write

The **Agent File Permissions** segmented button at the top of Session Settings controls the active room's `read_only` setting:

- **Read Only**: agents can inspect the workspace but are instructed/configured not to modify files.
- **Read & Write**: agents may read, edit, and create files.

Clicking a mode applies the change immediately through the API. Changing permissions resets the room's CLI sessions and read cursors so the agents pick up the new sandbox rules on the next turn.

### Projects, sessions, and settings

- **Projects**: register an absolute workspace folder. New sessions inherit the currently selected project.
- **Global access**: app-wide default for unrestricted folder access and file edits; can be applied across all existing rooms.
- **Session Settings** (per room):
  - **Primary Workspace** and **Extra Folders** (absolute paths, one per line).
  - **Turn mode**: `Parallel` or `Sequential`.
  - **Follow-up hops**: maximum automatic agent-to-agent follow-up rounds (`0`–`5`, default `2`).
  - **Restrict agents to workspace folder only**: limits access to the primary workspace and listed extra folders and disables auto-detection of other paths mentioned in chat.
  - **Save Settings**: persists workspace, turn mode, follow-up, and restriction changes.
  - **Reset Sessions**: clears stored CLI session IDs and read cursors.
  - **Clear**: deletes all messages and resets sessions in the active room.

> **Security and permissions note**
> By default, global access permits file edits and unrestricted folder access. In that mode, adapters pass permissive CLI flags (`--mode=auto --dangerously-skip-permissions` for Antigravity, `--dangerously-bypass-approvals-and-sandbox` for Codex, and `--auto` for OpenCode). For discussion-only work or sensitive repositories, switch the session to **Read Only** and/or enable **Restrict agents to workspace folder only**.

---

## How It Works

### Backend

- `backend/main.py` exposes the REST API, serves `frontend/` as static files, and runs one WebSocket hub per room.
- `backend/orchestrator.py` parses mentions, determines the targeted agents, builds delta prompts from each agent's read cursor, and executes turns in parallel or sequential mode with follow-up rounds.
- `backend/store.py` persists rooms, projects, and settings as JSON using atomic writes and per-room locks.
- `backend/models.py` defines the Pydantic schemas used by both storage and API.

### Agent adapters

Each adapter implements the `AgentAdapter` protocol in `backend/adapters/base.py` and runs its CLI asynchronously as a subprocess with NDJSON/stream parsing and tree termination on stop:

- **Antigravity** (`agy_adapter.py`): `agy --output-format=stream-json --disable-slash-commands`, plus `--resume=<conversation_id>`, `--add-dir` for extra directories, and mode/sandbox flags from room settings.
- **Codex** (`codex_adapter.py`): `codex exec --json` or `codex exec resume --json <thread_id> -`, with the prompt passed over `stdin` and sandbox/approval flags from room settings.
- **OpenCode** (`opencode_adapter.py`): `opencode run --format json --dir <workspace>`, with `--session <session_id>` and `--auto` when edit mode is enabled.

### Persistence

Runtime state lives under `AgentGroupChat/data/`:

- `global_settings.json`: app-wide `unrestricted_folders` and `allow_edits` defaults.
- `projects.json`: registered workspaces.
- `rooms/*.json`: full room state including messages, settings, CLI session IDs, and per-agent read cursors.

---

## API and WebSocket Reference

### REST endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/meta` | Participant metadata and agent IDs |
| `GET` | `/api/global-settings` | Retrieve app-wide folder/edit access settings |
| `PATCH` | `/api/global-settings` | Update global access settings (optionally applying to existing rooms) |
| `GET` | `/api/projects` | List registered workspace projects |
| `POST` | `/api/projects` | Register a new workspace project |
| `GET` | `/api/rooms` | List all chat rooms with summaries (last message, message count, running state) |
| `POST` | `/api/rooms` | Create a new chat room |
| `GET` | `/api/rooms/{room_id}` | Fetch full room state, messages, running status, and typing state |
| `PATCH` | `/api/rooms/{room_id}/settings` | Update room name, workspace, extra folders, turn mode, permissions, or safety flags |
| `POST` | `/api/rooms/{room_id}/reset-sessions` | Stop active runs and reset CLI sessions/read cursors |
| `POST` | `/api/rooms/{room_id}/clear-messages` | Stop active runs, delete messages, and reset sessions |
| `DELETE` | `/api/rooms/{room_id}` | Stop active runs and delete a room |

### WebSocket (`/ws/{room_id}`)

Client-to-server events:

- `send_message`: `{ "type": "send_message", "text": "...", "reply_to_id": null }`
- `discuss_round`: `{ "type": "discuss_round" }`
- `stop_run`: `{ "type": "stop_run" }`

Server-to-client events:

- `room_state`, `room_updated`, `message_added`, `typing_update`, `run_finished`, `error`

---

## Running Tests

From `AgentGroupChat/` with the virtual environment active:

```powershell
pytest
```

The adapter and orchestrator test suites use mocked CLI behavior and run without live agents. The API/WebSocket suite (`tests/test_api.py`) uses Starlette's test client and requires the `httpx2` package:

```powershell
pip install httpx2
pytest
```

Run individual suites:

```powershell
pytest tests/test_adapters.py tests/test_orchestrator.py -q
pytest tests/test_api.py -q
```

---

## Troubleshooting

- **Agents report "CLI not found"**: ensure `agy`, `codex`, and `opencode` are installed and on `PATH`, and that you authenticated each CLI in a terminal first.
- **Port already in use**: pass a different port, e.g. `.\start.ps1 -Port 4174`.
- **Settings not applied to live agents**: changing workspace, permissions, or sandbox settings resets the room sessions automatically; use **Reset Sessions** if agents seem out of sync.
- **`data/` appears after first run**: the app creates default JSON files and `rooms/` on startup if they do not exist.
