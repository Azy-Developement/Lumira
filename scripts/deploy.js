// Slash commands register: npm run deploy
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('../src/commands');

const rest = new REST().setToken(process.env.TOKEN);
rest
  .put(Routes.applicationCommands(process.env.CLIENT_ID), { body: [...commands.values()].map((c) => c.data.toJSON()) })
  .then(() => console.log(`✔ ${commands.size} commands deployed`))
  .catch(console.error);
