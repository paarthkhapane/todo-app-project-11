"""Focused Flask rendering and static-asset checks for Task 4 Phase 1 frontend."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app as backend_app  # noqa: E402
from app import app  # noqa: E402


class Task4Phase1FrontendRoutesTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_pages_and_static_assets_serve_200(self):
        routes = [
            "/",
            "/login",
            "/register",
            "/admin",
            "/static/css/variables.css",
            "/static/css/global.css",
            "/static/css/dashboard.css",
            "/static/css/responsive.css",
            "/static/css/task4.css",
            "/static/js/auth.js",
            "/static/js/dashboard.js",
            "/static/js/projects.js",
            "/static/js/kanban.js",
            "/static/js/attachments.js",
            "/static/js/csv.js",
            "/static/js/task4.js",
        ]
        for route in routes:
            with self.client.get(route) as resp:
                self.assertEqual(resp.status_code, 200, f"Expected 200 for {route}, got {resp.status_code}")

    def test_dashboard_contains_task4_elements_and_excludes_mock_or_ai_markers(self):
        with self.client.get("/") as resp:
            html = resp.get_data(as_text=True)

        expected_markers = [
            'id="nav-projects"',
            'id="nav-kanban"',
            'id="nav-attachments"',
            'id="nav-csv"',
            'id="in-progress-tasks"',
            'id="task-completion-progress"',
            'id="task-completion-rate"',
            'id="filter-in-progress"',
            'id="task-status"',
            'id="task-project"',
            'id="task-feedback"',
            'id="task4-projects"',
            'id="project-grid"',
            'id="project-details"',
            'id="project-modal"',
            'id="delete-project-modal"',
            'id="kanban-board"',
            'id="kanban-project-filter"',
            'id="attachment-task"',
            'id="attachment-dropzone"',
            'id="attachment-files"',
            'id="attachment-quota"',
            'id="project-attachment-select"',
            'id="project-attachment-dropzone"',
            'id="project-attachment-files"',
            'id="project-attachment-quota"',
            'id="project-attachment-staged-panel"',
            'id="attachment-preview-modal"',
            'id="delete-attachment-modal"',
            'id="task4-csv"',
            'id="csv-file"',
            'id="confirm-csv-import-btn"',
            'id="export-csv-btn"',
            "/static/css/task4.css",
            "/static/js/projects.js",
            "/static/js/kanban.js",
            "/static/js/attachments.js",
            "/static/js/csv.js",
            "/static/js/task4.js",
        ]
        for marker in expected_markers:
            self.assertIn(marker, html, f"Missing expected marker: {marker}")

        forbidden_markers = [
            "Frontend preview",
            "ai-suggest",
            "flowtask_task4_",
        ]
        for marker in forbidden_markers:
            self.assertNotIn(marker, html, f"Unexpected out-of-scope marker: {marker}")

    def test_task4_css_staged_item_wrapping_rules(self):
        with self.client.get("/static/css/task4.css") as resp:
            css = resp.get_data(as_text=True)

        self.assertEqual(resp.status_code, 200)
        self.assertIn(".task4-staged-item > span", css)
        self.assertIn("min-width: 0;", css)
        self.assertIn("overflow-wrap: anywhere;", css)

    def test_task_attachment_routes_registered_and_require_auth(self):
        endpoints = [
            ("get", "/api/tasks/1/attachments"),
            ("post", "/api/tasks/1/attachments"),
            ("get", "/api/tasks/1/attachments/1/download"),
            ("delete", "/api/tasks/1/attachments/1"),
        ]
        for method, path in endpoints:
            with getattr(self.client, method)(path) as resp:
                self.assertEqual(
                    resp.status_code,
                    401,
                    f"Expected 401 for {method.upper()} {path}, got {resp.status_code}",
                )


class DeleteTaskAttachmentCleanupTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root_tmp = Path(self.temp_dir.name)
        self.upload_dir = self.root_tmp / "uploads"
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.outside_file = self.root_tmp / "outside_secret.txt"
        self.outside_file.write_text("keep me", encoding="utf-8")

    def tearDown(self):
        self.temp_dir.cleanup()

    def _auth_headers(self, user_id=1):
        with patch.dict(os.environ, {"JWT_SECRET_KEY": "test-secret-key"}):
            token = backend_app.generate_token(user_id=user_id, role="user")
        return {"Authorization": f"Bearer {token}"}

    def test_delete_task_removes_only_owned_task_files_inside_uploads(self):
        owned_file_1 = self.upload_dir / "task1_a.pdf"
        owned_file_2 = self.upload_dir / "task1_b.png"
        other_task_file = self.upload_dir / "task2_other.pdf"
        owned_file_1.write_bytes(b"a")
        owned_file_2.write_bytes(b"b")
        other_task_file.write_bytes(b"other")

        user_obj = SimpleNamespace(id=1, role="user")
        task_obj = SimpleNamespace(id=1, user_id=1, title="Task 1")
        attachments = [
            SimpleNamespace(id=10, task_id=1, stored_filename="task1_a.pdf"),
            SimpleNamespace(id=11, task_id=1, stored_filename="task1_b.png"),
            SimpleNamespace(id=12, task_id=1, stored_filename="../outside_secret.txt"),
        ]

        def fake_get(model, ident):
            if model is backend_app.User and ident == 1:
                return user_obj
            if model is backend_app.Task and ident == 1:
                return task_obj
            return None

        mock_query = SimpleNamespace(
            filter_by=lambda **kw: SimpleNamespace(
                all=lambda: [a for a in attachments if a.task_id == kw.get("task_id")]
            )
        )

        with (
            patch.dict(os.environ, {"JWT_SECRET_KEY": "test-secret-key"}),
            patch.object(backend_app, "UPLOAD_DIR", self.upload_dir),
            patch.object(backend_app.db.session, "get", side_effect=fake_get),
            patch.object(backend_app.db.session, "delete") as mock_delete,
            patch.object(backend_app.db.session, "commit") as mock_commit,
            patch.object(backend_app, "TaskAttachment", SimpleNamespace(query=mock_query)),
        ):
            with self.client.delete("/api/tasks/1", headers=self._auth_headers(1)) as resp:
                self.assertEqual(resp.status_code, 200)

        mock_delete.assert_called_once_with(task_obj)
        mock_commit.assert_called_once()
        self.assertFalse(owned_file_1.exists())
        self.assertFalse(owned_file_2.exists())
        self.assertTrue(other_task_file.exists())
        self.assertTrue(self.outside_file.exists())

    def test_delete_task_preserves_files_when_db_commit_fails(self):
        owned_file = self.upload_dir / "task1_keep.pdf"
        owned_file.write_bytes(b"keep")

        user_obj = SimpleNamespace(id=1, role="user")
        task_obj = SimpleNamespace(id=1, user_id=1, title="Task 1")
        attachments = [SimpleNamespace(id=10, task_id=1, stored_filename="task1_keep.pdf")]

        def fake_get(model, ident):
            if model is backend_app.User and ident == 1:
                return user_obj
            if model is backend_app.Task and ident == 1:
                return task_obj
            return None

        mock_query = SimpleNamespace(
            filter_by=lambda **kw: SimpleNamespace(all=lambda: attachments)
        )

        with (
            patch.dict(os.environ, {"JWT_SECRET_KEY": "test-secret-key"}),
            patch.object(backend_app, "UPLOAD_DIR", self.upload_dir),
            patch.object(backend_app.db.session, "get", side_effect=fake_get),
            patch.object(backend_app.db.session, "delete"),
            patch.object(backend_app.db.session, "commit", side_effect=RuntimeError("DB failure")),
            patch.object(backend_app.db.session, "rollback") as mock_rollback,
            patch.object(backend_app, "TaskAttachment", SimpleNamespace(query=mock_query)),
        ):
            with self.client.delete("/api/tasks/1", headers=self._auth_headers(1)) as resp:
                self.assertEqual(resp.status_code, 500)

        mock_rollback.assert_called_once()
        self.assertTrue(owned_file.exists())

    def test_delete_task_forbidden_for_non_owner_preserves_files(self):
        owned_file = self.upload_dir / "task1_protected.pdf"
        owned_file.write_bytes(b"protected")

        other_user = SimpleNamespace(id=2, role="user")
        task_obj = SimpleNamespace(id=1, user_id=1, title="Task 1")

        def fake_get(model, ident):
            if model is backend_app.User and ident == 2:
                return other_user
            if model is backend_app.Task and ident == 1:
                return task_obj
            return None

        with (
            patch.dict(os.environ, {"JWT_SECRET_KEY": "test-secret-key"}),
            patch.object(backend_app, "UPLOAD_DIR", self.upload_dir),
            patch.object(backend_app.db.session, "get", side_effect=fake_get),
        ):
            with self.client.delete("/api/tasks/1", headers=self._auth_headers(2)) as resp:
                self.assertEqual(resp.status_code, 403)

        self.assertTrue(owned_file.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
