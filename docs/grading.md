# Semester marks, grades, SGPA and CGPA

Built on the UGC 10-point scale. GEHU's own examination ordinance wasn't available online, so the starting numbers below were confirmed by the portal owner. **Check them against the university's rules and change them in admin → Settings → Grading if they differ.**

## Starting rules (admin → Settings → Grading)

| Grade | Points | From (% of the subject's total) |
|---|---|---|
| O | 10 | 90 |
| A+ | 9 | 80 |
| A | 8 | 70 |
| B+ | 7 | 60 |
| B | 6 | 50 |
| C | 5 | 45 |
| P | 4 | 40 (the pass mark) |
| F | 0 | below 40, a back paper |
| Ab | 0 | absent from the end-semester exam, a back paper |

- Marks split: internal assessment **30** + end-semester exam **70**. Pass = 40% of the total; there is no separate minimum in the end-semester exam.
- Each subject has **credits** (default 4; 0 = not counted) and can set its own marks split, in admin → Manage Subjects.
- The grade lines must go down in order; Settings refuses anything else.

## How it works

1. **Teachers** (faculty dashboard → Semester Marks) enter internal and end-semester marks for the subjects assigned to them, with a live preview of the total and grade. Halves are allowed. They are drafts.
2. **The exam office** (admin → Grades & Results) picks a course and semester and sees, per subject, how many students have complete marks. **Publish** works only when every student has marks (an absentee is ticked Absent). Publishing freezes the grade, points, credits and maximum marks, so later changes to Settings or the subject don't alter a result that is out. Published marks are locked.
3. **Take back** un-publishes a subject's results to correct them. A reason is required and goes to the audit log.
4. **Open back paper** creates the next attempt for everyone whose latest result in that subject is F or Ab. The internal marks carry over; only the end-semester marks are entered again. The latest published attempt is the one that counts.
5. **Students** see the Grade card (Examination → Grade card): SGPA per semester, CGPA, credits earned and back papers, printable (marked "not an official grade card"). The bell tells them when new results are out, and the menu shows how many back papers are left. Parents with a parent link see CGPA, SGPA per semester and back papers.

SGPA = Σ(credits × points) ÷ Σ credits for the semester; CGPA the same over every semester. A failed subject counts with 0 points until it is cleared (the UGC rule). No percentage conversion is shown, because the university's conversion formula isn't known.

The older "class test" results (faculty → Enter Marks, admin → Academics Manager) still work as before for quizzes and mid-terms; they don't count towards SGPA.

API: `GET /api/grades/scale`, `GET|PUT /api/grades/sheet/:subject`, `GET /api/grades/overview`, `POST /api/grades/publish|unpublish|back-paper/:subject`, `GET /api/grades/me`.
