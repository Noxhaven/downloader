
const DB_NAME = "private-library-db";
const DB_VERSION = 1;
const STORE = "items";

let db;
let objectUrls = new Map();

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txStore(mode = "readonly") {
  return db.transaction(STORE, mode).objectStore(STORE);
}

async function getAllItems() {
  return await reqToPromise(txStore().getAll());
}
async function getItem(id) {
  return await reqToPromise(txStore().get(id));
}
async function putItem(item) {
  return await reqToPromise(txStore("readwrite").put(item));
}
async function deleteItem(id) {
  return await reqToPromise(txStore("readwrite").delete(id));
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}
function fmtBytes(bytes=0) {
  const units = ["B","KB","MB","GB"];
  let n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) n = 0;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
function escapeHtml(s="") {
  return String(s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function safeHttpUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}
function linkAnchorHtml(url) {
  const href = safeHttpUrl(url);
  if (!href) return "";
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">Open link</a>`;
}
function clampRating(value) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 5);
}
function ratingStars(rating) {
  const n = clampRating(rating);
  return n ? "★".repeat(n) : "";
}
function isStoredBlob(value) {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

async function requestPersistentStorage() {
  const el = document.querySelector("#storageStatus");
  try {
    if (navigator.storage?.persist) {
      const persisted = await navigator.storage.persist();
      const estimate = await navigator.storage.estimate();
      const used = fmtBytes(estimate.usage || 0);
      const quota = fmtBytes(estimate.quota || 0);
      el.textContent = `${persisted ? "Persistent storage requested ✓" : "Standard local storage"} • ${used} used of ~${quota}`;
    } else {
      el.textContent = "Local storage ready.";
    }
  } catch {
    el.textContent = "Local storage ready.";
  }
}

const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
const VIDEO_EXT_MIME = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  ogv: "video/ogg",
  ogg: "video/ogg",
  "3gp": "video/3gpp",
  "3g2": "video/3gpp2"
};

function videoImportDecision(file) {
  if (!file || typeof file !== "object") return { accept: false, reason: "not-video" };
  const type = String(file.type || "");
  const ext = (String(file.name || "").match(/\.([a-z0-9]+)$/i) || [])[1];
  const extMime = ext ? VIDEO_EXT_MIME[ext.toLowerCase()] || "" : "";
  const mimeOk = type.startsWith("video/");
  const fallbackOk = (type === "" || type === "application/octet-stream") && extMime;
  if (!mimeOk && !fallbackOk) return { accept: false, reason: "not-video" };
  const size = Number(file.size);
  if (!Number.isFinite(size) || size < 0 || size > MAX_VIDEO_BYTES) {
    return { accept: false, reason: "too-large" };
  }
  return { accept: true, mime: mimeOk ? type : extMime };
}

async function importVideos(files) {
  for (const file of files) {
    const decision = videoImportDecision(file);
    if (!decision.accept) {
      if (decision.reason === "too-large") {
        alert(`${file.name || "That file"} is larger than 2 GB and was not imported. iPhone browser storage may not handle it reliably.`);
      }
      continue;
    }
    const item = {
      id: uid(),
      type: "video",
      title: file.name.replace(/\.[^.]+$/, ""),
      originalName: file.name,
      mime: decision.mime,
      size: file.size,
      createdAt: Date.now(),
      tags: [],
      notes: "",
      rating: 0,
      favourite: false,
      blob: file
    };
    try {
      await putItem(item);
    } catch (err) {
      console.error(err);
      alert(`Could not store ${file.name}. Your PWA may be out of available storage.`);
      break;
    }
  }
  await render();
  await requestPersistentStorage();
}

function releaseObjectUrls() {
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
}

async function render() {
  releaseObjectUrls();
  const all = (await getAllItems()).sort((a,b) => b.createdAt - a.createdAt);
  const q = document.querySelector("#searchInput").value.trim().toLowerCase();
  const filter = document.querySelector("#filterSelect").value;
  const items = all.filter(item => {
    const hay = [item.title, ...(item.tags||[]), item.notes, item.url].filter(Boolean).join(" ").toLowerCase();
    const searchOk = !q || hay.includes(q);
    const filterOk =
      filter === "all" ||
      (filter === "offline" && item.type === "video") ||
      (filter === "links" && item.type === "link") ||
      (filter === "favourites" && item.favourite);
    return searchOk && filterOk;
  });

  document.querySelector("#emptyState").classList.toggle("hidden", items.length > 0);
  const root = document.querySelector("#library");
  root.innerHTML = "";

  for (const item of items) {
    const card = document.createElement("article");
    card.className = "media-card card";
    let preview = "";
    if (item.type === "video" && isStoredBlob(item.blob)) {
      const url = URL.createObjectURL(item.blob);
      objectUrls.set(item.id, url);
      preview = `<video class="media-preview" src="${url}" controls playsinline preload="metadata"></video>`;
    } else {
      preview = `<div class="link-preview">↗</div>`;
    }
    const tags = (Array.isArray(item.tags) ? item.tags : []).map(t => `<span class="tag">${escapeHtml(t)}</span>`).join("");
    const stars = ratingStars(item.rating);
    const meta = item.type === "video"
      ? `${fmtBytes(item.size)} • ${new Date(item.createdAt).toLocaleDateString()}`
      : `${new Date(item.createdAt).toLocaleDateString()}`;
    const linkBtn = item.type === "link" ? linkAnchorHtml(item.url) : "";
    const exportVideoBtn = item.type === "video"
      ? `<button data-act="save-video" data-id="${escapeHtml(item.id)}">Save copy</button>` : "";

    card.innerHTML = `
      ${preview}
      <div class="media-body">
        <div class="media-head">
          <h3 class="media-title">${escapeHtml(item.title || "Untitled")}</h3>
          <span class="badge">${item.type === "video" ? "OFFLINE" : "LINK"}</span>
        </div>
        <div class="meta">${meta}${stars ? ` • ${stars}` : ""}</div>
        ${tags ? `<div class="tags">${tags}</div>` : ""}
        ${item.notes ? `<p>${escapeHtml(item.notes)}</p>` : ""}
        <div class="card-actions">
          ${linkBtn}
          ${exportVideoBtn}
          <button class="fav ${item.favourite ? "active" : ""}" data-act="fav" data-id="${escapeHtml(item.id)}">${item.favourite ? "★ Favourite" : "☆ Favourite"}</button>
          <button data-act="edit" data-id="${escapeHtml(item.id)}">Edit</button>
          <button class="delete" data-act="delete" data-id="${escapeHtml(item.id)}">Delete</button>
        </div>
      </div>`;
    root.appendChild(card);
  }
}

async function exportMetadata() {
  const items = await getAllItems();
  const clean = items.map(({blob, ...rest}) => ({
    ...rest,
    missingVideoFile: rest.type === "video"
  }));
  const payload = {
    app: "Private Library",
    version: 1,
    exportedAt: new Date().toISOString(),
    note: "Video binaries are intentionally not included. Keep originals separately.",
    items: clean
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `private-library-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importMetadata(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.items)) throw new Error("Invalid backup");
    for (const item of data.items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const restored = {
        ...item,
        id: item.id || uid(),
        createdAt: item.createdAt || Date.now(),
        url: safeHttpUrl(item.url)
      };
      if (restored.type === "video" && !isStoredBlob(restored.blob)) {
        delete restored.blob;
        restored.type = "link";
        restored.url = safeHttpUrl(item.url);
        restored.title = `${restored.title || "Video"} (metadata restored — re-import file)`;
      }
      await putItem(restored);
    }
    await render();
  } catch (e) {
    alert("That JSON file does not look like a Private Library backup.");
  }
}

async function saveVideoCopy(id) {
  const item = await getItem(id);
  if (!isStoredBlob(item?.blob)) return;
  const url = URL.createObjectURL(item.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = item.originalName || `${item.title}.mp4`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function setupPinUI() {
  const lockScreen = document.querySelector("#lockScreen");
  const pinInput = document.querySelector("#pinInput");
  const hasPin = !!localStorage.getItem("privateLibraryPin");
  if (hasPin) lockScreen.classList.remove("hidden");

  document.querySelector("#lockBtn").onclick = () => {
    if (localStorage.getItem("privateLibraryPin")) {
      pinInput.value = "";
      lockScreen.classList.remove("hidden");
    } else {
      setPin();
    }
  };
  document.querySelector("#unlockBtn").onclick = () => {
    if (pinInput.value === localStorage.getItem("privateLibraryPin")) {
      lockScreen.classList.add("hidden");
      pinInput.value = "";
    } else {
      document.querySelector("#lockText").textContent = "Wrong PIN. Try again.";
    }
  };
  document.querySelector("#setupPinBtn").onclick = setPin;
}
function setPin() {
  const next = prompt("Choose a 4–8 digit PIN. Leave blank to remove PIN.");
  if (next === null) return;
  if (next === "") {
    localStorage.removeItem("privateLibraryPin");
    document.querySelector("#lockScreen").classList.add("hidden");
    alert("PIN removed.");
    return;
  }
  if (!/^\d{4,8}$/.test(next)) {
    alert("Use 4–8 digits.");
    return;
  }
  localStorage.setItem("privateLibraryPin", next);
  alert("PIN saved. Note: this is a privacy screen, not strong encryption.");
}

async function main() {
  db = await openDB();
  setupPinUI();
  await requestPersistentStorage();
  await render();

  document.querySelector("#videoInput").addEventListener("change", async e => {
    await importVideos([...e.target.files]);
    e.target.value = "";
  });

  document.querySelector("#searchInput").addEventListener("input", render);
  document.querySelector("#filterSelect").addEventListener("change", render);

  document.querySelector("#addLinkBtn").onclick = () => document.querySelector("#linkDialog").showModal();
  document.querySelector("#saveLinkBtn").onclick = async (e) => {
    e.preventDefault();
    const url = safeHttpUrl(document.querySelector("#linkUrl").value);
    if (!url) {
      alert("Use a full link beginning with http:// or https://.");
      return;
    }
    await putItem({
      id: uid(), type: "link", url,
      title: document.querySelector("#linkTitle").value.trim() || url,
      createdAt: Date.now(), tags: [], notes: "", rating: 0, favourite: false
    });
    document.querySelector("#linkForm").reset();
    document.querySelector("#linkDialog").close();
    await render();
  };

  document.querySelector("#library").addEventListener("click", async e => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const {act, id} = btn.dataset;
    const item = await getItem(id);
    if (!item) return;
    if (act === "fav") {
      item.favourite = !item.favourite;
      await putItem(item);
      await render();
    } else if (act === "delete") {
      if (confirm(`Delete "${item.title}" from this PWA?`)) {
        await deleteItem(id);
        await render();
      }
    } else if (act === "edit") {
      document.querySelector("#editId").value = item.id;
      document.querySelector("#editTitle").value = item.title || "";
      document.querySelector("#editTags").value = (Array.isArray(item.tags) ? item.tags : []).join(", ");
      document.querySelector("#editNotes").value = item.notes || "";
      document.querySelector("#editRating").value = String(clampRating(item.rating));
      document.querySelector("#editDialog").showModal();
    } else if (act === "save-video") {
      await saveVideoCopy(id);
    }
  });

  document.querySelector("#saveEditBtn").onclick = async (e) => {
    e.preventDefault();
    const id = document.querySelector("#editId").value;
    const item = await getItem(id);
    if (!item) return;
    item.title = document.querySelector("#editTitle").value.trim() || "Untitled";
    item.tags = document.querySelector("#editTags").value.split(",").map(s=>s.trim()).filter(Boolean);
    item.notes = document.querySelector("#editNotes").value.trim();
    item.rating = clampRating(document.querySelector("#editRating").value);
    await putItem(item);
    document.querySelector("#editDialog").close();
    await render();
  };

  document.querySelector("#exportBtn").onclick = exportMetadata;
  document.querySelector("#jsonInput").addEventListener("change", async e => {
    if (e.target.files[0]) await importMetadata(e.target.files[0]);
    e.target.value = "";
  });
  document.querySelector("#clearBtn").onclick = async () => {
    if (!confirm("Delete every saved item and offline video from this PWA?")) return;
    await new Promise((resolve,reject) => {
      const req = txStore("readwrite").clear();
      req.onsuccess = resolve; req.onerror = () => reject(req.error);
    });
    await render();
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(console.error);
  }
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    escapeHtml,
    fmtBytes,
    clampRating,
    ratingStars,
    isStoredBlob,
    safeHttpUrl,
    linkAnchorHtml,
    MAX_VIDEO_BYTES,
    videoImportDecision
  };
} else {
  main();
}
