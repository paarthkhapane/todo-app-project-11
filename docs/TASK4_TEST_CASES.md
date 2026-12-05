# Task 4 Test Cases — Complete Suite & Retest Update

## Overview
- **Task:** Task 4 Testing & QA Documentation
- **Branch:** `feature/task4-testing-docs`
- **Environment:** Local Server (`http://127.0.0.1:5000`) after merging latest `main` changes

## Test Cases (TC-01 to TC-25)

### TC-01: Task Creation — Valid Individual Task
- **Objective:** Verify creating a new individual task with valid details.
- **Expected Result:** Task is created and displayed in the task list.
- **Retest Status:** **PASS**

### TC-02: Task Creation — Missing Required Title
- **Objective:** Verify validation when task title is missing.
- **Expected Result:** Form prevents submission or shows a validation message.
- **Retest Status:** **PASS**

### TC-03: Task Status Toggle — Mark Task as Completed
- **Objective:** Verify marking a task as completed updates its status properly.
- **Expected Result:** Task status updates to completed and reflects across views.
- **Retest Status:** **PASS**

### TC-04: Task Status Toggle — Revert Completed Task
- **Objective:** Verify reverting a completed task back to active/pending status.
- **Expected Result:** Task status updates back cleanly without errors.
- **Retest Status:** **PASS**

### TC-05: Task Editing — Update Title & Description
- **Objective:** Verify editing an existing task's title and description.
- **Expected Result:** Updated values save and render properly.
- **Retest Status:** **PASS**

### TC-06: Task Editing — Update Priority & Due Date
- **Objective:** Verify updating task priority and due date fields.
- **Expected Result:** Updated priority and due date persist after refresh.
- **Retest Status:** **PASS**

### TC-07: Task Deletion — Remove Task Card
- **Objective:** Verify deleting a task removes it from the list/board.
- **Expected Result:** Selected task is deleted cleanly without breaking other tasks.
- **Retest Status:** **PASS**

### TC-08: Dashboard View — Load & Summary Display
- **Objective:** Verify Dashboard loads properly with task overview/summary.
- **Expected Result:** Dashboard renders without console or server errors.
- **Retest Status:** **PASS**

### TC-09: My Tasks View — Task List Rendering
- **Objective:** Verify My Tasks displays user/individual tasks properly.
- **Expected Result:** Task cards render with status, priority, and due date info.
- **Retest Status:** **PASS**

### TC-10: Completed View — Completed Tasks Filtering
- **Objective:** Verify Completed section shows completed tasks accurately.
- **Expected Result:** Completed tasks appear in the Completed view.
- **Retest Status:** **PASS**

### TC-11: Projects View — Project List & Selection
- **Objective:** Verify Projects section loads existing projects properly.
- **Expected Result:** Project list and details display without errors.
- **Retest Status:** **PASS**

### TC-12: Kanban Board — Column Structure (`To Do`, `In Progress`, `Completed`)
- **Objective:** Verify Kanban Board displays standard workflow columns.
- **Expected Result:** Columns render cleanly with tasks organized in their states.
- **Retest Status:** **PASS**

### TC-13: Kanban Board — Task State Visibility (`In Progress` & `To Do`)
- **Objective:** Verify tasks such as `Design homepage` (`In Progress`) and tasks under `To Do` render in their proper columns.
- **Expected Result:** Cards appear in their respective columns accurately.
- **Retest Status:** **PASS**

### TC-14: Attachments Section — View & Access
- **Objective:** Verify Attachments navigation and view load cleanly.
- **Expected Result:** Attachments view opens without errors.
- **Retest Status:** **PASS**

### TC-15: CSV Import / Export — Page Navigation & Controls
- **Objective:** Verify CSV Import / Export page loads upload, preview, and export controls.
- **Expected Result:** Upload area, preview controls, and export buttons render properly.
- **Retest Status:** **PASS**

### TC-16: CSV Import — Valid CSV File Validation Preview
- **Objective:** Verify uploading a valid CSV (`title,description,status,priority,due_date,project_name`) passes validation.
- **Expected Result:** Preview reports valid rows and zero invalid rows.
- **Retest Status:** **PASS**

### TC-17: CSV Import — Confirm Import & Task Creation
- **Objective:** Verify clicking **Confirm Import** creates the task in the system.
- **Expected Result:** Task is imported and visible in task views/Kanban board.
- **Retest Status:** **PASS**

### TC-18: CSV Import — Invalid / Mismatched CSV Row Handling
- **Objective:** Verify invalid or mismatched row values are flagged cleanly in preview.
- **Expected Result:** Invalid rows are flagged without crashing the server or database.
- **Retest Status:** **PASS**

### TC-19: CSV Import — Reset Action After File Selection
- **Objective:** Verify **Reset** clears selected CSV and preview state.
- **Expected Result:** Preview resets cleanly so another file can be selected.
- **Retest Status:** **PASS**

### TC-20: CSV Export — Download / Export Functionality
- **Objective:** Verify CSV export controls respond without errors.
- **Expected Result:** Export action completes cleanly.
- **Retest Status:** **PASS**

### TC-21: Repository Merge — Latest `main` Updates Integrated
- **Objective:** Verify latest fixes and updates from `main` are merged into `feature/task4-testing-docs`.
- **Expected Result:** Branch contains latest merged changes cleanly.
- **Retest Status:** **PASS**

### TC-22: Repository Cleanup — Unwanted Files Removed & `README.md` Updated
- **Objective:** Verify unwanted test files are removed and `README.md` reflects latest team updates.
- **Expected Result:** Cleanup and `README.md` updates from `main` are present.
- **Retest Status:** **PASS**

### TC-23: Local Server Execution — Backend Startup (`app.py`)
- **Objective:** Verify local backend server starts cleanly and serves the web app.
- **Expected Result:** Server runs on local host (`127.0.0.1:5000`) without startup crash.
- **Retest Status:** **PASS**

### TC-24: Non-Blocking UI Observations Review
- **Objective:** Distinguish non-blocking text/layout observations (`row(s)` preview suffix and repeated `Server setup` cards) from functional blockers.
- **Expected Result:** Core workflows remain unblocked and verified.
- **Retest Status:** **PASS**

### TC-25: Sidebar Navigation — View Switching Across Sections
- **Objective:** Verify switching between sidebar sections (`Dashboard`, `My Tasks`, `Completed`, `Projects`, `Kanban Board`, `Attachments`, `CSV Import / Export`) works reliably after retest.
- **Expected Result:** Sidebar view switching works smoothly without blocking issues.
- **Retest Status:** **PASS**