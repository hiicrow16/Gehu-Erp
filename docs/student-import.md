# Adding students from a CSV file

Admin panel → **Import Students**. API: `Backend/routes/studentImport.js`, mounted at `/api/student-import`.

1. Choose a CSV file (a sample is available on the page). Needed columns: **student id** and **name**. Optional: username, email, phone, course (name or code), semester, department, admission year, password. Common header spellings such as "Roll No", "Full Name", "Sem" and "Batch" are understood.
2. The server checks every row and nothing is saved yet. Each problem row says why: duplicate student ID or username (on the portal or earlier in the file), unknown course, semester outside 1 to 12, odd e-mail or phone, password under 8 characters.
3. Press **Add N students** (twice, to confirm). Only valid rows are added; each login and profile is created together, so a failure can't leave a half-made student.
4. Rows without a password get a random 10-character first-time password. They are shown once, as a CSV download, and are stored only as hashes. Hand each student theirs.

At most 2000 rows per file. The import is recorded in the audit log, without passwords.
