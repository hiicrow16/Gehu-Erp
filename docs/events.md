# Event sign-ups

Events are notices with the type **Event** (posted under Notices as before). This adds registration.

- API: `Backend/routes/events.js`, mounted at `/api/events`
- Records: new fields on `Backend/models/Notice.js` (`regOpen`, `regCapacity`, `regCloses`, `regCount`, `venue`) and `Backend/models/EventRegistration.js`
- Screens: `Frontend/events.js` and `events.css` (student dashboard → Services → Events; faculty dashboard → Event sign-ups; admin panel → Event Sign-ups)

## How it works

- The person who posted the event, or the admin office, opens sign-ups with an optional limit, closing day (default: the day before the event) and venue. A limit can't be set below the number already registered.
- Students see upcoming events meant for students or everyone. They register or cancel; cancelling frees the place.
- Places are taken in one step, so two students can't both get the last place.
- On or after the event day, staff tick who came and mark them attended. The list downloads as CSV.
- Students get a bell reminder on the day before and the day of an event they registered for.
- Deleting the event notice also deletes its sign-ups.
