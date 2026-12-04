/**
 * FlowTask - Task 4 Workspace Coordinator (Phase 1)
 * Coordinates workspace tab switching, sidebar navigation state,
 * and jumping from task/Kanban cards to Task Attachments.
 */

document.addEventListener("DOMContentLoaded", function () {
  const titleEl = document.getElementById("task4-title");
  const workspaceEl = document.getElementById("task4-workspace");
  const tabTriggers = document.querySelectorAll("[data-task4-tab]");
  const panels = document.querySelectorAll("[data-panel]");

  const TAB_TITLES = {
    projects: "Project Management",
    kanban: "Kanban Board",
    attachments: "Task Attachments",
    csv: "CSV Import / Export",
  };

  function showTab(tabName, options = {}) {
    const targetTab = TAB_TITLES[tabName] ? tabName : "kanban";

    tabTriggers.forEach(function (el) {
      const isMatch = el.dataset.task4Tab === targetTab;
      el.classList.toggle("active", isMatch);
      el.classList.toggle("is-active", isMatch);
      if (el.matches("button")) {
        el.setAttribute("aria-selected", String(isMatch));
      } else if (options.fromSidebar) {
        if (isMatch) {
          el.setAttribute("aria-current", "page");
        } else {
          el.removeAttribute("aria-current");
        }
      }
    });

    if (options.fromSidebar) {
      const matchingNav = document.querySelector(
        `.task4-nav[data-task4-tab="${targetTab}"]`,
      );
      if (
        matchingNav &&
        window.FlowTask &&
        typeof window.FlowTask.setSidebarActive === "function"
      ) {
        window.FlowTask.setSidebarActive(matchingNav);
      }
    }

    panels.forEach(function (panel) {
      const isMatch = panel.dataset.panel === targetTab;
      panel.hidden = !isMatch;
      panel.classList.toggle("active", isMatch);
    });

    if (titleEl) {
      titleEl.textContent = TAB_TITLES[targetTab];
    }

    if (
      targetTab === "projects" &&
      window.FlowProjects &&
      typeof window.FlowProjects.renderProjects === "function"
    ) {
      window.FlowProjects.renderProjects();
    } else if (
      targetTab === "kanban" &&
      window.FlowKanban &&
      typeof window.FlowKanban.renderKanban === "function"
    ) {
      window.FlowKanban.renderKanban();
    }

    if (options.scrollIntoView && workspaceEl && workspaceEl.scrollIntoView) {
      workspaceEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  tabTriggers.forEach(function (el) {
    el.addEventListener("click", function (event) {
      event.preventDefault();
      const isSidebar = el.classList.contains("task4-nav");
      showTab(el.dataset.task4Tab, {
        fromSidebar: isSidebar,
        scrollIntoView: isSidebar,
      });
    });
  });

  // Jump from Task List cards or Kanban cards directly to Task Attachments
  document.addEventListener("click", function (event) {
    const taskCardBtn = event.target.closest('[data-action="attachments"]');
    const kanbanBtn = event.target.closest("[data-kanban-attachments]");
    const trigger = taskCardBtn || kanbanBtn;
    if (!trigger) return;

    const taskId =
      trigger.dataset.taskId || trigger.dataset.kanbanAttachments || "";
    showTab("attachments", { scrollIntoView: true });

    if (
      taskId &&
      window.FlowAttachments &&
      typeof window.FlowAttachments.selectTask === "function"
    ) {
      window.FlowAttachments.selectTask(taskId);
    }
  });

  showTab("kanban");

  window.FlowTask4 = {
    showTab: showTab,
  };
});
