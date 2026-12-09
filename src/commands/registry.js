const { PermissionFlagsBits: P } = require('discord.js');
const settings = require('../settings');
const premium = require('../premium');
const { UserError } = require('../errors');
const { say } = require('../ui');

/** name -> { data, run, category, premium } */
const commands = new Map();
function add(data, run, meta = {}) {
  data.setDMPermission(false);
  commands.set(data.name, { data, run, category: meta.category ?? 'music', premium: !!meta.premium, hidden: !!meta.hidden });
}

/** User in a VC + (if a player exists) the same VC + DJ role check. Returns the player (or true when there is none). */
async function guard(i, needTrack = true, control = needTrack) {
  const p = i.client.lavalink.getPlayer(i.guildId);
  if (!i.member.voice.channel) { await say(i, 'warn', 'Join a voice channel first.', true); return null; }
  if (needTrack && (!p || !p.queue.current)) { await say(i, 'cross', 'Nothing is playing right now.', true); return null; }
  if (p && p.voiceChannelId !== i.member.voice.channelId) { await say(i, 'warn', 'Join my voice channel first.', true); return null; }
  if (control && !settings.canControl(i.member, await settings.get(i.guildId))) { await say(i, 'lock', 'Only members with the DJ role can use this.', true); return null; }
  return p ?? true;
}

async function needPremium(i, feature) {
  if (await premium.isPremium(i.guildId)) return true;
  await say(i, 'crown', `**${feature}** is a **Premium** feature. See \`/premium plans\` to unlock it for this server.`, true);
  return false;
}

async function needManager(i) {
  if (i.member.permissions.has(P.ManageGuild)) return true;
  await say(i, 'lock', 'You need the **Manage Server** permission for this.', true);
  return false;
}

/** Shared error reply: friendly for UserError, generic (and logged) for anything else. */
function fail(i, e, fallback = "That didn't work — the music node may be offline. Try again in a moment.") {
  if (e instanceof UserError) return say(i, 'cross', e.message, true);
  console.error(e);
  return say(i, 'cross', fallback, true);
}

const parseTime = (s) => {
  s = String(s).trim().toLowerCase();
  if (/^\d+(:\d+){1,2}$/.test(s)) return s.split(':').reduce((a, n) => a * 60 + Number(n), 0) * 1000;
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m && (m[1] || m[2] || m[3]) ? ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000 : null;
};

module.exports = { commands, add, guard, needPremium, needManager, fail, parseTime };
