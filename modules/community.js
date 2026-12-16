const { Events, EmbedBuilder } = require('discord.js');
const { readState } = require('../utils/state');

// Channel yang isinya tidak boleh disalin ke mod-log (privat/sensitif)
const NO_LOG = /curhat|staff-chat|^tiket-/i;
function shouldSkipLog(guild, channel) {
  if (!channel) return false;
  const gs = readState()[guild.id];
  if (gs?.keys?.mod_log === channel.id) return true; // jangan mencatat log di dalam mod-log
  return NO_LOG.test(channel.name ?? '');
}

async function sendModLog(guild, embed) {
  const gs = readState()[guild.id];
  const chId = gs?.keys?.mod_log;
  if (!chId) return;
  const ch = guild.channels.cache.get(chId);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => {});
}

function registerCommunity(client) {
  // Auto-react 👍 👎 pada saran server
  client.on(Events.MessageCreate, async (msg) => {
    if (!msg.guild || msg.author.bot) return;
    const gs = readState()[msg.guild.id];
    if (gs?.keys?.saran_server === msg.channelId) {
      await msg.react('👍').catch(() => {});
      await msg.react('👎').catch(() => {});
    }
  });

  // Log pesan dihapus
  client.on(Events.MessageDelete, async (msg) => {
    if (!msg.guild || msg.author?.bot) return;
    if (shouldSkipLog(msg.guild, msg.channel)) return;
    const content = msg.content?.slice(0, 1000) || '*(tanpa teks / pesan lama tidak ada di cache)*';
    const embed = new EmbedBuilder()
      .setColor(0xe74c3c)
      .setTitle('🗑️ Pesan Dihapus')
      .addFields(
        { name: 'Pengirim', value: msg.author ? `${msg.author} (\`${msg.author.id}\`)` : 'Tidak diketahui', inline: true },
        { name: 'Channel', value: `${msg.channel}`, inline: true },
        { name: 'Isi Pesan', value: content },
      )
      .setTimestamp();

    if (msg.attachments?.size) {
      embed.addFields({ name: 'Lampiran', value: `${msg.attachments.size} file` });
    }
    await sendModLog(msg.guild, embed);
  });

  // Log pesan diedit
  client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
    if (!newMsg.guild || !newMsg.author || newMsg.author.bot) return;
    if (shouldSkipLog(newMsg.guild, newMsg.channel)) return;
    if (oldMsg.content === newMsg.content) return; // abaikan update auto-embed link

    const embed = new EmbedBuilder()
      .setColor(0xf1c40f)
      .setTitle('✏️ Pesan Diedit')
      .setURL(newMsg.url)
      .addFields(
        { name: 'Pengirim', value: `${newMsg.author} (\`${newMsg.author.id}\`)`, inline: true },
        { name: 'Channel', value: `${newMsg.channel}`, inline: true },
        { name: 'Sebelum', value: oldMsg.content?.slice(0, 500) || '*(tidak ada di cache)*' },
        { name: 'Sesudah', value: newMsg.content?.slice(0, 500) || '*(kosong)*' },
      )
      .setTimestamp();

    await sendModLog(newMsg.guild, embed);
  });

  // Log member keluar / di-kick
  client.on(Events.GuildMemberRemove, async (member) => {
    const embed = new EmbedBuilder()
      .setColor(0x95a5a6)
      .setTitle('🚪 Member Keluar')
      .setDescription(`${member.user.tag} (\`${member.id}\`) meninggalkan server.`)
      .setThumbnail(member.user.displayAvatarURL())
      .setTimestamp();

    await sendModLog(member.guild, embed);
  });

  // Log member di-ban
  client.on(Events.GuildBanAdd, async (ban) => {
    const embed = new EmbedBuilder()
      .setColor(0x992d22)
      .setTitle('🔨 Member Di-ban')
      .setDescription(`${ban.user.tag} (\`${ban.user.id}\`) diban dari server.`)
      .setTimestamp();

    await sendModLog(ban.guild, embed);
  });
}

module.exports = { registerCommunity };