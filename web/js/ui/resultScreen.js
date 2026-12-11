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

function getGridChar(grid, r, c) {
  const row = grid[r];
  return typeof row === 'string' ? row.charAt(c) : row[c];
}

function drawComparisonCanvas(canvas, session) {
  if (!canvas || !session || !session.maze || !session.maze.grid) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(200, Math.round(rect.width || canvas.clientWidth || 286));
  const cssH = Math.max(200, Math.round(rect.height || canvas.clientHeight || 286));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, cssW, cssH);

  const maze = session.maze;
  const rows = maze.rows;
  const cols = maze.cols;
  const grid = maze.grid;

  const pad = 10;
  const cellSize = Math.floor(Math.min((cssW - pad * 2) / cols, (cssH - pad * 2) / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const originX = Math.floor((cssW - gridW) * 0.5);
  const originY = Math.floor((cssH - gridH) * 0.5);

  ctx.strokeStyle = 'rgba(232, 230, 225, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(originX - 0.5, originY - 0.5, gridW + 1, gridH + 1);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = originX + c * cellSize;
      const y = originY + r * cellSize;
      const ch = getGridChar(grid, r, c);

      if (ch === '#') {
        ctx.fillStyle = '#3d4450';
        ctx.fillRect(x, y, cellSize, cellSize);
        if (cellSize >= 6) {
          ctx.fillStyle = 'rgba(232, 230, 225, 0.06)';
          ctx.fillRect(x, y, cellSize, Math.max(1, Math.floor(cellSize * 0.16)));
        }
      } else {
        ctx.fillStyle = '#1b1f24';
        ctx.fillRect(x, y, cellSize, cellSize);
        if (cellSize >= 6) {
          ctx.strokeStyle = 'rgba(232, 230, 225, 0.05)';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(x, y, cellSize, cellSize);
        }

        if (ch === 'S') {
          ctx.fillStyle = 'rgba(124, 156, 191, 0.28)';
          ctx.fillRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
          ctx.strokeStyle = '#7C9CBF';
          ctx.lineWidth = 1;
          if (cellSize >= 5) {
            ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          }
        } else if (ch === 'E') {
          ctx.fillStyle = 'rgba(192, 138, 114, 0.30)';
          ctx.fillRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
          ctx.strokeStyle = '#C08A72';
          ctx.lineWidth = 1.25;
          if (cellSize >= 5) {
            ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          }
        }
      }
    }
  }

  const moveHistory = Array.isArray(session.moveHistory) ? session.moveHistory : [];
  const optimalPath = Array.isArray(session.optimalPath) ? session.optimalPath : [];
  const bothPresent = moveHistory.length >= 2 && optimalPath.length >= 2;
  const shift = bothPresent ? Math.max(1, cellSize * 0.08) : 0;

  // 1. Optimal BFS Path in Dusty Blue (#7C9CBF)
  if (optimalPath.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#7C9CBF';
    ctx.lineWidth = Math.max(2.2, cellSize * 0.24);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < optimalPath.length; i++) {
      const p = optimalPath[i];
      const px = originX + (p.col + 0.5) * cellSize - shift;
      const py = originY + (p.row + 0.5) * cellSize - shift;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2. Your Path (moveHistory) in Muted Clay / Warm Off-White dashed stroke
  if (moveHistory.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#C08A72';
    ctx.lineWidth = Math.max(2.2, cellSize * 0.22);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < moveHistory.length; i++) {
      const p = moveHistory[i];
      const px = originX + (p.col + 0.5) * cellSize + shift;
      const py = originY + (p.row + 0.5) * cellSize + shift;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.strokeStyle = '#E8E6E1';
    ctx.lineWidth = Math.max(1.2, cellSize * 0.12);
    ctx.setLineDash([Math.max(3, cellSize * 0.28), Math.max(2, cellSize * 0.18)]);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp S and E markers above path lines
  if (cellSize >= 9) {
    ctx.font = `700 ${Math.max(8, Math.floor(cellSize * 0.45))}px "Google Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = getGridChar(grid, r, c);
        if (ch === 'S' || ch === 'E') {
          const cx = originX + (c + 0.5) * cellSize;
          const cy = originY + (r + 0.5) * cellSize;
          ctx.fillStyle = '#E8E6E1';
          ctx.fillText(ch, cx, cy);
        }
      }
    }
  }

  ctx.restore();
}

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
  onRunRace,
  onStartGhostReplay,
  onCompare3D
}) {
  let activePlaySession = null;
  let isLaunching = false;

  async function runGuardedAction(fn) {
    if (isLaunching || !fn) return;
    isLaunching = true;
    const actionBtns = Array.from(container.querySelectorAll('.result-actions button'));
    actionBtns.forEach((b) => { b.disabled = true; });
    try {
      await fn();
    } finally {
      isLaunching = false;
      // Restore non-permanently-disabled buttons if still on result screen
      if (!container.classList.contains('is-hidden')) {
        sync();
      }
    }
  }

  function renderPlayResult(session) {
    activePlaySession = session;
    const { hero, world, mazeConfig } = appState.state;
    const playerName = (session && session.playerName) || hero.name || 'Explorer';
    const heroLabel = HERO_LABELS[hero.modelId] || 'Knight';
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    const diffKey = (session && session.difficulty) || mazeConfig.difficulty || 'MEDIUM';
    const diffLabel = DIFF_LABELS[diffKey] || 'Medium';
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';

    const stars = session ? Math.max(0, Math.min(3, Number(session.stars) || 0)) : 0;
    const starsHtml = [1, 2, 3].map((n) => buildStarSvg(n <= stars)).join('');

    const canGhostReplay = Boolean(
      session &&
      session.maze &&
      Array.isArray(session.moveHistory) &&
      session.moveHistory.length >= 2
    );
    const canCompare3D = Boolean(
      session &&
      session.maze &&
      ((Array.isArray(session.moveHistory) && session.moveHistory.length >= 1) ||
        (Array.isArray(session.optimalPath) && session.optimalPath.length >= 1))
    );

    const playerSteps = session ? (session.steps ?? Math.max(0, (session.moveHistory?.length || 1) - 1)) : 0;
    const optimalSteps = session
      ? (session.optimalSteps ?? Math.max(0, (session.optimalPath?.length || 1) - 1))
      : '--';
    const shortestRoutes = session ? (session.shortestPathCount ?? '--') : '--';

    container.innerHTML = `
      <div class="screen-center-wrap">
        <div class="editorial-card result-card result-card-play">
          <div class="result-header">
            <div class="eyebrow">Quest Complete</div>
            <h2 class="editorial-title result-title">Maze Cleared</h2>
            <div class="result-meta-tag">${escapeHtml(playerName)} • ${heroLabel} • ${worldLabel} • ${diffLabel}${dailyTag}</div>
          </div>

          <div class="result-play-grid">
            <div class="result-play-col">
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
                  <strong>${session ? `${playerSteps} / ${optimalSteps}` : '-- / --'}</strong>
                </div>
                <div class="result-metric-row">
                  <span>Total Shortest Paths</span>
                  <strong>${shortestRoutes}</strong>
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
                  class="btn btn-primary"
                  ${canGhostReplay ? '' : 'disabled'}
                >
                  Ghost Replay
                </button>
                <button
                  id="resultCompare3dBtn"
                  type="button"
                  class="btn"
                  ${canCompare3D ? '' : 'disabled'}
                >
                  Compare in 3D
                </button>
                <button id="resultReplayBtn" type="button" class="btn">Replay Same Maze</button>
                <button id="resultSetupBtn" type="button" class="btn">New Maze Setup</button>
                <button id="resultLeaderboardBtn" type="button" class="btn">View Leaderboard</button>
                <button id="resultMenuBtn" type="button" class="btn">Main Menu</button>
              </div>
            </div>

            <div class="result-compare-card">
              <div class="result-compare-head">
                <span class="panel-heading">Path Comparison</span>
                <span class="mono-muted">Routes: ${shortestRoutes}</span>
              </div>
              <div class="result-compare-canvas-wrap">
                <canvas id="resultCompareCanvas" width="286" height="286" aria-label="2D Path Comparison Map"></canvas>
              </div>
              <div class="compare-map-legend">
                <div class="compare-map-legend-row">
                  <span class="legend-item"><i class="legend-swatch sw-player-path"></i>Your Path</span>
                  <strong class="mono-value">${session ? `${playerSteps} steps` : '--'}</strong>
                </div>
                <div class="compare-map-legend-row">
                  <span class="legend-item"><i class="legend-swatch sw-optimal-path"></i>Optimal BFS</span>
                  <strong class="mono-value">${session ? `${optimalSteps} steps` : '--'}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const compareCanvas = container.querySelector('#resultCompareCanvas');
    if (session && compareCanvas) {
      drawComparisonCanvas(compareCanvas, session);
      requestAnimationFrame(() => drawComparisonCanvas(compareCanvas, session));
    }

    const ghostBtn = container.querySelector('#resultGhostBtn');
    if (ghostBtn && canGhostReplay) {
      ghostBtn.addEventListener('click', () => runGuardedAction(() => onStartGhostReplay && onStartGhostReplay(session)));
    }

    const compare3dBtn = container.querySelector('#resultCompare3dBtn');
    if (compare3dBtn && canCompare3D) {
      compare3dBtn.addEventListener('click', () => runGuardedAction(() => onCompare3D && onCompare3D(session)));
    }

    container.querySelector('#resultReplayBtn').addEventListener('click', () => runGuardedAction(() => onReplaySameMaze()));
    container.querySelector('#resultSetupBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('setup');
    });
    container.querySelector('#resultLeaderboardBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('stats');
    });
    container.querySelector('#resultMenuBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('menu');
    });
  }

  function renderSolveResult(payload) {
    activePlaySession = null;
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
      runGuardedAction(() => onWatchSolveAgain && onWatchSolveAgain(algo));
    });
    container.querySelector('#solveResultPlayBtn').addEventListener('click', () => {
      runGuardedAction(() => (onPlaySameMaze ? onPlaySameMaze() : onReplaySameMaze()));
    });
    container.querySelector('#solveResultRaceBtn').addEventListener('click', () => {
      runGuardedAction(() => onRunRace && onRunRace());
    });
    container.querySelector('#solveResultSetupBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('setup');
    });
  }

  function renderRaceResult(payload) {
    activePlaySession = null;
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
      runGuardedAction(() => onRunRace && onRunRace());
    });
    container.querySelector('#raceResultPlayBtn').addEventListener('click', () => {
      runGuardedAction(() => (onPlaySameMaze ? onPlaySameMaze() : onReplaySameMaze()));
    });
    container.querySelector('#raceResultSetupBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('setup');
    });
    container.querySelector('#raceResultMenuBtn').addEventListener('click', () => {
      if (!isLaunching) screenManager.goTo('menu');
    });
  }

  function onResize() {
    if (!activePlaySession || container.classList.contains('is-hidden')) return;
    const compareCanvas = container.querySelector('#resultCompareCanvas');
    if (compareCanvas) {
      drawComparisonCanvas(compareCanvas, activePlaySession);
    }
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
    onResize,
    sync
  };
}
