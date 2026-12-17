# Parent view

A student makes a private, read-only link for a parent or guardian in **Account → Parent view**. No parent account or password is needed.

- The link shows the student's name, ID, course and semester, attendance (overall and per subject, against the minimum set in admin Settings), published results and upcoming exams. Nothing can be changed from it. Fees, timetable, e-mail and phone are not shared.
- It works for 7, 30 or 90 days. A student can have 3 links at once and can cancel any of them; a cancelled or expired link stops working straight away.
- The link is shown only once. The server keeps only a SHA-256 hash of its secret, so it can't be read back from the database.
- The secret sits after `#` in the address, so it isn't sent to the web host; the page sends it to the API in the request body and then removes it from the address bar.
- The student sees how many times each link has been opened. Making and cancelling links is recorded in the audit log.

API: `GET/POST /api/parent/links`, `DELETE /api/parent/links/:id` (student), `POST /api/parent/view {token}` (public, 60 per 15 minutes per address).
