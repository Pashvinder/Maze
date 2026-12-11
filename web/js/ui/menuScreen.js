import { VALID_WORLDS, getLocalDateString } from '../state.js';
import { updateSoundToggleButton } from './soundToggle.js';
import { updateTimeToggleButton } from './timeToggle.js';

const WORLD_LABELS = {
  dungeon: 'Dungeon',
  jungle: 'Jungle',
  ice: 'Ice'
};

/**
 * Main Menu overlay anchored over the live 3D Showcase Stage.
 */
export function createMenuScreen({
  container,
  appState,
  screenManager,
  api,
  onSelectWorld,
  onToggleGraphics,
  onToggleTimeOfDay,
  onToggleSound,
  onOpenControls,
  showToast
}) {
  container.innerHTML = `
    <div class="menu-layout">
      <div class="menu-panel">
        <div class="eyebrow">3D Labyrinth Explorer</div>
        <h1 class="editorial-title">MazeQuest 3D</h1>
        <p class="editorial-subtitle">
          Navigate torchlit corridors, race pathfinding algorithms, and conquer shifting stone mazes.
        </p>

        <div class="menu-actions">
          <button id="menuStartBtn" type="button" class="btn btn-primary btn-lg">Start Adventure</button>
          <button id="menuDailyBtn" type="button" class="btn btn-lg">Daily Challenge</button>
          <button id="menuStatsBtn" type="button" class="btn btn-lg">Stats &amp; Leaderboard</button>
        </div>

        <div class="menu-footer">
          <div class="utility-group">
            <span class="utility-label">World Preview</span>
            <div class="seg-group seg-3" id="menuWorldGroup">
              ${VALID_WORLDS.map((w) => `<button type="button" class="seg-btn" data-menu-world="${w}">${WORLD_LABELS[w]}</button>`).join('')}
            </div>
          </div>

          <div class="utility-row">
            <div class="utility-toggles">
              <button id="menuGraphicsBtn" type="button" class="btn btn-sm">Graphics: High</button>
              <button id="menuTimeBtn" type="button" class="btn btn-sm time-toggle-btn" title="Toggle Day / Night (T)">Sky: Day</button>
              <button id="menuSoundBtn" type="button" class="btn btn-sm sound-toggle-btn" data-sound-custom="true" title="Toggle Sound (M)">Sound: On</button>
              <button id="menuControlsBtn" type="button" class="btn btn-sm" title="Controls Guide (?)">Controls (?)</button>
            </div>
            <div class="discreet-links">
              <a class="discreet-link" href="./looktest.html">Look Test</a>
              <span class="link-sep">/</span>
              <a class="discreet-link" href="./api-test.html">API Console</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const startBtn = container.querySelector('#menuStartBtn');
  const dailyBtn = container.querySelector('#menuDailyBtn');
  const statsBtn = container.querySelector('#menuStatsBtn');
  const graphicsBtn = container.querySelector('#menuGraphicsBtn');
  const timeBtn = container.querySelector('#menuTimeBtn');
  const soundBtn = container.querySelector('#menuSoundBtn');
  const controlsBtn = container.querySelector('#menuControlsBtn');
  const worldBtns = Array.from(container.querySelectorAll('[data-menu-world]'));
  let isBusy = false;

  function sync() {
    const { world, graphicsPreset, timeOfDay, audio } = appState.state;
    worldBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.menuWorld === world);
    });
    graphicsBtn.textContent = `Graphics: ${graphicsPreset === 'high' ? 'High' : 'Low'}`;
    graphicsBtn.classList.toggle('is-active', graphicsPreset === 'high');
    updateTimeToggleButton(timeBtn, timeOfDay);
    updateSoundToggleButton(soundBtn, Boolean(audio?.muted));
    startBtn.disabled = isBusy;
    dailyBtn.disabled = isBusy;
    statsBtn.disabled = isBusy;
  }

  startBtn.addEventListener('click', () => {
    if (isBusy) return;
    appState.setMazeConfig({ isDaily: false, dailyDate: '' });
    screenManager.goTo('hero');
  });

  dailyBtn.addEventListener('click', async () => {
    if (isBusy) return;
    isBusy = true;
    sync();
    const { rows, cols } = appState.state.mazeConfig;
    const today = getLocalDateString();
    screenManager.showLoading('Generating Daily Challenge...');
    try {
      const maze = await api.generateDaily(rows, cols, today);
      appState.setCurrentMaze(maze);
      appState.setMazeConfig({
        rows: maze.rows,
        cols: maze.cols,
        difficulty: 'MEDIUM',
        isDaily: true,
        dailyDate: maze.dailyDate || today
      });
      await screenManager.goTo('hero');
    } catch (err) {
      showToast(`Daily Challenge failed: ${err.message}`, 3200);
    } finally {
      isBusy = false;
      screenManager.hideLoading();
      sync();
    }
  });

  statsBtn.addEventListener('click', () => {
    if (isBusy) return;
    screenManager.goTo('stats');
  });

  graphicsBtn.addEventListener('click', () => {
    onToggleGraphics();
    sync();
  });

  timeBtn.addEventListener('click', () => {
    if (onToggleTimeOfDay) {
      onToggleTimeOfDay();
    }
    sync();
  });

  soundBtn.addEventListener('click', () => {
    if (onToggleSound) {
      onToggleSound();
    }
    sync();
  });

  if (controlsBtn) {
    controlsBtn.addEventListener('click', () => {
      if (onOpenControls) {
        onOpenControls();
      }
    });
  }

  worldBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectWorld(btn.dataset.menuWorld);
      sync();
    });
  });

  appState.subscribe(() => sync());
  sync();

  return {
    sync
  };
}
