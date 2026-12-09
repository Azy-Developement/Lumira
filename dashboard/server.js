const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const { Server } = require('socket.io');
const { Bridge } = require('./bridge');
const db = require('../src/db');

async function start(manager) {
  const need = ['CLIENT_ID', 'CLIENT_SECRET', 'MONGODB_URI', 'SESSION_SECRET', 'DASHBOARD_URL'].filter((k) => !process.env[k]);
  if (need.length) return console.warn(`[Dashboard] disabled — missing env: ${need.join(', ')}`);

  const base = process.env.DASHBOARD_URL.replace(/\/+$/, '');
  const cfg = {
    clientId: process.env.CLIENT_ID, clientSecret: process.env.CLIENT_SECRET, redirectUri: `${base}/auth/callback`,
    botName: process.env.BOT_NAME || 'Lumira',
  };
  const secure = base.startsWith('https://');
  await db.connect(); // manager process needs its own connection (settings + playlists)

  const bridge = new Bridge(manager);
  const app = express();
  // HTTPS sites almost always sit behind a proxy; without this the secure session cookie is never set and login fails with "state"
  if (process.env.TRUST_PROXY || secure) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: {
    'img-src': ["'self'", 'data:', 'https:'], 'connect-src': ["'self'", 'ws:', 'wss:'],
    'style-src': ["'self'", "'unsafe-inline'"], 'upgrade-insecure-requests': null,
  } } }));

  const sessionMw = session({
    name: 'lumira.sid', secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI, collectionName: 'dashboard_sessions', ttl: 7 * 86400 }),
    cookie: { httpOnly: true, sameSite: 'lax', secure, maxAge: 7 * 86400 * 1000 },
  });
  app.use(sessionMw);

  // state-changing requests must come from our own origin
  app.use('/api', (req, res, next) => {
    const o = req.get('origin');
    if (req.method !== 'GET' && o && o !== new URL(base).origin) return res.status(403).json({ error: 'Bad origin.' });
    next();
  });

  app.use('/auth', require('express-rate-limit')({ windowMs: 60_000, limit: 30 }), require('./auth')(cfg));
  app.use('/api', require('./api')(cfg, bridge));
  app.use('/assets', express.static(path.join(__dirname, '../assets'), { maxAge: '7d' }));
  app.use(express.static(path.join(__dirname, 'public')));

  // ---- realtime ----
  const server = http.createServer(app);
  const io = new Server(server);
  io.engine.use(sessionMw);
  io.on('connection', (socket) => {
    const user = socket.request.session?.user;
    if (!user) return socket.disconnect(true);
    const leave = () => { if (socket.data.room) socket.leave(socket.data.room); socket.data.room = null; };
    socket.on('watch', async (gid, ack) => {
      try {
        if (!/^\d{15,25}$/.test(gid)) throw new Error('bad id');
        const access = await bridge.access(gid, user.id);
        if (!access.inGuild) return ack?.({ ok: false });
        leave();
        socket.data.room = `g:${gid}`;
        socket.join(socket.data.room);
        ack?.({ ok: true, state: await bridge.call(gid, 'state', gid) });
      } catch { ack?.({ ok: false }); }
    });
    socket.on('unwatch', leave);
  });
  bridge.on('state', (gid, state) => io.to(`g:${gid}`).emit('state', state));

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log(`[Dashboard] ${base} (port ${port})`));
}
module.exports = { start };
