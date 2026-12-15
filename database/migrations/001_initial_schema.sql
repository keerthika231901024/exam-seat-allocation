-- Examination Seat Allocation System: initial schema (SQLite).
-- Applied automatically by backend/src/db/migrate.js. Never edit an applied
-- migration: add a new numbered file instead.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- accounts --

CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name              TEXT NOT NULL,
  role              TEXT NOT NULL CHECK (role IN ('admin', 'faculty', 'student')),
  password_hash     TEXT,                          -- NULL for Google-only accounts
  google_sub        TEXT UNIQUE,                   -- Google account id ("sub" claim)
  email_verified_at TEXT,
  is_active         INTEGER NOT NULL DEFAULT 1,
  faculty_id        TEXT REFERENCES faculty(id) ON DELETE CASCADE,
  student_id        TEXT REFERENCES students(id) ON DELETE CASCADE,
  failed_logins     INTEGER NOT NULL DEFAULT 0,
  locked_until      TEXT,
  last_login_at     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (role <> 'faculty' OR faculty_id IS NOT NULL),
  CHECK (role <> 'student' OR student_id IS NOT NULL)
);
CREATE UNIQUE INDEX ux_users_faculty ON users(faculty_id) WHERE faculty_id IS NOT NULL;
CREATE UNIQUE INDEX ux_users_student ON users(student_id) WHERE student_id IS NOT NULL;

-- Server-side sessions. Only a SHA-256 hash of the cookie value is stored.
CREATE TABLE sessions (
  id_hash     TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
CREATE INDEX ix_sessions_user ON sessions(user_id);
CREATE INDEX ix_sessions_expires ON sessions(expires_at);

-- One-time tokens for email verification and password reset (hashed).
CREATE TABLE auth_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX ix_tokens_user ON auth_tokens(user_id, purpose);

-- ----------------------------------------------------------- institution --

-- Single row (id = 1) holding the registered college.
CREATE TABLE college (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  name          TEXT NOT NULL,
  code          TEXT NOT NULL,
  address       TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  dept_name     TEXT NOT NULL,
  dept_head     TEXT NOT NULL DEFAULT '',
  dept_email    TEXT NOT NULL DEFAULT '',
  dept_phone    TEXT NOT NULL DEFAULT '',
  updated_at    TEXT NOT NULL
);

-- Staff list maintained by the administrator. Listing a member here (with
-- their email) is what authorises them to create a staff account.
CREATE TABLE faculty (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  faculty_code     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  department       TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE COLLATE NOCASE,
  assigned_class   TEXT NOT NULL DEFAULT '',
  assigned_section TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE TABLE students (
  id          TEXT PRIMARY KEY,
  reg_no      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name        TEXT NOT NULL,
  email       TEXT UNIQUE COLLATE NOCASE,          -- needed for the student to sign in
  department  TEXT NOT NULL,
  class_name  TEXT NOT NULL,
  year        TEXT NOT NULL,
  semester    TEXT NOT NULL,
  section     TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX ix_students_group ON students(class_name COLLATE NOCASE, section COLLATE NOCASE);

-- --------------------------------------------------------- examinations --

CREATE TABLE exams (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  subject_code TEXT NOT NULL,
  exam_date    TEXT NOT NULL,
  session      TEXT NOT NULL CHECK (session IN ('Morning', 'Afternoon')),
  start_time   TEXT NOT NULL,
  end_time     TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE exam_classes (
  id          TEXT PRIMARY KEY,
  exam_id     TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  class_name  TEXT NOT NULL,
  department  TEXT NOT NULL DEFAULT '',
  year        TEXT NOT NULL DEFAULT '',
  section     TEXT NOT NULL,
  count       INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  UNIQUE (exam_id, class_name COLLATE NOCASE, section COLLATE NOCASE)
);

CREATE TABLE rooms (
  id           TEXT PRIMARY KEY,
  room_no      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  position     INTEGER NOT NULL,
  rows         INTEGER NOT NULL CHECK (rows BETWEEN 1 AND 30),
  cols         INTEGER NOT NULL CHECK (cols BETWEEN 1 AND 12),
  benches      INTEGER NOT NULL CHECK (benches >= 1),
  per_bench    INTEGER NOT NULL CHECK (per_bench BETWEEN 1 AND 4),
  max_capacity INTEGER CHECK (max_capacity IS NULL OR max_capacity >= 0),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  CHECK (benches <= rows * cols)
);

-- ------------------------------------------------------ seat allocation --

-- The current seating arrangement. Exam details are snapshotted so that a
-- published arrangement stays consistent even if the exam is edited later.
CREATE TABLE allocations (
  id              TEXT PRIMARY KEY,
  exam_id         TEXT,
  exam_snapshot   TEXT NOT NULL,                  -- JSON
  selected_groups TEXT NOT NULL,                  -- JSON array of "CLASS||SECTION"
  selected_rooms  TEXT NOT NULL,                  -- JSON array of room ids
  groups          TEXT NOT NULL,                  -- JSON array (colour order)
  eligible        INTEGER NOT NULL DEFAULT 0,
  conflicts       INTEGER NOT NULL DEFAULT 0,
  published       INTEGER NOT NULL DEFAULT 0,
  published_at    TEXT,
  generated_at    TEXT NOT NULL,
  generated_by    TEXT,
  edited_at       TEXT
);

CREATE TABLE allocation_rooms (
  id            TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES allocations(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  room_id       TEXT NOT NULL,                    -- snapshot, room may be edited later
  room_no       TEXT NOT NULL,
  rows          INTEGER NOT NULL,
  cols          INTEGER NOT NULL,
  per_bench     INTEGER NOT NULL,
  benches       INTEGER NOT NULL,
  capacity      INTEGER NOT NULL,
  UNIQUE (allocation_id, room_id)
);

-- One row per physical seat. The UNIQUE constraints make double-booking a
-- seat or seating a student twice impossible at the database level.
CREATE TABLE seat_assignments (
  allocation_id      TEXT NOT NULL REFERENCES allocations(id) ON DELETE CASCADE,
  allocation_room_id TEXT NOT NULL REFERENCES allocation_rooms(id) ON DELETE CASCADE,
  seat_no            INTEGER NOT NULL,
  row_no             INTEGER NOT NULL,
  col_no             INTEGER NOT NULL,
  bench              INTEGER NOT NULL,
  pos                INTEGER NOT NULL,
  student_id         TEXT REFERENCES students(id) ON DELETE SET NULL,
  PRIMARY KEY (allocation_room_id, seat_no),
  UNIQUE (allocation_id, student_id)
);
CREATE INDEX ix_seats_student ON seat_assignments(student_id);

-- ------------------------------------------------------------- misc --

CREATE TABLE activities (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ts        TEXT NOT NULL,
  activity  TEXT NOT NULL,
  details   TEXT NOT NULL DEFAULT '',
  actor     TEXT NOT NULL DEFAULT 'System'
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Operational setting: the currently selected examination.
CREATE TABLE app_state (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  active_exam_id TEXT REFERENCES exams(id) ON DELETE SET NULL
);
INSERT INTO app_state (id, active_exam_id) VALUES (1, NULL);
