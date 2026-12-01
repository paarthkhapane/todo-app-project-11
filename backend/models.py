# """
# FlowTask - SQLAlchemy Data Models
# Defines User, Category, and Task models for the To-Do application.
# Maps directly to MySQL tables in database/schema.sql.
# """

# from datetime import datetime

# try:
#     from flask_sqlalchemy import SQLAlchemy
#     db = SQLAlchemy()
# except ImportError:
#     # Graceful fallback when Flask-SQLAlchemy is not installed in the environment
#     class _MockColumn:
#         def __init__(self, *args, **kwargs):
#             pass

#     class _MockQuery:
#         def filter_by(self, **kwargs):
#             return self

#         def first(self):
#             return None

#         def all(self):
#             return []

#     class _MockSession:
#         def get(self, model, ident):
#             return None

#         def add(self, obj):
#             pass

#         def flush(self):
#             pass

#         def commit(self):
#             pass

#         def rollback(self):
#             pass

#         def delete(self, obj):
#             pass

#     class _MockDB:
#         Model = object
#         session = _MockSession()

#         def Column(self, *args, **kwargs):
#             return _MockColumn(*args, **kwargs)

#         def Integer(self, *args, **kwargs):
#             return _MockColumn()

#         def String(self, *args, **kwargs):
#             return _MockColumn()

#         def Text(self, *args, **kwargs):
#             return _MockColumn()

#         def DateTime(self, *args, **kwargs):
#             return _MockColumn()

#         def ForeignKey(self, *args, **kwargs):
#             return _MockColumn()

#         def relationship(self, *args, **kwargs):
#             return []

#         def init_app(self, app):
#             pass

#     db = _MockDB()


# class User(db.Model):
#     """
#     User model representing registered users in the To-Do application.
#     """
#     __tablename__ = "users"

#     id = db.Column(db.Integer, primary_key=True)
#     name = db.Column(db.String(100), nullable=False)
#     email = db.Column(db.String(255), unique=True, nullable=False)
#     password_hash = db.Column(db.String(255), nullable=False)
#     created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
#     role = db.Column(db.String(20), nullable=False, default="user")

#     # One-to-many relationship: A user can have many tasks
#     tasks = db.relationship("Task", backref="user", lazy=True, cascade="all, delete-orphan")
#     # One-to-many relationship: A user can have many categories
#     categories = db.relationship("Category", backref="user", lazy=True, cascade="all, delete-orphan")

#     def to_dict(self):
#         return {
#             "id": self.id,
#             "name": self.name,
#             "email": self.email,
#             "role": self.role,
#             "created_at": self.created_at.isoformat() if self.created_at else None,
#         }

#     def __repr__(self):
#         return f"<User {self.email}>"


# class Category(db.Model):
#     """
#     Category model representing task categories created by users.
#     Maps directly to the existing 'categories' table in database/schema.sql.
#     """
#     __tablename__ = "categories"

#     id = db.Column(db.Integer, primary_key=True)
#     user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
#     name = db.Column(db.String(100), nullable=False)
#     created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

#     # One-to-many relationship: A category can have many tasks
#     tasks = db.relationship("Task", backref="category", lazy=True)

#     def to_dict(self):
#         return {
#             "id": self.id,
#             "user_id": self.user_id,
#             "name": self.name,
#             "created_at": self.created_at.isoformat() if self.created_at else None,
#         }

#     def __repr__(self):
#         return f"<Category {self.name}>"


# class Task(db.Model):
#     """
#     Task model representing to-do tasks created by users.
#     Maps directly to the existing 'tasks' table in database/schema.sql.
#     """
#     __tablename__ = "tasks"

#     id = db.Column(db.Integer, primary_key=True)
#     user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
#     category_id = db.Column(db.Integer, db.ForeignKey("categories.id"), nullable=True)
#     title = db.Column(db.String(255), nullable=False)
#     description = db.Column(db.Text, nullable=True)
#     status = db.Column(db.String(50), nullable=False, default="pending")
#     priority = db.Column(db.String(20), nullable=False, default="medium")
#     due_date = db.Column(db.DateTime, nullable=True)
#     created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

#     def to_dict(self):
#         return {
#             "id": self.id,
#             "user_id": self.user_id,
#             "category_id": self.category_id,
#             "category": self.category.name if self.category else None,
#             "title": self.title,
#             "description": self.description,
#             "status": self.status,
#             "priority": self.priority,
#             "due_date": self.due_date.isoformat() if self.due_date else None,
#             "created_at": self.created_at.isoformat() if self.created_at else None,
#         }

#     def __repr__(self):
#         return f"<Task {self.title}>"

"""
FlowTask - SQLAlchemy Data Models
Defines User, Category, Task, Project, TaskAttachment,
and ProjectAttachment models.
"""

from datetime import datetime

try:
    from flask_sqlalchemy import SQLAlchemy
    from sqlalchemy.dialects.mysql import INTEGER

    db = SQLAlchemy()
    ID_TYPE = INTEGER(unsigned=True)

except ImportError:
    class _MockColumn:
        def __init__(self, *args, **kwargs):
            pass

    class _MockQuery:
        def filter_by(self, **kwargs):
            return self

        def first(self):
            return None

        def all(self):
            return []

    class _MockSession:
        def get(self, model, ident):
            return None

        def add(self, obj):
            pass

        def flush(self):
            pass

        def commit(self):
            pass

        def rollback(self):
            pass

        def delete(self, obj):
            pass

    class _MockDB:
        Model = object
        session = _MockSession()

        def Column(self, *args, **kwargs):
            return _MockColumn(*args, **kwargs)

        def Integer(self, *args, **kwargs):
            return _MockColumn()

        def String(self, *args, **kwargs):
            return _MockColumn()

        def Text(self, *args, **kwargs):
            return _MockColumn()

        def DateTime(self, *args, **kwargs):
            return _MockColumn()

        def Date(self, *args, **kwargs):
            return _MockColumn()

        def BigInteger(self, *args, **kwargs):
            return _MockColumn()

        def ForeignKey(self, *args, **kwargs):
            return _MockColumn()

        def relationship(self, *args, **kwargs):
            return []

        def init_app(self, app):
            pass

    db = _MockDB()
    ID_TYPE = db.Integer


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(ID_TYPE, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    role = db.Column(db.String(20), nullable=False, default="user")

    tasks = db.relationship(
        "Task", backref="user", lazy=True, cascade="all, delete-orphan"
    )
    categories = db.relationship(
        "Category", backref="user", lazy=True, cascade="all, delete-orphan"
    )
    projects = db.relationship(
        "Project", backref="user", lazy=True, cascade="all, delete-orphan"
    )


class Category(db.Model):
    __tablename__ = "categories"

    id = db.Column(ID_TYPE, primary_key=True)
    user_id = db.Column(
        ID_TYPE, db.ForeignKey("users.id"), nullable=False
    )
    name = db.Column(db.String(100), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    tasks = db.relationship("Task", backref="category", lazy=True)


class Project(db.Model):
    __tablename__ = "projects"

    id = db.Column(ID_TYPE, primary_key=True)
    user_id = db.Column(
        ID_TYPE, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name = db.Column(db.String(150), nullable=False)
    description = db.Column(db.Text, nullable=True)
    start_date = db.Column(db.DateTime, nullable=True)
    due_date = db.Column(db.DateTime, nullable=True)
    status = db.Column(db.String(20), nullable=False, default="pending")
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(
        db.DateTime, default=datetime.utcnow,
        onupdate=datetime.utcnow, nullable=False
    )

    tasks = db.relationship(
        "Task", backref="project", lazy=True, passive_deletes=True
    )
    attachments = db.relationship(
        "ProjectAttachment", backref="project",
        lazy=True, cascade="all, delete-orphan"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "description": self.description,
            "start_date": self.start_date.isoformat() if self.start_date else None,
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class Task(db.Model):
    __tablename__ = "tasks"

    id = db.Column(ID_TYPE, primary_key=True)
    user_id = db.Column(
        ID_TYPE, db.ForeignKey("users.id"), nullable=False
    )
    category_id = db.Column(
        ID_TYPE, db.ForeignKey("categories.id"), nullable=True
    )
    project_id = db.Column(
        ID_TYPE, db.ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(50), nullable=False, default="pending")
    priority = db.Column(db.String(20), nullable=False, default="medium")
    due_date = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(
        db.DateTime, default=datetime.utcnow,
        onupdate=datetime.utcnow, nullable=False
    )

    attachments = db.relationship(
        "TaskAttachment", backref="task",
        lazy=True, cascade="all, delete-orphan"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "category_id": self.category_id,
            "project_id": self.project_id,
            "category": self.category.name if self.category else None,
            "project": self.project.name if self.project else None,
            "title": self.title,
            "description": self.description,
            "status": self.status,
            "priority": self.priority,
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class TaskAttachment(db.Model):
    __tablename__ = "task_attachments"

    id = db.Column(ID_TYPE, primary_key=True)
    task_id = db.Column(
        ID_TYPE, db.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False
    )
    user_id = db.Column(
        ID_TYPE, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    original_filename = db.Column(db.String(255), nullable=False)
    stored_filename = db.Column(db.String(255), nullable=False, unique=True)
    file_type = db.Column(db.String(100), nullable=False)
    file_size = db.Column(db.BigInteger, nullable=False)
    uploaded_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "task_id": self.task_id,
            "original_filename": self.original_filename,
            "file_type": self.file_type,
            "file_size": self.file_size,
            "uploaded_at": self.uploaded_at.isoformat() if self.uploaded_at else None,
        }


class ProjectAttachment(db.Model):
    __tablename__ = "project_attachments"

    id = db.Column(ID_TYPE, primary_key=True)
    project_id = db.Column(
        ID_TYPE, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    user_id = db.Column(
        ID_TYPE, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    original_filename = db.Column(db.String(255), nullable=False)
    stored_filename = db.Column(db.String(255), nullable=False, unique=True)
    file_type = db.Column(db.String(100), nullable=False)
    file_size = db.Column(db.BigInteger, nullable=False)
    uploaded_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "project_id": self.project_id,
            "original_filename": self.original_filename,
            "file_type": self.file_type,
            "file_size": self.file_size,
            "uploaded_at": self.uploaded_at.isoformat() if self.uploaded_at else None,
        }
