// Manual run: npm run emojis (the bot also does this automatically on every start)
// Uploads every PNG in assets/emojis as an Application Emoji
// and saves their IDs to data/emojis.json.
require('dotenv').config();
const { Client, GatewayIntentBits } = require('discord.js');
const fs = require('fs');
const path = require('path');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  const dir = path.join(__dirname, '../assets/emojis');
  const existing = await client.application.emojis.fetch();
  const out = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.png'))) {
    const name = path.basename(f, '.png');
    let e = existing.find((x) => x.name === name);
    if (!e) e = await client.application.emojis.create({ attachment: path.join(dir, f), name });
    out[name] = { id: e.id };
    console.log('✔', name, e.id);
  }
  fs.mkdirSync(path.join(__dirname, '../data'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '../data/emojis.json'), JSON.stringify(out, null, 2));
  console.log('Done! data/emojis.json written.');
  process.exit(0);
});
client.login(process.env.TOKEN);
