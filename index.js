// Sharding manager — start this file: npm start
require('dotenv').config();
const { ShardingManager } = require('discord.js');

const manager = new ShardingManager(require('path').join(__dirname, 'bot.js'), {
  token: process.env.TOKEN,
  totalShards: 'auto', // Discord decides how many shards are needed
  respawn: true,
});

manager.on('shardCreate', (shard) => {
  console.log(`[Shard ${shard.id}] launched`);
  shard.on('ready', () => console.log(`[Shard ${shard.id}] ready`));
  shard.on('death', () => console.log(`[Shard ${shard.id}] died, respawning...`));
  shard.on('error', (e) => console.error(`[Shard ${shard.id}]`, e));
});

(async () => {
  // 1) emojis first (shards read data/emojis.json when they boot), 2) slash commands, 3) shards
  await require('./src/emojiDeploy')().catch((e) => console.error('[Emojis] failed:', e.message));
  require('./src/deploy')().catch((e) => console.error('[Deploy] failed:', e.message));
  manager.spawn().catch(console.error);
})();

// Web dashboard lives in the manager process and talks to the shards over IPC
require('./dashboard/server').start(manager).catch((e) => console.error('[Dashboard] failed to start:', e));
