# Placement

The admin office posts company drives; eligible students apply and follow their status; the office shortlists and announces results.

- API: `Backend/routes/placement.js`, mounted at `/api/placement`
- Records: `Backend/models/Drive.js` and `Application.js`
- Screens: `Frontend/placement.js` and `placement.css` (student dashboard → Services → Placement; admin panel → Placement)

## A drive

Company, role, full-time or internship, package or stipend (as the company states it), location, description, last date to apply, optional drive date, and who may apply:

- courses (none ticked = all courses)
- semesters (none ticked = all)
- minimum attendance %, worked out from the student's attendance records

## How it works

- Students see every open drive. If they can't apply, the card says why (course, semester or attendance).
- The server checks eligibility and the deadline again when they apply. Applications close at the end of the last day (UTC), or earlier if the office closes the drive.
- A CV is optional: one PDF or Word file, up to 10 MB, checked to be a real file of that type. Only the admin office can download CVs.
- Students can withdraw while applications are open, and apply again after withdrawing.
- The office ticks applicants and marks them **Shortlisted**, **Selected** or **Not selected**, with an optional message (like the interview time).
  - "Shortlisted" and its message show to the student straight away.
  - "Selected" and "Not selected" stay hidden until the office presses **Announce results**, which is only allowed once nobody is still "Applied" or "Shortlisted".
- A drive with applicants can't be removed, only closed. The applicant list downloads as CSV.
- Students get a bell alert when they are shortlisted, selected, or results are out.
