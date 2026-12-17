// What the fitness API sends about people. Private details (email, age, height, weight) only ever go to their owner.
const avatarOf = (u) => (u && u.avatar ? String(u.avatar) : null);
const me = (u) => ({
  id: String(u._id), username: u.username, name: u.name || "", bio: u.bio || "", city: u.city || "", avatar: avatarOf(u),
  email: u.email || "", emailVerified: !!u.emailVerified, hasPassword: !!u.password, linked: !!u.linkedUser,
  birthYear: u.birthYear ?? null, heightCm: u.heightCm ?? null, weightKg: u.weightKg ?? null, maxHr: u.maxHr ?? null, ftp: u.ftp ?? null,
  emergency: u.emergency && u.emergency.name ? { name: u.emergency.name, phone: u.emergency.phone || "", relation: u.emergency.relation || "", email: u.emergency.email || "" } : null, primarySport: u.primarySport || "Run",
  isPrivate: !!u.isPrivate, settings: { defaultVisibility: "followers", hideEnds: true, showStats: true, shareSensors: false, ...(u.settings || {}) },
  createdAt: u.createdAt,
});
const card = (u, extra) => ({ id: String(u._id), username: u.username, name: u.name || "", avatar: avatarOf(u), city: u.city || "", isPrivate: !!u.isPrivate, ...(extra || {}) });
module.exports = { me, card, CARD: "username name avatar city isPrivate status settings.shareSensors" }; // shareSensors is only read, never sent
