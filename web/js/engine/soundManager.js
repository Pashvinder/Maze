/**
 * 100% Offline Procedural Web Audio Sound Engine for MazeQuest 3D.
 * Lazily initializes and resumes AudioContext on the first user gesture
 * so browsers emit zero autoplay warnings, and uses zero external audio files.
 */

const MIN_SEARCH_TICK_MS = 84; // ~11.9 ticks/sec max so 4x waves never clip or buzz
const MIN_BUMP_INTERVAL_MS = 120;
const AMBIENCE_TARGET_GAIN = {
  dungeon: 0.068,
  jungle: 0.052,
  ice: 0.048
};

function clampVolume(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0.6;
  return Math.max(0, Math.min(1, num));
}

function createCrossfadedNoiseBuffer(ctx, durationSec = 3.0) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Subtle pink-tinted noise for warmer, less hissy filtering
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.96300 * b1 + white * 0.2965164;
    b2 = 0.57000 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    data[i] = Math.max(-1, Math.min(1, pink));
  }

  // Crossfade loop boundaries so continuous ambience loops seamlessly
  const fadeSamples = Math.min(Math.floor(length * 0.1), Math.floor(sampleRate * 0.15));
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const endIdx = length - fadeSamples + i;
    const blended = data[i] * t + data[endIdx] * (1 - t);
    data[i] = blended;
  }

  return buffer;
}

export function createSoundManager({ appState = null } = {}) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext || null;

  let muted = appState ? Boolean(appState.state.audio?.muted) : false;
  let volume = appState ? clampVolume(appState.state.audio?.volume ?? 0.6) : 0.6;

  let hasUserGesture = false;
  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let ambienceGain = null;
  let compressor = null;
  let noiseBuffer = null;

  // Continuous ambience graph
  let ambienceSource = null;
  let ambienceBandpass = null;
  let ambienceLowpass = null;
  let ambienceLfo = null;
  let ambienceLfoGain = null;
  let ambienceWorld = 'dungeon';
  let ambienceActive = false;

  // Rate limiters
  let lastSearchTickMs = 0;
  let lastBumpMs = 0;
  let searchStepCounter = 0;

  function applyMasterGain(immediate = false) {
    if (!ctx || !masterGain) return;
    const target = muted ? 0 : volume;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    if (immediate) {
      masterGain.gain.setValueAtTime(target, now);
    } else {
      masterGain.gain.setTargetAtTime(target, now, 0.025);
    }
  }

  function applyAmbienceState(immediate = false) {
    if (!ctx || !ambienceGain || !ambienceBandpass || !ambienceLowpass) return;

    const now = ctx.currentTime;
    const worldKey = AMBIENCE_TARGET_GAIN[ambienceWorld] ? ambienceWorld : 'dungeon';

    if (worldKey === 'jungle') {
      ambienceBandpass.frequency.setTargetAtTime(520, now, 0.25);
      ambienceBandpass.Q.setTargetAtTime(0.75, now, 0.25);
      ambienceLowpass.frequency.setTargetAtTime(920, now, 0.25);
    } else if (worldKey === 'ice') {
      ambienceBandpass.frequency.setTargetAtTime(760, now, 0.25);
      ambienceBandpass.Q.setTargetAtTime(1.35, now, 0.25);
      ambienceLowpass.frequency.setTargetAtTime(1450, now, 0.25);
    } else {
      ambienceBandpass.frequency.setTargetAtTime(190, now, 0.25);
      ambienceBandpass.Q.setTargetAtTime(0.9, now, 0.25);
      ambienceLowpass.frequency.setTargetAtTime(290, now, 0.25);
    }

    const shouldAudible = ambienceActive && !muted && !document.hidden;
    const targetGain = shouldAudible ? AMBIENCE_TARGET_GAIN[worldKey] : 0;

    ambienceGain.gain.cancelScheduledValues(now);
    if (immediate) {
      ambienceGain.gain.setValueAtTime(targetGain, now);
    } else {
      ambienceGain.gain.setTargetAtTime(targetGain, now, shouldAudible ? 0.45 : 0.22);
    }
  }

  function startAmbienceGraph() {
    if (!ctx || !ambienceGain || ambienceSource) return;

    ambienceBandpass = ctx.createBiquadFilter();
    ambienceBandpass.type = 'bandpass';
    ambienceBandpass.frequency.value = 190;
    ambienceBandpass.Q.value = 0.9;

    ambienceLowpass = ctx.createBiquadFilter();
    ambienceLowpass.type = 'lowpass';
    ambienceLowpass.frequency.value = 290;

    ambienceSource = ctx.createBufferSource();
    ambienceSource.buffer = noiseBuffer;
    ambienceSource.loop = true;

    // Gentle slow breathing modulation on filter cutoff
    ambienceLfo = ctx.createOscillator();
    ambienceLfo.type = 'sine';
    ambienceLfo.frequency.value = 0.14;
    ambienceLfoGain = ctx.createGain();
    ambienceLfoGain.gain.value = 45;
    ambienceLfo.connect(ambienceLfoGain);
    ambienceLfoGain.connect(ambienceBandpass.frequency);

    ambienceSource.connect(ambienceBandpass);
    ambienceBandpass.connect(ambienceLowpass);
    ambienceLowpass.connect(ambienceGain);

    ambienceSource.start();
    ambienceLfo.start();
    applyAmbienceState(true);
  }

  function ensureContext() {
    if (!AudioCtx || !hasUserGesture) {
      return null;
    }

    if (!ctx) {
      ctx = new AudioCtx();

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : volume;

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.88;

      ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 0;

      sfxGain.connect(masterGain);
      ambienceGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      noiseBuffer = createCrossfadedNoiseBuffer(ctx, 3.0);
      startAmbienceGraph();
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    return ctx;
  }

  function handleFirstGesture() {
    hasUserGesture = true;
    const activeCtx = ensureContext();
    if (activeCtx) {
      applyAmbienceState(false);
    }
  }

  function handleVisibilityChange() {
    applyAmbienceState(false);
  }

  window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
  window.addEventListener('click', handleFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);

  let unsubscribeState = null;
  if (appState && typeof appState.subscribe === 'function') {
    unsubscribeState = appState.subscribe((nextState, topic) => {
      if (topic === 'audio' && nextState.audio) {
        muted = Boolean(nextState.audio.muted);
        volume = clampVolume(nextState.audio.volume);
        applyMasterGain(false);
        applyAmbienceState(false);
      }
    });
  }

  function getPlayableContext() {
    if (muted || volume <= 0.001) return null;
    const activeCtx = ensureContext();
    if (!activeCtx || activeCtx.state === 'closed') return null;
    return activeCtx;
  }

  function spawnNoiseBurst({
    filterType = 'bandpass',
    freqStart = 1000,
    freqEnd = 1000,
    q = 1.2,
    duration = 0.05,
    attack = 0.004,
    gainPeak = 0.05,
    startTime = null
  }) {
    if (!ctx || !noiseBuffer || !sfxGain) return;
    const t0 = startTime !== null ? startTime : ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);

    const offset = Math.random() * Math.max(0.1, noiseBuffer.duration - duration - 0.05);
    src.start(t0, offset, duration + 0.01);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function spawnTone({
    type = 'sine',
    freqStart = 440,
    freqEnd = 440,
    duration = 0.08,
    attack = 0.005,
    gainPeak = 0.08,
    lowpassHz = null,
    startTime = null
  }) {
    if (!ctx || !sfxGain) return;
    const t0 = startTime !== null ? startTime : ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    let filter = null;
    if (lowpassHz) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, t0);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(sfxGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.015);
    osc.onended = () => {
      osc.disconnect();
      if (filter) filter.disconnect();
      gain.disconnect();
    };
  }

  function playUiClick() {
    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;

    spawnTone({
      type: 'triangle',
      freqStart: 740,
      freqEnd: 340,
      duration: 0.032,
      attack: 0.002,
      gainPeak: 0.075,
      startTime: t0
    });
    spawnNoiseBurst({
      filterType: 'bandpass',
      freqStart: 2100,
      freqEnd: 1600,
      q: 2.0,
      duration: 0.016,
      attack: 0.002,
      gainPeak: 0.025,
      startTime: t0
    });
  }

  function playStep(world = 'dungeon') {
    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    if (world === 'jungle') {
      spawnTone({
        type: 'sine',
        freqStart: 122 * pitchJitter,
        freqEnd: 54 * pitchJitter,
        duration: 0.068,
        attack: 0.004,
        gainPeak: 0.085,
        startTime: t0
      });
      spawnNoiseBurst({
        filterType: 'bandpass',
        freqStart: 860 * pitchJitter,
        freqEnd: 560 * pitchJitter,
        q: 1.35,
        duration: 0.058,
        attack: 0.006,
        gainPeak: 0.045,
        startTime: t0
      });
    } else if (world === 'ice') {
      spawnTone({
        type: 'sine',
        freqStart: 185 * pitchJitter,
        freqEnd: 92 * pitchJitter,
        duration: 0.044,
        attack: 0.003,
        gainPeak: 0.05,
        startTime: t0
      });
      spawnNoiseBurst({
        filterType: 'bandpass',
        freqStart: 3200 * pitchJitter,
        freqEnd: 2400 * pitchJitter,
        q: 1.75,
        duration: 0.068,
        attack: 0.008,
        gainPeak: 0.072,
        startTime: t0
      });
    } else {
      // Dungeon: crisp stone tap + muted sole thump
      spawnTone({
        type: 'sine',
        freqStart: 152 * pitchJitter,
        freqEnd: 68 * pitchJitter,
        duration: 0.054,
        attack: 0.003,
        gainPeak: 0.08,
        startTime: t0
      });
      spawnNoiseBurst({
        filterType: 'bandpass',
        freqStart: 1450 * pitchJitter,
        freqEnd: 980 * pitchJitter,
        q: 2.3,
        duration: 0.036,
        attack: 0.002,
        gainPeak: 0.055,
        startTime: t0
      });
    }
  }

  function playWallBump() {
    const nowMs = performance.now();
    if (nowMs - lastBumpMs < MIN_BUMP_INTERVAL_MS) return;
    lastBumpMs = nowMs;

    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;

    spawnTone({
      type: 'triangle',
      freqStart: 112,
      freqEnd: 46,
      duration: 0.115,
      attack: 0.004,
      gainPeak: 0.16,
      lowpassHz: 320,
      startTime: t0
    });
    spawnNoiseBurst({
      filterType: 'lowpass',
      freqStart: 380,
      freqEnd: 140,
      q: 0.9,
      duration: 0.08,
      attack: 0.003,
      gainPeak: 0.095,
      startTime: t0
    });
  }

  function playHint() {
    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;

    spawnTone({
      type: 'sine',
      freqStart: 880,
      freqEnd: 880,
      duration: 0.36,
      attack: 0.008,
      gainPeak: 0.085,
      startTime: t0
    });
    spawnTone({
      type: 'sine',
      freqStart: 1318.51,
      freqEnd: 1318.51,
      duration: 0.44,
      attack: 0.01,
      gainPeak: 0.06,
      startTime: t0 + 0.045
    });
  }

  function playWallShift() {
    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;

    spawnTone({
      type: 'sawtooth',
      freqStart: 68,
      freqEnd: 46,
      duration: 0.42,
      attack: 0.04,
      gainPeak: 0.11,
      lowpassHz: 210,
      startTime: t0
    });
    spawnNoiseBurst({
      filterType: 'bandpass',
      freqStart: 280,
      freqEnd: 135,
      q: 1.5,
      duration: 0.44,
      attack: 0.035,
      gainPeak: 0.115,
      startTime: t0
    });
  }

  function playSearchTick(algo = 'BFS') {
    const nowMs = performance.now();
    if (nowMs - lastSearchTickMs < MIN_SEARCH_TICK_MS) return;
    lastSearchTickMs = nowMs;

    const activeCtx = getPlayableContext();
    if (!activeCtx) return;

    const t0 = activeCtx.currentTime;
    const isDfs = String(algo).toUpperCase() === 'DFS';
    const stepOffset = (searchStepCounter++ % 6) * 0.012;

    if (isDfs) {
      // Warmer lower pulse for DFS
      const base = 365 * (1 + stepOffset);
      spawnTone({
        type: 'triangle',
        freqStart: base,
        freqEnd: base * 0.92,
        duration: 0.052,
        attack: 0.005,
        gainPeak: 0.036,
        lowpassHz: 920,
        startTime: t0
      });
    } else {
      // Brighter crystalline pulse for BFS
      const base = 620 * (1 + stepOffset);
      spawnTone({
        type: 'sine',
        freqStart: base,
        freqEnd: base * 1.04,
        duration: 0.045,
        attack: 0.004,
        gainPeak: 0.032,
        startTime: t0
      });
    }
  }

  function playVictory() {
    const activeCtx = getPlayableContext();
    if (!activeCtx) return;
    const t0 = activeCtx.currentTime;

    // Warm 3-note arpeggio chord (C5 - E5 - G5)
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const noteStart = t0 + i * 0.105;
      const dur = i === notes.length - 1 ? 0.62 : 0.44;
      spawnTone({
        type: 'triangle',
        freqStart: notes[i],
        freqEnd: notes[i],
        duration: dur,
        attack: 0.014,
        gainPeak: 0.075,
        lowpassHz: 2300,
        startTime: noteStart
      });
      spawnTone({
        type: 'sine',
        freqStart: notes[i],
        freqEnd: notes[i],
        duration: dur,
        attack: 0.014,
        gainPeak: 0.055,
        startTime: noteStart
      });
    }
  }

  function setBiomeAmbience(world = 'dungeon', active = false) {
    ambienceWorld = AMBIENCE_TARGET_GAIN[world] ? world : 'dungeon';
    ambienceActive = Boolean(active);
    applyAmbienceState(false);
  }

  function setMuted(nextMuted) {
    const normalized = Boolean(nextMuted);
    if (appState && typeof appState.setAudio === 'function') {
      appState.setAudio({ muted: normalized });
    } else {
      muted = normalized;
      applyMasterGain(false);
      applyAmbienceState(false);
    }
    return muted;
  }

  function setVolume(nextVol) {
    const clamped = clampVolume(nextVol);
    if (appState && typeof appState.setAudio === 'function') {
      appState.setAudio({ volume: clamped });
    } else {
      volume = clamped;
      applyMasterGain(false);
    }
    return volume;
  }

  function toggleMuted() {
    return setMuted(!muted);
  }

  function dispose() {
    window.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
    window.removeEventListener('click', handleFirstGesture, { capture: true });
    window.removeEventListener('keydown', handleFirstGesture, { capture: true });
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    if (unsubscribeState) {
      unsubscribeState();
      unsubscribeState = null;
    }
    if (ambienceSource) {
      try {
        ambienceSource.stop();
      } catch {
        // Ignore already stopped source
      }
      ambienceSource.disconnect();
      ambienceSource = null;
    }
    if (ambienceLfo) {
      try {
        ambienceLfo.stop();
      } catch {
        // Ignore
      }
      ambienceLfo.disconnect();
      ambienceLfo = null;
    }
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
    ctx = null;
  }

  return {
    playUiClick,
    playStep,
    playWallBump,
    playHint,
    playWallShift,
    playSearchTick,
    playVictory,
    setBiomeAmbience,
    setMuted,
    setVolume,
    toggleMuted,
    isMuted: () => muted,
    getVolume: () => volume,
    isUnlocked: () => Boolean(ctx && ctx.state === 'running'),
    hasGesture: () => hasUserGesture,
    dispose
  };
}
