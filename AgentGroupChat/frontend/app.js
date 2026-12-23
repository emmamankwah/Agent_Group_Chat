const PARTICIPANTS = {
  user: { name: "You", handle: "@you", color: "#00a884" },
  agy: { name: "Antigravity", handle: "@agy", color: "#53bdeb" },
  codex: { name: "Codex", handle: "@codex", color: "#34d399" },
  opencode: { name: "OpenCode", handle: "@opencode", color: "#f59e0b" },
};

const MENTION_CHOICES = [
  { handle: "@all", label: "All 3 AI Agents", color: "#e9edef" },
  { handle: "@agy", label: "Antigravity", color: "#53bdeb" },
  { handle: "@codex", label: "Codex", color: "#34d399" },
  { handle: "@opencode", label: "OpenCode", color: "#f59e0b" },
];

const state = {
  projects: [],
  rooms: [],
  globalSettings: { unrestricted_folders: true, allow_edits: true },
  selectedProjectId: null,
  currentRoomId: null,
  room: null,
  ws: null,
  isRunning: false,
  typing: [],
  replyToId: null,
  mentionMatches: [],
  mentionIndex: 0,
  mentionQueryStart: -1,
  historyQuery: "",
  collapsedFolders: new Set(),
};

const el = {
  projectList: document.getElementById("projectList"),
  historyList: document.getElementById("historyList"),
  historySearch: document.getElementById("historySearch"),
  historyToggle: document.getElementById("historyToggle"),
  historyCloseBtn: document.getElementById("historyCloseBtn"),
  historyOverlay: document.getElementById("historyOverlay"),
  roomAvatar: document.getElementById("roomAvatar"),
  roomTitle: document.getElementById("roomTitle"),
  roomProjectContext: document.getElementById("roomProjectContext"),
  roomProjectName: document.getElementById("roomProjectName"),
  workspacePathInput: document.getElementById("workspacePathInput"),
  extraPathsInput: document.getElementById("extraPathsInput"),
  typingSubtitle: document.getElementById("typingSubtitle"),
  modeBadge: document.getElementById("modeBadge"),
  messagesContainer: document.getElementById("messagesContainer"),
  emptyState: document.getElementById("emptyState"),
  noSessionState: document.getElementById("noSessionState"),
  composerWrap: document.getElementById("composerWrap"),
  messageInput: document.getElementById("messageInput"),
  sendBtn: document.getElementById("sendBtn"),
  discussBtn: document.getElementById("discussBtn"),
  stopBtn: document.getElementById("stopBtn"),
  replyBanner: document.getElementById("replyBanner"),
  replyBannerSender: document.getElementById("replyBannerSender"),
  replyBannerText: document.getElementById("replyBannerText"),
  cancelReplyBtn: document.getElementById("cancelReplyBtn"),
  mentionPopup: document.getElementById("mentionPopup"),
  execModeSelect: document.getElementById("execModeSelect"),
  followupsSelect: document.getElementById("followupsSelect"),
  globalAccessCheckbox: document.getElementById("globalAccessCheckbox"),
  globalAccessStatus: document.getElementById("globalAccessStatus"),
  readOnlyModeBtn: document.getElementById("readOnlyModeBtn"),
  readWriteModeBtn: document.getElementById("readWriteModeBtn"),
  permissionHint: document.getElementById("permissionHint"),
  restrictWorkspaceCheckbox: document.getElementById("restrictWorkspaceCheckbox"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  resetSessionsBtn: document.getElementById("resetSessionsBtn"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  newRoomBtn: document.getElementById("newRoomBtn"),
  newRoomModal: document.getElementById("newRoomModal"),
  newRoomName: document.getElementById("newRoomName"),
  newRoomProject: document.getElementById("newRoomProject"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  createRoomConfirmBtn: document.getElementById("createRoomConfirmBtn"),
  addProjectBtn: document.getElementById("addProjectBtn"),
  newProjectModal: document.getElementById("newProjectModal"),
  newProjectName: document.getElementById("newProjectName"),
  newProjectWorkspace: document.getElementById("newProjectWorkspace"),
  cancelProjectBtn: document.getElementById("cancelProjectBtn"),
  createProjectBtn: document.getElementById("createProjectBtn"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  sidebarOverlay: document.getElementById("sidebarOverlay"),
};

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderMarkdown(text) {
  const codeBlocks = [];
  let working = String(text).replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang, code });
    return `@@CODEBLOCK_${idx}@@`;
  });

  working = escapeHtml(working);
  working = working.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  working = working.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  working = working.replace(/(?<![A-Za-z0-9_])@(all|everyone|agy|antigravity|codex|opencode)\b/gi, '<span class="mention-tag">@$1</span>');

  const lines = working.split("\n");
  const htmlParts = [];
  let inList = false;

  for (const line of lines) {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        htmlParts.push("<ul>");
        inList = true;
      }
      htmlParts.push(`<li>${bullet[1]}</li>`);
    } else {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      if (line.trim() === "") {
        htmlParts.push("<br/>");
      } else {
        htmlParts.push(`<p>${line}</p>`);
      }
    }
  }
  if (inList) htmlParts.push("</ul>");

  let result = htmlParts.join("");
  result = result.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idxStr) => {
    const block = codeBlocks[Number(idxStr)];
    const safeCode = escapeHtml(block.code);
    return `<div class="code-block-wrap"><button class="copy-code-btn" data-copy-idx="${idxStr}">Copy</button><pre><code>${safeCode}</code></pre></div>`;
  });

  return { html: result, codeBlocks };
}

function formatTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function initials(name) {
  return (name || "GC")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "GC";
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `HTTP ${res.status}`);
  }
  return res.json();
}

async function loadRooms(selectRoomId = null) {
  [state.projects, state.rooms, state.globalSettings] = await Promise.all([
    api("/api/projects"),
    api("/api/rooms"),
    api("/api/global-settings"),
  ]);
  renderGlobalAccess();
  const selectedRoom = state.rooms.find((r) => r.id === (selectRoomId || state.currentRoomId));
  if (selectedRoom) {
    state.selectedProjectId = selectedRoom.project_id;
  } else if (!state.projects.some((p) => p.id === state.selectedProjectId)) {
    state.selectedProjectId = state.projects[0]?.id || null;
  }
  renderSessionProjectOptions();
  renderProjectList();
  renderHistoryList();

  const targetId = selectRoomId || state.currentRoomId;
  const targetRoom = state.rooms.find((r) => r.id === targetId);
  if (!targetRoom) {
    showNoSessionSelected();
    return;
  }
  if (targetRoom.id !== state.currentRoomId || !state.ws) {
    connectRoom(targetRoom.id);
  }
}

function showNoSessionSelected() {
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  state.room = null;
  state.currentRoomId = null;
  state.isRunning = false;
  state.typing = [];
  clearReplyTarget();
  hideMentionPopup();
  el.roomAvatar.textContent = "4W";
  el.roomTitle.textContent = "New chat";
  el.roomProjectContext.textContent = "";
  el.typingSubtitle.textContent = "Select a conversation or start a new session";
  el.typingSubtitle.classList.remove("typing-active");
  el.modeBadge.classList.add("hidden");
  el.discussBtn.classList.add("hidden");
  el.stopBtn.classList.add("hidden");
  el.composerWrap.classList.add("hidden");
  el.messagesContainer.innerHTML = "";
  el.messagesContainer.appendChild(el.noSessionState);
  el.noSessionState.classList.remove("hidden");
  renderHistoryList();
  updateRunControls();
}

function renderProjectList() {
  el.projectList.innerHTML = "";
  if (!state.projects.length) {
    const empty = document.createElement("div");
    empty.className = "project-empty";
    empty.textContent = "Add a workspace to start a session.";
    el.projectList.appendChild(empty);
    return;
  }

  for (const project of state.projects) {
    const item = document.createElement("button");
    const sessionCount = state.rooms.filter((room) => room.project_id === project.id).length;
    item.className = `project-item ${project.id === state.selectedProjectId ? "selected" : ""}`;
    item.innerHTML = `
      <span class="project-item-main">
        <strong>${escapeHtml(project.name)}</strong>
        <code>${escapeHtml(project.workspace_path)}</code>
      </span>
      <span class="project-session-count">${sessionCount}</span>
    `;
    item.title = `Use ${project.name} for new sessions`;
    item.addEventListener("click", () => {
      state.selectedProjectId = project.id;
      renderProjectList();
      renderSessionProjectOptions();
    });
    el.projectList.appendChild(item);
  }
}

function renderSessionProjectOptions() {
  el.newRoomProject.innerHTML = "";
  for (const project of state.projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = `${project.name} — ${project.workspace_path}`;
    el.newRoomProject.appendChild(option);
  }
  if (state.selectedProjectId) {
    el.newRoomProject.value = state.selectedProjectId;
  }
  el.createRoomConfirmBtn.disabled = state.projects.length === 0;
}

function renderHistoryList() {
  el.historyList.innerHTML = "";
  const query = state.historyQuery.trim().toLowerCase();

  const roomsByProject = new Map();
  for (const room of state.rooms) {
    const key = room.project_id || "__unassigned__";
    if (!roomsByProject.has(key)) roomsByProject.set(key, []);
    roomsByProject.get(key).push(room);
  }

  const folders = [];
  const seen = new Set();
  for (const project of state.projects) {
    seen.add(project.id);
    folders.push({
      id: project.id,
      name: project.name,
      path: project.workspace_path,
      rooms: roomsByProject.get(project.id) || [],
    });
  }
  for (const [key, rooms] of roomsByProject.entries()) {
    if (seen.has(key)) continue;
    folders.push({
      id: key,
      name: rooms[0]?.project_name || "Unassigned",
      path: "",
      rooms,
    });
  }

  const visibleFolders = folders
    .map((folder) => ({
      ...folder,
      rooms: folder.rooms.filter((room) => {
        if (!query) return true;
        const haystack = [
          room.name,
          folder.name,
          room.last_message?.text || "",
          PARTICIPANTS[room.last_message?.sender]?.name || room.last_message?.sender || "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      }),
    }))
    .filter((folder) => !query || folder.rooms.length > 0);

  if (!visibleFolders.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.innerHTML = query
      ? `<strong>No matches</strong><span>Try a different search term.</span>`
      : `<strong>No conversations yet</strong><span>Create a session to get started.</span>`;
    el.historyList.appendChild(empty);
    return;
  }

  for (const folder of visibleFolders) {
    const collapsed = state.collapsedFolders.has(folder.id);
    const group = document.createElement("div");
    group.className = `history-group ${collapsed ? "collapsed" : ""}`;

    const folderBtn = document.createElement("button");
    folderBtn.type = "button";
    folderBtn.className = "history-folder";
    folderBtn.title = folder.path ? `${folder.name} — ${folder.path}` : folder.name;
    folderBtn.innerHTML = `
      <svg class="folder-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
      </svg>
      <span class="history-folder-name">${escapeHtml(folder.name)}</span>
      <span class="history-folder-count">${folder.rooms.length}</span>
      <svg class="folder-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 9l6 6 6-6"></path>
      </svg>
    `;
    folderBtn.addEventListener("click", () => {
      if (state.collapsedFolders.has(folder.id)) {
        state.collapsedFolders.delete(folder.id);
      } else {
        state.collapsedFolders.add(folder.id);
      }
      renderHistoryList();
    });
    group.appendChild(folderBtn);

    const items = document.createElement("div");
    items.className = "history-items";
    if (!folder.rooms.length) {
      const emptyFolder = document.createElement("div");
      emptyFolder.className = "history-folder-empty";
      emptyFolder.textContent = "No conversations yet";
      items.appendChild(emptyFolder);
    }
    for (const room of folder.rooms) {
      const thread = document.createElement("button");
      thread.type = "button";
      thread.className = `history-thread ${room.id === state.currentRoomId ? "active" : ""}`;
      const last = room.last_message;
      const preview = last
        ? `${PARTICIPANTS[last.sender]?.name || last.sender}: ${last.text}`
        : "No messages yet";
      const time = last?.timestamp ? formatTime(last.timestamp) : "";
      thread.innerHTML = `
        <span class="thread-avatar">${escapeHtml(initials(room.name))}</span>
        <span class="thread-main">
          <span class="thread-row">
            <span class="thread-name">${escapeHtml(room.name)}</span>
            ${room.is_running ? '<span class="thread-running" title="Agents are replying"></span>' : ""}
            ${time ? `<span class="thread-time">${escapeHtml(time)}</span>` : ""}
          </span>
          <span class="thread-preview">${escapeHtml(preview)}</span>
        </span>
      `;
      thread.addEventListener("click", () => {
        connectRoom(room.id);
        closeMobileSidebar();
        closeMobileHistory();
      });
      items.appendChild(thread);
    }
    group.appendChild(items);
    el.historyList.appendChild(group);
  }
}

function connectRoom(roomId) {
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  state.currentRoomId = roomId;
  clearReplyTarget();
  el.noSessionState.classList.add("hidden");
  el.composerWrap.classList.remove("hidden");
  renderHistoryList();
  updateRunControls();

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/${encodeURIComponent(roomId)}`);
  state.ws = ws;

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "room_state") {
      state.room = data.room;
      state.selectedProjectId = state.room.project_id;
      state.isRunning = Boolean(data.is_running);
      state.typing = data.typing || [];
      renderRoomHeader();
      renderSettings();
      renderProjectList();
      renderHistoryList();
      renderSessionProjectOptions();
      renderAllMessages();
      updateRunControls();
    } else if (data.type === "message_added") {
      if (!state.room) return;
      if (!state.room.messages.some((m) => m.id === data.message.id)) {
        state.room.messages.push(data.message);
        appendMessageBubble(data.message, true);
      }
      loadRoomsQuietly();
    } else if (data.type === "typing_update") {
      state.typing = data.agents || [];
      state.isRunning = state.typing.length > 0 || state.isRunning;
      renderTypingSubtitle();
      updateRunControls();
    } else if (data.type === "run_finished") {
      state.isRunning = false;
      state.typing = [];
      renderTypingSubtitle();
      updateRunControls();
      loadRoomsQuietly();
    } else if (data.type === "room_updated") {
      if (state.room && state.room.id === data.room_id) {
        state.room.name = data.name;
        if (data.project_id !== undefined) state.room.project_id = data.project_id;
        if (data.project_name !== undefined) state.room.project_name = data.project_name;
        state.room.settings = data.settings;
        renderRoomHeader();
        renderSettings();
      }
      loadRoomsQuietly();
    } else if (data.type === "error") {
      alert(data.message || "Error");
    }
  };
}

async function loadRoomsQuietly() {
  state.rooms = await api("/api/rooms");
  renderProjectList();
  renderHistoryList();
}

function renderRoomHeader() {
  if (!state.room) return;
  el.roomAvatar.textContent = initials(state.room.name);
  el.roomTitle.textContent = state.room.name;
  const s = state.room.settings;
  const projectName = state.room.project_name || "Unassigned project";
  el.roomProjectContext.textContent = `Project: ${projectName} · ${s.workspace_path}`;
  el.modeBadge.classList.remove("hidden");
  el.discussBtn.classList.remove("hidden");
  el.modeBadge.textContent = `${s.read_only ? "Read Only" : "Read & Write"} · ${
    s.restrict_to_workspace ? "Scoped" : "Any Folder"
  } · ${s.execution_mode === "parallel" ? "Parallel" : "Sequential"} · Hops ${s.max_followup_rounds}`;
  renderTypingSubtitle();
}

function renderTypingSubtitle() {
  if (!state.typing.length) {
    el.typingSubtitle.textContent = "You, Antigravity, Codex, OpenCode";
    el.typingSubtitle.classList.remove("typing-active");
    return;
  }
  const names = state.typing.map((id) => PARTICIPANTS[id]?.name || id);
  el.typingSubtitle.textContent =
    names.length === 1 ? `${names[0]} is typing...` : `${names.join(", ")} are typing...`;
  el.typingSubtitle.classList.add("typing-active");
}

function renderGlobalAccess() {
  const gs = state.globalSettings || { unrestricted_folders: true, allow_edits: true };
  const enabled = Boolean(gs.unrestricted_folders && gs.allow_edits);
  el.globalAccessCheckbox.checked = enabled;
  el.globalAccessStatus.textContent = enabled
    ? "Enabled for all rooms and new sessions."
    : "Scoped / read-only default across rooms.";
}

function renderPermissionMode(readOnly) {
  el.readOnlyModeBtn.classList.toggle("active", readOnly);
  el.readWriteModeBtn.classList.toggle("active", !readOnly);
  el.readOnlyModeBtn.setAttribute("aria-pressed", String(readOnly));
  el.readWriteModeBtn.setAttribute("aria-pressed", String(!readOnly));
  el.permissionHint.textContent = readOnly
    ? "Read Only: agents can inspect files but cannot change them."
    : "Read & Write: agents can read, edit, and create files.";
}

function renderSettings() {
  if (!state.room) return;
  const s = state.room.settings;
  el.roomProjectName.textContent = state.room.project_name || "Unassigned project";
  el.workspacePathInput.value = s.workspace_path || "";
  el.extraPathsInput.value = (s.extra_workspace_paths || []).join("\n");
  el.execModeSelect.value = s.execution_mode;
  el.followupsSelect.value = String(s.max_followup_rounds);
  renderPermissionMode(Boolean(s.read_only));
  el.restrictWorkspaceCheckbox.checked = Boolean(s.restrict_to_workspace);
}

async function setPermissionMode(readOnly) {
  if (!state.currentRoomId || !state.room || state.isRunning) return;
  if (Boolean(state.room.settings.read_only) === readOnly) return;
  const roomId = state.currentRoomId;
  el.readOnlyModeBtn.disabled = true;
  el.readWriteModeBtn.disabled = true;
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ read_only: readOnly }),
    });
    if (state.room && state.room.id === roomId) {
      state.room.settings.read_only = readOnly;
      renderRoomHeader();
      renderSettings();
    }
  } catch (err) {
    alert(err.message || "Could not update agent file permissions.");
  } finally {
    updateRunControls();
  }
}

function updateRunControls() {
  const noRoom = !state.currentRoomId;
  el.sendBtn.disabled = state.isRunning || noRoom;
  el.discussBtn.disabled = state.isRunning || noRoom;
  el.stopBtn.classList.toggle("hidden", !state.isRunning);
  el.readOnlyModeBtn.disabled = state.isRunning || noRoom;
  el.readWriteModeBtn.disabled = state.isRunning || noRoom;
  el.saveSettingsBtn.disabled = noRoom;
  el.resetSessionsBtn.disabled = noRoom;
  el.clearChatBtn.disabled = noRoom;
}

function renderAllMessages() {
  el.messagesContainer.innerHTML = "";
  if (!state.room || !state.room.messages.length) {
    el.messagesContainer.appendChild(el.emptyState);
    el.emptyState.classList.remove("hidden");
    return;
  }
  for (const msg of state.room.messages) {
    appendMessageBubble(msg, false);
  }
  el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
}

function appendMessageBubble(msg, scrollToBottom) {
  if (el.emptyState.parentNode === el.messagesContainer) {
    el.emptyState.remove();
  }
  const meta = PARTICIPANTS[msg.sender] || { name: msg.sender, color: "#94a3b8" };
  const row = document.createElement("div");
  row.className = `msg-row ${msg.sender === "user" ? "from-user" : "from-agent"}`;
  row.dataset.msgId = msg.id;

  const { html, codeBlocks } = renderMarkdown(msg.text);

  let quoteHtml = "";
  if (msg.reply_to_id && state.room) {
    const quoted = state.room.messages.find((m) => m.id === msg.reply_to_id);
    if (quoted) {
      const qMeta = PARTICIPANTS[quoted.sender] || { name: quoted.sender, color: "#00a884" };
      quoteHtml = `
        <div class="quote-box" data-jump-id="${escapeHtml(quoted.id)}" style="border-left-color:${qMeta.color}">
          <div class="quote-sender" style="color:${qMeta.color}">${escapeHtml(qMeta.name)}</div>
          <div class="quote-snippet">${escapeHtml(quoted.text)}</div>
        </div>
      `;
    }
  }

  const roundLabel = msg.round_index > 0 ? `<span>follow-up #${msg.round_index}</span>` : "";

  const avatarHtml =
    msg.sender === "user"
      ? ""
      : `<div class="msg-avatar" style="color:${meta.color};border-color:${meta.color}55;background:${meta.color}1f">${escapeHtml(initials(meta.name))}</div>`;

  row.innerHTML = `
    ${avatarHtml}
    <div class="bubble ${msg.is_error ? "is-error" : ""}">
      <div class="bubble-header">
        <span class="sender-name" style="color:${meta.color}">${escapeHtml(meta.name)}</span>
        <button class="reply-btn" title="Quote reply">Reply</button>
      </div>
      ${quoteHtml}
      <div class="bubble-body">${html}</div>
      <div class="bubble-footer">
        ${roundLabel}
        <span>${escapeHtml(formatTime(msg.timestamp))}</span>
      </div>
    </div>
  `;

  row.querySelector(".reply-btn").addEventListener("click", () => setReplyTarget(msg));
  const quoteEl = row.querySelector(".quote-box");
  if (quoteEl) {
    quoteEl.addEventListener("click", () => jumpToMessage(quoteEl.dataset.jumpId));
  }
  row.querySelectorAll(".copy-code-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const block = codeBlocks[Number(btn.dataset.copyIdx)];
      if (!block) return;
      await navigator.clipboard.writeText(block.code);
      btn.textContent = "Copied!";
      setTimeout(() => { btn.textContent = "Copy"; }, 1200);
    });
  });

  el.messagesContainer.appendChild(row);
  if (scrollToBottom) {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  }
}

function jumpToMessage(msgId) {
  const target = el.messagesContainer.querySelector(`[data-msg-id="${CSS.escape(msgId)}"]`);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  const bubble = target.querySelector(".bubble");
  if (bubble) {
    bubble.classList.add("flash-highlight");
    setTimeout(() => bubble.classList.remove("flash-highlight"), 1400);
  }
}

function setReplyTarget(msg) {
  state.replyToId = msg.id;
  const meta = PARTICIPANTS[msg.sender] || { name: msg.sender };
  el.replyBannerSender.textContent = `Replying to ${meta.name}`;
  el.replyBannerText.textContent = msg.text;
  el.replyBanner.classList.remove("hidden");
  el.messageInput.focus();
}

function clearReplyTarget() {
  state.replyToId = null;
  el.replyBanner.classList.add("hidden");
}

function sendMessage() {
  const text = el.messageInput.value.trim();
  if (!text || !state.ws || state.isRunning) return;
  state.isRunning = true;
  updateRunControls();
  state.ws.send(
    JSON.stringify({
      type: "send_message",
      text,
      reply_to_id: state.replyToId,
    })
  );
  el.messageInput.value = "";
  el.messageInput.style.height = "auto";
  clearReplyTarget();
  hideMentionPopup();
}

function updateMentionPopup() {
  const val = el.messageInput.value;
  const cursor = el.messageInput.selectionStart;
  const before = val.slice(0, cursor);
  const match = before.match(/(?:^|\s)@([A-Za-z0-9_]*)$/);
  if (!match) {
    hideMentionPopup();
    return;
  }
  const query = match[1].toLowerCase();
  const matches = MENTION_CHOICES.filter(
    (c) => c.handle.slice(1).startsWith(query) || c.label.toLowerCase().includes(query)
  );
  if (!matches.length) {
    hideMentionPopup();
    return;
  }
  state.mentionMatches = matches;
  state.mentionIndex = 0;
  state.mentionQueryStart = before.lastIndexOf("@");
  renderMentionPopup();
}

function renderMentionPopup() {
  el.mentionPopup.innerHTML = "";
  state.mentionMatches.forEach((item, idx) => {
    const div = document.createElement("div");
    div.className = `mention-option ${idx === state.mentionIndex ? "active" : ""}`;
    div.innerHTML = `<span style="color:${item.color};font-weight:700">${item.handle}</span><span style="color:var(--text-secondary)">${item.label}</span>`;
    div.addEventListener("mousedown", (e) => {
      e.preventDefault();
      insertMention(item.handle);
    });
    el.mentionPopup.appendChild(div);
  });
  el.mentionPopup.classList.remove("hidden");
}

function hideMentionPopup() {
  state.mentionMatches = [];
  state.mentionQueryStart = -1;
  el.mentionPopup.classList.add("hidden");
}

function insertMention(handle) {
  if (state.mentionQueryStart < 0) return;
  const val = el.messageInput.value;
  const cursor = el.messageInput.selectionStart;
  const nextVal = val.slice(0, state.mentionQueryStart) + handle + " " + val.slice(cursor);
  el.messageInput.value = nextVal;
  const pos = state.mentionQueryStart + handle.length + 1;
  el.messageInput.setSelectionRange(pos, pos);
  hideMentionPopup();
  el.messageInput.focus();
}

// Event Listeners
el.sendBtn.addEventListener("click", sendMessage);
el.cancelReplyBtn.addEventListener("click", clearReplyTarget);

el.discussBtn.addEventListener("click", () => {
  if (!state.ws || state.isRunning) return;
  state.isRunning = true;
  updateRunControls();
  state.ws.send(JSON.stringify({ type: "discuss_round" }));
});

el.stopBtn.addEventListener("click", () => {
  if (!state.ws) return;
  state.ws.send(JSON.stringify({ type: "stop_run" }));
});

el.messageInput.addEventListener("input", () => {
  el.messageInput.style.height = "auto";
  el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 150)}px`;
  updateMentionPopup();
});

el.messageInput.addEventListener("keydown", (e) => {
  if (!el.mentionPopup.classList.contains("hidden")) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      state.mentionIndex = (state.mentionIndex + 1) % state.mentionMatches.length;
      renderMentionPopup();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      state.mentionIndex = (state.mentionIndex - 1 + state.mentionMatches.length) % state.mentionMatches.length;
      renderMentionPopup();
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      insertMention(state.mentionMatches[state.mentionIndex].handle);
      return;
    }
    if (e.key === "Escape") {
      hideMentionPopup();
      return;
    }
  }

  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

el.globalAccessCheckbox.addEventListener("change", async () => {
  const enabled = el.globalAccessCheckbox.checked;
  try {
    const res = await api("/api/global-settings", {
      method: "PATCH",
      body: JSON.stringify({
        unrestricted_folders: enabled,
        allow_edits: enabled,
        apply_to_existing_rooms: true,
      }),
    });
    state.globalSettings = res.settings;
    renderGlobalAccess();
    await loadRooms(state.currentRoomId);
    if (state.currentRoomId) {
      const updatedRoom = await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}`);
      state.room = updatedRoom;
      renderRoomHeader();
      renderSettings();
    }
  } catch (err) {
    el.globalAccessCheckbox.checked = !enabled;
    alert(err.message || "Could not update global access settings.");
  }
});

el.saveSettingsBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  const workspacePath = el.workspacePathInput.value.trim();
  const extraPaths = el.extraPathsInput.value
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  try {
    await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/settings`, {
      method: "PATCH",
      body: JSON.stringify({
        workspace_path: workspacePath || undefined,
        extra_workspace_paths: extraPaths,
        execution_mode: el.execModeSelect.value,
        max_followup_rounds: Number(el.followupsSelect.value),
        restrict_to_workspace: el.restrictWorkspaceCheckbox.checked,
      }),
    });
    state.projects = await api("/api/projects");
    renderProjectList();
    renderSessionProjectOptions();
  } catch (err) {
    alert(err.message || "Could not save room settings.");
  }
});

el.readOnlyModeBtn.addEventListener("click", () => setPermissionMode(true));
el.readWriteModeBtn.addEventListener("click", () => setPermissionMode(false));

el.resetSessionsBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/reset-sessions`, { method: "POST" });
  alert("Agent CLI sessions reset. Next turn will start fresh sessions.");
});

el.clearChatBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  if (!confirm("Clear all messages in this group chat?")) return;
  await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/clear-messages`, { method: "POST" });
});

el.newRoomBtn.addEventListener("click", () => {
  el.newRoomName.value = "";
  renderSessionProjectOptions();
  if (!state.projects.length) {
    el.newProjectModal.classList.remove("hidden");
    return;
  }
  el.newRoomModal.classList.remove("hidden");
  el.newRoomName.focus();
});

el.cancelModalBtn.addEventListener("click", () => {
  el.newRoomModal.classList.add("hidden");
});

el.createRoomConfirmBtn.addEventListener("click", async () => {
  const name = el.newRoomName.value.trim();
  const projectId = el.newRoomProject.value;
  if (!name || !projectId) return;
  try {
    const created = await api("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ name, project_id: projectId }),
    });
    el.newRoomModal.classList.add("hidden");
    await loadRooms(created.id);
  } catch (err) {
    alert(err.message || "Could not create session.");
  }
});

el.addProjectBtn.addEventListener("click", () => {
  el.newProjectName.value = "";
  el.newProjectWorkspace.value = "";
  el.newProjectModal.classList.remove("hidden");
  el.newProjectName.focus();
});

el.cancelProjectBtn.addEventListener("click", () => {
  el.newProjectModal.classList.add("hidden");
});

el.createProjectBtn.addEventListener("click", async () => {
  const name = el.newProjectName.value.trim();
  const workspacePath = el.newProjectWorkspace.value.trim();
  if (!name || !workspacePath) return;
  try {
    const created = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name, workspace_path: workspacePath }),
    });
    state.projects = await api("/api/projects");
    state.selectedProjectId = created.id;
    renderProjectList();
    renderSessionProjectOptions();
    renderHistoryList();
    el.newProjectModal.classList.add("hidden");
  } catch (err) {
    alert(err.message || "Could not add project. Check the folder path.");
  }
});

const mobileQuery = window.matchMedia("(max-width: 900px)");

function closeMobileSidebar() {
  document.body.classList.remove("sidebar-open");
}

function closeMobileHistory() {
  document.body.classList.remove("history-open");
}

function syncHistoryToggle() {
  const expanded = mobileQuery.matches
    ? document.body.classList.contains("history-open")
    : !document.body.classList.contains("history-collapsed");
  el.historyToggle.setAttribute("aria-expanded", String(expanded));
}

el.sidebarToggle.addEventListener("click", () => {
  closeMobileHistory();
  document.body.classList.toggle("sidebar-open");
});

el.historyToggle.addEventListener("click", () => {
  if (mobileQuery.matches) {
    closeMobileSidebar();
    document.body.classList.toggle("history-open");
  } else {
    document.body.classList.toggle("history-collapsed");
  }
  syncHistoryToggle();
});

el.historyCloseBtn.addEventListener("click", () => {
  if (mobileQuery.matches) {
    closeMobileHistory();
  } else {
    document.body.classList.add("history-collapsed");
  }
  syncHistoryToggle();
});

el.historySearch.addEventListener("input", () => {
  state.historyQuery = el.historySearch.value;
  renderHistoryList();
});

el.sidebarOverlay.addEventListener("click", closeMobileSidebar);
el.historyOverlay.addEventListener("click", closeMobileHistory);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMobileSidebar();
    closeMobileHistory();
  }
});
mobileQuery.addEventListener?.("change", () => {
  closeMobileSidebar();
  closeMobileHistory();
  syncHistoryToggle();
});
syncHistoryToggle();

loadRooms();
