# FlowTask - Task 4 User & Technical Guide

## 1. Project Management
1. Open **Projects** to create, edit, or delete projects with a name and description.
2. Open any project to view and manage tasks grouped under that project.
3. Normal individual tasks without a project remain supported separately.

## 2. Task & Project Attachments
1. **Task Attachments (10 MB Combined Limit):** Open a task and upload one or multiple files (Images, PDFs, spreadsheets, videos) via drag-and-drop or file picker up to **10 MB total** per task.
2. **Project Attachments (50 MB Combined Limit):** Open a project and upload one or multiple files up to **50 MB total** per project.
3. Each file displays its upload date, file size, and file type, with options to **Preview** (where supported), **Download**, and **Delete**.

## 3. CSV Import & Export
1. **Import CSV:** Upload a `.csv` file with columns `title,description,status,priority,due_date,project_name` (leave `project_name` empty for normal individual tasks; refer to `docs/sample_tasks.csv`). Any invalid rows are rejected with error feedback.
2. **Export CSV:** Click **Export CSV** on the tasks page to download tasks as a `.csv` file.

## 4. Kanban Board
1. Switch to **Kanban Board** view to see individual and project tasks organized under **To Do**, **In Progress**, and **Completed** columns.
2. Drag and drop task cards between columns to update their status automatically.

## 5. Technical & Security Rules Summary
- Task attachments and project attachments use separate database metadata tables and independent storage limits enforced on the backend.
- Files are stored in server file storage with unique generated filenames while preserving original filenames for display and download.
- All upload, preview, download, and delete routes require authentication and user ownership validation.
