const HERO_LABELS = {
  knight: 'Knight',
  ranger: 'Ranger',
  mage: 'Mage'
};

const WORLD_LABELS = {
  dungeon: 'Dungeon',
  jungle: 'Jungle',
  ice: 'Ice'
};

const DIFF_LABELS = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard'
};

/**
 * Screen 3 — Mode Select (Play Yourself, Auto Solve, BFS vs DFS Race).
 */
export function createModeScreen({
  container,
  appState,
  screenManager,
  onLaunch
}) {
  container.innerHTML = `
    <div class="screen-center-wrap">
      <div class="editorial-card mode-card">
        <div class="panel-header">
          <div>
            <div class="eyebrow">Step 3 of 3</div>
            <h2 class="panel-title">Mode Select</h2>
          </div>
          <div id="modeSummaryPill" class="summary-pill">Explorer • Knight • Dungeon • 10x10 Medium</div>
        </div>

        <div class="panel-body mode-body">
          <div class="mode-option-list" role="radiogroup" aria-label="Game Mode">
            <!-- Mode 1: Play Yourself -->
            <div class="mode-option-card is-active" data-mode-card="play">
              <button type="button" class="mode-select-header" data-mode-select="play">
                <div>
                  <div class="mode-option-title">Play Yourself</div>
                  <div class="mode-option-desc">Explore the 3D maze manually using WASD or Arrow keys.</div>
                </div>
                <span class="mode-radio-dot" aria-hidden="true"></span>
              </button>
              <div class="mode-inline-config" id="modePlayConfig">
                <button id="modeFogToggle" type="button" class="toggle-chip">
                  <span>Fog of War (Torch)</span>
                  <strong id="modeFogState">Off</strong>
                </button>
                <button id="modeLivingToggle" type="button" class="toggle-chip">
                  <span>Living Maze (Shifting Walls)</span>
                  <strong id="modeLivingState">Off</strong>
                </button>
              </div>
            </div>

            <!-- Mode 2: Auto Solve -->
            <div class="mode-option-card" data-mode-card="solve">
              <button type="button" class="mode-select-header" data-mode-select="solve">
                <div>
                  <div class="mode-option-title">Auto Solve</div>
                  <div class="mode-option-desc">Compute and inspect the algorithm route from Start to Exit.</div>
                </div>
                <span class="mode-radio-dot" aria-hidden="true"></span>
              </button>
              <div class="mode-inline-config is-hidden" id="modeSolveConfig">
                <div class="seg-group seg-2">
                  <button type="button" class="seg-btn is-active" data-solve-algo="BFS">BFS (Shortest Path)</button>
                  <button type="button" class="seg-btn" data-solve-algo="DFS">DFS (Depth-First)</button>
                </div>
              </div>
            </div>

            <!-- Mode 3: BFS vs DFS Race -->
            <div class="mode-option-card" data-mode-card="race">
              <button type="button" class="mode-select-header" data-mode-select="race">
                <div>
                  <div class="mode-option-title">BFS vs DFS Race</div>
                  <div class="mode-option-desc">Head-to-head comparison of Breadth-First vs Depth-First exploration.</div>
                </div>
                <span class="mode-radio-dot" aria-hidden="true"></span>
              </button>
            </div>
          </div>
        </div>

        <div class="panel-footer">
          <button id="modeBackBtn" type="button" class="btn">Back: Maze Setup</button>
          <button id="modeLaunchBtn" type="button" class="btn btn-primary btn-lg">Launch</button>
        </div>
      </div>
    </div>
  `;

  const summaryPill = container.querySelector('#modeSummaryPill');
  const modeCards = Array.from(container.querySelectorAll('[data-mode-card]'));
  const modeSelectBtns = Array.from(container.querySelectorAll('[data-mode-select]'));
  const playConfigEl = container.querySelector('#modePlayConfig');
  const solveConfigEl = container.querySelector('#modeSolveConfig');
  const fogToggle = container.querySelector('#modeFogToggle');
  const fogState = container.querySelector('#modeFogState');
  const livingToggle = container.querySelector('#modeLivingToggle');
  const livingState = container.querySelector('#modeLivingState');
  const algoBtns = Array.from(container.querySelectorAll('[data-solve-algo]'));
  const backBtn = container.querySelector('#modeBackBtn');
  const launchBtn = container.querySelector('#modeLaunchBtn');
  let isLaunching = false;

  function sync() {
    const { hero, world, mazeConfig, mode } = appState.state;
    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffLabel = DIFF_LABELS[mazeConfig.difficulty] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    summaryPill.textContent = `${hero.name} • ${heroLabel} • ${worldLabel} • ${mazeConfig.rows}x${mazeConfig.cols} ${diffLabel}${dailyTag}`;

    modeCards.forEach((card) => {
      card.classList.toggle('is-active', card.dataset.modeCard === mode.type);
    });

    playConfigEl.classList.toggle('is-hidden', mode.type !== 'play');
    solveConfigEl.classList.toggle('is-hidden', mode.type !== 'solve');

    fogToggle.classList.toggle('is-active', mode.fogOfWar);
    fogState.textContent = mode.fogOfWar ? 'On' : 'Off';

    livingToggle.classList.toggle('is-active', mode.livingMaze);
    livingState.textContent = mode.livingMaze ? 'On' : 'Off';

    algoBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.solveAlgo === mode.algo);
    });

    launchBtn.disabled = isLaunching;
    backBtn.disabled = isLaunching;
  }

  modeSelectBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.setMode({ type: btn.dataset.modeSelect });
      sync();
    });
  });

  fogToggle.addEventListener('click', () => {
    appState.setMode({ fogOfWar: !appState.state.mode.fogOfWar });
    sync();
  });

  livingToggle.addEventListener('click', () => {
    appState.setMode({ livingMaze: !appState.state.mode.livingMaze });
    sync();
  });

  algoBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.setMode({ algo: btn.dataset.solveAlgo });
      sync();
    });
  });

  backBtn.addEventListener('click', () => {
    if (isLaunching) return;
    screenManager.goTo('setup');
  });
  launchBtn.addEventListener('click', async () => {
    if (isLaunching) return;
    isLaunching = true;
    sync();
    try {
      await onLaunch();
    } finally {
      isLaunching = false;
      sync();
    }
  });

  appState.subscribe(() => sync());
  sync();

  return {
    sync
  };
}
