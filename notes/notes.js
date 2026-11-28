(() => {
  "use strict";

  const LOCAL_PREFIX = "mp-note-fallback-v2:";
  const INDEX_KEY = "mp-notes-index-v1";
  const ACCESS_KEY = "mp-notes-key-v1";
  const DEFAULT_NOTE = "rascunho";
  const MAX_LENGTH = 100000;

  const routeForm = document.getElementById("noteRouteForm");
  const noteName = document.getElementById("noteName");
  const noteBody = document.getElementById("noteBody");
  const noteHistory = document.getElementById("noteHistory");
  const saveStatus = document.getElementById("saveStatus");
  const saveState = document.getElementById("saveState");
  const characterCount = document.getElementById("characterCount");
  const storageMode = document.getElementById("storageMode");
  const newNote = document.getElementById("newNote");
  const copyAddress = document.getElementById("copyAddress");
  const clearNote = document.getElementById("clearNote");

  const noteLock = document.getElementById("noteLock");
  const noteKey = document.getElementById("noteKey");

  if (!routeForm || !noteName || !noteBody) return;

  let saveTimer = 0;

  function slugify(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || DEFAULT_NOTE;
  }

  function activeSlug() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    return slugify(parts[0] === "notes" ? parts[1] : DEFAULT_NOTE);
  }

  function canonicalPath(slug) {
    return "/notes/" + encodeURIComponent(slug);
  }

  function apiPath(slug) {
    return "/api/notes/" + encodeURIComponent(slug);
  }

  function localKey(slug) {
    return LOCAL_PREFIX + slug;
  }

  function setStatus(text, state = "saved") {
    if (saveStatus) saveStatus.textContent = text;
    if (saveState) saveState.dataset.state = state;
  }

  function setMode(mode) {
    if (storageMode) {
      storageMode.textContent =
        mode === "cloud"
          ? "nuvem · Cloudflare D1"
          : "fallback local · sincroniza depois";
    }
  }

  function updateCount() {
    const size = noteBody.value.length;
    if (characterCount) {
      characterCount.textContent =
        size === 1 ? "1 caractere" : `${size} caracteres`;
    }
  }

  function readIndex() {
    try {
      const parsed = JSON.parse(localStorage.getItem(INDEX_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    }
    catch {
      return [];
    }
  }

  function remember(slug) {
    try {
      const next = [
        { slug, updatedAt: Date.now() },
        ...readIndex().filter(item => item?.slug !== slug)
      ].slice(0, 18);

      localStorage.setItem(INDEX_KEY, JSON.stringify(next));
      renderHistory(next);
    }
    catch {
      // histórico local é opcional
    }
  }

  function renderHistory(index = readIndex()) {
    if (!noteHistory) return;
    noteHistory.replaceChildren();

    index.forEach(item => {
      if (!item?.slug) return;
      const option = document.createElement("option");
      option.value = item.slug;
      noteHistory.appendChild(option);
    });
  }

  function readFallback(slug) {
    try {
      const raw = localStorage.getItem(localKey(slug));
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.content !== "string") return null;

      return {
        content: parsed.content,
        updatedAt: Number(parsed.updatedAt) || 0
      };
    }
    catch {
      return null;
    }
  }

  function writeFallback(slug, content) {
    try {
      localStorage.setItem(
        localKey(slug),
        JSON.stringify({
          content,
          updatedAt: Date.now()
        })
      );
      return true;
    }
    catch {
      return false;
    }
  }

  function clearFallback(slug) {
    try {
      localStorage.removeItem(localKey(slug));
    }
    catch {
      // sem ação
    }
  }

  function readAccessKey() {
    try {
      return localStorage.getItem(ACCESS_KEY) || "";
    }
    catch {
      return "";
    }
  }

  function writeAccessKey(value) {
    try {
      if (value) localStorage.setItem(ACCESS_KEY, value);
      else localStorage.removeItem(ACCESS_KEY);
    }
    catch {
      // sem armazenamento: a senha vale só nesta aba
    }
    sessionKey = value;
  }

  let sessionKey = readAccessKey();

  function authHeaders(headers = {}) {
    return sessionKey ? { ...headers, "X-Notes-Key": sessionKey } : headers;
  }

  function showLock() {
    window.clearTimeout(saveTimer);
    noteBody.disabled = true;
    if (noteLock) noteLock.hidden = false;
    setStatus("bloqueado", "local");
    window.requestAnimationFrame(() => noteKey?.focus());
  }

  async function loadCloud(slug) {
    const response = await fetch(apiPath(slug), {
      method: "GET",
      headers: authHeaders({ "Accept": "application/json" }),
      cache: "no-store"
    });

    if (response.status === 404) {
      return { content: "", updatedAt: 0, isNew: true };
    }

    if (!response.ok) {
      const error = new Error("cloud unavailable");
      error.status = response.status;
      throw error;
    }

    const payload = await response.json();
    return {
      content: typeof payload.content === "string" ? payload.content : "",
      updatedAt: Date.parse(payload.updatedAt || "") || 0,
      isNew: false
    };
  }

  async function saveCloud(slug, content) {
    const response = await fetch(apiPath(slug), {
      method: "PUT",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ content })
    });

    if (!response.ok) {
      const error = new Error("cloud save failed");
      error.status = response.status;
      throw error;
    }

    return response.json();
  }

  async function syncCurrentNote() {
    const slug = activeSlug();
    const content = noteBody.value.slice(0, MAX_LENGTH);

    if (content !== noteBody.value) {
      noteBody.value = content;
      updateCount();
    }

    try {
      await saveCloud(slug, content);
      clearFallback(slug);
      setMode("cloud");
      setStatus("salvo");
      remember(slug);
      return true;
    }
    catch (error) {
      if (error?.status === 401) {
        writeFallback(slug, content);
        showLock();
        return false;
      }
      writeFallback(slug, content);
      setMode("local");
      setStatus("salvo local", "local");
      remember(slug);
      return false;
    }
  }

  async function loadNote() {
    const slug = activeSlug();
    const pending = readFallback(slug);

    if (window.location.pathname !== canonicalPath(slug)) {
      window.history.replaceState(null, "", canonicalPath(slug));
    }

    noteName.value = slug;
    renderHistory();
    setStatus("carregando", "loading");
    noteBody.disabled = true;
    if (noteLock) noteLock.hidden = true;

    try {
      const cloud = await loadCloud(slug);
      const localIsNewer = pending && pending.updatedAt > cloud.updatedAt;

      if (localIsNewer) {
        noteBody.value = pending.content;
        setMode("cloud");
        setStatus("sincronizando", "saving");
      }
      else {
        noteBody.value = cloud.content;
        clearFallback(slug);
        setMode("cloud");
        setStatus(cloud.isNew ? "nova nota" : "salvo");
      }

      noteBody.disabled = false;
      updateCount();
      remember(slug);

      if (localIsNewer) {
        await syncCurrentNote();
      }
    }
    catch (error) {
      if (error?.status === 401) {
        noteBody.value = "";
        updateCount();
        showLock();
        return;
      }
      noteBody.value = pending?.content || "";
      noteBody.disabled = false;
      setMode("local");
      setStatus("modo local", "local");
      updateCount();
      remember(slug);
    }

    document.title = `${slug} · Notes · Miguel Pita`;

    window.requestAnimationFrame(() => {
      if (!noteBody.value) noteBody.focus();
    });
  }

  function scheduleSave() {
    const slug = activeSlug();
    const content = noteBody.value.slice(0, MAX_LENGTH);

    writeFallback(slug, content);
    window.clearTimeout(saveTimer);
    setStatus("salvando", "saving");
    saveTimer = window.setTimeout(syncCurrentNote, 420);
  }

  async function openNamedNote(rawName) {
    window.clearTimeout(saveTimer);
    await syncCurrentNote();

    const slug = slugify(rawName);
    window.location.assign(canonicalPath(slug));
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }

  noteLock?.addEventListener("submit", event => {
    event.preventDefault();
    writeAccessKey(noteKey?.value || "");
    if (noteKey) noteKey.value = "";
    loadNote();
  });

  routeForm.addEventListener("submit", event => {
    event.preventDefault();
    openNamedNote(noteName.value);
  });

  noteBody.addEventListener("input", () => {
    updateCount();
    scheduleSave();
  });

  noteBody.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      window.clearTimeout(saveTimer);
      syncCurrentNote();
    }
  });

  newNote?.addEventListener("click", () => {
    const stamp = new Date()
      .toISOString()
      .slice(0, 16)
      .replace("T", "-")
      .replace(":", "");

    openNamedNote(`nota-${stamp}`);
  });

  copyAddress?.addEventListener("click", async () => {
    const original = copyAddress.textContent;

    try {
      await copyText(window.location.href);
      copyAddress.textContent = "copiado";
    }
    catch {
      copyAddress.textContent = "erro";
    }

    window.setTimeout(() => {
      copyAddress.textContent = original;
    }, 1400);
  });

  clearNote?.addEventListener("click", () => {
    if (!noteBody.value) return;

    const confirmed = window.confirm("Limpar todo o conteúdo desta nota?");
    if (!confirmed) return;

    noteBody.value = "";
    updateCount();
    scheduleSave();
    noteBody.focus();
  });

  loadNote();
})();
