# Fees

The admin office bills fees and records the payments it receives. Students see what they owe, what they have paid, and a receipt for each payment.

- API: `Backend/routes/fees.js`, mounted at `/api/fees`
- Records: `Backend/models/Fee.js` (one amount a student owes) and `Backend/models/FeePayment.js` (one payment)
- Screens: `Frontend/fees.js` and `Frontend/fees.css`. They are used by the student dashboard (Services → Fees) and the admin panel (Fees).

## Online payment: not built

There is no online checkout. `GET /api/fees/gateway` always returns `online: false`, and the pages say so. No screen asks for card, UPI or bank details, and nothing pretends that a payment went through.

`RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are listed in `.env.example`. Setting them only changes the admin note: it then says the keys exist but checkout hasn't been built. Adding checkout later means:

1. creating an order on the server;
2. checking the gateway's signature on the server;
3. recording the payment only after that check, ideally through a gateway webhook.

## Money

All amounts are stored as whole paise (₹1 = 100), so totals never pick up rounding errors. The pages take rupees like `45000` or `1,500.50`; more than 2 decimals is refused.

## What each fee shows

What is still due = amount − waived − paid (payments that weren't cancelled).

| Status | When |
|---|---|
| Unpaid / Partly paid | Something is still due, and the due date hasn't passed |
| Overdue | Something is still due after the due date (the due date counts as on time) |
| Paid | Nothing is due |
| Waived | Nothing is due, and nothing was paid |
| Cancelled | Billed by mistake; it no longer counts anywhere |

## Rules (all checked on the server)

- **Billing:** the admin bills a whole class (course + semester) or one student (by student ID). A student who already has a fee with the same name is skipped, so billing twice can't double-charge. The page asks for a second press to confirm.
- **Recording a payment:**
  - Choose how it was paid: cash, UPI, card, bank transfer, cheque or demand draft.
  - Everything except cash needs a reference number.
  - The payment date can't be in the future.
  - A payment can't be more than what is still due. This holds even if two people record payments at the same moment, because the check and the update happen in one step.
- **Receipts:** every payment gets a unique number like `RCPT-2026-8D610FF`. Students and admins can print it. The receipt says it is the portal's record, **not an official university receipt**.
- **Mistakes:** a payment is never deleted. It is cancelled with a reason, its amount goes back to what is due, and students see it crossed out.
- **Waiving:** waiving part or all of what isn't paid yet needs a reason, which the student sees.
- **Changing a fee:** the amount can't be lowered below what is already paid plus waived.
- **Cancelling a fee:** only possible while nothing has been paid towards it.
- **Who sees what:** students see only their own fees and receipts. Teachers have no access. Everything else is admin only.
- **Audit log:** every bill, payment, cancelled payment, change and cancelled fee is recorded.
- **Export:** a CSV of every fee, or only those with money still due. Cells that start with `=`, `+`, `-` or `@` are escaped so a spreadsheet won't run them as formulas.
