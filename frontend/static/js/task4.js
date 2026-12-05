/**
 * FlowTask - Task 4 Workspace Coordinator
 * Handles sidebar navigation and Task 4 workspace tabs.
 */

document.addEventListener("DOMContentLoaded", function () {
  const titleEl = document.getElementById("task4-title");
  const workspaceEl = document.getElementById("task4-workspace");

  const tabTriggers = document.querySelectorAll("[data-task4-tab]");
  const panels = document.querySelectorAll("[data-panel]");

  const dashboardNav = document.getElementById("nav-dashboard");
  const myTasksNav = document.getElementById("nav-my-tasks");
  const completedNav = document.getElementById("nav-completed");

  const TAB_TITLES = {
    projects: "Project Management",
    kanban: "Kanban Board",
    attachments: "Task Attachments",
    csv: "CSV Import / Export",
  };

  function setActiveSidebar(element) {
    if (
      window.FlowTask &&
      typeof window.FlowTask.setSidebarActive === "function"
    ) {
      window.FlowTask.setSidebarActive(element);
      return;
    }

    document
      .querySelectorAll(".sidebar-nav .nav-item")
      .forEach(function (link) {
        const active = link === element;
        link.classList.toggle("active", active);
        link.classList.toggle("is-active", active);

        if (active) {
          link.setAttribute("aria-current", "page");
        } else {
          link.removeAttribute("aria-current");
        }
      });
  }

  function showMainView(navElement) {
    // Hide the Task 4 workspace when opening normal dashboard pages.
    if (workspaceEl) {
      workspaceEl.hidden = true;
      workspaceEl.style.display = "none";
    }

    // Hide all Task 4 panels.
    panels.forEach(function (panel) {
      panel.hidden = true;
      panel.classList.remove("active");
    });

    setActiveSidebar(navElement);
  }

  function showTab(tabName, options = {}) {
    const targetTab = TAB_TITLES[tabName] ? tabName : "kanban";

    // Display Task 4 workspace.
    if (workspaceEl) {
      workspaceEl.hidden = false;
      workspaceEl.style.display = "";
    }

    tabTriggers.forEach(function (element) {
      const active = element.dataset.task4Tab === targetTab;

      element.classList.toggle("active", active);
      element.classList.toggle("is-active", active);

      if (element.matches("button")) {
        element.setAttribute("aria-selected", String(active));
      } else if (active) {
        element.setAttribute("aria-current", "page");
      } else {
        element.removeAttribute("aria-current");
      }
    });

    panels.forEach(function (panel) {
      const active = panel.dataset.panel === targetTab;

      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });

    if (titleEl) {
      titleEl.textContent = TAB_TITLES[targetTab];
    }

    if (options.fromSidebar) {
      const nav = document.querySelector(
        `.task4-nav[data-task4-tab="${targetTab}"]`,
      );

      if (nav) {
        setActiveSidebar(nav);
      }
    }

    if (
      targetTab === "projects" &&
      window.FlowProjects &&
      typeof window.FlowProjects.renderProjects === "function"
    ) {
      window.FlowProjects.renderProjects();
    }

    if (
      targetTab === "kanban" &&
      window.FlowKanban &&
      typeof window.FlowKanban.renderKanban === "function"
    ) {
      window.FlowKanban.renderKanban();
    }

    if (options.scrollIntoView && workspaceEl) {
      workspaceEl.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }

  // Task 4 sidebar and internal tab navigation.
  tabTriggers.forEach(function (element) {
    element.addEventListener("click", function (event) {
      event.preventDefault();

      showTab(element.dataset.task4Tab, {
        fromSidebar: element.classList.contains("task4-nav"),
        scrollIntoView: element.classList.contains("task4-nav"),
      });
    });
  });

  // Normal dashboard sidebar navigation.
  if (dashboardNav) {
    dashboardNav.addEventListener("click", function () {
      showMainView(dashboardNav);
    });
  }

  if (myTasksNav) {
    myTasksNav.addEventListener("click", function () {
      showMainView(myTasksNav);
    });
  }

  if (completedNav) {
    completedNav.addEventListener("click", function () {
      showMainView(completedNav);
    });
  }

  // Jump from task cards to their attachments.
  document.addEventListener("click", function (event) {
    const trigger = event.target.closest(
      '[data-action="attachments"], [data-kanban-attachments]',
    );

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

  // Initial workspace state.
  showMainView(dashboardNav);

  window.FlowTask4 = {
    showTab: showTab,
    showMainView: showMainView,
  };
});
