# Grievances

Students raise problems with the admin office. The office handles them, and teachers answer the cases they are given.

- API: `Backend/routes/grievances.js`, mounted at `/api/grievances`
- Record: `Backend/models/Grievance.js`
- Screens: `Frontend/grievance.js` and `Frontend/grievance.css`. They are used by the student dashboard (Services → Grievances), the admin panel (Grievances) and the faculty dashboard (Grievances).

## How a case moves

`Open` → `In Progress` → `Resolved` → `Closed`

| Who | Can |
|---|---|
| Student | Raise a case (category, title, description, up to 3 files, option to hide their name from teachers). Reply while it is Open or In Progress. Withdraw it while it is still Open. Close a Resolved case with a 1–5 star rating. Reopen a Resolved case once, within 7 days. |
| Admin | See every case with the student's details, including anonymous ones. Search and filter. Assign a case to a teacher. Set the priority. Reply, or write staff-only notes. Move a case to Open, In Progress or Resolved. See stats: open, urgent, average days to resolve, average rating. |
| Teacher | See only the cases assigned to them. Anonymous cases show "Anonymous student" with no ID or contact details. Reply, write staff-only notes, and mark a case In Progress or Resolved. |

## Rules

- Resolving a case needs a written resolution of at least 10 characters, and the student sees it.
- The first staff reply to an Open case moves it to In Progress.
- Ragging or harassment cases start as **Urgent**. The form shows the national anti-ragging helpline (1800-180-5522).
- A student can have at most 5 unfinished cases, and can try to raise at most 20 a day.
- Students never see staff-only notes, and can't download files attached to them.
- Anyone else asking for a case gets "doesn't exist" (404), so nobody can tell whether another student's case exists.
- Files are stored in GridFS (`lib/files.js`). Each is checked against its real file type, and the limit is 10 MB.
- Every raise, update, withdraw, reopen and close goes to the audit log.
- Only the student can close a case. Admins can't close a case on the student's behalf.
