/**
 * FlowTask - CSV Import & Export Frontend (Task 4)
 * Handles CSV parsing, header & row validation, preview table rendering,
 * summary counters, server CSV import/export API calls, and loaded-tasks CSV export.
 */

document.addEventListener("DOMContentLoaded", function () {
  const importScopeEl = document.getElementById("csv-import-scope");
  const importProjectField = document.getElementById(
    "csv-import-project-field",
  );
  const importProjectEl = document.getElementById("csv-import-project");
  const dropzone = document.getElementById("csv-dropzone");
  const fileInput = document.getElementById("csv-file");
  const fileNameEl = document.getElementById("csv-file-name");
  const confirmImportBtn = document.getElementById("confirm-csv-import-btn");
  const clearBtn = document.getElementById("clear-csv-btn");
  const importFeedbackEl = document.getElementById("csv-import-feedback");

  const previewSection = document.getElementById("csv-preview-section");
  const detectedColsEl = document.getElementById("csv-detected-columns");
  const previewTableWrap = document.getElementById("csv-preview-table-wrap");
  const countTotalEl = document.getElementById("csv-count-total");
  const countValidEl = document.getElementById("csv-count-valid");
  const countInvalidEl = document.getElementById("csv-count-invalid");
  const countImportedEl = document.getElementById("csv-count-imported");
  const countFailedEl = document.getElementById("csv-count-failed");

  const exportScopeEl = document.getElementById("csv-export-scope");
  const exportProjectField = document.getElementById(
    "csv-export-project-field",
  );
  const exportProjectEl = document.getElementById("csv-export-project");
  const exportServerBtn = document.getElementById("export-csv-btn");
  const exportLocalBtn = document.getElementById("export-csv-local-btn");
  const exportFeedbackEl = document.getElementById("csv-export-feedback");

  if (!fileInput && !exportServerBtn) return;

  const STATUS_ALIASES = {
    pending: "pending",
    "to do": "pending",
    todo: "pending",
    in_progress: "in_progress",
    "in progress": "in_progress",
    completed: "completed",
    done: "completed",
  };
  const VALID_PRIORITIES = new Set(["low", "medium", "high"]);

  let selectedFile = null;
  let lastPreview = null;
  let importCompleted = false;
  let isImporting = false;
  function getApiRequest() {
    if (window.FlowTask && typeof window.FlowTask.apiRequest === "function") {
      return window.FlowTask.apiRequest;
    }
    return async function fallbackApiRequest(endpoint, options = {}) {
      const token = window.FlowAuth ? window.FlowAuth.getToken() : null;
      const isFormData =
        typeof FormData !== "undefined" && options.body instanceof FormData;
      const headers = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      };
      return fetch(endpoint, { ...options, headers });
    };
  }

  function escapeHtml(value) {
    if (window.FlowTask && typeof window.FlowTask.escapeHtml === "function") {
      return window.FlowTask.escapeHtml(value);
    }
    if (value === null || value === undefined) return "";
    return String(value).replace(/[&<>"']/g, function (match) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[match];
    });
  }

  function getProjects() {
    return window.FlowProjects &&
      typeof window.FlowProjects.getProjects === "function"
      ? window.FlowProjects.getProjects()
      : [];
  }

  function getTasks() {
    return window.FlowTask && typeof window.FlowTask.getTasks === "function"
      ? window.FlowTask.getTasks()
      : [];
  }

  function showFeedback(el, message, type) {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = "";
      el.className = "task4-feedback";
      return;
    }
    el.hidden = false;
    el.className = `task4-feedback feedback-${type || "info"}`;
    el.textContent = message;
  }

  function showImportFeedback(message, type) {
    showFeedback(importFeedbackEl, message, type);
  }

  function isValidIsoDate(raw) {
    const val = String(raw || "").trim();
    const match =
      /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?$/.exec(val);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    );
  }

  function parseCsv(text) {
    const cleanText = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;

    for (let i = 0; i < cleanText.length; i += 1) {
      const ch = cleanText[i];
      if (ch === '"' && inQuotes && cleanText[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        row.push(cell);
        cell = "";
      } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
        if (ch === "\r" && cleanText[i + 1] === "\n") {
          i += 1;
        }
        row.push(cell);
        if (
          row.some(function (c) {
            return c.trim() !== "";
          })
        ) {
          rows.push(row);
        }
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }

    row.push(cell);
    if (
      row.some(function (c) {
        return c.trim() !== "";
      })
    ) {
      rows.push(row);
    }

    return rows;
  }

  function validateCsvText(text) {
    const matrix = parseCsv(text);
    if (!matrix.length) {
      return {
        ok: false,
        error: "The selected CSV file is empty.",
        headers: [],
        rows: [],
        validRows: [],
        invalidRows: [],
      };
    }

    const rawHeaders = matrix[0].map(function (h) {
      return h.trim();
    });
    const headers = rawHeaders.map(function (h) {
      return h.toLowerCase();
    });

    if (!headers.includes("title")) {
      return {
        ok: false,
        error: 'CSV header must include the required "title" column.',
        headers: rawHeaders,
        rows: [],
        validRows: [],
        invalidRows: [],
      };
    }

    if (matrix.length < 2) {
      return {
        ok: false,
        error: "CSV contains headers but no task data rows.",
        headers: rawHeaders,
        rows: [],
        validRows: [],
        invalidRows: [],
      };
    }

    const parsedRows = [];
    const validRows = [];
    const invalidRows = [];

    for (let i = 1; i < matrix.length; i += 1) {
      const cells = matrix[i];
      const rowNum = i + 1;
      const obj = {};
      headers.forEach(function (h, idx) {
        obj[h] = (cells[idx] || "").trim();
      });

      const errors = [];
      if (!obj.title) {
        errors.push("Missing required title");
      }

      let normalizedStatus = "pending";
      if (obj.status) {
        const mapped = STATUS_ALIASES[obj.status.toLowerCase()];
        if (!mapped) {
          errors.push(
            `Invalid status "${obj.status}" (expected To Do/pending, In Progress/in_progress, or Completed/completed)`,
          );
        } else {
          normalizedStatus = mapped;
        }
      }

      let normalizedPriority = "medium";
      if (obj.priority) {
        const pLower = obj.priority.toLowerCase();
        if (!VALID_PRIORITIES.has(pLower)) {
          errors.push(
            `Invalid priority "${obj.priority}" (expected low, medium, or high)`,
          );
        } else {
          normalizedPriority = pLower;
        }
      }

      if (!obj.due_date) {
        errors.push("Missing required due_date");
      } else if (!isValidIsoDate(obj.due_date)) {
        errors.push(`Invalid due_date "${obj.due_date}" (use YYYY-MM-DD)`);
      }

      const entry = {
        rowNumber: rowNum,
        title: obj.title,
        description: obj.description || "",
        status: normalizedStatus,
        rawStatus: obj.status || "pending",
        priority: normalizedPriority,
        category: obj.category || "",
        due_date: obj.due_date || "",
        project_name: obj.project_name || obj.project || "",
        valid: errors.length === 0,
        errors: errors,
      };

      parsedRows.push(entry);
      if (entry.valid) validRows.push(entry);
      else invalidRows.push(entry);
    }

    return {
      ok: true,
      error: "",
      headers: rawHeaders,
      rows: parsedRows,
      validRows: validRows,
      invalidRows: invalidRows,
    };
  }

  function updateCounters(counts) {
    if (countTotalEl) countTotalEl.textContent = String(counts.total ?? 0);
    if (countValidEl) countValidEl.textContent = String(counts.valid ?? 0);
    if (countInvalidEl)
      countInvalidEl.textContent = String(counts.invalid ?? 0);
    if (countImportedEl)
      countImportedEl.textContent = String(counts.imported ?? 0);
    if (countFailedEl) countFailedEl.textContent = String(counts.failed ?? 0);
  }
  function updateImportButtonState() {
    if (!confirmImportBtn) return;
    const isProjectScope = importScopeEl && importScopeEl.value === "project";
    const hasProject = importProjectEl && Boolean(importProjectEl.value);
    const hasValidRows = Boolean(
      lastPreview && lastPreview.ok && lastPreview.validRows.length > 0,
    );
    // Hide button after successful import
    confirmImportBtn.hidden = importCompleted;
    confirmImportBtn.disabled =
      isImporting ||
      importCompleted ||
      !selectedFile ||
      !hasValidRows ||
      (isProjectScope && !hasProject);
  }
  function renderPreview(preview) {
    if (!previewSection) return;
    if (!preview) {
      previewSection.hidden = true;
      if (detectedColsEl) detectedColsEl.innerHTML = "";
      if (previewTableWrap) previewTableWrap.innerHTML = "";
      updateCounters({
        total: 0,
        valid: 0,
        invalid: 0,
        imported: 0,
        failed: 0,
      });
      return;
    }

    previewSection.hidden = false;
    if (detectedColsEl) {
      detectedColsEl.innerHTML =
        '<span class="muted small">Detected columns:</span> ' +
        (preview.headers.length
          ? preview.headers
              .map(function (h) {
                return `<span class="badge badge-info">${escapeHtml(h)}</span>`;
              })
              .join("")
          : '<span class="muted small">None</span>');
    }

    updateCounters({
      total: preview.rows.length,
      valid: preview.validRows.length,
      invalid: preview.invalidRows.length,
      imported: 0,
      failed: 0,
    });

    if (previewTableWrap) {
      if (!preview.rows.length) {
        previewTableWrap.innerHTML =
          '<div class="task4-empty">No task rows to preview.</div>';
      } else {
        const rowsHtml = preview.rows
          .map(function (r) {
            const statusBadge = r.valid
              ? '<span class="badge badge-success">Valid</span>'
              : '<span class="badge badge-danger">Invalid</span>';
            const errorText = r.errors.length
              ? escapeHtml(r.errors.join("; "))
              : '<span class="muted">—</span>';
            return `
              <tr class="${r.valid ? "" : "is-invalid-row"}">
                <td>${r.rowNumber}</td>
                <td>${statusBadge}</td>
                <td>${escapeHtml(r.title || "(blank)")}</td>
                <td>${escapeHtml(r.rawStatus)}</td>
                <td>${escapeHtml(r.priority)}</td>
                <td>${escapeHtml(r.category || "—")}</td>
                <td>${escapeHtml(r.due_date || "—")}</td>
                <td>${escapeHtml(r.project_name || "—")}</td>
                <td>${errorText}</td>
              </tr>
            `;
          })
          .join("");

        previewTableWrap.innerHTML = `
          <table class="task4-csv-table">
            <thead>
              <tr>
                <th>Row</th>
                <th>Validation</th>
                <th>Title</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Category</th>
                <th>Due Date</th>
                <th>Project</th>
                <th>Issues</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        `;
      }
    }
  }

  function syncProjectDropdowns() {
    const projects = getProjects();
    [importProjectEl, exportProjectEl].forEach(function (sel) {
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML =
        '<option value="">Select a project</option>' +
        projects
          .map(function (p) {
            return `<option value="${escapeHtml(String(p.id))}">${escapeHtml(p.name)}</option>`;
          })
          .join("");
      if (
        prev &&
        projects.some(function (p) {
          return String(p.id) === String(prev);
        })
      ) {
        sel.value = prev;
      }
    });
    updateImportButtonState();
  }

  function syncScopeFields() {
    if (importScopeEl && importProjectField) {
      importProjectField.hidden = importScopeEl.value !== "project";
    }
    if (exportScopeEl && exportProjectField) {
      exportProjectField.hidden = exportScopeEl.value !== "project";
    }
    updateImportButtonState();
  }

  async function handleCsvFile(file) {
    if (!file) {
      resetImportState();
      return;
    }

    const name = String(file.name || "");
    if (!name.toLowerCase().endsWith(".csv")) {
      selectedFile = null;
      lastPreview = null;
      if (fileNameEl) fileNameEl.textContent = "No file selected";
      if (fileInput) fileInput.value = "";
      renderPreview(null);
      updateImportButtonState();
      showImportFeedback(
        `Unsupported file "${name}". Please choose a .csv file.`,
        "error",
      );
      return;
    }

    selectedFile = file;
    importCompleted = false;
    isImporting = false;
    if (fileNameEl) fileNameEl.textContent = name;
    updateImportButtonState();
    if (clearBtn) clearBtn.hidden = false;

    try {
      const text = await file.text();
      const preview = validateCsvText(text);
      lastPreview = preview;
      renderPreview(preview);
      updateImportButtonState();

      if (!preview.ok) {
        showImportFeedback(preview.error, "error");
      } else if (preview.invalidRows.length > 0) {
        showImportFeedback(
          `Preview ready: ${preview.validRows.length} valid row(s), ${preview.invalidRows.length} invalid row(s) flagged below.`,
          "error",
        );
      } else {
        showImportFeedback(
          `Preview ready: all ${preview.validRows.length} row(s) passed validation.`,
          "success",
        );
      }
    } catch (err) {
      lastPreview = null;
      renderPreview(null);
      updateImportButtonState();
      showImportFeedback("Unable to read the selected CSV file.", "error");
    }
  }

  function resetImportState() {
    selectedFile = null;
    lastPreview = null;
    importCompleted = false;
    isImporting = false;
    if (fileInput) fileInput.value = "";
    if (fileNameEl) fileNameEl.textContent = "No file selected";
    if (clearBtn) clearBtn.hidden = true;
    renderPreview(null);
    updateImportButtonState();
    showImportFeedback("", "info");
  }

  async function confirmImport() {
    if (
      isImporting ||
      importCompleted ||
      !selectedFile ||
      !lastPreview ||
      !lastPreview.ok
    )
      return;

    const scope = importScopeEl ? importScopeEl.value : "individual";
    const projectId =
      scope === "project" && importProjectEl ? importProjectEl.value : "";

    if (scope === "project" && !projectId) {
      showImportFeedback(
        "Please select a target project for project import.",
        "error",
      );
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("scope", scope);
    if (projectId) {
      formData.append("project_id", projectId);
    }

    const originalText = confirmImportBtn
      ? confirmImportBtn.textContent
      : "Confirm Import";
    isImporting = true;
    updateImportButtonState();
    if (confirmImportBtn) {
      confirmImportBtn.textContent = "Importing...";
    }
    showImportFeedback("Uploading CSV to server...", "info");

    try {
      const response = await getApiRequest()("/api/tasks/import", {
        method: "POST",
        body: formData,
      });

      const data = await response.json().catch(function () {
        return {};
      });

      if (!response.ok) {
        updateCounters({
          total: lastPreview.rows.length,
          valid: lastPreview.validRows.length,
          invalid: lastPreview.invalidRows.length,
          imported: 0,
          failed: lastPreview.rows.length,
        });
        const msg =
          data.error ||
          (response.status === 404 || response.status === 501
            ? "CSV Import endpoint (/api/tasks/import) is awaiting backend integration (404). No rows were imported."
            : "Failed to import CSV tasks.");
        showImportFeedback(msg, "error");
        return false;
      }

      const importedCount = Number(data.imported_count) || 0;
      const failedCount =
        Number(data.failed_count) || lastPreview.invalidRows.length;
      // Prevent importing the same CSV again
      if (importedCount > 0) {
        importCompleted = true;
      }
      updateCounters({
        total: lastPreview.rows.length,
        valid: lastPreview.validRows.length,
        invalid: lastPreview.invalidRows.length,
        imported: importedCount,
        failed: failedCount,
      });

      if (window.FlowTask && typeof window.FlowTask.fetchTasks === "function") {
        await window.FlowTask.fetchTasks();
      }
      if (
        window.FlowProjects &&
        typeof window.FlowProjects.fetchProjects === "function"
      ) {
        await window.FlowProjects.fetchProjects();
      }

      showImportFeedback(
        data.message ||
          `Imported ${importedCount} task(s); ${failedCount} row(s) failed.`,
        failedCount > 0 ? "info" : "success",
      );
      return true;
    } catch (err) {
      if (!err.message || !err.message.includes("Unauthorized")) {
        showImportFeedback(
          err.message || "Network error during CSV import.",
          "error",
        );
      }
      return false;
    } finally {
      isImporting = false;
      if (confirmImportBtn) {
        confirmImportBtn.textContent = originalText;
      }
      updateImportButtonState();
    }
  }

  function csvCell(value) {
    let s = String(value ?? "");
    if (/^[=+\-@]/.test(s)) {
      s = `'${s}`;
    }
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function getExportRows(scope, projectId) {
    const tasks = getTasks();
    if (scope === "project") {
      return tasks.filter(function (t) {
        return String(t.project_id) === String(projectId);
      });
    }
    return tasks.filter(function (t) {
      return (
        t.project_id === null ||
        t.project_id === undefined ||
        t.project_id === ""
      );
    });
  }

  function buildCsvFromTasks(taskRows) {
    const header = [
      "title",
      "description",
      "status",
      "priority",
      "category",
      "due_date",
      "project_name",
    ];
    const projects = getProjects();
    const lines = [header.join(",")].concat(
      taskRows.map(function (t) {
        let projectName = t.project || "";
        if (!projectName && t.project_id) {
          const p = projects.find(function (item) {
            return String(item.id) === String(t.project_id);
          });
          if (p) projectName = p.name;
        }
        return [
          t.title || "",
          t.description || "",
          t.status || "pending",
          t.priority || "medium",
          t.category || "",
          t.due_date ? String(t.due_date).slice(0, 10) : "",
          projectName,
        ]
          .map(csvCell)
          .join(",");
      }),
    );
    return lines.join("\r\n");
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  async function exportServerCsv() {
    const scope = exportScopeEl ? exportScopeEl.value : "individual";
    const projectId =
      scope === "project" && exportProjectEl ? exportProjectEl.value : "";

    if (scope === "project" && !projectId) {
      showFeedback(
        exportFeedbackEl,
        "Please select a project to export its tasks.",
        "error",
      );
      return false;
    }

    const params = new URLSearchParams({ scope: scope });
    if (projectId) params.set("project_id", projectId);

    if (exportServerBtn) exportServerBtn.disabled = true;
    showFeedback(
      exportFeedbackEl,
      "Requesting CSV export from server...",
      "info",
    );

    try {
      const response = await getApiRequest()(
        `/api/tasks/export?${params.toString()}`,
        { method: "GET" },
      );

      if (!response.ok) {
        const errData = await response.json().catch(function () {
          return {};
        });
        const msg =
          errData.error ||
          (response.status === 404 || response.status === 501
            ? "CSV Export endpoint (/api/tasks/export) is awaiting backend integration (404)."
            : "Unable to export tasks from server.");
        showFeedback(exportFeedbackEl, msg, "error");
        return false;
      }

      const blob = await response.blob();
      const filename =
        scope === "project"
          ? `flowtask-project-${projectId}-tasks.csv`
          : "flowtask-individual-tasks.csv";
      triggerBlobDownload(blob, filename);
      showFeedback(
        exportFeedbackEl,
        `Downloaded ${filename} from server.`,
        "success",
      );
      return true;
    } catch (err) {
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(
          exportFeedbackEl,
          err.message || "Network error during CSV export.",
          "error",
        );
      }
      return false;
    } finally {
      if (exportServerBtn) exportServerBtn.disabled = false;
    }
  }

  function exportLoadedCsv() {
    const scope = exportScopeEl ? exportScopeEl.value : "individual";
    const projectId =
      scope === "project" && exportProjectEl ? exportProjectEl.value : "";

    if (scope === "project" && !projectId) {
      showFeedback(
        exportFeedbackEl,
        "Please select a project to export its tasks.",
        "error",
      );
      return null;
    }

    const rows = getExportRows(scope, projectId);
    const csvText = buildCsvFromTasks(rows);
    const filename =
      scope === "project"
        ? `flowtask-project-${projectId}-loaded-tasks.csv`
        : "flowtask-individual-loaded-tasks.csv";
    triggerBlobDownload(
      new Blob([csvText], { type: "text/csv;charset=utf-8" }),
      filename,
    );
    showFeedback(
      exportFeedbackEl,
      `Exported ${rows.length} loaded ${scope === "project" ? "project" : "individual"} task(s) to ${filename}.`,
      "success",
    );
    return { filename: filename, count: rows.length, csv: csvText };
  }

  // Event Bindings
  if (importScopeEl) importScopeEl.addEventListener("change", syncScopeFields);
  if (importProjectEl)
    importProjectEl.addEventListener("change", updateImportButtonState);
  if (exportScopeEl) exportScopeEl.addEventListener("change", syncScopeFields);

  if (fileInput) {
    fileInput.addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (file) handleCsvFile(file);
    });
  }

  if (dropzone) {
    ["dragenter", "dragover"].forEach(function (type) {
      dropzone.addEventListener(type, function (event) {
        event.preventDefault();
        dropzone.classList.add("is-dragging");
      });
    });

    ["dragleave", "drop"].forEach(function (type) {
      dropzone.addEventListener(type, function (event) {
        event.preventDefault();
        dropzone.classList.remove("is-dragging");
      });
    });

    dropzone.addEventListener("drop", function (event) {
      const file = event.dataTransfer && event.dataTransfer.files[0];
      if (file) handleCsvFile(file);
    });
  }

  if (confirmImportBtn)
    confirmImportBtn.addEventListener("click", confirmImport);
  if (clearBtn) clearBtn.addEventListener("click", resetImportState);
  if (exportServerBtn)
    exportServerBtn.addEventListener("click", exportServerCsv);
  if (exportLocalBtn) exportLocalBtn.addEventListener("click", exportLoadedCsv);

  document.addEventListener("flowtask:projects-updated", syncProjectDropdowns);

  syncProjectDropdowns();
  syncScopeFields();

  window.FlowCSV = {
    parseCsv: parseCsv,
    validateCsvText: validateCsvText,
    handleCsvFile: handleCsvFile,
    confirmImport: confirmImport,
    resetImportState: resetImportState,
    csvCell: csvCell,
    getExportRows: getExportRows,
    buildCsvFromTasks: buildCsvFromTasks,
    exportServerCsv: exportServerCsv,
    exportLoadedCsv: exportLoadedCsv,
    getLastPreview: function () {
      return lastPreview;
    },
  };
});
