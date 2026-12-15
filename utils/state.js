const fs = require('fs');
const path = require('path');

const STATE_FILE = path.join(__dirname, '..', 'data', 'state.json');

const readState = () => {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
};

const writeState = (s) => {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
};

const guildState = (s, id) =>
  (s[id] ??= {
    channels: [],
    roles: [],
    selfRoles: [],
    stats: {},
    welcome: null,
    autoRole: null,
    keys: {},
    tempVoices: [],
    tickets: {},
    posted: { movies: [], games: [], anime: [] },
  });

// Baca -> ubah -> tulis secara sinkron tepat setelah async selesai agar bebas race condition
const updateGuildState = (guildId, mutator) => {
  const state = readState();
  const gs = guildState(state, guildId);
  mutator(gs, state);
  writeState(state);
  return gs;
};

module.exports = { readState, writeState, guildState, updateGuildState };