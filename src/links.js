const { PermissionsBitField } = require('discord.js');
const PERMS = new PermissionsBitField(['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'Connect', 'Speak', 'ManageChannels', 'MoveMembers']).bitfield;

exports.inviteUrl = (clientId) => `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=${PERMS}&scope=bot%20applications.commands`;
exports.supportUrl = () => process.env.SUPPORT_URL || null;
