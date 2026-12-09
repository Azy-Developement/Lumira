const { SlashCommandBuilder } = require('discord.js');
const { EQList } = require('lavalink-client');
const { add, guard, needPremium } = require('./registry');
const { say } = require('../ui');
const playback = require('../playback');

const cat = { category: 'filters' };
const pm = (premium) => (premium ? ' (Premium)' : '');

function toggle(name, label, method, flag, premium = false) {
  add(new SlashCommandBuilder().setName(name).setDescription(`Toggle the ${label} filter${pm(premium)}`), async (i) => {
    const p = await guard(i); if (!p) return;
    if (premium && !(await needPremium(i, `${label} filter`))) return;
    await p.filterManager[method]();
    say(i, 'eq', `${label}: **${p.filterManager.filters?.[flag] ? 'On' : 'Off'}**`);
  }, { ...cat, premium });
}
toggle('nightcore', 'Nightcore', 'toggleNightcore', 'nightcore');
toggle('vaporwave', 'Vaporwave', 'toggleVaporwave', 'vaporwave');
toggle('8d', '8D', 'toggleRotation', 'rotating');
toggle('karaoke', 'Karaoke', 'toggleKaraoke', 'karaoke', true);
toggle('tremolo', 'Tremolo', 'toggleTremolo', 'tremolo', true);
toggle('vibrato', 'Vibrato', 'toggleVibrato', 'vibrato', true);
toggle('lowpass', 'Low-pass', 'toggleLowPass', 'lowPass', true);

add(new SlashCommandBuilder().setName('bassboost').setDescription('Boost the bass')
  .addStringOption((o) => o.setName('level').setDescription('How strong').setRequired(true)
    .addChoices({ name: 'Off', value: 'off' }, { name: 'Low', value: 'low' }, { name: 'Medium', value: 'medium' }, { name: 'High', value: 'high' })), async (i) => {
  const p = await guard(i); if (!p) return;
  const lvl = i.options.getString('level');
  if (lvl === 'off') await p.filterManager.clearEQ();
  else await p.filterManager.setEQ({ low: EQList.BassboostLow, medium: EQList.BassboostMedium, high: EQList.BassboostHigh }[lvl]);
  say(i, 'eq', `Bassboost: **${lvl}**`);
}, cat);

const timescale = (name, label, method) => add(new SlashCommandBuilder().setName(name).setDescription(`Change the ${label} (0.5-2.0) (Premium)`)
  .addNumberOption((o) => o.setName('value').setDescription('1.0 is normal').setMinValue(0.5).setMaxValue(2).setRequired(true)), async (i) => {
  const p = await guard(i); if (!p) return;
  if (!(await needPremium(i, `${label} control`))) return;
  const v = i.options.getNumber('value');
  await p.filterManager[method](v);
  say(i, 'eq', `${label}: **${v}x**`);
}, { ...cat, premium: true });
timescale('speed', 'Speed', 'setSpeed');
timescale('pitch', 'Pitch', 'setPitch');

add(new SlashCommandBuilder().setName('clearfilters').setDescription('Remove every audio filter'), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.filterManager.resetFilters(); p.set('filter', 'off');
  say(i, 'check', 'All filters cleared');
}, cat);

add(new SlashCommandBuilder().setName('filter').setDescription('Apply a single preset filter (replaces the others)')
  .addStringOption((o) => o.setName('type').setDescription('Preset').setRequired(true).addChoices(
    { name: 'Off (reset)', value: 'off' }, { name: 'Bassboost', value: 'bass' }, { name: 'Nightcore', value: 'nightcore' },
    { name: 'Vaporwave', value: 'vapor' }, { name: '8D', value: '8d' })), async (i) => {
  const p = await guard(i); if (!p) return;
  const t = i.options.getString('type');
  await playback.applyFilter(p, t);
  say(i, 'eq', `Filter: **${t === 'off' ? 'Off' : t}**`);
}, cat);
