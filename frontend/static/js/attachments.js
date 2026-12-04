/**
 * FlowTask - Task & Project Attachments Manager (Task 4)
 * Uses a shared parameterized controller so Task Attachments (10 MB limit,
 * /api/tasks/<id>/attachments) and Project Attachments (50 MB limit,
 * /api/projects/<id>/attachments) stay strictly isolated without duplicate logic.
 */

document.addEventListener("DOMContentLoaded", function () {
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

  // Shared Preview & Delete Confirmation Modals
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

  let activePreviewObjectUrl = null;
  let activePreviewContext = null; // { controller, attachment }
  let pendingDeleteContext = null; // { controller, attachment }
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
    activePreviewContext = null;
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  async function openPreviewModal(controller, attachment) {
    if (!controller || !attachment || !previewModal) return;

    lastFocusedElement = document.activeElement;
    activePreviewContext = { controller: controller, attachment: attachment };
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
      const blob = await controller.fetchAttachmentBlob(attachment.id, false);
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

  function openDeleteAttachmentModal(controller, attachment) {
    if (!controller || !attachment || !deleteModal) return;
    lastFocusedElement = document.activeElement;
    pendingDeleteContext = { controller: controller, attachment: attachment };
    if (deleteTargetEl) {
      deleteTargetEl.textContent = `Are you sure you want to permanently delete "${attachment.original_filename}" from this ${controller.entityLabel}?`;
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
    pendingDeleteContext = null;
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  async function confirmDeleteAttachment() {
    if (!pendingDeleteContext) return;
    const { controller, attachment } = pendingDeleteContext;

    if (confirmDeleteBtn) {
      confirmDeleteBtn.disabled = true;
      confirmDeleteBtn.textContent = "Deleting...";
    }

    try {
      await controller.deleteAttachmentById(attachment.id);
      closeDeleteAttachmentModal();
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

  if (closePreviewBtn) closePreviewBtn.addEventListener("click", closePreviewModal);
  if (closePreviewFooterBtn)
    closePreviewFooterBtn.addEventListener("click", closePreviewModal);
  if (previewModal) {
    previewModal.addEventListener("click", function (event) {
      if (event.target === previewModal) closePreviewModal();
    });
  }
  if (previewDownloadBtn) {
    previewDownloadBtn.addEventListener("click", function () {
      if (activePreviewContext) {
        activePreviewContext.controller.downloadAttachment(
          activePreviewContext.attachment,
        );
      }
    });
  }

  if (closeDeleteBtn)
    closeDeleteBtn.addEventListener("click", closeDeleteAttachmentModal);
  if (cancelDeleteBtn)
    cancelDeleteBtn.addEventListener("click", closeDeleteAttachmentModal);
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

  function uploadFormDataWithProgress(endpoint, formData, onProgress) {
    if (
      typeof XMLHttpRequest === "undefined" ||
      window.__FLOWTASK_DISABLE_XHR_UPLOAD__
    ) {
      return getApiRequest()(endpoint, {
        method: "POST",
        body: formData,
      }).then(async function (res) {
        const data = await res.json().catch(function () {
          return {};
        });
        return { ok: res.ok, status: res.status, data: data };
      });
    }

    return new Promise(function (resolve, reject) {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);

      const token = window.FlowAuth ? window.FlowAuth.getToken() : null;
      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      if (xhr.upload && typeof onProgress === "function") {
        xhr.upload.addEventListener("progress", function (event) {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        });
      }

      xhr.addEventListener("load", function () {
        if (xhr.status === 401) {
          if (window.FlowAuth) window.FlowAuth.logout("/login");
          reject(new Error("Unauthorized - session expired"));
          return;
        }
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || "{}");
        } catch (e) {
          data = {};
        }
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          data: data,
        });
      });

      xhr.addEventListener("error", function () {
        reject(new Error("Network error while uploading attachments."));
      });

      xhr.send(formData);
    });
  }

  function createAttachmentController(config) {
    const selectEl = document.getElementById(config.selectId);
    const dropzone = document.getElementById(config.dropzoneId);
    const fileInput = document.getElementById(config.fileInputId);
    const feedbackEl = document.getElementById(config.feedbackId);
    const listEl = document.getElementById(config.listId);
    const quotaEl = document.getElementById(config.quotaId);
    const quotaTextEl = document.getElementById(config.quotaTextId);
    const quotaBarEl = document.getElementById(config.quotaBarId);
    const quotaProgressbar = document.getElementById(config.quotaProgressbarId);

    // Optional staging elements (used by Project Attachments)
    const stagedPanelEl = config.stagedPanelId
      ? document.getElementById(config.stagedPanelId)
      : null;
    const stagedSummaryEl = config.stagedSummaryId
      ? document.getElementById(config.stagedSummaryId)
      : null;
    const stagedListEl = config.stagedListId
      ? document.getElementById(config.stagedListId)
      : null;
    const uploadStagedBtn = config.uploadStagedBtnId
      ? document.getElementById(config.uploadStagedBtnId)
      : null;
    const clearStagedBtn = config.clearStagedBtnId
      ? document.getElementById(config.clearStagedBtnId)
      : null;
    const progressWrapEl = config.uploadProgressId
      ? document.getElementById(config.uploadProgressId)
      : null;
    const progressBarEl = config.uploadBarId
      ? document.getElementById(config.uploadBarId)
      : null;
    const progressPercentEl = config.uploadPercentId
      ? document.getElementById(config.uploadPercentId)
      : null;

    if (!selectEl || !listEl) return null;

    const maxTotalBytes = config.maxTotalBytes;
    const maxMbLabel = (maxTotalBytes / (1024 * 1024)).toFixed(2);
    const cacheByEntity = new Map();

    let selectedEntityId = "";
    let attachments = [];
    let stagedFiles = [];
    let isUploading = false;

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
      const enabled = Boolean(selectedEntityId) && !isUploading;
      if (fileInput) fileInput.disabled = !enabled;
      if (dropzone) {
        dropzone.classList.toggle("is-disabled", !enabled);
        dropzone.setAttribute("aria-disabled", String(!enabled));
      }
      if (uploadStagedBtn) {
        uploadStagedBtn.disabled = !enabled || stagedFiles.length === 0;
      }
      if (clearStagedBtn) {
        clearStagedBtn.disabled = isUploading;
      }
    }

    function renderQuota() {
      if (!quotaEl) return;
      if (!selectedEntityId) {
        quotaEl.hidden = true;
        return;
      }
      quotaEl.hidden = false;
      const usedBytes = attachments.reduce(function (sum, att) {
        return sum + (Number(att.file_size) || 0);
      }, 0);
      const pct = Math.min(100, Math.round((usedBytes / maxTotalBytes) * 100));
      const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);
      if (quotaTextEl) {
        quotaTextEl.textContent = `${usedMb} MB / ${maxMbLabel} MB used`;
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

    function renderStagedFiles() {
      if (!stagedPanelEl || !stagedListEl) return;
      if (!stagedFiles.length || !selectedEntityId) {
        stagedPanelEl.hidden = true;
        stagedListEl.innerHTML = "";
        updateDropzoneAvailability();
        return;
      }
      stagedPanelEl.hidden = false;
      const stagedBytes = stagedFiles.reduce(function (sum, f) {
        return sum + (Number(f.size) || 0);
      }, 0);
      if (stagedSummaryEl) {
        stagedSummaryEl.textContent = `${stagedFiles.length} file(s) selected · ${formatBytes(stagedBytes)}`;
      }
      stagedListEl.innerHTML = stagedFiles
        .map(function (file, idx) {
          return `
            <div class="task4-staged-item" data-staged-idx="${idx}">
              <span>
                <strong>${escapeHtml(file.name)}</strong>
                <span class="muted"> · ${escapeHtml(formatBytes(file.size))}</span>
              </span>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-remove-staged="${idx}"
                ${isUploading ? "disabled" : ""}
              >
                Remove
              </button>
            </div>
          `;
        })
        .join("");
      updateDropzoneAvailability();
    }

    function setUploadProgress(percent, visible) {
      if (!progressWrapEl) return;
      progressWrapEl.hidden = !visible;
      if (progressBarEl) progressBarEl.style.width = `${percent}%`;
      if (progressPercentEl) progressPercentEl.textContent = `${percent}%`;
    }

    function renderAttachmentList() {
      renderQuota();
      renderStagedFiles();
      updateDropzoneAvailability();

      if (!selectedEntityId) {
        listEl.innerHTML = `<div class="task4-empty">Select a ${escapeHtml(config.entityLabel)} to view or upload attachments.</div>`;
        return;
      }

      if (!attachments.length) {
        listEl.innerHTML = `<div class="task4-empty">No attachments for this ${escapeHtml(config.entityLabel)} yet. Drag and drop files above to upload.</div>`;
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

    function syncSelector() {
      const entities = config.getEntities() || [];
      const previous = selectedEntityId;

      selectEl.innerHTML =
        `<option value="">Select a ${escapeHtml(config.entityLabel)}</option>` +
        entities
          .map(function (item) {
            const label = item[config.labelField] || `#${item.id}`;
            return `<option value="${escapeHtml(String(item.id))}">${escapeHtml(label)}</option>`;
          })
          .join("");

      const stillExists =
        previous &&
        entities.some(function (item) {
          return String(item.id) === String(previous);
        });

      if (stillExists) {
        selectEl.value = String(previous);
        selectedEntityId = String(previous);
      } else {
        selectedEntityId = "";
        attachments = [];
        stagedFiles = [];
        selectEl.value = "";
        renderAttachmentList();
      }
    }

    async function fetchAttachments(entityId) {
      if (!entityId) {
        attachments = [];
        renderAttachmentList();
        return;
      }

      listEl.innerHTML =
        '<div class="task4-empty">Loading attachments...</div>';
      try {
        const response = await getApiRequest()(config.buildBaseUrl(entityId), {
          method: "GET",
        });

        if (!response.ok) {
          const errData = await response.json().catch(function () {
            return {};
          });
          throw new Error(
            errData.error ||
              (response.status === 404
                ? `${config.titleLabel} endpoint is awaiting backend integration (404).`
                : `Unable to load ${config.entityLabel} attachments.`),
          );
        }

        const data = await response.json();
        attachments = Array.isArray(data) ? data : [];
        cacheByEntity.set(String(entityId), attachments);
        renderAttachmentList();
        if (config.updatedEventName) {
          document.dispatchEvent(new CustomEvent(config.updatedEventName));
        }
      } catch (err) {
        attachments = [];
        renderAttachmentList();
        if (!err.message || !err.message.includes("Unauthorized")) {
          showFeedback(
            err.message || `Error loading ${config.entityLabel} attachments.`,
            "error",
          );
        }
      }
    }

    function validateFiles(fileList, existingAdditionalBytes = 0) {
      const files = Array.from(fileList || []);
      if (!selectedEntityId) {
        return {
          valid: false,
          error: `Please select a ${config.entityLabel} first.`,
          files: [],
        };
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

      if (existingBytes + existingAdditionalBytes + incomingBytes > maxTotalBytes) {
        const remaining = Math.max(
          0,
          maxTotalBytes - existingBytes - existingAdditionalBytes,
        );
        const limitMb = Math.round(maxTotalBytes / (1024 * 1024));
        return {
          valid: false,
          error: `Total attachment size for this ${config.entityLabel} cannot exceed ${limitMb} MB (${formatBytes(remaining)} remaining).`,
          files: [],
        };
      }

      return { valid: true, error: "", files: files };
    }

    function stageFiles(fileList) {
      const currentStagedBytes = stagedFiles.reduce(function (sum, f) {
        return sum + (Number(f.size) || 0);
      }, 0);
      const check = validateFiles(fileList, currentStagedBytes);
      if (!check.valid) {
        showFeedback(check.error, "error");
        if (fileInput) fileInput.value = "";
        return false;
      }
      stagedFiles = stagedFiles.concat(check.files);
      if (fileInput) fileInput.value = "";
      showFeedback(
        `Added ${check.files.length} file(s) to upload queue.`,
        "info",
      );
      renderStagedFiles();
      return true;
    }

    async function uploadFiles(fileList) {
      const filesToCheck =
        fileList !== undefined ? fileList : stagedFiles;
      const check = validateFiles(filesToCheck, 0);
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
      setUploadProgress(0, Boolean(progressWrapEl));
      showFeedback(`Uploading ${check.files.length} file(s)...`, "info");

      try {
        const result = await uploadFormDataWithProgress(
          config.buildBaseUrl(selectedEntityId),
          formData,
          function (pct) {
            setUploadProgress(pct, true);
          },
        );

        if (!result.ok) {
          throw new Error(
            result.data.error ||
              (result.status === 404
                ? `${config.titleLabel} upload endpoint is awaiting backend integration (404).`
                : "Failed to upload attachments."),
          );
        }

        stagedFiles = [];
        if (Array.isArray(result.data.attachments)) {
          attachments = result.data.attachments.concat(attachments);
          cacheByEntity.set(String(selectedEntityId), attachments);
          renderAttachmentList();
        } else {
          await fetchAttachments(selectedEntityId);
        }

        if (config.updatedEventName) {
          document.dispatchEvent(new CustomEvent(config.updatedEventName));
        }

        showFeedback(
          result.data.message || `${check.files.length} attachment(s) uploaded.`,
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
        setUploadProgress(0, false);
        if (fileInput) fileInput.value = "";
        updateDropzoneAvailability();
        renderStagedFiles();
      }
    }

    async function fetchAttachmentBlob(attachmentId, asDownload) {
      const query = asDownload ? "?download=true" : "";
      const response = await getApiRequest()(
        `${config.buildBaseUrl(selectedEntityId)}/${encodeURIComponent(attachmentId)}/download${query}`,
        { method: "GET" },
      );

      if (!response.ok) {
        const errData = await response.json().catch(function () {
          return {};
        });
        throw new Error(
          errData.error ||
            (response.status === 404
              ? `${config.titleLabel} download endpoint is awaiting backend integration (404).`
              : "Unable to retrieve attachment file."),
        );
      }

      return response.blob();
    }

    async function downloadAttachment(attachment) {
      if (!attachment || !selectedEntityId) return;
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

    async function deleteAttachmentById(attachmentId) {
      if (!selectedEntityId) return;
      const response = await getApiRequest()(
        `${config.buildBaseUrl(selectedEntityId)}/${encodeURIComponent(attachmentId)}`,
        { method: "DELETE" },
      );
      const data = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete attachment.");
      }

      const deleted = attachments.find(function (a) {
        return String(a.id) === String(attachmentId);
      });
      attachments = attachments.filter(function (att) {
        return String(att.id) !== String(attachmentId);
      });
      cacheByEntity.set(String(selectedEntityId), attachments);
      renderAttachmentList();
      if (config.updatedEventName) {
        document.dispatchEvent(new CustomEvent(config.updatedEventName));
      }
      showFeedback(
        data.message ||
          `Deleted "${deleted ? deleted.original_filename : "attachment"}".`,
        "success",
      );
    }

    function selectEntity(entityId) {
      const idStr = entityId ? String(entityId) : "";
      selectedEntityId = idStr;
      stagedFiles = [];
      syncSelector();
      if (selectedEntityId) {
        selectEl.value = selectedEntityId;
      }
      showFeedback("", "info");
      fetchAttachments(selectedEntityId);
    }

    // Event Bindings
    selectEl.addEventListener("change", function () {
      selectedEntityId = selectEl.value;
      stagedFiles = [];
      if (fileInput) fileInput.value = "";
      showFeedback("", "info");
      fetchAttachments(selectedEntityId);
    });

    if (fileInput) {
      fileInput.addEventListener("change", function (event) {
        if (event.target.files && event.target.files.length) {
          if (config.stageBeforeUpload) {
            stageFiles(event.target.files);
          } else {
            uploadFiles(event.target.files);
          }
        }
      });
    }

    if (dropzone) {
      ["dragenter", "dragover"].forEach(function (type) {
        dropzone.addEventListener(type, function (event) {
          event.preventDefault();
          if (!selectedEntityId || isUploading) return;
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
        if (!selectedEntityId || isUploading) {
          if (!selectedEntityId) {
            showFeedback(
              `Please select a ${config.entityLabel} before dropping files.`,
              "error",
            );
          }
          return;
        }
        const files = event.dataTransfer && event.dataTransfer.files;
        if (files && files.length) {
          if (config.stageBeforeUpload) {
            stageFiles(files);
          } else {
            uploadFiles(files);
          }
        }
      });
    }

    if (stagedListEl) {
      stagedListEl.addEventListener("click", function (event) {
        const removeBtn = event.target.closest("[data-remove-staged]");
        if (!removeBtn) return;
        const idx = Number(removeBtn.dataset.removeStaged);
        if (!Number.isNaN(idx)) {
          stagedFiles.splice(idx, 1);
          renderStagedFiles();
        }
      });
    }

    if (clearStagedBtn) {
      clearStagedBtn.addEventListener("click", function () {
        stagedFiles = [];
        if (fileInput) fileInput.value = "";
        showFeedback("", "info");
        renderStagedFiles();
      });
    }

    if (uploadStagedBtn) {
      uploadStagedBtn.addEventListener("click", function () {
        uploadFiles();
      });
    }

    listEl.addEventListener("click", function (event) {
      const previewBtn = event.target.closest("[data-preview-attachment]");
      if (previewBtn) {
        const att = attachments.find(function (a) {
          return String(a.id) === String(previewBtn.dataset.previewAttachment);
        });
        if (att) openPreviewModal(controllerApi, att);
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
        if (att) openDeleteAttachmentModal(controllerApi, att);
      }
    });

    document.addEventListener(config.syncEventName, syncSelector);

    const controllerApi = {
      entityLabel: config.entityLabel,
      selectEntity: selectEntity,
      selectTask: selectEntity, // Preserve existing FlowAttachments API
      fetchAttachments: fetchAttachments,
      stageFiles: stageFiles,
      uploadFiles: uploadFiles,
      validateFiles: validateFiles,
      renderAttachmentList: renderAttachmentList,
      downloadAttachment: downloadAttachment,
      deleteAttachmentById: deleteAttachmentById,
      fetchAttachmentBlob: fetchAttachmentBlob,
      openPreviewModal: function (att) {
        return openPreviewModal(controllerApi, att);
      },
      closePreviewModal: closePreviewModal,
      getAttachments: function () {
        return attachments;
      },
      getStagedFiles: function () {
        return stagedFiles;
      },
      getAttachmentsFor: function (entityId) {
        return cacheByEntity.get(String(entityId)) || [];
      },
    };

    syncSelector();
    renderAttachmentList();

    return controllerApi;
  }

  // 1. Task Attachments Controller (10 MB combined limit per task)
  window.FlowAttachments = createAttachmentController({
    entityLabel: "task",
    titleLabel: "Task attachment",
    labelField: "title",
    maxTotalBytes: 10 * 1024 * 1024,
    stageBeforeUpload: false,
    selectId: "attachment-task",
    dropzoneId: "attachment-dropzone",
    fileInputId: "attachment-files",
    feedbackId: "attachment-feedback",
    listId: "attachment-list",
    quotaId: "attachment-quota",
    quotaTextId: "attachment-quota-text",
    quotaBarId: "attachment-quota-bar",
    quotaProgressbarId: "attachment-quota-progressbar",
    syncEventName: "flowtask:tasks-updated",
    getEntities: function () {
      return window.FlowTask && typeof window.FlowTask.getTasks === "function"
        ? window.FlowTask.getTasks()
        : [];
    },
    buildBaseUrl: function (taskId) {
      return `/api/tasks/${encodeURIComponent(taskId)}/attachments`;
    },
  });

  // 2. Project Attachments Controller (50 MB combined limit per project)
  window.FlowProjectAttachments = createAttachmentController({
    entityLabel: "project",
    titleLabel: "Project attachment",
    labelField: "name",
    maxTotalBytes: 50 * 1024 * 1024,
    stageBeforeUpload: true,
    selectId: "project-attachment-select",
    dropzoneId: "project-attachment-dropzone",
    fileInputId: "project-attachment-files",
    feedbackId: "project-attachment-feedback",
    listId: "project-attachment-list",
    quotaId: "project-attachment-quota",
    quotaTextId: "project-attachment-quota-text",
    quotaBarId: "project-attachment-quota-bar",
    quotaProgressbarId: "project-attachment-quota-progressbar",
    stagedPanelId: "project-attachment-staged-panel",
    stagedSummaryId: "project-attachment-staged-summary",
    stagedListId: "project-attachment-staged-list",
    uploadStagedBtnId: "project-attachment-upload-btn",
    clearStagedBtnId: "project-attachment-clear-btn",
    uploadProgressId: "project-attachment-upload-progress",
    uploadBarId: "project-attachment-upload-bar",
    uploadPercentId: "project-attachment-upload-percent",
    syncEventName: "flowtask:projects-updated",
    updatedEventName: "flowtask:project-attachments-updated",
    getEntities: function () {
      return window.FlowProjects &&
        typeof window.FlowProjects.getProjects === "function"
        ? window.FlowProjects.getProjects()
        : [];
    },
    buildBaseUrl: function (projectId) {
      return `/api/projects/${encodeURIComponent(projectId)}/attachments`;
    },
  });
});
