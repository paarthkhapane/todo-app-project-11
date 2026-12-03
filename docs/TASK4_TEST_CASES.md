# FlowTask - Task 4 Test Cases

## 1. Project Management & Individual Tasks
- **TC-01:** Create a new project with a valid name and description.
- **TC-02:** Try creating a project with an empty name (should show validation error).
- **TC-03:** Edit an existing project's details and verify changes save properly.
- **TC-04:** Assign multiple tasks to a project and verify they display under that project.
- **TC-05:** Create a normal individual task without assigning any project and verify it works separately.
- **TC-06:** Delete a project and verify deletion works cleanly without errors.

## 2. Task Attachments (10 MB Combined Limit)
- **TC-07:** Upload a single valid file (Image, PDF, spreadsheet, or video) under 10 MB to a task.
- **TC-08:** Select and upload multiple files to a task whose combined size is under 10 MB (using file picker and drag-and-drop).
- **TC-09:** Upload multiple files to a task whose combined size exceeds 10 MB (should block upload with size limit error).
- **TC-10:** Try uploading a disallowed file type to a task (should reject invalid file).
- **TC-11:** Verify task attachment displays upload date, file size, and file type.
- **TC-12:** Preview (where supported), download, and delete a task attachment.

## 3. Project Attachments (50 MB Combined Limit)
- **TC-13:** Select and upload multiple valid files (Images, PDFs, spreadsheets, or videos) to a project whose combined size is under 50 MB.
- **TC-14:** Upload multiple files to a project whose combined size exceeds 50 MB (should block upload with 50 MB combined limit error).
- **TC-15:** Verify project attachment limit (50 MB) works independently from task attachment limit (10 MB).
- **TC-16:** Verify project attachment displays upload date, file size, and file type, and test preview, download, and delete.

## 4. CSV Import & Export
- **TC-17:** Import a valid CSV file containing both individual tasks and project-linked tasks (`sample_tasks.csv`).
- **TC-18:** Import a CSV file with invalid rows (wrong date format, invalid priority/status, or unknown project) and verify rejected rows show clear feedback.
- **TC-19:** Import an incomplete CSV file (missing required columns or blank title) and verify validation error appears.
- **TC-20:** Export tasks to CSV and verify the downloaded `.csv` file contains accurate task and project details.

## 5. Kanban Board
- **TC-21:** Open Kanban Board and verify both individual tasks and project tasks appear under **To Do**, **In Progress**, and **Completed** columns.
- **TC-22:** Drag and drop a task card across **To Do**, **In Progress**, and **Completed** columns and refresh the page to verify status persists in the database.

## 6. Authentication, Ownership, Error Handling & Regression
- **TC-23:** Verify unauthenticated users cannot access upload, preview, download, or delete routes.
- **TC-24:** Verify a logged-in user cannot view, download, or delete another user's projects, tasks, or attachments (ownership check).
- **TC-25:** Verify existing FlowTask To-Do features (login, registration, task CRUD, filtering) continue working without regression.
