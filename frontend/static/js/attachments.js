/**
 * FlowTask - Task Attachments Manager (Task 4 Phase 1)
 * Integrates with /api/tasks/<task_id>/attachments endpoints:
 * - Multiple file upload via file picker or drag-and-drop (multipart FormData)
 * - Client-side extension + 10 MB cumulative per-task size validation
 * - Authenticated preview (images, PDFs, videos, CSV text) via Blob fetch
 * - Authenticated file download (?download=true) and deletion confirmation
 */

document.addEventListener("DOMContentLoaded", function () {
  const taskSelect = document.getElementById("attachment-task");
  const dropzone = document.getElementById("attachment-dropzone");
  const fileInput = document.getElementById("attachment-files");
  const feedbackEl = document.getElementById("attachment-feedback");
  const listEl = document.getElementById("attachment-list");
  const quotaEl = document.getElementById("attachment-quota");
  const quotaTextEl = document.getElementById("attachment-quota-text");
  const quotaBarEl = document.getElementById("attachment-quota-bar");
  const quotaProgressbar = document.getElementById(
    "attachment-quota-progressbar",
  );

  // Preview Modal Elements
  const previewModal = document.getElementById("attachment-preview-modal");
  const previewTitleEl = document.getElementById("attachment-preview-title");
  const previewMetaEl = document.getElementById("attachment-preview-meta");
  const previewBodyEl = document.getElementById("attachment-preview-body");
  const previewErrorEl = document.getElementById("attachment-preview-error");
  const closePreviewBtn = document.getElementById("close-preview-modal");
  const closePreviewFooterBtn = document.getElementById(
    "close-preview-footer-btn",
  );
  const previewDownloadBtn = document.getElementById("preview-download-btn");

  // Delete Attachment Modal Elements
  const deleteModal = document.getElementById("delete-attachment-modal");
  const deleteTargetEl = document.getElementById("delete-attachment-target");
  const deleteFeedbackEl = document.getElementById(
    "delete-attachment-feedback",
  );
  const confirmDeleteBtn = document.getElementById(
    "confirm-delete-attachment-btn",
  );
  const cancelDeleteBtn = document.getElementById(
    "cancel-delete-attachment-modal",
  );
  const closeDeleteBtn = document.getElementById(
    "close-delete-attachment-modal",
  );

  if (!taskSelect || !listEl) return;

  const MAX_TASK_ATTACHMENTS_BYTES = 10 * 1024 * 1024; // 10 MB
  const ALLOWED_EXTENSIONS = new Set([
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
    ".pdf",
    ".csv",
    ".xls",
    ".xlsx",
    ".mp4",
    ".webm",
    ".mov",
  ]);
  const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp"]);
  const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov"]);

  let selectedTaskId = "";
  let attachments = [];
  let isUploading = false;
  let activePreviewObjectUrl = null;
  let activePreviewAttachment = null;
  let pendingDeleteAttachment = null;
  let lastFocusedElement = null;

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

  function formatDate(dateStr) {
    if (
      window.FlowTask &&
      typeof window.FlowTask.formatDisplayDate === "function"
    ) {
      return window.FlowTask.formatDisplayDate(dateStr);
    }
    return dateStr ? String(dateStr).slice(0, 10) : "Unknown date";
  }

  function getTasks() {
    if (window.FlowTask && typeof window.FlowTask.getTasks === "function") {
      return window.FlowTask.getTasks() || [];
    }
    return [];
  }

  function getExtension(filename) {
    const name = String(filename || "").trim();
    const dotIndex = name.lastIndexOf(".");
    if (dotIndex <= 0) return "";
    return name.slice(dotIndex).toLowerCase();
  }

  function formatBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num >= 1024 * 1024) {
      return `${(num / (1024 * 1024)).toFixed(2)} MB`;
    }
    if (num >= 1024) {
      return `${(num / 1024).toFixed(1)} KB`;
    }
    return `${num} B`;
  }

  function getCategoryLabel(att) {
    const ext = getExtension(att.original_filename);
    const mime = String(att.file_type || "").toLowerCase();
    if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith("image/")) return "Image";
    if (ext === ".pdf" || mime === "application/pdf") return "PDF";
    if (
      ext === ".csv" ||
      ext === ".xls" ||
      ext === ".xlsx" ||
      mime.includes("spreadsheet") ||
      mime.includes("excel") ||
      mime.includes("csv")
    ) {
      return "Spreadsheet";
    }
    if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith("video/")) return "Video";
    return att.file_type || "File";
  }

  function showFeedback(message, type) {
    if (!feedbackEl) return;
    if (!message) {
      feedbackEl.hidden = true;
      feedbackEl.textContent = "";
      feedbackEl.className = "task4-feedback";
      return;
    }
    feedbackEl.hidden = false;
    feedbackEl.className = `task4-feedback feedback-${type || "info"}`;
    feedbackEl.textContent = message;
  }

  function updateDropzoneAvailability() {
    const enabled = Boolean(selectedTaskId) && !isUploading;
    if (fileInput) fileInput.disabled = !enabled;
    if (dropzone) {
      dropzone.classList.toggle("is-disabled", !enabled);
      dropzone.setAttribute("aria-disabled", String(!enabled));
    }
  }

  function renderQuota() {
    if (!quotaEl) return;
    if (!selectedTaskId) {
      quotaEl.hidden = true;
      return;
    }
    quotaEl.hidden = false;
    const usedBytes = attachments.reduce(function (sum, att) {
      return sum + (Number(att.file_size) || 0);
    }, 0);
    const pct = Math.min(
      100,
      Math.round((usedBytes / MAX_TASK_ATTACHMENTS_BYTES) * 100),
    );
    const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);
    if (quotaTextEl) {
      quotaTextEl.textContent = `${usedMb} MB / 10.00 MB used`;
    }
    if (quotaBarEl) {
      quotaBarEl.style.width = `${pct}%`;
      quotaBarEl.classList.toggle("is-near-limit", pct >= 80 && pct < 100);
      quotaBarEl.classList.toggle("is-at-limit", pct >= 100);
    }
    if (quotaProgressbar) {
      quotaProgressbar.setAttribute("aria-valuenow", String(pct));
    }
  }

  function renderAttachmentList() {
    renderQuota();
    updateDropzoneAvailability();

    if (!selectedTaskId) {
      listEl.innerHTML =
        '<div class="task4-empty">Select a task to view or upload attachments.</div>';
      return;
    }

    if (!attachments.length) {
      listEl.innerHTML =
        '<div class="task4-empty">No attachments for this task yet. Drag and drop files above to upload.</div>';
      return;
    }

    listEl.innerHTML = attachments
      .map(function (att) {
        const category = getCategoryLabel(att);
        const sizeLabel = formatBytes(att.file_size);
        const dateLabel = formatDate(att.uploaded_at);
        const attId = escapeHtml(String(att.id));
        const name = escapeHtml(att.original_filename);

        return `
          <div class="task4-attachment" data-attachment-id="${attId}">
            <div class="task4-attachment-info">
              <strong>${name}</strong>
              <small class="muted">
                ${escapeHtml(category)} (${escapeHtml(att.file_type || "unknown")}) · ${escapeHtml(sizeLabel)} · Uploaded ${escapeHtml(dateLabel)}
              </small>
            </div>
            <div class="task4-attachment-actions">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-preview-attachment="${attId}"
              >
                Preview
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-download-attachment="${attId}"
              >
                Download
              </button>
              <button
                type="button"
                class="btn btn-danger-soft btn-sm"
                data-delete-attachment="${attId}"
              >
                Delete
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function syncTaskSelector() {
    const tasks = getTasks();
    const previous = selectedTaskId;

    taskSelect.innerHTML =
      '<option value="">Select a task</option>' +
      tasks
        .map(function (t) {
          return `<option value="${escapeHtml(String(t.id))}">${escapeHtml(t.title)}</option>`;
        })
        .join("");

    const stillExists =
      previous &&
      tasks.some(function (t) {
        return String(t.id) === String(previous);
      });

    if (stillExists) {
      taskSelect.value = String(previous);
      selectedTaskId = String(previous);
    } else {
      selectedTaskId = "";
      attachments = [];
      taskSelect.value = "";
      renderAttachmentList();
    }
  }

  async function fetchAttachments(taskId) {
    if (!taskId) {
      attachments = [];
      renderAttachmentList();
      return;
    }

    listEl.innerHTML =
      '<div class="task4-empty">Loading attachments...</div>';
    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest(
        `/api/tasks/${encodeURIComponent(taskId)}/attachments`,
        { method: "GET" },
      );

      if (!response.ok) {
        const errData = await response.json().catch(function () {
          return {};
        });
        throw new Error(
          errData.error ||
            (response.status === 404
              ? "Task attachment endpoint is not available on this server yet (404)."
              : "Unable to load task attachments."),
        );
      }

      const data = await response.json();
      attachments = Array.isArray(data) ? data : [];
      renderAttachmentList();
    } catch (err) {
      attachments = [];
      renderAttachmentList();
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(
          err.message || "Error loading attachments from server.",
          "error",
        );
      }
    }
  }

  function validateFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!selectedTaskId) {
      return { valid: false, error: "Please select a task first.", files: [] };
    }
    if (!files.length) {
      return {
        valid: false,
        error: "No files selected for upload.",
        files: [],
      };
    }

    let incomingBytes = 0;
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const ext = getExtension(file.name);
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return {
          valid: false,
          error: `Unsupported file type "${ext || file.name}". Allowed: images, PDF, CSV, XLS/XLSX, and MP4/WEBM/MOV videos.`,
          files: [],
        };
      }
      incomingBytes += Number(file.size) || 0;
    }

    const existingBytes = attachments.reduce(function (sum, att) {
      return sum + (Number(att.file_size) || 0);
    }, 0);

    if (existingBytes + incomingBytes > MAX_TASK_ATTACHMENTS_BYTES) {
      const remaining = Math.max(0, MAX_TASK_ATTACHMENTS_BYTES - existingBytes);
      return {
        valid: false,
        error: `Total attachment size for this task cannot exceed 10 MB (${formatBytes(remaining)} remaining).`,
        files: [],
      };
    }

    return { valid: true, error: "", files: files };
  }

  async function uploadFiles(fileList) {
    const check = validateFiles(fileList);
    if (!check.valid) {
      showFeedback(check.error, "error");
      if (fileInput) fileInput.value = "";
      return false;
    }

    const formData = new FormData();
    check.files.forEach(function (file) {
      formData.append("files", file);
    });

    isUploading = true;
    updateDropzoneAvailability();
    showFeedback(
      `Uploading ${check.files.length} file(s)...`,
      "info",
    );

    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest(
        `/api/tasks/${encodeURIComponent(selectedTaskId)}/attachments`,
        {
          method: "POST",
          body: formData,
        },
      );

      const data = await response.json().catch(function () {
        return {};
      });

      if (!response.ok) {
        throw new Error(
          data.error ||
            (response.status === 404
              ? "Task attachment upload endpoint is not available on this server yet (404)."
              : "Failed to upload attachments."),
        );
      }

      if (Array.isArray(data.attachments)) {
        attachments = data.attachments.concat(attachments);
        renderAttachmentList();
      } else {
        await fetchAttachments(selectedTaskId);
      }

      showFeedback(
        data.message || `${check.files.length} attachment(s) uploaded.`,
        "success",
      );
      return true;
    } catch (err) {
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(
          err.message || "Network error while uploading attachments.",
          "error",
        );
      }
      return false;
    } finally {
      isUploading = false;
      if (fileInput) fileInput.value = "";
      updateDropzoneAvailability();
    }
  }

  async function fetchAttachmentBlob(attachmentId, asDownload) {
    const apiRequest = getApiRequest();
    const query = asDownload ? "?download=true" : "";
    const response = await apiRequest(
      `/api/tasks/${encodeURIComponent(selectedTaskId)}/attachments/${encodeURIComponent(attachmentId)}/download${query}`,
      { method: "GET" },
    );

    if (!response.ok) {
      const errData = await response.json().catch(function () {
        return {};
      });
      throw new Error(errData.error || "Unable to retrieve attachment file.");
    }

    return response.blob();
  }

  async function downloadAttachment(attachment) {
    if (!attachment || !selectedTaskId) return;
    showFeedback(`Downloading "${attachment.original_filename}"...`, "info");

    try {
      const blob = await fetchAttachmentBlob(attachment.id, true);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.original_filename || "attachment";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      showFeedback(
        `Downloaded "${attachment.original_filename}".`,
        "success",
      );
    } catch (err) {
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(err.message || "Failed to download attachment.", "error");
      }
    }
  }

  function revokeActivePreviewUrl() {
    if (activePreviewObjectUrl) {
      URL.revokeObjectURL(activePreviewObjectUrl);
      activePreviewObjectUrl = null;
    }
  }

  function closePreviewModal() {
    if (!previewModal || previewModal.hidden) return;
    previewModal.hidden = true;
    document.body.style.overflow = "";
    revokeActivePreviewUrl();
    if (previewBodyEl) previewBodyEl.innerHTML = "";
    if (previewErrorEl) {
      previewErrorEl.hidden = true;
      previewErrorEl.textContent = "";
    }
    activePreviewAttachment = null;
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  async function openPreviewModal(attachment) {
    if (!attachment || !selectedTaskId || !previewModal) return;

    lastFocusedElement = document.activeElement;
    activePreviewAttachment = attachment;
    revokeActivePreviewUrl();

    if (previewTitleEl) {
      previewTitleEl.textContent = attachment.original_filename || "Attachment";
    }
    if (previewMetaEl) {
      previewMetaEl.textContent = `${getCategoryLabel(attachment)} · ${formatBytes(attachment.file_size)} · Uploaded ${formatDate(attachment.uploaded_at)}`;
    }
    if (previewErrorEl) {
      previewErrorEl.hidden = true;
      previewErrorEl.textContent = "";
    }
    if (previewBodyEl) {
      previewBodyEl.innerHTML =
        '<div class="empty-state loading-state"><div class="loading-spinner"></div><p>Loading secure preview...</p></div>';
    }

    previewModal.hidden = false;
    document.body.style.overflow = "hidden";
    if (closePreviewBtn) closePreviewBtn.focus();

    try {
      const blob = await fetchAttachmentBlob(attachment.id, false);
      const ext = getExtension(attachment.original_filename);
      const mime = String(attachment.file_type || blob.type || "").toLowerCase();

      if (ext === ".csv" || mime.includes("csv")) {
        const text = await blob.text();
        const snippet = text.slice(0, 50000);
        if (previewBodyEl) {
          previewBodyEl.innerHTML = `<pre class="attachment-preview-text">${escapeHtml(snippet || "(Empty CSV file)")}</pre>`;
        }
        return;
      }

      if (ext === ".xls" || ext === ".xlsx") {
        if (previewBodyEl) {
          previewBodyEl.innerHTML =
            '<div class="empty-state-content"><p class="muted">Direct browser preview is not supported for Excel spreadsheets. Click <strong>Download File</strong> below to view it.</p></div>';
        }
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      activePreviewObjectUrl = objectUrl;

      if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith("image/")) {
        if (previewBodyEl) {
          previewBodyEl.innerHTML = `<img src="${objectUrl}" alt="${escapeHtml(attachment.original_filename)}" />`;
        }
      } else if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith("video/")) {
        if (previewBodyEl) {
          previewBodyEl.innerHTML = `<video controls src="${objectUrl}"></video>`;
        }
      } else if (ext === ".pdf" || mime === "application/pdf") {
        if (previewBodyEl) {
          previewBodyEl.innerHTML = `<iframe src="${objectUrl}" title="${escapeHtml(attachment.original_filename)}"></iframe>`;
        }
      } else {
        if (previewBodyEl) {
          previewBodyEl.innerHTML =
            '<div class="empty-state-content"><p class="muted">Preview is unavailable for this file type. Click <strong>Download File</strong> below.</p></div>';
        }
      }
    } catch (err) {
      if (previewBodyEl) previewBodyEl.innerHTML = "";
      if (previewErrorEl) {
        previewErrorEl.hidden = false;
        previewErrorEl.textContent =
          err.message || "Unable to load attachment preview.";
      }
    }
  }

  function openDeleteAttachmentModal(attachment) {
    if (!attachment || !deleteModal) return;
    lastFocusedElement = document.activeElement;
    pendingDeleteAttachment = attachment;
    if (deleteTargetEl) {
      deleteTargetEl.textContent = `Are you sure you want to permanently delete "${attachment.original_filename}"?`;
    }
    if (deleteFeedbackEl) {
      deleteFeedbackEl.hidden = true;
      deleteFeedbackEl.textContent = "";
    }
    if (confirmDeleteBtn) {
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = "Delete Attachment";
    }
    deleteModal.hidden = false;
    document.body.style.overflow = "hidden";
    if (confirmDeleteBtn) confirmDeleteBtn.focus();
  }

  function closeDeleteAttachmentModal() {
    if (!deleteModal || deleteModal.hidden) return;
    deleteModal.hidden = true;
    document.body.style.overflow = "";
    pendingDeleteAttachment = null;
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  async function confirmDeleteAttachment() {
    if (!pendingDeleteAttachment || !selectedTaskId) return;
    const target = pendingDeleteAttachment;

    if (confirmDeleteBtn) {
      confirmDeleteBtn.disabled = true;
      confirmDeleteBtn.textContent = "Deleting...";
    }

    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest(
        `/api/tasks/${encodeURIComponent(selectedTaskId)}/attachments/${encodeURIComponent(target.id)}`,
        { method: "DELETE" },
      );

      const data = await response.json().catch(function () {
        return {};
      });

      if (!response.ok) {
        throw new Error(data.error || "Failed to delete attachment.");
      }

      attachments = attachments.filter(function (att) {
        return String(att.id) !== String(target.id);
      });
      closeDeleteAttachmentModal();
      renderAttachmentList();
      showFeedback(
        data.message || `Deleted "${target.original_filename}".`,
        "success",
      );
    } catch (err) {
      if (deleteFeedbackEl) {
        deleteFeedbackEl.hidden = false;
        deleteFeedbackEl.textContent =
          err.message || "Network error while deleting attachment.";
      }
      if (confirmDeleteBtn) {
        confirmDeleteBtn.disabled = false;
        confirmDeleteBtn.textContent = "Delete Attachment";
      }
    }
  }

  function selectTask(taskId) {
    const idStr = taskId ? String(taskId) : "";
    selectedTaskId = idStr;
    syncTaskSelector();
    if (selectedTaskId) {
      taskSelect.value = selectedTaskId;
    }
    showFeedback("", "info");
    fetchAttachments(selectedTaskId);
  }

  // Event Listeners
  taskSelect.addEventListener("change", function () {
    selectedTaskId = taskSelect.value;
    if (fileInput) fileInput.value = "";
    showFeedback("", "info");
    fetchAttachments(selectedTaskId);
  });

  if (fileInput) {
    fileInput.addEventListener("change", function (event) {
      if (event.target.files && event.target.files.length) {
        uploadFiles(event.target.files);
      }
    });
  }

  if (dropzone) {
    ["dragenter", "dragover"].forEach(function (type) {
      dropzone.addEventListener(type, function (event) {
        event.preventDefault();
        if (!selectedTaskId || isUploading) return;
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
      if (!selectedTaskId || isUploading) {
        if (!selectedTaskId) {
          showFeedback("Please select a task before dropping files.", "error");
        }
        return;
      }
      const files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) {
        uploadFiles(files);
      }
    });
  }

  listEl.addEventListener("click", function (event) {
    const previewBtn = event.target.closest("[data-preview-attachment]");
    if (previewBtn) {
      const att = attachments.find(function (a) {
        return String(a.id) === String(previewBtn.dataset.previewAttachment);
      });
      if (att) openPreviewModal(att);
      return;
    }

    const downloadBtn = event.target.closest("[data-download-attachment]");
    if (downloadBtn) {
      const att = attachments.find(function (a) {
        return String(a.id) === String(downloadBtn.dataset.downloadAttachment);
      });
      if (att) downloadAttachment(att);
      return;
    }

    const deleteBtn = event.target.closest("[data-delete-attachment]");
    if (deleteBtn) {
      const att = attachments.find(function (a) {
        return String(a.id) === String(deleteBtn.dataset.deleteAttachment);
      });
      if (att) openDeleteAttachmentModal(att);
    }
  });

  if (closePreviewBtn) {
    closePreviewBtn.addEventListener("click", closePreviewModal);
  }
  if (closePreviewFooterBtn) {
    closePreviewFooterBtn.addEventListener("click", closePreviewModal);
  }
  if (previewModal) {
    previewModal.addEventListener("click", function (event) {
      if (event.target === previewModal) closePreviewModal();
    });
  }
  if (previewDownloadBtn) {
    previewDownloadBtn.addEventListener("click", function () {
      if (activePreviewAttachment) {
        downloadAttachment(activePreviewAttachment);
      }
    });
  }

  if (closeDeleteBtn) {
    closeDeleteBtn.addEventListener("click", closeDeleteAttachmentModal);
  }
  if (cancelDeleteBtn) {
    cancelDeleteBtn.addEventListener("click", closeDeleteAttachmentModal);
  }
  if (deleteModal) {
    deleteModal.addEventListener("click", function (event) {
      if (event.target === deleteModal) closeDeleteAttachmentModal();
    });
  }
  if (confirmDeleteBtn) {
    confirmDeleteBtn.addEventListener("click", confirmDeleteAttachment);
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      if (previewModal && !previewModal.hidden) {
        closePreviewModal();
      } else if (deleteModal && !deleteModal.hidden) {
        closeDeleteAttachmentModal();
      }
    }
  });

  document.addEventListener("flowtask:tasks-updated", function () {
    syncTaskSelector();
  });

  syncTaskSelector();
  renderAttachmentList();

  window.FlowAttachments = {
    selectTask: selectTask,
    fetchAttachments: fetchAttachments,
    uploadFiles: uploadFiles,
    validateFiles: validateFiles,
    renderAttachmentList: renderAttachmentList,
    downloadAttachment: downloadAttachment,
    openPreviewModal: openPreviewModal,
    closePreviewModal: closePreviewModal,
    getAttachments: function () {
      return attachments;
    },
  };
});
