const { Events, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const { readState, updateGuildState } = require('../utils/state');

function registerTempVoice(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const guild = newState.guild || oldState.guild;
    const gs = readState()[guild.id];
    if (!gs) return;

    // 1) Hapus temp voice jika sudah kosong
    if (oldState.channelId && gs.tempVoices?.includes(oldState.channelId)) {
      const ch = oldState.channel;
      if (ch && ch.members.size === 0) {
        await ch.delete('TempVoice kosong').catch(() => {});
        updateGuildState(guild.id, (s) => {
          s.tempVoices = (s.tempVoices ?? []).filter((id) => id !== oldState.channelId);
        });
      }
    }

    // 2) Buat temp voice jika member masuk ke channel pemicu
    const triggerId = gs.keys?.buat_ruangan;
    if (triggerId && newState.channelId === triggerId && newState.member) {
      try {
        const roomName = `🔊・Room ${newState.member.displayName}`.slice(0, 95);
        const tempCh = await guild.channels.create({
          name: roomName,
          type: ChannelType.GuildVoice,
          parent: newState.channel.parentId,
          permissionOverwrites: [
            {
              id: newState.member.id,
              allow: [P.ViewChannel, P.Connect, P.Speak, P.ManageChannels, P.MoveMembers],
            },
          ],
          reason: `TempVoice oleh ${newState.member.user.tag}`,
        });

        // Pindahkan member ke room barunya; jika keburu keluar, hapus langsung
        try {
          await newState.member.voice.setChannel(tempCh);
          updateGuildState(guild.id, (s) => {
            s.tempVoices = [...(s.tempVoices ?? []), tempCh.id];
          });
        } catch {
          await tempCh.delete('Member keluar sebelum dipindahkan').catch(() => {});
        }
      } catch (err) {
        console.error('TempVoice error:', err.message);
      }
    }
  });
}

module.exports = { registerTempVoice };