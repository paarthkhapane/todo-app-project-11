/**
 * Comprehensive Node.js DOM & API-integration test suite for the remaining Task 4 frontend:
 * - Project Management UI (create, edit, validation, search/filter/sort, details, delete preserving tasks, 404 handling)
 * - Project Attachments UI (staging queue, 50 MB combined limit, FormData upload to /api/projects/<id>/attachments, preview/download/delete)
 * - CSV Import & Export UI (parsing, header/row validation, preview table, 5 summary counters, server import/export + loaded export)
 * - Project-specific Kanban filtering (all / individual / specific project, project badges, refresh on project delete)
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
      for (const fn of list) fn.call(node, event);
      if (!event.bubbles) break;
      node = node.parentElement;
    }
    if (event.bubbles && doc) doc.dispatchEvent(event);
  }
  click() {
    this.dispatchEvent({ type: "click", bubbles: true, target: this });
  }
  focus() {}
  scrollIntoView() {}
  reset() {
    this.querySelectorAll("input, textarea, select").forEach((el) => {
      el.value = "";
    });
  }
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
        if (parts.some((p) => matchSelector(child, p))) results.push(child);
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
    } else if (el.tagName !== tok.toUpperCase()) {
      return false;
    }
  }
  return true;
}

function parseSimpleChildren(html, parent) {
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

function createFullHarness(fetchImpl) {
  const root = new FakeElement("body");
  const documentListeners = {};

  const ids = [
    ["nav-dashboard", "a", { class: "nav-item active" }],
    ["nav-my-tasks", "a", { class: "nav-item" }],
    ["nav-completed", "a", { class: "nav-item" }],
    ["nav-projects", "a", { class: "nav-item task4-nav", "data-task4-tab": "projects" }],
    ["nav-kanban", "a", { class: "nav-item task4-nav", "data-task4-tab": "kanban" }],
    ["nav-attachments", "a", { class: "nav-item task4-nav", "data-task4-tab": "attachments" }],
    ["nav-csv", "a", { class: "nav-item task4-nav", "data-task4-tab": "csv" }],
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
    ["task-feedback", "p", { hidden: "" }],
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
    ["task-project", "select"],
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
    ["task4-projects", "section", { "data-panel": "projects", hidden: "" }],
    ["create-project-btn", "button"],
    ["projects-feedback", "p", { hidden: "" }],
    ["projects-toolbar", "div"],
    ["project-search-input", "input"],
    ["project-status-filter", "select"],
    ["project-sort-select", "select"],
    ["project-grid", "div"],
    ["project-details", "section", { hidden: "" }],
    ["project-modal", "div", { hidden: "" }],
    ["project-form", "form"],
    ["project-modal-eyebrow", "p"],
    ["project-modal-title", "h2"],
    ["project-modal-subtitle", "p"],
    ["project-name", "input"],
    ["project-description", "textarea"],
    ["project-start-date", "input"],
    ["project-due-date", "input"],
    ["project-status", "select"],
    ["project-name-error", "p"],
    ["project-date-error", "p"],
    ["project-modal-feedback", "div", { hidden: "" }],
    ["save-project-btn", "button"],
    ["close-project-modal", "button"],
    ["cancel-project-modal", "button"],
    ["delete-project-modal", "div", { hidden: "" }],
    ["delete-project-target", "p"],
    ["delete-project-feedback", "div", { hidden: "" }],
    ["confirm-delete-project-btn", "button"],
    ["cancel-delete-project-modal", "button"],
    ["close-delete-project-modal", "button"],
    ["task4-kanban", "section", { "data-panel": "kanban" }],
    ["kanban-project-filter", "select"],
    ["kanban-feedback", "p", { hidden: "" }],
    ["kanban-board", "div"],
    ["refresh-kanban", "button"],
    ["task4-attachments", "section", { "data-panel": "attachments", hidden: "" }],
    ["attachment-task", "select"],
    ["attachment-dropzone", "label"],
    ["attachment-files", "input"],
    ["attachment-feedback", "p", { hidden: "" }],
    ["attachment-list", "div"],
    ["attachment-quota", "div", { hidden: "" }],
    ["attachment-quota-text", "span"],
    ["attachment-quota-bar", "span"],
    ["attachment-quota-progressbar", "div"],
    ["project-attachment-select", "select"],
    ["project-attachment-dropzone", "label"],
    ["project-attachment-files", "input"],
    ["project-attachment-feedback", "p", { hidden: "" }],
    ["project-attachment-list", "div"],
    ["project-attachment-quota", "div", { hidden: "" }],
    ["project-attachment-quota-text", "span"],
    ["project-attachment-quota-bar", "span"],
    ["project-attachment-quota-progressbar", "div"],
    ["project-attachment-staged-panel", "div", { hidden: "" }],
    ["project-attachment-staged-summary", "strong"],
    ["project-attachment-staged-list", "div"],
    ["project-attachment-upload-btn", "button"],
    ["project-attachment-clear-btn", "button"],
    ["project-attachment-upload-progress", "div", { hidden: "" }],
    ["project-attachment-upload-bar", "span"],
    ["project-attachment-upload-percent", "span"],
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
    ["task4-csv", "section", { "data-panel": "csv", hidden: "" }],
    ["csv-import-scope", "select"],
    ["csv-import-project-field", "div", { hidden: "" }],
    ["csv-import-project", "select"],
    ["csv-dropzone", "label"],
    ["csv-file", "input"],
    ["csv-file-name", "span"],
    ["confirm-csv-import-btn", "button", { disabled: "" }],
    ["clear-csv-btn", "button", { hidden: "" }],
    ["csv-import-feedback", "p", { hidden: "" }],
    ["csv-export-scope", "select"],
    ["csv-export-project-field", "div", { hidden: "" }],
    ["csv-export-project", "select"],
    ["export-csv-btn", "button"],
    ["export-csv-local-btn", "button"],
    ["csv-export-feedback", "p", { hidden: "" }],
    ["csv-preview-section", "div", { hidden: "" }],
    ["csv-detected-columns", "div"],
    ["csv-preview-table-wrap", "div"],
    ["csv-count-total", "strong"],
    ["csv-count-valid", "strong"],
    ["csv-count-invalid", "strong"],
    ["csv-count-imported", "strong"],
    ["csv-count-failed", "strong"],
  ];

  const byId = new Map();
  for (const [id, tag, attrs] of ids) {
    const el = new FakeElement(tag, id, attrs || {});
    byId.set(id, el);
    root.appendChild(el);
  }
  byId.get("project-status-filter").value = "all";
  byId.get("project-sort-select").value = "default";
  byId.get("csv-import-scope").value = "individual";
  byId.get("csv-export-scope").value = "individual";
  byId.get("kanban-project-filter").value = "all";

  for (const tabName of ["projects", "kanban", "attachments", "csv"]) {
    root.appendChild(
      new FakeElement("button", "", {
        class: `task4-tab ${tabName === "kanban" ? "active" : ""}`,
        "data-task4-tab": tabName,
      }),
    );
  }

  const storage = new Map([
    ["flowtask_token", "test-jwt-token"],
    ["flowtask_user", JSON.stringify({ id: 1, name: "M4 Dev", role: "user" })],
  ]);

  const downloadedFiles = [];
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
    get(k) {
      const found = this.entriesList.find(([ek]) => ek === k);
      return found ? found[1] : null;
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
    createElement: (tag) => {
      const el = new FakeElement(tag);
      if (tag.toLowerCase() === "a") {
        el.click = () => {
          downloadedFiles.push({ href: el.href, download: el.download });
        };
      }
      return el;
    },
    addEventListener: (type, fn) => {
      if (!documentListeners[type]) documentListeners[type] = [];
      documentListeners[type].push(fn);
    },
    dispatchEvent: (event) => {
      for (const fn of documentListeners[event.type] || []) fn(event);
    },
  };
  root._doc = document;

  const windowObj = {
    __FLOWTASK_DISABLE_AUTH_GUARD__: true,
    __FLOWTASK_DISABLE_XHR_UPLOAD__: true,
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
      createObjectURL: (blob) => `blob:mock/${blob._text.length}`,
      revokeObjectURL: () => {},
    },
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    console,
  };

  const ctx = vm.createContext({
    ...windowObj,
    document,
    localStorage: windowObj.localStorage,
    FormData: FakeFormData,
    Blob: FakeBlob,
    CustomEvent: FakeCustomEvent,
    URL: windowObj.URL,
    URLSearchParams: URLSearchParams,
    fetch: fetchImpl,
  });
  ctx.window = ctx;

  for (const rel of [
    "frontend/static/js/auth.js",
    "frontend/static/js/dashboard.js",
    "frontend/static/js/projects.js",
    "frontend/static/js/kanban.js",
    "frontend/static/js/attachments.js",
    "frontend/static/js/csv.js",
    "frontend/static/js/task4.js",
  ]) {
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
  }

  document.dispatchEvent({ type: "DOMContentLoaded" });
  return { window: ctx, byId, downloadedFiles };
}

test("Project Management validates create/edit forms, filters/sorts projects, and preserves tasks on deletion", async () => {
  let serverProjects = [
    { id: 1, name: "Alpha Launch", description: "Release prep", status: "in_progress", start_date: "2026-12-01", due_date: "2026-12-20" },
    { id: 2, name: "Beta Audit", description: "Security review", status: "completed", start_date: "2026-11-01", due_date: "2026-11-15" },
  ];
  const serverTasks = [
    { id: 101, title: "Alpha Spec", status: "completed", priority: "high", project_id: 1, project: "Alpha Launch" },
    { id: 102, title: "Alpha QA", status: "pending", priority: "medium", project_id: 1, project: "Alpha Launch" },
    { id: 103, title: "Solo Task", status: "pending", priority: "low", project_id: null, project: null },
  ];

  const harness = createFullHarness(async (url, opts = {}) => {
    const method = opts.method || "GET";
    if (url === "/api/tasks" && method === "GET") {
      return { ok: true, status: 200, json: async () => serverTasks };
    }
    if (url === "/api/projects" && method === "GET") {
      return { ok: true, status: 200, json: async () => serverProjects };
    }
    if (url === "/api/projects" && method === "POST") {
      const body = JSON.parse(opts.body);
      const created = { id: 3, ...body };
      serverProjects = [created, ...serverProjects];
      return { ok: true, status: 201, json: async () => created };
    }
    if (url === "/api/projects/1" && method === "PUT") {
      const body = JSON.parse(opts.body);
      const idx = serverProjects.findIndex((p) => p.id === 1);
      serverProjects[idx] = { ...serverProjects[idx], ...body };
      return { ok: true, status: 200, json: async () => serverProjects[idx] };
    }
    if (url === "/api/projects/1" && method === "DELETE") {
      serverProjects = serverProjects.filter((p) => p.id !== 1);
      return { ok: true, status: 200, json: async () => ({ message: "Project deleted; tasks preserved." }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await new Promise((r) => setTimeout(r, 30));
  assert.equal(harness.window.FlowProjects.getProjects().length, 2);

  // 1. Validation: blank project name & due_date < start_date
  harness.window.FlowProjects.openProjectModal("add");
  harness.byId.get("project-name").value = "";
  harness.byId.get("project-start-date").value = "2026-12-10";
  harness.byId.get("project-due-date").value = "2026-12-05";
  harness.byId.get("project-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.match(harness.byId.get("project-name-error").textContent, /required/);
  assert.match(harness.byId.get("project-date-error").textContent, /earlier/);

  // 2. Create valid project
  harness.byId.get("project-name").value = "Gamma Sprint";
  harness.byId.get("project-description").value = "New UI";
  harness.byId.get("project-start-date").value = "2026-12-05";
  harness.byId.get("project-due-date").value = "2026-12-25";
  harness.byId.get("project-status").value = "pending";
  harness.byId.get("project-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(harness.window.FlowProjects.getProjects().length, 3);

  // 3. Edit project 1
  const proj1 = harness.window.FlowProjects.getProjects().find((p) => p.id === 1);
  harness.window.FlowProjects.openProjectModal("edit", proj1);
  harness.byId.get("project-name").value = "Alpha Launch v2";
  harness.byId.get("project-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(
    harness.window.FlowProjects.getProjects().find((p) => p.id === 1).name,
    "Alpha Launch v2",
  );

  // 4. Filter by status & search
  harness.byId.get("project-status-filter").value = "completed";
  assert.equal(harness.window.FlowProjects.getFilteredProjects().length, 1);
  harness.byId.get("project-status-filter").value = "all";
  harness.byId.get("project-search-input").value = "gamma";
  assert.equal(harness.window.FlowProjects.getFilteredProjects().length, 1);
  harness.byId.get("project-search-input").value = "";

  // 5. Open Project Details & verify tasks + attachments section
  harness.window.FlowProjects.openProjectDetails(1);
  assert.equal(harness.byId.get("project-details").hidden, false);
  assert.match(harness.byId.get("project-details").innerHTML, /Alpha Spec/);
  harness.window.FlowProjects.closeProjectDetails();

  // 6. Delete Project 1 -> tasks 101 and 102 MUST remain in FlowTask.getTasks() as standalone
  harness.window.FlowProjects.openDeleteProjectModal(
    harness.window.FlowProjects.getProjects().find((p) => p.id === 1),
  );
  assert.equal(harness.byId.get("delete-project-modal").hidden, false);
  harness.byId.get("confirm-delete-project-btn").click();
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(harness.window.FlowProjects.getProjects().some((p) => p.id === 1), false);
  const remainingTasks = harness.window.FlowTask.getTasks();
  assert.equal(remainingTasks.length, 3);
  assert.equal(remainingTasks.find((t) => t.id === 101).project_id, null);
  assert.equal(remainingTasks.find((t) => t.id === 102).project_id, null);
});

test("Project Attachments enforces 50 MB limit, stages files before upload, and hits /api/projects/<id>/attachments", async () => {
  const requests = [];
  let serverProjAtts = [
    {
      id: 50,
      project_id: 4,
      original_filename: "blueprint-42mb.pdf",
      file_type: "application/pdf",
      file_size: 42 * 1024 * 1024,
      uploaded_at: "2026-12-04T10:00:00",
    },
  ];

  const harness = createFullHarness(async (url, opts = {}) => {
    const method = opts.method || "GET";
    requests.push({ url, method, opts });
    if (url === "/api/tasks" && method === "GET") {
      return { ok: true, status: 200, json: async () => [] };
    }
    if (url === "/api/projects" && method === "GET") {
      return { ok: true, status: 200, json: async () => [{ id: 4, name: "Infra Project", status: "in_progress" }] };
    }
    if (url === "/api/projects/4/attachments" && method === "GET") {
      return { ok: true, status: 200, json: async () => serverProjAtts };
    }
    if (url === "/api/projects/4/attachments" && method === "POST") {
      const files = opts.body.getAll("files");
      const created = files.map((f, i) => ({
        id: 60 + i,
        project_id: 4,
        original_filename: f.name,
        file_type: f.type || "video/mp4",
        file_size: f.size,
        uploaded_at: "2026-12-04T12:00:00",
      }));
      serverProjAtts = created.concat(serverProjAtts);
      return { ok: true, status: 201, json: async () => ({ message: "Uploaded", attachments: created }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await new Promise((r) => setTimeout(r, 30));
  harness.window.FlowProjectAttachments.selectEntity(4);
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(harness.byId.get("project-attachment-quota-text").textContent, "42.00 MB / 50.00 MB used");

  // Reject disallowed file type (.exe)
  assert.equal(
    harness.window.FlowProjectAttachments.stageFiles([{ name: "bad.exe", size: 100 }]),
    false,
  );
  assert.match(harness.byId.get("project-attachment-feedback").textContent, /Unsupported file type/);

  // Reject exceeding 50 MB combined (42 MB + 10 MB)
  assert.equal(
    harness.window.FlowProjectAttachments.stageFiles([{ name: "huge.mp4", size: 10 * 1024 * 1024 }]),
    false,
  );
  assert.match(harness.byId.get("project-attachment-feedback").textContent, /50 MB/);

  // Stage valid 5 MB video before uploading
  assert.equal(
    harness.window.FlowProjectAttachments.stageFiles([{ name: "demo.mp4", size: 5 * 1024 * 1024, type: "video/mp4" }]),
    true,
  );
  assert.equal(harness.byId.get("project-attachment-staged-panel").hidden, false);
  assert.equal(harness.window.FlowProjectAttachments.getStagedFiles().length, 1);

  // Confirm upload -> hits /api/projects/4/attachments (never /api/tasks/...)
  harness.byId.get("project-attachment-upload-btn").click();
  await new Promise((r) => setTimeout(r, 20));
  const uploadReq = requests.find((r) => r.method === "POST" && r.url === "/api/projects/4/attachments");
  assert.ok(uploadReq);
  assert.equal(requests.some((r) => r.url.includes("/api/tasks/") && r.url.includes("attachments")), false);
  assert.equal(harness.window.FlowProjectAttachments.getStagedFiles().length, 0);
  assert.equal(harness.byId.get("project-attachment-quota-text").textContent, "47.00 MB / 50.00 MB used");
});

test("CSV Import validates rows/preview/counters and CSV Export handles server 404 & loaded tasks export", async () => {
  const requests = [];
  const harness = createFullHarness(async (url, opts = {}) => {
    const method = opts.method || "GET";
    requests.push({ url, method, opts });
    if (url === "/api/tasks" && method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, title: "Solo One", description: "Standalone", status: "pending", priority: "low", category: "Personal", due_date: "2026-12-10", project_id: null },
          { id: 2, title: "Alpha Task", description: "Grouped", status: "in_progress", priority: "high", category: "Work", due_date: "2026-12-12", project_id: 9, project: "Alpha" },
        ],
      };
    }
    if (url === "/api/projects" && method === "GET") {
      return { ok: true, status: 200, json: async () => [{ id: 9, name: "Alpha", status: "in_progress" }] };
    }
    if (url === "/api/tasks/import" && method === "POST") {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    if (url.startsWith("/api/tasks/export")) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await new Promise((r) => setTimeout(r, 30));

  // 1. Validate CSV with valid + invalid rows
  const csvSample = [
    "title,description,status,priority,due_date,project_name",
    '"Valid, Quoted Task",Works,In Progress,High,2026-12-15,Alpha',
    ",Missing title,To Do,Low,2026-12-16,",
    "Bad Date Task,Invalid date,Completed,Medium,2026-02-30,",
  ].join("\n");

  await harness.window.FlowCSV.handleCsvFile({
    name: "tasks.csv",
    text: async () => csvSample,
  });

  assert.equal(harness.byId.get("csv-preview-section").hidden, false);
  assert.equal(harness.byId.get("csv-count-total").textContent, "3");
  assert.equal(harness.byId.get("csv-count-valid").textContent, "1");
  assert.equal(harness.byId.get("csv-count-invalid").textContent, "2");
  assert.match(harness.byId.get("csv-detected-columns").innerHTML, /title/);
  assert.match(harness.byId.get("csv-preview-table-wrap").innerHTML, /Missing required title/);
  assert.match(harness.byId.get("csv-preview-table-wrap").innerHTML, /Invalid due_date/);

  // 2. Confirm import -> calls POST /api/tasks/import, reports 404 awaiting backend honestly
  await harness.window.FlowCSV.confirmImport();
  assert.ok(requests.some((r) => r.method === "POST" && r.url === "/api/tasks/import"));
  assert.match(harness.byId.get("csv-import-feedback").textContent, /awaiting backend integration \(404\)/);

  // 3. Server Export calls GET /api/tasks/export?scope=project&project_id=9 -> honest 404 notice
  harness.byId.get("csv-export-scope").value = "project";
  harness.byId.get("csv-export-project").value = "9";
  await harness.window.FlowCSV.exportServerCsv();
  assert.ok(requests.some((r) => r.url === "/api/tasks/export?scope=project&project_id=9"));
  assert.match(harness.byId.get("csv-export-feedback").textContent, /awaiting backend integration \(404\)/);

  // 4. Loaded tasks CSV export filters strictly by individual vs project
  harness.byId.get("csv-export-scope").value = "individual";
  const indivExport = harness.window.FlowCSV.exportLoadedCsv();
  assert.equal(indivExport.count, 1);
  assert.match(indivExport.csv, /Solo One/);
  assert.doesNotMatch(indivExport.csv, /Alpha Task/);

  harness.byId.get("csv-export-scope").value = "project";
  harness.byId.get("csv-export-project").value = "9";
  const projExport = harness.window.FlowCSV.exportLoadedCsv();
  assert.equal(projExport.count, 1);
  assert.match(projExport.csv, /Alpha Task/);
  assert.doesNotMatch(projExport.csv, /Solo One/);
});

test("Kanban supports All, Individual, and Project-specific filtering", async () => {
  const harness = createFullHarness(async (url, opts = {}) => {
    if (url === "/api/tasks") {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, title: "Solo Task", status: "pending", priority: "low", project_id: null },
          { id: 2, title: "Proj A Task", status: "in_progress", priority: "high", project_id: 5, project: "Project A" },
          { id: 3, title: "Proj B Task", status: "completed", priority: "medium", project_id: 6, project: "Project B" },
        ],
      };
    }
    if (url === "/api/projects") {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 5, name: "Project A", status: "in_progress" },
          { id: 6, name: "Project B", status: "completed" },
        ],
      };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await new Promise((r) => setTimeout(r, 30));
  const board = harness.byId.get("kanban-board");

  assert.equal(board.querySelectorAll("[data-kanban-task]").length, 3);
  assert.match(board.innerHTML, /Project A/);

  harness.window.FlowKanban.setProjectFilter("__individual__");
  assert.equal(board.querySelectorAll("[data-kanban-task]").length, 1);
  assert.match(board.innerHTML, /Solo Task/);

  harness.window.FlowKanban.setProjectFilter("5");
  assert.equal(board.querySelectorAll("[data-kanban-task]").length, 1);
  assert.match(board.innerHTML, /Proj A Task/);

  harness.window.FlowKanban.setProjectFilter("all");
  assert.equal(board.querySelectorAll("[data-kanban-task]").length, 3);
});

test("Task modal warns when backend does not persist project_id on create or edit", async () => {
  const harness = createFullHarness(async (url, opts = {}) => {
    const method = (opts.method || "GET").toUpperCase();
    if (url === "/api/projects" && method === "GET") {
      return { ok: true, status: 200, json: async () => [{ id: 12, name: "Launch", status: "pending" }] };
    }
    if (url === "/api/tasks" && method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 7, title: "Existing", status: "pending", priority: "medium", due_date: "2027-12-30", project_id: null }],
      };
    }
    if (url === "/api/tasks" && method === "POST") {
      const body = JSON.parse(opts.body);
      return { ok: true, status: 201, json: async () => ({ id: 8, ...body, project_id: null }) };
    }
    if (url === "/api/tasks/7" && method === "PUT") {
      const body = JSON.parse(opts.body);
      return { ok: true, status: 200, json: async () => ({ id: 7, ...body, project_id: null }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });

  await new Promise((r) => setTimeout(r, 30));

  // Create task with project selected, server returns project_id: null
  harness.window.FlowTask.openTaskModal("add");
  harness.byId.get("task-title").value = "Needs Project";
  harness.byId.get("task-due-date").value = "2027-12-30";
  harness.byId.get("task-project").value = "12";
  harness.byId.get("task-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));

  const feedbackEl = harness.byId.get("task-feedback");
  assert.equal(feedbackEl.hidden, false);
  assert.match(feedbackEl.textContent, /project_id.*not persisted/i);
  assert.match(harness.byId.get("projects-feedback").textContent, /project_id.*not persisted/i);

  // Edit existing task with project selected, server returns project_id: null
  harness.window.FlowTask.openTaskModal("edit", harness.window.FlowTask.getTasks()[1]);
  harness.byId.get("task-project").value = "12";
  harness.byId.get("task-form").dispatchEvent({ type: "submit", bubbles: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(feedbackEl.hidden, false);
  assert.match(feedbackEl.textContent, /project_id.*not persisted/i);
});

test("CSV export neutralizes formula-injection prefixes (=, +, -, @) while preserving escaping", async () => {
  const harness = createFullHarness(async () => ({ ok: true, status: 200, json: async () => [] }));
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(harness.window.FlowCSV.csvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(harness.window.FlowCSV.csvCell("+1+2"), "'+1+2");
  assert.equal(harness.window.FlowCSV.csvCell("-10"), "'-10");
  assert.equal(harness.window.FlowCSV.csvCell("@cmd('calc')"), "'@cmd('calc')");
  assert.equal(harness.window.FlowCSV.csvCell('=HYPERLINK("http://x","click")'), `"'=HYPERLINK(""http://x"",""click"")"`);
  assert.equal(harness.window.FlowCSV.csvCell('Normal, "Quoted"'), '"Normal, ""Quoted"""');

  const csvOut = harness.window.FlowCSV.buildCsvFromTasks([
    {
      title: "=2+2",
      description: '-cmd, with "quotes"',
      status: "pending",
      priority: "high",
      category: "@work",
      due_date: "2026-12-20",
      project: "+Alpha",
    },
  ]);
  const lines = csvOut.split("\r\n");
  assert.equal(lines.length, 2);
  assert.equal(
    lines[1],
    `'=2+2,"'-cmd, with ""quotes""",pending,high,'@work,2026-12-20,'+Alpha`,
  );
});
