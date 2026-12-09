const { SlashCommandBuilder } = require('discord.js');
const { add } = require('./registry');
const { playQuery, searchMenu } = require('./music');

const cat = { category: 'spotify' };
const q = (o) => o.setName('query').setDescription('Spotify link, or a song name').setRequired(true);
const isUrl = (s) => /^https?:\/\//i.test(s);

// Spotify needs the LavaSrc plugin on your Lavalink node; links and spsearch: queries are resolved there.
add(new SlashCommandBuilder().setName('spotify').setDescription('Play from Spotify (needs the LavaSrc plugin on your node)')
  .addSubcommand((s) => s.setName('play').setDescription('Play a Spotify track, album or playlist').addStringOption(q))
  .addSubcommand((s) => s.setName('search').setDescription('Search Spotify and pick a result').addStringOption(q)),
(i) => {
  const query = i.options.getString('query');
  const source = isUrl(query) ? undefined : 'spsearch';
  return i.options.getSubcommand() === 'play' ? playQuery(i, query, { source }) : searchMenu(i, query, source);
}, cat);
