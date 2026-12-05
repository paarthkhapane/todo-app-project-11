# Task Attachments Testing

Task Attachments allows users to upload and manage files belonging to their own tasks.

The backend supports:

- PDF files
- JPG/JPEG images
- PNG images
- GIF images
- WEBP images
- CSV files
- XLS/XLSX spreadsheets
- MP4 videos
- WEBM videos
- MOV videos

Each task can have a maximum combined attachment size of **10 MB**.

Uploaded files are stored in the project's local `uploads/` directory. Attachment metadata is stored in the MySQL `task_attachments` table. The `uploads/` directory is excluded from Git using `.gitignore`.

## Authentication

All Task Attachment endpoints are protected by JWT authentication.

Each developer/tester should use their **own registered FlowTask account**.

Do not use another user's password or commit credentials to the repository.

### Register

```http
POST /api/auth/register
```

Example:

```json
{
  "name": "Your Name",
  "email": "your-email@example.com",
  "password": "YourPassword123"
}
```

Use your own name, email, and password.

### Login

```http
POST /api/auth/login
```

Example:

```json
{
  "email": "your-email@example.com",
  "password": "YourPassword123"
}
```

The response contains a JWT token.

Use that token for the protected attachment requests:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

---

## Upload Attachments

### Request

```http
POST /api/tasks/<task_id>/attachments
```

Example:

```text
POST http://127.0.0.1:5000/api/tasks/7/attachments
```

Use `multipart/form-data` with the field name:

```text
files
```

Multiple files can be uploaded in the same request.

Example using PowerShell:

```powershell
curl.exe -X POST "http://127.0.0.1:5000/api/tasks/7/attachments" `
  -H "Authorization: Bearer $token" `
  -F "files=@C:\path\to\test.pdf" `
  -F "files=@C:\path\to\test.csv"
```

### Successful Response

```text
201 Created
```

The response contains the attachment ID, original filename, file size, file type, task ID, and upload timestamp.

---

## List Task Attachments

### Request

```http
GET /api/tasks/<task_id>/attachments
```

Example:

```text
GET http://127.0.0.1:5000/api/tasks/7/attachments
```

Use:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

The response contains the attachments belonging to the authenticated user's task.

---

## Download or Preview an Attachment

### Request

```http
GET /api/tasks/<task_id>/attachments/<attachment_id>/download
```

For download behavior:

```text
GET /api/tasks/<task_id>/attachments/<attachment_id>/download?download=true
```

Example:

```powershell
curl.exe -X GET "http://127.0.0.1:5000/api/tasks/7/attachments/3/download?download=true" `
  -H "Authorization: Bearer $token" `
  -o "downloaded-test.pdf"
```

The backend verifies that the authenticated user owns the task and attachment before allowing access.

---

## Delete an Attachment

### Request

```http
DELETE /api/tasks/<task_id>/attachments/<attachment_id>
```

Example:

```text
DELETE http://127.0.0.1:5000/api/tasks/7/attachments/3
```

Expected:

```text
200 OK
```

The backend removes both the database record and the stored file.

---

## Attachment Validation

The backend validates:

### File Type

Unsupported extensions are rejected.

For example:

```text
test.txt
```

is rejected because `.txt` is not an allowed attachment type.

### Combined Size

The maximum combined attachment size for one task is:

```text
10 MB
```

The limit includes attachments that already exist on the task.

For example, if a task already contains 8 MB of attachments, another upload larger than 2 MB will be rejected.

### Task Ownership

Users can only access attachments belonging to their own tasks.

A user cannot:

- list another user's task attachments
- download another user's attachments
- delete another user's attachments

---

## Test Files

The repository includes test files for attachment testing:

```text
test.csv
test.txt
test-10mb.pdf
```

### `test.csv`

Used to verify supported spreadsheet/CSV attachment uploads.

### `test.txt`

Used to verify unsupported file-type rejection.

Expected result:

```text
400 Bad Request
```

### `test-10mb.pdf`

Used to test the per-task combined 10 MB attachment limit.

---

# Task Attachment API Summary

| Method | Endpoint | Purpose |
| ------ | -------- | ------- |
| POST | `/api/tasks/<task_id>/attachments` | Upload one or more attachments |
| GET | `/api/tasks/<task_id>/attachments` | List task attachments |
| GET | `/api/tasks/<task_id>/attachments/<attachment_id>/download` | Preview/download attachment |
| DELETE | `/api/tasks/<task_id>/attachments/<attachment_id>` | Delete attachment |

All endpoints require JWT authentication.

---

# Database Integration

The application uses **MySQL + Flask-SQLAlchemy**.

Database models are defined in:

```text
backend/models.py
```

The current database contains the Task 4-related models/tables including:

```text
users
categories
tasks
subtasks
projects
task_attachments
project_attachments
```

Task Attachment metadata is stored in:

```text
task_attachments
```

The actual uploaded files are stored outside the database in:

```text
uploads/
```

This prevents large media files such as videos from being stored directly inside MySQL.

The database schema and Task 4 migration are maintained in:

```text
database/schema.sql
database/migrations/
```

The Flask backend does **not** currently run `db.create_all()` automatically when it starts. Therefore, a new developer setting up the project should make sure the required database schema/migration has been applied to their local `todo_app` MySQL database.

Do not assume that starting Flask automatically creates or updates the database tables.

---

# Recommended Team Testing Flow

Each developer should:

1. Pull the latest feature/integrated branch.
2. Configure their own `.env`.
3. Start MySQL.
4. Ensure the `todo_app` database schema is available.
5. Start the Flask backend.
6. Register their own FlowTask account.
7. Log in and obtain a JWT token.
8. Create or use a task belonging to their account.
9. Upload the provided test files.
10. Test listing, download/preview, and deletion.
11. Test unsupported file rejection.
12. Test the 10 MB combined size limit.
13. Verify that another user's attachments cannot be accessed.

Never commit:

```text
.env
```

or real passwords/API keys to GitHub.