-- -- =============================================
-- -- TO-DO APP DATABASE SCHEMA
-- -- Database: MySQL
-- -- =============================================

-- CREATE DATABASE IF NOT EXISTS todo_app;
-- USE todo_app;

-- -- 1. USERS TABLE
-- CREATE TABLE IF NOT EXISTS users (
--     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
--     name VARCHAR(100) NOT NULL,
--     email VARCHAR(255) NOT NULL UNIQUE,
--     password_hash VARCHAR(255) NOT NULL,
--     role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
--     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
-- ) ENGINE=InnoDB;

-- -- 2. CATEGORIES TABLE
-- CREATE TABLE IF NOT EXISTS categories (
--     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
--     user_id INT UNSIGNED NOT NULL,
--     name VARCHAR(100) NOT NULL,

--     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

--     UNIQUE KEY uq_user_category_name (user_id, name),
--     INDEX idx_categories_user (user_id),

--     CONSTRAINT fk_categories_user
--         FOREIGN KEY (user_id)
--         REFERENCES users(id)
--         ON DELETE CASCADE
-- ) ENGINE=InnoDB;

-- -- 3. TASKS TABLE
-- CREATE TABLE IF NOT EXISTS tasks (
--     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
--     user_id INT UNSIGNED NOT NULL,
--     category_id INT UNSIGNED NULL,
--     title VARCHAR(255) NOT NULL,
--     description TEXT NULL,

--     status ENUM('pending', 'in_progress', 'completed')
--         NOT NULL DEFAULT 'pending',

--     priority ENUM('low', 'medium', 'high')
--         NOT NULL DEFAULT 'medium',

--     due_date DATETIME NULL,
--     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
--     updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
--         ON UPDATE CURRENT_TIMESTAMP,

--     INDEX idx_tasks_user (user_id),
--     INDEX idx_tasks_category (category_id),
--     INDEX idx_tasks_status (status),
--     INDEX idx_tasks_priority (priority),
--     INDEX idx_tasks_due_date (due_date),

--     CONSTRAINT fk_tasks_user
--         FOREIGN KEY (user_id)
--         REFERENCES users(id)
--         ON DELETE CASCADE,

--     CONSTRAINT fk_tasks_category
--         FOREIGN KEY (category_id)
--         REFERENCES categories(id)
--         ON DELETE SET NULL
-- ) ENGINE=InnoDB;



-- =============================================
-- FLOWTASK DATABASE SCHEMA
-- Database: MySQL
-- =============================================

CREATE DATABASE IF NOT EXISTS todo_app;
USE todo_app;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_user_category_name (user_id, name),
    INDEX idx_categories_user (user_id),

    CONSTRAINT fk_categories_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. PROJECTS TABLE
CREATE TABLE IF NOT EXISTS projects (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    start_date DATETIME NULL,
    due_date DATETIME NULL,

    status ENUM('pending', 'in_progress', 'completed')
        NOT NULL DEFAULT 'pending',

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_projects_user (user_id),
    INDEX idx_projects_status (status),

    CONSTRAINT fk_projects_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. TASKS TABLE
CREATE TABLE IF NOT EXISTS tasks (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    category_id INT UNSIGNED NULL,
    project_id INT UNSIGNED NULL,

    title VARCHAR(255) NOT NULL,
    description TEXT NULL,

    status ENUM('pending', 'in_progress', 'completed')
        NOT NULL DEFAULT 'pending',

    priority ENUM('low', 'medium', 'high')
        NOT NULL DEFAULT 'medium',

    due_date DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_tasks_user (user_id),
    INDEX idx_tasks_category (category_id),
    INDEX idx_tasks_project (project_id),
    INDEX idx_tasks_status (status),
    INDEX idx_tasks_priority (priority),
    INDEX idx_tasks_due_date (due_date),

    CONSTRAINT fk_tasks_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_tasks_category
        FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE SET NULL,

    CONSTRAINT fk_tasks_project
        FOREIGN KEY (project_id)
        REFERENCES projects(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

-- 5. TASK ATTACHMENTS TABLE
CREATE TABLE IF NOT EXISTS task_attachments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    task_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,

    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size BIGINT UNSIGNED NOT NULL,

    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_task_attachments_task (task_id),
    INDEX idx_task_attachments_user (user_id),

    CONSTRAINT fk_task_attachments_task
        FOREIGN KEY (task_id)
        REFERENCES tasks(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_task_attachments_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. PROJECT ATTACHMENTS TABLE
CREATE TABLE IF NOT EXISTS project_attachments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,

    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size BIGINT UNSIGNED NOT NULL,

    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_project_attachments_project (project_id),
    INDEX idx_project_attachments_user (user_id),

    CONSTRAINT fk_project_attachments_project
        FOREIGN KEY (project_id)
        REFERENCES projects(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_project_attachments_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;
