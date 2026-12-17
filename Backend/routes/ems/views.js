// What the EMS API sends back. Password hashes, session tokens, lockout counters and reset tokens are never in here.
const iso = (d) => (d ? new Date(d).toISOString() : null);
const rankView = (r) => (r ? { id: String(r._id), name: r.name, short: r.short, order: r.order, division: r.division, color: r.color } : null);

// `full` adds what only command staff (and the member themselves) see
function member(u, rank, full) {
  if (!u) return null;
  const base = {
    id: String(u._id), emsId: u.emsId, username: u.username, fullName: u.fullName, callSign: u.callSign || "",
    avatar: u.avatar ? String(u.avatar) : null, rank: rankView(rank && rank.name ? rank : null), rankId: String(u.rank && u.rank._id ? u.rank._id : u.rank),
    division: u.division || "", department: u.department ? String(u.department._id || u.department) : null, hospital: u.hospital || "",
    status: u.status, archived: !!u.archived, joinedAt: iso(u.joinedAt), specialisations: u.specialisations || [],
    discordName: u.discordName || "", isDirector: !!u.isDirector, ftoCertified: !!u.ftoCertified,
  };
  if (!full) return base;
  return {
    ...base, discordId: u.discordId || null, lastPromotedAt: iso(u.lastPromotedAt), lastLoginAt: iso(u.lastLoginAt), statusReason: u.statusReason || "",
    roles: (u.roles || []).map((r) => String(r._id || r)), grants: u.grants || [], denies: u.denies || [], fto: u.fto ? String(u.fto._id || u.fto) : null,
    passwordSet: u.passwordChangedAt ? true : undefined, createdAt: iso(u.createdAt),
  };
}
const login = (e) => ({ ok: !!e.ok, reason: e.reason, ip: e.ip, ua: e.ua, at: iso(e.at), username: e.username });
const publicSettings = (s) => ({
  name: s.hospital.name, short: s.hospital.short, department: s.hospital.department, description: s.hospital.description,
  location: s.hospital.location, contact: s.hospital.contact, timezone: s.timezone,
  colors: { primary: s.branding.primary, secondary: s.branding.secondary, accent: s.branding.accent },
  logos: Object.fromEntries(["hospitalLogo", "emsLogo", "loginLogo", "favicon", "defaultAvatar"].map((k) => [k, s.branding[k] ? String(s.branding[k]) : null])),
});
const audit = (a) => ({ id: String(a._id), at: iso(a.at), actor: a.actor ? String(a.actor) : null, actorName: a.actorName, actorRank: a.actorRank, action: a.action, targetType: a.targetType, targetId: a.targetId, targetLabel: a.targetLabel, before: a.before, after: a.after, note: a.note, ip: a.ip });
module.exports = { member, rankView, login, publicSettings, audit, iso };
