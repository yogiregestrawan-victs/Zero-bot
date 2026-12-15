const {
  Events, ChannelType, PermissionFlagsBits: P, MessageFlags,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const { readState, updateGuildState } = require('../utils/state');

const EPHEMERAL = MessageFlags.Ephemeral;

async function postTicketPanel(channel, text) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🎫 Bantuan & Laporan Privat')
    .setDescription(
      (text || 'Klik tombol di bawah untuk membuka ruang obrolan privat bersama Admin & Moderator.').slice(0, 4000),
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:open')
      .setLabel('Buat Tiket')
      .setEmoji('🎫')
      .setStyle(ButtonStyle.Primary),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

function registerTickets(client) {
  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isButton() || !i.customId.startsWith('ticket:')) return;

    try {
      const gs = readState()[i.guildId];
      if (!gs) return;

      if (i.customId === 'ticket:open') {
        const existingId = gs.tickets?.[i.user.id];
        if (existingId && i.guild.channels.cache.has(existingId)) {
          await i.reply({ content: `Kamu masih punya tiket aktif di <#${existingId}>.`, flags: EPHEMERAL });
          return;
        }

        await i.deferReply({ flags: EPHEMERAL });

        const staffRoles = i.guild.roles.cache.filter((r) => ['Admin', 'Moderator'].includes(r.name));
        const overwrites = [
          { id: i.guild.roles.everyone.id, deny: [P.ViewChannel] },
          { id: i.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
          ...staffRoles.map((r) => ({
            id: r.id,
            allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.ManageChannels],
          })),
        ];

        const slug = i.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15) || 'user';
        const ticketCh = await i.guild.channels.create({
          name: `tiket-${slug}`,
          type: ChannelType.GuildText,
          parent: i.channel?.parentId ?? null,
          permissionOverwrites: overwrites,
          reason: `Tiket dibuka oleh ${i.user.tag}`,
        });

        updateGuildState(i.guildId, (s) => {
          s.tickets ??= {};
          s.tickets[i.user.id] = ticketCh.id;
        });

        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket:close')
            .setLabel('Tutup Tiket')
            .setEmoji('🔒')
            .setStyle(ButtonStyle.Danger),
        );

        await ticketCh.send({
          content: `${i.user} ${staffRoles.map((r) => `<@&${r.id}>`).join(' ')}`,
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setTitle('🎫 Tiket Dibuka')
              .setDescription('Jelaskan pertanyaan atau laporanmu di sini. Hanya kamu dan Staff yang bisa melihat ruangan ini.'),
          ],
          components: [closeRow],
        });

        await i.editReply(`✅ Tiket privat dibuat di ${ticketCh}.`);
        return;
      }

      if (i.customId === 'ticket:close') {
        const entry = Object.entries(gs.tickets ?? {}).find(([, chId]) => chId === i.channelId);
        const isOwner = entry?.[0] === i.user.id;
        const isStaff = i.memberPermissions?.has(P.ManageChannels);

        if (!isOwner && !isStaff) {
          await i.reply({ content: 'Hanya pembuat tiket atau Staff yang bisa menutup tiket.', flags: EPHEMERAL });
          return;
        }

        await i.reply('🔒 Tiket ditutup dan akan dihapus dalam 3 detik...');

        if (entry) {
          updateGuildState(i.guildId, (s) => {
            if (s.tickets) delete s.tickets[entry[0]];
          });
        }

        setTimeout(() => {
          i.channel?.delete(`Tiket ditutup oleh ${i.user.tag}`).catch(() => {});
        }, 3000);
      }
    } catch (err) {
      if (err.code === 10008 || err.code === 10003) return;
      console.error('Ticket error:', err);
      const msg = `❌ Gagal memproses tiket: ${err.message}`;
      if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
      else await i.reply({ content: msg, flags: EPHEMERAL }).catch(() => {});
    }
  });
}

module.exports = { postTicketPanel, registerTickets };