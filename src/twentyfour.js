// 24/7 mode (premium): the bot sits in a voice channel and never auto-leaves.
const settings = require('./settings');
const premium = require('./premium');
const playback = require('./playback');

async function sync(client, guildId) {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const cfg = await settings.get(guildId);
  const p = client.lavalink.getPlayer(guildId);
  if (!cfg.twentyFourSeven) {
    if (p && !p.playing && !p.queue.current) await p.destroy().catch(() => {});
    return;
  }
  if (!(await premium.isPremium(guildId))) { await settings.save(guildId, { twentyFourSeven: false }, 'system'); return; }
  const ch = guild.channels.cache.get(cfg.vc247);
  if (!ch?.isVoiceBased()) return;
  if (p && p.voiceChannelId === ch.id && p.connected) return;
  if (p) await p.destroy().catch(() => {});
  await playback.ensurePlayer(client, guild, { voiceChannelId: ch.id, textChannelId: cfg.text247 });
}

/** Rejoin every 24/7 channel of this shard (after restarts, node reconnects, being disconnected). */
async function restore(client) {
  const { GuildSettings } = require('./models');
  const docs = await GuildSettings.find({ guildId: { $in: [...client.guilds.cache.keys()] }, twentyFourSeven: true }).lean();
  for (const d of docs) await sync(client, d.guildId).catch((e) => console.error('[24/7]', d.guildId, e.message));
}
module.exports = { sync, restore };
