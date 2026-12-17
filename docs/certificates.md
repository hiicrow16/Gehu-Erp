# Certificates

Students ask for a certificate, the admin office approves or refuses it, the student prints the approved one, and anyone can check a printed copy.

- API: `Backend/routes/certificates.js`, mounted at `/api/certificates`
- Record: `Backend/models/Certificate.js`
- Screens: `Frontend/certificates.js` and `certificates.css` (student dashboard → Services → Certificates; admin panel → Certificates)
- Public check: `Frontend/verify-cert.html` (no sign-in)

## Types

Bonafide certificate, No objection certificate, Character certificate, Enrolment letter.

## How it works

- **Asking:** the student picks a type and says what it's for (and, optionally, who it's addressed to). At most 3 requests can wait at once, the same request can't be sent twice, and 10 requests a day at most. A student with no course or semester on record can't ask.
- **Approving:** the admin chooses how long it is valid (7 to 730 days, 180 by default) and can add a remark. Approval:
  - copies the student's details as they are that day into the certificate, so later changes (like the next semester) don't change an issued certificate;
  - gives it a number like `BON-2026-7KQ4M9XT` (no look-alike letters).
- **Refusing** needs a reason, which the student sees.
- **Revoking** an approved certificate needs a reason; anyone who checks its number sees it.
- **Printing:** the student (or admin) opens a printable page with a QR code linking to `verify-cert.html#<number>`. It says plainly that it is valid only with the university office's seal and signature.
- **Checking:** `verify-cert.html` shows Valid, Expired, Revoked or Not found, with only the name, class, the last three characters of the student ID and the dates. Limited to 40 checks per 15 minutes per address.
- Every request, approval, refusal and revocation goes in the audit log.
