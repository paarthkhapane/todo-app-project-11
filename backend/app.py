"""
FlowTask - Unified Flask Application (Phase 2B)
Serves existing frontend HTML/Jinja templates, static assets, and RESTful API endpoints.
"""

import csv
import io
import mimetypes
import os
import sys
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import quote_plus
from flask import Flask, Response, jsonify, render_template, request, send_from_directory
from werkzeug.utils import secure_filename

# Ensure backend directory is in the Python search path
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Resolve root, frontend template, static, and upload directories
ROOT_DIR = BACKEND_DIR.parent
TEMPLATE_DIR = ROOT_DIR / "frontend" / "templates"
STATIC_DIR = ROOT_DIR / "frontend" / "static"
UPLOAD_DIR = ROOT_DIR / "uploads"

# Load environment variables from the root .env file if available
dotenv_path = ROOT_DIR / ".env"
try:
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=dotenv_path)
except ImportError:
    pass

# Initialize unified Flask application with template and static folder mappings
app = Flask(
    __name__,
    template_folder=str(TEMPLATE_DIR),
    static_folder=str(STATIC_DIR),
    static_url_path="/static"
)

# Database configuration loaded from environment variables
# Reconciled default database name to 'todo_app' per database/schema.sql
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_NAME = os.getenv("DB_NAME", "todo_app")
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")

# Safely format credentials without hardcoding passwords
if DB_PASSWORD:
    encoded_password = quote_plus(DB_PASSWORD)
    db_credentials = f"{DB_USER}:{encoded_password}"
else:
    db_credentials = DB_USER

# Configure Flask-SQLAlchemy with PyMySQL
app.config["SQLALCHEMY_DATABASE_URI"] = (
    f"mysql+pymysql://{db_credentials}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# Import db and models
try:
    from models import db, User, Task, Category, Project, TaskAttachment, ProjectAttachment
except ImportError:
    from backend.models import db, User, Task, Category, Project, TaskAttachment, ProjectAttachment

# Initialize SQLAlchemy with the Flask app instance
db.init_app(app)

# Import reusable authentication helpers from auth.py
try:
    from auth import (
        get_jwt_secret_key,
        hash_password,
        verify_password,
        generate_token,
        token_required,
        admin_required
    )
except ImportError:
    from backend.auth import (
        get_jwt_secret_key,
        hash_password,
        verify_password,
        generate_token,
        token_required,
        admin_required
    )

# Task 4: Projects, project attachments, CSV import/export (see projects_api.py)
try:
    from projects_api import (
        projects_bp,
        resolve_project_id,
        prepare_uploads,
        EXTENSION_MIME_TYPES,
    )
except ImportError:
    from backend.projects_api import (
        projects_bp,
        resolve_project_id,
        prepare_uploads,
        EXTENSION_MIME_TYPES,
    )

app.register_blueprint(projects_bp)


# ==========================================
# 1. Frontend Page Routes
# ==========================================

@app.route("/", methods=["GET"])
def dashboard_page():
    """Render the user dashboard template."""
    return render_template("user/dashboard.html")


@app.route("/login", methods=["GET"])
def login_page():
    """Render the authentication login template."""
    return render_template("login.html")


@app.route("/register", methods=["GET"])
def register_page():
    """Render the authentication registration template."""
    return render_template("register.html")


@app.route("/admin", methods=["GET"])
def admin_page():
    """Render the admin dashboard template."""
    return render_template("admin/dashboard.html")


# ==========================================
# 2. Application Health Check Route
# ==========================================

@app.route("/api/health", methods=["GET"])
def health_check():
    """Confirm that the Flask application and API services are running."""
    return jsonify({
        "status": "success",
        "message": "Flask backend is running"
    }), 200


# ==========================================
# 3. Authentication API Endpoints
# ==========================================

@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    name = data.get("name")
    email = data.get("email")
    password = data.get("password")

    # Validate required fields
    if not name or not isinstance(name, str) or not name.strip():
        return jsonify({"error": "'name' is required and cannot be empty"}), 400

    if not email or not isinstance(email, str) or not email.strip():
        return jsonify({"error": "'email' is required and cannot be empty"}), 400

    if not password or not isinstance(password, str) or not password.strip():
        return jsonify({"error": "'password' is required and cannot be empty"}), 400

    cleaned_email = email.strip().lower()

    # Check whether the email already exists
    try:
        existing_user = User.query.filter_by(email=cleaned_email).first()
    except Exception:
        return jsonify({"error": "Database error while checking email availability"}), 500

    if existing_user:
        return jsonify({"error": "Email is already registered"}), 409

    # Hash the password securely and assign default role 'user'
    hashed_password = hash_password(password)
    new_user = User(
        name=name.strip(),
        email=cleaned_email,
        password_hash=hashed_password,
        role="user"
    )

    try:
        db.session.add(new_user)
        db.session.commit()
        return jsonify({
            "message": "User registered successfully",
            "user": new_user.to_dict()
        }), 201
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while registering user"}), 500


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    email = data.get("email")
    password = data.get("password")

    if not email or not isinstance(email, str) or not email.strip() or not password or not isinstance(password, str):
        return jsonify({"error": "Both 'email' and 'password' are required"}), 400

    try:
        user = User.query.filter_by(email=email.strip().lower()).first()
    except Exception:
        return jsonify({"error": "Database error while logging in"}), 500

    # Verify password without revealing if email or password was incorrect
    if not user or not verify_password(user.password_hash, password):
        return jsonify({"error": "Invalid email or password"}), 401

    # Generate JWT token using auth helper
    try:
        token = generate_token(user.id, user.role)
    except ValueError as e:
        return jsonify({"error": str(e)}), 500

    return jsonify({
        "token": token,
        "user": user.to_dict()
    }), 200


# ==========================================
# 4. Protected Task CRUD Endpoints
# ==========================================

VALID_PRIORITIES = {"low", "medium", "high"}
VALID_STATUSES = {"pending", "in_progress", "completed"}


# Task Creation API Endpoint
@app.route("/api/tasks", methods=["POST"])
@token_required
def create_task(current_user):
    # 1. Read JSON request body
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    # 2. Validate required title
    title = data.get("title")
    if not title or not isinstance(title, str) or not title.strip():
        return jsonify({"error": "'title' is required and cannot be empty"}), 400

    # 3. Read optional fields
    description = data.get("description")
    status_raw = data.get("status")
    priority_raw = data.get("priority")
    due_date_raw = data.get("due_date")

    # Validate status
    if status_raw is not None:
        if not isinstance(status_raw, str) or status_raw.lower() not in VALID_STATUSES:
            return jsonify({
                "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
            }), 400
        status = status_raw.lower()
    else:
        status = "pending"

    # Validate priority
    if priority_raw is not None:
        if not isinstance(priority_raw, str) or priority_raw.lower() not in VALID_PRIORITIES:
            return jsonify({
                "error": f"Invalid 'priority'. Allowed values: {', '.join(sorted(VALID_PRIORITIES))}"
            }), 400
        priority = priority_raw.lower()
    else:
        priority = "medium"
    due_date = None
    if due_date_raw:
        try:
            due_date = datetime.fromisoformat(due_date_raw)
        except (ValueError, TypeError):
            return jsonify({
                "error": "Invalid 'due_date' format. Please use ISO 8601 format (e.g., YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)"
            }), 400

    # Prevent tasks from being created with past due dates
    if due_date is not None and due_date.date() < datetime.now().date():
        return jsonify({
            "error": "Due date cannot be in the past."
        }), 400

    # Resolve optional project_id scoped to authenticated user
    project_id = None
    if "project_id" in data:
        project_id, err = _resolve_owned_project_id(current_user, data.get("project_id"))
        if err:
            return err

    # Resolve optional category scoped to authenticated user
    category_id = None
    category_raw = data.get("category")
    if category_raw and isinstance(category_raw, str) and category_raw.strip():
        clean_cat = category_raw.strip()
        cat_obj = Category.query.filter_by(user_id=current_user.id, name=clean_cat).first()
        if not cat_obj:
            cat_obj = Category(user_id=current_user.id, name=clean_cat)
            db.session.add(cat_obj)
            db.session.flush()
        category_id = cat_obj.id
    elif data.get("category_id"):
        cid = data.get("category_id")
        cat_obj = db.session.get(Category, cid)
        if cat_obj and cat_obj.user_id == current_user.id:
            category_id = cat_obj.id

    # Resolve optional project scoped to authenticated user
    project_id = None
    if "project_id" in data:
        project_id, project_error = resolve_project_id(current_user, data.get("project_id"))
        if project_error:
            return project_error

    # 4. Instantiate Task object bound to authenticated user
    task = Task(
        user_id=current_user.id,
        category_id=category_id,
        project_id=project_id,
        title=title.strip(),
        description=description,
        status=status,
        priority=priority,
        due_date=due_date
    )

    # 5. Persist to database with safe rollback on error
    try:
        db.session.add(task)
        db.session.commit()
        return jsonify(task.to_dict()), 201
    except Exception as e:
        app.logger.exception("Failed to create task")
        db.session.rollback()
        return jsonify({"error": "Database error while creating task"}), 500


# Task Retrieval API Endpoint (Only authenticated user's tasks)
@app.route("/api/tasks", methods=["GET"])
@token_required
def get_tasks(current_user):
    try:
        tasks = Task.query.filter_by(user_id=current_user.id).all()
        return jsonify([task.to_dict() for task in tasks]), 200
    except Exception as e:
        app.logger.exception("Failed to fetch tasks")
        return jsonify({"error": "Database error while fetching tasks"}), 500


# Single Task Retrieval API Endpoint (Ownership enforced)
@app.route("/api/tasks/<int:task_id>", methods=["GET"])
@token_required
def get_task(current_user, task_id):
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return jsonify({"error": "Database error while fetching task"}), 500

    if not task:
        return jsonify({"error": "Task not found"}), 404

    if task.user_id != current_user.id:
        return jsonify({"error": "You do not have permission to access this task"}), 403

    return jsonify(task.to_dict()), 200


# Task Update API Endpoint (Ownership enforced)
@app.route("/api/tasks/<int:task_id>", methods=["PUT"])
@token_required
def update_task(current_user, task_id):
    # 1. Find the existing task by ID
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return jsonify({"error": "Database error while fetching task"}), 500

    if not task:
        return jsonify({"error": "Task not found"}), 404

    # 2. Enforce ownership
    if task.user_id != current_user.id:
        return jsonify({"error": "You do not have permission to modify this task"}), 403

    # 3. Read and validate JSON request body
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    # 4. Validate and update 'title' if provided
    if "title" in data:
        title = data.get("title")
        if not title or not isinstance(title, str) or not title.strip():
            return jsonify({"error": "'title' must be a non-empty string"}), 400
        task.title = title.strip()

    # 5. Update 'description' if provided
    if "description" in data:
        task.description = data.get("description")

    # 6. Update 'status' if provided
    if "status" in data:
        status_raw = data.get("status")
        if status_raw is not None:
            if not isinstance(status_raw, str) or status_raw.lower() not in VALID_STATUSES:
                return jsonify({
                    "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
                }), 400
            task.status = status_raw.lower()

    # 7. Update 'priority' if provided
    if "priority" in data:
        priority_raw = data.get("priority")
        if priority_raw is not None:
            if not isinstance(priority_raw, str) or priority_raw.lower() not in VALID_PRIORITIES:
                return jsonify({
                    "error": f"Invalid 'priority'. Allowed values: {', '.join(sorted(VALID_PRIORITIES))}"
                }), 400
            task.priority = priority_raw.lower()
    # 8. Validate and update 'due_date' if provided
    if "due_date" in data:
        due_date_raw = data.get("due_date")
        if due_date_raw is None or due_date_raw == "":
            task.due_date = None
        else:
            try:
                new_due_date = datetime.fromisoformat(due_date_raw)
            except (ValueError, TypeError):
                return jsonify({
                    "error": "Invalid 'due_date' format. Please use ISO 8601 format (e.g., YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)"
                }), 400

            # Prevent updating tasks with past due dates
            if new_due_date.date() < datetime.now().date():
                return jsonify({
                    "error": "Due date cannot be in the past."
                }), 400

            task.due_date = new_due_date
    # 9. Update 'category' if provided
    if "category" in data:
        category_raw = data.get("category")
        if category_raw is None or (isinstance(category_raw, str) and not category_raw.strip()):
            task.category_id = None
        elif isinstance(category_raw, str):
            clean_cat = category_raw.strip()
            cat_obj = Category.query.filter_by(user_id=current_user.id, name=clean_cat).first()
            if not cat_obj:
                cat_obj = Category(user_id=current_user.id, name=clean_cat)
                db.session.add(cat_obj)
                db.session.flush()
            task.category_id = cat_obj.id
    elif "category_id" in data:
        cid = data.get("category_id")
        if cid is None or cid == "":
            task.category_id = None
        else:
            cat_obj = db.session.get(Category, cid)
            if cat_obj and cat_obj.user_id == current_user.id:
                task.category_id = cat_obj.id

    # 9b. Update 'project_id' if provided
    if "project_id" in data:
        project_id, err = _resolve_owned_project_id(current_user, data.get("project_id"))
        if err:
            return err
        task.project_id = project_id

    # user_id is deliberately immutable

    # 10. Commit changes to the database
    try:
        db.session.commit()
        return jsonify(task.to_dict()), 200
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while updating task"}), 500


# Task Deletion API Endpoint (Ownership enforced)
@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
@token_required
def delete_task(current_user, task_id):
    # 1. Find the existing task by ID
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return jsonify({"error": "Database error while fetching task"}), 500

    if not task:
        return jsonify({"error": "Task not found"}), 404

    # 2. Enforce ownership
    if task.user_id != current_user.id:
        return jsonify({"error": "You do not have permission to delete this task"}), 403

    # 3. Collect attachment file paths scoped to this task before DB deletion
    try:
        task_attachments = TaskAttachment.query.filter_by(task_id=task.id).all()
    except Exception:
        return jsonify({"error": "Database error while fetching task attachments"}), 500

    attachment_paths = []
    for attachment in task_attachments:
        file_path = _resolve_upload_path(attachment.stored_filename)
        if file_path is not None:
            attachment_paths.append(file_path)

    # 4. Delete the task (and cascaded attachment records) and commit transaction
    try:
        attachment_paths = _collect_upload_paths(
            TaskAttachment.query.filter_by(task_id=task.id).all()
        )
        db.session.delete(task)
        db.session.commit()
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while deleting task"}), 500

    # 5. Remove associated physical files inside UPLOAD_DIR after successful commit
    for file_path in attachment_paths:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            app.logger.exception(
                "Failed to remove attachment file during task deletion: %s",
                file_path,
            )

    return jsonify({"message": "Task deleted successfully"}), 200


# ==========================================
# 4A. Protected Project Management Endpoints
# ==========================================

MAX_PROJECT_NAME_LENGTH = 150


def _get_owned_project(current_user, project_id):
    """Fetch a project by ID and verify it belongs to current_user."""
    try:
        project = db.session.get(Project, project_id)
    except Exception:
        return None, (jsonify({"error": "Database error while fetching project"}), 500)

    if not project:
        return None, (jsonify({"error": "Project not found"}), 404)

    if project.user_id != current_user.id:
        return None, (jsonify({"error": "You do not have permission to access this project"}), 403)

    return project, None


def _resolve_owned_project_id(current_user, raw_project_id):
    """Validate an optional project_id and verify ownership by current_user."""
    if raw_project_id is None or raw_project_id == "":
        return None, None

    if isinstance(raw_project_id, bool):
        return None, (jsonify({"error": "Invalid 'project_id'"}), 400)

    try:
        pid = int(raw_project_id)
    except (TypeError, ValueError):
        return None, (jsonify({"error": "Invalid 'project_id'"}), 400)

    if pid <= 0:
        return None, (jsonify({"error": "Invalid 'project_id'"}), 400)

    project, err = _get_owned_project(current_user, pid)
    if err:
        return None, err

    return project.id, None


def _parse_project_date(raw_value, field_name):
    """Parse an optional ISO 8601 date/datetime string."""
    if raw_value is None or raw_value == "":
        return None, None

    if not isinstance(raw_value, str):
        return None, (jsonify({
            "error": f"Invalid '{field_name}' format. Please use ISO 8601 format (e.g., YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)"
        }), 400)

    try:
        return datetime.fromisoformat(raw_value.strip()), None
    except (ValueError, TypeError):
        return None, (jsonify({
            "error": f"Invalid '{field_name}' format. Please use ISO 8601 format (e.g., YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)"
        }), 400)


def _validate_project_date_order(start_date, due_date):
    """Ensure due_date is not earlier than start_date when both are set."""
    if start_date is not None and due_date is not None and due_date < start_date:
        return jsonify({"error": "Due date cannot be earlier than start date"}), 400
    return None


@app.route("/api/projects", methods=["POST"])
@token_required
def create_project(current_user):
    """Create a new project belonging to current_user."""
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    name = data.get("name")
    if not name or not isinstance(name, str) or not name.strip():
        return jsonify({"error": "'name' is required and cannot be empty"}), 400

    cleaned_name = name.strip()
    if len(cleaned_name) > MAX_PROJECT_NAME_LENGTH:
        return jsonify({
            "error": f"'name' cannot exceed {MAX_PROJECT_NAME_LENGTH} characters"
        }), 400

    description = data.get("description")
    if description is not None and not isinstance(description, str):
        return jsonify({"error": "'description' must be a string"}), 400

    status_raw = data.get("status")
    if status_raw is not None:
        if not isinstance(status_raw, str) or status_raw.lower() not in VALID_STATUSES:
            return jsonify({
                "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
            }), 400
        status = status_raw.lower()
    else:
        status = "pending"

    start_date, err = _parse_project_date(data.get("start_date"), "start_date")
    if err:
        return err

    due_date, err = _parse_project_date(data.get("due_date"), "due_date")
    if err:
        return err

    date_err = _validate_project_date_order(start_date, due_date)
    if date_err:
        return date_err

    project = Project(
        user_id=current_user.id,
        name=cleaned_name,
        description=description,
        start_date=start_date,
        due_date=due_date,
        status=status,
    )

    try:
        db.session.add(project)
        db.session.commit()
        return jsonify(project.to_dict()), 201
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while creating project"}), 500


@app.route("/api/projects", methods=["GET"])
@token_required
def get_projects(current_user):
    """List all projects belonging to current_user with progress metadata."""
    try:
        projects = (
            Project.query
            .filter_by(user_id=current_user.id)
            .order_by(Project.created_at.desc())
            .all()
        )
        return jsonify([project.to_dict() for project in projects]), 200
    except Exception:
        return jsonify({"error": "Database error while fetching projects"}), 500


@app.route("/api/projects/<int:project_id>", methods=["GET"])
@token_required
def get_project(current_user, project_id):
    """Retrieve a single owned project with progress metadata and associated tasks."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    return jsonify(project.to_dict(include_tasks=True)), 200


@app.route("/api/projects/<int:project_id>", methods=["PUT"])
@token_required
def update_project(current_user, project_id):
    """Update an owned project's fields without allowing ownership changes."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    if "name" in data:
        name = data.get("name")
        if not name or not isinstance(name, str) or not name.strip():
            return jsonify({"error": "'name' must be a non-empty string"}), 400
        cleaned_name = name.strip()
        if len(cleaned_name) > MAX_PROJECT_NAME_LENGTH:
            return jsonify({
                "error": f"'name' cannot exceed {MAX_PROJECT_NAME_LENGTH} characters"
            }), 400
        project.name = cleaned_name

    if "description" in data:
        description = data.get("description")
        if description is not None and not isinstance(description, str):
            return jsonify({"error": "'description' must be a string or null"}), 400
        project.description = description

    if "status" in data:
        status_raw = data.get("status")
        if not isinstance(status_raw, str) or status_raw.lower() not in VALID_STATUSES:
            return jsonify({
                "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
            }), 400
        project.status = status_raw.lower()

    if "start_date" in data:
        start_date, err = _parse_project_date(data.get("start_date"), "start_date")
        if err:
            return err
        project.start_date = start_date

    if "due_date" in data:
        due_date, err = _parse_project_date(data.get("due_date"), "due_date")
        if err:
            return err
        project.due_date = due_date

    date_err = _validate_project_date_order(project.start_date, project.due_date)
    if date_err:
        return date_err

    try:
        db.session.commit()
        return jsonify(project.to_dict()), 200
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while updating project"}), 500


@app.route("/api/projects/<int:project_id>", methods=["DELETE"])
@token_required
def delete_project(current_user, project_id):
    """Delete an owned project while preserving its tasks as individual tasks."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    try:
        attachment_paths = _collect_upload_paths(
            ProjectAttachment.query.filter_by(project_id=project.id).all()
        )
        Task.query.filter_by(project_id=project.id).update({"project_id": None})
        db.session.delete(project)
        db.session.commit()
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while deleting project"}), 500

    _delete_upload_paths(attachment_paths)
    return jsonify({"message": "Project deleted successfully"}), 200
  
# 4B. Protected Task Attachment Endpoints
# ==========================================

# Same allowlist as project attachments (defined once in projects_api.py)
ALLOWED_ATTACHMENT_EXTENSIONS = set(EXTENSION_MIME_TYPES)
MAX_TASK_ATTACHMENTS_BYTES = 10 * 1024 * 1024  # 10 MB


def _get_owned_task(current_user, task_id):
    """Fetch a task by ID and verify it belongs to current_user."""
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return None, (jsonify({"error": "Database error while fetching task"}), 500)

    if not task:
        return None, (jsonify({"error": "Task not found"}), 404)

    if task.user_id != current_user.id:
        return None, (jsonify({"error": "You do not have permission to access this task"}), 403)

    return task, None


def _get_owned_task_attachment(current_user, task_id, attachment_id):
    """Verify task ownership and fetch an attachment belonging to that task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return None, None, err

    try:
        attachment = db.session.get(TaskAttachment, attachment_id)
    except Exception:
        return None, None, (jsonify({"error": "Database error while fetching attachment"}), 500)

    if not attachment or attachment.task_id != task.id or attachment.user_id != current_user.id:
        return None, None, (jsonify({"error": "Attachment not found"}), 404)

    return task, attachment, None


def _resolve_upload_path(stored_filename):
    """Resolve stored_filename inside UPLOAD_DIR and prevent path traversal."""
    if not stored_filename or not isinstance(stored_filename, str):
        return None
    upload_root = UPLOAD_DIR.resolve()
    target_path = (upload_root / stored_filename).resolve()
    if target_path.parent != upload_root:
        return None
    return target_path


@app.route("/api/tasks/<int:task_id>/attachments", methods=["POST"])
@token_required
def upload_task_attachments(current_user, task_id):
    """Upload one or more attachments for an owned task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return err

    uploaded_files = [
        file_obj
        for key in request.files
        for file_obj in request.files.getlist(key)
        if file_obj and file_obj.filename
    ]
    if not uploaded_files:
        return jsonify({"error": "No files provided for upload"}), 400

    # Validate names, extensions and file contents; measure sizes before saving anything
    prepared_files, new_total_bytes, upload_error = prepare_uploads(uploaded_files)
    if upload_error:
        return upload_error

    # Enforce 10 MB combined attachment limit per task. The task row and its
    # attachment sizes are read with locking reads so simultaneous uploads
    # cannot both pass the check.
    try:
        db.session.query(Task.id).filter(Task.id == task.id).with_for_update().first()
        size_rows = (
            db.session.query(TaskAttachment.file_size)
            .filter(TaskAttachment.task_id == task.id)
            .with_for_update()
            .all()
        )
        existing_total_bytes = sum(int(row[0] or 0) for row in size_rows)
    except Exception:
        app.logger.exception("Failed to check task attachment size")
        db.session.rollback()
        return jsonify({"error": "Database error while checking attachment size limit"}), 500

    if existing_total_bytes + new_total_bytes > MAX_TASK_ATTACHMENTS_BYTES:
        db.session.rollback()
        return jsonify({
            "error": "Total attachment size for this task cannot exceed 10 MB"
        }), 400

    # Ensure upload directory exists and save files + database records atomically
    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        return jsonify({"error": "Server error while preparing upload storage"}), 500

    saved_paths = []
    created_attachments = []
    try:
        for item in prepared_files:
            dest_path = _resolve_upload_path(item["stored_filename"])
            if dest_path is None:
                raise ValueError("Invalid destination filename")
            item["file_obj"].save(str(dest_path))
            saved_paths.append(dest_path)

            attachment = TaskAttachment(
                task_id=task.id,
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
        db.session.rollback()
        for path in saved_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        return jsonify({"error": "Failed to save uploaded attachments"}), 500

    return jsonify({
        "message": f"{len(created_attachments)} attachment(s) uploaded successfully",
        "attachments": [att.to_dict() for att in created_attachments],
    }), 201


@app.route("/api/tasks/<int:task_id>/attachments", methods=["GET"])
@token_required
def list_task_attachments(current_user, task_id):
    """List attachment metadata for an owned task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return err

    try:
        attachments = (
            TaskAttachment.query
            .filter_by(task_id=task.id)
            .order_by(TaskAttachment.uploaded_at.desc())
            .all()
        )
        return jsonify([att.to_dict() for att in attachments]), 200
    except Exception:
        return jsonify({"error": "Database error while fetching attachments"}), 500


@app.route("/api/tasks/<int:task_id>/attachments/<int:attachment_id>/download", methods=["GET"])
@token_required
def download_task_attachment(current_user, task_id, attachment_id):
    """Download or preview an attachment belonging to an owned task."""
    _, attachment, err = _get_owned_task_attachment(current_user, task_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)
    if file_path is None or not file_path.is_file():
        return jsonify({"error": "Attachment file not found"}), 404

    as_attachment = request.args.get("download", "").lower() in {"1", "true", "yes"}
    return send_from_directory(
        str(UPLOAD_DIR.resolve()),
        attachment.stored_filename,
        mimetype=attachment.file_type,
        as_attachment=as_attachment,
        download_name=attachment.original_filename,
    )


@app.route("/api/tasks/<int:task_id>/attachments/<int:attachment_id>", methods=["DELETE"])
@token_required
def delete_task_attachment(current_user, task_id, attachment_id):
    """Delete an attachment file and its database record for an owned task."""
    _, attachment, err = _get_owned_task_attachment(current_user, task_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)
    if file_path is not None:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            return jsonify({"error": "Failed to delete attachment file from storage"}), 500

    try:
        db.session.delete(attachment)
        db.session.commit()
        return jsonify({"message": "Attachment deleted successfully"}), 200
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while deleting attachment"}), 500


# ==========================================
# 4B. Protected Task Attachment Endpoints
# ==========================================

ALLOWED_ATTACHMENT_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".pdf",
    ".csv", ".xls", ".xlsx",
    ".mp4", ".webm", ".mov",
}
MAX_TASK_ATTACHMENTS_BYTES = 10 * 1024 * 1024  # 10 MB


def _get_owned_task(current_user, task_id):
    """Fetch a task by ID and verify it belongs to current_user."""
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return None, (jsonify({"error": "Database error while fetching task"}), 500)

    if not task:
        return None, (jsonify({"error": "Task not found"}), 404)

    if task.user_id != current_user.id:
        return None, (jsonify({"error": "You do not have permission to access this task"}), 403)

    return task, None


def _get_owned_task_attachment(current_user, task_id, attachment_id):
    """Verify task ownership and fetch an attachment belonging to that task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return None, None, err

    try:
        attachment = db.session.get(TaskAttachment, attachment_id)
    except Exception:
        return None, None, (jsonify({"error": "Database error while fetching attachment"}), 500)

    if not attachment or attachment.task_id != task.id or attachment.user_id != current_user.id:
        return None, None, (jsonify({"error": "Attachment not found"}), 404)

    return task, attachment, None


def _resolve_upload_path(stored_filename):
    """Resolve stored_filename inside UPLOAD_DIR and prevent path traversal."""
    upload_root = UPLOAD_DIR.resolve()
    target_path = (upload_root / stored_filename).resolve()
    if target_path.parent != upload_root:
        return None
    return target_path


def _collect_upload_paths(attachments):
    """Resolve valid upload paths inside UPLOAD_DIR for a list of attachment records."""
    paths = []
    for att in attachments:
        stored_name = getattr(att, "stored_filename", None)
        if stored_name:
            resolved = _resolve_upload_path(stored_name)
            if resolved is not None:
                paths.append(resolved)
    return paths


def _delete_upload_paths(paths):
    """Safely remove resolved upload files after DB commit; ignore missing files."""
    for path in paths:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


@app.route("/api/tasks/<int:task_id>/attachments", methods=["POST"])
@token_required
def upload_task_attachments(current_user, task_id):
    """Upload one or more attachments for an owned task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return err

    uploaded_files = [
        file_obj
        for key in request.files
        for file_obj in request.files.getlist(key)
        if file_obj and file_obj.filename
    ]
    if not uploaded_files:
        return jsonify({"error": "No files provided for upload"}), 400

    # Validate extensions, filenames, and measure sizes before saving anything
    prepared_files = []
    new_total_bytes = 0

    for file_obj in uploaded_files:
        original_name = secure_filename(file_obj.filename)
        if not original_name:
            return jsonify({"error": "Invalid filename provided"}), 400

        ext = Path(original_name).suffix.lower()
        if ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
            allowed_list = ", ".join(sorted(ALLOWED_ATTACHMENT_EXTENSIONS))
            return jsonify({
                "error": f"Unsupported file type '{ext or 'unknown'}'. Allowed extensions: {allowed_list}"
            }), 400

        file_obj.stream.seek(0, os.SEEK_END)
        file_size = file_obj.stream.tell()
        file_obj.stream.seek(0)

        new_total_bytes += file_size
        detected_type = (
            file_obj.mimetype
            or mimetypes.guess_type(original_name)[0]
            or "application/octet-stream"
        )[:100]

        prepared_files.append({
            "file_obj": file_obj,
            "original_filename": original_name[:255],
            "stored_filename": f"{uuid.uuid4().hex}{ext}",
            "file_type": detected_type,
            "file_size": file_size,
        })

    # Enforce 10 MB combined attachment limit per task
    try:
        existing_total_bytes = (
            db.session.query(db.func.coalesce(db.func.sum(TaskAttachment.file_size), 0))
            .filter(TaskAttachment.task_id == task.id)
            .scalar()
        )
    except Exception:
        return jsonify({"error": "Database error while checking attachment size limit"}), 500

    if existing_total_bytes + new_total_bytes > MAX_TASK_ATTACHMENTS_BYTES:
        return jsonify({
            "error": "Total attachment size for this task cannot exceed 10 MB"
        }), 400

    # Ensure upload directory exists and save files + database records atomically
    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        return jsonify({"error": "Server error while preparing upload storage"}), 500

    saved_paths = []
    created_attachments = []
    try:
        for item in prepared_files:
            dest_path = _resolve_upload_path(item["stored_filename"])
            if dest_path is None:
                raise ValueError("Invalid destination filename")
            item["file_obj"].save(str(dest_path))
            saved_paths.append(dest_path)

            attachment = TaskAttachment(
                task_id=task.id,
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
        db.session.rollback()
        for path in saved_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        return jsonify({"error": "Failed to save uploaded attachments"}), 500

    return jsonify({
        "message": f"{len(created_attachments)} attachment(s) uploaded successfully",
        "attachments": [att.to_dict() for att in created_attachments],
    }), 201


@app.route("/api/tasks/<int:task_id>/attachments", methods=["GET"])
@token_required
def list_task_attachments(current_user, task_id):
    """List attachment metadata for an owned task."""
    task, err = _get_owned_task(current_user, task_id)
    if err:
        return err

    try:
        attachments = (
            TaskAttachment.query
            .filter_by(task_id=task.id)
            .order_by(TaskAttachment.uploaded_at.desc())
            .all()
        )
        return jsonify([att.to_dict() for att in attachments]), 200
    except Exception:
        return jsonify({"error": "Database error while fetching attachments"}), 500


@app.route("/api/tasks/<int:task_id>/attachments/<int:attachment_id>/download", methods=["GET"])
@token_required
def download_task_attachment(current_user, task_id, attachment_id):
    """Download or preview an attachment belonging to an owned task."""
    _, attachment, err = _get_owned_task_attachment(current_user, task_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)
    if file_path is None or not file_path.is_file():
        return jsonify({"error": "Attachment file not found"}), 404

    as_attachment = request.args.get("download", "").lower() in {"1", "true", "yes"}
    return send_from_directory(
        str(UPLOAD_DIR.resolve()),
        attachment.stored_filename,
        mimetype=attachment.file_type,
        as_attachment=as_attachment,
        download_name=attachment.original_filename,
    )


@app.route("/api/tasks/<int:task_id>/attachments/<int:attachment_id>", methods=["DELETE"])
@token_required
def delete_task_attachment(current_user, task_id, attachment_id):
    """Delete an attachment database record and then its physical file for an owned task."""
    _, attachment, err = _get_owned_task_attachment(current_user, task_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)

    try:
        db.session.delete(attachment)
        db.session.commit()
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while deleting attachment"}), 500

    if file_path is not None:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            return jsonify({"error": "Attachment record deleted, but failed to delete physical file from storage"}), 500

    return jsonify({"message": "Attachment deleted successfully"}), 200


# ==========================================
# 4C. Protected Project Attachment Endpoints
# ==========================================

MAX_PROJECT_ATTACHMENTS_BYTES = MAX_TASK_ATTACHMENTS_BYTES  # 10 MB


def _get_owned_project_attachment(current_user, project_id, attachment_id):
    """Verify project ownership and fetch an attachment belonging to that project."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return None, None, err

    try:
        attachment = db.session.get(ProjectAttachment, attachment_id)
    except Exception:
        return None, None, (jsonify({"error": "Database error while fetching attachment"}), 500)

    if not attachment or attachment.project_id != project.id or attachment.user_id != current_user.id:
        return None, None, (jsonify({"error": "Attachment not found"}), 404)

    return project, attachment, None


def _prepare_uploaded_files(files_dict):
    """Validate uploaded multipart files and prepare metadata before saving."""
    uploaded_files = [
        file_obj
        for key in files_dict
        for file_obj in files_dict.getlist(key)
        if file_obj and file_obj.filename
    ]
    if not uploaded_files:
        return None, 0, (jsonify({"error": "No files provided for upload"}), 400)

    prepared_files = []
    new_total_bytes = 0

    for file_obj in uploaded_files:
        original_name = secure_filename(file_obj.filename)
        if not original_name:
            return None, 0, (jsonify({"error": "Invalid filename provided"}), 400)

        ext = Path(original_name).suffix.lower()
        if ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
            allowed_list = ", ".join(sorted(ALLOWED_ATTACHMENT_EXTENSIONS))
            return None, 0, (jsonify({
                "error": f"Unsupported file type '{ext or 'unknown'}'. Allowed extensions: {allowed_list}"
            }), 400)

        file_obj.stream.seek(0, os.SEEK_END)
        file_size = file_obj.stream.tell()
        file_obj.stream.seek(0)

        new_total_bytes += file_size
        detected_type = (
            file_obj.mimetype
            or mimetypes.guess_type(original_name)[0]
            or "application/octet-stream"
        )[:100]

        prepared_files.append({
            "file_obj": file_obj,
            "original_filename": original_name[:255],
            "stored_filename": f"{uuid.uuid4().hex}{ext}",
            "file_type": detected_type,
            "file_size": file_size,
        })

    return prepared_files, new_total_bytes, None


@app.route("/api/projects/<int:project_id>/attachments", methods=["POST"])
@token_required
def upload_project_attachments(current_user, project_id):
    """Upload one or more attachments for an owned project."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    prepared_files, new_total_bytes, err = _prepare_uploaded_files(request.files)
    if err:
        return err

    try:
        existing_total_bytes = (
            db.session.query(db.func.coalesce(db.func.sum(ProjectAttachment.file_size), 0))
            .filter(ProjectAttachment.project_id == project.id)
            .scalar()
        )
    except Exception:
        return jsonify({"error": "Database error while checking attachment size limit"}), 500

    if existing_total_bytes + new_total_bytes > MAX_PROJECT_ATTACHMENTS_BYTES:
        return jsonify({
            "error": "Total attachment size for this project cannot exceed 10 MB"
        }), 400

    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        return jsonify({"error": "Server error while preparing upload storage"}), 500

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
        db.session.rollback()
        for path in saved_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        return jsonify({"error": "Failed to save uploaded attachments"}), 500

    return jsonify({
        "message": f"{len(created_attachments)} attachment(s) uploaded successfully",
        "attachments": [att.to_dict() for att in created_attachments],
    }), 201


@app.route("/api/projects/<int:project_id>/attachments", methods=["GET"])
@token_required
def list_project_attachments(current_user, project_id):
    """List attachment metadata for an owned project."""
    project, err = _get_owned_project(current_user, project_id)
    if err:
        return err

    try:
        attachments = (
            ProjectAttachment.query
            .filter_by(project_id=project.id)
            .order_by(ProjectAttachment.uploaded_at.desc())
            .all()
        )
        return jsonify([att.to_dict() for att in attachments]), 200
    except Exception:
        return jsonify({"error": "Database error while fetching attachments"}), 500


@app.route("/api/projects/<int:project_id>/attachments/<int:attachment_id>/download", methods=["GET"])
@token_required
def download_project_attachment(current_user, project_id, attachment_id):
    """Download or preview an attachment belonging to an owned project."""
    _, attachment, err = _get_owned_project_attachment(current_user, project_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)
    if file_path is None or not file_path.is_file():
        return jsonify({"error": "Attachment file not found"}), 404

    as_attachment = request.args.get("download", "").lower() in {"1", "true", "yes"}
    return send_from_directory(
        str(UPLOAD_DIR.resolve()),
        attachment.stored_filename,
        mimetype=attachment.file_type,
        as_attachment=as_attachment,
        download_name=attachment.original_filename,
    )


@app.route("/api/projects/<int:project_id>/attachments/<int:attachment_id>", methods=["DELETE"])
@token_required
def delete_project_attachment(current_user, project_id, attachment_id):
    """Delete an attachment database record and then its physical file for an owned project."""
    _, attachment, err = _get_owned_project_attachment(current_user, project_id, attachment_id)
    if err:
        return err

    file_path = _resolve_upload_path(attachment.stored_filename)

    try:
        db.session.delete(attachment)
        db.session.commit()
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Database error while deleting attachment"}), 500

    if file_path is not None:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            return jsonify({"error": "Attachment record deleted, but failed to delete physical file from storage"}), 500

    return jsonify({"message": "Attachment deleted successfully"}), 200


# ==========================================
# 4D. Protected CSV Import / Export Endpoints
# ==========================================

CSV_TASK_COLUMNS = [
    "title",
    "description",
    "status",
    "priority",
    "due_date",
    "category_id",
    "project_id",
]


def _resolve_owned_category_id(current_user, raw_category_id):
    """Validate an optional category_id and verify ownership by current_user."""
    if raw_category_id is None or str(raw_category_id).strip() == "":
        return None, None

    try:
        cid = int(str(raw_category_id).strip())
    except (TypeError, ValueError):
        return None, "Invalid 'category_id'"

    if cid <= 0:
        return None, "Invalid 'category_id'"

    category = db.session.get(Category, cid)
    if not category:
        return None, "Category not found"

    if category.user_id != current_user.id:
        return None, "You do not have permission to access this category"

    return category.id, None


@app.route("/api/tasks/export", methods=["GET"])
@token_required
def export_tasks_csv(current_user):
    """Export all tasks belonging to current_user as a downloadable CSV file."""
    try:
        tasks = (
            Task.query
            .filter_by(user_id=current_user.id)
            .order_by(Task.created_at.desc())
            .all()
        )
    except Exception:
        return jsonify({"error": "Database error while exporting tasks"}), 500

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(CSV_TASK_COLUMNS)

    for task in tasks:
        writer.writerow([
            task.title,
            task.description or "",
            task.status,
            task.priority,
            task.due_date.isoformat() if task.due_date else "",
            task.category_id if task.category_id is not None else "",
            task.project_id if task.project_id is not None else "",
        ])

    return Response(
        output.getvalue(),
        status=200,
        mimetype="text/csv",
        headers={
            "Content-Disposition": "attachment; filename=tasks_export.csv"
        },
    )


@app.route("/api/tasks/import", methods=["POST"])
@token_required
def import_tasks_csv(current_user):
    """Import tasks for current_user from an uploaded CSV file (field name: 'file')."""
    file_obj = request.files.get("file")
    if not file_obj or not file_obj.filename:
        return jsonify({"error": "No CSV file provided under field 'file'"}), 400

    filename = secure_filename(file_obj.filename)
    if not filename or Path(filename).suffix.lower() != ".csv":
        return jsonify({"error": "Uploaded file must be a valid .csv file"}), 400

    try:
        raw_bytes = file_obj.read()
        csv_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        return jsonify({"error": "CSV file must be UTF-8 encoded"}), 400
    except Exception:
        return jsonify({"error": "Failed to read uploaded CSV file"}), 400

    if not csv_text.strip():
        return jsonify({"error": "CSV file is empty"}), 400

    tasks_to_import = []
    row_errors = []

    try:
        reader = csv.DictReader(io.StringIO(csv_text))
        if not reader.fieldnames:
            return jsonify({"error": "CSV file is missing header columns"}), 400

        normalized_headers = [h.strip() for h in reader.fieldnames if h is not None]
        if "title" not in normalized_headers:
            return jsonify({"error": "CSV file must include the required 'title' column"}), 400

        for row_num, raw_row in enumerate(reader, start=2):
            row = {
                (k.strip() if k is not None else ""): (v.strip() if isinstance(v, str) else "")
                for k, v in raw_row.items()
            }

            # Skip completely blank lines
            if not any(row.values()):
                continue

            title = row.get("title", "")
            if not title:
                row_errors.append({"row": row_num, "error": "'title' is required and cannot be empty"})
                continue
            if len(title) > 255:
                row_errors.append({"row": row_num, "error": "'title' cannot exceed 255 characters"})
                continue

            description = row.get("description") or None

            status_raw = row.get("status", "")
            if status_raw:
                status_val = status_raw.lower()
                if status_val not in VALID_STATUSES:
                    row_errors.append({
                        "row": row_num,
                        "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}",
                    })
                    continue
            else:
                status_val = "pending"

            priority_raw = row.get("priority", "")
            if priority_raw:
                priority_val = priority_raw.lower()
                if priority_val not in VALID_PRIORITIES:
                    row_errors.append({
                        "row": row_num,
                        "error": f"Invalid 'priority'. Allowed values: {', '.join(sorted(VALID_PRIORITIES))}",
                    })
                    continue
            else:
                priority_val = "medium"

            due_date_raw = row.get("due_date", "")
            due_date_val = None
            if due_date_raw:
                try:
                    due_date_val = datetime.fromisoformat(due_date_raw)
                except (ValueError, TypeError):
                    row_errors.append({
                        "row": row_num,
                        "error": "Invalid 'due_date' format. Use ISO 8601 format (e.g., YYYY-MM-DD)",
                    })
                    continue

            category_id, cat_err = _resolve_owned_category_id(current_user, row.get("category_id"))
            if cat_err:
                row_errors.append({"row": row_num, "error": cat_err})
                continue

            project_id, proj_err = _resolve_owned_project_id(current_user, row.get("project_id"))
            if proj_err:
                err_resp, _ = proj_err
                err_json = err_resp.get_json(silent=True) or {}
                row_errors.append({"row": row_num, "error": err_json.get("error", "Invalid 'project_id'")})
                continue

            tasks_to_import.append(Task(
                user_id=current_user.id,
                category_id=category_id,
                project_id=project_id,
                title=title,
                description=description,
                status=status_val,
                priority=priority_val,
                due_date=due_date_val,
            ))
    except csv.Error:
        return jsonify({"error": "Malformed CSV file"}), 400

    if tasks_to_import:
        try:
            db.session.add_all(tasks_to_import)
            db.session.commit()
        except Exception:
            db.session.rollback()
            return jsonify({"error": "Database error while importing tasks"}), 500

    return jsonify({
        "message": "CSV import completed",
        "imported_count": len(tasks_to_import),
        "error_count": len(row_errors),
        "errors": row_errors,
    }), 200


# ==========================================
# 5. Protected Administrator API Endpoints
# ==========================================

# 5.1 System-wide Statistics (Admin Only)
@app.route("/api/admin/stats", methods=["GET"])
@token_required
@admin_required
def get_admin_stats(current_user):
    """
    Retrieve real database metrics across the entire application:
    Total users, admins, tasks by status/priority, categories, and recent activity.
    """
    try:
        total_users = User.query.count()
        admin_count = User.query.filter_by(role="admin").count()
        regular_users = total_users - admin_count

        total_tasks = Task.query.count()
        pending_tasks = Task.query.filter_by(status="pending").count()
        in_progress_tasks = Task.query.filter_by(status="in_progress").count()
        completed_tasks = Task.query.filter_by(status="completed").count()

        low_priority = Task.query.filter_by(priority="low").count()
        medium_priority = Task.query.filter_by(priority="medium").count()
        high_priority = Task.query.filter_by(priority="high").count()

        total_categories = Category.query.count()
        completion_rate = round((completed_tasks / total_tasks * 100), 1) if total_tasks > 0 else 0.0

        # Recent 5 registrations
        recent_users_list = User.query.order_by(User.created_at.desc()).limit(5).all()
        recent_users = []
        for u in recent_users_list:
            u_dict = u.to_dict()
            u_dict["task_count"] = len(u.tasks)
            recent_users.append(u_dict)

        return jsonify({
            "total_users": total_users,
            "admin_count": admin_count,
            "regular_user_count": regular_users,
            "total_tasks": total_tasks,
            "pending_tasks": pending_tasks,
            "in_progress_tasks": in_progress_tasks,
            "completed_tasks": completed_tasks,
            "completion_rate": completion_rate,
            "priority_breakdown": {
                "low": low_priority,
                "medium": medium_priority,
                "high": high_priority
            },
            "total_categories": total_categories,
            "recent_users": recent_users
        }), 200
    except Exception as e:
        return jsonify({"error": f"Database error while calculating admin stats: {str(e)}"}), 500


# 5.2 User Management: List & Search Users (Admin Only)
@app.route("/api/admin/users", methods=["GET"])
@token_required
@admin_required
def get_admin_users(current_user):
    """
    List registered users with task counts and search/filter capability.
    """
    try:
        search_query = request.args.get("q", "").strip()
        role_filter = request.args.get("role", "all").strip().lower()

        query = User.query
        if search_query:
            pattern = f"%{search_query}%"
            query = query.filter((User.name.ilike(pattern)) | (User.email.ilike(pattern)))

        if role_filter in ("user", "admin"):
            query = query.filter_by(role=role_filter)

        users = query.order_by(User.created_at.desc()).all()
        results = []
        for u in users:
            u_dict = u.to_dict()
            u_dict["task_count"] = len(u.tasks)
            u_dict["completed_task_count"] = sum(1 for t in u.tasks if t.status == "completed")
            u_dict["is_current_admin"] = (u.id == current_user.id)
            results.append(u_dict)

        return jsonify(results), 200
    except Exception as e:
        return jsonify({"error": f"Database error while fetching users: {str(e)}"}), 500


# 5.3 User Management: Delete User with Self-Deletion Safeguard (Admin Only)
@app.route("/api/admin/users/<int:user_id>", methods=["DELETE"])
@token_required
@admin_required
def delete_admin_user(current_user, user_id):
    """
    Delete a user account and associated tasks/categories safely.
    Strictly forbids deleting the currently authenticated administrator.
    """
    if user_id == current_user.id:
        return jsonify({
            "error": "Security safeguard: Administrators cannot delete their own account."
        }), 400

    try:
        target_user = db.session.get(User, user_id)
    except Exception:
        return jsonify({"error": "Database error while fetching user"}), 500

    if not target_user:
        return jsonify({"error": "User not found"}), 404

    target_email = target_user.email
    try:
        attachment_paths = _collect_upload_paths(
            TaskAttachment.query.filter_by(user_id=target_user.id).all()
        )
        attachment_paths.extend(
            _collect_upload_paths(
                ProjectAttachment.query.filter_by(user_id=target_user.id).all()
            )
        )
        db.session.delete(target_user)
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Database error while deleting user: {str(e)}"}), 500

    _delete_upload_paths(attachment_paths)
    return jsonify({
        "message": f"User '{target_email}' and all associated tasks/categories were deleted successfully."
    }), 200


# 5.4 Cross-Workspace Task Management: List All Tasks (Admin Only)
@app.route("/api/admin/tasks", methods=["GET"])
@token_required
@admin_required
def get_admin_tasks(current_user):
    """
    List tasks across all users with title/description search, status, and priority filtering.
    """
    try:
        search_query = request.args.get("q", "").strip()
        status_filter = request.args.get("status", "all").strip().lower()
        priority_filter = request.args.get("priority", "all").strip().lower()
        user_id_filter = request.args.get("user_id")

        query = Task.query
        if search_query:
            pattern = f"%{search_query}%"
            query = query.filter((Task.title.ilike(pattern)) | (Task.description.ilike(pattern)))

        if status_filter in VALID_STATUSES:
            query = query.filter_by(status=status_filter)

        if priority_filter in VALID_PRIORITIES:
            query = query.filter_by(priority=priority_filter)

        if user_id_filter:
            try:
                uid = int(user_id_filter)
                query = query.filter_by(user_id=uid)
            except ValueError:
                pass

        tasks = query.order_by(Task.created_at.desc()).all()
        results = []
        for t in tasks:
            t_dict = t.to_dict()
            t_dict["user_name"] = t.user.name if t.user else "Unknown"
            t_dict["user_email"] = t.user.email if t.user else "Unknown"
            results.append(t_dict)

        return jsonify(results), 200
    except Exception as e:
        return jsonify({"error": f"Database error while fetching tasks: {str(e)}"}), 500


# 5.5 Cross-Workspace Task Management: Update Task (Admin Only)
@app.route("/api/admin/tasks/<int:task_id>", methods=["PUT"])
@token_required
@admin_required
def update_admin_task(current_user, task_id):
    """
    Modify task status, priority, title, description or due date as administrator.
    """
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return jsonify({"error": "Database error while fetching task"}), 500

    if not task:
        return jsonify({"error": "Task not found"}), 404

    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON"}), 400

    if "title" in data:
        title = data.get("title")
        if not title or not isinstance(title, str) or not title.strip():
            return jsonify({"error": "'title' must be a non-empty string"}), 400
        task.title = title.strip()

    if "description" in data:
        task.description = data.get("description")

    if "status" in data:
        status_raw = data.get("status")
        if status_raw is not None:
            if not isinstance(status_raw, str) or status_raw.lower() not in VALID_STATUSES:
                return jsonify({
                    "error": f"Invalid 'status'. Allowed values: {', '.join(sorted(VALID_STATUSES))}"
                }), 400
            task.status = status_raw.lower()

    if "priority" in data:
        priority_raw = data.get("priority")
        if priority_raw is not None:
            if not isinstance(priority_raw, str) or priority_raw.lower() not in VALID_PRIORITIES:
                return jsonify({
                    "error": f"Invalid 'priority'. Allowed values: {', '.join(sorted(VALID_PRIORITIES))}"
                }), 400
            task.priority = priority_raw.lower()

    if "due_date" in data:
        due_date_raw = data.get("due_date")
        if due_date_raw is None or due_date_raw == "":
            task.due_date = None
        else:
            try:
                task.due_date = datetime.fromisoformat(due_date_raw)
            except (ValueError, TypeError):
                return jsonify({
                    "error": "Invalid 'due_date' format. Please use ISO 8601 format."
                }), 400

    try:
        db.session.commit()
        t_dict = task.to_dict()
        t_dict["user_name"] = task.user.name if task.user else "Unknown"
        t_dict["user_email"] = task.user.email if task.user else "Unknown"
        return jsonify(t_dict), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Database error while updating task: {str(e)}"}), 500


# 5.6 Cross-Workspace Task Management: Delete Task (Admin Only)
@app.route("/api/admin/tasks/<int:task_id>", methods=["DELETE"])
@token_required
@admin_required
def delete_admin_task(current_user, task_id):
    """
    Delete any task across the system as an administrator.
    """
    try:
        task = db.session.get(Task, task_id)
    except Exception:
        return jsonify({"error": "Database error while fetching task"}), 500

    if not task:
        return jsonify({"error": "Task not found"}), 404

    task_title = task.title
    try:
        attachment_paths = _collect_upload_paths(
            TaskAttachment.query.filter_by(task_id=task.id).all()
        )
        db.session.delete(task)
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Database error while deleting task: {str(e)}"}), 500

    _delete_upload_paths(attachment_paths)
    return jsonify({"message": f"Task '{task_title}' was deleted successfully by administrator."}), 200


if __name__ == "__main__":
    app.run(debug=True, port=5000)
