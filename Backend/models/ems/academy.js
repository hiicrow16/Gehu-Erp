// EMS academy (master plan Phase 8): courses with lessons and a question bank, exams drawn and marked on the server,
// retake rules, and certificates (with expiry) issued on a pass.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const lessonSchema = new Schema({ title: { type: String, required: true, maxlength: 120 }, body: { type: String, default: "", maxlength: 20000 }, minutes: { type: Number, default: 5, min: 0, max: 600 } });
const questionSchema = new Schema({
  text: { type: String, required: true, maxlength: 600 },
  options: [{ type: String, maxlength: 200 }], // 2–6 choices
  answer: { type: Number, required: true, min: 0 }, // index of the right choice; never sent to a learner
  explain: { type: String, default: "", maxlength: 600 }, // shown after the attempt is marked
});
const courseSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: "", maxlength: 2000 },
  category: { type: String, default: "General", maxlength: 40 },
  published: { type: Boolean, default: false },
  mandatory: { type: Boolean, default: false }, // for ranks below
  ranks: [{ type: ID, ref: "EmsRank" }],
  lessons: [lessonSchema],
  questions: [questionSchema],
  examSize: { type: Number, default: 10, min: 1, max: 100 },
  passPct: { type: Number, default: 80, min: 1, max: 100 },
  timeLimitMin: { type: Number, default: 0, min: 0, max: 240 }, // 0 = no limit
  maxAttempts: { type: Number, default: 0, min: 0, max: 20 }, // 0 = unlimited
  retakeHours: { type: Number, default: 24, min: 0, max: 720 },
  lessonsFirst: { type: Boolean, default: true }, // all lessons read before the exam
  cert: { issue: { type: Boolean, default: true }, title: { type: String, default: "", maxlength: 100 }, validDays: { type: Number, default: 0, min: 0, max: 3650 } },
  archived: { type: Boolean, default: false },
  createdBy: { type: ID, ref: "EmsUser" }, updatedByName: String,
}, { timestamps: true, collection: "emsCourses" });
const Course = mongoose.models.EmsCourse || mongoose.model("EmsCourse", courseSchema);

const enrolSchema = new Schema({
  course: { type: ID, ref: "EmsCourse", required: true },
  member: { type: ID, ref: "EmsUser", required: true },
  assignedBy: { type: ID, ref: "EmsUser", default: null }, assignedByName: String, dueAt: { type: Date, default: null },
  lessonsDone: [{ type: ID }],
  attempts: [{
    startedAt: Date, submittedAt: Date, questions: [{ type: ID }], order: [[Number]], // order[i] = how the options were shuffled
    answers: [Number], score: Number, pct: Number, passed: Boolean,
  }],
  passedAt: { type: Date, default: null },
  certificate: { type: ID, ref: "EmsCertificate", default: null },
}, { timestamps: true, collection: "emsEnrolments" });
enrolSchema.index({ course: 1, member: 1 }, { unique: true });
const Enrolment = mongoose.models.EmsEnrolment || mongoose.model("EmsEnrolment", enrolSchema);

require("../../lib/ems/registry").add(Course, Enrolment);
module.exports = { Course, Enrolment };
