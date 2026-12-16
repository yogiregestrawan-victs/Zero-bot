require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client, GatewayIntentBits, ChannelType, PermissionFlagsBits: P, Events, MessageFlags,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');

const { readState, writeState, guildState, updateGuildState } = require('./utils/state');

// Bot jalan tanpa pengawasan: jangan sampai satu error kecil mematikan proses
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
const { startFeedSchedulers } = require('./modules/feeds');
const { registerTempVoice } = require('./modules/tempVoice');
const { postTicketPanel, registerTickets } = require('./modules/tickets');
const { registerCommunity } = require('./modules/community');

const TEMPLATE_DIR = path.join(__dirname, 'templates');
const EPHEMERAL = MessageFlags.Ephemeral;

/* ---------- helpers: template ---------- */
const listTemplates = () =>
  fs.readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
const loadTemplate = (name) => {
  if (!listTemplates().includes(name)) throw new Error('Template tidak ditemukan');
  return JSON.parse(fs.readFileSync(path.join(TEMPLATE_DIR, `${name}.json`), 'utf8'));
};

/* ---------- channel building ---------- */
const TYPES = {
  text: ChannelType.GuildText,
  announcement: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum,
  voice: ChannelType.GuildVoice,
  stage: ChannelType.GuildStageVoice,
};
const FALLBACK = { announcement: 'text', forum: 'text', stage: 'voice' };
const HAS_TOPIC = new Set(['text', 'announcement', 'forum']);
const norm = (n) => n.toLowerCase().replace(/\s+/g, '-');

function buildOverwrites(guild, spec, roleMap) {
  const ow = [];
  const everyone = guild.roles.everyone.id;
  if (spec.private?.length) {
    ow.push({ id: everyone, deny: [P.ViewChannel] });
    for (const n of spec.private) {
      const r = roleMap.get(n);
      if (r) ow.push({ id: r.id, allow: [P.ViewChannel, P.SendMessages, P.Connect, P.Speak] });
    }
  } else if (spec.readonly) {
    ow.push({ id: everyone, deny: [P.SendMessages] });
  } else if (spec.locked) {
    ow.push({ id: everyone, deny: [P.Connect] });
  }
  return ow;
}

async function createChannel(guild, opts, type) {
  try {
    return { ch: await guild.channels.create({ ...opts, type: TYPES[type] }), type };
  } catch (e) {
    const fb = FALLBACK[type];
    if (!fb) throw e;
    const { topic, ...rest } = opts;
    return { ch: await guild.channels.create({ ...rest, ...(topic ? { topic } : {}), type: TYPES[fb] }), type: fb, fellBack: true };
  }
}

async function postRoleMenu(channel, roles, text) {
  const embed = new EmbedBuilder()
    .setTitle('✨ Pilih Role')
    .setDescription((text || 'Klik tombol untuk mengambil / melepas role.').slice(0, 4000))
    .setColor(0x5865f2);
  const rows = [];
  for (let i = 0; i < Math.min(roles.length, 25); i += 5) {
    rows.push(new ActionRowBuilder().addComponents(
      roles.slice(i, i + 5).map((r) =>
        new ButtonBuilder().setCustomId(`role:${r.id}`).setLabel(r.name).setStyle(ButtonStyle.Secondary)),
    ));
  }
  await channel.send({ embeds: [embed], components: rows });
}

async function postGuide(channel, all) {
  const embeds = [];
  for (const { cat, items } of all) {
    if (cat.private) continue;
    const lines = items
      .filter(({ c }) => c.desc)
      .map(({ c, ch }) => `${['voice', 'stage'].includes(c.type) ? '🔊 ' : ''}<#${ch.id}>\n└ ${c.desc}`);
    if (!cat.about && !lines.length) continue;
    embeds.push(
      new EmbedBuilder().setColor(0x5865f2).setTitle(cat.title ?? cat.name)
        .setDescription(((cat.about ? `*${cat.about}*\n\n` : '') + lines.join('\n\n')).slice(0, 4000)),
    );
  }
  for (let i = 0; i < embeds.length; i += 3) await channel.send({ embeds: embeds.slice(i, i + 3) });
}

async function applyTemplate(guild, tpl, only) {
  const state = readState();
  const gs = guildState(state, guild.id);
  const notes = [];
  let nRoles = 0, nCats = 0, nChans = 0;

  try {
    // 1) roles
    const roleMap = new Map();
    for (const r of tpl.roles ?? []) {
      let role = guild.roles.cache.find((x) => x.name === r.name);
      if (!role) {
        role = await guild.roles.create({
          name: r.name, color: r.color, hoist: !!r.hoist, mentionable: !!r.mentionable,
          permissions: (r.permissions ?? []).map((p) => P[p]).filter(Boolean),
          reason: 'ciel-lite setup',
        });
        gs.roles.push(role.id); nRoles++;
      }
      roleMap.set(r.name, role);
      if (r.self && !gs.selfRoles.includes(role.id)) gs.selfRoles.push(role.id);
    }
    if (tpl.autoRole && roleMap.get(tpl.autoRole)) gs.autoRole = roleMap.get(tpl.autoRole).id;

    // 2) categories & channels
    let cats = tpl.categories ?? [];
    if (only?.length) cats = cats.filter((c) => only.some((k) => c.name.toLowerCase().includes(k)));

    const all = [];
    const byKey = {};
    for (const cat of cats) {
      let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === cat.name);
      if (!category) {
        category = await guild.channels.create({
          name: cat.name, type: ChannelType.GuildCategory,
          permissionOverwrites: buildOverwrites(guild, cat, roleMap),
        });
        gs.channels.push(category.id); nCats++;
      }
      const items = [];
      for (const c of cat.channels ?? []) {
        const spec = { ...cat, ...c };
        let ch = null;
        let isNew = false;
        if (c.stat) {
          const known = gs.stats[c.stat];
          ch = (known && guild.channels.cache.get(known.id)) || null;
        } else {
          ch = guild.channels.cache.find((x) => x.parentId === category.id && norm(x.name) === norm(c.name)) || null;
        }
        if (!ch) {
          const type = c.type ?? 'text';
          const topic = c.topic ?? c.desc;
          const made = await createChannel(guild, {
            name: c.stat ? c.name.replace('{n}', '0') : c.name,
            parent: category.id,
            permissionOverwrites: buildOverwrites(guild, spec, roleMap),
            ...(topic && HAS_TOPIC.has(type) ? { topic } : {}),
          }, type);
          ch = made.ch; isNew = true;
          if (made.fellBack) notes.push(`⚠️ \`${c.name}\` dibuat sebagai ${made.type} (aktifkan Community di Server Settings untuk tipe ${type}).`);
          gs.channels.push(ch.id); nChans++;
          if (c.stat) gs.stats[c.stat] = { id: ch.id, prefix: c.name.split('{n}')[0] };
          if (c.purpose === 'welcome') gs.welcome = ch.id;
        }
        if (c.key) byKey[c.key] = ch;
        items.push({ c, ch, isNew });
      }
      all.push({ cat, items });
    }

    // 3) pesan panduan, role menu, dan panel tiket
    gs.keys = { ...(gs.keys ?? {}), ...Object.fromEntries(Object.entries(byKey).map(([k, v]) => [k, v.id])) };
    if (!only?.length) {
      const FEATURE_KEYS = {
        buat_ruangan: 'TempVoice', mod_log: 'Mod-log', bantuan_lapor: 'Tiket',
        film_bioskop: 'Feed film', gratisan: 'Feed game gratis', rilis_anime: 'Feed anime', saran_server: 'Auto-react saran',
      };
      const missing = Object.entries(FEATURE_KEYS).filter(([k]) => !gs.keys[k]).map(([, v]) => v);
      if (missing.length) notes.push(`ℹ️ Fitur ini tidak aktif karena template tidak punya channel-nya: ${missing.join(', ')}. Coba template \`komunitas-gemini\`.`);
    }
    const fill = (t = '') => t.replace(/\{(\w+)\}/g, (_, k) => (byKey[k] ? `<#${byKey[k].id}>` : k));
    const selfRoles = [...roleMap.values()].filter((r) => gs.selfRoles.includes(r.id));
    for (const { items } of all) {
      for (const { c, ch, isNew } of items) {
        if (!isNew) continue;
        try {
          if (c.roleMenu && ch.isTextBased() && selfRoles.length) await postRoleMenu(ch, selfRoles, fill(c.intro));
          else if (c.key === 'bantuan_lapor' && ch.isTextBased()) await postTicketPanel(ch, fill(c.intro));
          else if (c.intro && ch.isTextBased() && !ch.isVoiceBased()) await ch.send(fill(c.intro));
          if (c.guide && ch.isTextBased()) await postGuide(ch, all);
        } catch (e) {
          notes.push(`⚠️ Gagal mengirim panduan di \`${c.name}\`: ${e.message}`);
        }
      }
    }
  } finally {
    // Gabungkan hanya field milik setup ke state TERBARU, supaya tiket/TempVoice/feed yang
    // ditulis modul lain selama setup berjalan tidak tertimpa.
    updateGuildState(guild.id, (cur) => {
      for (const k of ['channels', 'roles', 'selfRoles', 'stats', 'welcome', 'autoRole', 'keys']) cur[k] = gs[k];
    });
  }

  await updateStats(guild);
  return { nRoles, nCats, nChans, notes };
}

/* ---------- stats channel ---------- */
async function updateStats(guild) {
  const gs = readState()[guild.id];
  if (!gs || !Object.keys(gs.stats ?? {}).length) return;
  const members = await guild.members.fetch().catch(() => null);
  if (!members) return;
  const bots = members.filter((m) => m.user.bot).size;
  const counts = { all: guild.memberCount, humans: guild.memberCount - bots, bots };
  for (const [key, { id, prefix }] of Object.entries(gs.stats)) {
    const ch = guild.channels.cache.get(id);
    const name = `${prefix}${counts[key]}`;
    if (ch && ch.name !== name) await ch.setName(name).catch(() => {});
  }
}

/* ---------- preview ---------- */
function renderTree(tpl) {
  const icon = { text: '#', announcement: '📣', forum: '🗂', voice: '🔊', stage: '🎙' };
  let out = `Role: ${(tpl.roles ?? []).map((r) => r.name).join(', ')}\n`;
  for (const cat of tpl.categories ?? []) {
    out += `\n▾ ${cat.name}${cat.private ? ' 🔒' : ''}\n`;
    for (const c of cat.channels ?? []) out += `   ${icon[c.type ?? 'text']} ${c.name}\n`;
  }
  return out;
}

/* ---------- bot ---------- */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
  ],
});

client.on(Events.Error, (err) => {
  console.error('Discord Client Error:', err);
});

// Daftarkan modul tambahan
registerTempVoice(client);
registerTickets(client);
registerCommunity(client);

client.once(Events.ClientReady, (c) => {
  console.log(`✅ Login sebagai ${c.user.tag}`);
  const tick = () => c.guilds.cache.forEach((g) => updateStats(g));
  tick();
  setInterval(tick, 10 * 60 * 1000);
  startFeedSchedulers(c);
});

client.on(Events.GuildMemberAdd, async (m) => {
  const gs = readState()[m.guild.id];
  if (!gs) return;
  if (gs.autoRole && !m.user.bot) m.roles.add(gs.autoRole).catch(() => {});
  const ch = gs.welcome && m.guild.channels.cache.get(gs.welcome);
  if (ch) {
    const k = gs.keys ?? {};
    const ref = (key, label) => (k[key] ? `<#${k[key]}>` : label);
    ch.send({
      embeds: [new EmbedBuilder().setColor(0x57f287)
        .setTitle('👋 Teman baru datang!')
        .setDescription(
          `Halo ${m}, selamat datang di **${m.guild.name}**! 🎉\n\n` +
          `1️⃣ Baca ${ref('aturan', 'aturan')}\n` +
          `2️⃣ Ambil role di ${ref('pilih_role', 'pilih-role')}\n` +
          `3️⃣ Lihat daftar ruangan di ${ref('peta_server', 'peta-server')}\n` +
          `4️⃣ Kenalan di ${ref('kenalan', 'kenalan')}`,
        )
        .setThumbnail(m.user.displayAvatarURL())],
    }).catch(() => {});
  }
});

client.on(Events.InteractionCreate, async (i) => {
  try {
    // tombol pilih role
    if (i.isButton() && i.customId.startsWith('role:')) {
      const id = i.customId.slice(5);
      const gs = guildState(readState(), i.guildId);
      if (!gs.selfRoles.includes(id)) {
        await i.reply({ content: 'Role tidak valid.', flags: EPHEMERAL });
        return;
      }
      const has = i.member.roles.cache.has(id);
      await (has ? i.member.roles.remove(id) : i.member.roles.add(id));
      await i.reply({
        content: has ? `Role <@&${id}> dilepas.` : `Role <@&${id}> diambil!`,
        flags: EPHEMERAL,
      });
      return;
    }
    if (!i.isChatInputCommand()) return;

    if (i.commandName === 'templates') {
      await i.reply({
        content: `Template tersedia:\n${listTemplates().map((t) => `• \`${t}\``).join('\n')}`,
        flags: EPHEMERAL,
      });
      return;
    }

    if (i.commandName === 'preview') {
      const tpl = loadTemplate(i.options.getString('template', true));
      await i.reply({
        content: '```\n' + renderTree(tpl).slice(0, 1900) + '\n```',
        flags: EPHEMERAL,
      });
      return;
    }

    if (!i.memberPermissions?.has(P.Administrator)) {
      await i.reply({ content: 'Hanya Administrator yang boleh memakai command ini.', flags: EPHEMERAL });
      return;
    }

    if (i.commandName === 'setup') {
      await i.deferReply({ flags: EPHEMERAL });
      const tpl = loadTemplate(i.options.getString('template', true));
      const only = i.options.getString('hanya')?.toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
      const r = await applyTemplate(i.guild, tpl, only);
      await i.editReply(
        `✅ Selesai! Role baru: **${r.nRoles}**, kategori: **${r.nCats}**, channel: **${r.nChans}**.` +
        (r.notes.length ? `\n\n${r.notes.join('\n')}` : ''),
      );
      return;
    }

    if (i.commandName === 'undo-setup') {
      if (!i.options.getBoolean('yakin', true)) {
        await i.reply({ content: 'Dibatalkan.', flags: EPHEMERAL });
        return;
      }
      await i.deferReply({ flags: EPHEMERAL });

      const state = readState();
      const gs = guildState(state, i.guildId);
      const allTrackedChannels = [
        ...gs.channels,
        ...(gs.tempVoices ?? []),
        ...Object.values(gs.tickets ?? {}),
      ];
      const originWillBeDeleted =
        allTrackedChannels.includes(i.channelId) ||
        (i.channel?.isThread() && allTrackedChannels.includes(i.channel.parentId));

      for (const id of [...allTrackedChannels].reverse()) {
        await i.guild.channels.cache.get(id)?.delete('ciel-lite undo').catch(() => {});
      }
      for (const id of gs.roles) {
        await i.guild.roles.cache.get(id)?.delete('ciel-lite undo').catch(() => {});
      }

      delete state[i.guildId];
      writeState(state);

      if (originWillBeDeleted) {
        await i.user.send(`🧹 Semua yang dibuat bot di **${i.guild.name}** sudah dihapus.`).catch(() => {});
      } else {
        await i.editReply('🧹 Semua yang dibuat bot sudah dihapus.');
      }
      return;
    }
  } catch (err) {
    if (err.code === 10008 || err.code === 10003) return;
    console.error(err);
    const msg = `❌ Error: ${err.message}\nPastikan role bot punya izin **Manage Channels** & **Manage Roles**, dan posisinya di atas role lain.`;
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else await i.reply({ content: msg, flags: EPHEMERAL }).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);