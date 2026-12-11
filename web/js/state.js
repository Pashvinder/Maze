/**
 * Central application state store for MazeQuest 3D.
 * Safely persists hero profile and graphics preset in localStorage.
 */

export const VALID_WORLDS = ['dungeon', 'jungle', 'ice'];
export const VALID_HEROES = ['knight', 'ranger', 'mage'];
export const VALID_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
export const VALID_MODES = ['play', 'solve', 'race'];
export const VALID_TIMES_OF_DAY = ['day', 'night'];

const STORAGE_KEYS = {
  profile: 'mazequest.heroProfile.v1',
  graphics: 'mazequest.graphicsPreset.v1',
  audio: 'mazequest.audioSettings.v1',
  timeOfDay: 'mazequest.timeOfDay.v1'
};

export const DEFAULT_HERO = {
  name: 'Explorer',
  modelId: 'knight',
  outfitColor: '#2f6fed'
};

export const DEFAULT_AUDIO = {
  muted: false,
  volume: 0.6
};

/**
 * Sanitizes hero name for display and pipe-delimited leaderboard storage.
 */
export function sanitizeHeroName(raw) {
  if (typeof raw !== 'string') {
    return 'Explorer';
  }
  const cleaned = raw
    .replace(/[\r\n\t|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
    .trim();
  return cleaned || 'Explorer';
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD.
 */
export function getLocalDateString(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

function normalizeHexColor(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function loadSavedHero() {
  const raw = readStorage(STORAGE_KEYS.profile);
  if (!raw) {
    return { ...DEFAULT_HERO };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      name: sanitizeHeroName(parsed?.name),
      modelId: VALID_HEROES.includes(parsed?.modelId) ? parsed.modelId : DEFAULT_HERO.modelId,
      outfitColor: normalizeHexColor(parsed?.outfitColor, DEFAULT_HERO.outfitColor)
    };
  } catch {
    return { ...DEFAULT_HERO };
  }
}

function loadSavedGraphicsPreset() {
  const raw = readStorage(STORAGE_KEYS.graphics);
  return raw === 'low' ? 'low' : 'high';
}

function loadSavedTimeOfDay() {
  const raw = readStorage(STORAGE_KEYS.timeOfDay);
  return raw === 'night' ? 'night' : 'day';
}

function loadSavedAudio() {
  const raw = readStorage(STORAGE_KEYS.audio);
  if (!raw) {
    return { ...DEFAULT_AUDIO };
  }
  try {
    const parsed = JSON.parse(raw);
    const vol = Number(parsed?.volume);
    return {
      muted: Boolean(parsed?.muted),
      volume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : DEFAULT_AUDIO.volume
    };
  } catch {
    return { ...DEFAULT_AUDIO };
  }
}

function saveHero(hero) {
  writeStorage(STORAGE_KEYS.profile, JSON.stringify({
    name: hero.name,
    modelId: hero.modelId,
    outfitColor: hero.outfitColor
  }));
}

function saveGraphicsPreset(preset) {
  writeStorage(STORAGE_KEYS.graphics, preset === 'low' ? 'low' : 'high');
}

function saveTimeOfDay(timeOfDay) {
  writeStorage(STORAGE_KEYS.timeOfDay, timeOfDay === 'night' ? 'night' : 'day');
}

function saveAudio(audio) {
  writeStorage(STORAGE_KEYS.audio, JSON.stringify({
    muted: Boolean(audio.muted),
    volume: Number.isFinite(audio.volume) ? Math.max(0, Math.min(1, audio.volume)) : DEFAULT_AUDIO.volume
  }));
}

export function createAppState() {
  const listeners = new Set();

  const state = {
    hero: loadSavedHero(),
    world: 'dungeon',
    mazeConfig: {
      rows: 10,
      cols: 10,
      difficulty: 'MEDIUM',
      isDaily: false,
      dailyDate: ''
    },
    currentMaze: null,
    mode: {
      type: 'play',
      algo: 'BFS',
      fogOfWar: false,
      livingMaze: false
    },
    graphicsPreset: loadSavedGraphicsPreset(),
    timeOfDay: loadSavedTimeOfDay(),
    audio: loadSavedAudio(),
    lastResult: null
  };

  function notify(topic) {
    for (const fn of listeners) {
      try {
        fn(state, topic);
      } catch (err) {
        console.error('State listener error:', err);
      }
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function setHero(partial = {}) {
    const next = { ...state.hero };
    if (partial.name !== undefined) {
      next.name = sanitizeHeroName(partial.name);
    }
    if (partial.modelId !== undefined && VALID_HEROES.includes(partial.modelId)) {
      next.modelId = partial.modelId;
    }
    if (partial.outfitColor !== undefined) {
      next.outfitColor = normalizeHexColor(partial.outfitColor, next.outfitColor);
    }
    state.hero = next;
    saveHero(next);
    notify('hero');
    return state.hero;
  }

  function setWorld(worldId) {
    if (!VALID_WORLDS.includes(worldId)) {
      return state.world;
    }
    state.world = worldId;
    notify('world');
    return state.world;
  }

  function setMazeConfig(partial = {}) {
    const next = { ...state.mazeConfig };
    if (partial.rows !== undefined) {
      next.rows = Math.max(5, Math.min(100, Math.round(Number(partial.rows) || 10)));
    }
    if (partial.cols !== undefined) {
      next.cols = Math.max(5, Math.min(100, Math.round(Number(partial.cols) || 10)));
    }
    if (partial.difficulty !== undefined) {
      const upper = String(partial.difficulty).toUpperCase();
      if (VALID_DIFFICULTIES.includes(upper)) {
        next.difficulty = upper;
      }
    }
    if (partial.isDaily !== undefined) {
      next.isDaily = Boolean(partial.isDaily);
    }
    if (partial.dailyDate !== undefined) {
      next.dailyDate = String(partial.dailyDate || '');
    }
    state.mazeConfig = next;
    notify('mazeConfig');
    return state.mazeConfig;
  }

  function setCurrentMaze(maze) {
    state.currentMaze = maze || null;
    if (maze && typeof maze.rows === 'number' && typeof maze.cols === 'number') {
      state.mazeConfig = {
        ...state.mazeConfig,
        rows: maze.rows,
        cols: maze.cols
      };
    }
    notify('currentMaze');
    return state.currentMaze;
  }

  function setMode(partial = {}) {
    const next = { ...state.mode };
    if (partial.type !== undefined && VALID_MODES.includes(partial.type)) {
      next.type = partial.type;
    }
    if (partial.algo !== undefined) {
      const upper = String(partial.algo).toUpperCase();
      if (upper === 'BFS' || upper === 'DFS') {
        next.algo = upper;
      }
    }
    if (partial.fogOfWar !== undefined) {
      next.fogOfWar = Boolean(partial.fogOfWar);
    }
    if (partial.livingMaze !== undefined) {
      next.livingMaze = Boolean(partial.livingMaze);
    }
    state.mode = next;
    notify('mode');
    return state.mode;
  }

  function setGraphicsPreset(preset) {
    state.graphicsPreset = preset === 'low' ? 'low' : 'high';
    saveGraphicsPreset(state.graphicsPreset);
    notify('graphicsPreset');
    return state.graphicsPreset;
  }

  function setTimeOfDay(timeOfDay) {
    state.timeOfDay = timeOfDay === 'night' ? 'night' : 'day';
    saveTimeOfDay(state.timeOfDay);
    notify('timeOfDay');
    return state.timeOfDay;
  }

  function toggleTimeOfDay() {
    return setTimeOfDay(state.timeOfDay === 'night' ? 'day' : 'night');
  }

  function setAudio(partial = {}) {
    const next = { ...state.audio };
    if (partial.muted !== undefined) {
      next.muted = Boolean(partial.muted);
    }
    if (partial.volume !== undefined) {
      const vol = Number(partial.volume);
      if (Number.isFinite(vol)) {
        next.volume = Math.max(0, Math.min(1, vol));
      }
    }
    state.audio = next;
    saveAudio(next);
    notify('audio');
    return state.audio;
  }

  function toggleMuted() {
    return setAudio({ muted: !state.audio.muted });
  }

  function setLastResult(result) {
    state.lastResult = result || null;
    notify('lastResult');
    return state.lastResult;
  }

  return {
    state,
    subscribe,
    setHero,
    setWorld,
    setMazeConfig,
    setCurrentMaze,
    setMode,
    setGraphicsPreset,
    setTimeOfDay,
    toggleTimeOfDay,
    setAudio,
    toggleMuted,
    setLastResult
  };
}
