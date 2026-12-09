// Runs inside every shard (index.js spawns it)
require('dotenv').config();
const { Client, GatewayIntentBits: I, MessageFlags } = require('discord.js');
const commands = require('./src/commands');
const { createManager } = require('./src/lavalink');
const music = require('./src/music');
const vc = require('./src/vc');
const db = require('./src/db');
const prefix = require('./src/prefix');
const botstate = require('./src/botstate');
const ui = require('./src/ui');

db.connect(); // retries in the background, never blocks the bot

function boot(withContent) {
  const intents = [I.Guilds, I.GuildVoiceStates, I.GuildMessages];
  if (withContent) intents.push(I.MessageContent); // privileged: needed for plain-prefix commands
  const client = new Client({ intents });
  createManager(client);
  client.dash = require('./src/dashApi')(client);
  music.register(client);

  client.once('ready', async () => {
    await client.lavalink.init({ id: client.user.id, username: client.user.username });
    client.dash.start();
    client.user.setActivity((await botstate.status()) ?? `/help • ${process.env.PREFIX || '!'}help`);
    console.log(`[Shard ${client.shard?.ids?.[0] ?? 0}] ${client.user.tag} online — ${client.guilds.cache.size} servers${withContent ? '' : ' (prefix via @mention only)'}`);
  });

  client.on('messageCreate', (m) => prefix.handle(m).catch(console.error));

  client.on('guildCreate', async (g) => { if (await botstate.isGuildBanned(g.id)) g.leave().catch(() => {}); });

  client.on('interactionCreate', async (i) => {
    try {
      // maintenance mode / blacklist (owners always pass)
      const block = i.user && !i.isAutocomplete?.() ? await botstate.gate(client, i.user.id, i.guildId) : null;
      if (block) return await i.reply(ui.blockPayload(block));
      if (i.isChatInputCommand()) return await commands.get(i.commandName)?.run(i);
      const id = i.customId ?? '';
      if (i.isButton()) {
        if (id.startsWith('mp_')) return await music.button(i);
        if (id.startsWith('vc_')) return await vc.button(i);
        if (id.startsWith('help:')) return await require('./src/help').interaction(i);
      } else if (i.isStringSelectMenu()) {
        if (id.startsWith('help:')) return await require('./src/help').interaction(i);
        if (id.startsWith('sr:')) return await music.searchSelect(i);
      } else if (i.isModalSubmit() && id.startsWith('vc_')) return await vc.modalSubmit(i);
      else if (i.isUserSelectMenu() && id.startsWith('vc_')) return await vc.select(i);
    } catch (e) {
      console.error(e);
      const msg = ui.eph('cross', 'Something went wrong, please try again.');
      if (i.deferred || i.replied) i.followUp(msg).catch(() => {}); else i.reply(msg).catch(() => {});
    }
  });

  client.on('voiceStateUpdate', (o, n) => vc.voiceUpdate(o, n).catch(console.error));

  client.login(process.env.TOKEN).catch((e) => {
    if (withContent && (e.code === 'DisallowedIntents' || /intent/i.test(e.message))) {
      console.warn('[Bot] Message Content intent is OFF in the Developer Portal -> prefix commands only work via @mention. Enable it under Bot -> Privileged Gateway Intents for plain "!play".');
      client.destroy();
      return boot(false);
    }
    console.error('[Bot] login failed:', e.message);
    process.exit(1);
  });
}
boot(true);
