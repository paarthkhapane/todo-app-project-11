"""
FlowTask - Task 4 API: Projects, Project Attachments, CSV Import/Export.

Kept in its own module and registered on the main app as a Blueprint
(see the register_blueprint call in app.py) so it does not collide with the
existing routes in app.py.

Endpoints (all require `Authorization: Bearer <token>`):
    GET    /api/projects
    POST   /api/projects
    GET    /api/projects/<id>
    PUT    /api/projects/<id>
    DELETE /api/projects/<id>
    POST   /api/projects/<id>/attachments
    GET    /api/projects/<id>/attachments
    GET    /api/projects/<id>/attachments/<attachment_id>/download
    DELETE /api/projects/<id>/attachments/<attachment_id>
    POST   /api/tasks/import
    GET    /api/tasks/export

Also exposes resolve_project_id() for app.py to validate `project_id` on
POST /api/tasks and PUT /api/tasks/<id>.
"""

import csv
import io
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory

try:
    from models import db, Task, Category, Project, ProjectAttachment
except ImportError:
    from backend.models import db, Task, Category, Project, ProjectAttachment

try:
    from auth import token_required
except ImportError:
    from backend.auth import token_required


projects_bp = Blueprint("projects_api", __name__)

ROOT_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = ROOT_DIR / "uploads"

VALID_STATUSES = {"pending", "in_progress", "completed"}
VALID_PRIORITIES = {"low", "medium", "high"}

# Keep in sync with ALLOWED_ATTACHMENT_EXTENSIONS in app.py (task attachments).
# The MIME type stored for each file comes from this map, never from the browser.
EXTENSION_MIME_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".csv": "text/csv",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
}
MAX_PROJECT_ATTACHMENTS_BYTES = 50 * 1024 * 1024  # 50 MB combined per project

MAX_CSV_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_CSV_ROWS = 1000
MAX_REPORTED_ERRORS = 100
CSV_COLUMNS = ["title", "description", "status", "priority", "category", "due_date", "project_name"]

DATE_FORMAT_HINT = "Please use ISO 8601 format (e.g., YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)"


# ==========================================
# Shared helpers
# ==========================================

def _json_error(message, status):
    return jsonify({"error": message}), status


def _parse_datetime(raw):
    """Parse an ISO 8601 string. Returns (naive datetime or None, error flag)."""
    if raw is None or raw == "":
        return None, False
    if not isinstance(raw, str):
        return None, True
    text = raw.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        value = datetime.fromisoformat(text)
    except ValueError:
        return None, True
    if value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value, False


def _resolve_upload_path(stored_filename):
    """Resolve stored_filename inside UPLOAD_DIR and prevent path traversal."""
    if not stored_filename or not isinstance(stored_filename, str):
        return None
    upload_root = UPLOAD_DIR.resolve()
    target_path = (upload_root / stored_filename).resolve()
    if target_path.parent != upload_root:
        return None
    return target_path


def _get_owned_project(current_user, project_id):
    """Fetch a project by ID and verify it belongs to current_user."""
    try:
        project = db.session.get(Project, project_id)
    except Exception:
        current_app.logger.exception("Failed to fetch project")
        return None, _json_error("Database error while fetching project", 500)

    if not project:
        return None, _json_error("Project not found", 404)

    if project.user_id != current_user.id:
        return None, _json_error("You do not have permission to access this project", 403)

    return project, None


def resolve_project_id(current_user, raw):
    """
    Validate a task's `project_id` value (used by POST/PUT /api/tasks).

    Returns (project_id or None, error_response or None).
    None / "" means "no project" (also used to unassign a task).
    """
    if raw is None or raw == "":
        return None, None

    if isinstance(raw, str) and raw.strip().isdigit():
        raw = int(raw.strip())

    if isinstance(raw, bool) or not isinstance(raw, int):
        return None, _json_error("'project_id' must be an integer or null", 400)

    project, err = _get_owned_project(current_user, raw)
    if err:
        return None, err
    return project.id, None


def _project_counts(user_id, project_ids=None):
    """Return {project_id: {total, pending, in_progress, completed}} for the user's tasks."""
    query = (
        db.session.query(Task.project_id, Task.status, db.func.count(Task.id))
        .filter(Task.user_id == user_id, Task.project_id.isnot(None))
    )
    if project_ids is not None:
        query = query.filter(Task.project_id.in_(project_ids))
    rows = query.group_by(Task.project_id, Task.status).all()

    counts = {}
    for project_id, status, count in rows:
        entry = counts.setdefault(
            project_id, {"total": 0, "pending": 0, "in_progress": 0, "completed": 0}
        )
        entry["total"] += count
        if status in entry:
            entry[status] += count
    return counts


def _project_payload(project, counts):
    entry = counts.get(project.id, {})
    payload = project.to_dict()
    payload["task_count"] = entry.get("total", 0)
    payload["pending_task_count"] = entry.get("pending", 0)
    payload["in_progress_task_count"] = entry.get("in_progress", 0)
    payload["completed_task_count"] = entry.get("completed", 0)
    return payload


def _validate_project_payload(data, existing=None):
    """
    Validate a create (existing is None) or partial update payload.
    Returns (fields dict, error message or None).
    """
    fields = {}

    if existing is None or "name" in data:
        name = data.get("name")
        if not isinstance(name, str) or not name.strip():
            return None, "'name' is required and cannot be empty"
        name = name.strip()
        if len(name) > 150:
            return None, "'name' cannot exceed 150 characters"
        fields["name"] = name

    if "description" in data:
        description = data.get("description")
        if description is not None and not isinstance(description, str):
            return None, "'description' must be a string"
        fields["description"] = description

    if "status" in data:
        status_raw = data.get("status")
        if status_raw is not None:
            if not isinstance(status_raw, str) or status_raw.strip().lower() not in VALID_STATUSES:
                return None, f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
            fields["status"] = status_raw.strip().lower()

    for key in ("start_date", "due_date"):
        if key in data:
            value, bad = _parse_datetime(data.get(key))
            if bad:
                return None, f"Invalid '{key}' format. {DATE_FORMAT_HINT}"
            fields[key] = value

    start = fields["start_date"] if "start_date" in fields else (existing.start_date if existing else None)
    due = fields["due_date"] if "due_date" in fields else (existing.due_date if existing else None)
    if start is not None and due is not None and due < start:
        return None, "'due_date' cannot be earlier than 'start_date'"

    return fields, None


# ==========================================
# Projects CRUD
# ==========================================

@projects_bp.route("/api/projects", methods=["GET"])
@token_required
def list_projects(current_user):
    try:
        projects = (
            Project.query
            .filter_by(user_id=current_user.id)
            .order_by(Project.created_at.desc(), Project.id.desc())
            .all()
        )
        counts = _project_counts(current_user.id, [p.id for p in projects] or None) if projects else {}
        return jsonify([_project_payload(p, counts) for p in projects]), 200
    except Exception:
        current_app.logger.exception("Failed to list projects")
        return _json_error("Database error while fetching projects", 500)


@projects_bp.route("/api/projects", methods=["POST"])
@token_required
def create_project(current_user):
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return _json_error("Request body must be valid JSON", 400)

    fields, error = _validate_project_payload(data)
    if error:
        return _json_error(error, 400)

    project = Project(
        user_id=current_user.id,
        name=fields["name"],
        description=fields.get("description"),
        start_date=fields.get("start_date"),
        due_date=fields.get("due_date"),
        status=fields.get("status", "pending"),
    )

    try:
        db.session.add(project)
        db.session.commit()
        return jsonify(_project_payload(project, {})), 201
    except Exception:
        current_app.logger.exception("Failed to create project")
        db.session.rollback()
        return _json_error("Database error while creating project", 500)


@projects_bp.route("/api/projects/<int:project_id>", methods=["GET"])
@token_required
def get_project(current_user, project_id):
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    try:
        counts = _project_counts(current_user.id, [project.id])
        return jsonify(_project_payload(project, counts)), 200
    except Exception:
        current_app.logger.exception("Failed to fetch project counts")
        return _json_error("Database error while fetching project", 500)


@projects_bp.route("/api/projects/<int:project_id>", methods=["PUT"])
@token_required
def update_project(current_user, project_id):
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return _json_error("Request body must be valid JSON", 400)

    fields, error = _validate_project_payload(data, existing=project)
    if error:
        return _json_error(error, 400)

    for key, value in fields.items():
        setattr(project, key, value)

    try:
        db.session.commit()
        counts = _project_counts(current_user.id, [project.id])
        return jsonify(_project_payload(project, counts)), 200
    except Exception:
        current_app.logger.exception("Failed to update project")
        db.session.rollback()
        return _json_error("Database error while updating project", 500)


@projects_bp.route("/api/projects/<int:project_id>", methods=["DELETE"])
@token_required
def delete_project(current_user, project_id):
    """Delete a project and its attachments; its tasks are kept (project_id -> NULL)."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    try:
        attachments = ProjectAttachment.query.filter_by(project_id=project.id).all()
    except Exception:
        current_app.logger.exception("Failed to fetch project attachments")
        return _json_error("Database error while fetching project attachments", 500)

    file_paths = []
    for attachment in attachments:
        path = _resolve_upload_path(attachment.stored_filename)
        if path is not None:
            file_paths.append(path)

    try:
        # Explicitly detach tasks so they survive even if the DB-level
        # ON DELETE SET NULL were ever missing.
        Task.query.filter_by(project_id=project.id).update(
            {"project_id": None}, synchronize_session=False
        )
        db.session.delete(project)  # cascades ProjectAttachment rows
        db.session.commit()
    except Exception:
        current_app.logger.exception("Failed to delete project")
        db.session.rollback()
        return _json_error("Database error while deleting project", 500)

    for path in file_paths:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            current_app.logger.exception(
                "Failed to remove attachment file during project deletion: %s", path
            )

    return jsonify({"message": "Project deleted successfully. Associated tasks were preserved."}), 200


# ==========================================
# Project attachments (50 MB combined limit)
# ==========================================

def _clean_display_filename(filename):
    """
    Return a safe display name that keeps non-ASCII characters (e.g. Hindi).
    The file on disk is always saved under a random UUID name, so the display
    name is only used for metadata and the download header.
    """
    if not filename or not isinstance(filename, str):
        return None
    name = re.split(r"[\\/]", filename)[-1]
    name = "".join(ch for ch in name if ch.isprintable()).strip().strip(".").strip()
    return name or None


def _content_matches_extension(head, ext):
    """Check the first bytes of the file against what its extension claims."""
    if ext in (".jpg", ".jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if ext == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".gif":
        return head[:6] in (b"GIF87a", b"GIF89a")
    if ext == ".webp":
        return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if ext == ".pdf":
        return b"%PDF" in head[:1024]
    if ext == ".mp4":
        return head[4:8] == b"ftyp"
    if ext == ".mov":
        return head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")
    if ext == ".webm":
        return head.startswith(b"\x1a\x45\xdf\xa3")
    if ext == ".xlsx":
        return head.startswith(b"PK\x03\x04")
    if ext == ".xls":
        return head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    if ext == ".csv":
        return b"\x00" not in head
    return False


def prepare_uploads(file_objs):
    """Validate uploads. Returns (prepared list, total bytes, error response or None)."""
    prepared = []
    total_bytes = 0

    for file_obj in file_objs:
        display_name = _clean_display_filename(file_obj.filename)
        if not display_name:
            return None, 0, _json_error("Invalid filename provided", 400)

        ext = Path(display_name).suffix.lower()
        if ext not in EXTENSION_MIME_TYPES:
            allowed_list = ", ".join(sorted(EXTENSION_MIME_TYPES))
            return None, 0, _json_error(
                f"Unsupported file type '{ext or 'unknown'}'. Allowed extensions: {allowed_list}", 400
            )

        file_obj.stream.seek(0, os.SEEK_END)
        file_size = file_obj.stream.tell()
        file_obj.stream.seek(0)

        if file_size == 0:
            return None, 0, _json_error(f"'{display_name}' is empty", 400)

        head = file_obj.stream.read(1024)
        file_obj.stream.seek(0)
        if not _content_matches_extension(head, ext):
            return None, 0, _json_error(
                f"'{display_name}' does not look like a valid '{ext}' file", 400
            )

        if len(display_name) > 255:
            display_name = display_name[: 255 - len(ext)] + ext

        total_bytes += file_size
        prepared.append({
            "file_obj": file_obj,
            "original_filename": display_name,
            "stored_filename": f"{uuid.uuid4().hex}{ext}",
            "file_type": EXTENSION_MIME_TYPES[ext],
            "file_size": file_size,
        })

    return prepared, total_bytes, None


def _get_owned_project_attachment(current_user, project_id, attachment_id):
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return None, None, err

    try:
        attachment = db.session.get(ProjectAttachment, attachment_id)
    except Exception:
        current_app.logger.exception("Failed to fetch project attachment")
        return None, None, _json_error("Database error while fetching attachment", 500)

    if not attachment or attachment.project_id != project.id or attachment.user_id != current_user.id:
        return None, None, _json_error("Attachment not found", 404)

    return project, attachment, None


@projects_bp.route("/api/projects/<int:project_id>/attachments", methods=["POST"])
@token_required
def upload_project_attachments(current_user, project_id):
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    uploaded_files = [
        file_obj
        for key in request.files
        for file_obj in request.files.getlist(key)
        if file_obj and file_obj.filename
    ]
    if not uploaded_files:
        return _json_error("No files provided for upload", 400)

    prepared_files, new_total_bytes, err = prepare_uploads(uploaded_files)
    if err:
        return err

    # Lock the project row and read the current total with locking reads, so two
    # simultaneous uploads cannot both pass the 50 MB check.
    try:
        db.session.query(Project.id).filter(Project.id == project.id).with_for_update().first()
        size_rows = (
            db.session.query(ProjectAttachment.file_size)
            .filter(ProjectAttachment.project_id == project.id)
            .with_for_update()
            .all()
        )
        existing_total_bytes = sum(int(row[0] or 0) for row in size_rows)
    except Exception:
        current_app.logger.exception("Failed to check project attachment size")
        db.session.rollback()
        return _json_error("Database error while checking attachment size limit", 500)

    if existing_total_bytes + new_total_bytes > MAX_PROJECT_ATTACHMENTS_BYTES:
        db.session.rollback()
        return _json_error("Total attachment size for this project cannot exceed 50 MB", 400)

    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        db.session.rollback()
        return _json_error("Server error while preparing upload storage", 500)

    saved_paths = []
    created_attachments = []
    try:
        for item in prepared_files:
            dest_path = _resolve_upload_path(item["stored_filename"])
            if dest_path is None:
                raise ValueError("Invalid destination filename")
            item["file_obj"].save(str(dest_path))
            saved_paths.append(dest_path)

            attachment = ProjectAttachment(
                project_id=project.id,
                user_id=current_user.id,
                original_filename=item["original_filename"],
                stored_filename=item["stored_filename"],
                file_type=item["file_type"],
                file_size=item["file_size"],
            )
            db.session.add(attachment)
            created_attachments.append(attachment)

        db.session.commit()
    except Exception:
        current_app.logger.exception("Failed to save project attachments")
        db.session.rollback()
        for path in saved_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        return _json_error("Failed to save uploaded attachments", 500)

    return jsonify({
        "message": f"{len(created_attachments)} attachment(s) uploaded successfully",
        "attachments": [att.to_dict() for att in created_attachments],
    }), 201


@projects_bp.route("/api/projects/<int:project_id>/attachments", methods=["GET"])
@token_required
def list_project_attachments(current_user, project_id):
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    try:
        attachments = (
            ProjectAttachment.query
            .filter_by(project_id=project.id)
            .order_by(ProjectAttachment.uploaded_at.desc(), ProjectAttachment.id.desc())
            .all()
        )
        return jsonify([att.to_dict() for att in attachments]), 200
    except Exception:
        current_app.logger.exception("Failed to list project attachments")
        return _json_error("Database error while fetching attachments", 500)


@projects_bp.route(
    "/api/projects/<int:project_id>/attachments/<int:attachment_id>/download", methods=["GET"]
)
@token_required
def download_project_attachment(current_user, project_id, attachment_id):
    _, attachment, err = _get_owned_project_attachment(current_user, project_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)
    if file_path is None or not file_path.is_file():
        return _json_error("Attachment file not found", 404)

    as_attachment = request.args.get("download", "").lower() in {"1", "true", "yes"}
    response = send_from_directory(
        str(UPLOAD_DIR.resolve()),
        attachment.stored_filename,
        mimetype=attachment.file_type,
        as_attachment=as_attachment,
        download_name=attachment.original_filename,
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@projects_bp.route(
    "/api/projects/<int:project_id>/attachments/<int:attachment_id>", methods=["DELETE"]
)
@token_required
def delete_project_attachment(current_user, project_id, attachment_id):
    _, attachment, err = _get_owned_project_attachment(current_user, project_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)

    try:
        db.session.delete(attachment)
        db.session.commit()
    except Exception:
        current_app.logger.exception("Failed to delete project attachment")
        db.session.rollback()
        return _json_error("Database error while deleting attachment", 500)

    # Remove the file only after the row is gone, so a DB failure never orphans a record.
    if file_path is not None:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            current_app.logger.exception("Failed to remove attachment file: %s", file_path)

    return jsonify({"message": "Attachment deleted successfully"}), 200


# ==========================================
# CSV import / export
# ==========================================

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _csv_safe(value):
    """Neutralise spreadsheet formula injection on export."""
    if isinstance(value, str) and value.startswith(_FORMULA_PREFIXES):
        return "'" + value
    return value


def _csv_unsafe(value):
    """Undo _csv_safe so exported files re-import unchanged."""
    if len(value) > 1 and value[0] == "'" and value[1] in "=+-@\t\r":
        return value[1:]
    return value


def _normalise_choice(raw):
    return raw.strip().lower().replace(" ", "_").replace("-", "_")


def _parse_scope(source):
    """Read scope/project_id from form or query args. Returns (scope, project_id raw, error)."""
    scope = (source.get("scope") or "individual").strip().lower()
    if scope not in ("individual", "project"):
        return None, None, "Invalid 'scope'. Allowed values: individual, project"
    return scope, source.get("project_id"), None


def _scope_project(current_user, scope, project_id_raw):
    """For scope=project, return (project, error response). For individual, (None, None)."""
    if scope != "project":
        return None, None

    if project_id_raw is None or str(project_id_raw).strip() == "":
        return None, _json_error("'project_id' is required when scope is 'project'", 400)
    try:
        project_id = int(str(project_id_raw).strip())
    except ValueError:
        return None, _json_error("'project_id' must be an integer", 400)

    return _get_owned_project(current_user, project_id)


@projects_bp.route("/api/tasks/import", methods=["POST"])
@token_required
def import_tasks_csv(current_user):
    scope, project_id_raw, scope_error = _parse_scope(request.form)
    if scope_error:
        return _json_error(scope_error, 400)

    project, err = _scope_project(current_user, scope, project_id_raw)
    if err:
        return err

    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return _json_error("No CSV file provided (use the 'file' field)", 400)
    if not upload.filename.lower().endswith(".csv"):
        return _json_error("Only .csv files can be imported", 400)

    raw_bytes = upload.read(MAX_CSV_BYTES + 1)
    if not raw_bytes.strip():
        return _json_error("The CSV file is empty", 400)
    if len(raw_bytes) > MAX_CSV_BYTES:
        return _json_error("CSV file cannot exceed 2 MB", 400)

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        return _json_error("CSV must be UTF-8 encoded (save it as 'CSV UTF-8')", 400)

    try:
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            return _json_error("The CSV file has no header row", 400)
        headers = {(h or "").strip().lower(): h for h in reader.fieldnames if h is not None}
        if "title" not in headers:
            return _json_error("CSV must contain a 'title' column", 400)
        rows = list(reader)
    except csv.Error as exc:
        return _json_error(f"Could not parse CSV: {exc}", 400)

    if not rows:
        return _json_error("The CSV file contains no data rows", 400)
    if len(rows) > MAX_CSV_ROWS:
        return _json_error(f"CSV cannot contain more than {MAX_CSV_ROWS} rows", 400)

    def cell(row, column):
        if column not in headers:
            return ""
        value = row.get(headers[column])
        return _csv_unsafe(value.strip()) if isinstance(value, str) else ""

    valid_rows = []
    errors = []
    failed_count = 0

    # Row numbers match a spreadsheet: the header is row 1, the first data row is row 2.
    for row_number, row in enumerate(rows, start=2):
        if all(not (v.strip() if isinstance(v, str) else "") for k, v in row.items() if k is not None):
            continue  # skip fully blank lines

        def fail(field, message):
            nonlocal failed_count
            failed_count += 1
            if len(errors) < MAX_REPORTED_ERRORS:
                errors.append({"row": row_number, "field": field, "error": message})

        title = cell(row, "title")
        if not title:
            fail("title", "Title is required")
            continue
        if len(title) > 255:
            fail("title", "Title cannot exceed 255 characters")
            continue

        status_raw = cell(row, "status")
        status = "pending"
        if status_raw:
            status = _normalise_choice(status_raw)
            if status not in VALID_STATUSES:
                fail("status", f"Invalid status. Allowed values: {', '.join(sorted(VALID_STATUSES))}")
                continue

        priority_raw = cell(row, "priority")
        priority = "medium"
        if priority_raw:
            priority = _normalise_choice(priority_raw)
            if priority not in VALID_PRIORITIES:
                fail("priority", f"Invalid priority. Allowed values: {', '.join(sorted(VALID_PRIORITIES))}")
                continue

        due_date, bad_date = _parse_datetime(cell(row, "due_date") or None)
        if bad_date:
            fail("due_date", "Invalid date format")
            continue

        category = cell(row, "category")
        if len(category) > 100:
            fail("category", "Category cannot exceed 100 characters")
            continue

        project_name = cell(row, "project_name")
        if project_name and project is not None:
            if project_name.casefold() != (project.name or "").strip().casefold():
                fail("project_name", f"Does not match the selected project '{project.name}'")
                continue

        valid_rows.append({
            "title": title,
            "description": cell(row, "description") or None,
            "status": status,
            "priority": priority,
            "due_date": due_date,
            "category": category or None,
        })

    if not valid_rows and failed_count == 0:
        return _json_error("The CSV file contains no data rows", 400)

    if valid_rows:
        try:
            category_ids = {}
            for item in valid_rows:
                name = item["category"]
                if name and name.lower() not in category_ids:
                    cat = Category.query.filter_by(user_id=current_user.id, name=name).first()
                    if not cat:
                        cat = Category(user_id=current_user.id, name=name)
                        db.session.add(cat)
                        db.session.flush()
                    category_ids[name.lower()] = cat.id

                db.session.add(Task(
                    user_id=current_user.id,
                    category_id=category_ids.get(name.lower()) if name else None,
                    project_id=project.id if project else None,
                    title=item["title"],
                    description=item["description"],
                    status=item["status"],
                    priority=item["priority"],
                    due_date=item["due_date"],
                ))
            db.session.commit()
        except Exception:
            current_app.logger.exception("Failed to import tasks from CSV")
            db.session.rollback()
            return _json_error("Database error while importing tasks", 500)

    imported_count = len(valid_rows)
    if failed_count:
        message = f"Imported {imported_count} task(s); {failed_count} row(s) failed."
    else:
        message = f"Imported {imported_count} task(s) successfully."

    body = {
        "message": message,
        "imported_count": imported_count,
        "failed_count": failed_count,
        "errors": errors,
    }

    if imported_count == 0:
        body["error"] = "No tasks were imported. Fix the listed rows and try again."
        return jsonify(body), 400
    return jsonify(body), (207 if failed_count else 201)


@projects_bp.route("/api/tasks/export", methods=["GET"])
@token_required
def export_tasks_csv(current_user):
    scope, project_id_raw, scope_error = _parse_scope(request.args)
    if scope_error:
        return _json_error(scope_error, 400)

    project, err = _scope_project(current_user, scope, project_id_raw)
    if err:
        return err

    try:
        query = Task.query.filter(Task.user_id == current_user.id)
        if project is not None:
            query = query.filter(Task.project_id == project.id)
        else:
            query = query.filter(Task.project_id.is_(None))
        tasks = query.order_by(Task.id.asc()).all()

        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(CSV_COLUMNS)
        for task in tasks:
            due = task.due_date
            if due is None:
                due_text = ""
            elif due.hour == 0 and due.minute == 0 and due.second == 0:
                due_text = due.date().isoformat()
            else:
                due_text = due.isoformat()

            writer.writerow([
                _csv_safe(task.title),
                _csv_safe(task.description or ""),
                task.status,
                task.priority,
                _csv_safe(task.category.name if task.category else ""),
                due_text,
                _csv_safe(task.project.name if task.project else ""),
            ])
    except Exception:
        current_app.logger.exception("Failed to export tasks")
        return _json_error("Database error while exporting tasks", 500)

    today = datetime.utcnow().strftime("%Y%m%d")
    if project is not None:
        filename = f"project_{project.id}_tasks_{today}.csv"
    else:
        filename = f"tasks_individual_{today}.csv"

    # UTF-8 with BOM so Excel shows non-Latin text (e.g. Hindi) correctly.
    body = ("\ufeff" + buffer.getvalue()).encode("utf-8")
    return Response(
        body,
        status=200,
        mimetype="text/csv",
        headers={
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
