# Robo, the portal assistant

A small robot sits in the bottom-right corner of the home pages, the sign-in and admissions pages, and the
student, teacher and admin dashboards. It floats, turns its head toward the pointer, blinks, smiles when
you point at it, and talks while it answers. Click it to chat.

Files: `Frontend/assistant.js` + `assistant.css` (the robot and chat panel), `Backend/routes/assistant.js`
(`POST /api/assistant/ask`, `GET /api/assistant/status`).

## What it answers

It reads only the signed-in person's own records (a disabled account counts as a guest):

| Who | Built-in answers |
|---|---|
| Guest | signing in / forgotten password, admissions, holidays, exam periods, semester dates |
| Student | attendance (overall, per subject, how many classes to attend or can miss, using the minimum in Settings), today's and the next class, holidays, exams, CGPA/SGPA and back papers, fees due, library books, pending assignments, notices, how to apply for leave, certificates, grievances, placement |
| Teacher | today's classes, calendar, notices, how to mark attendance, enter marks, post materials |
| Admin | calendar, notices, where things are |

Answers come with buttons that open the right section of the dashboard (from other pages they go to
`<dashboard>.html#section`).

## The AI part (optional, costs money)

With `ANTHROPIC_API_KEY` set on the server, questions the built-in answers don't recognise (and long or
open-ended ones such as "explain…", "write…", "tips…") go to Claude (`claude-opus-5-5`, low effort, refusal
fallback on). Claude gets the same facts as the built-in answers (the person's own records, never anyone
else's, no ids or passwords) and is told not to invent dates, marks or fees. The chat then shows a note that
such questions go to Anthropic. Without a key, or with `ASSISTANT_AI=off`, nothing is sent anywhere.

Each AI answer is billed to the Anthropic account of the key. The assistant allows 40 questions per
10 minutes per visitor.

## Privacy

- The chat lives in the browser tab only (sessionStorage) and is cleared when a different account signs in.
- Nothing is stored on the server.
