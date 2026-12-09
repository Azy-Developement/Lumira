const API = 'https://discord.com/api/v10';

async function call(path, opts = {}) {
  const r = await fetch(`${API}${path}`, opts);
  if (!r.ok) { const e = new Error(`Discord API ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}
const bearer = (t) => ({ headers: { Authorization: `Bearer ${t}` } });

exports.exchange = (cfg, code) => call('/oauth2/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri,
  }),
});
exports.me = (t) => call('/users/@me', bearer(t));
exports.guilds = (t) => call('/users/@me/guilds', bearer(t));

const ADMIN = 0x8n, MANAGE_GUILD = 0x20n;
exports.slimUser = (u) => ({
  id: u.id, username: u.username, name: u.global_name || u.username,
  avatar: u.avatar
    ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`,
});
exports.slimGuilds = (list) => list.map((g) => ({
  id: g.id, name: g.name, icon: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null,
  manage: !!g.owner || (BigInt(g.permissions) & (ADMIN | MANAGE_GUILD)) !== 0n,
}));
