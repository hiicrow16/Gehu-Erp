# Course materials

Teachers share notes, slides, lab manuals, question banks and links with the classes they teach.

- API: `Backend/routes/materials.js`, mounted at `/api/materials`
- Record: `Backend/models/Material.js` (files are stored in the database's file storage, like assignments)
- Screens: `Frontend/materials.js` and `materials.css` (student dashboard → Academic → Course materials; faculty dashboard → Course materials; admin panel → Course Materials)

## How it works

- A teacher can share only in subjects assigned to them (admin: any subject). Each item has a title, type, optional unit, description, up to 5 files (10 MB each, same allowed types as assignments) and/or an https link, and can be pinned.
- Students see the materials of their own course and semester, by subject and then unit, and can search them. The menu shows how many were shared in the last 7 days.
- Downloads go through the server, which checks the student is in that class; each student download is counted for the teacher.
- Editing can rename, add files and remove files (removed files are deleted). An item must keep at least a file or a link.
- Other teachers can't see, edit or remove a teacher's materials; admin can.
