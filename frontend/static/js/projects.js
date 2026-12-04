/**
 * FlowTask - Project Management Frontend (Task 4)
 * Handles project listing, search/filter/sort, create/edit modal with validation,
 * project detail view (info, dates, progress, task summary, task creation/assignment,
 * project attachments preview), and safe project deletion (preserving tasks).
 */

document.addEventListener("DOMContentLoaded", function () {
  const gridEl = document.getElementById("project-grid");
  const detailsEl = document.getElementById("project-details");
  const toolbarEl = document.getElementById("projects-toolbar");
  const feedbackEl = document.getElementById("projects-feedback");
  const createBtn = document.getElementById("create-project-btn");
  const searchInput = document.getElementById("project-search-input");
  const statusFilter = document.getElementById("project-status-filter");
  const sortSelect = document.getElementById("project-sort-select");

  // Create / Edit Project Modal
  const projectModal = document.getElementById("project-modal");
  const projectForm = document.getElementById("project-form");
  const modalEyebrow = document.getElementById("project-modal-eyebrow");
  const modalTitle = document.getElementById("project-modal-title");
  const modalSubtitle = document.getElementById("project-modal-subtitle");
  const nameInput = document.getElementById("project-name");
  const descInput = document.getElementById("project-description");
  const startDateInput = document.getElementById("project-start-date");
  const dueDateInput = document.getElementById("project-due-date");
  const statusInput = document.getElementById("project-status");
  const nameErrorEl = document.getElementById("project-name-error");
  const dateErrorEl = document.getElementById("project-date-error");
  const modalFeedbackEl = document.getElementById("project-modal-feedback");
  const saveProjectBtn = document.getElementById("save-project-btn");
  const closeModalBtn = document.getElementById("close-project-modal");
  const cancelModalBtn = document.getElementById("cancel-project-modal");

  // Delete Project Modal
  const deleteModal = document.getElementById("delete-project-modal");
  const deleteTargetEl = document.getElementById("delete-project-target");
  const deleteFeedbackEl = document.getElementById("delete-project-feedback");
  const confirmDeleteBtn = document.getElementById("confirm-delete-project-btn");
  const cancelDeleteBtn = document.getElementById("cancel-delete-project-modal");
  const closeDeleteBtn = document.getElementById("close-delete-project-modal");

  if (!gridEl) return;

  const VALID_STATUSES = new Set(["pending", "in_progress", "completed"]);

  let projects = [];
  let activeEditingProjectId = null;
  let activeDeletingProjectId = null;
  let activeDetailProjectId = null;
  let lastFocusedElement = null;
  let apiMissing = false;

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
    if (!dateStr) return "Not set";
    if (
      window.FlowTask &&
      typeof window.FlowTask.formatDisplayDate === "function"
    ) {
      return window.FlowTask.formatDisplayDate(dateStr);
    }
    return String(dateStr).slice(0, 10);
  }

  function getTasks() {
    if (window.FlowTask && typeof window.FlowTask.getTasks === "function") {
      return window.FlowTask.getTasks() || [];
    }
    return [];
  }

  function notifyProjectsUpdated() {
    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      document.dispatchEvent(
        new CustomEvent("flowtask:projects-updated", {
          detail: { projects: projects },
        }),
      );
    }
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

  function getStatusMeta(statusRaw) {
    const status = VALID_STATUSES.has(String(statusRaw || "").toLowerCase())
      ? String(statusRaw).toLowerCase()
      : "pending";
    if (status === "completed") {
      return { value: status, label: "Completed", badgeClass: "badge-success" };
    }
    if (status === "in_progress") {
      return { value: status, label: "In Progress", badgeClass: "badge-info" };
    }
    return { value: status, label: "Pending", badgeClass: "badge-warning" };
  }

  function getProjectMetrics(project) {
    const projectTasks = getTasks().filter(function (t) {
      return String(t.project_id) === String(project.id);
    });
    const total = projectTasks.length || Number(project.task_count) || 0;
    const completed = projectTasks.length
      ? projectTasks.filter(function (t) {
          return String(t.status || "").toLowerCase() === "completed";
        }).length
      : Number(project.completed_task_count) || 0;
    const inProgress = projectTasks.length
      ? projectTasks.filter(function (t) {
          return String(t.status || "").toLowerCase() === "in_progress";
        }).length
      : Number(project.in_progress_task_count) || 0;
    const pending = projectTasks.length
      ? projectTasks.filter(function (t) {
          return String(t.status || "pending").toLowerCase() === "pending";
        }).length
      : Math.max(0, total - completed - inProgress);
    const progress = total ? Math.round((completed / total) * 100) : 0;

    return {
      tasks: projectTasks,
      total: total,
      completed: completed,
      inProgress: inProgress,
      pending: pending,
      progress: progress,
    };
  }

  function getFilteredProjects() {
    const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
    const statusVal = statusFilter ? statusFilter.value : "all";
    const sortVal = sortSelect ? sortSelect.value : "default";

    const filtered = projects.filter(function (p) {
      const status = getStatusMeta(p.status).value;
      if (statusVal !== "all" && status !== statusVal) return false;
      if (query) {
        const hay = `${p.name || ""} ${p.description || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (sortVal === "name-asc") {
      filtered.sort(function (a, b) {
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
    } else if (sortVal === "due-date") {
      filtered.sort(function (a, b) {
        const da = a.due_date ? String(a.due_date).slice(0, 10) : "9999-12-31";
        const db = b.due_date ? String(b.due_date).slice(0, 10) : "9999-12-31";
        return da.localeCompare(db);
      });
    } else if (sortVal === "progress-desc") {
      filtered.sort(function (a, b) {
        return getProjectMetrics(b).progress - getProjectMetrics(a).progress;
      });
    }

    return filtered;
  }

  function renderProjects() {
    if (activeDetailProjectId) {
      const exists = projects.some(function (p) {
        return String(p.id) === String(activeDetailProjectId);
      });
      if (exists) {
        renderProjectDetails(activeDetailProjectId);
        return;
      }
      activeDetailProjectId = null;
    }

    if (detailsEl) detailsEl.hidden = true;
    if (toolbarEl) toolbarEl.hidden = false;
    gridEl.hidden = false;

    if (!projects.length) {
      gridEl.innerHTML = apiMissing
        ? '<div class="task4-empty">Project Management UI is ready and awaiting backend integration (<code>/api/projects</code>).</div>'
        : '<div class="task4-empty">No projects yet. Click <strong>+ Create Project</strong> to organize your tasks.</div>';
      return;
    }

    const visible = getFilteredProjects();
    if (!visible.length) {
      gridEl.innerHTML =
        '<div class="task4-empty">No projects match your current search or status filter.</div>';
      return;
    }

    gridEl.innerHTML = visible
      .map(function (project) {
        const pid = escapeHtml(String(project.id));
        const statusMeta = getStatusMeta(project.status);
        const metrics = getProjectMetrics(project);

        return `
          <article class="task4-project-card" data-project-id="${pid}">
            <div class="task4-project-card-head">
              <h4>${escapeHtml(project.name)}</h4>
              <span class="badge ${statusMeta.badgeClass}">${escapeHtml(statusMeta.label)}</span>
            </div>
            <p class="muted">${escapeHtml(project.description || "No description provided.")}</p>
            <div class="task4-project-dates">
              <span>Start: ${escapeHtml(formatDate(project.start_date))}</span>
              <span>Due: ${escapeHtml(formatDate(project.due_date))}</span>
            </div>
            <div class="task4-project-task-counts">
              <span><strong>${metrics.total}</strong> total</span>
              <span><strong>${metrics.completed}</strong> completed</span>
              <span><strong>${metrics.pending}</strong> pending</span>
            </div>
            <div class="task4-progress" aria-label="Project progress ${metrics.progress}%">
              <span style="width: ${metrics.progress}%"></span>
            </div>
            <div class="task4-project-meta">
              <span>Progress</span>
              <strong>${metrics.progress}%</strong>
            </div>
            <div class="task4-project-card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-view-project="${pid}">
                Open Project
              </button>
              <button type="button" class="btn btn-secondary btn-sm" data-edit-project="${pid}">
                Edit
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-delete-project="${pid}">
                Delete
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderProjectDetails(projectId) {
    if (!detailsEl) return;
    const project = projects.find(function (p) {
      return String(p.id) === String(projectId);
    });
    if (!project) {
      closeProjectDetails();
      return;
    }

    activeDetailProjectId = project.id;
    gridEl.hidden = true;
    if (toolbarEl) toolbarEl.hidden = true;
    detailsEl.hidden = false;

    const pid = escapeHtml(String(project.id));
    const statusMeta = getStatusMeta(project.status);
    const metrics = getProjectMetrics(project);
    const standaloneTasks = getTasks().filter(function (t) {
      return t.project_id === null || t.project_id === undefined || t.project_id === "";
    });

    const projectAttachments =
      window.FlowProjectAttachments &&
      typeof window.FlowProjectAttachments.getAttachmentsFor === "function"
        ? window.FlowProjectAttachments.getAttachmentsFor(project.id)
        : [];

    const tasksHtml = metrics.tasks.length
      ? `<div class="task4-detail-task-list">
          ${metrics.tasks
            .map(function (t) {
              const tid = escapeHtml(String(t.id));
              const tStatus = String(t.status || "pending").toLowerCase();
              return `
                <article data-project-task-id="${tid}">
                  <div>
                    <strong>${escapeHtml(t.title)}</strong>
                    <small>${escapeHtml(t.description || "No description")} · Due ${escapeHtml(formatDate(t.due_date))} · Priority: ${escapeHtml(t.priority || "medium")}</small>
                  </div>
                  <div class="task4-actions">
                    <span class="task4-status-pill status-${escapeHtml(tStatus)}">${escapeHtml(tStatus.replace("_", " "))}</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-project-edit-task="${tid}">Edit</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-project-unassign-task="${tid}">Unassign</button>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>`
      : '<div class="task4-empty">No tasks assigned to this project yet. Create a task below or assign an existing standalone task.</div>';

    const attachmentsHtml = projectAttachments.length
      ? `<div class="task4-attachment-list">
          ${projectAttachments
            .map(function (att) {
              return `
                <div class="task4-attachment">
                  <div class="task4-attachment-info">
                    <strong>${escapeHtml(att.original_filename)}</strong>
                    <small class="muted">${escapeHtml(att.file_type || "File")} · ${escapeHtml(formatDate(att.uploaded_at))}</small>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>`
      : '<div class="task4-empty">No project attachments loaded. Open Project Attachments to upload or manage files (50 MB limit).</div>';

    detailsEl.innerHTML = `
      <div class="task4-project-detail-head">
        <div>
          <p class="eyebrow">PROJECT DETAILS</p>
          <h3>${escapeHtml(project.name)} <span class="badge ${statusMeta.badgeClass}">${escapeHtml(statusMeta.label)}</span></h3>
          <p class="muted">${escapeHtml(project.description || "No description provided.")}</p>
          <div class="task4-project-dates">
            <span>Start Date: <strong>${escapeHtml(formatDate(project.start_date))}</strong></span>
            <span>Due Date: <strong>${escapeHtml(formatDate(project.due_date))}</strong></span>
          </div>
        </div>
        <div class="task4-detail-actions">
          <button class="btn btn-primary btn-sm" type="button" id="project-add-task-btn">+ Add Task to Project</button>
          <button class="btn btn-secondary btn-sm" type="button" id="project-open-kanban-btn">Open in Kanban</button>
          <button class="btn btn-secondary btn-sm" type="button" data-edit-project="${pid}">Edit Project</button>
          <button class="btn btn-danger-soft btn-sm" type="button" data-delete-project="${pid}">Delete Project</button>
          <button class="btn btn-secondary btn-sm" type="button" id="back-to-projects">← Back to Projects</button>
        </div>
      </div>

      <div class="task4-detail-stats">
        <div><strong>${metrics.total}</strong><span>Total Tasks</span></div>
        <div><strong>${metrics.pending}</strong><span>To Do / Pending</span></div>
        <div><strong>${metrics.inProgress}</strong><span>In Progress</span></div>
        <div><strong>${metrics.completed} (${metrics.progress}%)</strong><span>Completed</span></div>
      </div>

      <div class="task4-progress" aria-label="Project completion progress ${metrics.progress}%">
        <span style="width: ${metrics.progress}%"></span>
      </div>

      <div class="task4-detail-assign-row">
        <div class="field">
          <label for="project-assign-existing-task">Assign existing standalone task</label>
          <select class="select" id="project-assign-existing-task">
            <option value="">Choose a standalone task...</option>
            ${standaloneTasks
              .map(function (t) {
                return `<option value="${escapeHtml(String(t.id))}">${escapeHtml(t.title)}</option>`;
              })
              .join("")}
          </select>
        </div>
        <button type="button" class="btn btn-secondary" id="project-assign-task-btn">Assign Task</button>
      </div>

      <h4>Project tasks (${metrics.total})</h4>
      ${tasksHtml}

      <div class="task4-panel-head" style="margin-top: 24px">
        <div>
          <h4>Project attachments</h4>
          <p class="muted small">Separate from task attachments · 50 MB combined limit</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="project-manage-attachments-btn">
          Manage Project Attachments
        </button>
      </div>
      ${attachmentsHtml}
    `;

    const backBtn = document.getElementById("back-to-projects");
    if (backBtn) {
      backBtn.addEventListener("click", closeProjectDetails);
    }

    const addTaskInsideBtn = document.getElementById("project-add-task-btn");
    if (addTaskInsideBtn) {
      addTaskInsideBtn.addEventListener("click", function () {
        if (window.FlowTask && typeof window.FlowTask.openTaskModal === "function") {
          window.FlowTask.openTaskModal("add", null, {
            defaultProjectId: project.id,
          });
        }
      });
    }

    const openKanbanBtn = document.getElementById("project-open-kanban-btn");
    if (openKanbanBtn) {
      openKanbanBtn.addEventListener("click", function () {
        if (
          window.FlowKanban &&
          typeof window.FlowKanban.setProjectFilter === "function"
        ) {
          window.FlowKanban.setProjectFilter(String(project.id));
        }
        if (window.FlowTask4 && typeof window.FlowTask4.showTab === "function") {
          window.FlowTask4.showTab("kanban", {
            fromSidebar: true,
            scrollIntoView: true,
          });
        }
      });
    }

    const assignBtn = document.getElementById("project-assign-task-btn");
    const assignSelect = document.getElementById("project-assign-existing-task");
    if (assignBtn && assignSelect) {
      assignBtn.addEventListener("click", async function () {
        const taskId = assignSelect.value;
        if (!taskId) {
          showFeedback("Select a standalone task to assign.", "error");
          return;
        }
        await assignTaskToProject(taskId, project.id);
      });
    }

    const manageAttBtn = document.getElementById("project-manage-attachments-btn");
    if (manageAttBtn) {
      manageAttBtn.addEventListener("click", function () {
        if (window.FlowTask4 && typeof window.FlowTask4.showTab === "function") {
          window.FlowTask4.showTab("attachments", {
            fromSidebar: true,
            scrollIntoView: true,
          });
        }
        if (
          window.FlowProjectAttachments &&
          typeof window.FlowProjectAttachments.selectEntity === "function"
        ) {
          window.FlowProjectAttachments.selectEntity(project.id);
        }
      });
    }
  }

  function closeProjectDetails() {
    activeDetailProjectId = null;
    if (detailsEl) detailsEl.hidden = true;
    renderProjects();
  }

  async function assignTaskToProject(taskId, projectId) {
    showFeedback(
      projectId ? "Assigning task to project..." : "Removing task from project...",
      "info",
    );
    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PUT",
        body: JSON.stringify({ project_id: projectId ? Number(projectId) : null }),
      });
      const data = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        throw new Error(data.error || "Unable to update task project association.");
      }

      if (
        projectId &&
        (data.project_id === undefined || data.project_id === null)
      ) {
        showFeedback(
          "Task updated, but the backend PUT /api/tasks/<id> endpoint does not persist project_id yet (awaiting backend integration).",
          "error",
        );
        return;
      }

      if (
        window.FlowTask &&
        typeof window.FlowTask.updateTaskInMemory === "function"
      ) {
        window.FlowTask.updateTaskInMemory(data);
      }
      showFeedback(
        projectId
          ? "Task assigned to project."
          : "Task removed from project and preserved as standalone.",
        "success",
      );
      renderProjects();
    } catch (err) {
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(err.message || "Unable to update task assignment.", "error");
      }
    }
  }

  async function fetchProjects() {
    gridEl.innerHTML =
      '<div class="task4-empty">Loading projects...</div>';
    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest("/api/projects", { method: "GET" });

      if (response.status === 404 || response.status === 501) {
        apiMissing = true;
        projects = [];
        showFeedback(
          "Awaiting backend integration: Project Management endpoints (/api/projects) are not implemented on the server yet (404).",
          "info",
        );
        renderProjects();
        notifyProjectsUpdated();
        return;
      }

      if (!response.ok) {
        const errData = await response.json().catch(function () {
          return {};
        });
        throw new Error(errData.error || "Unable to load projects.");
      }

      const data = await response.json();
      apiMissing = false;
      projects = Array.isArray(data) ? data : [];
      showFeedback("", "info");
      renderProjects();
      notifyProjectsUpdated();
    } catch (err) {
      projects = [];
      renderProjects();
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(
          err.message || "Network error while loading projects.",
          "error",
        );
      }
    }
  }

  function clearProjectModalErrors() {
    if (nameErrorEl) nameErrorEl.textContent = "";
    if (dateErrorEl) dateErrorEl.textContent = "";
    if (nameInput) nameInput.removeAttribute("aria-invalid");
    if (dueDateInput) dueDateInput.removeAttribute("aria-invalid");
    if (modalFeedbackEl) {
      modalFeedbackEl.hidden = true;
      modalFeedbackEl.textContent = "";
      modalFeedbackEl.className = "auth-feedback";
    }
  }

  function openProjectModal(mode, project) {
    if (!projectModal) return;
    closeDeleteProjectModal();
    lastFocusedElement = document.activeElement;
    clearProjectModalErrors();

    if (mode === "edit" && project) {
      activeEditingProjectId = project.id;
      if (modalEyebrow) modalEyebrow.textContent = "EDIT PROJECT";
      if (modalTitle) modalTitle.textContent = "Edit Project";
      if (modalSubtitle)
        modalSubtitle.textContent = "Update project details, dates, and status.";
      if (saveProjectBtn) saveProjectBtn.textContent = "Save Changes";

      if (nameInput) nameInput.value = project.name || "";
      if (descInput) descInput.value = project.description || "";
      if (startDateInput)
        startDateInput.value = project.start_date
          ? String(project.start_date).slice(0, 10)
          : "";
      if (dueDateInput)
        dueDateInput.value = project.due_date
          ? String(project.due_date).slice(0, 10)
          : "";
      if (statusInput)
        statusInput.value = getStatusMeta(project.status).value;
    } else {
      activeEditingProjectId = null;
      if (modalEyebrow) modalEyebrow.textContent = "PROJECT DETAILS";
      if (modalTitle) modalTitle.textContent = "Create Project";
      if (modalSubtitle)
        modalSubtitle.textContent =
          "Organize related tasks and files under one project.";
      if (saveProjectBtn) saveProjectBtn.textContent = "Save Project";
      if (projectForm) projectForm.reset();
      if (statusInput) statusInput.value = "pending";
    }

    projectModal.hidden = false;
    document.body.style.overflow = "hidden";
    if (nameInput) nameInput.focus();
  }

  function closeProjectModal() {
    if (!projectModal || projectModal.hidden) return;
    projectModal.hidden = true;
    document.body.style.overflow = "";
    activeEditingProjectId = null;
    if (projectForm) projectForm.reset();
    clearProjectModalErrors();
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  function openDeleteProjectModal(project) {
    if (!deleteModal || !project) return;
    closeProjectModal();
    lastFocusedElement = document.activeElement;
    activeDeletingProjectId = project.id;
    if (deleteTargetEl) {
      deleteTargetEl.textContent = `Are you sure you want to delete project "${project.name}"?`;
    }
    if (deleteFeedbackEl) {
      deleteFeedbackEl.hidden = true;
      deleteFeedbackEl.textContent = "";
    }
    if (confirmDeleteBtn) {
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = "Delete Project";
    }
    deleteModal.hidden = false;
    document.body.style.overflow = "hidden";
    if (confirmDeleteBtn) confirmDeleteBtn.focus();
  }

  function closeDeleteProjectModal() {
    if (!deleteModal || deleteModal.hidden) return;
    deleteModal.hidden = true;
    document.body.style.overflow = "";
    activeDeletingProjectId = null;
    if (lastFocusedElement && lastFocusedElement.focus) {
      lastFocusedElement.focus();
    }
  }

  if (projectForm) {
    projectForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearProjectModalErrors();

      const name = nameInput ? nameInput.value.trim() : "";
      const description = descInput ? descInput.value.trim() : "";
      const startDate = startDateInput ? startDateInput.value : "";
      const dueDate = dueDateInput ? dueDateInput.value : "";
      const status = statusInput ? statusInput.value : "pending";

      let isValid = true;
      let firstInvalid = null;

      if (!name) {
        if (nameErrorEl) nameErrorEl.textContent = "Project name is required.";
        if (nameInput) nameInput.setAttribute("aria-invalid", "true");
        isValid = false;
        firstInvalid = nameInput;
      }

      if (startDate && dueDate && dueDate < startDate) {
        if (dateErrorEl) {
          dateErrorEl.textContent = "Due date cannot be earlier than start date.";
        }
        if (dueDateInput) dueDateInput.setAttribute("aria-invalid", "true");
        isValid = false;
        if (!firstInvalid) firstInvalid = dueDateInput;
      }

      if (!isValid) {
        if (firstInvalid) firstInvalid.focus();
        return false;
      }

      const payload = {
        name: name,
        description: description,
        start_date: startDate || null,
        due_date: dueDate || null,
        status: status,
      };

      const originalText = saveProjectBtn
        ? saveProjectBtn.textContent
        : "Save Project";
      if (saveProjectBtn) {
        saveProjectBtn.disabled = true;
        saveProjectBtn.textContent = activeEditingProjectId
          ? "Saving changes..."
          : "Creating project...";
      }

      try {
        const apiRequest = getApiRequest();
        const isEdit = Boolean(activeEditingProjectId);
        const endpoint = isEdit
          ? `/api/projects/${encodeURIComponent(activeEditingProjectId)}`
          : "/api/projects";
        const response = await apiRequest(endpoint, {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload),
        });

        const data = await response.json().catch(function () {
          return {};
        });

        if (!response.ok) {
          const msg =
            data.error ||
            (response.status === 404 || response.status === 501
              ? "Projects API endpoint (/api/projects) is awaiting backend integration (404)."
              : "Failed to save project.");
          if (modalFeedbackEl) {
            modalFeedbackEl.hidden = false;
            modalFeedbackEl.className = "auth-feedback feedback-error";
            modalFeedbackEl.textContent = msg;
          }
          return false;
        }

        if (isEdit) {
          const idx = projects.findIndex(function (p) {
            return String(p.id) === String(activeEditingProjectId);
          });
          if (idx !== -1) projects[idx] = data;
          else projects.unshift(data);
        } else {
          projects.unshift(data);
        }

        apiMissing = false;
        closeProjectModal();
        renderProjects();
        notifyProjectsUpdated();
        showFeedback(
          isEdit
            ? `Project "${data.name || name}" updated.`
            : `Project "${data.name || name}" created.`,
          "success",
        );
        return true;
      } catch (err) {
        if (!err.message || !err.message.includes("Unauthorized")) {
          if (modalFeedbackEl) {
            modalFeedbackEl.hidden = false;
            modalFeedbackEl.className = "auth-feedback feedback-error";
            modalFeedbackEl.textContent =
              "Network error while saving project.";
          }
        }
        return false;
      } finally {
        if (saveProjectBtn) {
          saveProjectBtn.disabled = false;
          saveProjectBtn.textContent = originalText;
        }
      }
    });
  }

  if (confirmDeleteBtn) {
    confirmDeleteBtn.addEventListener("click", async function () {
      if (!activeDeletingProjectId) return;
      const targetId = activeDeletingProjectId;

      confirmDeleteBtn.disabled = true;
      confirmDeleteBtn.textContent = "Deleting...";

      try {
        const apiRequest = getApiRequest();
        const response = await apiRequest(
          `/api/projects/${encodeURIComponent(targetId)}`,
          { method: "DELETE" },
        );
        const data = await response.json().catch(function () {
          return {};
        });

        if (!response.ok) {
          const msg =
            data.error ||
            (response.status === 404 || response.status === 501
              ? "Projects DELETE endpoint is awaiting backend integration (404)."
              : "Failed to delete project.");
          if (deleteFeedbackEl) {
            deleteFeedbackEl.hidden = false;
            deleteFeedbackEl.textContent = msg;
          }
          confirmDeleteBtn.disabled = false;
          confirmDeleteBtn.textContent = "Delete Project";
          return;
        }

        projects = projects.filter(function (p) {
          return String(p.id) !== String(targetId);
        });
        if (String(activeDetailProjectId) === String(targetId)) {
          activeDetailProjectId = null;
        }

        // Preserve associated tasks as standalone tasks (project_id = null)
        if (
          window.FlowTask &&
          typeof window.FlowTask.clearProjectFromTasks === "function"
        ) {
          window.FlowTask.clearProjectFromTasks(targetId);
        }

        closeDeleteProjectModal();
        renderProjects();
        notifyProjectsUpdated();
        showFeedback(
          data.message ||
            "Project deleted. Previously assigned tasks were preserved as individual tasks.",
          "success",
        );
      } catch (err) {
        if (deleteFeedbackEl) {
          deleteFeedbackEl.hidden = false;
          deleteFeedbackEl.textContent = "Network error while deleting project.";
        }
        confirmDeleteBtn.disabled = false;
        confirmDeleteBtn.textContent = "Delete Project";
      }
    });
  }

  // Event Listeners
  if (createBtn) {
    createBtn.addEventListener("click", function () {
      openProjectModal("add");
    });
  }
  if (closeModalBtn) closeModalBtn.addEventListener("click", closeProjectModal);
  if (cancelModalBtn) cancelModalBtn.addEventListener("click", closeProjectModal);
  if (projectModal) {
    projectModal.addEventListener("click", function (event) {
      if (event.target === projectModal) closeProjectModal();
    });
  }

  if (closeDeleteBtn)
    closeDeleteBtn.addEventListener("click", closeDeleteProjectModal);
  if (cancelDeleteBtn)
    cancelDeleteBtn.addEventListener("click", closeDeleteProjectModal);
  if (deleteModal) {
    deleteModal.addEventListener("click", function (event) {
      if (event.target === deleteModal) closeDeleteProjectModal();
    });
  }

  if (searchInput) searchInput.addEventListener("input", renderProjects);
  if (statusFilter) statusFilter.addEventListener("change", renderProjects);
  if (sortSelect) sortSelect.addEventListener("change", renderProjects);

  // Delegated clicks inside #task4-projects (both grid and detail view)
  const projectsPanel = document.getElementById("task4-projects");
  if (projectsPanel) {
    projectsPanel.addEventListener("click", function (event) {
      const viewBtn = event.target.closest("[data-view-project]");
      if (viewBtn) {
        renderProjectDetails(viewBtn.dataset.viewProject);
        return;
      }

      const editBtn = event.target.closest("[data-edit-project]");
      if (editBtn) {
        const proj = projects.find(function (p) {
          return String(p.id) === String(editBtn.dataset.editProject);
        });
        if (proj) openProjectModal("edit", proj);
        return;
      }

      const deleteBtn = event.target.closest("[data-delete-project]");
      if (deleteBtn) {
        const proj = projects.find(function (p) {
          return String(p.id) === String(deleteBtn.dataset.deleteProject);
        });
        if (proj) openDeleteProjectModal(proj);
        return;
      }

      const editTaskBtn = event.target.closest("[data-project-edit-task]");
      if (editTaskBtn) {
        const t = getTasks().find(function (item) {
          return String(item.id) === String(editTaskBtn.dataset.projectEditTask);
        });
        if (
          t &&
          window.FlowTask &&
          typeof window.FlowTask.openTaskModal === "function"
        ) {
          window.FlowTask.openTaskModal("edit", t);
        }
        return;
      }

      const unassignBtn = event.target.closest("[data-project-unassign-task]");
      if (unassignBtn) {
        assignTaskToProject(unassignBtn.dataset.projectUnassignTask, null);
      }
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      if (projectModal && !projectModal.hidden) {
        closeProjectModal();
      } else if (deleteModal && !deleteModal.hidden) {
        closeDeleteProjectModal();
      }
    }
  });

  document.addEventListener("flowtask:tasks-updated", renderProjects);
  document.addEventListener("flowtask:project-attachments-updated", function () {
    if (activeDetailProjectId) renderProjectDetails(activeDetailProjectId);
  });

  const auth = window.FlowAuth;
  if (
    !window.__FLOWTASK_DISABLE_AUTH_GUARD__ ||
    (auth && auth.isAuthenticated())
  ) {
    fetchProjects();
  } else {
    renderProjects();
  }

  window.FlowProjects = {
    getProjects: function () {
      return projects;
    },
    setProjects: function (newProjects) {
      projects = Array.isArray(newProjects) ? newProjects : [];
      apiMissing = false;
      renderProjects();
      notifyProjectsUpdated();
    },
    fetchProjects: fetchProjects,
    getFilteredProjects: getFilteredProjects,
    getProjectMetrics: getProjectMetrics,
    openProjectModal: openProjectModal,
    closeProjectModal: closeProjectModal,
    openDeleteProjectModal: openDeleteProjectModal,
    closeDeleteProjectModal: closeDeleteProjectModal,
    openProjectDetails: renderProjectDetails,
    closeProjectDetails: closeProjectDetails,
    renderProjects: renderProjects,
  };
});
