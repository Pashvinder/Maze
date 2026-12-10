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

function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildStarSvg(earned, sizeClass = 'star-icon-lg') {
  return `<svg class="star-icon ${sizeClass}${earned ? ' is-earned' : ''}" viewBox="0 0 24 24" fill="${earned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
}

/**
 * Screen 5 — Victory / Result Screen.
 */
export function createResultScreen({
  container,
  appState,
  screenManager,
  onReplaySameMaze
}) {
  container.innerHTML = `
    <div class="screen-center-wrap">
      <div class="editorial-card result-card">
        <div class="result-header">
          <div class="eyebrow">Quest Complete</div>
          <h2 class="editorial-title result-title">Maze Cleared</h2>
          <div id="resultMetaTag" class="result-meta-tag">Explorer • Knight • Dungeon • Medium</div>
        </div>

        <div class="result-rating-row">
          <div id="resultStars" class="result-stars" aria-label="Star Rating"></div>
          <div class="result-score-box">
            <span class="telemetry-key">Final Score</span>
            <strong id="resultScore" class="result-score-val">0</strong>
          </div>
        </div>

        <div class="result-metrics">
          <div class="result-metric-row">
            <span>Steps vs Optimal BFS</span>
            <strong id="resultStepsRatio">-- / --</strong>
          </div>
          <div class="result-metric-row">
            <span>Total Shortest Paths</span>
            <strong id="resultShortestRoutes">--</strong>
          </div>
          <div class="result-metric-row">
            <span>Time Elapsed</span>
            <strong id="resultTime">00:00</strong>
          </div>
          <div class="result-metric-row">
            <span>Hints Used</span>
            <strong id="resultHints">0</strong>
          </div>
          <div class="result-metric-row">
            <span>Wall Shifts</span>
            <strong id="resultShifts">0</strong>
          </div>
        </div>

        <div class="result-actions">
          <button
            id="resultGhostBtn"
            type="button"
            class="btn result-action-full"
            disabled
            title="Coming in Phase 6"
          >
            <span>Ghost Replay</span>
            <span class="muted-tag">Coming in Phase 6</span>
          </button>
          <button id="resultReplayBtn" type="button" class="btn btn-primary">Replay Same Maze</button>
          <button id="resultSetupBtn" type="button" class="btn">New Maze Setup</button>
          <button id="resultLeaderboardBtn" type="button" class="btn">View Leaderboard</button>
          <button id="resultMenuBtn" type="button" class="btn">Main Menu</button>
        </div>
      </div>
    </div>
  `;

  const metaTagEl = container.querySelector('#resultMetaTag');
  const starsEl = container.querySelector('#resultStars');
  const scoreEl = container.querySelector('#resultScore');
  const stepsRatioEl = container.querySelector('#resultStepsRatio');
  const shortestRoutesEl = container.querySelector('#resultShortestRoutes');
  const timeEl = container.querySelector('#resultTime');
  const hintsEl = container.querySelector('#resultHints');
  const shiftsEl = container.querySelector('#resultShifts');

  const replayBtn = container.querySelector('#resultReplayBtn');
  const setupBtn = container.querySelector('#resultSetupBtn');
  const leaderboardBtn = container.querySelector('#resultLeaderboardBtn');
  const menuBtn = container.querySelector('#resultMenuBtn');

  function sync() {
    const { hero, world, mazeConfig, lastResult } = appState.state;
    const session = lastResult && lastResult.completed ? lastResult : null;

    const playerName = (session && session.playerName) || hero.name || 'Explorer';
    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffKey = (session && session.difficulty) || mazeConfig.difficulty || 'MEDIUM';
    const diffLabel = DIFF_LABELS[diffKey] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    metaTagEl.textContent = `${playerName} • ${heroLabel} • ${worldLabel} • ${diffLabel}${dailyTag}`;

    if (!session) {
      starsEl.innerHTML = [1, 2, 3].map(() => buildStarSvg(false)).join('');
      scoreEl.textContent = '0';
      stepsRatioEl.textContent = '-- / --';
      shortestRoutesEl.textContent = '--';
      timeEl.textContent = '00:00';
      hintsEl.textContent = '0';
      shiftsEl.textContent = '0';
      return;
    }

    const stars = Math.max(0, Math.min(3, Number(session.stars) || 0));
    starsEl.innerHTML = [1, 2, 3].map((n) => buildStarSvg(n <= stars)).join('');
    starsEl.setAttribute('aria-label', `${stars} of 3 stars`);
    scoreEl.textContent = String(session.score ?? 0);
    stepsRatioEl.textContent = `${session.steps ?? 0} / ${session.optimalSteps ?? '--'}`;
    shortestRoutesEl.textContent = String(session.shortestPathCount ?? '--');
    timeEl.textContent = formatDuration(session.elapsedSeconds ?? 0);
    hintsEl.textContent = String(session.hintsUsed ?? 0);
    shiftsEl.textContent = String(session.wallShiftsCount ?? 0);
  }

  replayBtn.addEventListener('click', () => onReplaySameMaze());
  setupBtn.addEventListener('click', () => screenManager.goTo('setup'));
  leaderboardBtn.addEventListener('click', () => screenManager.goTo('stats'));
  menuBtn.addEventListener('click', () => screenManager.goTo('menu'));

  return {
    onEnter: sync,
    sync
  };
}
