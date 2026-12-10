function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildStarsHtml(stars) {
  const count = Math.max(0, Math.min(3, Number(stars) || 0));
  let html = '<span class="table-stars" aria-label="' + count + ' stars">';
  for (let i = 1; i <= 3; i++) {
    const earned = i <= count;
    html += `<svg class="star-icon star-icon-sm${earned ? ' is-earned' : ''}" viewBox="0 0 24 24" fill="${earned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
  }
  html += '</span>';
  return html;
}

/**
 * Screen 6 — Session Stats & Top 20 Leaderboard.
 */
export function createStatsScreen({
  container,
  screenManager,
  api,
  showToast
}) {
  container.innerHTML = `
    <div class="screen-center-wrap">
      <div class="editorial-card stats-card">
        <div class="panel-header">
          <div>
            <div class="eyebrow">Hall of Explorers</div>
            <h2 class="panel-title">Stats &amp; Leaderboard</h2>
          </div>
          <button id="statsRefreshBtn" type="button" class="btn btn-sm">Refresh</button>
        </div>

        <div class="panel-body stats-body">
          <div class="session-stat-strip" aria-label="Session Statistics">
            <div class="session-stat-box">
              <span class="telemetry-key">Mazes Generated</span>
              <strong id="statGenerated" class="session-stat-num">0</strong>
            </div>
            <div class="session-stat-box">
              <span class="telemetry-key">Mazes Solved</span>
              <strong id="statSolved" class="session-stat-num">0</strong>
            </div>
            <div class="session-stat-box">
              <span class="telemetry-key">Mazes Saved</span>
              <strong id="statSaved" class="session-stat-num">0</strong>
            </div>
          </div>

          <div class="stats-toolbar">
            <span class="field-label">Leaderboard Filter</span>
            <div class="stats-filter-tabs" role="tablist" aria-label="Filter Leaderboard by Difficulty">
              <button type="button" class="seg-btn btn-sm is-active" data-stats-filter="ALL">All</button>
              <button type="button" class="seg-btn btn-sm" data-stats-filter="EASY">Easy</button>
              <button type="button" class="seg-btn btn-sm" data-stats-filter="MEDIUM">Medium</button>
              <button type="button" class="seg-btn btn-sm" data-stats-filter="HARD">Hard</button>
            </div>
          </div>

          <div class="leaderboard-wrap">
            <table class="leaderboard-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Score</th>
                  <th>Stars</th>
                  <th>Steps / Optimal</th>
                  <th>Difficulty</th>
                  <th>Size</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody id="statsLeaderboardBody">
                <tr>
                  <td colspan="8" class="empty-table-cell">Loading leaderboard...</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="panel-footer">
          <button id="statsBackBtn" type="button" class="btn btn-primary">Back</button>
        </div>
      </div>
    </div>
  `;

  const generatedEl = container.querySelector('#statGenerated');
  const solvedEl = container.querySelector('#statSolved');
  const savedEl = container.querySelector('#statSaved');
  const filterBtns = Array.from(container.querySelectorAll('[data-stats-filter]'));
  const tbodyEl = container.querySelector('#statsLeaderboardBody');
  const refreshBtn = container.querySelector('#statsRefreshBtn');
  const backBtn = container.querySelector('#statsBackBtn');

  let returnScreen = 'menu';
  let activeFilter = 'ALL';
  let cachedEntries = [];
  let isRefreshing = false;

  function renderTable() {
    filterBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.statsFilter === activeFilter);
    });

    const filtered = activeFilter === 'ALL'
      ? cachedEntries
      : cachedEntries.filter((entry) => String(entry.difficulty || 'MEDIUM').toUpperCase() === activeFilter);

    if (cachedEntries.length === 0) {
      tbodyEl.innerHTML = `
        <tr>
          <td colspan="8" class="empty-table-cell">
            No completed runs recorded yet. Solve a maze in Play Yourself mode to enter the leaderboard.
          </td>
        </tr>
      `;
      return;
    }

    if (filtered.length === 0) {
      const diffWord = activeFilter.charAt(0) + activeFilter.slice(1).toLowerCase();
      tbodyEl.innerHTML = `
        <tr>
          <td colspan="8" class="empty-table-cell">
            No ${escapeHtml(diffWord)} runs recorded yet.
          </td>
        </tr>
      `;
      return;
    }

    tbodyEl.innerHTML = filtered.map((entry, idx) => {
      const diff = String(entry.difficulty || 'MEDIUM');
      const diffLabel = diff.charAt(0) + diff.slice(1).toLowerCase();
      return `
        <tr>
          <td class="mono-muted">${idx + 1}</td>
          <td class="player-col">${escapeHtml(entry.playerName || 'Explorer')}</td>
          <td class="mono-value mono-accent">${entry.score ?? 0}</td>
          <td>${buildStarsHtml(entry.stars)}</td>
          <td class="mono-value">${entry.steps ?? 0} / ${entry.optimalSteps ?? 0}</td>
          <td>${escapeHtml(diffLabel)}</td>
          <td class="mono-muted">${entry.rows ?? 10}x${entry.cols ?? 10}</td>
          <td class="mono-muted">${formatDuration(entry.timeSeconds ?? 0)}</td>
        </tr>
      `;
    }).join('');
  }

  async function refresh() {
    if (isRefreshing) return;
    isRefreshing = true;
    refreshBtn.disabled = true;
    try {
      const data = await api.getStats();
      const stats = data.stats || {};
      cachedEntries = Array.isArray(data.leaderboard) ? data.leaderboard : [];

      generatedEl.textContent = String(stats.mazesGenerated ?? 0);
      solvedEl.textContent = String(stats.mazesSolved ?? 0);
      savedEl.textContent = String(stats.mazesSaved ?? 0);

      renderTable();
    } catch (err) {
      tbodyEl.innerHTML = `
        <tr>
          <td colspan="8" class="empty-table-cell">Failed to load stats: ${escapeHtml(err.message)}</td>
        </tr>
      `;
      showToast(`Stats unavailable: ${err.message}`, 2800);
    } finally {
      isRefreshing = false;
      refreshBtn.disabled = false;
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.statsFilter || 'ALL';
      renderTable();
    });
  });

  async function onEnter(prevId) {
    if (prevId === 'result' || prevId === 'menu') {
      returnScreen = prevId;
    }
    backBtn.textContent = returnScreen === 'result' ? 'Back to Result' : 'Back to Menu';
    await refresh();
  }

  refreshBtn.addEventListener('click', refresh);
  backBtn.addEventListener('click', () => screenManager.goTo(returnScreen));

  return {
    onEnter,
    refresh
  };
}
