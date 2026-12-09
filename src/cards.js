const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');
const { fmt } = require('./util');

// Optional: drop .ttf files into assets/fonts/ (e.g. Poppins-Bold.ttf, Poppins-Regular.ttf)
const fontDir = path.join(__dirname, '../assets/fonts');
for (const f of fs.readdirSync(fontDir).filter((f) => /\.(ttf|otf)$/i.test(f)))
  GlobalFonts.registerFromPath(path.join(fontDir, f), path.basename(f).split(/[-.]/)[0]);
const FONT = '"Poppins", "Segoe UI", "Noto Sans", "DejaVu Sans", Arial, sans-serif';

const C = { purple: '#7c5cd6', light: '#a68bf5', dark: '#3b2a78', soft: '#6b5aa8', white: '#ffffff', glass: 'rgba(255,255,255,0.72)' };

// ---------- helpers ----------
const cache = new Map();
async function icon(name) {
  if (!cache.has(name)) {
    let img = null;
    try { img = await loadImage(path.join(__dirname, `../assets/emojis/${name}.png`)); } catch {}
    cache.set(name, img);
  }
  return cache.get(name);
}
async function art(url) { try { return url ? await loadImage(url) : null; } catch { return null; } }
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function fit(ctx, text, maxW) {
  text = String(text);
  if (ctx.measureText(text).width <= maxW) return text;
  while (text.length > 1 && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text + '…';
}
function wrap(ctx, text, maxW, maxLines = 2) {
  const lines = []; let line = '';
  for (const w of String(text).split(' ')) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = fit(ctx, lines[maxLines - 1] + '…', maxW); }
  return lines.map((l) => fit(ctx, l, maxW));
}
function shadowed(ctx, fn, blur = 24, oy = 8, color = 'rgba(70,40,150,0.28)') {
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetY = oy; fn(); ctx.restore();
}
function pill(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; rr(ctx, x, y, w, h, h / 2); ctx.fill(); }
function sparkle(ctx, x, y, r, a = 0.9) {
  ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const rad = i % 2 ? r * 0.28 : r, ang = (i * Math.PI) / 4; ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad); }
  ctx.closePath(); ctx.fill();
}
/** Pastel lavender background; optional blurred artwork */
async function background(ctx, W, H, artImg = null) {
  ctx.save(); rr(ctx, 0, 0, W, H, 40); ctx.clip();
  if (artImg) {
    const tiny = createCanvas(32, 32); tiny.getContext('2d').drawImage(artImg, 0, 0, 32, 32);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tiny, -40, -40, W + 80, H + 80);
  }
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, artImg ? 'rgba(240,235,255,0.86)' : '#efe9ff'); g.addColorStop(1, artImg ? 'rgba(212,200,250,0.9)' : '#d3c7fa');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(W - 30, 10, 170, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(124,92,214,0.13)'; ctx.beginPath(); ctx.arc(20, H + 20, 150, 0, 7); ctx.fill();
  for (let i = 0; i < 12; i++) sparkle(ctx, (i * 211 + 60) % W, (i * 97 + 30) % H, 6 + (i % 3) * 3, 0.85);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 6; rr(ctx, 3, 3, W - 6, H - 6, 38); ctx.stroke();
}
async function chip(ctx, x, y, ic, text, w) {
  pill(ctx, x, y, w, 40, C.glass);
  const im = await icon(ic); if (im) ctx.drawImage(im, x + 5, y + 3, 34, 34);
  ctx.fillStyle = C.dark; ctx.font = `600 17px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(fit(ctx, text, w - 52), x + 46, y + 21);
}
const out = (c) => c.toBuffer('image/png');

// ---------- NOW PLAYING ----------
/** info = cardInfo(track); st = { position, paused, volume, loop, queueSize } */
async function nowPlayingCard(info, st = {}) {
  const W = 1000, H = 360, canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  const img = await art(info.thumbnail);
  await background(ctx, W, H, img);

  // artwork (sticker)
  shadowed(ctx, () => { ctx.fillStyle = '#fff'; rr(ctx, 30, 30, 300, 300, 46); ctx.fill(); });
  ctx.save(); rr(ctx, 40, 40, 280, 280, 38); ctx.clip();
  if (img) ctx.drawImage(img, 40, 40, 280, 280);
  else { ctx.fillStyle = C.purple; ctx.fillRect(40, 40, 280, 280); const n = await icon('note'); if (n) ctx.drawImage(n, 90, 90, 180, 180); }
  ctx.restore();
  const badge = await icon(st.paused ? 'pause' : 'play'); if (badge) shadowed(ctx, () => ctx.drawImage(badge, 245, 245, 100, 100), 14, 4);

  const X = 372, RIGHT = W - 44, BW = RIGHT - X;
  // top chips
  const label = st.paused ? 'PAUSED' : 'NOW PLAYING';
  pill(ctx, X, 34, 214, 42, C.purple);
  const ni = await icon('note'); if (ni) ctx.drawImage(ni, X + 5, 36, 38, 38);
  ctx.fillStyle = '#fff'; ctx.font = `700 18px ${FONT}`; ctx.textBaseline = 'middle'; ctx.fillText(label, X + 52, 56);
  await chip(ctx, X + 228, 36, 'star', info.source, 170);

  // mascot
  const m = await icon('mascot'); if (m) shadowed(ctx, () => ctx.drawImage(m, W - 176, 10, 150, 150), 14, 4);

  // title / author
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = C.dark; ctx.font = `700 38px ${FONT}`;
  const lines = wrap(ctx, info.title, BW - 150, 2);
  lines.forEach((l, i) => ctx.fillText(l, X, 130 + i * 46));
  ctx.fillStyle = C.soft; ctx.font = `500 23px ${FONT}`;
  ctx.fillText(fit(ctx, info.author, BW), X, 130 + lines.length * 46 + 2);

  // progress
  const by = 238, pos = st.position ?? 0, pct = info.duration ? Math.min(1, pos / info.duration) : 0;
  ctx.fillStyle = 'rgba(124,92,214,0.22)'; rr(ctx, X, by, BW, 16, 8); ctx.fill();
  if (info.duration) {
    const g = ctx.createLinearGradient(X, 0, X + BW, 0); g.addColorStop(0, C.light); g.addColorStop(1, C.purple);
    ctx.fillStyle = g; rr(ctx, X, by, Math.max(16, BW * pct), 16, 8); ctx.fill();
    shadowed(ctx, () => { ctx.fillStyle = '#fff'; ctx.strokeStyle = C.purple; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(X + 8 + (BW - 16) * pct, by + 8, 13, 0, 7); ctx.fill(); ctx.stroke(); }, 8, 2);
  }
  ctx.fillStyle = C.dark; ctx.font = `600 18px ${FONT}`; ctx.fillText(fmt(pos), X, by + 44);
  ctx.textAlign = 'right'; ctx.fillText(info.stream ? 'LIVE' : fmt(info.duration), RIGHT, by + 44); ctx.textAlign = 'left';

  // bottom chips
  const cy = 292;
  await chip(ctx, X, cy, st.volume === 0 ? 'mute' : 'volup', `${st.volume ?? 80}%`, 118);
  await chip(ctx, X + 130, cy, 'loop', st.loop === 'off' ? 'Loop off' : `Loop ${st.loop ?? 'off'}`, 150);
  await chip(ctx, X + 292, cy, 'queue', `${st.queueSize ?? 0} in queue`, 168);
  await chip(ctx, X + 472, cy, 'heart', info.requester, BW - 472);
  return out(canvas);
}

async function vcPanelCard() {
  const colW = 450, rowH = 100, W = 1000, H = 170 + 5 * rowH + 100;
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  await background(ctx, W, H);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = C.dark; ctx.font = `700 52px ${FONT}`; ctx.fillText('Custom VC Panel', 48, 86);
  ctx.fillStyle = C.soft; ctx.font = `500 23px ${FONT}`; ctx.fillText('What every button does, at a glance', 50, 126);
  const m = await icon('mascot'); if (m) shadowed(ctx, () => ctx.drawImage(m, W - 200, 12, 160, 160), 14, 4);
  for (let i = 0; i < VC.length; i++) {
    const [ic, t, d] = VC[i];
    const x = 36 + (i % 2) * (colW + 40), y = 166 + Math.floor(i / 2) * rowH;
    shadowed(ctx, () => { ctx.fillStyle = C.glass; rr(ctx, x, y, colW, rowH - 14, 26); ctx.fill(); }, 12, 4, 'rgba(70,40,150,0.16)');
    const im = await icon(ic); if (im) ctx.drawImage(im, x + 12, y + 6, 70, 70);
    ctx.fillStyle = C.dark; ctx.font = `700 25px ${FONT}`; ctx.fillText(t, x + 98, y + 36);
    ctx.fillStyle = C.soft; ctx.font = `500 16px ${FONT}`;
    wrap(ctx, d, colW - 116, 2).forEach((l, k) => ctx.fillText(l, x + 98, y + 60 + k * 19));
  }
  pill(ctx, 36, H - 86, W - 72, 58, 'rgba(124,92,214,0.2)');
  ctx.fillStyle = C.dark; ctx.font = `700 19px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('1) Join the "Join to Create" VC  •  2) Your own VC appears  •  3) Only the owner can use the buttons', W / 2, H - 57);
  return out(canvas);
}


// ---------- HELP BANNER ----------
let bannerBuf = null;
async function bannerCard(name = 'Lumira') {
  if (bannerBuf) return bannerBuf;
  const W = 1200, H = 130, canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  rr(ctx, 0, 0, W, H, 65); ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#120a24'); g.addColorStop(0.5, '#3a1763'); g.addColorStop(1, '#120a24');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) sparkle(ctx, (i * 197) % W, 10 + ((i * 53) % (H - 20)), 2 + (i % 4), 0.25 + (i % 5) * 0.12);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 54px ${FONT}`;
  ctx.fillStyle = '#ffffff'; ctx.fillText(`${name.toUpperCase()}  •  PREMIUM MUSIC`, W / 2, H / 2 - 8);
  ctx.font = `500 22px ${FONT}`; ctx.fillStyle = '#d8c7ff'; ctx.fillText('Slash + prefix commands  •  24/7  •  Live dashboard', W / 2, H / 2 + 38);
  bannerBuf = out(canvas);
  return bannerBuf;
}

// ---------- QUEUE ----------
async function queueCard(current, tracks, total, totalMs) {
  const rows = tracks.slice(0, 8), rowH = 78, W = 900, H = 250 + Math.max(1, rows.length) * rowH + 30;
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  await background(ctx, W, H);
  const imgs = await Promise.all([current, ...rows].map((t) => art(t.thumbnail)));
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const qi = await icon('queue'); if (qi) ctx.drawImage(qi, 36, 24, 80, 80);
  ctx.fillStyle = C.dark; ctx.font = `700 46px ${FONT}`; ctx.fillText('Queue', 130, 76);
  ctx.fillStyle = C.soft; ctx.font = `500 20px ${FONT}`; ctx.fillText(`${total} songs • ${fmt(totalMs)} total`, 132, 104);
  const m = await icon('mascot'); if (m) shadowed(ctx, () => ctx.drawImage(m, W - 150, 8, 120, 120), 12, 4);

  // now playing row
  shadowed(ctx, () => { ctx.fillStyle = C.purple; rr(ctx, 30, 126, W - 60, 100, 28); ctx.fill(); }, 14, 6);
  ctx.save(); rr(ctx, 44, 138, 76, 76, 18); ctx.clip();
  if (imgs[0]) ctx.drawImage(imgs[0], 44, 138, 76, 76); else { ctx.fillStyle = C.light; ctx.fillRect(44, 138, 76, 76); } ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = `700 15px ${FONT}`; ctx.fillText('NOW PLAYING', 138, 160);
  ctx.font = `700 25px ${FONT}`; ctx.fillText(fit(ctx, current.title, W - 330), 138, 192);
  ctx.font = `500 17px ${FONT}`; ctx.fillText(fit(ctx, current.author, W - 330), 138, 214);
  ctx.textAlign = 'right'; ctx.font = `700 20px ${FONT}`; ctx.fillText(current.stream ? 'LIVE' : fmt(current.duration), W - 52, 182); ctx.textAlign = 'left';

  if (!rows.length) { ctx.fillStyle = C.soft; ctx.font = `500 21px ${FONT}`; ctx.fillText('The queue is empty — add more songs with /play', 40, 290); }
  rows.forEach((t, i) => {
    const y = 244 + i * rowH;
    ctx.fillStyle = C.glass; rr(ctx, 30, y, W - 60, rowH - 10, 22); ctx.fill();
    ctx.fillStyle = C.light; ctx.beginPath(); ctx.arc(66, y + (rowH - 10) / 2, 20, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 19px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), 66, y + (rowH - 10) / 2 + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.save(); rr(ctx, 100, y + 7, 54, 54, 14); ctx.clip();
    if (imgs[i + 1]) ctx.drawImage(imgs[i + 1], 100, y + 7, 54, 54); else { ctx.fillStyle = C.light; ctx.fillRect(100, y + 7, 54, 54); } ctx.restore();
    ctx.fillStyle = C.dark; ctx.font = `700 20px ${FONT}`; ctx.fillText(fit(ctx, t.title, W - 330), 170, y + 31);
    ctx.fillStyle = C.soft; ctx.font = `500 15px ${FONT}`; ctx.fillText(fit(ctx, t.author, W - 330), 170, y + 52);
    ctx.fillStyle = C.dark; ctx.textAlign = 'right'; ctx.font = `600 18px ${FONT}`; ctx.fillText(t.stream ? 'LIVE' : fmt(t.duration), W - 52, y + 40); ctx.textAlign = 'left';
  });
  if (total > rows.length) { ctx.fillStyle = C.soft; ctx.font = `600 18px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(`+ ${total - rows.length} aur songs`, W / 2, H - 14); }
  return out(canvas);
}

module.exports = { nowPlayingCard, vcPanelCard, queueCard, bannerCard };
