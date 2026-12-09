// Global switches controlled by the bot owner: maintenance mode, blacklist, custom status.
// Stored in MongoDB so every shard (and the dashboard) sees the same state; cached for a few seconds.
const { BotState, Blacklist } = require('./models');
const premium = require('./premium');

const TTL = 10_000;
let cache = null;

async function load() {
  if (cache && Date.now() - cache.at < TTL) return cache;
  const next = { at: Date.now(), maintenance: null, status: null, users: new Map(), guilds: new Map() };
  try {
    const [states, list] = await Promise.all([BotState.find({}).lean(), Blacklist.find({}).lean()]);
    for (const s of states) {
      if (s.key === 'maintenance' && s.enabled) next.maintenance = s;
      if (s.key === 'status') next.status = s.text ?? null;
    }
    for (const b of list) (b.type === 'user' ? next.users : next.guilds).set(b.targetId, b);
  } catch (e) {
    console.error('[botstate]', e.message);
    if (cache) { cache.at = Date.now(); return cache; } // keep the last known state if the DB hiccups
  }
  cache = next;
  return next;
}
const invalidate = () => { cache = null; };

/** Returns { kind, message } if this user may not use the bot right now, otherwise null. Owners always pass. */
async function gate(client, userId, guildId) {
  const s = await load();
  const why = (r) => (r ? `\nReason: ${r}` : '');
  let block = null;
  if (s.users.has(userId)) block = { kind: 'user', emoji: 'lock', title: 'Blocked', text: `You are blocked from using this bot.${why(s.users.get(userId).reason)}` };
  else if (guildId && s.guilds.has(guildId)) block = { kind: 'guild', emoji: 'lock', title: 'Server blocked', text: `This server is blocked from using this bot.${why(s.guilds.get(guildId).reason)}` };
  else if (s.maintenance) block = { kind: 'maintenance', emoji: 'warn', title: 'Maintenance', text: s.maintenance.reason || 'We are making improvements.', footer: 'Please try again a little later.' };
  if (!block) return null;
  if (await premium.isOwner(client, userId)) return null;
  block.message = `${block.title}: ${block.text.replace(/\n/g, ' ')}`; // plain text for the dashboard
  return block;
}

async function setMaintenance(enabled, reason, by) {
  await BotState.updateOne({ key: 'maintenance' }, { $set: { enabled, reason: reason || null, since: new Date(), by } }, { upsert: true });
  invalidate();
}
async function setStatus(text, by) {
  await BotState.updateOne({ key: 'status' }, { $set: { text, by } }, { upsert: true });
  invalidate();
}
async function ban(type, targetId, reason, by) {
  await Blacklist.updateOne({ type, targetId }, { $set: { reason: reason || null, by } }, { upsert: true });
  invalidate();
}
async function unban(type, targetId) {
  const r = await Blacklist.deleteOne({ type, targetId });
  invalidate();
  return r.deletedCount > 0;
}

module.exports = {
  gate, invalidate, setMaintenance, setStatus, ban, unban,
  maintenance: async () => (await load()).maintenance,
  status: async () => (await load()).status,
  isGuildBanned: async (id) => (await load()).guilds.has(id),
  list: async (type) => [...(await load())[type === 'user' ? 'users' : 'guilds'].values()],
};
