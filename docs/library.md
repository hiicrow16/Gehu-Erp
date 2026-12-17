# Library

A catalogue that everyone signed in can search. The admin office acts as the librarian: it lends books and takes them back. Students see their own loans, renew them, and join a queue for books that are all out. Late returns and lost copies are billed automatically in **Fees**.

- API: `Backend/routes/library.js`, mounted at `/api/library`
- Records: `Backend/models/Book.js`, `Loan.js` and `Hold.js` (the queue)
- Screens: `Frontend/library.js` and `Frontend/library.css`. They are used by the student dashboard (Services → Library) and the admin panel (Library).

## Rules

Change them in the admin panel → **Settings** (they apply straight away and are recorded in the audit log). The values in `.env` are only the starting defaults; an empty value uses the built-in default.

| Setting | Default | Meaning |
|---|---|---|
| `LIBRARY_LOAN_DAYS` | 14 | How long a loan lasts, and how long a renewal adds from today |
| `LIBRARY_MAX_LOANS` | 3 | Books a student can have at once |
| `LIBRARY_MAX_RENEWALS` | 2 | Renewals per loan |
| `LIBRARY_FINE_PER_DAY` | 2 | Rupees per late day, billed as a "Fine" fee when the book comes back |
| `LIBRARY_HOLD_DAYS` | 3 | Days a copy is kept at the desk for the student whose turn has come |

A student can be in at most 3 queues.

## How it works

- **Lending**
  - Not allowed if the student already has that book, has the maximum number of books, or has anything overdue.
  - A copy kept for someone in the queue can only go to that student.
  - The copy count changes in one step, so two people at the desk can't lend the same last copy.
- **Due dates:** a book due on the 20th can be returned at any time on the 20th (UTC).
- **Renewing:** only before the due date, up to the renewal limit, and only if no one is waiting for the book.
- **The queue**
  - A student can join only when no copy is free for them.
  - When a copy comes back, the oldest waiting student's place becomes "Ready", and the copy is kept for them for a few days.
  - If they don't collect it in time, the next person in line gets it.
  - Borrowing the book closes the student's place in the queue.
- **Late return:** a fee of (days late × rate) is added in Fees as "Library fine: <title>", due in 14 days. The office can waive it there.
- **Lost copy**
  - The loan closes and the library has one copy fewer.
  - The charge starts at the book's price and can be changed, or set to 0.
  - It is added in Fees as "Lost library book: <title>".
- **Catalogue**
  - Changing the number of copies can't go below the copies on loan.
  - A book can be removed only when no copy is out; removing it closes its queue.
  - ISBNs are checked (10 or 13 digits) and must be unique.
- **CSV import:** the header row names the columns. `title` is required; the others are authors, isbn, publisher, year, category, shelf, copies (1 if empty) and price. A bad row is skipped with its row number and the reason. Up to 3000 rows at a time.
- **Who can do what:** teachers can search the catalogue but don't borrow here. Only students borrow, and only admins lend, take back, and edit the catalogue.
- **Audit log:** every add, edit, import, removal, loan, return, renewal, queue join and lost copy is recorded.
