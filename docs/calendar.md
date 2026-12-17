# Academic calendar and moving students up

## Calendar (admin → Academic Calendar)

Entries are a **Holiday**, **Exam period**, **Event** or **Other**, one day or a range (up to 120 days). Each has a "no classes" switch, on by default except for events.

On a no-class day:
- attendance can't be marked: by hand, for the whole class, or by face recognition. The server refuses it with the reason, and the teacher's Mark Attendance page says so before the list loads;
- "Today's classes" on the student and teacher dashboards says "No classes today: …", and the student's "Next class" skips classes on those days;
- the student's bell mentions a day off today or tomorrow.

Students and teachers see the calendar under Academic calendar, with the current term (admin → Semesters) at the top. Adding, changing and removing entries is recorded in the audit log.

## Moving a class up a semester (admin → Semesters)

This existed before; now:
- the review before confirming says how many students still have **back papers** (they move up and carry them), and how many semester marks for that semester **aren't published yet**;
- the last move can be **undone**. Students whose semester was changed by hand since then are left alone, and a move can't be undone if a later move included the same students.
