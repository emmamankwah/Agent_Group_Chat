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
};

const el = {
  projectList: document.getElementById("projectList"),
  roomList: document.getElementById("roomList"),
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
  readOnlyCheckbox: document.getElementById("readOnlyCheckbox"),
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
  renderRoomList();
  if (!state.rooms.length) return;
  const targetId = selectRoomId || state.currentRoomId || state.rooms[0].id;
  const exists = state.rooms.some((r) => r.id === targetId);
  const chosenId = exists ? targetId : state.rooms[0].id;
  if (chosenId !== state.currentRoomId || !state.ws) {
    connectRoom(chosenId);
  }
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

function renderRoomList() {
  el.roomList.innerHTML = "";
  for (const r of state.rooms) {
    const item = document.createElement("div");
    item.className = `room-item ${r.id === state.currentRoomId ? "active" : ""}`;
    const preview = r.last_message
      ? `${PARTICIPANTS[r.last_message.sender]?.name || r.last_message.sender}: ${r.last_message.text}`
      : "No messages yet";
    item.innerHTML = `
      <div class="group-avatar">${escapeHtml(initials(r.name))}</div>
      <div class="room-item-meta">
        <div class="room-item-name">${escapeHtml(r.name)}</div>
        <div class="room-project-name">${escapeHtml(r.project_name || "Unassigned project")}</div>
        <div class="room-item-preview">${escapeHtml(preview)}</div>
      </div>
    `;
    item.addEventListener("click", () => {
      connectRoom(r.id);
      closeMobileSidebar();
    });
    el.roomList.appendChild(item);
  }
}

function connectRoom(roomId) {
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  state.currentRoomId = roomId;
  clearReplyTarget();
  renderRoomList();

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
  renderRoomList();
}

function renderRoomHeader() {
  if (!state.room) return;
  el.roomAvatar.textContent = initials(state.room.name);
  el.roomTitle.textContent = state.room.name;
  const s = state.room.settings;
  const projectName = state.room.project_name || "Unassigned project";
  el.roomProjectContext.textContent = `Project: ${projectName} · ${s.workspace_path}`;
  el.modeBadge.textContent = `${s.read_only ? "Read-Only" : "Edit Mode"} · ${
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

function renderSettings() {
  if (!state.room) return;
  const s = state.room.settings;
  el.roomProjectName.textContent = state.room.project_name || "Unassigned project";
  el.workspacePathInput.value = s.workspace_path || "";
  el.extraPathsInput.value = (s.extra_workspace_paths || []).join("\n");
  el.execModeSelect.value = s.execution_mode;
  el.followupsSelect.value = String(s.max_followup_rounds);
  el.readOnlyCheckbox.checked = Boolean(s.read_only);
  el.restrictWorkspaceCheckbox.checked = Boolean(s.restrict_to_workspace);
}

function updateRunControls() {
  el.sendBtn.disabled = state.isRunning;
  el.discussBtn.disabled = state.isRunning;
  el.stopBtn.classList.toggle("hidden", !state.isRunning);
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
        read_only: el.readOnlyCheckbox.checked,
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
    el.newProjectModal.classList.add("hidden");
  } catch (err) {
    alert(err.message || "Could not add project. Check the folder path.");
  }
});

function closeMobileSidebar() {
  document.body.classList.remove("sidebar-open");
}

el.sidebarToggle.addEventListener("click", () => {
  document.body.classList.toggle("sidebar-open");
});
el.sidebarOverlay.addEventListener("click", closeMobileSidebar);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMobileSidebar();
});

loadRooms();
