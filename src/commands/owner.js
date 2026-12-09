// Bot-owner tools. Hidden from /help; every subcommand checks OWNER_IDS (or the application owner if the env is empty).
const { SlashCommandBuilder } = require('discord.js');
const { add, fail } = require('./registry');
const { say, send, panel } = require('../ui');
const { str } = require('../emojis');
const premium = require('../premium');
const botstate = require('../botstate');

const sum = (a) => a.flat();
/** Runs `c.dash[fn](arg)` on every shard (or locally when not sharded). */
async function everywhere(client, fn, arg) {
  if (client.shard) return client.shard.broadcastEval((c, x) => c.dash[x.fn](x.arg), { context: { fn, arg } });
  return [await client.dash[fn](arg)];
}
const id = (name) => (o) => o.setName(name).setDescription('Discord ID').setRequired(true);
const reason = (o) => o.setName('reason').setDescription('Reason (optional)');
const when = (d) => `<t:${Math.floor(new Date(d) / 1000)}:R>`;

add(new SlashCommandBuilder().setName('owner').setDescription('Bot owner tools')
  .addSubcommand((s) => s.setName('maintenance').setDescription('Turn global maintenance mode on or off')
    .addStringOption((o) => o.setName('mode').setDescription('on, off or status').setRequired(true)
      .addChoices({ name: 'On', value: 'on' }, { name: 'On + disconnect all players', value: 'on_disconnect' }, { name: 'Off', value: 'off' }, { name: 'Status', value: 'status' }))
    .addStringOption(reason))
  .addSubcommand((s) => s.setName('ban').setDescription('Block a user from the bot').addStringOption(id('user_id')).addStringOption(reason))
  .addSubcommand((s) => s.setName('unban').setDescription('Unblock a user').addStringOption(id('user_id')))
  .addSubcommand((s) => s.setName('banserver').setDescription('Block a server (the bot leaves it)').addStringOption(id('server_id')).addStringOption(reason))
  .addSubcommand((s) => s.setName('unbanserver').setDescription('Unblock a server').addStringOption(id('server_id')))
  .addSubcommand((s) => s.setName('banlist').setDescription('Show blocked users and servers'))
  .addSubcommand((s) => s.setName('servers').setDescription('Show the biggest servers'))
  .addSubcommand((s) => s.setName('leaveserver').setDescription('Make the bot leave a server').addStringOption(id('server_id')))
  .addSubcommand((s) => s.setName('players').setDescription('Show every active player'))
  .addSubcommand((s) => s.setName('setstatus').setDescription('Change the bot status text')
    .addStringOption((o) => o.setName('text').setDescription('Status text').setMaxLength(100).setRequired(true)))
  .addSubcommand((s) => s.setName('restart').setDescription('Restart every shard')),
async (i) => {
  if (!(await premium.isOwner(i.client, i.user.id))) return say(i, 'lock', 'This command is only for the bot owner.', true);
  const sub = i.options.getSubcommand();
  const by = i.user.id;
  const snow = (v) => (/^\d{15,25}$/.test(String(v).trim()) ? String(v).trim() : null);
  try {
    if (sub === 'maintenance') {
      const mode = i.options.getString('mode');
      if (mode === 'status') {
        const m = await botstate.maintenance();
        return say(i, 'info', m ? `Maintenance is **ON** (since ${when(m.since)} by <@${m.by}>)${m.reason ? `\nReason: ${m.reason}` : ''}` : 'Maintenance is **OFF**.', true);
      }
      await i.deferReply({ flags: 64 });
      const on = mode !== 'off';
      await botstate.setMaintenance(on, i.options.getString('reason'), by);
      await everywhere(i.client, 'refreshState');
      let dropped = 0;
      if (mode === 'on_disconnect') dropped = sum(await everywhere(i.client, 'sweep', i.options.getString('reason') ?? '')).reduce((a, b) => a + b, 0);
      return say(i, on ? 'lock' : 'unlock', on
        ? `Maintenance is now **ON** for everyone except owners.${dropped ? ` Disconnected ${dropped} players.` : ''}`
        : 'Maintenance is now **OFF** — the bot is open again.');
    }
    if (sub === 'ban' || sub === 'banserver') {
      const target = snow(i.options.getString(sub === 'ban' ? 'user_id' : 'server_id'));
      if (!target) return say(i, 'cross', 'That is not a valid ID.', true);
      if (sub === 'ban' && (await premium.isOwner(i.client, target))) return say(i, 'cross', "You can't block an owner.", true);
      await botstate.ban(sub === 'ban' ? 'user' : 'guild', target, i.options.getString('reason'), by);
      await everywhere(i.client, 'refreshState');
      if (sub === 'banserver') await everywhere(i.client, 'leaveGuild', target);
      return say(i, 'lock', `${sub === 'ban' ? 'User' : 'Server'} \`${target}\` is now blocked.`, true);
    }
    if (sub === 'unban' || sub === 'unbanserver') {
      const target = snow(i.options.getString(sub === 'unban' ? 'user_id' : 'server_id'));
      if (!target) return say(i, 'cross', 'That is not a valid ID.', true);
      const ok = await botstate.unban(sub === 'unban' ? 'user' : 'guild', target);
      await everywhere(i.client, 'refreshState');
      return say(i, ok ? 'unlock' : 'info', ok ? `\`${target}\` is unblocked.` : `\`${target}\` was not blocked.`, true);
    }
    if (sub === 'banlist') {
      const [u, g] = await Promise.all([botstate.list('user'), botstate.list('guild')]);
      const fmt = (l) => l.slice(0, 15).map((b) => `\`${b.targetId}\`${b.reason ? ` — ${b.reason}` : ''}`).join('\n') || '_none_';
      return send(i, panel({ title: `${str('lock')} Blocked`, lines: [`**Users (${u.length})**`, fmt(u), '', `**Servers (${g.length})**`, fmt(g)] }), { eph: true });
    }
    if (sub === 'servers') {
      const list = sum(await everywhere(i.client, 'guildList')).sort((a, b) => b.members - a.members);
      return say(i, 'users', `**${list.length} servers**\n${list.slice(0, 15).map((g, n) => `\`${n + 1}.\` ${g.name} — ${g.members} members (\`${g.id}\`)`).join('\n')}`, true);
    }
    if (sub === 'leaveserver') {
      const target = snow(i.options.getString('server_id'));
      if (!target) return say(i, 'cross', 'That is not a valid ID.', true);
      const names = sum(await everywhere(i.client, 'leaveGuild', target)).filter(Boolean);
      return say(i, names.length ? 'check' : 'cross', names.length ? `Left **${names[0]}**.` : "I'm not in that server.", true);
    }
    if (sub === 'players') {
      const list = sum(await everywhere(i.client, 'activePlayers'));
      return say(i, 'note', list.length ? `**${list.length} active players**\n${list.slice(0, 20).map((p) => `• ${p.guild} — ${p.track ?? 'idle'} (${p.queue} queued)`).join('\n')}` : 'No active players.', true);
    }
    if (sub === 'setstatus') {
      const text = i.options.getString('text');
      await botstate.setStatus(text, by);
      await everywhere(i.client, 'setStatus', text);
      return say(i, 'check', `Status set to **${text}**`, true);
    }
    if (sub === 'restart') {
      await say(i, 'loading', 'Restarting every shard…', true);
      setTimeout(() => (i.client.shard ? i.client.shard.respawnAll().catch(console.error) : process.exit(0)), 1500);
    }
  } catch (e) { fail(i, e); }
}, { category: 'owner', hidden: true });
