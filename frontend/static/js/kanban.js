/**
 * FlowTask - Kanban Board (Task 4 Phase 1)
 * Renders To Do (pending), In Progress (in_progress), and Completed (completed)
 * columns with HTML5 drag-and-drop, accessible keyboard/mobile status controls,
 * and persistent PUT /api/tasks/<id> updates.
 */

document.addEventListener("DOMContentLoaded", function () {
  const boardEl = document.getElementById("kanban-board");
  const feedbackEl = document.getElementById("kanban-feedback");
  const refreshBtn = document.getElementById("refresh-kanban");
  const projectFilterEl = document.getElementById("kanban-project-filter");

  if (!boardEl) return;

  const COLUMNS = [
    { status: "pending", label: "To Do" },
    { status: "in_progress", label: "In Progress" },
    { status: "completed", label: "Completed" },
  ];
  const VALID_STATUSES = new Set(["pending", "in_progress", "completed"]);

  let draggedTaskId = null;
  let activeProjectFilter = "all";
  const inFlightTaskIds = new Set();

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
    return dateStr ? String(dateStr).slice(0, 10) : "No due date";
  }

  function getTasks() {
    if (window.FlowTask && typeof window.FlowTask.getTasks === "function") {
      return window.FlowTask.getTasks() || [];
    }
    return [];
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

  function getColumnLabel(status) {
    const col = COLUMNS.find(function (c) {
      return c.status === status;
    });
    return col ? col.label : status;
  }

  function getProjects() {
    return window.FlowProjects &&
      typeof window.FlowProjects.getProjects === "function"
      ? window.FlowProjects.getProjects()
      : [];
  }

  function getProjectNameForTask(task) {
    if (task && task.project) return task.project;
    if (task && task.project_id !== null && task.project_id !== undefined) {
      const match = getProjects().find(function (p) {
        return String(p.id) === String(task.project_id);
      });
      if (match) return match.name;
    }
    return "";
  }

  function syncProjectFilterOptions() {
    if (!projectFilterEl) return;
    const known = new Map();
    getProjects().forEach(function (p) {
      known.set(String(p.id), p.name);
    });
    getTasks().forEach(function (t) {
      if (
        t.project_id !== null &&
        t.project_id !== undefined &&
        t.project_id !== "" &&
        !known.has(String(t.project_id))
      ) {
        known.set(String(t.project_id), t.project || `Project #${t.project_id}`);
      }
    });

    const prev = activeProjectFilter;
    let html =
      '<option value="all">All Tasks</option>' +
      '<option value="__individual__">Individual Tasks (No Project)</option>';
    known.forEach(function (name, id) {
      html += `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`;
    });
    projectFilterEl.innerHTML = html;

    if (prev === "all" || prev === "__individual__" || known.has(prev)) {
      projectFilterEl.value = prev;
    } else {
      activeProjectFilter = "all";
      projectFilterEl.value = "all";
    }
  }

  function getVisibleKanbanTasks() {
    const allTasks = getTasks();
    if (activeProjectFilter === "all") return allTasks;
    if (activeProjectFilter === "__individual__") {
      return allTasks.filter(function (t) {
        return (
          t.project_id === null ||
          t.project_id === undefined ||
          t.project_id === ""
        );
      });
    }
    return allTasks.filter(function (t) {
      return String(t.project_id) === String(activeProjectFilter);
    });
  }

  function renderKanbanCard(task) {
    const taskId = String(task.id);
    const status = VALID_STATUSES.has(String(task.status || "").toLowerCase())
      ? String(task.status).toLowerCase()
      : "pending";
    const priority = String(task.priority || "medium").toLowerCase();
    const dueLabel = formatDate(task.due_date);
    const projectName = getProjectNameForTask(task);
    const isUpdating = inFlightTaskIds.has(taskId);

    const statusOptionsHtml = COLUMNS.map(function (col) {
      const selected = col.status === status ? "selected" : "";
      return `<option value="${escapeHtml(col.status)}" ${selected}>${escapeHtml(col.label)}</option>`;
    }).join("");

    return `
      <article
        class="task4-kanban-card ${isUpdating ? "is-dragging" : ""}"
        draggable="true"
        data-kanban-task="${escapeHtml(taskId)}"
      >
        <strong>${escapeHtml(task.title)}</strong>
        <small>📅 Due ${escapeHtml(dueLabel)}</small>
        <div class="task4-kanban-card-meta">
          <span class="priority-badge priority-${escapeHtml(priority)}">${escapeHtml(priority)}</span>
          ${task.category ? `<span class="badge-category">🏷️ ${escapeHtml(task.category)}</span>` : ""}
          ${projectName ? `<span class="task4-badge-project">📁 ${escapeHtml(projectName)}</span>` : ""}
        </div>
        <div class="task4-kanban-card-controls">
          <select
            class="select kanban-status-select"
            data-kanban-status-select="${escapeHtml(taskId)}"
            aria-label="Move ${escapeHtml(task.title)} to column"
            ${isUpdating ? "disabled" : ""}
          >
            ${statusOptionsHtml}
          </select>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-kanban-attachments="${escapeHtml(taskId)}"
            title="Manage attachments for ${escapeHtml(task.title)}"
          >
            Files
          </button>
        </div>
      </article>
    `;
  }

  function renderKanban() {
    syncProjectFilterOptions();
    const tasks = getVisibleKanbanTasks();
    boardEl.innerHTML = COLUMNS.map(function (col) {
      const items = tasks.filter(function (t) {
        const normalized = String(t.status || "pending").toLowerCase();
        return (VALID_STATUSES.has(normalized) ? normalized : "pending") === col.status;
      });
      const cardsHtml = items.length
        ? items.map(renderKanbanCard).join("")
        : '<p class="muted small">Drop tasks here</p>';

      return `
        <section
          class="task4-column"
          data-drop-status="${escapeHtml(col.status)}"
          aria-label="${escapeHtml(col.label)} column"
        >
          <div class="task4-column-head">
            <span>${escapeHtml(col.label)}</span>
            <span class="task4-count">${items.length}</span>
          </div>
          ${cardsHtml}
        </section>
      `;
    }).join("");
  }

  function clearDragHighlights() {
    boardEl.querySelectorAll(".task4-column.is-drag-over").forEach(function (col) {
      col.classList.remove("is-drag-over");
    });
  }

  async function moveTaskToStatus(taskId, newStatus) {
    const normalizedStatus = String(newStatus || "").toLowerCase();
    if (!VALID_STATUSES.has(normalizedStatus)) return;

    const tasks = getTasks();
    const task = tasks.find(function (t) {
      return String(t.id) === String(taskId);
    });
    if (!task) return;

    const previousStatus = String(task.status || "pending").toLowerCase();
    if (previousStatus === normalizedStatus) return;

    const idKey = String(taskId);
    if (inFlightTaskIds.has(idKey)) return;

    inFlightTaskIds.add(idKey);
    task.status = normalizedStatus;
    renderKanban();
    showFeedback(
      `Updating "${task.title}" to ${getColumnLabel(normalizedStatus)}...`,
      "info",
    );

    try {
      const apiRequest = getApiRequest();
      const response = await apiRequest(
        `/api/tasks/${encodeURIComponent(idKey)}`,
        {
          method: "PUT",
          body: JSON.stringify({ status: normalizedStatus }),
        },
      );

      if (!response.ok) {
        const errData = await response.json().catch(function () {
          return {};
        });
        throw new Error(
          errData.error || "Unable to update task status on the server.",
        );
      }

      const updatedTask = await response.json();
      inFlightTaskIds.delete(idKey);

      if (
        window.FlowTask &&
        typeof window.FlowTask.updateTaskInMemory === "function"
      ) {
        window.FlowTask.updateTaskInMemory(updatedTask);
      } else {
        task.status = updatedTask.status || normalizedStatus;
        renderKanban();
      }

      showFeedback(
        `Moved "${updatedTask.title || task.title}" to ${getColumnLabel(updatedTask.status || normalizedStatus)}.`,
        "success",
      );
    } catch (err) {
      inFlightTaskIds.delete(idKey);
      task.status = previousStatus;
      renderKanban();
      if (!err.message || !err.message.includes("Unauthorized")) {
        showFeedback(
          err.message || "Network error: Unable to update task status.",
          "error",
        );
      }
    }
  }

  // Drag-and-drop interactions
  boardEl.addEventListener("dragstart", function (event) {
    const card = event.target.closest("[data-kanban-task]");
    if (!card) return;
    draggedTaskId = card.dataset.kanbanTask;
    card.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.setData("text/plain", draggedTaskId);
      event.dataTransfer.effectAllowed = "move";
    }
  });

  boardEl.addEventListener("dragend", function (event) {
    const card = event.target.closest("[data-kanban-task]");
    if (card) card.classList.remove("is-dragging");
    draggedTaskId = null;
    clearDragHighlights();
  });

  boardEl.addEventListener("dragenter", function (event) {
    const col = event.target.closest("[data-drop-status]");
    if (!col) return;
    event.preventDefault();
    col.classList.add("is-drag-over");
  });

  boardEl.addEventListener("dragover", function (event) {
    const col = event.target.closest("[data-drop-status]");
    if (!col) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    col.classList.add("is-drag-over");
  });

  boardEl.addEventListener("dragleave", function (event) {
    const col = event.target.closest("[data-drop-status]");
    if (!col) return;
    if (event.relatedTarget && col.contains(event.relatedTarget)) return;
    col.classList.remove("is-drag-over");
  });

  boardEl.addEventListener("drop", function (event) {
    const col = event.target.closest("[data-drop-status]");
    if (!col) return;
    event.preventDefault();
    clearDragHighlights();

    const transferId = event.dataTransfer
      ? event.dataTransfer.getData("text/plain")
      : "";
    const taskId = draggedTaskId || transferId;
    draggedTaskId = null;

    if (taskId) {
      moveTaskToStatus(taskId, col.dataset.dropStatus);
    }
  });

  // Accessible status dropdown fallback (keyboard & mobile touch)
  boardEl.addEventListener("change", function (event) {
    const select = event.target.closest("[data-kanban-status-select]");
    if (!select) return;
    moveTaskToStatus(select.dataset.kanbanStatusSelect, select.value);
  });

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async function () {
      refreshBtn.disabled = true;
      showFeedback("Refreshing board...", "info");
      try {
        if (window.FlowTask && typeof window.FlowTask.fetchTasks === "function") {
          await window.FlowTask.fetchTasks();
        }
        renderKanban();
        showFeedback("Board synced with server.", "success");
      } catch (err) {
        showFeedback("Unable to refresh board.", "error");
      } finally {
        refreshBtn.disabled = false;
      }
    });
  }

  if (projectFilterEl) {
    projectFilterEl.addEventListener("change", function () {
      activeProjectFilter = projectFilterEl.value || "all";
      renderKanban();
    });
  }

  function setProjectFilter(filterVal) {
    activeProjectFilter = filterVal ? String(filterVal) : "all";
    syncProjectFilterOptions();
    if (projectFilterEl) {
      projectFilterEl.value = activeProjectFilter;
    }
    renderKanban();
  }

  document.addEventListener("flowtask:tasks-updated", function () {
    renderKanban();
  });

  document.addEventListener("flowtask:projects-updated", function () {
    renderKanban();
  });

  renderKanban();

  window.FlowKanban = {
    renderKanban: renderKanban,
    moveTaskToStatus: moveTaskToStatus,
    setProjectFilter: setProjectFilter,
    getProjectFilter: function () {
      return activeProjectFilter;
    },
    getVisibleTasks: getVisibleKanbanTasks,
  };
});
