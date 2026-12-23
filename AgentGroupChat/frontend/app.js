const PARTICIPANTS = {
  user: { name: "You", handle: "@you", short: "YO", color: "#25d366" },
  agy: { name: "Antigravity", handle: "@agy", short: "AG", color: "#53bdeb" },
  codex: { name: "Codex", handle: "@codex", short: "CX", color: "#34d399" },
  opencode: { name: "OpenCode", handle: "@opencode", short: "OC", color: "#fbbf24" },
};

const MENTION_CHOICES = [
  { handle: "@all", label: "All 3 AI Agents", color: "#e9edef" },
  { handle: "@agy", label: "Antigravity", color: "#53bdeb" },
  { handle: "@codex", label: "Codex", color: "#34d399" },
  { handle: "@opencode", label: "OpenCode", color: "#fbbf24" },
];

const state = {
  projects: [],
  rooms: [],
  globalSettings: { unrestricted_folders: true, allow_edits: true },
  selectedProjectId: null,
  activeFolderId: null,
  currentRoomId: null,
  room: null,
  ws: null,
  wsIntentionalClose: false,
  reconnectTimer: null,
  reconnectAttempt: 0,
  isRunning: false,
  typing: [],
  replyToId: null,
  mentionMatches: [],
  mentionIndex: 0,
  mentionQueryStart: -1,
  historyQuery: "",
  historyScope: "folder", // "folder" | "all"
  collapsedFolders: new Set(),
  renamingRoomId: null,
  settingsDirty: false,
  lastRenderedDateKey: null,
  lastRenderedSender: null,
};

const el = {
  brandHomeBtn: document.getElementById("brandHomeBtn"),
  projectList: document.getElementById("projectList"),
  landingFolders: document.getElementById("landingFolders"),
  landingNewRoomBtn: document.getElementById("landingNewRoomBtn"),
  landingAddFolderBtn: document.getElementById("landingAddFolderBtn"),
  landingOpenFoldersBtn: document.getElementById("landingOpenFoldersBtn"),
  emptyFolderState: document.getElementById("emptyFolderState"),
  emptyFolderTitle: document.getElementById("emptyFolderTitle"),
  emptyFolderPath: document.getElementById("emptyFolderPath"),
  emptyFolderNewSessionBtn: document.getElementById("emptyFolderNewSessionBtn"),
  historyTitle: document.getElementById("historyTitle"),
  historySubtitle: document.getElementById("historySubtitle"),
  historyNewSessionBtn: document.getElementById("historyNewSessionBtn"),
  historyScopeBar: document.getElementById("historyScopeBar"),
  historyScopeFolderBtn: document.getElementById("historyScopeFolderBtn"),
  historyScopeAllBtn: document.getElementById("historyScopeAllBtn"),
  historyList: document.getElementById("historyList"),
  historySearch: document.getElementById("historySearch"),
  historySearchClear: document.getElementById("historySearchClear"),
  historyToggle: document.getElementById("historyToggle"),
  historyCloseBtn: document.getElementById("historyCloseBtn"),
  historyOverlay: document.getElementById("historyOverlay"),
  roomAvatar: document.getElementById("roomAvatar"),
  roomTitle: document.getElementById("roomTitle"),
  renameRoomBtn: document.getElementById("renameRoomBtn"),
  headerContextSep: document.getElementById("headerContextSep"),
  headerAgentStack: document.getElementById("headerAgentStack"),
  roomProjectContext: document.getElementById("roomProjectContext"),
  roomProjectName: document.getElementById("roomProjectName"),
  workspacePathInput: document.getElementById("workspacePathInput"),
  extraPathsInput: document.getElementById("extraPathsInput"),
  typingSubtitle: document.getElementById("typingSubtitle"),
  connectionBadge: document.getElementById("connectionBadge"),
  modeBadge: document.getElementById("modeBadge"),
  messagesContainer: document.getElementById("messagesContainer"),
  scrollBottomBtn: document.getElementById("scrollBottomBtn"),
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
  sessionQuickBar: document.getElementById("sessionQuickBar"),
  permissionModeChip: document.getElementById("permissionModeChip"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsSummaryBadge: document.getElementById("settingsSummaryBadge"),
  settingsDirtyDot: document.getElementById("settingsDirtyDot"),
  sessionSettingsDrawer: document.getElementById("sessionSettingsDrawer"),
  globalSettingsToggleBtn: document.getElementById("globalSettingsToggleBtn"),
  globalAccessPill: document.getElementById("globalAccessPill"),
  globalSettingsDrawer: document.getElementById("globalSettingsDrawer"),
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
  newRoomForm: document.getElementById("newRoomForm"),
  newRoomName: document.getElementById("newRoomName"),
  newRoomProject: document.getElementById("newRoomProject"),
  newRoomError: document.getElementById("newRoomError"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  createRoomConfirmBtn: document.getElementById("createRoomConfirmBtn"),
  addProjectBtn: document.getElementById("addProjectBtn"),
  newProjectModal: document.getElementById("newProjectModal"),
  newProjectForm: document.getElementById("newProjectForm"),
  newProjectName: document.getElementById("newProjectName"),
  newProjectWorkspace: document.getElementById("newProjectWorkspace"),
  newProjectError: document.getElementById("newProjectError"),
  cancelProjectBtn: document.getElementById("cancelProjectBtn"),
  createProjectBtn: document.getElementById("createProjectBtn"),
  renameRoomModal: document.getElementById("renameRoomModal"),
  renameRoomForm: document.getElementById("renameRoomForm"),
  renameRoomInput: document.getElementById("renameRoomInput"),
  renameRoomError: document.getElementById("renameRoomError"),
  cancelRenameBtn: document.getElementById("cancelRenameBtn"),
  confirmRenameBtn: document.getElementById("confirmRenameBtn"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  sidebarOverlay: document.getElementById("sidebarOverlay"),
  toastContainer: document.getElementById("toastContainer"),
};

const mobileQuery = window.matchMedia("(max-width: 900px)");

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, type = "info", durationMs = 3200) {
  if (!el.toastContainer) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(4px)";
    toast.style.transition = "opacity 0.18s ease, transform 0.18s ease";
    setTimeout(() => toast.remove(), 200);
  }, durationMs);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function renderInlineMarkdown(escapedText) {
  const inlineCodes = [];
  let text = escapedText.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(code);
    return `@@INLINE_${idx}@@`;
  });

  // Safe http(s) links
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(
    /(?<![A-Za-z0-9_])@(all|everyone|agy|antigravity|codex|opencode)\b/gi,
    '<span class="mention-tag">@$1</span>'
  );

  text = text.replace(/@@INLINE_(\d+)@@/g, (_, idx) => `<code>${inlineCodes[Number(idx)]}</code>`);
  return text;
}

function renderMarkdown(rawText) {
  const codeBlocks = [];
  const normalized = String(rawText ?? "").replace(/\r\n/g, "\n");
  const working = normalized.replace(/```([A-Za-z0-9_+#.-]*)[ \t]*\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang: (lang || "").trim(), code: code.replace(/\n$/, "") });
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  const lines = working.split("\n");
  const htmlParts = [];
  let listType = null; // "ul" | "ol" | null

  const closeList = () => {
    if (listType) {
      htmlParts.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const blockMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (blockMatch) {
      closeList();
      const idx = Number(blockMatch[1]);
      const block = codeBlocks[idx];
      const safeCode = escapeHtml(block.code);
      const langLabel = block.lang ? escapeHtml(block.lang) : "code";
      htmlParts.push(
        `<div class="code-block-wrap"><div class="code-block-header"><span class="code-lang">${langLabel}</span><button type="button" class="copy-code-btn" data-copy-idx="${idx}">Copy</button></div><pre><code>${safeCode}</code></pre></div>`
      );
      continue;
    }

    if (trimmed === "") {
      closeList();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      htmlParts.push("<hr/>");
      continue;
    }

    const heading = rawLine.match(/^\s*(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      htmlParts.push(`<h${level}>${renderInlineMarkdown(escapeHtml(heading[2]))}</h${level}>`);
      continue;
    }

    const quote = rawLine.match(/^\s*>\s?(.*)$/);
    if (quote) {
      closeList();
      htmlParts.push(`<blockquote>${renderInlineMarkdown(escapeHtml(quote[1]))}</blockquote>`);
      continue;
    }

    const ulMatch = rawLine.match(/^\s*[-*•]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        htmlParts.push("<ul>");
        listType = "ul";
      }
      htmlParts.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
      continue;
    }

    const olMatch = rawLine.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        htmlParts.push("<ol>");
        listType = "ol";
      }
      htmlParts.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
      continue;
    }

    closeList();
    htmlParts.push(`<p>${renderInlineMarkdown(escapeHtml(rawLine))}</p>`);
  }

  closeList();
  return { html: htmlParts.join(""), codeBlocks };
}

function formatTime(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function dateKeyFor(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  } catch {
    return "";
  }
}

function formatDateLabel(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const k = dateKeyFor(iso);
    if (k === dateKeyFor(today.toISOString())) return "Today";
    if (k === dateKeyFor(yesterday.toISOString())) return "Yesterday";
    return d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined });
  } catch {
    return "";
  }
}

function initials(name) {
  return (
    (name || "GC")
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "GC"
  );
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    const raw = await res.text();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed.detail === "string") {
          message = parsed.detail;
        } else if (Array.isArray(parsed.detail) && parsed.detail[0]?.msg) {
          message = parsed.detail[0].msg;
        } else {
          message = raw;
        }
      } catch {
        message = raw;
      }
    }
    throw new Error(message);
  }
  return res.json();
}

function roomActivityTime(room) {
  const ts = room.last_message?.timestamp || room.created_at || "";
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

function getRoomsForProject(projectId) {
  return state.rooms
    .filter((r) => r.project_id === projectId)
    .sort((a, b) => roomActivityTime(b) - roomActivityTime(a));
}

function getProjectById(projectId) {
  return state.projects.find((p) => p.id === projectId) || null;
}

function closeActiveSocket() {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  state.reconnectAttempt = 0;
  el.connectionBadge.classList.add("hidden");
  if (state.ws) {
    state.wsIntentionalClose = true;
    const oldWs = state.ws;
    state.ws = null;
    try {
      oldWs.close();
    } catch {
      // ignore
    }
  }
}

function setHistoryPanelVisible(visible) {
  if (mobileQuery.matches) {
    document.body.classList.toggle("history-open", visible);
    if (visible) closeMobileSidebar();
  } else {
    document.body.classList.toggle("history-collapsed", !visible);
  }
  syncHistoryToggle();
}

async function loadRooms(selectRoomId = null) {
  try {
    [state.projects, state.rooms, state.globalSettings] = await Promise.all([
      api("/api/projects"),
      api("/api/rooms"),
      api("/api/global-settings"),
    ]);
  } catch (err) {
    showToast(err.message || "Could not load workspace data.", "error");
    return;
  }

  renderGlobalAccess();

  const targetId = selectRoomId || state.currentRoomId;
  const targetRoom = targetId ? state.rooms.find((r) => r.id === targetId) : null;

  if (targetRoom) {
    state.activeFolderId = targetRoom.project_id || null;
    state.selectedProjectId = targetRoom.project_id || state.projects[0]?.id || null;
    renderSessionProjectOptions();
    renderProjectList();
    renderLandingFolders();
    renderHistoryList();
    if (targetRoom.id !== state.currentRoomId || !state.ws) {
      connectRoom(targetRoom.id);
    }
    return;
  }

  if (!state.projects.some((p) => p.id === state.selectedProjectId)) {
    state.selectedProjectId = state.projects[0]?.id || null;
  }

  renderSessionProjectOptions();
  renderProjectList();
  renderLandingFolders();
  renderHistoryList();

  if (state.activeFolderId && getProjectById(state.activeFolderId)) {
    showEmptyFolderSelected(getProjectById(state.activeFolderId));
  } else {
    showNoSessionSelected();
  }
}

function clearSessionHeaderAndDock() {
  closeActiveSocket();
  state.room = null;
  state.currentRoomId = null;
  state.isRunning = false;
  state.typing = [];
  state.settingsDirty = false;
  clearReplyTarget();
  hideMentionPopup();
  el.renameRoomBtn.classList.add("hidden");
  el.headerContextSep.classList.add("hidden");
  el.headerAgentStack.classList.add("hidden");
  el.modeBadge.classList.add("hidden");
  syncPresenceIndicators();
  el.discussBtn.classList.add("hidden");
  el.stopBtn.classList.add("hidden");
  el.composerWrap.classList.add("hidden");
  el.scrollBottomBtn.classList.add("hidden");
  el.sessionQuickBar.classList.add("hidden");
  setAccordionOpen(el.settingsToggleBtn, el.sessionSettingsDrawer, false);
  el.settingsDirtyDot.classList.add("hidden");
  el.roomProjectName.textContent = "No project selected";
  el.workspacePathInput.value = "";
  el.extraPathsInput.value = "";
  el.restrictWorkspaceCheckbox.checked = false;
  updateRunControls();
}

function showNoSessionSelected() {
  state.activeFolderId = null;
  clearSessionHeaderAndDock();
  el.roomAvatar.textContent = "4W";
  el.roomTitle.textContent = "AgentGroupChat";
  el.roomProjectContext.textContent = "";
  el.typingSubtitle.textContent = "Choose a session folder on the left to open a chat";
  el.typingSubtitle.classList.remove("typing-active");
  el.messagesContainer.innerHTML = "";
  el.messagesContainer.appendChild(el.noSessionState);
  el.noSessionState.classList.remove("hidden");
  el.emptyFolderState.classList.add("hidden");
  el.emptyState.classList.add("hidden");
  setHistoryPanelVisible(false);
  renderProjectList();
  renderLandingFolders();
  renderHistoryList();
}

function showEmptyFolderSelected(project) {
  clearSessionHeaderAndDock();
  el.roomAvatar.textContent = initials(project.name);
  el.roomTitle.textContent = project.name;
  el.roomProjectContext.textContent = project.workspace_path;
  el.headerContextSep.classList.remove("hidden");
  el.typingSubtitle.textContent = "No conversations in this folder yet";
  el.typingSubtitle.classList.remove("typing-active");
  el.emptyFolderTitle.textContent = `No conversations in ${project.name}`;
  el.emptyFolderPath.textContent = project.workspace_path;
  el.messagesContainer.innerHTML = "";
  el.messagesContainer.appendChild(el.emptyFolderState);
  el.emptyFolderState.classList.remove("hidden");
  el.noSessionState.classList.add("hidden");
  el.emptyState.classList.add("hidden");
  renderProjectList();
  renderHistoryList();
}

function openProjectFolder(projectId) {
  const project = getProjectById(projectId);
  if (!project) return;

  state.activeFolderId = project.id;
  state.selectedProjectId = project.id;
  state.historyScope = "folder";
  state.collapsedFolders.delete(project.id);

  renderSessionProjectOptions();
  renderProjectList();

  const folderRooms = getRoomsForProject(project.id);
  if (!mobileQuery.matches) {
    setHistoryPanelVisible(true);
  } else {
    closeMobileSidebar();
    closeMobileHistory();
  }

  if (folderRooms.length) {
    const keepCurrent =
      state.currentRoomId && folderRooms.some((r) => r.id === state.currentRoomId);
    const chosenId = keepCurrent ? state.currentRoomId : folderRooms[0].id;
    if (chosenId !== state.currentRoomId || !state.ws) {
      connectRoom(chosenId);
    } else {
      renderHistoryList();
    }
  } else {
    showEmptyFolderSelected(project);
  }
}

function renderProjectList() {
  el.projectList.innerHTML = "";
  if (!state.projects.length) {
    const empty = document.createElement("div");
    empty.className = "project-empty";
    empty.textContent = "No session folders yet. Add a workspace folder to begin.";
    el.projectList.appendChild(empty);
    return;
  }

  for (const project of state.projects) {
    const folderRooms = getRoomsForProject(project.id);
    const isActive = project.id === state.activeFolderId;
    const anyRunning = folderRooms.some((r) => r.is_running);

    const card = document.createElement("div");
    card.className = `project-card ${isActive ? "active" : ""}`;

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "project-item";
    openBtn.title = `Open ${project.name} conversations (${project.workspace_path})`;
    openBtn.setAttribute("aria-pressed", String(isActive));
    openBtn.innerHTML = `
      <span class="project-folder-icon">
        ${
          isActive
            ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v1H7.5a2 2 0 0 0-1.9 1.37L3 19V7z"></path><path d="M5.6 11.37A2 2 0 0 1 7.5 10H22l-2.35 7.45A2 2 0 0 1 17.74 19H3l2.6-7.63z"></path></svg>`
            : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>`
        }
      </span>
      <span class="project-item-main">
        <span class="project-item-top">
          <strong>${escapeHtml(project.name)}</strong>
          ${anyRunning ? '<span class="thread-running" title="Agents replying in this folder"></span>' : ""}
        </span>
        <code>${escapeHtml(project.workspace_path)}</code>
      </span>
    `;
    openBtn.addEventListener("click", () => openProjectFolder(project.id));

    const metaRight = document.createElement("div");
    metaRight.className = "project-meta-right";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "project-quick-add";
    addBtn.title = `New session in ${project.name}`;
    addBtn.setAttribute("aria-label", `New session in ${project.name}`);
    addBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>`;
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openNewRoomModal(project.id);
    });

    const count = document.createElement("span");
    count.className = "project-session-count";
    count.textContent = String(folderRooms.length);
    count.title = `${folderRooms.length} conversation${folderRooms.length === 1 ? "" : "s"}`;

    metaRight.appendChild(addBtn);
    metaRight.appendChild(count);
    card.appendChild(openBtn);
    card.appendChild(metaRight);
    el.projectList.appendChild(card);
  }
}

function renderLandingFolders() {
  if (!el.landingFolders) return;
  el.landingFolders.innerHTML = "";
  for (const project of state.projects.slice(0, 6)) {
    const count = getRoomsForProject(project.id).length;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "landing-folder-chip";
    chip.innerHTML = `
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
      </svg>
      <span>${escapeHtml(project.name)}</span>
      <span class="landing-folder-chip-count">${count}</span>
    `;
    chip.addEventListener("click", () => openProjectFolder(project.id));
    el.landingFolders.appendChild(chip);
  }
}

function renderSessionProjectOptions(preferredProjectId = null) {
  el.newRoomProject.innerHTML = "";
  for (const project of state.projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = `${project.name} — ${project.workspace_path}`;
    el.newRoomProject.appendChild(option);
  }
  const chosen = preferredProjectId || state.activeFolderId || state.selectedProjectId;
  if (chosen && state.projects.some((p) => p.id === chosen)) {
    el.newRoomProject.value = chosen;
  }
  el.createRoomConfirmBtn.disabled = state.projects.length === 0;
}

function renderHistoryList() {
  el.historyList.innerHTML = "";
  const query = state.historyQuery.trim().toLowerCase();
  el.historySearchClear.classList.toggle("hidden", !query);

  const activeProject = state.activeFolderId ? getProjectById(state.activeFolderId) : null;
  if (activeProject) {
    el.historyScopeBar.classList.remove("hidden");
    el.historyScopeFolderBtn.textContent = activeProject.name;
    el.historyScopeFolderBtn.classList.toggle("active", state.historyScope === "folder");
    el.historyScopeAllBtn.classList.toggle("active", state.historyScope === "all");
    if (state.historyScope === "folder") {
      el.historyTitle.textContent = activeProject.name;
      el.historySubtitle.textContent = activeProject.workspace_path;
    } else {
      el.historyTitle.textContent = "All Conversations";
      el.historySubtitle.textContent = `${state.rooms.length} session${state.rooms.length === 1 ? "" : "s"} across ${state.projects.length} folders`;
    }
  } else {
    el.historyScopeBar.classList.add("hidden");
    el.historyTitle.textContent = "Chat History";
    el.historySubtitle.textContent = `${state.rooms.length} conversation${state.rooms.length === 1 ? "" : "s"}`;
  }

  const roomsByProject = new Map();
  for (const room of state.rooms) {
    const key = room.project_id || "__unassigned__";
    if (!roomsByProject.has(key)) roomsByProject.set(key, []);
    roomsByProject.get(key).push(room);
  }
  for (const list of roomsByProject.values()) {
    list.sort((a, b) => roomActivityTime(b) - roomActivityTime(a));
  }

  let folders = [];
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

  if (activeProject && state.historyScope === "folder" && !query) {
    folders = folders.filter((f) => f.id === activeProject.id);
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

  const hideFolderHeaders =
    activeProject && state.historyScope === "folder" && !query && visibleFolders.length === 1;

  for (const folder of visibleFolders) {
    // Auto-expand folders when searching so matching threads are immediately visible
    const collapsed = !query && !hideFolderHeaders && state.collapsedFolders.has(folder.id);
    const group = document.createElement("div");
    group.className = `history-group ${collapsed ? "collapsed" : ""}`;

    if (!hideFolderHeaders) {
      const folderBtn = document.createElement("button");
      folderBtn.type = "button";
      folderBtn.className = "history-folder";
      folderBtn.title = folder.path ? `${folder.name} — ${folder.path}` : folder.name;
      folderBtn.innerHTML = `
        <svg class="folder-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
    }

    const items = document.createElement("div");
    items.className = "history-items";
    if (!folder.rooms.length) {
      const emptyFolder = document.createElement("div");
      emptyFolder.className = "history-folder-empty";
      emptyFolder.textContent = "No conversations in this folder yet";
      items.appendChild(emptyFolder);
    }
    for (const room of folder.rooms) {
      const wrap = document.createElement("div");
      wrap.className = `history-thread-wrap ${room.id === state.currentRoomId ? "active" : ""}`;

      const thread = document.createElement("button");
      thread.type = "button";
      thread.className = "history-thread";
      const last = room.last_message;
      const previewHtml = last
        ? `<span class="thread-preview-sender">${escapeHtml(PARTICIPANTS[last.sender]?.name || last.sender)}:</span> ${escapeHtml(last.text)}`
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
          <span class="thread-preview">${previewHtml}</span>
        </span>
      `;
      thread.addEventListener("click", () => {
        if (room.project_id) {
          state.activeFolderId = room.project_id;
          state.selectedProjectId = room.project_id;
        }
        connectRoom(room.id);
        closeMobileSidebar();
        closeMobileHistory();
      });

      const actions = document.createElement("div");
      actions.className = "thread-actions";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "thread-action-btn";
      renameBtn.title = "Rename conversation";
      renameBtn.setAttribute("aria-label", `Rename ${room.name}`);
      renameBtn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>`;
      renameBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openRenameModal(room.id, room.name);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "thread-action-btn danger";
      delBtn.title = "Delete conversation";
      delBtn.setAttribute("aria-label", `Delete ${room.name}`);
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteRoom(room);
      });

      actions.appendChild(renameBtn);
      actions.appendChild(delBtn);
      wrap.appendChild(thread);
      wrap.appendChild(actions);
      items.appendChild(wrap);
    }
    group.appendChild(items);
    el.historyList.appendChild(group);
  }
}

function connectRoom(roomId) {
  closeActiveSocket();
  state.currentRoomId = roomId;
  state.wsIntentionalClose = false;
  clearReplyTarget();
  el.noSessionState.classList.add("hidden");
  el.emptyFolderState.classList.add("hidden");
  el.composerWrap.classList.remove("hidden");
  el.sessionQuickBar.classList.remove("hidden");
  renderProjectList();
  renderHistoryList();
  updateRunControls();

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/${encodeURIComponent(roomId)}`);
  state.ws = ws;

  ws.onopen = () => {
    if (state.ws !== ws) return;
    state.reconnectAttempt = 0;
    el.connectionBadge.classList.add("hidden");
    updateRunControls();
  };

  ws.onmessage = (event) => {
    if (state.ws !== ws) return;
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }

    if (data.type === "room_state") {
      state.room = data.room;
      state.activeFolderId = state.room.project_id || state.activeFolderId;
      state.selectedProjectId = state.room.project_id || state.selectedProjectId;
      state.isRunning = Boolean(data.is_running);
      state.typing = data.typing || [];
      state.settingsDirty = false;
      el.settingsDirtyDot.classList.add("hidden");
      renderRoomHeader();
      renderSettings();
      renderProjectList();
      renderHistoryList();
      renderSessionProjectOptions();
      renderAllMessages();
      updateRunControls();
      loadRoomsQuietly();
    } else if (data.type === "message_added") {
      if (!state.room) return;
      const shouldStick = isNearBottom();
      if (!state.room.messages.some((m) => m.id === data.message.id)) {
        state.room.messages.push(data.message);
        appendMessageBubble(data.message, shouldStick);
      }
      renderInChatTypingIndicator();
      loadRoomsQuietly();
    } else if (data.type === "typing_update") {
      state.typing = data.agents || [];
      if (state.typing.length > 0) state.isRunning = true;
      renderTypingSubtitle();
      renderInChatTypingIndicator();
      updateRunControls();
    } else if (data.type === "run_finished") {
      state.isRunning = false;
      state.typing = [];
      renderTypingSubtitle();
      renderInChatTypingIndicator();
      updateRunControls();
      loadRoomsQuietly();
    } else if (data.type === "room_updated") {
      if (state.room && state.room.id === data.room_id) {
        state.room.name = data.name;
        if (data.project_id !== undefined) {
          state.room.project_id = data.project_id;
          state.activeFolderId = data.project_id;
          state.selectedProjectId = data.project_id;
        }
        if (data.project_name !== undefined) state.room.project_name = data.project_name;
        state.room.settings = data.settings;
        state.settingsDirty = false;
        el.settingsDirtyDot.classList.add("hidden");
        renderRoomHeader();
        renderSettings();
      }
      loadRoomsQuietly();
    } else if (data.type === "error") {
      state.isRunning = false;
      state.typing = [];
      renderTypingSubtitle();
      renderInChatTypingIndicator();
      updateRunControls();
      showToast(data.message || "Something went wrong.", "error");
    }
  };

  ws.onerror = () => {
    if (state.ws !== ws) return;
    el.connectionBadge.classList.remove("hidden");
  };

  ws.onclose = () => {
    if (state.ws !== ws) return;
    state.ws = null;
    if (state.wsIntentionalClose || state.currentRoomId !== roomId) return;
    state.isRunning = false;
    state.typing = [];
    renderTypingSubtitle();
    renderInChatTypingIndicator();
    updateRunControls();
    el.connectionBadge.classList.remove("hidden");
    const delay = Math.min(1500 * Math.pow(1.6, state.reconnectAttempt), 8000);
    state.reconnectAttempt += 1;
    state.reconnectTimer = setTimeout(() => {
      if (state.currentRoomId === roomId) {
        connectRoom(roomId);
      }
    }, delay);
  };
}

async function loadRoomsQuietly() {
  try {
    state.rooms = await api("/api/rooms");
    renderProjectList();
    renderLandingFolders();
    renderHistoryList();
  } catch {
    // Non-fatal background refresh
  }
}

function renderRoomHeader() {
  if (!state.room) return;
  el.roomAvatar.textContent = initials(state.room.name);
  el.roomTitle.textContent = state.room.name;
  el.renameRoomBtn.classList.remove("hidden");
  el.headerContextSep.classList.remove("hidden");
  el.headerAgentStack.classList.remove("hidden");
  const s = state.room.settings;
  const projectName = state.room.project_name || "Unassigned project";
  el.roomProjectContext.textContent = `${projectName} · ${s.workspace_path}`;
  el.modeBadge.classList.remove("hidden");
  el.modeBadge.classList.toggle("badge-readonly", Boolean(s.read_only));
  el.discussBtn.classList.remove("hidden");
  el.modeBadge.textContent = `${s.read_only ? "Read Only" : "Read & Write"} · ${
    s.restrict_to_workspace ? "Scoped" : "Any Folder"
  } · ${s.execution_mode === "parallel" ? "Parallel" : "Sequential"} · Hops ${s.max_followup_rounds}`;
  el.settingsSummaryBadge.textContent = `${s.execution_mode === "parallel" ? "Parallel" : "Sequential"} · ${
    s.max_followup_rounds
  } hop${s.max_followup_rounds === 1 ? "" : "s"}`;
  renderTypingSubtitle();
  syncPresenceIndicators();
}

function syncPresenceIndicators() {
  const typingSet = new Set(state.typing || []);
  document.querySelectorAll(".pill-btn[data-agent], .mini-agent[data-agent]").forEach((node) => {
    node.classList.toggle("is-typing", typingSet.has(node.dataset.agent));
  });
}

function renderTypingSubtitle() {
  syncPresenceIndicators();
  if (!state.room) return;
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

function renderInChatTypingIndicator() {
  const existing = document.getElementById("typingIndicator");
  if (!state.room || !state.typing.length) {
    if (existing) existing.remove();
    return;
  }
  const avatarsHtml = state.typing
    .map((id) => {
      const meta = PARTICIPANTS[id] || { short: initials(id) };
      const cls = id === "agy" ? "mini-agy" : id === "codex" ? "mini-codex" : "mini-opencode";
      return `<span class="mini-agent ${cls}">${escapeHtml(meta.short || initials(meta.name))}</span>`;
    })
    .join("");
  const names = state.typing.map((id) => PARTICIPANTS[id]?.name || id);
  const label = names.length === 1 ? `${names[0]} is typing` : `${names.join(", ")} are typing`;
  const row = existing || document.createElement("div");
  row.id = "typingIndicator";
  row.className = "typing-row";
  row.innerHTML = `<span class="typing-avatars">${avatarsHtml}</span><span class="typing-dots"><span></span><span></span><span></span></span><span>${escapeHtml(label)}</span>`;
  const shouldStick = isNearBottom();
  el.messagesContainer.appendChild(row);
  if (shouldStick) {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  }
}

function renderGlobalAccess() {
  const gs = state.globalSettings || { unrestricted_folders: true, allow_edits: true };
  const enabled = Boolean(gs.unrestricted_folders && gs.allow_edits);
  el.globalAccessCheckbox.checked = enabled;
  el.globalAccessStatus.textContent = enabled
    ? "Enabled for all rooms and new sessions."
    : "Scoped / read-only default across rooms.";
  el.globalAccessPill.textContent = enabled ? "Unrestricted" : "Scoped";
}

function renderPermissionMode(readOnly) {
  el.readOnlyModeBtn.classList.toggle("active", readOnly);
  el.readWriteModeBtn.classList.toggle("active", !readOnly);
  el.readOnlyModeBtn.setAttribute("aria-pressed", String(readOnly));
  el.readWriteModeBtn.setAttribute("aria-pressed", String(!readOnly));
  el.permissionModeChip.textContent = readOnly ? "Read Only" : "Read & Write";
  el.permissionModeChip.className = `permission-chip ${readOnly ? "chip-readonly" : "chip-write"}`;
  el.permissionHint.textContent = readOnly
    ? "Agents can inspect files but cannot modify them."
    : "Agents can read, edit, and create files.";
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

function markSettingsDirty() {
  if (!state.room) return;
  state.settingsDirty = true;
  el.settingsDirtyDot.classList.remove("hidden");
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
    showToast(readOnly ? "Switched to Read Only mode." : "Switched to Read & Write mode.", "success", 2400);
  } catch (err) {
    showToast(err.message || "Could not update agent file permissions.", "error");
  } finally {
    updateRunControls();
  }
}

function updateRunControls() {
  const noRoom = !state.currentRoomId;
  const wsReady = Boolean(state.ws && state.ws.readyState === WebSocket.OPEN);
  el.sendBtn.disabled = state.isRunning || noRoom || !wsReady;
  el.discussBtn.disabled = state.isRunning || noRoom || !wsReady;
  el.stopBtn.classList.toggle("hidden", !state.isRunning);
  el.readOnlyModeBtn.disabled = state.isRunning || noRoom;
  el.readWriteModeBtn.disabled = state.isRunning || noRoom;
  el.saveSettingsBtn.disabled = noRoom;
  el.resetSessionsBtn.disabled = noRoom;
  el.clearChatBtn.disabled = noRoom;
}

function isNearBottom() {
  const c = el.messagesContainer;
  return c.scrollHeight - c.scrollTop - c.clientHeight < 120;
}

function updateScrollBottomBtn() {
  if (!state.room || !state.room.messages.length) {
    el.scrollBottomBtn.classList.add("hidden");
    return;
  }
  el.scrollBottomBtn.classList.toggle("hidden", isNearBottom());
}

function renderAllMessages() {
  el.messagesContainer.innerHTML = "";
  state.lastRenderedDateKey = null;
  state.lastRenderedSender = null;
  if (!state.room || !state.room.messages.length) {
    el.messagesContainer.appendChild(el.emptyState);
    el.emptyState.classList.remove("hidden");
    updateScrollBottomBtn();
    return;
  }
  for (const msg of state.room.messages) {
    appendMessageBubble(msg, false);
  }
  renderInChatTypingIndicator();
  el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  updateScrollBottomBtn();
}

function appendMessageBubble(msg, scrollToBottom) {
  if (el.emptyState.parentNode === el.messagesContainer) {
    el.emptyState.remove();
  }

  let dateChanged = false;
  const dKey = dateKeyFor(msg.timestamp);
  if (dKey && dKey !== state.lastRenderedDateKey) {
    state.lastRenderedDateKey = dKey;
    state.lastRenderedSender = null;
    dateChanged = true;
    const divider = document.createElement("div");
    divider.className = "date-divider";
    divider.innerHTML = `<span>${escapeHtml(formatDateLabel(msg.timestamp))}</span>`;
    el.messagesContainer.appendChild(divider);
  }

  const isContinuation = !dateChanged && state.lastRenderedSender === msg.sender && !msg.reply_to_id;
  state.lastRenderedSender = msg.sender;

  const meta = PARTICIPANTS[msg.sender] || {
    name: msg.sender,
    handle: `@${msg.sender}`,
    short: initials(msg.sender),
    color: "#94a3b8",
  };
  const row = document.createElement("div");
  row.className = `msg-row ${msg.sender === "user" ? "from-user" : "from-agent"} ${
    isContinuation ? "is-continuation" : "is-group-start"
  }`;
  row.dataset.msgId = msg.id;
  row.dataset.sender = msg.sender;

  const { html, codeBlocks } = renderMarkdown(msg.text);

  let quoteHtml = "";
  if (msg.reply_to_id && state.room) {
    const quoted = state.room.messages.find((m) => m.id === msg.reply_to_id);
    if (quoted) {
      const qMeta = PARTICIPANTS[quoted.sender] || { name: quoted.sender, color: "#25d366" };
      quoteHtml = `
        <div class="quote-box" data-jump-id="${escapeHtml(quoted.id)}" style="border-left-color:${qMeta.color}">
          <div class="quote-sender" style="color:${qMeta.color}">${escapeHtml(qMeta.name)}</div>
          <div class="quote-snippet">${escapeHtml(quoted.text)}</div>
        </div>
      `;
    }
  }

  const roundLabel =
    msg.round_index > 0 ? `<span class="round-pill">follow-up #${msg.round_index}</span>` : "";

  const ticksHtml =
    msg.sender === "user"
      ? `<span class="msg-ticks" title="Sent"><svg viewBox="0 0 18 12" width="14" height="10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6.5l3.2 3.2L10.5 2"/><path d="M6.5 6.5l3.2 3.2L16 2"/></svg></span>`
      : "";

  const avatarHtml =
    msg.sender === "user"
      ? ""
      : isContinuation
        ? `<div class="msg-avatar-spacer" aria-hidden="true"></div>`
        : `<div class="msg-avatar" style="color:${meta.color};border-color:${meta.color}66;background:${meta.color}22">${escapeHtml(meta.short || initials(meta.name))}</div>`;

  const headerHtml = isContinuation
    ? ""
    : `<div class="bubble-header">
        <span class="sender-name" style="color:${meta.color}">${escapeHtml(meta.name)}</span>
        ${msg.sender !== "user" && meta.handle ? `<span class="sender-handle">${escapeHtml(meta.handle)}</span>` : ""}
      </div>`;

  row.innerHTML = `
    ${avatarHtml}
    <div class="bubble ${msg.is_error ? "is-error" : ""}">
      <div class="bubble-actions">
        <button type="button" class="bubble-action-btn copy-msg-btn" title="Copy message">Copy</button>
        <button type="button" class="bubble-action-btn reply-btn" title="Quote reply">Reply</button>
      </div>
      ${headerHtml}
      ${quoteHtml}
      <div class="bubble-body">${html}</div>
      <div class="bubble-footer">
        ${roundLabel}
        <span>${escapeHtml(formatTime(msg.timestamp))}</span>
        ${ticksHtml}
      </div>
    </div>
  `;

  row.querySelector(".reply-btn").addEventListener("click", () => setReplyTarget(msg));
  row.querySelector(".copy-msg-btn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const ok = await copyText(msg.text);
    if (ok) {
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1200);
    } else {
      showToast("Could not copy to clipboard.", "error");
    }
  });

  const quoteEl = row.querySelector(".quote-box");
  if (quoteEl) {
    quoteEl.addEventListener("click", () => jumpToMessage(quoteEl.dataset.jumpId));
  }
  row.querySelectorAll(".copy-code-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const block = codeBlocks[Number(btn.dataset.copyIdx)];
      if (!block) return;
      const ok = await copyText(block.code);
      if (ok) {
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1200);
      } else {
        showToast("Could not copy code block.", "error");
      }
    });
  });

  const typingRow = document.getElementById("typingIndicator");
  if (typingRow && typingRow.parentNode === el.messagesContainer) {
    el.messagesContainer.insertBefore(row, typingRow);
  } else {
    el.messagesContainer.appendChild(row);
  }

  if (scrollToBottom) {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  }
  updateScrollBottomBtn();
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
  if (!text || state.isRunning) return;
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    showToast("Connection is not ready yet. Please wait a moment.", "error");
    return;
  }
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

function insertTextAtCursor(snippet) {
  if (!state.currentRoomId) {
    showToast("Open a session folder first to mention an agent.", "info");
    return;
  }
  const input = el.messageInput;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const prefix = start > 0 && !/\s$/.test(input.value.slice(0, start)) ? " " : "";
  const nextVal = input.value.slice(0, start) + prefix + snippet + " " + input.value.slice(end);
  input.value = nextVal;
  const pos = start + prefix.length + snippet.length + 1;
  input.setSelectionRange(pos, pos);
  input.dispatchEvent(new Event("input"));
  input.focus();
  closeMobileSidebar();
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
    div.setAttribute("role", "option");
    div.setAttribute("aria-selected", String(idx === state.mentionIndex));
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

// ============ Modals & Accordions ============
function setAccordionOpen(btn, drawer, open) {
  btn.setAttribute("aria-expanded", String(open));
  drawer.classList.toggle("hidden", !open);
}

function showModalError(errorEl, message) {
  if (!message) {
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  } else {
    errorEl.textContent = message;
    errorEl.classList.remove("hidden");
  }
}

function openNewRoomModal(preferredProjectId = null) {
  el.newRoomName.value = "";
  showModalError(el.newRoomError, "");
  renderSessionProjectOptions(preferredProjectId);
  if (!state.projects.length) {
    openNewProjectModal();
    return;
  }
  el.newRoomModal.classList.remove("hidden");
  el.newRoomName.focus();
}

function openNewProjectModal() {
  el.newProjectName.value = "";
  el.newProjectWorkspace.value = "";
  showModalError(el.newProjectError, "");
  el.newProjectModal.classList.remove("hidden");
  el.newProjectName.focus();
}

function openRenameModal(roomId, currentName) {
  state.renamingRoomId = roomId;
  el.renameRoomInput.value = currentName || "";
  showModalError(el.renameRoomError, "");
  el.renameRoomModal.classList.remove("hidden");
  el.renameRoomInput.focus();
  el.renameRoomInput.select();
}

function closeAllModals() {
  el.newRoomModal.classList.add("hidden");
  el.newProjectModal.classList.add("hidden");
  el.renameRoomModal.classList.add("hidden");
  state.renamingRoomId = null;
}

async function deleteRoom(room) {
  if (!confirm(`Delete "${room.name}"? This cannot be undone.`)) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(room.id)}`, { method: "DELETE" });
    showToast(`Deleted "${room.name}".`, "info");
    const wasCurrent = state.currentRoomId === room.id;
    const folderId = room.project_id || state.activeFolderId;
    state.rooms = await api("/api/rooms");
    if (wasCurrent) {
      const remaining = folderId ? getRoomsForProject(folderId) : [];
      if (remaining.length) {
        connectRoom(remaining[0].id);
      } else if (folderId && getProjectById(folderId)) {
        showEmptyFolderSelected(getProjectById(folderId));
      } else {
        showNoSessionSelected();
      }
    } else {
      renderProjectList();
      renderLandingFolders();
      renderHistoryList();
    }
  } catch (err) {
    showToast(err.message || "Could not delete conversation.", "error");
  }
}

// ============ Event Listeners ============
el.brandHomeBtn.addEventListener("click", () => {
  showNoSessionSelected();
  closeMobileSidebar();
});

document.querySelectorAll(".pill-btn[data-mention], .quick-mention-chip[data-mention]").forEach((btn) => {
  btn.addEventListener("click", () => insertTextAtCursor(btn.dataset.mention));
});

document.querySelectorAll(".quick-prompt-chip[data-prompt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!state.currentRoomId) return;
    el.messageInput.value = btn.dataset.prompt;
    el.messageInput.dispatchEvent(new Event("input"));
    el.messageInput.focus();
  });
});

el.settingsToggleBtn.addEventListener("click", () => {
  const isOpen = el.settingsToggleBtn.getAttribute("aria-expanded") === "true";
  setAccordionOpen(el.settingsToggleBtn, el.sessionSettingsDrawer, !isOpen);
  if (!isOpen) setAccordionOpen(el.globalSettingsToggleBtn, el.globalSettingsDrawer, false);
});

el.globalSettingsToggleBtn.addEventListener("click", () => {
  const isOpen = el.globalSettingsToggleBtn.getAttribute("aria-expanded") === "true";
  setAccordionOpen(el.globalSettingsToggleBtn, el.globalSettingsDrawer, !isOpen);
  if (!isOpen) setAccordionOpen(el.settingsToggleBtn, el.sessionSettingsDrawer, false);
});

[
  el.workspacePathInput,
  el.extraPathsInput,
  el.execModeSelect,
  el.followupsSelect,
  el.restrictWorkspaceCheckbox,
].forEach((input) => {
  input.addEventListener("input", markSettingsDirty);
  input.addEventListener("change", markSettingsDirty);
});

el.sendBtn.addEventListener("click", sendMessage);
el.cancelReplyBtn.addEventListener("click", clearReplyTarget);

el.discussBtn.addEventListener("click", () => {
  if (state.isRunning) return;
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    showToast("Connection is not ready yet.", "error");
    return;
  }
  state.isRunning = true;
  updateRunControls();
  state.ws.send(JSON.stringify({ type: "discuss_round" }));
});

el.stopBtn.addEventListener("click", () => {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return;
  state.ws.send(JSON.stringify({ type: "stop_run" }));
});

el.messagesContainer.addEventListener("scroll", updateScrollBottomBtn);
el.scrollBottomBtn.addEventListener("click", () => {
  el.messagesContainer.scrollTo({ top: el.messagesContainer.scrollHeight, behavior: "smooth" });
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
      state.mentionIndex =
        (state.mentionIndex - 1 + state.mentionMatches.length) % state.mentionMatches.length;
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
    showToast(
      enabled
        ? "Global access enabled across all rooms."
        : "Global defaults switched to scoped / read-only.",
      "success"
    );
  } catch (err) {
    el.globalAccessCheckbox.checked = !enabled;
    showToast(err.message || "Could not update global access settings.", "error");
  }
});

el.saveSettingsBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  const workspacePath = el.workspacePathInput.value.trim();
  const extraPaths = el.extraPathsInput.value
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  el.saveSettingsBtn.disabled = true;
  try {
    const updated = await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/settings`, {
      method: "PATCH",
      body: JSON.stringify({
        workspace_path: workspacePath || undefined,
        extra_workspace_paths: extraPaths,
        execution_mode: el.execModeSelect.value,
        max_followup_rounds: Number(el.followupsSelect.value),
        restrict_to_workspace: el.restrictWorkspaceCheckbox.checked,
      }),
    });
    state.room = { ...state.room, ...updated };
    state.activeFolderId = updated.project_id || state.activeFolderId;
    state.selectedProjectId = updated.project_id || state.selectedProjectId;
    state.settingsDirty = false;
    el.settingsDirtyDot.classList.add("hidden");
    state.projects = await api("/api/projects");
    renderRoomHeader();
    renderSettings();
    renderProjectList();
    renderLandingFolders();
    renderSessionProjectOptions();
    renderHistoryList();
    const prevText = el.saveSettingsBtn.textContent;
    el.saveSettingsBtn.textContent = "Saved ✓";
    setTimeout(() => {
      el.saveSettingsBtn.textContent = prevText;
    }, 1400);
    showToast("Session settings saved.", "success", 2400);
  } catch (err) {
    showToast(err.message || "Could not save room settings.", "error");
  } finally {
    updateRunControls();
  }
});

el.readOnlyModeBtn.addEventListener("click", () => setPermissionMode(true));
el.readWriteModeBtn.addEventListener("click", () => setPermissionMode(false));

el.resetSessionsBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/reset-sessions`, {
      method: "POST",
    });
    showToast("Agent CLI sessions reset. Next turn starts fresh.", "success");
  } catch (err) {
    showToast(err.message || "Could not reset CLI sessions.", "error");
  }
});

el.clearChatBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  if (!confirm("Clear all messages in this group chat?")) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/clear-messages`, {
      method: "POST",
    });
    showToast("Conversation cleared.", "info");
  } catch (err) {
    showToast(err.message || "Could not clear messages.", "error");
  }
});

el.newRoomBtn.addEventListener("click", () => openNewRoomModal());
el.landingNewRoomBtn.addEventListener("click", () => openNewRoomModal());
el.emptyFolderNewSessionBtn.addEventListener("click", () => openNewRoomModal(state.activeFolderId));
el.historyNewSessionBtn.addEventListener("click", () => openNewRoomModal(state.activeFolderId));
el.addProjectBtn.addEventListener("click", () => openNewProjectModal());
el.landingAddFolderBtn.addEventListener("click", () => openNewProjectModal());
el.landingOpenFoldersBtn.addEventListener("click", () => {
  closeMobileHistory();
  document.body.classList.add("sidebar-open");
});

el.renameRoomBtn.addEventListener("click", () => {
  if (!state.room) return;
  openRenameModal(state.room.id, state.room.name);
});

el.cancelModalBtn.addEventListener("click", closeAllModals);
el.cancelProjectBtn.addEventListener("click", closeAllModals);
el.cancelRenameBtn.addEventListener("click", closeAllModals);

[el.newRoomModal, el.newProjectModal, el.renameRoomModal].forEach((modal) => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeAllModals();
  });
});

el.newRoomForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = el.newRoomName.value.trim();
  const projectId = el.newRoomProject.value;
  if (!name) {
    showModalError(el.newRoomError, "Please enter a session name.");
    el.newRoomName.focus();
    return;
  }
  if (!projectId) {
    showModalError(el.newRoomError, "Please select a session folder.");
    return;
  }
  showModalError(el.newRoomError, "");
  el.createRoomConfirmBtn.disabled = true;
  try {
    const created = await api("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ name, project_id: projectId }),
    });
    closeAllModals();
    state.activeFolderId = created.project_id;
    state.selectedProjectId = created.project_id;
    state.historyScope = "folder";
    await loadRooms(created.id);
    if (!mobileQuery.matches) setHistoryPanelVisible(true);
    closeMobileSidebar();
    showToast(`Created "${created.name}".`, "success", 2400);
  } catch (err) {
    showModalError(el.newRoomError, err.message || "Could not create session.");
  } finally {
    el.createRoomConfirmBtn.disabled = false;
  }
});

el.newProjectForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = el.newProjectName.value.trim();
  const workspacePath = el.newProjectWorkspace.value.trim();
  if (!name) {
    showModalError(el.newProjectError, "Please enter a folder name.");
    el.newProjectName.focus();
    return;
  }
  if (!workspacePath) {
    showModalError(el.newProjectError, "Please enter an absolute workspace path.");
    el.newProjectWorkspace.focus();
    return;
  }
  showModalError(el.newProjectError, "");
  el.createProjectBtn.disabled = true;
  try {
    const created = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name, workspace_path: workspacePath }),
    });
    state.projects = await api("/api/projects");
    state.selectedProjectId = created.id;
    closeAllModals();
    renderProjectList();
    renderLandingFolders();
    renderSessionProjectOptions(created.id);
    renderHistoryList();
    openProjectFolder(created.id);
    showToast(`Added folder "${created.name}".`, "success", 2400);
  } catch (err) {
    showModalError(el.newProjectError, err.message || "Could not add folder. Check the folder path.");
  } finally {
    el.createProjectBtn.disabled = false;
  }
});

el.renameRoomForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const roomId = state.renamingRoomId;
  const nextName = el.renameRoomInput.value.trim();
  if (!roomId) return;
  if (!nextName) {
    showModalError(el.renameRoomError, "Please enter a session name.");
    el.renameRoomInput.focus();
    return;
  }
  showModalError(el.renameRoomError, "");
  el.confirmRenameBtn.disabled = true;
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ name: nextName }),
    });
    if (state.room && state.room.id === roomId) {
      state.room.name = nextName;
      renderRoomHeader();
    }
    await loadRoomsQuietly();
    closeAllModals();
    showToast(`Renamed to "${nextName}".`, "success", 2400);
  } catch (err) {
    showModalError(el.renameRoomError, err.message || "Could not rename session.");
  } finally {
    el.confirmRenameBtn.disabled = false;
  }
});

el.historyScopeFolderBtn.addEventListener("click", () => {
  state.historyScope = "folder";
  renderHistoryList();
});

el.historyScopeAllBtn.addEventListener("click", () => {
  state.historyScope = "all";
  renderHistoryList();
});

el.historySearch.addEventListener("input", () => {
  state.historyQuery = el.historySearch.value;
  renderHistoryList();
});

el.historySearchClear.addEventListener("click", () => {
  el.historySearch.value = "";
  state.historyQuery = "";
  renderHistoryList();
  el.historySearch.focus();
});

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
  setHistoryPanelVisible(false);
});

el.sidebarOverlay.addEventListener("click", closeMobileSidebar);
el.historyOverlay.addEventListener("click", closeMobileHistory);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAllModals();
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
