const PARTICIPANTS = {
  user: { name: "You", handle: "@you", short: "YO", color: "#00a884" },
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
  folderQuery: "",
  folderFilter: "all", // "all" | "active" | "running"
  historyQuery: "",
  historyScope: "folder", // "folder" | "all"
  rightTab: "chats", // "chats" | "info"
  collapsedFolders: new Set(),
  renamingRoomId: null,
  settingsDirty: false,
  lastRenderedDateKey: null,
  lastRenderedSender: null,
  pendingAttachments: [], // [{ tempId, name, size, mime_type, is_image, previewUrl, uploading, attachment }]
  dragDepth: 0,
  streamingBubbles: new Map(), // message_id -> { row, bodyEl, text, rafId }
  optimisticBubbles: new Map(), // client_id -> row
};

const el = {
  railFoldersBtn: document.getElementById("railFoldersBtn"),
  railHomeBtn: document.getElementById("railHomeBtn"),
  railSettingsBtn: document.getElementById("railSettingsBtn"),
  railRoomBadge: document.getElementById("railRoomBadge"),
  leftFoldersView: document.getElementById("leftFoldersView"),
  leftSettingsView: document.getElementById("leftSettingsView"),
  leftSettingsBtn: document.getElementById("leftSettingsBtn"),
  closeLeftSettingsBtn: document.getElementById("closeLeftSettingsBtn"),
  folderSearchInput: document.getElementById("folderSearchInput"),
  folderSearchClear: document.getElementById("folderSearchClear"),
  folderCountLabel: document.getElementById("folderCountLabel"),
  projectList: document.getElementById("projectList"),
  noSessionState: document.getElementById("noSessionState"),
  activeChatShell: document.getElementById("activeChatShell"),
  landingFolders: document.getElementById("landingFolders"),
  landingNewRoomBtn: document.getElementById("landingNewRoomBtn"),
  landingAddFolderBtn: document.getElementById("landingAddFolderBtn"),
  landingOpenFoldersBtn: document.getElementById("landingOpenFoldersBtn"),
  emptyFolderState: document.getElementById("emptyFolderState"),
  emptyFolderTitle: document.getElementById("emptyFolderTitle"),
  emptyFolderPath: document.getElementById("emptyFolderPath"),
  emptyFolderNewSessionBtn: document.getElementById("emptyFolderNewSessionBtn"),
  chatHeaderProfileBtn: document.getElementById("chatHeaderProfileBtn"),
  roomAvatar: document.getElementById("roomAvatar"),
  roomTitle: document.getElementById("roomTitle"),
  typingSubtitle: document.getElementById("typingSubtitle"),
  connectionBadge: document.getElementById("connectionBadge"),
  headerPermPill: document.getElementById("headerPermPill"),
  headerPermText: document.getElementById("headerPermText"),
  discussBtn: document.getElementById("discussBtn"),
  stopBtn: document.getElementById("stopBtn"),
  historyToggle: document.getElementById("historyToggle"),
  groupInfoToggle: document.getElementById("groupInfoToggle"),
  messagesContainer: document.getElementById("messagesContainer"),
  scrollBottomBtn: document.getElementById("scrollBottomBtn"),
  emptyState: document.getElementById("emptyState"),
  replyBanner: document.getElementById("replyBanner"),
  replyBannerBar: document.getElementById("replyBannerBar"),
  replyBannerSender: document.getElementById("replyBannerSender"),
  replyBannerText: document.getElementById("replyBannerText"),
  cancelReplyBtn: document.getElementById("cancelReplyBtn"),
  composerWrap: document.getElementById("composerWrap"),
  mentionPopup: document.getElementById("mentionPopup"),
  attachBtn: document.getElementById("attachBtn"),
  attachMenu: document.getElementById("attachMenu"),
  attachImageOption: document.getElementById("attachImageOption"),
  attachFileOption: document.getElementById("attachFileOption"),
  imageFileInput: document.getElementById("imageFileInput"),
  docFileInput: document.getElementById("docFileInput"),
  attachmentPreviewBar: document.getElementById("attachmentPreviewBar"),
  chatDropOverlay: document.getElementById("chatDropOverlay"),
  imageLightbox: document.getElementById("imageLightbox"),
  lightboxTitle: document.getElementById("lightboxTitle"),
  lightboxDownload: document.getElementById("lightboxDownload"),
  lightboxCloseBtn: document.getElementById("lightboxCloseBtn"),
  lightboxImg: document.getElementById("lightboxImg"),
  composerMentionBar: document.getElementById("composerMentionBar"),
  mentionToggleBtn: document.getElementById("mentionToggleBtn"),
  messageInput: document.getElementById("messageInput"),
  sendBtn: document.getElementById("sendBtn"),
  rightDrawerCloseBtn: document.getElementById("rightDrawerCloseBtn"),
  rightDrawerTitle: document.getElementById("rightDrawerTitle"),
  historyNewSessionBtn: document.getElementById("historyNewSessionBtn"),
  tabChatsBtn: document.getElementById("tabChatsBtn"),
  tabInfoBtn: document.getElementById("tabInfoBtn"),
  rightChatsTab: document.getElementById("rightChatsTab"),
  rightInfoTab: document.getElementById("rightInfoTab"),
  historyScopeBar: document.getElementById("historyScopeBar"),
  historyScopeFolderBtn: document.getElementById("historyScopeFolderBtn"),
  historyScopeAllBtn: document.getElementById("historyScopeAllBtn"),
  historySearch: document.getElementById("historySearch"),
  historySearchClear: document.getElementById("historySearchClear"),
  historyList: document.getElementById("historyList"),
  infoNoRoomNotice: document.getElementById("infoNoRoomNotice"),
  infoContent: document.getElementById("infoContent"),
  infoGroupAvatar: document.getElementById("infoGroupAvatar"),
  infoGroupName: document.getElementById("infoGroupName"),
  infoGroupMeta: document.getElementById("infoGroupMeta"),
  renameRoomBtn: document.getElementById("renameRoomBtn"),
  roomProjectContext: document.getElementById("roomProjectContext"),
  permissionModeChip: document.getElementById("permissionModeChip"),
  readOnlyModeBtn: document.getElementById("readOnlyModeBtn"),
  readWriteModeBtn: document.getElementById("readWriteModeBtn"),
  permissionHint: document.getElementById("permissionHint"),
  settingsDirtyDot: document.getElementById("settingsDirtyDot"),
  roomProjectName: document.getElementById("roomProjectName"),
  workspacePathInput: document.getElementById("workspacePathInput"),
  extraPathsInput: document.getElementById("extraPathsInput"),
  execModeSelect: document.getElementById("execModeSelect"),
  followupsSelect: document.getElementById("followupsSelect"),
  restrictWorkspaceCheckbox: document.getElementById("restrictWorkspaceCheckbox"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  resetSessionsBtn: document.getElementById("resetSessionsBtn"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  deleteRoomBtn: document.getElementById("deleteRoomBtn"),
  globalAccessCheckbox: document.getElementById("globalAccessCheckbox"),
  globalAccessStatus: document.getElementById("globalAccessStatus"),
  newRoomBtn: document.getElementById("newRoomBtn"),
  addProjectBtn: document.getElementById("addProjectBtn"),
  newRoomModal: document.getElementById("newRoomModal"),
  newRoomForm: document.getElementById("newRoomForm"),
  newRoomName: document.getElementById("newRoomName"),
  newRoomProject: document.getElementById("newRoomProject"),
  newRoomError: document.getElementById("newRoomError"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  createRoomConfirmBtn: document.getElementById("createRoomConfirmBtn"),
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
  rightOverlay: document.getElementById("rightOverlay"),
  toastContainer: document.getElementById("toastContainer"),
};

const mobileQuery = window.matchMedia("(max-width: 960px)");
const overlayRightQuery = window.matchMedia("(max-width: 1260px)");

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, type = "info", durationMs = 3000) {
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
  let listType = null;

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
    return d.toLocaleDateString([], {
      month: "short",
      day: "numeric",
      year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
    });
  } catch {
    return "";
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, "")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtBadge(name) {
  const parts = String(name || "").split(".");
  if (parts.length < 2) return "FILE";
  return parts[parts.length - 1].slice(0, 4).toUpperCase();
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function setAttachMenuOpen(open) {
  el.attachMenu.classList.toggle("hidden", !open);
  el.attachBtn.setAttribute("aria-expanded", String(open));
}

function clearPendingAttachments() {
  for (const item of state.pendingAttachments) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }
  state.pendingAttachments = [];
  renderAttachmentPreviewBar();
}

function renderAttachmentPreviewBar() {
  el.attachmentPreviewBar.innerHTML = "";
  if (!state.pendingAttachments.length) {
    el.attachmentPreviewBar.classList.add("hidden");
    updateRunControls();
    return;
  }
  el.attachmentPreviewBar.classList.remove("hidden");

  for (const item of state.pendingAttachments) {
    const card = document.createElement("div");
    card.className = `wa-pending-item ${item.is_image ? "is-image" : "is-doc"} ${
      item.uploading ? "is-uploading" : ""
    }`;

    if (item.is_image) {
      const src = item.previewUrl || item.attachment?.url || "";
      card.innerHTML = `<img class="wa-pending-thumb" src="${escapeHtml(src)}" alt="${escapeHtml(item.name)}" title="${escapeHtml(item.name)}" />`;
    } else {
      card.innerHTML = `
        <span class="wa-pending-doc-badge">${escapeHtml(fileExtBadge(item.name))}</span>
        <span class="wa-pending-doc-meta">
          <span class="wa-pending-doc-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
          <span class="wa-pending-doc-size">${item.uploading ? "Uploading..." : escapeHtml(formatFileSize(item.size))}</span>
        </span>
      `;
    }

    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "wa-pending-remove";
    rmBtn.title = "Remove attachment";
    rmBtn.setAttribute("aria-label", `Remove ${item.name}`);
    rmBtn.textContent = "✕";
    rmBtn.addEventListener("click", () => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      state.pendingAttachments = state.pendingAttachments.filter((p) => p.tempId !== item.tempId);
      renderAttachmentPreviewBar();
    });
    card.appendChild(rmBtn);
    el.attachmentPreviewBar.appendChild(card);
  }
  updateRunControls();
}

async function handleFilesSelected(fileList) {
  if (!state.currentRoomId) {
    showToast("Open a chat first to attach files.", "info");
    return;
  }
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const roomId = state.currentRoomId;
  const maxBytes = 15 * 1024 * 1024;

  for (const file of files) {
    if (file.size > maxBytes) {
      showToast(`"${file.name}" exceeds the 15 MB limit.`, "error");
      continue;
    }
    const isImg =
      (file.type && file.type.startsWith("image/")) ||
      /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i.test(file.name);
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const previewUrl = isImg ? URL.createObjectURL(file) : null;
    const entry = {
      tempId,
      name: file.name || "attachment",
      size: file.size,
      mime_type: file.type || "application/octet-stream",
      is_image: isImg,
      previewUrl,
      uploading: true,
      attachment: null,
    };
    state.pendingAttachments.push(entry);
    renderAttachmentPreviewBar();

    try {
      const uploadRes = await fetch(
        `/api/rooms/${encodeURIComponent(roomId)}/attachments/raw?name=${encodeURIComponent(entry.name)}`,
        {
          method: "POST",
          headers: { "Content-Type": entry.mime_type || "application/octet-stream" },
          body: file,
        }
      );
      if (!uploadRes.ok) {
        let msg = `HTTP ${uploadRes.status}`;
        const raw = await uploadRes.text();
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed.detail === "string") msg = parsed.detail;
        } catch {
          if (raw) msg = raw;
        }
        throw new Error(msg);
      }
      const uploaded = await uploadRes.json();
      if (state.currentRoomId !== roomId) {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
        return;
      }
      entry.uploading = false;
      entry.attachment = uploaded;
      entry.is_image = Boolean(uploaded.is_image);
      renderAttachmentPreviewBar();
    } catch (err) {
      if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      state.pendingAttachments = state.pendingAttachments.filter((p) => p.tempId !== tempId);
      renderAttachmentPreviewBar();
      showToast(err.message || `Could not upload "${file.name}".`, "error");
    }
  }
}

function openImageLightbox(url, name) {
  el.lightboxImg.src = url;
  el.lightboxImg.alt = name || "Image";
  el.lightboxTitle.textContent = name || "Image";
  el.lightboxDownload.href = url;
  el.lightboxDownload.setAttribute("download", name || "image");
  el.imageLightbox.classList.remove("hidden");
}

function closeImageLightbox() {
  el.imageLightbox.classList.add("hidden");
  el.lightboxImg.src = "";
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

function isRightDrawerVisible() {
  return overlayRightQuery.matches
    ? document.body.classList.contains("right-open")
    : !document.body.classList.contains("right-collapsed");
}

function setRightDrawerVisible(visible, tab = null) {
  if (tab) setRightTab(tab);
  if (overlayRightQuery.matches) {
    document.body.classList.toggle("right-open", visible);
    if (visible) closeMobileSidebar();
  } else {
    document.body.classList.toggle("right-collapsed", !visible);
  }
  syncRightToggleState();
}

function setRightTab(tab) {
  state.rightTab = tab;
  const isChats = tab === "chats";
  el.tabChatsBtn.classList.toggle("active", isChats);
  el.tabInfoBtn.classList.toggle("active", !isChats);
  el.tabChatsBtn.setAttribute("aria-selected", String(isChats));
  el.tabInfoBtn.setAttribute("aria-selected", String(!isChats));
  el.rightChatsTab.classList.toggle("hidden", !isChats);
  el.rightInfoTab.classList.toggle("hidden", isChats);
  el.historyNewSessionBtn.classList.toggle("hidden", !isChats);
  if (isChats) {
    const activeProject = state.activeFolderId ? getProjectById(state.activeFolderId) : null;
    el.rightDrawerTitle.textContent =
      activeProject && state.historyScope === "folder" ? activeProject.name : "All Chats";
  } else {
    el.rightDrawerTitle.textContent = "Group info";
  }
  syncRightToggleState();
}

function syncRightToggleState() {
  const open = isRightDrawerVisible();
  el.historyToggle.setAttribute("aria-expanded", String(open && state.rightTab === "chats"));
  el.groupInfoToggle.setAttribute("aria-expanded", String(open && state.rightTab === "info"));
}

function setLeftSettingsOpen(open) {
  el.leftSettingsView.classList.toggle("hidden", !open);
  el.railSettingsBtn.classList.toggle("active", open);
  el.railFoldersBtn.classList.toggle("active", !open);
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
  updateRailBadge();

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

function updateRailBadge() {
  if (!el.railRoomBadge) return;
  const count = state.rooms.length;
  el.railRoomBadge.textContent = String(count);
  el.railRoomBadge.classList.toggle("hidden", count === 0);
}

function clearStreamingAndOptimistic() {
  for (const entry of state.streamingBubbles.values()) {
    if (entry.rafId) cancelAnimationFrame(entry.rafId);
    entry.row.remove();
  }
  state.streamingBubbles.clear();
  for (const row of state.optimisticBubbles.values()) {
    row.remove();
  }
  state.optimisticBubbles.clear();
}

function syncRoomSummaryInState(roomId, patch) {
  const idx = state.rooms.findIndex((r) => r.id === roomId);
  if (idx < 0) return;
  state.rooms[idx] = { ...state.rooms[idx], ...patch };
  updateRailBadge();
  renderProjectList();
  renderLandingFolders();
  renderHistoryList();
}

function upsertStreamingBubble(data) {
  const msgId = data.message_id;
  if (!msgId || !state.room) return;
  if (el.emptyState.parentNode === el.messagesContainer) {
    el.emptyState.remove();
  }

  let entry = state.streamingBubbles.get(msgId);
  if (!entry) {
    const meta = PARTICIPANTS[data.sender] || {
      name: data.sender,
      handle: `@${data.sender}`,
      short: initials(data.sender),
      color: "#94a3b8",
    };
    const row = document.createElement("div");
    row.className = "msg-row from-agent is-group-start";
    row.dataset.msgId = msgId;
    row.dataset.sender = data.sender;
    const roundLabel =
      data.round_index > 0 ? `<span class="round-pill">follow-up #${data.round_index}</span>` : "";

    row.innerHTML = `
      <div class="msg-avatar" style="color:${meta.color};background:${meta.color}24">${escapeHtml(meta.short || initials(meta.name))}</div>
      <div class="bubble is-streaming">
        <svg class="bubble-tail" viewBox="0 0 8 13" aria-hidden="true"><path fill="currentColor" d="M1.533 3.568L8 12.193V1H2.812C1.042 1 .474 2.156 1.533 3.568z"></path></svg>
        <div class="bubble-header">
          <span class="sender-name" style="color:${meta.color}">${escapeHtml(meta.name)}</span>
          ${meta.handle ? `<span class="sender-handle">~ ${escapeHtml(meta.handle)}</span>` : ""}
        </div>
        <div class="bubble-body"></div>
        <div class="bubble-footer">
          ${roundLabel}
          <span class="streaming-badge">streaming...</span>
        </div>
      </div>
    `;

    const typingRow = document.getElementById("typingIndicator");
    if (typingRow && typingRow.parentNode === el.messagesContainer) {
      el.messagesContainer.insertBefore(row, typingRow);
    } else {
      el.messagesContainer.appendChild(row);
    }

    entry = {
      row,
      bodyEl: row.querySelector(".bubble-body"),
      text: "",
      rafId: null,
    };
    state.streamingBubbles.set(msgId, entry);
  }

  entry.text = data.text || "";
  if (!entry.rafId) {
    entry.rafId = requestAnimationFrame(() => {
      entry.rafId = null;
      const shouldStick = isNearBottom();
      const { html } = renderMarkdown(entry.text);
      entry.bodyEl.innerHTML = `${html}<span class="stream-cursor" aria-hidden="true"></span>`;
      if (shouldStick) {
        el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
      }
      updateScrollBottomBtn();
    });
  }
}

function removeStreamingBubble(msgId) {
  const entry = state.streamingBubbles.get(msgId);
  if (!entry) return;
  if (entry.rafId) cancelAnimationFrame(entry.rafId);
  entry.row.remove();
  state.streamingBubbles.delete(msgId);
}

function clearSessionControls() {
  closeActiveSocket();
  clearStreamingAndOptimistic();
  state.room = null;
  state.currentRoomId = null;
  state.isRunning = false;
  state.typing = [];
  state.settingsDirty = false;
  clearReplyTarget();
  clearPendingAttachments();
  setAttachMenuOpen(false);
  hideMentionPopup();
  el.headerPermPill.classList.add("hidden");
  el.discussBtn.classList.add("hidden");
  el.stopBtn.classList.add("hidden");
  el.composerWrap.classList.add("hidden");
  el.scrollBottomBtn.classList.add("hidden");
  el.infoNoRoomNotice.classList.remove("hidden");
  el.infoContent.classList.add("hidden");
  el.settingsDirtyDot.classList.add("hidden");
  el.workspacePathInput.value = "";
  el.extraPathsInput.value = "";
  el.restrictWorkspaceCheckbox.checked = false;
  syncPresenceIndicators();
  updateRunControls();
}

function showNoSessionSelected() {
  state.activeFolderId = null;
  clearSessionControls();
  document.body.classList.remove("mobile-in-chat");
  el.activeChatShell.classList.add("hidden");
  el.noSessionState.classList.remove("hidden");
  setRightDrawerVisible(false);
  renderProjectList();
  renderLandingFolders();
  renderHistoryList();
}

function showEmptyFolderSelected(project) {
  clearSessionControls();
  if (mobileQuery.matches) document.body.classList.add("mobile-in-chat");
  el.noSessionState.classList.add("hidden");
  el.activeChatShell.classList.remove("hidden");
  el.roomAvatar.textContent = initials(project.name);
  el.roomTitle.textContent = project.name;
  el.typingSubtitle.textContent = project.workspace_path;
  el.typingSubtitle.classList.remove("typing-active");
  el.emptyFolderTitle.textContent = `No chats in ${project.name}`;
  el.emptyFolderPath.textContent = project.workspace_path;
  el.messagesContainer.innerHTML = "";
  el.messagesContainer.appendChild(el.emptyFolderState);
  el.emptyFolderState.classList.remove("hidden");
  el.emptyState.classList.add("hidden");
  renderProjectList();
  renderHistoryList();
}

function openProjectFolder(projectId) {
  const project = getProjectById(projectId);
  if (!project) return;

  setLeftSettingsOpen(false);
  state.activeFolderId = project.id;
  state.selectedProjectId = project.id;
  state.historyScope = "folder";
  state.collapsedFolders.delete(project.id);

  renderSessionProjectOptions();
  renderProjectList();

  const folderRooms = getRoomsForProject(project.id);
  if (mobileQuery.matches) {
    document.body.classList.add("mobile-in-chat");
    closeMobileSidebar();
    closeMobileRight();
  } else if (!overlayRightQuery.matches) {
    setRightDrawerVisible(true, "chats");
  } else {
    setRightDrawerVisible(false);
  }

  if (folderRooms.length) {
    const keepCurrent =
      state.currentRoomId && folderRooms.some((r) => r.id === state.currentRoomId);
    const chosenId = keepCurrent ? state.currentRoomId : folderRooms[0].id;
    if (chosenId !== state.currentRoomId || !state.ws) {
      connectRoom(chosenId);
    } else {
      el.noSessionState.classList.add("hidden");
      el.activeChatShell.classList.remove("hidden");
      renderHistoryList();
    }
  } else {
    showEmptyFolderSelected(project);
  }
}

function renderProjectList() {
  el.projectList.innerHTML = "";
  const query = state.folderQuery.trim().toLowerCase();
  el.folderSearchClear.classList.toggle("hidden", !query);

  const filtered = state.projects.filter((project) => {
    const folderRooms = getRoomsForProject(project.id);
    if (state.folderFilter === "active" && folderRooms.length === 0) return false;
    if (state.folderFilter === "running" && !folderRooms.some((r) => r.is_running)) return false;
    if (!query) return true;
    const hay = `${project.name} ${project.workspace_path}`.toLowerCase();
    return hay.includes(query);
  });

  el.folderCountLabel.textContent = `${filtered.length} folder${filtered.length === 1 ? "" : "s"}`;

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "wa-list-empty";
    empty.innerHTML = query
      ? `<strong>No matching folders</strong>Try another search or add a new folder.`
      : `<strong>No session folders</strong>Click the folder+ button above to add a workspace.`;
    el.projectList.appendChild(empty);
    return;
  }

  for (const project of filtered) {
    const folderRooms = getRoomsForProject(project.id);
    const isActive = project.id === state.activeFolderId;
    const anyRunning = folderRooms.some((r) => r.is_running);
    const latestRoom = folderRooms[0] || null;
    const latestTime = latestRoom?.last_message?.timestamp
      ? formatTime(latestRoom.last_message.timestamp)
      : "";

    const wrap = document.createElement("div");
    wrap.className = `wa-row-wrap ${isActive ? "active" : ""}`;
    wrap.setAttribute("role", "listitem");

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "wa-row-btn";
    openBtn.title = `Open ${project.name} (${project.workspace_path})`;
    openBtn.setAttribute("aria-pressed", String(isActive));
    openBtn.innerHTML = `
      <span class="wa-row-avatar">
        ${
          isActive
            ? `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v1H7.5a2 2 0 0 0-1.9 1.37L3 19V7z"></path><path d="M5.6 11.37A2 2 0 0 1 7.5 10H22l-2.35 7.45A2 2 0 0 1 17.74 19H3l2.6-7.63z"></path></svg>`
            : `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>`
        }
      </span>
      <span class="wa-row-content">
        <span class="wa-row-top">
          <span class="wa-row-name">${escapeHtml(project.name)}</span>
          ${latestTime ? `<span class="wa-row-time ${anyRunning ? "is-live" : ""}">${escapeHtml(latestTime)}</span>` : ""}
        </span>
        <span class="wa-row-bottom">
          <span class="wa-row-sub mono-path">${escapeHtml(project.workspace_path)}</span>
          <span class="wa-row-badges">
            ${anyRunning ? '<span class="thread-running" title="Agents replying"></span>' : ""}
            <span class="wa-count-badge ${folderRooms.length === 0 ? "is-zero" : ""}">${folderRooms.length}</span>
          </span>
        </span>
      </span>
    `;
    openBtn.addEventListener("click", () => openProjectFolder(project.id));

    const actions = document.createElement("div");
    actions.className = "wa-row-hover-actions";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "wa-mini-btn";
    addBtn.title = `New group chat in ${project.name}`;
    addBtn.setAttribute("aria-label", `New group chat in ${project.name}`);
    addBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>`;
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openNewRoomModal(project.id);
    });
    actions.appendChild(addBtn);

    wrap.appendChild(openBtn);
    wrap.appendChild(actions);
    el.projectList.appendChild(wrap);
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
  } else {
    el.historyScopeBar.classList.add("hidden");
  }

  if (state.rightTab === "chats") {
    el.rightDrawerTitle.textContent =
      activeProject && state.historyScope === "folder" ? activeProject.name : "All Chats";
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
    empty.className = "wa-list-empty";
    empty.innerHTML = query
      ? `<strong>No matches</strong>Try another search term.`
      : `<strong>No chats yet</strong>Create a new group chat to begin.`;
    el.historyList.appendChild(empty);
    return;
  }

  const hideFolderHeaders =
    activeProject && state.historyScope === "folder" && !query && visibleFolders.length === 1;

  for (const folder of visibleFolders) {
    const collapsed = !query && !hideFolderHeaders && state.collapsedFolders.has(folder.id);
    const group = document.createElement("div");
    group.className = `history-group ${collapsed ? "collapsed" : ""}`;

    if (!hideFolderHeaders) {
      const folderBtn = document.createElement("button");
      folderBtn.type = "button";
      folderBtn.className = "history-folder";
      folderBtn.innerHTML = `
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
      emptyFolder.className = "wa-list-empty";
      emptyFolder.textContent = "No conversations in this folder yet.";
      items.appendChild(emptyFolder);
    }

    for (const room of folder.rooms) {
      const wrap = document.createElement("div");
      wrap.className = `wa-row-wrap ${room.id === state.currentRoomId ? "active" : ""}`;

      const thread = document.createElement("button");
      thread.type = "button";
      thread.className = "wa-row-btn";
      const last = room.last_message;
      let previewText = "";
      if (last) {
        if (last.text) {
          previewText = last.text;
        } else if (last.attachments && last.attachments.length) {
          const first = last.attachments[0];
          previewText = first.is_image ? `Photo (${first.name})` : `File: ${first.name}`;
        }
      }
      const previewHtml = last
        ? `<span class="wa-row-sub-sender">${escapeHtml(PARTICIPANTS[last.sender]?.name || last.sender)}:</span> ${escapeHtml(previewText)}`
        : "No messages yet";
      const time = last?.timestamp ? formatTime(last.timestamp) : "";
      thread.innerHTML = `
        <span class="wa-row-avatar small-avatar">${escapeHtml(initials(room.name))}</span>
        <span class="wa-row-content">
          <span class="wa-row-top">
            <span class="wa-row-name">${escapeHtml(room.name)}</span>
            ${time ? `<span class="wa-row-time ${room.is_running ? "is-live" : ""}">${escapeHtml(time)}</span>` : ""}
          </span>
          <span class="wa-row-bottom">
            <span class="wa-row-sub">${previewHtml}</span>
            ${room.is_running ? '<span class="thread-running" title="Agents replying"></span>' : ""}
          </span>
        </span>
      `;
      thread.addEventListener("click", () => {
        if (room.project_id) {
          state.activeFolderId = room.project_id;
          state.selectedProjectId = room.project_id;
        }
        connectRoom(room.id);
        closeMobileSidebar();
        closeMobileRight();
      });

      const actions = document.createElement("div");
      actions.className = "wa-row-hover-actions";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "wa-mini-btn";
      renameBtn.title = "Rename group";
      renameBtn.setAttribute("aria-label", `Rename ${room.name}`);
      renameBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>`;
      renameBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openRenameModal(room.id, room.name);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "wa-mini-btn danger";
      delBtn.title = "Delete group";
      delBtn.setAttribute("aria-label", `Delete ${room.name}`);
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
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
  clearPendingAttachments();
  setAttachMenuOpen(false);
  el.noSessionState.classList.add("hidden");
  el.activeChatShell.classList.remove("hidden");
  if (mobileQuery.matches) document.body.classList.add("mobile-in-chat");
  el.emptyFolderState.classList.add("hidden");
  el.composerWrap.classList.remove("hidden");
  el.infoNoRoomNotice.classList.add("hidden");
  el.infoContent.classList.remove("hidden");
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
      syncRoomSummaryInState(state.room.id, {
        name: state.room.name,
        project_id: state.room.project_id,
        project_name: state.room.project_name,
        settings: state.room.settings,
        message_count: state.room.messages.length,
        last_message: state.room.messages.length
          ? state.room.messages[state.room.messages.length - 1]
          : null,
        is_running: state.isRunning,
      });
      renderRoomHeader();
      renderSettings();
      renderSessionProjectOptions();
      renderAllMessages();
      updateRunControls();
    } else if (data.type === "message_delta") {
      if (!state.room) return;
      upsertStreamingBubble(data);
    } else if (data.type === "message_delta_clear") {
      removeStreamingBubble(data.message_id);
    } else if (data.type === "message_added") {
      if (!state.room) return;
      const shouldStick = isNearBottom();
      const msg = data.message;
      let replaceNode = null;
      if (data.client_id && state.optimisticBubbles.has(data.client_id)) {
        replaceNode = state.optimisticBubbles.get(data.client_id);
        state.optimisticBubbles.delete(data.client_id);
      } else if (state.streamingBubbles.has(msg.id)) {
        const entry = state.streamingBubbles.get(msg.id);
        if (entry.rafId) cancelAnimationFrame(entry.rafId);
        replaceNode = entry.row;
        state.streamingBubbles.delete(msg.id);
      }

      if (!state.room.messages.some((m) => m.id === msg.id)) {
        state.room.messages.push(msg);
        appendMessageBubble(msg, shouldStick, { replaceNode });
      } else if (replaceNode) {
        replaceNode.remove();
      }
      renderInChatTypingIndicator();
      syncRoomSummaryInState(state.room.id, {
        message_count: state.room.messages.length,
        last_message: msg,
        is_running: state.isRunning,
      });
    } else if (data.type === "typing_update") {
      state.typing = data.agents || [];
      if (state.typing.length > 0) state.isRunning = true;
      renderTypingSubtitle();
      renderInChatTypingIndicator();
      updateRunControls();
      if (state.room) {
        syncRoomSummaryInState(state.room.id, { is_running: state.isRunning });
      }
    } else if (data.type === "run_finished") {
      state.isRunning = false;
      state.typing = [];
      for (const id of Array.from(state.streamingBubbles.keys())) {
        removeStreamingBubble(id);
      }
      renderTypingSubtitle();
      renderInChatTypingIndicator();
      updateRunControls();
      if (state.room) {
        syncRoomSummaryInState(state.room.id, { is_running: false });
      }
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
      syncRoomSummaryInState(data.room_id, {
        name: data.name,
        ...(data.project_id !== undefined ? { project_id: data.project_id } : {}),
        ...(data.project_name !== undefined ? { project_name: data.project_name } : {}),
        settings: data.settings,
      });
    } else if (data.type === "room_deleted") {
      showToast("This group chat was deleted.", "info");
      loadRooms();
    } else if (data.type === "error") {
      state.isRunning = false;
      state.typing = [];
      for (const row of state.optimisticBubbles.values()) {
        row.remove();
      }
      state.optimisticBubbles.clear();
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
    updateRailBadge();
    renderProjectList();
    renderLandingFolders();
    renderHistoryList();
  } catch {
    // Non-fatal background refresh
  }
}

function renderRoomHeader() {
  if (!state.room) return;
  const s = state.room.settings;
  const init = initials(state.room.name);
  el.roomAvatar.textContent = init;
  el.roomTitle.textContent = state.room.name;
  el.infoGroupAvatar.textContent = init;
  el.infoGroupName.textContent = state.room.name;
  el.infoGroupMeta.textContent = `Group · 4 participants · ${
    s.execution_mode === "parallel" ? "Parallel" : "Sequential"
  } · ${s.max_followup_rounds} hop${s.max_followup_rounds === 1 ? "" : "s"}`;

  const projectName = state.room.project_name || "Unassigned project";
  el.roomProjectContext.textContent = `${projectName} · ${s.workspace_path}`;

  el.headerPermPill.classList.remove("hidden");
  el.headerPermPill.classList.toggle("badge-readonly", Boolean(s.read_only));
  el.headerPermText.textContent = s.read_only ? "Read Only" : "Read & Write";
  el.discussBtn.classList.remove("hidden");
  renderTypingSubtitle();
}

function syncPresenceIndicators() {
  const typingSet = new Set(state.typing || []);
  document.querySelectorAll(".wa-member-row[data-agent]").forEach((row) => {
    const isTyping = typingSet.has(row.dataset.agent);
    row.classList.toggle("is-typing", isTyping);
    const status = row.querySelector(".wa-member-status");
    if (status) status.textContent = isTyping ? "typing..." : "Online";
  });
}

function renderTypingSubtitle() {
  syncPresenceIndicators();
  if (!state.room) return;
  if (!state.typing.length) {
    el.typingSubtitle.textContent = "Antigravity, Codex, OpenCode, You";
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
  el.roomProjectName.textContent = state.room.project_name || "Unassigned";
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
  el.headerPermPill.disabled = true;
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
    showToast(readOnly ? "Read Only mode enabled" : "Read & Write mode enabled", "success", 2200);
  } catch (err) {
    showToast(err.message || "Could not update file permissions.", "error");
  } finally {
    el.headerPermPill.disabled = false;
    updateRunControls();
  }
}

function updateRunControls() {
  const noRoom = !state.currentRoomId;
  const wsReady = Boolean(state.ws && state.ws.readyState === WebSocket.OPEN);
  const uploading = state.pendingAttachments.some((a) => a.uploading);
  const hasPayload =
    el.messageInput.value.trim().length > 0 ||
    state.pendingAttachments.some((a) => !a.uploading && a.attachment);
  el.sendBtn.disabled = state.isRunning || noRoom || !wsReady || uploading;
  el.discussBtn.disabled = state.isRunning || noRoom || !wsReady;
  el.stopBtn.classList.toggle("hidden", !state.isRunning);
  el.readOnlyModeBtn.disabled = state.isRunning || noRoom;
  el.readWriteModeBtn.disabled = state.isRunning || noRoom;
  el.headerPermPill.disabled = state.isRunning || noRoom;
  el.saveSettingsBtn.disabled = noRoom;
  el.resetSessionsBtn.disabled = noRoom;
  el.clearChatBtn.disabled = noRoom;
  el.deleteRoomBtn.disabled = noRoom;
  el.sendBtn.classList.toggle("has-text", hasPayload && !uploading);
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

function scrollMessagesToBottom() {
  const scroll = () => {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
    updateScrollBottomBtn();
  };
  scroll();
  requestAnimationFrame(() => {
    scroll();
    requestAnimationFrame(scroll);
  });
}

function renderAllMessages() {
  clearStreamingAndOptimistic();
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
  scrollMessagesToBottom();
}

function appendMessageBubble(msg, scrollToBottom, options = {}) {
  const { replaceNode = null, isPending = false } = options;
  if (el.emptyState.parentNode === el.messagesContainer) {
    el.emptyState.remove();
  }

  let dateChanged = false;
  const dKey = dateKeyFor(msg.timestamp);
  if (!replaceNode && dKey && dKey !== state.lastRenderedDateKey) {
    state.lastRenderedDateKey = dKey;
    state.lastRenderedSender = null;
    dateChanged = true;
    const divider = document.createElement("div");
    divider.className = "date-divider";
    divider.innerHTML = `<span>${escapeHtml(formatDateLabel(msg.timestamp))}</span>`;
    el.messagesContainer.appendChild(divider);
  }

  const isContinuation = replaceNode
    ? replaceNode.classList.contains("is-continuation")
    : !dateChanged && state.lastRenderedSender === msg.sender && !msg.reply_to_id;
  if (!isPending) {
    state.lastRenderedSender = msg.sender;
  }

  const isUser = msg.sender === "user";
  const meta = PARTICIPANTS[msg.sender] || {
    name: msg.sender,
    handle: `@${msg.sender}`,
    short: initials(msg.sender),
    color: "#94a3b8",
  };
  const row = document.createElement("div");
  row.className = `msg-row ${isUser ? "from-user" : "from-agent"} ${
    isContinuation ? "is-continuation" : "is-group-start"
  }`;
  row.dataset.msgId = msg.id;
  row.dataset.sender = msg.sender;

  const { html, codeBlocks } = renderMarkdown(msg.text || "");

  let attachmentsHtml = "";
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  if (atts.length) {
    const images = atts.filter((a) => a.is_image);
    const docs = atts.filter((a) => !a.is_image);
    const parts = [];
    if (images.length) {
      const imgs = images
        .map(
          (img) => `
            <button type="button" class="msg-image-btn" data-lightbox-url="${escapeHtml(img.url)}" data-lightbox-name="${escapeHtml(img.name)}" title="${escapeHtml(img.name)}">
              <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.name)}" loading="lazy" />
            </button>
          `
        )
        .join("");
      parts.push(`<div class="msg-image-grid">${imgs}</div>`);
    }
    for (const doc of docs) {
      parts.push(`
        <a class="msg-doc-card" href="${escapeHtml(doc.url)}" download="${escapeHtml(doc.name)}" title="Download ${escapeHtml(doc.name)}">
          <span class="msg-doc-icon">${escapeHtml(fileExtBadge(doc.name))}</span>
          <span class="msg-doc-info">
            <span class="msg-doc-name">${escapeHtml(doc.name)}</span>
            <span class="msg-doc-meta">${escapeHtml(formatFileSize(doc.size))}</span>
          </span>
          <span class="msg-doc-dl" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
          </span>
        </a>
      `);
    }
    attachmentsHtml = `<div class="msg-attachments">${parts.join("")}</div>`;
  }

  let quoteHtml = "";
  if (msg.reply_to_id && state.room) {
    const quoted = state.room.messages.find((m) => m.id === msg.reply_to_id);
    if (quoted) {
      const qMeta = PARTICIPANTS[quoted.sender] || { name: quoted.sender, color: "#00a884" };
      const qPreview =
        quoted.text ||
        (quoted.attachments && quoted.attachments.length
          ? quoted.attachments.map((a) => a.name).join(", ")
          : "");
      quoteHtml = `
        <div class="quote-box" data-jump-id="${escapeHtml(quoted.id)}" style="border-left-color:${qMeta.color}">
          <div class="quote-sender" style="color:${qMeta.color}">${escapeHtml(qMeta.name)}</div>
          <div class="quote-snippet">${escapeHtml(qPreview)}</div>
        </div>
      `;
    }
  }

  const roundLabel =
    msg.round_index > 0 ? `<span class="round-pill">follow-up #${msg.round_index}</span>` : "";

  const ticksHtml = isUser
    ? isPending
      ? `<span class="msg-ticks is-pending" title="Sending"><svg viewBox="0 0 12 12" width="11" height="10" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 6.5l3 3L10.5 2"/></svg></span>`
      : `<span class="msg-ticks" title="Delivered"><svg viewBox="0 0 18 12" width="15" height="10" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6.5l3.2 3.2L10.5 2"/><path d="M6.5 6.5l3.2 3.2L16 2"/></svg></span>`
    : "";

  const avatarHtml = isUser
    ? ""
    : isContinuation
      ? `<div class="msg-avatar-spacer" aria-hidden="true"></div>`
      : `<div class="msg-avatar" style="color:${meta.color};background:${meta.color}24">${escapeHtml(meta.short || initials(meta.name))}</div>`;

  // Authentic curved WhatsApp speech-bubble tail on the first message of each group
  const tailHtml = isContinuation
    ? ""
    : isUser
      ? `<svg class="bubble-tail" viewBox="0 0 8 13" aria-hidden="true"><path fill="currentColor" d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z"></path></svg>`
      : `<svg class="bubble-tail" viewBox="0 0 8 13" aria-hidden="true"><path fill="currentColor" d="M1.533 3.568L8 12.193V1H2.812C1.042 1 .474 2.156 1.533 3.568z"></path></svg>`;

  // In WhatsApp group chats, incoming bubbles show Sender + ~@handle; outgoing green bubbles skip sender header
  const headerHtml =
    isUser || isContinuation
      ? ""
      : `<div class="bubble-header">
          <span class="sender-name" style="color:${meta.color}">${escapeHtml(meta.name)}</span>
          ${meta.handle ? `<span class="sender-handle">~ ${escapeHtml(meta.handle)}</span>` : ""}
        </div>`;

  row.innerHTML = `
    ${avatarHtml}
    <div class="bubble ${msg.is_error ? "is-error" : ""}">
      ${tailHtml}
      <div class="bubble-actions">
        <button type="button" class="bubble-action-btn copy-msg-btn" title="Copy message">Copy</button>
        <button type="button" class="bubble-action-btn reply-btn" title="Reply">Reply</button>
      </div>
      ${headerHtml}
      ${quoteHtml}
      ${attachmentsHtml}
      ${msg.text ? `<div class="bubble-body">${html}</div>` : ""}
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
      btn.textContent = "Copied";
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1200);
    } else {
      showToast("Could not copy message.", "error");
    }
  });

  row.querySelectorAll(".msg-image-btn").forEach((btn) => {
    btn.addEventListener("click", () =>
      openImageLightbox(btn.dataset.lightboxUrl, btn.dataset.lightboxName)
    );
    const img = btn.querySelector("img");
    if (img) {
      img.addEventListener("load", () => {
        if (isNearBottom()) {
          el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
          updateScrollBottomBtn();
        }
      });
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
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1200);
      } else {
        showToast("Could not copy code.", "error");
      }
    });
  });

  if (replaceNode && replaceNode.parentNode === el.messagesContainer) {
    el.messagesContainer.replaceChild(row, replaceNode);
  } else {
    const typingRow = document.getElementById("typingIndicator");
    if (typingRow && typingRow.parentNode === el.messagesContainer) {
      el.messagesContainer.insertBefore(row, typingRow);
    } else {
      el.messagesContainer.appendChild(row);
    }
  }

  if (scrollToBottom) {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  }
  updateScrollBottomBtn();
  return row;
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
  const meta = PARTICIPANTS[msg.sender] || { name: msg.sender, color: "#00a884" };
  el.replyBannerBar.style.background = meta.color;
  el.replyBannerSender.style.color = meta.color;
  el.replyBannerSender.textContent = meta.name;
  el.replyBannerText.textContent =
    msg.text ||
    (msg.attachments && msg.attachments.length
      ? msg.attachments.map((a) => a.name).join(", ")
      : "");
  el.replyBanner.classList.remove("hidden");
  el.messageInput.focus();
}

function clearReplyTarget() {
  state.replyToId = null;
  el.replyBanner.classList.add("hidden");
}

function sendMessage() {
  const text = el.messageInput.value.trim();
  const stillUploading = state.pendingAttachments.some((a) => a.uploading);
  if (stillUploading) {
    showToast("Wait for attachments to finish uploading.", "info");
    return;
  }
  const readyAttachments = state.pendingAttachments
    .filter((a) => a.attachment)
    .map((a) => a.attachment);
  if ((!text && !readyAttachments.length) || state.isRunning) return;
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    showToast("Connection is not ready yet.", "error");
    return;
  }
  const clientId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const replyToId = state.replyToId;
  const optimisticMsg = {
    id: clientId,
    sender: "user",
    text,
    timestamp: new Date().toISOString(),
    reply_to_id: replyToId,
    attachments: readyAttachments,
    round_index: 0,
    is_error: false,
  };
  const optimisticRow = appendMessageBubble(optimisticMsg, true, { isPending: true });
  state.optimisticBubbles.set(clientId, optimisticRow);

  state.isRunning = true;
  state.ws.send(
    JSON.stringify({
      type: "send_message",
      client_id: clientId,
      text,
      reply_to_id: replyToId,
      attachments: readyAttachments,
    })
  );
  el.messageInput.value = "";
  el.messageInput.style.height = "auto";
  clearReplyTarget();
  clearPendingAttachments();
  setAttachMenuOpen(false);
  hideMentionPopup();
  updateRunControls();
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
  closeMobileRight();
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
    div.innerHTML = `<span style="color:${item.color};font-weight:600">${item.handle}</span><span style="color:var(--wa-text-sec)">${item.label}</span>`;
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
  el.messageInput.dispatchEvent(new Event("input"));
  el.messageInput.focus();
}

// ============ Modals ============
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
    showToast(`Deleted "${room.name}"`, "info");
    const wasCurrent = state.currentRoomId === room.id;
    const folderId = room.project_id || state.activeFolderId;
    state.rooms = await api("/api/rooms");
    updateRailBadge();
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
    showToast(err.message || "Could not delete group.", "error");
  }
}

// ============ Event Listeners ============
el.railFoldersBtn.addEventListener("click", () => setLeftSettingsOpen(false));
el.railSettingsBtn.addEventListener("click", () => {
  const isOpen = !el.leftSettingsView.classList.contains("hidden");
  setLeftSettingsOpen(!isOpen);
});
el.leftSettingsBtn.addEventListener("click", () => setLeftSettingsOpen(true));
el.closeLeftSettingsBtn.addEventListener("click", () => setLeftSettingsOpen(false));

el.railHomeBtn.addEventListener("click", () => {
  setLeftSettingsOpen(false);
  showNoSessionSelected();
  closeMobileSidebar();
});

el.folderSearchInput.addEventListener("input", () => {
  state.folderQuery = el.folderSearchInput.value;
  renderProjectList();
});

el.folderSearchClear.addEventListener("click", () => {
  el.folderSearchInput.value = "";
  state.folderQuery = "";
  renderProjectList();
  el.folderSearchInput.focus();
});

document.querySelectorAll("[data-folder-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.folderFilter = btn.dataset.folderFilter;
    document.querySelectorAll("[data-folder-filter]").forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    renderProjectList();
  });
});

document.querySelectorAll(".wa-mention-chip[data-mention], .clickable-member[data-mention]").forEach((btn) => {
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

el.attachBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const isOpen = el.attachMenu.classList.contains("hidden");
  setAttachMenuOpen(isOpen);
});

el.attachImageOption.addEventListener("click", () => {
  setAttachMenuOpen(false);
  el.imageFileInput.value = "";
  el.imageFileInput.click();
});

el.attachFileOption.addEventListener("click", () => {
  setAttachMenuOpen(false);
  el.docFileInput.value = "";
  el.docFileInput.click();
});

el.imageFileInput.addEventListener("change", () => handleFilesSelected(el.imageFileInput.files));
el.docFileInput.addEventListener("change", () => handleFilesSelected(el.docFileInput.files));

document.addEventListener("click", (e) => {
  if (!el.attachMenu.classList.contains("hidden")) {
    if (!el.attachMenu.contains(e.target) && !el.attachBtn.contains(e.target)) {
      setAttachMenuOpen(false);
    }
  }
});

// Paste images/files directly into the WhatsApp composer
el.messageInput.addEventListener("paste", (e) => {
  const items = Array.from(e.clipboardData?.items || []);
  const files = items
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter(Boolean);
  if (files.length) {
    e.preventDefault();
    handleFilesSelected(files);
  }
});

// Drag & drop files/images anywhere on the open chat
el.activeChatShell.addEventListener("dragenter", (e) => {
  if (!state.currentRoomId || !e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  state.dragDepth += 1;
  el.chatDropOverlay.classList.remove("hidden");
});

el.activeChatShell.addEventListener("dragover", (e) => {
  if (!state.currentRoomId || !e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
});

el.activeChatShell.addEventListener("dragleave", (e) => {
  if (!state.currentRoomId) return;
  e.preventDefault();
  state.dragDepth = Math.max(0, state.dragDepth - 1);
  if (state.dragDepth === 0) {
    el.chatDropOverlay.classList.add("hidden");
  }
});

el.activeChatShell.addEventListener("drop", (e) => {
  if (!state.currentRoomId) return;
  e.preventDefault();
  state.dragDepth = 0;
  el.chatDropOverlay.classList.add("hidden");
  if (e.dataTransfer?.files?.length) {
    handleFilesSelected(e.dataTransfer.files);
  }
});

el.lightboxCloseBtn.addEventListener("click", closeImageLightbox);
el.imageLightbox.addEventListener("click", (e) => {
  if (e.target === el.imageLightbox || e.target.classList.contains("wa-lightbox-stage")) {
    closeImageLightbox();
  }
});

el.mentionToggleBtn.addEventListener("click", () => {
  const open = el.composerMentionBar.classList.toggle("hidden") === false;
  el.mentionToggleBtn.setAttribute("aria-expanded", String(open));
});

el.headerPermPill.addEventListener("click", () => {
  if (!state.room) return;
  setPermissionMode(!state.room.settings.read_only);
});

el.chatHeaderProfileBtn.addEventListener("click", () => {
  if (!state.currentRoomId) return;
  const openOnInfo = isRightDrawerVisible() && state.rightTab === "info";
  setRightDrawerVisible(!openOnInfo, "info");
});

el.historyToggle.addEventListener("click", () => {
  const openOnChats = isRightDrawerVisible() && state.rightTab === "chats";
  setRightDrawerVisible(!openOnChats, "chats");
});

el.groupInfoToggle.addEventListener("click", () => {
  const openOnInfo = isRightDrawerVisible() && state.rightTab === "info";
  setRightDrawerVisible(!openOnInfo, "info");
});

el.rightDrawerCloseBtn.addEventListener("click", () => setRightDrawerVisible(false));
el.tabChatsBtn.addEventListener("click", () => setRightTab("chats"));
el.tabInfoBtn.addEventListener("click", () => setRightTab("info"));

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
  el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 140)}px`;
  updateRunControls();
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
        ? "Global access enabled across all rooms"
        : "Global defaults switched to scoped / read-only",
      "success"
    );
  } catch (err) {
    el.globalAccessCheckbox.checked = !enabled;
    showToast(err.message || "Could not update global settings.", "error");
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
    showToast("Session settings saved", "success", 2200);
  } catch (err) {
    showToast(err.message || "Could not save settings.", "error");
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
    showToast("Agent CLI sessions reset", "success");
  } catch (err) {
    showToast(err.message || "Could not reset sessions.", "error");
  }
});

el.clearChatBtn.addEventListener("click", async () => {
  if (!state.currentRoomId) return;
  if (!confirm("Clear all messages in this group chat?")) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(state.currentRoomId)}/clear-messages`, {
      method: "POST",
    });
    showToast("Chat cleared", "info");
  } catch (err) {
    showToast(err.message || "Could not clear chat.", "error");
  }
});

el.deleteRoomBtn.addEventListener("click", () => {
  if (!state.room) return;
  deleteRoom(state.room);
});

el.newRoomBtn.addEventListener("click", () => openNewRoomModal());
el.landingNewRoomBtn.addEventListener("click", () => openNewRoomModal());
el.emptyFolderNewSessionBtn.addEventListener("click", () => openNewRoomModal(state.activeFolderId));
el.historyNewSessionBtn.addEventListener("click", () => openNewRoomModal(state.activeFolderId));
el.addProjectBtn.addEventListener("click", () => openNewProjectModal());
el.landingAddFolderBtn.addEventListener("click", () => openNewProjectModal());
el.landingOpenFoldersBtn.addEventListener("click", () => {
  closeMobileRight();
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
    showModalError(el.newRoomError, "Please enter a group name.");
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
    if (!overlayRightQuery.matches) setRightDrawerVisible(true, "chats");
    closeMobileSidebar();
    showToast(`Created "${created.name}"`, "success", 2200);
  } catch (err) {
    showModalError(el.newRoomError, err.message || "Could not create group.");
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
    showToast(`Added folder "${created.name}"`, "success", 2200);
  } catch (err) {
    showModalError(el.newProjectError, err.message || "Could not add folder. Check the path.");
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
    showModalError(el.renameRoomError, "Please enter a group name.");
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
    showToast(`Renamed to "${nextName}"`, "success", 2200);
  } catch (err) {
    showModalError(el.renameRoomError, err.message || "Could not rename group.");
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

function closeMobileRight() {
  document.body.classList.remove("right-open");
}

el.sidebarToggle.addEventListener("click", () => {
  closeMobileRight();
  if (mobileQuery.matches && document.body.classList.contains("mobile-in-chat")) {
    document.body.classList.remove("mobile-in-chat");
    closeMobileSidebar();
    return;
  }
  document.body.classList.toggle("sidebar-open");
});

el.sidebarOverlay.addEventListener("click", closeMobileSidebar);
el.rightOverlay.addEventListener("click", closeMobileRight);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeImageLightbox();
    setAttachMenuOpen(false);
    closeAllModals();
    closeMobileSidebar();
    closeMobileRight();
  }
});

const handleViewportChange = () => {
  closeMobileSidebar();
  closeMobileRight();
  if (!mobileQuery.matches) {
    document.body.classList.remove("mobile-in-chat");
  } else if (state.activeFolderId || state.currentRoomId) {
    document.body.classList.add("mobile-in-chat");
  }
  syncRightToggleState();
};

mobileQuery.addEventListener?.("change", handleViewportChange);
overlayRightQuery.addEventListener?.("change", handleViewportChange);

syncRightToggleState();
loadRooms();
