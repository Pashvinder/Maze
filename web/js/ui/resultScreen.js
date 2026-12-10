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

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ALGO_FULL_LABELS = {
  BFS: 'BFS (Breadth-First Search)',
  DFS: 'DFS (Depth-First Search)'
};

/**
 * Screen 5 — Victory / Result Screen (Play Mode, Auto Solve Summary, Race Result).
 */
export function createResultScreen({
  container,
  appState,
  screenManager,
  onReplaySameMaze,
  onWatchSolveAgain,
  onPlaySameMaze,
  onRunRace
}) {
  function renderPlayResult(session) {
    const { hero, world, mazeConfig } = appState.state;
    const playerName = (session && session.playerName) || hero.name || 'Explorer';
    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffKey = (session && session.difficulty) || mazeConfig.difficulty || 'MEDIUM';
    const diffLabel = DIFF_LABELS[diffKey] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    const stars = session ? Math.max(0, Math.min(3, Number(session.stars) || 0)) : 0;
    const starsHtml = [1, 2, 3].map((n) => buildStarSvg(n <= stars)).join('');

    container.innerHTML = `
      <div class="screen-center-wrap">
        <div class="editorial-card result-card">
          <div class="result-header">
            <div class="eyebrow">Quest Complete</div>
            <h2 class="editorial-title result-title">Maze Cleared</h2>
            <div class="result-meta-tag">${escapeHtml(playerName)} • ${heroLabel} • ${worldLabel} • ${diffLabel}${dailyTag}</div>
          </div>

          <div class="result-rating-row">
            <div class="result-stars" aria-label="${stars} of 3 stars">${starsHtml}</div>
            <div class="result-score-box">
              <span class="telemetry-key">Final Score</span>
              <strong class="result-score-val">${session ? (session.score ?? 0) : 0}</strong>
            </div>
          </div>

          <div class="result-metrics">
            <div class="result-metric-row">
              <span>Steps vs Optimal BFS</span>
              <strong>${session ? `${session.steps ?? 0} / ${session.optimalSteps ?? '--'}` : '-- / --'}</strong>
            </div>
            <div class="result-metric-row">
              <span>Total Shortest Paths</span>
              <strong>${session ? (session.shortestPathCount ?? '--') : '--'}</strong>
            </div>
            <div class="result-metric-row">
              <span>Time Elapsed</span>
              <strong>${formatDuration(session ? (session.elapsedSeconds ?? 0) : 0)}</strong>
            </div>
            <div class="result-metric-row">
              <span>Hints Used</span>
              <strong>${session ? (session.hintsUsed ?? 0) : 0}</strong>
            </div>
            <div class="result-metric-row">
              <span>Wall Shifts</span>
              <strong>${session ? (session.wallShiftsCount ?? 0) : 0}</strong>
            </div>
          </div>

          <div class="result-actions">
            <button
              id="resultGhostBtn"
              type="button"
              class="btn result-action-full"
              disabled
              title="Coming in Task 4"
            >
              <span>Ghost Replay</span>
              <span class="muted-tag">Phase 6 Replay</span>
            </button>
            <button id="resultReplayBtn" type="button" class="btn btn-primary">Replay Same Maze</button>
            <button id="resultSetupBtn" type="button" class="btn">New Maze Setup</button>
            <button id="resultLeaderboardBtn" type="button" class="btn">View Leaderboard</button>
            <button id="resultMenuBtn" type="button" class="btn">Main Menu</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#resultReplayBtn').addEventListener('click', () => onReplaySameMaze());
    container.querySelector('#resultSetupBtn').addEventListener('click', () => screenManager.goTo('setup'));
    container.querySelector('#resultLeaderboardBtn').addEventListener('click', () => screenManager.goTo('stats'));
    container.querySelector('#resultMenuBtn').addEventListener('click', () => screenManager.goTo('menu'));
  }

  function renderSolveResult(payload) {
    const { hero, world, mazeConfig } = appState.state;
    const algo = String(payload.algo || payload.data?.result?.algorithmName || 'BFS').toUpperCase();
    const res = payload.data?.result || {};
    const routes = payload.data?.shortestPathCount ?? 0;
    const directions = Array.isArray(res.directions) ? res.directions : [];

    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffLabel = DIFF_LABELS[mazeConfig.difficulty] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    const dirsHtml = directions.length > 0
      ? directions.map((dir, i) => `<span class="direction-step-item is-done">${i + 1}. ${escapeHtml(dir)}</span>`).join('')
      : '<span class="field-hint">Start and Exit occupy the same cell (0 moves).</span>';

    container.innerHTML = `
      <div class="screen-center-wrap">
        <div class="editorial-card result-card">
          <div class="result-header">
            <div class="eyebrow">Auto Solve Complete</div>
            <h2 class="editorial-title result-title">${escapeHtml(algo)} Solution</h2>
            <div class="result-meta-tag">${escapeHtml(hero.name || 'Explorer')} • ${heroLabel} • ${worldLabel} • ${mazeConfig.rows}x${mazeConfig.cols} ${diffLabel}${dailyTag}</div>
          </div>

          <div class="result-metrics">
            <div class="result-metric-row">
              <span>Algorithm</span>
              <strong>${escapeHtml(ALGO_FULL_LABELS[algo] || algo)}</strong>
            </div>
            <div class="result-metric-row">
              <span>Path Length</span>
              <strong>${res.pathLength ?? 0} steps</strong>
            </div>
            <div class="result-metric-row">
              <span>Cells Visited</span>
              <strong>${res.visitedCount ?? 0}</strong>
            </div>
            <div class="result-metric-row">
              <span>Total Shortest Paths</span>
              <strong>${routes}</strong>
            </div>
          </div>

          <div class="result-directions-box">
            <span class="telemetry-key">Step-by-Step Directions (${directions.length} moves)</span>
            <div id="resultDirectionsList" class="result-directions-list">${dirsHtml}</div>
          </div>

          <div class="result-actions">
            <button id="solveResultWatchBtn" type="button" class="btn btn-primary">Watch Again</button>
            <button id="solveResultPlayBtn" type="button" class="btn">Play This Maze Yourself</button>
            <button id="solveResultRaceBtn" type="button" class="btn">Run BFS vs DFS Race</button>
            <button id="solveResultSetupBtn" type="button" class="btn">New Maze Setup</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#solveResultWatchBtn').addEventListener('click', () => {
      if (onWatchSolveAgain) onWatchSolveAgain(algo);
    });
    container.querySelector('#solveResultPlayBtn').addEventListener('click', () => {
      if (onPlaySameMaze) onPlaySameMaze();
      else onReplaySameMaze();
    });
    container.querySelector('#solveResultRaceBtn').addEventListener('click', () => {
      if (onRunRace) onRunRace();
    });
    container.querySelector('#solveResultSetupBtn').addEventListener('click', () => screenManager.goTo('setup'));
  }

  function renderRaceResult(payload) {
    const { hero, world, mazeConfig } = appState.state;
    const bfs = payload.data?.bfs || {};
    const dfs = payload.data?.dfs || {};
    const routes = payload.data?.shortestPathCount ?? 0;

    const bfsFound = Boolean(bfs.pathFound);
    const dfsFound = Boolean(dfs.pathFound);
    const bfsLen = Number(bfs.pathLength ?? 0);
    const dfsLen = Number(dfs.pathLength ?? 0);
    const dfsOptimal = dfsFound && bfsFound && dfsLen === bfsLen;
    const dfsExtra = dfsFound && bfsFound ? Math.max(0, dfsLen - bfsLen) : 0;

    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffLabel = DIFF_LABELS[mazeConfig.difficulty] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    container.innerHTML = `
      <div class="screen-center-wrap">
        <div class="editorial-card result-card result-card-wide">
          <div class="result-header">
            <div class="eyebrow">Algorithm Comparison</div>
            <h2 class="editorial-title result-title">BFS vs DFS Race</h2>
            <div class="result-meta-tag">${escapeHtml(hero.name || 'Explorer')} • ${heroLabel} • ${worldLabel} • ${mazeConfig.rows}x${mazeConfig.cols} ${diffLabel}${dailyTag}</div>
          </div>

          <table class="race-compare-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th class="race-col-bfs">BFS (Breadth-First)</th>
                <th class="race-col-dfs">DFS (Depth-First)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Path Found</td>
                <td class="mono-value">${bfsFound ? 'Yes' : 'No'}</td>
                <td class="mono-value">${dfsFound ? 'Yes' : 'No'}</td>
              </tr>
              <tr>
                <td>Path Length</td>
                <td class="mono-value">${bfsLen} steps</td>
                <td class="mono-value">${dfsLen} steps</td>
              </tr>
              <tr>
                <td>Cells Visited</td>
                <td class="mono-value">${bfs.visitedCount ?? 0}</td>
                <td class="mono-value">${dfs.visitedCount ?? 0}</td>
              </tr>
              <tr>
                <td>Optimal Shortest Path?</td>
                <td class="mono-value">${bfsFound ? 'Yes (Guaranteed)' : 'No'}</td>
                <td class="mono-value">${dfsOptimal ? 'Yes' : (dfsFound ? `No (+${dfsExtra} extra)` : 'No')}</td>
              </tr>
            </tbody>
          </table>

          <div class="result-metrics">
            <div class="result-metric-row">
              <span>Shortest Routes Count</span>
              <strong>${routes}</strong>
            </div>
          </div>

          <p class="result-takeaway">
            BFS always guarantees the shortest path; DFS explores deeply and finds any valid path.
          </p>

          <div class="result-actions">
            <button id="raceResultAgainBtn" type="button" class="btn btn-primary">Race Again</button>
            <button id="raceResultPlayBtn" type="button" class="btn">Play This Maze Yourself</button>
            <button id="raceResultSetupBtn" type="button" class="btn">New Maze Setup</button>
            <button id="raceResultMenuBtn" type="button" class="btn">Main Menu</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#raceResultAgainBtn').addEventListener('click', () => {
      if (onRunRace) onRunRace();
    });
    container.querySelector('#raceResultPlayBtn').addEventListener('click', () => {
      if (onPlaySameMaze) onPlaySameMaze();
      else onReplaySameMaze();
    });
    container.querySelector('#raceResultSetupBtn').addEventListener('click', () => screenManager.goTo('setup'));
    container.querySelector('#raceResultMenuBtn').addEventListener('click', () => screenManager.goTo('menu'));
  }

  function sync() {
    const last = appState.state.lastResult;
    if (last && last.type === 'solve') {
      renderSolveResult(last);
      return;
    }
    if (last && last.type === 'race') {
      renderRaceResult(last);
      return;
    }
    const session = last && last.completed ? last : null;
    renderPlayResult(session);
  }

  return {
    onEnter: sync,
    sync
  };
}
