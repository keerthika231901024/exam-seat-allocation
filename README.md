# Examination Seat Allocation System

A college examination seat allocation website: staff enter real student, class, room and
exam details, generate seating plans, and publish them. Each student signs in and sees only
their own seat.

| Part | Technology | Folder |
|------|------------|--------|
| Frontend | React 19, React Router, Vite (original design, unchanged) | `frontend/` |
| Backend | Node.js 20+, Express 5 REST API | `backend/` |
| Database | SQLite (WAL mode, foreign keys, SQL migrations) | `database/` |
| Auth | Admin-managed email + password logins (scrypt hashes), server-side sessions | `backend/src/routes/auth.js` |

The website starts with **no data at all**: no sample students, colleges or logins.

## Run it on your PC (Windows, step by step)

1. Install **Node.js 20 or newer** (LTS) from <https://nodejs.org> and restart your PC.
2. Get the code. Either:
   - **No GitHub account:** on the GitHub page click the green **Code** button →
     **Download ZIP**, then unzip it. Or:
   - **With git:** `git clone https://github.com/keerthika231901024/exam-seat-allocation.git`
3. Open the project folder (the one that contains this README), click the address bar, type
   `powershell` and press Enter. Then run these commands one at a time:
   ```powershell
   npm run setup
   npm run create-admin -- --email admin@examcell.local --name "Administrator"
   npm run dev
   ```
   - `setup` installs everything and creates an empty database. It takes a few minutes the
     first time.
   - `create-admin` asks you to type the admin password twice. Choose your own.
4. Open **http://localhost:5173** in the browser and log in as admin with that email and
   password.
5. Keep the PowerShell window open while using the site. Press `Ctrl + C` to stop it, and
   run `npm run dev` again next time.

Optional: to let other devices on the same Wi-Fi use it, run `npm run share` instead of
`npm run dev`, then open `http://<this-PC's-IP>:4000` on the other device. `ipconfig` shows
the IP address.

```
├── frontend/            React app (src/, public/, vite.config.js)
│   └── src/api/client.js   fetch wrapper (cookies + CSRF header)
├── backend/
│   ├── src/
│   │   ├── server.js       entry point
│   │   ├── app.js          security headers, CSRF, routing, static frontend
│   │   ├── config.js       all settings come from environment variables
│   │   ├── db/             connection + migration runner
│   │   ├── routes/         auth, records, allocation, student, admin
│   │   ├── services/       allocation engine, account rules, read models
│   │   └── middleware/     sessions, roles, CSRF
│   ├── scripts/create-admin.js
│   ├── test/e2e.test.js    end-to-end API tests
│   └── .env.example
├── database/
│   ├── migrations/       001_initial_schema.sql, 002_admin_managed_accounts.sql
│   └── data/               the SQLite file is created here (git-ignored)
└── scripts/dev.js          runs API + frontend together
```

---

## 1. Quick start (development)

Requires **Node.js 20.11 or newer**.

```bash
# 1. install everything and create the database
npm run setup

# 2. configuration
cp backend/.env.example backend/.env        # Windows: copy backend\.env.example backend\.env
#    edit backend/.env (optional SMTP values for "Forgot password" emails, see section 3)

# 3. create the first administrator (you will be asked for a password)
npm run create-admin -- --email you@your-college.edu --name "Exam Cell Admin"

# 4. run API (:4000) + website (:5173)
npm run dev
```

Open **http://localhost:5173**.
- `#/` is the Admin login
- `#/faculty-login` is the Staff login
- `#/student-login` is the Student login

To let other people on the same Wi-Fi use it, run `npm run share` instead (builds the
website and serves everything on port 4000 of this computer).

## 2. How accounts work

| Role | How the account is created | Can do |
|------|---------------------------|--------|
| **Admin** | Only on the server: `npm run create-admin`. The same command resets a forgotten admin password. | Everything: college, staff logins, settings, backup/restore |
| **Staff** | The admin adds the staff member under **Faculty Management** with an **Email** and a **Login Password** (temporary; the *Generate* button makes one). | Students, exams, rooms, allocation, reports |
| **Student** | Staff or admin set the student's **Email** and **Login Password** in **Student Management** (form fields, or the `Email` and `Password` columns in Excel/CSV). | View only their own **published** seat |

- There is **no public sign-up** and no Google login. Only people the admin or staff
  create can log in.
- After saving, a **Login details** box shows the website link, email and temporary password
  with a *Copy details* button. Send these to the person. The password is not shown again.
- At the **first login** everyone must choose their own password before they can use the
  site. They can change it any time later: *profile menu → Change Password* for staff, or
  the *Change Password* button in the student portal.
- **Forgotten password:** edit the person's record and type a new Login Password. This
  resets the login, signs them out everywhere, and asks them to change it again. Leaving the
  field blank keeps the current password.
- The **Account / Login** columns show *No login*, *Must change password* or *Active*.
- Deleting a staff or student record removes that person's login and ends their sessions
  immediately.

## 3. Email (optional, for "Forgot password")

Email is not required. Without it, the *Forgot password* page tells users to ask the
administrator for a new temporary password. To let users reset their own password by email,
use any SMTP provider. For a Gmail sender:

1. Turn on 2-Step Verification for the sending account.
2. Create an **App password**: <https://myaccount.google.com/apppasswords>.
3. Add it to `backend/.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=exam.cell@gmail.com
   SMTP_PASS=abcdefghijklmnop        # the 16-character app password
   MAIL_FROM="Examination Cell <exam.cell@gmail.com>"
   ```
4. Restart. The startup log shows `Email: SMTP smtp.gmail.com`.

## 4. Production deployment

```bash
npm run setup
npm run build                 # builds frontend/dist
# backend/.env:
#   NODE_ENV=production
#   APP_URL=https://seats.your-college.edu
#   TRUST_PROXY=1             # when behind nginx / a load balancer
#   + optional SMTP values
npm run create-admin -- --email you@your-college.edu
npm start                     # API + website on PORT (default 4000)
```

- In production, one Node process serves both the API and the built website from the same
  origin.
- Put it behind HTTPS (nginx, Caddy, or a platform such as Render or Railway). Production
  mode requires `https://` in `APP_URL`, sends secure `__Host-` cookies, and sets HSTS.
- Keep the process alive with a process manager or service (pm2, systemd, NSSM on Windows).
- **Back up** the database by copying `database/data/seat_allocation.db*` while the app is
  stopped, or download a JSON backup from **Settings → Download Backup**.
- On a host with an ephemeral filesystem, mount a persistent disk and point
  `DATABASE_PATH` at it.
- Migrations run automatically on start. To run them by hand: `npm run migrate`.

## 5. Security measures

- **Passwords:** scrypt hashes (N=2¹⁵, unique salt each). Passwords must be at least 8
  characters and include letters and numbers.
- **Sessions:** a random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in
  production). The database stores only the token's SHA-256 hash. Sessions expire after a
  fixed lifetime (absolute timeout) and after inactivity (idle timeout). Signing in issues a
  new token. Logging out, changing or resetting a password, or deleting the account revokes sessions.
- **CSRF:** a double-submit token (cookie plus `X-CSRF-Token` header) on every state-changing
  request, plus an `Origin` check.
- **Brute force:** rate limits per IP and per IP+email on login, password change and reset. An
  account locks after 5 failed attempts.
- **Temporary passwords:** accounts created or reset by the admin/staff are blocked from every
  API except sign-in and change-password until the person sets their own password.
- **Tokens:** password-reset (60 min) tokens are random, stored only as
  hashes, single-use, and only the newest one is valid. Reset responses never reveal
  whether an account exists.
- **Authorization:** every API checks the user's role on the server. The student endpoint
  returns only that student's record and seat. The room layout sent to a student marks
  other seats only as occupied, with no names or register numbers.
- **Injection and XSS:** every SQL statement is parameterized, every input is validated on
  both the frontend and the server (zod schemas), React escapes all output, and
  Helmet sets a strict Content-Security-Policy, `frame-ancestors 'none'` and related headers.
- **Data integrity:** database constraints make it impossible to seat a student twice or put
  two students in one seat. The server generates and re-validates every allocation and edit.
  Room capacity is enforced, and students who do not fit are reported as unallocated.
- Secrets come only from environment variables. `.env` and the database file are git-ignored.

## 6. Tests

```bash
npm test
```

There are 20 end-to-end tests. They start the real API on a temporary SQLite file and check:

- the database starts empty, and there is no public sign-up or Google endpoint
- CSRF protection
- creating an admin with the CLI
- login rules: wrong password, wrong portal, lockout
- admin creating staff logins; student logins from the form and from Excel/CSV import
- forced password change at first login, change-password rules, password resets by admin/staff
- role restrictions (staff cannot manage staff logins)
- student, exam and room validation (duplicates, capacity, injection-shaped input)
- allocation: insufficient seats, regenerate, swap, duplicate prevention, publish
- student privacy
- persistence across a server restart
- forgot and reset password
- deleting a student
- backup, restore and clear
- logout

## 7. Typical workflow

1. **Admin:** register the college, then add staff with an email and Login Password under
   Faculty Management, and send each one their login details.
2. **Staff:** log in, set their own password.
3. **Staff or admin:**
   1. Add students with their email and Login Password, or upload Excel/CSV with the **Template**.
   2. Configure the examination and its classes and sections.
   3. Configure the rooms (rows, columns, benches, students per bench, optional maximum capacity).
4. **Seat Allocation:** select the exam, classes and rooms, then **Generate**. Review, edit or
   swap seats, regenerate if needed, then **Publish**.
5. **Students:** log in with the details they were given and set their own password.
   Once the allocation is published they see their room, seat, row, column and exam
   details, and can download a seat slip.

## 8. What you must provide

| Item | Where |
|------|-------|
| (Optional) SMTP credentials, e.g. a Gmail App password | `backend/.env` (section 3) |
| Public HTTPS URL (domain + TLS certificate or hosting platform) | `APP_URL` |
| First administrator email and password | `npm run create-admin` |
| Real college, staff, student, room and exam data | entered in the website by authorized users |
