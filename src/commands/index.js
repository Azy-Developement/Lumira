// Loads every command module; the registry Map is what bot.js / prefix.js / deploy.js use.
const { commands } = require('./registry');
for (const f of ['music', 'filters', 'playlists', 'spotify', 'info', 'utility', 'setup', 'premium', 'owner']) require(`./${f}`);
module.exports = commands;
