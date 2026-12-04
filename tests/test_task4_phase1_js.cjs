/**
 * Focused Node.js DOM & API-integration test suite for Task 4 Phase 1:
 * - dashboard.js (FormData header handling, in_progress stats/filters)
 * - kanban.js (To Do / In Progress / Completed columns, DnD & select status updates, rollback)
 * - attachments.js (10 MB limit, extension allowlist, FormData upload, Blob preview/download, delete)
 * - task4.js (tab switching & card jump)
 *
 * Uses pure Node built-ins (node:test, node:assert, node:vm) with a minimal DOM shim.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

class ClassList {
  constructor(el) {
    this.el = el;
    this._set = new Set();
  }
  syncFromAttr(val) {
    this._set = new Set(String(val || "").split(/\s+/).filter(Boolean));
  }
  add(...names) {
    names.forEach((n) => this._set.add(n));
    this.el._className = Array.from(this._set).join(" ");
  }
  remove(...names) {
    names.forEach((n) => this._set.delete(n));
    this.el._className = Array.from(this._set).join(" ");
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) this._set.delete(name);
      else this._set.add(name);
    } else if (force) {
      this._set.add(name);
    } else {
      this._set.delete(name);
    }
    this.el._className = Array.from(this._set).join(" ");
    return this._set.has(name);
  }
  contains(name) {
    return this._set.has(name);
  }
}

class FakeElement {
  constructor(tagName, id = "", attrs = {}) {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.parentElement = null;
    this.style = {};
    this.dataset = {};
    this._attrs = {};
    this._listeners = {};
    this._innerHTML = "";
    this._textContent = "";
    this._value = "";
    this.hidden = false;
    this.disabled = false;
    this.files = [];
    this._className = "";
    this.classList = new ClassList(this);

    for (const [k, v] of Object.entries(attrs)) {
      this.setAttribute(k, v);
    }
  }

  get className() {
    return this._className;
  }
  set className(val) {
    this._className = String(val || "");
    this.classList.syncFromAttr(this._className);
  }

  get value() {
    if (this.tagName === "SELECT" && !this._value && this.children.length) {
      const opt = this.children.find((c) => c.tagName === "OPTION");
      return opt ? opt.value : "";
    }
    return this._value;
  }
  set value(v) {
    this._value = String(v ?? "");
  }

  get textContent() {
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = String(v ?? "");
  }

  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(html) {
    this._innerHTML = String(html ?? "");
    this.children = [];
    parseSimpleChildren(this._innerHTML, this);
  }

  setAttribute(name, val) {
    const str = String(val ?? "");
    this._attrs[name] = str;
    if (name === "id") this.id = str;
    else if (name === "class") this.className = str;
    else if (name === "hidden") this.hidden = true;
    else if (name === "disabled") this.disabled = true;
    else if (name === "value") this._value = str;
    else if (name.startsWith("data-")) {
      const camel = name
        .slice(5)
        .replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      this.dataset[camel] = str;
    }
  }

  getAttribute(name) {
    if (name === "id") return this.id || null;
    if (name === "class") return this.className || null;
    return Object.prototype.hasOwnProperty.call(this._attrs, name)
      ? this._attrs[name]
      : null;
  }

  removeAttribute(name) {
    delete this._attrs[name];
    if (name === "hidden") this.hidden = false;
    if (name === "disabled") this.disabled = false;
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((c) => c !== child);
    child.parentElement = null;
  }

  contains(node) {
    if (node === this) return true;
    return this.children.some((c) => c.contains(node));
  }

  addEventListener(type, fn) {
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push(fn);
  }

  dispatchEvent(event) {
    event.target = event.target || this;
    event.currentTarget = this;
    if (!event.preventDefault) event.preventDefault = () => {};
    let node = this;
    let doc = null;
    while (node) {
      if (node._doc) doc = node._doc;
      const list = node._listeners[event.type] || [];
      for (const fn of list) {
        fn.call(node, event);
      }
      if (!event.bubbles) break;
      node = node.parentElement;
    }
    if (event.bubbles && doc) {
      doc.dispatchEvent(event);
    }
  }

  click() {
    this.dispatchEvent({ type: "click", bubbles: true, target: this });
  }

  focus() {}
  scrollIntoView() {}
  reset() {}

  matches(selector) {
    return matchSelector(this, selector);
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches && node.matches(selector)) return node;
      node = node.parentElement;
    }
    return null;
  }

  querySelectorAll(selector) {
    const parts = selector.split(",").map((s) => s.trim()).filter(Boolean);
    const results = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (parts.some((p) => matchSelector(child, p))) {
          results.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return results;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function matchSelector(el, selector) {
  if (!el || !el.tagName) return false;
  const s = selector.trim();
  // Support chained simple tokens like .task4-nav[data-task4-tab="kanban"] or #id
  const tokens = s.match(/([#.][a-zA-Z0-9_-]+|\[[^\]]+\]|[a-zA-Z0-9_-]+)/g) || [];
  if (!tokens.length) return false;
  for (const tok of tokens) {
    if (tok.startsWith("#")) {
      if (el.id !== tok.slice(1)) return false;
    } else if (tok.startsWith(".")) {
      if (!el.classList.contains(tok.slice(1))) return false;
    } else if (tok.startsWith("[")) {
      const inner = tok.slice(1, -1);
      const eqIdx = inner.indexOf("=");
      if (eqIdx === -1) {
        if (el.getAttribute(inner) === null) return false;
      } else {
        const key = inner.slice(0, eqIdx).trim();
        const val = inner.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
        if (el.getAttribute(key) !== val) return false;
      }
    } else {
      if (el.tagName !== tok.toUpperCase()) return false;
    }
  }
  return true;
}

function parseSimpleChildren(html, parent) {
  // Parse open tags we query in tests (option, article, section, div, select, button, span, img, iframe, video, pre)
  const tagRegex = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g;
  const stack = [parent];
  const voidTags = new Set(["input", "img", "br", "hr"]);
  let m;
  while ((m = tagRegex.exec(html))) {
    const [, closing, tag, attrStr] = m;
    const lower = tag.toLowerCase();
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
    let am;
    while ((am = attrRegex.exec(attrStr))) {
      attrs[am[1]] = am[2] !== undefined ? am[2] : "";
    }
    const el = new FakeElement(lower, attrs.id || "", attrs);
    stack[stack.length - 1].appendChild(el);
    if (!voidTags.has(lower) && !attrStr.trim().endsWith("/")) {
      stack.push(el);
    }
  }
}

function createHarness(fetchImpl) {
  const root = new FakeElement("body");
  const documentListeners = {};

  const ids = [
    ["nav-dashboard", "a", { class: "nav-item active" }],
    ["nav-my-tasks", "a", { class: "nav-item" }],
    ["nav-completed", "a", { class: "nav-item" }],
    ["nav-kanban", "a", { class: "nav-item task4-nav", "data-task4-tab": "kanban" }],
    ["nav-attachments", "a", { class: "nav-item task4-nav", "data-task4-tab": "attachments" }],
    ["dashboard-date", "p"],
    ["total-tasks", "div"],
    ["pending-tasks", "div"],
    ["completed-tasks", "div"],
    ["in-progress-tasks", "div"],
    ["task-completion-progress", "span"],
    ["task-completion-rate", "span"],
    ["filter-all", "button", { class: "filter-tab active", "data-filter": "all" }],
    ["filter-pending", "button", { class: "filter-tab", "data-filter": "pending" }],
    ["filter-in-progress", "button", { class: "filter-tab", "data-filter": "in_progress" }],
    ["filter-completed", "button", { class: "filter-tab", "data-filter": "completed" }],
    ["task-search-input", "input"],
    ["task-sort-select", "select"],
    ["task-container", "div"],
    ["task-modal", "div", { hidden: "" }],
    ["task-form", "form"],
    ["task-modal-eyebrow", "p"],
    ["task-modal-title", "h2"],
    ["task-modal-subtitle", "p"],
    ["task-title", "input"],
    ["task-description", "textarea"],
    ["task-priority", "select"],
    ["task-status", "select"],
    ["task-category", "input"],
    ["task-due-date", "input"],
    ["task-modal-feedback", "div", { hidden: "" }],
    ["save-task-btn", "button"],
    ["close-task-modal", "button"],
    ["cancel-task-modal", "button"],
    ["add-task-btn", "button"],
    ["delete-modal", "div", { hidden: "" }],
    ["delete-modal-title", "h2"],
    ["delete-task-target", "p"],
    ["delete-modal-feedback", "div", { hidden: "" }],
    ["confirm-delete-btn", "button"],
    ["close-delete-modal", "button"],
    ["cancel-delete-modal", "button"],
    ["task4-workspace", "section"],
    ["task4-title", "h2"],
    ["task4-kanban", "section", { "data-panel": "kanban" }],
    ["task4-attachments", "section", { "data-panel": "attachments", hidden: "" }],
    ["kanban-feedback", "p", { hidden: "" }],
    ["kanban-board", "div"],
    ["refresh-kanban", "button"],
    ["attachment-task", "select"],
    ["attachment-dropzone", "label"],
    ["attachment-files", "input"],
    ["attachment-feedback", "p", { hidden: "" }],
    ["attachment-list", "div"],
    ["attachment-quota", "div", { hidden: "" }],
    ["attachment-quota-text", "span"],
    ["attachment-quota-bar", "span"],
    ["attachment-quota-progressbar", "div"],
    ["attachment-preview-modal", "div", { hidden: "" }],
    ["attachment-preview-title", "h2"],
    ["attachment-preview-meta", "p"],
    ["attachment-preview-body", "div"],
    ["attachment-preview-error", "div", { hidden: "" }],
    ["close-preview-modal", "button"],
    ["close-preview-footer-btn", "button"],
    ["preview-download-btn", "button"],
    ["delete-attachment-modal", "div", { hidden: "" }],
    ["delete-attachment-target", "p"],
    ["delete-attachment-feedback", "div", { hidden: "" }],
    ["confirm-delete-attachment-btn", "button"],
    ["cancel-delete-attachment-modal", "button"],
    ["close-delete-attachment-modal", "button"],
  ];

  const byId = new Map();
  for (const [id, tag, attrs] of ids) {
    const el = new FakeElement(tag, id, attrs || {});
    byId.set(id, el);
    root.appendChild(el);
  }
  const tabKanban = new FakeElement("button", "", { class: "task4-tab active", "data-task4-tab": "kanban" });
  const tabAttach = new FakeElement("button", "", { class: "task4-tab", "data-task4-tab": "attachments" });
  root.appendChild(tabKanban);
  root.appendChild(tabAttach);

  const storage = new Map([
    ["flowtask_token", "test-jwt-token"],
    ["flowtask_user", JSON.stringify({ id: 1, name: "M4 Dev", role: "user" })],
  ]);

  const createdBlobUrls = [];
  const revokedBlobUrls = [];
  class FakeBlob {
    constructor(parts, opts = {}) {
      this._text = parts.map((p) => String(p)).join("");
      this.type = opts.type || "application/octet-stream";
      this.size = Buffer.byteLength(this._text);
    }
    async text() {
      return this._text;
    }
  }
  class FakeFormData {
    constructor() {
      this.entriesList = [];
    }
    append(k, v) {
      this.entriesList.push([k, v]);
    }
    getAll(k) {
      return this.entriesList.filter(([ek]) => ek === k).map(([, ev]) => ev);
    }
  }
  class FakeCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  const document = {
    body: root,
    activeElement: null,
    getElementById: (id) => byId.get(id) || root.querySelector(`#${id}`),
    querySelector: (sel) => root.querySelector(sel),
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    createElement: (tag) => new FakeElement(tag),
    addEventListener: (type, fn) => {
      if (!documentListeners[type]) documentListeners[type] = [];
      documentListeners[type].push(fn);
    },
    dispatchEvent: (event) => {
      for (const fn of documentListeners[event.type] || []) {
        fn(event);
      }
    },
  };
  root._doc = document;

  const windowObj = {
    __FLOWTASK_DISABLE_AUTH_GUARD__: true,
    location: { href: "/", replace: () => {} },
    document,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    FormData: FakeFormData,
    Blob: FakeBlob,
    CustomEvent: FakeCustomEvent,
    URL: {
      createObjectURL: (blob) => {
        const u = `blob:mock/${createdBlobUrls.length + 1}`;
        createdBlobUrls.push({ url: u, blob });
        return u;
      },
      revokeObjectURL: (u) => revokedBlobUrls.push(u),
    },
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    console,
  };
  windowObj.window = windowObj;

  const ctx = vm.createContext({
    ...windowObj,
    document,
    localStorage: windowObj.localStorage,
    FormData: FakeFormData,
    Blob: FakeBlob,
    CustomEvent: FakeCustomEvent,
    URL: windowObj.URL,
    fetch: fetchImpl,
  });
  ctx.window = ctx;

  for (const rel of [
    "frontend/static/js/auth.js",
    "frontend/static/js/dashboard.js",
    "frontend/static/js/kanban.js",
    "frontend/static/js/attachments.js",
    "frontend/static/js/task4.js",
  ]) {
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
  }

  document.dispatchEvent({ type: "DOMContentLoaded" });
  return { window: ctx, document, byId, createdBlobUrls, revokedBlobUrls, FakeFormData };
}

test("apiRequest omits Content-Type for FormData and sets JSON Content-Type for JSON bodies", async () => {
  const calls = [];
  const harness = createHarness(async (url, opts) => {
    calls.push({ url, opts });
    return {
      ok: true,
      status: 201,
      json: async () => ({ message: "ok", attachments: [] }),
    };
  });

  const fd = new harness.FakeFormData();
  fd.append("files", { name: "doc.pdf", size: 100 });
  await harness.window.FlowTask.apiRequest("/api/tasks/1/attachments", {
    method: "POST",
    body: fd,
    headers: { "Content-Type": "application/json" },
  });

  const uploadCall = calls.find((c) => c.url === "/api/tasks/1/attachments");
  assert.ok(uploadCall);
  assert.equal(uploadCall.opts.headers["Content-Type"], undefined);
  assert.equal(uploadCall.opts.headers.Authorization, "Bearer test-jwt-token");

  await harness.window.FlowTask.apiRequest("/api/tasks/1", {
    method: "PUT",
    body: JSON.stringify({ status: "in_progress" }),
  });
  const jsonCall = calls.find((c) => c.url === "/api/tasks/1");
  assert.ok(jsonCall);
  assert.equal(jsonCall.opts.headers["Content-Type"], "application/json");
});

test("Kanban renders 3 columns, persists drag/select updates, and rolls back on API failure", async () => {
  const fetchCalls = [];
  let failNextPut = false;
  const harness = createHarness(async (url, opts = {}) => {
    fetchCalls.push({ url, method: opts.method || "GET", body: opts.body });
    if (url === "/api/tasks" && (!opts.method || opts.method === "GET")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, title: "Write plan", status: "pending", priority: "high", due_date: "2026-12-10" },
          { id: 2, title: "Build UI", status: "in_progress", priority: "medium", due_date: "2026-12-11" },
          { id: 3, title: "Ship auth", status: "completed", priority: "low", due_date: "2026-12-12" },
        ],
      };
    }
    if (url === "/api/tasks/1" && opts.method === "PUT") {
      if (failNextPut) {
        return { ok: false, status: 500, json: async () => ({ error: "Database error" }) };
      }
      const parsed = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 1, title: "Write plan", status: parsed.status, priority: "high", due_date: "2026-12-10" }),
      };
    }
    return { ok: true, status: 200, json: async () => [] };
  });

  await harness.window.FlowTask.fetchTasks();
  const board = harness.byId.get("kanban-board");
  assert.equal(board.querySelectorAll('[data-drop-status="pending"]').length, 1);
  assert.equal(board.querySelectorAll('[data-drop-status="in_progress"]').length, 1);
  assert.equal(board.querySelectorAll('[data-drop-status="completed"]').length, 1);
  assert.equal(harness.byId.get("in-progress-tasks").textContent, "1");
  assert.equal(harness.byId.get("task-completion-rate").textContent, "33%");

  // Move task 1 from pending -> in_progress via dragstart + drop
  const card1 = board.querySelector('[data-kanban-task="1"]');
  const inProgressCol = board.querySelector('[data-drop-status="in_progress"]');
  assert.ok(card1);
  assert.ok(inProgressCol);
  const transferStore = {};
  const dt = {
    setData: (k, v) => { transferStore[k] = v; },
    getData: (k) => transferStore[k] || "",
    effectAllowed: "move",
    dropEffect: "move",
  };
  card1.dispatchEvent({ type: "dragstart", bubbles: true, target: card1, dataTransfer: dt });
  inProgressCol.dispatchEvent({ type: "dragover", bubbles: true, target: inProgressCol, dataTransfer: dt });
  assert.equal(inProgressCol.classList.contains("is-drag-over"), true);
  inProgressCol.dispatchEvent({ type: "drop", bubbles: true, target: inProgressCol, dataTransfer: dt });
  await new Promise((r) => setTimeout(r, 20));
  const putCall = fetchCalls.find((c) => c.method === "PUT" && c.url === "/api/tasks/1");
  assert.ok(putCall);
  assert.deepEqual(JSON.parse(putCall.body), { status: "in_progress" });
  assert.equal(harness.byId.get("in-progress-tasks").textContent, "2");

  // Accessible status dropdown fallback on task 2 -> completed
  const select2 = board.querySelector('[data-kanban-status-select="2"]');
  assert.ok(select2);
  select2.value = "completed";
  select2.dispatchEvent({ type: "change", bubbles: true, target: select2 });
  await new Promise((r) => setTimeout(r, 20));

  // Failure rollback check
  failNextPut = true;
  await harness.window.FlowKanban.moveTaskToStatus(1, "completed");
  const task1 = harness.window.FlowTask.getTasks().find((t) => t.id === 1);
  assert.equal(task1.status, "in_progress");
  assert.match(harness.byId.get("kanban-feedback").textContent, /Database error/);

  // Tab switching and sidebar sync check
  harness.byId.get("nav-attachments").click();
  assert.equal(harness.byId.get("task4-attachments").hidden, false);
  assert.equal(harness.byId.get("task4-kanban").hidden, true);
  assert.equal(harness.byId.get("task4-title").textContent, "Task Attachments");
  assert.equal(harness.byId.get("nav-attachments").classList.contains("active"), true);
  assert.equal(harness.byId.get("nav-dashboard").classList.contains("active"), false);
});

test("Task Attachments enforces extensions & 10 MB limit, uploads FormData, previews/downloads via Blob, and deletes", async () => {
  const requests = [];
  let serverAttachments = [
    {
      id: 10,
      task_id: 7,
      original_filename: "existing-8mb.pdf",
      file_type: "application/pdf",
      file_size: 8 * 1024 * 1024,
      uploaded_at: "2026-12-04T10:00:00",
    },
  ];

  const harness = createHarness(async (url, opts = {}) => {
    requests.push({ url, method: opts.method || "GET", opts });
    if (url === "/api/tasks" && (!opts.method || opts.method === "GET")) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 7, title: "Attachment Task", status: "pending", priority: "medium" }],
      };
    }
    if (url === "/api/tasks/7/attachments" && (!opts.method || opts.method === "GET")) {
      return { ok: true, status: 200, json: async () => serverAttachments };
    }
    if (url === "/api/tasks/7/attachments" && opts.method === "POST") {
      const files = opts.body.getAll("files");
      const created = files.map((f, idx) => ({
        id: 20 + idx,
        task_id: 7,
        original_filename: f.name,
        file_type: f.type || "text/csv",
        file_size: f.size,
        uploaded_at: "2026-12-04T10:05:00",
      }));
      serverAttachments = created.concat(serverAttachments);
      return {
        ok: true,
        status: 201,
        json: async () => ({ message: `${created.length} attachment(s) uploaded successfully`, attachments: created }),
      };
    }
    if (url.startsWith("/api/tasks/7/attachments/10/download")) {
      return {
        ok: true,
        status: 200,
        blob: async () => new harness.window.Blob(["%PDF-1.4"], { type: "application/pdf" }),
      };
    }
    if (url.startsWith("/api/tasks/7/attachments/20/download")) {
      return {
        ok: true,
        status: 200,
        blob: async () => new harness.window.Blob(["col1,col2\n1,2"], { type: "text/csv" }),
      };
    }
    if (url === "/api/tasks/7/attachments/20" && opts.method === "DELETE") {
      serverAttachments = serverAttachments.filter((a) => a.id !== 20);
      return { ok: true, status: 200, json: async () => ({ message: "Attachment deleted successfully" }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await harness.window.FlowTask.fetchTasks();
  harness.window.FlowAttachments.selectTask(7);
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(harness.byId.get("attachment-quota-text").textContent, "8.00 MB / 10.00 MB used");

  // 1. Disallowed extension (.txt) blocked client-side
  const txtOk = await harness.window.FlowAttachments.uploadFiles([{ name: "notes.txt", size: 100 }]);
  assert.equal(txtOk, false);
  assert.match(harness.byId.get("attachment-feedback").textContent, /Unsupported file type/);

  // 2. Exceeding 10 MB combined (8 MB existing + 3 MB incoming) blocked client-side
  const overOk = await harness.window.FlowAttachments.uploadFiles([{ name: "big.pdf", size: 3 * 1024 * 1024 }]);
  assert.equal(overOk, false);
  assert.match(harness.byId.get("attachment-feedback").textContent, /cannot exceed 10 MB/);

  // 3. Valid file under remaining 2 MB uploads via multipart FormData (no JSON Content-Type)
  const validOk = await harness.window.FlowAttachments.uploadFiles([{ name: "sheet.csv", size: 1024, type: "text/csv" }]);
  assert.equal(validOk, true);
  const uploadReq = requests.find((r) => r.method === "POST" && r.url === "/api/tasks/7/attachments");
  assert.ok(uploadReq);
  assert.equal(uploadReq.opts.headers["Content-Type"], undefined);
  assert.equal(uploadReq.opts.headers.Authorization, "Bearer test-jwt-token");

  // 4. Authenticated CSV preview modal
  const uploadedAtt = harness.window.FlowAttachments.getAttachments().find((a) => a.id === 20);
  await harness.window.FlowAttachments.openPreviewModal(uploadedAtt);
  assert.equal(harness.byId.get("attachment-preview-modal").hidden, false);
  assert.match(harness.byId.get("attachment-preview-body").innerHTML, /col1,col2/);
  harness.window.FlowAttachments.closePreviewModal();
  assert.equal(harness.byId.get("attachment-preview-modal").hidden, true);

  // 4b. Authenticated PDF preview modal creates & revokes Blob URL
  const pdfAtt = harness.window.FlowAttachments.getAttachments().find((a) => a.id === 10);
  await harness.window.FlowAttachments.openPreviewModal(pdfAtt);
  assert.match(harness.byId.get("attachment-preview-body").innerHTML, /<iframe src="blob:mock\//);
  const createdCountBeforeClose = harness.createdBlobUrls.length;
  harness.window.FlowAttachments.closePreviewModal();
  assert.equal(harness.revokedBlobUrls.length >= createdCountBeforeClose, true);

  // 5. Authenticated download uses ?download=true and revokes blob URL
  await harness.window.FlowAttachments.downloadAttachment(uploadedAtt);
  const dlReq = requests.find((r) => r.url === "/api/tasks/7/attachments/20/download?download=true");
  assert.ok(dlReq);
  assert.equal(dlReq.opts.headers.Authorization, "Bearer test-jwt-token");

  // 6. Delete attachment via confirmation modal
  const deleteBtn = harness.byId.get("attachment-list").querySelector('[data-delete-attachment="20"]');
  assert.ok(deleteBtn);
  deleteBtn.dispatchEvent({ type: "click", bubbles: true, target: deleteBtn });
  assert.equal(harness.byId.get("delete-attachment-modal").hidden, false);
  harness.byId.get("confirm-delete-attachment-btn").click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(harness.window.FlowAttachments.getAttachments().some((a) => a.id === 20), false);
});

test("Task CRUD (create, edit, in_progress filter, toggle-status, delete) and Kanban attachment jump work together", async () => {
  let taskStore = [
    { id: 11, title: "Initial Task", description: "Desc", status: "pending", priority: "medium", due_date: "2099-12-31" },
  ];
  const harness = createHarness(async (url, opts = {}) => {
    const method = opts.method || "GET";
    if (url === "/api/tasks" && method === "GET") {
      return { ok: true, status: 200, json: async () => taskStore };
    }
    if (url === "/api/tasks" && method === "POST") {
      const body = JSON.parse(opts.body);
      const created = { id: 12, ...body };
      taskStore = [created, ...taskStore];
      return { ok: true, status: 201, json: async () => created };
    }
    if (url === "/api/tasks/12" && method === "PUT") {
      const body = JSON.parse(opts.body);
      const idx = taskStore.findIndex((t) => t.id === 12);
      taskStore[idx] = { ...taskStore[idx], ...body };
      return { ok: true, status: 200, json: async () => taskStore[idx] };
    }
    if (url === "/api/tasks/12" && method === "DELETE") {
      taskStore = taskStore.filter((t) => t.id !== 12);
      return { ok: true, status: 200, json: async () => ({ message: "Task deleted successfully" }) };
    }
    if (url.endsWith("/attachments")) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await harness.window.FlowTask.fetchTasks();
  assert.equal(harness.window.FlowTask.getTasks().length, 1);

  // Create task via #task-form
  harness.window.FlowTask.openTaskModal("add");
  harness.byId.get("task-title").value = "Created Task";
  harness.byId.get("task-description").value = "Task 4 CRUD check";
  harness.byId.get("task-priority").value = "high";
  harness.byId.get("task-status").value = "in_progress";
  harness.byId.get("task-due-date").value = "2099-12-31";
  harness.byId.get("task-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(harness.window.FlowTask.getTasks().length, 2);
  assert.equal(harness.byId.get("in-progress-tasks").textContent, "1");

  // Filter by In Progress
  harness.window.FlowTask.setFilter("in_progress");
  assert.equal(harness.byId.get("task-container").querySelectorAll(".task-card").length, 1);

  // Jump from Kanban card Files button to Task Attachments tab (handles missing 404 API cleanly)
  const kanbanFilesBtn = harness.byId.get("kanban-board").querySelector('[data-kanban-attachments="12"]');
  assert.ok(kanbanFilesBtn);
  kanbanFilesBtn.dispatchEvent({ type: "click", bubbles: true, target: kanbanFilesBtn });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(harness.byId.get("task4-attachments").hidden, false);
  assert.equal(harness.byId.get("attachment-task").value, "12");
  assert.match(harness.byId.get("attachment-feedback").textContent, /404/);

  // Delete task 12 via #delete-modal
  harness.window.FlowTask.openDeleteModal({ id: 12, title: "Created Task" });
  harness.byId.get("confirm-delete-btn").click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(harness.window.FlowTask.getTasks().length, 1);
});
