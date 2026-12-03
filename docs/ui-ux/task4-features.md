# Task 4 — Feature UI/UX Specification

## Scope
This document records the Task 4 frontend experience for Project Management, Task Attachments, CSV Import/Export, and Kanban. The feature workspace is added to the existing authenticated user dashboard and reuses FlowTask's indigo/purple CSS variables, form controls, cards, and responsive breakpoints.

## Shared navigation and layout
- Keep the existing Dashboard, My Tasks, Completed, and Admin navigation.
- Add Projects, Attachments, CSV Import / Export, and Kanban Board navigation entries.
- Present the four features as tabs in a shared workspace below the existing task list.
- Use clear empty states, inline feedback, labels, and responsive single-column forms on narrow screens.

## 1. Project Management
**Layout:** section heading and Create Project action; compact create form; responsive project-card grid. Each card shows project name, description, target date, assigned-task count, completion progress, a task assignment selector, and a delete action.

**Flow:** Projects → Create Project → enter name/description/target date → Save Project → assign existing tasks from the card selector. Deleting a project does not delete its tasks.

**Current behavior:** project records and task-to-project associations are stored in browser localStorage. They are not database-backed and are local to the browser/profile.

## 2. Task Attachments
**Layout:** task selector, optional project selector, drag/drop and file-picker upload zone, size guidance, and attachment list with type/size/date plus Preview/Download and Remove actions.

**Flow:** Attachments → select task → optionally select project → choose/drop files → review attachment list → preview/download or remove.

**Validation:** browser-side combined limit of 10 MB per task and 50 MB per selected project. The UI accepts images, PDFs, spreadsheets/CSV, and videos.

**Current behavior/limitation:** file bytes are represented by temporary browser object URLs; metadata is stored locally for the current browser. There is no verified server upload/storage endpoint, so attachments are not persistent across sessions and are not available to other users/devices. Server-side enforcement and secure file storage remain integration work.

## 3. CSV Import / Export
**Layout:** separate Import and Export cards. Import provides file selection, header validation, row validation, and a result summary. Export downloads the current task list.

**Expected columns:** `title` (required), `description`, `priority`, `status`, `due_date`.

**Validation:** priority must be `low`, `medium`, or `high`; status must be `pending`, `in_progress`, or `completed`; title is required. Valid rows are sent through the existing authenticated `POST /api/tasks` route; failures are reported in the summary. Export uses the task data currently loaded in the dashboard.

## 4. Kanban Board
**Layout:** three horizontally scrollable columns — To Do, In Progress, Completed — with task cards showing title, due date, and priority.

**Flow:** drag a task card to another status column → send status update → refresh tasks and board. The existing authenticated `PUT /api/tasks/<task_id>` route accepts the three status values used by the board.

## Verification and integration boundaries
- The project repository's existing `backend/app.py` contains authenticated task CRUD routes, including task create/list/update/delete.
- The checked-in SQLAlchemy models contain User, Category, and Task only. No Project or Attachment model/API was present in the inspected source.
- Therefore, project grouping and attachment management are explicitly frontend previews; they must not be represented as database-persisted features.
- CSV task creation and Kanban status changes use the existing task API and require a valid logged-in session and working database.
- File size checks in the browser are usability validation only; production enforcement must be implemented server-side by the backend owner.

## Responsive and accessibility notes
- Feature tabs remain horizontally scrollable on small screens.
- Forms stack into one column on mobile.
- File picker has a visible label; inputs have associated labels; feedback areas use status/live-region semantics.
- Drag-and-drop Kanban is currently pointer-based; keyboard-accessible status controls should be added as a follow-up for full keyboard parity.
