-- Create the assignment database and use it for the tables below.
-- utf8mb4 supports names and descriptions in many languages, including emoji.
CREATE DATABASE IF NOT EXISTS wallet_management
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE wallet_management;

-- A wallet stores its owner's display name and the current balance.
CREATE TABLE IF NOT EXISTS wallets (
    -- MySQL assigns each wallet a unique ID when it is inserted.
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,

    -- DECIMAL stores exact numbers. The 4 keeps four digits after the point.
    balance DECIMAL(19, 4) NOT NULL DEFAULT 0.0000,

    -- Store UTC with millisecond precision for consistent dates.
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),

    PRIMARY KEY (id)
) ENGINE = InnoDB;

-- A transaction records one balance change and the balance immediately after it.
CREATE TABLE IF NOT EXISTS transactions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    wallet_id BIGINT UNSIGNED NOT NULL,
    amount DECIMAL(19, 4) NOT NULL,
    balance DECIMAL(19, 4) NOT NULL,
    description TEXT NOT NULL,
    type ENUM('CREDIT', 'DEBIT') NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),

    PRIMARY KEY (id),

    -- Find one wallet's newest entries quickly. ID breaks ties when dates match.
    INDEX idx_transactions_wallet_history (wallet_id, created_at DESC, id DESC),

    -- Every transaction belongs to an existing wallet. Protect its history by
    -- refusing to delete a wallet while it still has transactions.
    CONSTRAINT fk_transactions_wallet
        FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE RESTRICT,

    -- Credits add money and debits subtract it. Zero is allowed for a setup
    -- credit when a new wallet starts without an initial deposit.
    CONSTRAINT chk_transactions_amount_type
        CHECK ((type = 'CREDIT' AND amount >= 0) OR (type = 'DEBIT' AND amount < 0))
) ENGINE = InnoDB;
