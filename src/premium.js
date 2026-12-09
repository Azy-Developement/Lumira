// Premium is per server. FREE_PREMIUM=true unlocks everything (handy for demos / testing).
const crypto = require('crypto');
const { PremiumGuild, PremiumCode } = require('./models');
const { UserError } = require('./errors');

const cache = new Map();
const active = (d) => !!d && (!d.expiresAt || new Date(d.expiresAt) > new Date());

async function status(guildId) {
  if (process.env.FREE_PREMIUM === 'true') return { premium: true, expiresAt: null, free: true };
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  let v = { premium: false, expiresAt: null };
  try {
    const d = await PremiumGuild.findOne({ guildId }).lean();
    if (active(d)) v = { premium: true, expiresAt: d.expiresAt ?? null };
  } catch (e) { console.error('[premium]', e.message); }
  cache.set(guildId, { at: Date.now(), v });
  return v;
}
const isPremium = async (guildId) => (await status(guildId)).premium;
const bust = (guildId) => cache.delete(guildId);

async function grant(guildId, days, by) {
  const cur = await PremiumGuild.findOne({ guildId }).lean();
  let expiresAt = null;
  if (days > 0) {
    const base = active(cur) && cur.expiresAt ? new Date(cur.expiresAt) : new Date();
    expiresAt = new Date(base.getTime() + days * 86_400_000);
  }
  await PremiumGuild.updateOne({ guildId }, { $set: { expiresAt, grantedBy: by } }, { upsert: true });
  bust(guildId);
  return expiresAt;
}
async function revoke(guildId) { const r = await PremiumGuild.deleteOne({ guildId }); bust(guildId); return r.deletedCount > 0; }

async function genCodes(count, days, by) {
  const codes = Array.from({ length: count }, () => `LUMI-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}`.toUpperCase());
  await PremiumCode.insertMany(codes.map((code) => ({ code, days, createdBy: by })));
  return codes;
}
async function redeem(code, guildId, userId) {
  const d = await PremiumCode.findOneAndUpdate(
    { code: String(code).trim().toUpperCase(), usedBy: null }, { $set: { usedBy: userId, usedGuildId: guildId, usedAt: new Date() } }, { new: true });
  if (!d) throw new UserError('That code is invalid or has already been used.');
  return { days: d.days, expiresAt: await grant(guildId, d.days, userId) };
}
async function list() { return PremiumGuild.find({}).sort({ updatedAt: -1 }).limit(25).lean(); }

// Owners: OWNER_IDS env (comma separated), otherwise the application owner / team members.
let ownerCache = null;
async function isOwner(client, userId) {
  const env = (process.env.OWNER_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (env.length) return env.includes(userId);
  if (!ownerCache) {
    try {
      const app = await client.application.fetch();
      ownerCache = new Set(app.owner?.members ? [...app.owner.members.keys()] : app.owner ? [app.owner.id] : []);
    } catch { ownerCache = new Set(); }
  }
  return ownerCache.has(userId);
}

module.exports = { status, isPremium, grant, revoke, genCodes, redeem, list, isOwner };
