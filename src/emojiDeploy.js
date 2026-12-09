// Uploads every PNG in assets/emojis as an Application Emoji on startup and writes data/emojis.json.
// Runs before the shards spawn, so they always see fresh IDs. Disable with AUTO_EMOJIS=false.
const fs = require('fs');
const path = require('path');
const { REST } = require('discord.js');

module.exports = async function deployEmojis() {
  if (process.env.AUTO_EMOJIS === 'false') return;
  const { TOKEN, CLIENT_ID } = process.env;
  if (!TOKEN || !CLIENT_ID) return console.warn('[Emojis] TOKEN / CLIENT_ID missing, skipped');
  const rest = new REST().setToken(TOKEN);
  const dir = path.join(__dirname, '../assets/emojis');
  const res = await rest.get(`/applications/${CLIENT_ID}/emojis`);
  const existing = new Map((res.items ?? []).map((e) => [e.name, e.id]));
  const out = {};
  let created = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.png'))) {
    const name = path.basename(f, '.png');
    let id = existing.get(name);
    if (!id) {
      const image = `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
      id = (await rest.post(`/applications/${CLIENT_ID}/emojis`, { body: { name, image } })).id;
      created++;
    }
    out[name] = { id };
  }
  const file = path.join(__dirname, '../data/emojis.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`[Emojis] ${Object.keys(out).length} ready (${created} newly uploaded)`);
};
