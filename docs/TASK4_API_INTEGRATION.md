# FlowTask Task 4 — Frontend-to-Backend API Integration Specification

This document tracks the exact REST API endpoints used by the Task 4 frontend on branch `feature/task4-frontend`, separating **implemented endpoints** from **endpoints awaiting backend implementation**.

All protected endpoints require:

```http
Authorization: Bearer <jwt_token>
```

---

## 1. Already Implemented Backend Endpoints (`backend/app.py`)

### Tasks & Kanban Status Updates
- `GET /api/tasks` — List authenticated user's tasks (`200 OK` JSON array; `Task.to_dict()` already includes `project_id` and `project` from `models.py`).
- `POST /api/tasks` — Create task (`title`, `description`, `priority`, `status`, `due_date`, `category`).
- `PUT /api/tasks/<int:task_id>` — Partial task update including Kanban `status` (`"pending"` | `"in_progress"` | `"completed"`).
- `DELETE /api/tasks/<int:task_id>` — Delete task and safely remove associated physical files in `uploads/`.

### Task Attachments (10 MB Combined Limit)
- `POST /api/tasks/<int:task_id>/attachments` (`multipart/form-data`, field `files`) -> `201 Created` `{ "message": "...", "attachments": [...] }`.
- `GET /api/tasks/<int:task_id>/attachments` -> `200 OK` array of `TaskAttachment.to_dict()`.
- `GET /api/tasks/<int:task_id>/attachments/<int:attachment_id>/download` (optional `?download=true`) -> `200 OK` file stream (inline preview or attachment download).
- `DELETE /api/tasks/<int:task_id>/attachments/<int:attachment_id>` -> `200 OK` `{ "message": "Attachment deleted successfully" }`.

Allowed extensions enforced by backend: `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.pdf`, `.csv`, `.xls`, `.xlsx`, `.mp4`, `.webm`, `.mov`.

---

## 2. Endpoints Awaiting Backend Integration

### A. Project Management CRUD

#### 1. List Projects — **Awaiting Backend Integration**
- **Method & Path**: `GET /api/projects`
- **Auth**: `@token_required` (scoped to `current_user.id`)
- **Expected Response (`200 OK`)**: Array of `Project.to_dict()` objects (optionally with `task_count`, `completed_task_count`, `pending_task_count`):
  ```json
  [
    {
      "id": 1,
      "user_id": 1,
      "name": "Website Redesign",
      "description": "Q4 UI overhaul",
      "start_date": "2026-12-01T00:00:00",
      "due_date": "2026-12-20T00:00:00",
      "status": "in_progress",
      "created_at": "2026-12-01T10:00:00",
      "updated_at": "2026-12-04T09:00:00"
    }
  ]
  ```
- **Errors**: `401 Unauthorized`, `500 Internal Server Error` (`{"error": "..."}`).

#### 2. Create Project — **Awaiting Backend Integration**
- **Method & Path**: `POST /api/projects`
- **Auth**: `@token_required`
- **Request Body (`application/json`)**:
  ```json
  {
    "name": "Website Redesign",
    "description": "Q4 UI overhaul",
    "start_date": "2026-12-01",
    "due_date": "2026-12-20",
    "status": "pending"
  }
  ```
  - `name`: required non-empty string (`<= 150` chars).
  - `status`: `"pending"` | `"in_progress"` | `"completed"` (default `"pending"`).
  - `start_date`, `due_date`: optional ISO date/datetime strings; if both set, `due_date >= start_date`.
- **Expected Response (`201 Created`)**: `Project.to_dict()` object.
- **Errors**: `400 Bad Request` (`{"error": "..."}`), `401 Unauthorized`, `500 Internal Server Error`.

#### 3. Get / Update Project — **Awaiting Backend Integration**
- **Method & Path**: `GET /api/projects/<int:project_id>`, `PUT /api/projects/<int:project_id>`
- **Auth**: `@token_required` + ownership check (`project.user_id == current_user.id`)
- **Request Body for `PUT` (`application/json`)**: Partial/full `name`, `description`, `start_date`, `due_date`, `status`.
- **Expected Response (`200 OK`)**: `Project.to_dict()`.
- **Errors**: `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `500 Internal Server Error`.

#### 4. Delete Project (Preserve Tasks) — **Awaiting Backend Integration**
- **Method & Path**: `DELETE /api/projects/<int:project_id>`
- **Auth**: `@token_required` + ownership check (`project.user_id == current_user.id`)
- **Required Behavior**:
  - Deletes the project row and cascades `ProjectAttachment` rows **and physical files in `uploads/`**.
  - **Preserves all associated tasks** by setting `tasks.project_id = NULL` (`ON DELETE SET NULL`).
- **Expected Response (`200 OK`)**:
  ```json
  { "message": "Project deleted successfully. Associated tasks were preserved." }
  ```
- **Errors**: `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `500 Internal Server Error`.

#### 5. Task `project_id` Support in Existing Task Endpoints — **Awaiting Backend Integration**
- **Endpoints**: `POST /api/tasks`, `PUT /api/tasks/<int:task_id>`
- **Request Field**: Optional `"project_id": <int | null>`
- **Required Validation**: If non-null, verify `Project` exists and `project.user_id == current_user.id` (`403` / `404` otherwise). Set `task.project_id = None` when `null` is passed to unassign a task.
- **Expected Response**: `Task.to_dict()` (already includes `project_id` and `project` in `backend/models.py`).

---

### B. Project Attachments (50 MB Combined Limit) — **Awaiting Backend Integration**

Uses the `ProjectAttachment` model and `project_attachments` table, kept strictly separate from `task_attachments`.

#### 1. Upload Project Attachments
- **Method & Path**: `POST /api/projects/<int:project_id>/attachments`
- **Auth**: `@token_required` + project ownership check
- **Request (`multipart/form-data`)**: Field `files` (one or multiple files).
- **Validation**:
  - Same extension allowlist as task attachments: `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.pdf`, `.csv`, `.xls`, `.xlsx`, `.mp4`, `.webm`, `.mov`.
  - Cumulative size check: `SUM(ProjectAttachment.file_size for project_id) + incoming <= 50 * 1024 * 1024` (50 MB).
- **Expected Response (`201 Created`)**:
  ```json
  {
    "message": "2 attachment(s) uploaded successfully",
    "attachments": [
      {
        "id": 1,
        "project_id": 4,
        "original_filename": "spec.pdf",
        "file_type": "application/pdf",
        "file_size": 245760,
        "uploaded_at": "2026-12-04T12:00:00"
      }
    ]
  }
  ```
- **Errors**: `400 Bad Request` (missing files, invalid type, exceeds 50 MB), `401`, `403`, `404`, `500`.

#### 2. List Project Attachments
- **Method & Path**: `GET /api/projects/<int:project_id>/attachments`
- **Auth**: `@token_required` + project ownership check
- **Expected Response (`200 OK`)**: Array of `ProjectAttachment.to_dict()`.
- **Errors**: `401`, `403`, `404`, `500`.

#### 3. Preview / Download Project Attachment
- **Method & Path**: `GET /api/projects/<int:project_id>/attachments/<int:attachment_id>/download` (optional `?download=true`)
- **Auth**: `@token_required` + project & attachment ownership check
- **Expected Response (`200 OK`)**: File stream with `Content-Type: attachment.file_type` (`Content-Disposition: attachment` when `?download=true`, inline otherwise).
- **Errors**: `401`, `403`, `404`, `500`.

#### 4. Delete Project Attachment
- **Method & Path**: `DELETE /api/projects/<int:project_id>/attachments/<int:attachment_id>`
- **Auth**: `@token_required` + project & attachment ownership check
- **Expected Response (`200 OK`)**: `{"message": "Attachment deleted successfully"}` (removes physical file and DB row).
- **Errors**: `401`, `403`, `404`, `500`.

---

### C. CSV Import & Export — **Awaiting Backend Integration**

#### 1. CSV Import
- **Method & Path**: `POST /api/tasks/import`
- **Auth**: `@token_required`
- **Request (`multipart/form-data`)**:
  - `file`: `.csv` file (required column `title`; optional `description`, `status`, `priority`, `category`, `due_date`, `project_name`)
  - `scope`: `"individual"` | `"project"`
  - `project_id`: required integer when `scope == "project"` (must belong to `current_user`)
- **Expected Response (`200 OK` or `201 Created` / `207 Multi-Status`)**:
  ```json
  {
    "message": "Imported 4 task(s); 1 row(s) failed.",
    "imported_count": 4,
    "failed_count": 1,
    "errors": [
      { "row": 3, "field": "due_date", "error": "Invalid date format" }
    ]
  }
  ```
- **Errors**: `400 Bad Request` (missing/empty/non-CSV file, missing `title` header, invalid `project_id`), `401`, `403`, `404`, `500`.

#### 2. CSV Export
- **Method & Path**: `GET /api/tasks/export`
- **Auth**: `@token_required`
- **Query Parameters**:
  - `scope`: `"individual"` (tasks with `project_id IS NULL`) | `"project"`
  - `project_id`: required integer when `scope == "project"` (must belong to `current_user`)
- **Expected Response (`200 OK`)**: `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="..."` containing headers `title,description,status,priority,category,due_date,project_name`.
- **Errors**: `400 Bad Request`, `401`, `403`, `404`, `500`.
