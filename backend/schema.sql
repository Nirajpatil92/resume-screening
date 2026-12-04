-- Run this in MySQL Workbench / MySQL command line.
-- The existing `candidates` table is NOT changed.
USE resume_screening;

CREATE TABLE IF NOT EXISTS interview_questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    candidate_id INT NOT NULL,
    job_description TEXT,
    job_role VARCHAR(255),
    source VARCHAR(20),
    questions LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_iq_candidate (candidate_id)
);

CREATE TABLE IF NOT EXISTS resume_verification (
    id INT AUTO_INCREMENT PRIMARY KEY,
    candidate_id INT NOT NULL,
    overall_status VARCHAR(50) NOT NULL,
    risk_score INT NOT NULL,
    findings LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_rv_candidate (candidate_id)
);
