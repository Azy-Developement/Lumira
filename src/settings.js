const { GuildSettings } = require('./models');
const { UserError } = require('./errors');

const DEFAULTS = {
  defaultVolume: 80, maxQueue: 200, djRoleId: null, announceChannelId: null,
  announceNowPlaying: true, autoplayDefault: false, leaveOnEmpty: true,
  prefix: process.env.PREFIX || '!',
  twentyFourSeven: false, vc247: null, text247: null,
};
const TTL = 15_000;
const cache = new Map();

/** Per-guild settings with a short cache. Falls back to defaults if MongoDB is down. */
async function get(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = { ...DEFAULTS };
  try {
    const doc = await GuildSettings.findOne({ guildId }).lean();
    if (doc) for (const k of Object.keys(DEFAULTS)) if (doc[k] != null) data[k] = doc[k];
  } catch (e) { console.error('[settings]', e.message); }
  cache.set(guildId, { at: Date.now(), data });
  return data;
}
const invalidate = (guildId) => cache.delete(guildId);

/** Validates a dashboard payload against the guild's real roles/channels. Returns only known keys. */
function sanitize(body, info) {
  const out = {};
  const num = (k, min, max) => {
    if (body[k] === undefined) return;
    const n = Math.floor(Number(body[k]));
    if (!Number.isFinite(n)) throw new UserError(`${k} must be a number.`);
    out[k] = Math.min(max, Math.max(min, n));
  };
  num('defaultVolume', 1, 100);
  num('maxQueue', 10, 1000);
  for (const k of ['announceNowPlaying', 'autoplayDefault', 'leaveOnEmpty', 'twentyFourSeven']) if (body[k] !== undefined) out[k] = !!body[k];
  const ref = (k, list, label) => {
    if (body[k] === undefined) return;
    const v = body[k] ? String(body[k]) : null;
    if (v && !list.some((x) => x.id === v)) throw new UserError(`Unknown ${label}.`);
    out[k] = v;
  };
  if (body.prefix !== undefined) {
    const p = String(body.prefix).trim();
    if (!p || p.length > 5 || /\s/.test(p)) throw new UserError('Prefix must be 1-5 characters with no spaces.');
    out.prefix = p;
  }
  ref('djRoleId', info.roles, 'role');
  ref('announceChannelId', info.text, 'channel');
  ref('vc247', info.voice, 'voice channel');
  return out;
}

async function save(guildId, patch, userId) {
  await GuildSettings.updateOne({ guildId }, { $set: { ...patch, updatedBy: userId }, $setOnInsert: { guildId } }, { upsert: true });
  invalidate(guildId);
  return get(guildId);
}

/** Anyone can control if no DJ role is set; otherwise DJ role or Manage Server. */
function canControl(member, cfg) {
  if (!cfg.djRoleId) return true;
  return member.roles.cache.has(cfg.djRoleId) || member.permissions.has('ManageGuild');
}

module.exports = { DEFAULTS, get, invalidate, sanitize, save, canControl };
