CREATE TABLE IF NOT EXISTS penalties (
    case_id VARCHAR(32) PRIMARY KEY,
    institution VARCHAR(255) NOT NULL,
    penalty_date DATE,
    fine_amount DECIMAL(18,0),
    violation_type VARCHAR(64) NOT NULL,
    title TEXT NOT NULL,
    description MEDIUMTEXT NOT NULL,
    source_url TEXT NOT NULL,
    official_category VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_penalty_date (penalty_date),
    INDEX idx_institution (institution)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
