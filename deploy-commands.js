require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const names = fs.readdirSync(path.join(__dirname, 'templates'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace('.json', ''));

const tplOption = (o) =>
  o.setName('template').setDescription('Pilih template').setRequired(true)
    .addChoices(...names.map((n) => ({ name: n, value: n })));

const commands = [
  new SlashCommandBuilder().setName('templates').setDescription('Lihat daftar template'),
  new SlashCommandBuilder().setName('preview')
    .setDescription('Lihat isi template tanpa membuat apa pun')
    .addStringOption(tplOption),
  new SlashCommandBuilder().setName('setup')
    .setDescription('Buat role, kategori & channel dari template')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addStringOption(tplOption)
    .addStringOption((o) => o.setName('hanya')
      .setDescription('Opsional: hanya kategori yg namanya mengandung kata ini (pisah koma), mis: welcome,notify')),
  new SlashCommandBuilder().setName('undo-setup')
    .setDescription('Hapus semua channel & role yang dibuat bot ini')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addBooleanOption((o) => o.setName('yakin').setDescription('Set true untuk konfirmasi').setRequired(true)),
].map((c) => c.toJSON());

const rest = new REST().setToken(process.env.DISCORD_TOKEN);
const { CLIENT_ID, GUILD_ID } = process.env;

(async () => {
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
    : Routes.applicationCommands(CLIENT_ID);
  await rest.put(route, { body: commands });
  console.log(`✅ ${commands.length} command terdaftar ${GUILD_ID ? '(server testing)' : '(global)'}`);
})().catch(console.error);
