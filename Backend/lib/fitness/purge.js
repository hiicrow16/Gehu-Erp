// Deleting activities and everything hanging off them (photos, kudos, comments, the imported file), used by the
// owner's delete, account deletion and the admin's remove, so nothing is left behind in the database or GridFS.
// Activities kept hidden after a merge or split go too, once nothing made from them is left.
const FitActivity = require("../../models/fitness/FitActivity");
const FitKudos = require("../../models/fitness/FitKudos");
const FitComment = require("../../models/fitness/FitComment");
const FitNotification = require("../../models/fitness/FitNotification");
const media = require("./media");

async function activities(filter, depth = 0) {
  const rows = await FitActivity.find(filter).select("_id photos original madeFrom").lean();
  if (!rows.length) return 0;
  const ids = rows.map((a) => a._id);
  await Promise.all([
    FitKudos.deleteMany({ activity: { $in: ids } }),
    FitComment.deleteMany({ activity: { $in: ids } }),
    FitNotification.deleteMany({ ref: { $in: ids }, type: { $in: ["like", "comment", "record"] } }),
    ...rows.flatMap((a) => (a.photos || []).map((p) => media.remove(p.id))),
    ...rows.filter((a) => a.original && a.original.id).map((a) => media.remove(a.original.id)),
  ]);
  await FitActivity.deleteMany({ _id: { $in: ids } });
  // hidden originals that nothing points to any more
  const from = [...new Set(rows.flatMap((a) => (a.madeFrom || []).map(String)))];
  let n = rows.length;
  if (from.length && depth < 20) {
    const still = new Set((await FitActivity.find({ madeFrom: { $in: from } }).select("madeFrom").lean()).flatMap((a) => a.madeFrom.map(String)));
    const orphans = from.filter((id) => !still.has(id));
    if (orphans.length) n += await activities({ _id: { $in: orphans }, archived: true }, depth + 1);
  }
  return n;
}

// a deleted account's kudos and comments on other people's activities
async function traces(uid) {
  for (const [Model, field, counter] of [[FitKudos, "from", "kudosCount"], [FitComment, "author", "commentCount"]]) {
    const by = await Model.aggregate([{ $match: { [field]: uid } }, { $group: { _id: "$activity", n: { $sum: 1 } } }]);
    for (const x of by) await FitActivity.updateOne({ _id: x._id }, { $inc: { [counter]: -x.n } });
    await Model.deleteMany({ [field]: uid });
  }
  // their gear, goals, training plans (Phase D) and live links (Phase E)
  for (const m of ["FitGear", "FitGoal", "FitTraining", "FitLiveShare"]) await require("../../models/fitness/" + m).deleteMany({ owner: uid });
}
module.exports = { activities, traces };
