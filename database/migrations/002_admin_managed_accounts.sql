-- Accounts are created by the administrator/staff with a temporary password.
-- The person must choose their own password at first sign-in.
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
