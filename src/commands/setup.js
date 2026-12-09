const { SlashCommandBuilder, PermissionFlagsBits: P, ChannelType } = require('discord.js');
const { add, needManager, fail } = require('./registry');
const { say, send, panel } = require('../ui');
const { str } = require('../emojis');
const settings = require('../settings');
const premium = require('../premium');
const vc = require('../vc');

const onOff = (b) => (b ? 'On' : 'Off');
const bool = (s, name, desc) => s.setName(name).setDescription(desc).addBooleanOption((o) => o.setName('enabled').setDescription('On or off').setRequired(true));

add(new SlashCommandBuilder().setName('setup').setDescription('Configure the bot for this server').setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand((s) => s.setName('view').setDescription('Show the current settings'))
  .addSubcommand((s) => s.setName('prefix').setDescription('Change the command prefix')
    .addStringOption((o) => o.setName('prefix').setDescription('1-5 characters, no spaces').setMaxLength(5).setRequired(true)))
  .addSubcommand((s) => s.setName('dj').setDescription('Set or clear the DJ role (leave empty to clear)')
    .addRoleOption((o) => o.setName('role').setDescription('Role that can control playback')))
  .addSubcommand((s) => s.setName('announce').setDescription('Where now-playing messages go (leave empty for the command channel)')
    .addChannelOption((o) => o.setName('channel').setDescription('Text channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
  .addSubcommand((s) => bool(s, 'nowplaying', 'Post a now-playing card when a track starts'))
  .addSubcommand((s) => s.setName('volume').setDescription('Default volume for new players')
    .addIntegerOption((o) => o.setName('level').setDescription('1-100').setMinValue(1).setMaxValue(100).setRequired(true)))
  .addSubcommand((s) => s.setName('maxqueue').setDescription('Maximum queue size (free servers are capped at 200)')
    .addIntegerOption((o) => o.setName('size').setDescription('10-1000').setMinValue(10).setMaxValue(1000).setRequired(true)))
  .addSubcommand((s) => bool(s, 'autoplay', 'Turn autoplay on by default'))
  .addSubcommand((s) => bool(s, 'leaveempty', 'Leave the voice channel when everyone has left')),
async (i) => {
  if (!(await needManager(i))) return;
  const sub = i.options.getSubcommand();
  try {
    if (sub === 'view') {
      const c = await settings.get(i.guildId);
      const pr = await premium.status(i.guildId);
      return send(i, panel({
        title: `${str('lock')} ${i.guild.name}`,
        lines: [
          `**Prefix** \`${c.prefix}\` • **Volume** \`${c.defaultVolume}%\` • **Max queue** \`${c.maxQueue}\``,
          `**DJ role** ${c.djRoleId ? `<@&${c.djRoleId}>` : 'everyone'} • **Announcements** ${c.announceChannelId ? `<#${c.announceChannelId}>` : 'command channel'}`,
          `**Now-playing card** ${onOff(c.announceNowPlaying)} • **Autoplay** ${onOff(c.autoplayDefault)} • **Leave when empty** ${onOff(c.leaveOnEmpty)}`,
          `**24/7** ${c.twentyFourSeven ? `On (<#${c.vc247}>)` : 'Off'} • **Premium** ${pr.premium ? (pr.expiresAt ? `until <t:${Math.floor(new Date(pr.expiresAt) / 1000)}:D>` : 'active') : 'not active'}`,
        ],
      }));
    }
    let patch = {}, msg = '';
    if (sub === 'prefix') { patch = settings.sanitize({ prefix: i.options.getString('prefix') }, { roles: [], text: [], voice: [] }); msg = `Prefix is now \`${patch.prefix}\``; }
    if (sub === 'dj') { const r = i.options.getRole('role'); patch = { djRoleId: r?.id ?? null }; msg = r ? `DJ role set to ${r}` : 'DJ role cleared — everyone can control playback'; }
    if (sub === 'announce') { const c = i.options.getChannel('channel'); patch = { announceChannelId: c?.id ?? null }; msg = c ? `Now-playing messages go to ${c}` : 'Now-playing messages will use the command channel'; }
    if (sub === 'nowplaying') { patch = { announceNowPlaying: i.options.getBoolean('enabled') }; msg = `Now-playing card: **${onOff(patch.announceNowPlaying)}**`; }
    if (sub === 'volume') { patch = { defaultVolume: i.options.getInteger('level') }; msg = `Default volume: **${patch.defaultVolume}%**`; }
    if (sub === 'maxqueue') { patch = { maxQueue: i.options.getInteger('size') }; msg = `Max queue size: **${patch.maxQueue}**`; }
    if (sub === 'autoplay') { patch = { autoplayDefault: i.options.getBoolean('enabled') }; msg = `Autoplay by default: **${onOff(patch.autoplayDefault)}**`; }
    if (sub === 'leaveempty') { patch = { leaveOnEmpty: i.options.getBoolean('enabled') }; msg = `Leave empty channels: **${onOff(patch.leaveOnEmpty)}**`; }
    await settings.save(i.guildId, patch, i.user.id);
    say(i, 'check', msg);
  } catch (e) { fail(i, e); }
}, { category: 'setup' });

add(new SlashCommandBuilder().setName('vcsetup').setDescription('Create the custom voice channel system + control panel')
  .setDefaultMemberPermissions(P.Administrator), (i) => vc.setup(i), { category: 'setup' });
