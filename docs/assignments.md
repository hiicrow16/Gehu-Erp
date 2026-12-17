# Assignments

Teachers post work with files, students hand in files, teachers mark it, admins watch the whole college.

## Where things are
- API: `Backend/routes/assignments.js`, mounted at `/api/assignments`.
- Models: `Backend/models/Assignment.js`, `Backend/models/Submission.js`.
- File storage: `Backend/lib/files.js`. Files are kept in MongoDB GridFS (bucket `files`), because the Render free disk is wiped on every restart. Atlas free tier is 512 MB in total, so watch the size.
- Screens: `Frontend/assignments.js` and `Frontend/assignments.css`, used by the student, faculty and admin dashboards.

## Rules (checked on the server)
- Files: PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX, ZIP, TXT, JPG, PNG. Up to 5 files, 10 MB each. The file's first bytes must match its extension.
- Students see only assignments for their own course and semester.
- A teacher sees and marks only the subjects they teach. An admin sees everything.
- Downloads: the brief goes to that class, its teacher and admins. Handed-in work goes to the student who sent it, the teacher and admins.
- Deadlines: a date with no time closes at 23:59:59 India time that day.
- After the deadline, work is accepted only if the teacher ticked "Accept late work". It is then marked as late.
- A student can replace their work before the deadline if the teacher allows it. They can't replace it once the teacher starts checking or has marked it.
- "Ask to hand in again" needs written feedback. It reopens the assignment for that student, even after the deadline.
- Marks run from 0 to the assignment's maximum, in steps of 0.5. Students see marks only once the work is marked.
- Deleting an assignment that has work handed in also deletes that work and its files.
- Every hand-in, mark and delete is written to the audit log.

## Statuses students see
Not Submitted, Overdue, Submitted, Late Submission, Under Review, Evaluated, Resubmission Required.

## Older data
Assignments made before this change still show up. "Mark done" records with no files count as handed in. The old `/academics/assignments/:id/done` routes now answer 410.
