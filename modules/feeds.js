const { EmbedBuilder } = require('discord.js');
const { readState, updateGuildState } = require('../utils/state');

const trimIds = (arr, max = 300) => (arr.length > max ? arr.slice(-max) : arr);

function findRoleMention(guild, roleName) {
  const role = guild.roles.cache.find((r) => r.name === roleName);
  return role ? `<@&${role.id}>` : '';
}

/* ---------- 1. Film Bioskop Indonesia (TMDB) ---------- */
async function syncMovies(guild) {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return;

  const gs = readState()[guild.id];
  const chId = gs?.keys?.film_bioskop;
  if (!chId) return;
  const ch = guild.channels.cache.get(chId);
  if (!ch?.isTextBased()) return;

  const url = `https://api.themoviedb.org/3/movie/upcoming?api_key=${apiKey}&region=ID&language=id-ID&page=1`;
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return;

  const { results = [] } = await res.json();
  const today = new Date().toISOString().slice(0, 10);
  const posted = new Set(gs.posted?.movies ?? []);

  // Ambil hanya film dengan tanggal tayang hari ini atau mendatang
  const fresh = results.filter((m) => m.release_date && m.release_date >= today && !posted.has(m.id));
  if (!fresh.length) return;

  const isFirstRun = posted.size === 0;
  const toPost = fresh.slice(0, 3);
  const ping = findRoleMention(guild, 'Info Film');

  for (const m of toPost) {
    const embed = new EmbedBuilder()
      .setColor(0xe84393)
      .setTitle(`🍿 ${m.title}`)
      .setURL(`https://www.themoviedb.org/movie/${m.id}`)
      .setDescription((m.overview || 'Sinopsis bahasa Indonesia belum tersedia.').slice(0, 800))
      .addFields(
        { name: '📅 Jadwal Tayang (ID)', value: m.release_date, inline: true },
        { name: '⭐ Rating TMDB', value: m.vote_average ? `${m.vote_average.toFixed(1)}/10` : 'Belum ada', inline: true },
      )
      .setFooter({ text: 'Sumber: TMDB (Region Indonesia)' });

    if (m.poster_path) embed.setImage(`https://image.tmdb.org/t/p/w500${m.poster_path}`);

    await ch.send({ content: ping || undefined, embeds: [embed] }).catch(() => {});
  }

  const idsToSave = isFirstRun ? fresh.map((m) => m.id) : toPost.map((m) => m.id);
  updateGuildState(guild.id, (s) => {
    s.posted ??= { movies: [], games: [], anime: [] };
    s.posted.movies = trimIds([...new Set([...(s.posted.movies ?? []), ...idsToSave])]);
  });
}

/* ---------- 2. Game Gratis (GamerPower) ---------- */
async function syncGames(guild) {
  const gs = readState()[guild.id];
  const chId = gs?.keys?.gratisan;
  if (!chId) return;
  const ch = guild.channels.cache.get(chId);
  if (!ch?.isTextBased()) return;

  const res = await fetch('https://www.gamerpower.com/api/giveaways?type=game&sort-by=date').catch(() => null);
  if (!res?.ok) return;

  const list = await res.json();
  if (!Array.isArray(list)) return;

  const posted = new Set(gs.posted?.games ?? []);
  const fresh = list.filter((g) => g.status === 'Active' && !posted.has(g.id));
  if (!fresh.length) return;

  const isFirstRun = posted.size === 0;
  const toPost = fresh.slice(0, 3);
  const ping = findRoleMention(guild, 'Info Gratisan');

  for (const g of toPost) {
    const embed = new EmbedBuilder()
      .setColor(0x00b894)
      .setTitle(`🎁 ${g.title}`)
      .setURL(g.open_giveaway_url)
      .setDescription((g.description || '').slice(0, 600))
      .addFields(
        { name: 'Platform', value: g.platforms || '-', inline: true },
        { name: 'Harga Normal', value: g.worth || 'Gratis', inline: true },
        { name: 'Berakhir', value: g.end_date || 'Terbatas', inline: true },
      )
      .setFooter({ text: 'Sumber: GamerPower' });

    if (g.image) embed.setImage(g.image);

    await ch.send({ content: ping || undefined, embeds: [embed] }).catch(() => {});
  }

  const idsToSave = isFirstRun ? fresh.map((g) => g.id) : toPost.map((g) => g.id);
  updateGuildState(guild.id, (s) => {
    s.posted ??= { movies: [], games: [], anime: [] };
    s.posted.games = trimIds([...new Set([...(s.posted.games ?? []), ...idsToSave])]);
  });
}

/* ---------- 3. Rilis Episode Anime (AniList) ---------- */
async function syncAnime(guild) {
  const gs = readState()[guild.id];
  const chId = gs?.keys?.rilis_anime;
  if (!chId) return;
  const ch = guild.channels.cache.get(chId);
  if (!ch?.isTextBased()) return;

  const now = Math.floor(Date.now() / 1000);
  const oneHourAgo = now - 3900; // jendela 65 menit: tumpang tindih 5 menit agar tidak ada yang terlewat (duplikat dicegah lewat ID)
  const MIN_POPULARITY = Number(process.env.ANILIST_MIN_POPULARITY) || 20000; // hanya anime yang cukup populer

  const query = `
    query ($from: Int, $to: Int) {
      Page(page: 1, perPage: 50) {
        airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME_DESC) {
          id
          episode
          airingAt
          media {
            title { romaji english }
            siteUrl
            coverImage { large }
            isAdult
            popularity
            countryOfOrigin
          }
        }
      }
    }
  `;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { from: oneHourAgo, to: now } }),
  }).catch(() => null);

  if (!res?.ok) return;
  const json = await res.json();
  const schedules = json?.data?.Page?.airingSchedules ?? [];

  const posted = new Set(gs.posted?.anime ?? []);
  const fresh = schedules
    .filter((a) => !a.media?.isAdult && !posted.has(a.id))
    .filter((a) => a.media?.countryOfOrigin === 'JP' && (a.media?.popularity ?? 0) >= MIN_POPULARITY)
    .slice(0, 5);
  if (!fresh.length) return;

  for (const a of fresh) {
    const title = a.media.title.english || a.media.title.romaji;
    const embed = new EmbedBuilder()
      .setColor(0xe91e63)
      .setTitle(`📺 ${title} — Episode ${a.episode}`)
      .setURL(a.media.siteUrl)
      .setDescription(`Episode **${a.episode}** baru saja tayang (<t:${a.airingAt}:R>).`)
      .setFooter({ text: 'Sumber: AniList' });

    if (a.media.coverImage?.large) embed.setThumbnail(a.media.coverImage.large);

    await ch.send({ embeds: [embed] }).catch(() => {});
  }

  updateGuildState(guild.id, (s) => {
    s.posted ??= { movies: [], games: [], anime: [] };
    s.posted.anime = trimIds([...new Set([...(s.posted.anime ?? []), ...fresh.map((a) => a.id)])]);
  });
}

function startFeedSchedulers(client) {
  const runAll = (fn) => () => {
    client.guilds.cache.forEach((g) => fn(g).catch((e) => console.error(`Feed error (${fn.name}):`, e.message)));
  };

  // Jalan sekali saat bot nyala (jeda beberapa detik agar cache guild siap)
  setTimeout(() => {
    runAll(syncMovies)();
    runAll(syncGames)();
    runAll(syncAnime)();
  }, 5000);

  setInterval(runAll(syncMovies), 6 * 60 * 60 * 1000); // tiap 6 jam
  setInterval(runAll(syncGames), 2 * 60 * 60 * 1000);  // tiap 2 jam
  setInterval(runAll(syncAnime), 60 * 60 * 1000);      // tiap 1 jam
}

module.exports = { startFeedSchedulers, syncMovies, syncGames, syncAnime };