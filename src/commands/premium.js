const { SlashCommandBuilder } = require('discord.js');
const { add, needManager, fail } = require('./registry');
const { say, send, panel } = require('../ui');
const { str } = require('../emojis');
const { supportUrl } = require('../links');
const premium = require('../premium');

const exp = (d) => (d ? `<t:${Math.floor(new Date(d) / 1000)}:D>` : 'never (lifetime)');
const gid = (o) => o.setName('server_id').setDescription('Server ID').setRequired(true);
const days = (o) => o.setName('days').setDescription('How many days (0 = lifetime)').setMinValue(0).setMaxValue(3650).setRequired(true);

add(new SlashCommandBuilder().setName('premium').setDescription('Premium status, plans and redeeming')
  .addSubcommand((s) => s.setName('status').setDescription('Check this server\'s premium status'))
  .addSubcommand((s) => s.setName('plans').setDescription('See what Premium unlocks'))
  .addSubcommand((s) => s.setName('redeem').setDescription('Activate Premium on this server with a code')
    .addStringOption((o) => o.setName('code').setDescription('Your premium code').setRequired(true)))
  .addSubcommand((s) => s.setName('grant').setDescription('Owner: give a server Premium').addStringOption(gid).addIntegerOption(days))
  .addSubcommand((s) => s.setName('revoke').setDescription('Owner: remove Premium from a server').addStringOption(gid))
  .addSubcommand((s) => s.setName('genkey').setDescription('Owner: generate redeem codes').addIntegerOption(days)
    .addIntegerOption((o) => o.setName('count').setDescription('How many codes (1-10)').setMinValue(1).setMaxValue(10)))
  .addSubcommand((s) => s.setName('list').setDescription('Owner: list premium servers')),
async (i) => {
  const sub = i.options.getSubcommand();
  try {
    if (['grant', 'revoke', 'genkey', 'list'].includes(sub) && !(await premium.isOwner(i.client, i.user.id)))
      return say(i, 'lock', 'Only the bot owner can use this.', true);

    if (sub === 'status') {
      const s = await premium.status(i.guildId);
      return say(i, 'crown', s.premium ? `**${i.guild.name}** has Premium${s.free ? ' (free mode)' : ` — expires ${exp(s.expiresAt)}`}.` : `**${i.guild.name}** doesn't have Premium. See \`/premium plans\`.`);
    }
    if (sub === 'plans') {
      const link = supportUrl();
      return send(i, panel({
        title: `${str('crown')} Premium`,
        lines: ['Activated per server.', '',
          `**Free**\n${str('check')} All music commands, playlists, favourites\n${str('check')} Bassboost, nightcore, vaporwave, 8D\n${str('check')} Queue up to 200 tracks\n${str('check')} Live web dashboard`, '',
          `**Premium**\n${str('crown')} 24/7 mode — never leaves the voice channel\n${str('crown')} Karaoke, tremolo, vibrato, low-pass, speed and pitch\n${str('crown')} Queue up to 1000 tracks`],
        footer: link ? `Get Premium: ${link}` : 'Ask the bot owner for a code, then use /premium redeem',
      }));
    }
    if (sub === 'redeem') {
      if (!(await needManager(i))) return;
      const r = await premium.redeem(i.options.getString('code'), i.guildId, i.user.id);
      return say(i, 'crown', `Premium activated for **${i.guild.name}** — expires ${exp(r.expiresAt)}. Enjoy! ${str('heart')}`);
    }
    if (sub === 'grant') {
      const id = i.options.getString('server_id').trim();
      if (!/^\d{15,25}$/.test(id)) return say(i, 'cross', 'That is not a valid server ID.', true);
      return say(i, 'crown', `Premium for \`${id}\` now expires ${exp(await premium.grant(id, i.options.getInteger('days'), i.user.id))}`, true);
    }
    if (sub === 'revoke') {
      const id = i.options.getString('server_id').trim();
      return say(i, 'trash', (await premium.revoke(id)) ? `Removed Premium from \`${id}\`` : `\`${id}\` had no Premium.`, true);
    }
    if (sub === 'genkey') {
      const d = i.options.getInteger('days');
      const codes = await premium.genCodes(i.options.getInteger('count') ?? 1, d, i.user.id);
      return say(i, 'crown', `Codes (${d ? `${d} days` : 'lifetime'} each):\n${codes.map((c) => `\`${c}\``).join('\n')}`, true);
    }
    const ls = await premium.list();
    return say(i, 'crown', ls.length ? ls.map((x) => `\`${x.guildId}\` — ${exp(x.expiresAt)}`).join('\n') : 'No premium servers yet.', true);
  } catch (e) { fail(i, e); }
}, { category: 'premium' });
