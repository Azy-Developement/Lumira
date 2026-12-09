// Registers the slash commands globally every time the bot starts (no manual `npm run deploy` needed).
const { REST, Routes } = require('discord.js');

module.exports = async function deployGlobal() {
  if (process.env.AUTO_DEPLOY === 'false') return;
  if (!process.env.TOKEN || !process.env.CLIENT_ID) return console.warn('[Deploy] TOKEN / CLIENT_ID missing, skipped');
  const commands = require('./commands');
  const body = [...commands.values()].map((c) => c.data.toJSON());
  await new REST().setToken(process.env.TOKEN).put(Routes.applicationCommands(process.env.CLIENT_ID), { body });
  console.log(`[Deploy] ${body.length} global slash commands registered (can take a few minutes to show up everywhere)`);
};
