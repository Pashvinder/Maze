import { VALID_DIFFICULTIES, VALID_WORLDS, getLocalDateString } from '../state.js';

const WORLD_LABELS = {
  dungeon: 'Dungeon',
  jungle: 'Jungle',
  ice: 'Ice'
};

const DIFFICULTY_LABELS = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard'
};

function clampDim(val) {
  return Math.max(5, Math.min(20, Math.round(Number(val) || 10)));
}

function getGridChar(grid, r, c) {
  const row = grid[r];
  return typeof row === 'string' ? row.charAt(c) : row[c];
}

function isValidMazeFilename(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  const base = trimmed.toLowerCase().endsWith('.txt')
    ? trimmed.slice(0, -4)
    : trimmed;
  return /^[A-Za-z0-9_-]+$/.test(base);
}

/**
 * Screen 2 — Maze Setup & Interactive 2D Wall Editor.
 */
export function createSetupScreen({
  container,
  appState,
  screenManager,
  api,
  onSelectWorld,
  showToast
}) {
  container.innerHTML = `
    <div class="screen-center-wrap">
      <div class="editorial-card setup-card">
        <div class="panel-header">
          <div>
            <div class="eyebrow">Step 2 of 3</div>
            <h2 class="panel-title">Maze Setup &amp; Editor</h2>
          </div>
          <span id="setupDailyBadge" class="badge-pill is-hidden">Daily Challenge</span>
        </div>

        <div class="setup-columns">
          <!-- Left Column: Generator, World & Save/Load -->
          <div class="setup-left">
            <section class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="setupRowsSlider">Rows (5-20)</label>
                <div class="dim-control">
                  <input id="setupRowsInput" class="num-input" type="number" min="5" max="20" value="10" aria-label="Rows">
                </div>
              </div>
              <input id="setupRowsSlider" class="range-input" type="range" min="5" max="20" step="1" value="10">
            </section>

            <section class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="setupColsSlider">Cols (5-20)</label>
                <div class="dim-control">
                  <input id="setupColsInput" class="num-input" type="number" min="5" max="20" value="10" aria-label="Columns">
                </div>
              </div>
              <input id="setupColsSlider" class="range-input" type="range" min="5" max="20" step="1" value="10">
            </section>

            <section class="field-group">
              <div class="field-label">Difficulty</div>
              <div class="seg-group seg-3">
                ${VALID_DIFFICULTIES.map((d) => `
                  <button type="button" class="seg-btn" data-setup-diff="${d}">${DIFFICULTY_LABELS[d]}</button>
                `).join('')}
              </div>
            </section>

            <section class="field-group">
              <div class="field-label">World Biome</div>
              <div class="seg-group seg-3">
                ${VALID_WORLDS.map((w) => `
                  <button type="button" class="seg-btn" data-setup-world="${w}">${WORLD_LABELS[w]}</button>
                `).join('')}
              </div>
            </section>

            <div class="setup-gen-actions">
              <button id="setupGenerateBtn" type="button" class="btn btn-primary">Generate Maze</button>
              <button id="setupDailyBtn" type="button" class="btn">Daily Challenge</button>
            </div>

            <section class="save-load-box">
              <div class="field-label">Save / Load Maze</div>
              <div class="inline-field-row">
                <input
                  id="setupSaveNameInput"
                  class="text-input"
                  type="text"
                  maxlength="40"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="maze-name"
                  aria-label="Maze file name"
                >
                <button id="setupSaveBtn" type="button" class="btn">Save</button>
              </div>
              <div class="inline-field-row">
                <select id="setupLoadSelect" class="select-input" aria-label="Saved mazes list">
                  <option value="">No saved mazes</option>
                </select>
                <button id="setupLoadBtn" type="button" class="btn">Load</button>
              </div>
            </section>
          </div>

          <!-- Right Column: Interactive 2D Maze Editor -->
          <div class="setup-right">
            <div class="editor-toolbar">
              <span class="field-label">2D Wall Editor</span>
              <div class="seg-group seg-3 editor-tools">
                <button type="button" class="seg-btn is-active" data-editor-tool="toggleWall">Toggle Wall</button>
                <button type="button" class="seg-btn" data-editor-tool="setStart">Set Start (S)</button>
                <button type="button" class="seg-btn" data-editor-tool="setEnd">Set End (E)</button>
              </div>
            </div>

            <div class="editor-grid-frame">
              <div id="setupMazeGrid" class="editor-grid" role="grid" aria-label="Interactive 2D Maze Grid"></div>
            </div>

            <div class="editor-legend">
              <span class="legend-item"><i class="legend-swatch sw-start"></i>Start (S)</span>
              <span class="legend-item"><i class="legend-swatch sw-end"></i>Exit (E)</span>
              <span class="legend-item"><i class="legend-swatch sw-wall"></i>Wall (#)</span>
              <span class="legend-item"><i class="legend-swatch sw-floor"></i>Floor (.)</span>
            </div>

            <div class="telemetry-bar" aria-live="polite">
              <div class="telemetry-item">
                <span class="telemetry-key">Status</span>
                <strong id="setupStatusValue" class="telemetry-val">--</strong>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-key">Shortest Path</span>
                <strong id="setupPathValue" class="telemetry-val">--</strong>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-key">Shortest Routes</span>
                <strong id="setupRoutesValue" class="telemetry-val">--</strong>
              </div>
            </div>

            <div id="setupUnsolvableWarn" class="inline-warning is-hidden" role="alert">
              No path from Start to Exit — edit walls or regenerate
            </div>
          </div>
        </div>

        <div class="panel-footer">
          <button id="setupBackBtn" type="button" class="btn">Back: Hero</button>
          <button id="setupNextBtn" type="button" class="btn btn-primary">Next: Select Mode</button>
        </div>
      </div>
    </div>
  `;

  const dailyBadge = container.querySelector('#setupDailyBadge');
  const rowsSlider = container.querySelector('#setupRowsSlider');
  const rowsInput = container.querySelector('#setupRowsInput');
  const colsSlider = container.querySelector('#setupColsSlider');
  const colsInput = container.querySelector('#setupColsInput');
  const diffBtns = Array.from(container.querySelectorAll('[data-setup-diff]'));
  const worldBtns = Array.from(container.querySelectorAll('[data-setup-world]'));
  const generateBtn = container.querySelector('#setupGenerateBtn');
  const dailyBtn = container.querySelector('#setupDailyBtn');

  const saveNameInput = container.querySelector('#setupSaveNameInput');
  const saveBtn = container.querySelector('#setupSaveBtn');
  const loadSelect = container.querySelector('#setupLoadSelect');
  const loadBtn = container.querySelector('#setupLoadBtn');

  const toolBtns = Array.from(container.querySelectorAll('[data-editor-tool]'));
  const mazeGridEl = container.querySelector('#setupMazeGrid');
  const statusValEl = container.querySelector('#setupStatusValue');
  const pathValEl = container.querySelector('#setupPathValue');
  const routesValEl = container.querySelector('#setupRoutesValue');
  const unsolvableWarnEl = container.querySelector('#setupUnsolvableWarn');

  const backBtn = container.querySelector('#setupBackBtn');
  const nextBtn = container.querySelector('#setupNextBtn');

  let activeTool = 'toggleWall';
  let isBusy = false;

  function syncControls() {
    const { world, mazeConfig, currentMaze } = appState.state;

    rowsSlider.value = String(mazeConfig.rows);
    if (document.activeElement !== rowsInput) {
      rowsInput.value = String(mazeConfig.rows);
    }
    colsSlider.value = String(mazeConfig.cols);
    if (document.activeElement !== colsInput) {
      colsInput.value = String(mazeConfig.cols);
    }

    diffBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.setupDiff === mazeConfig.difficulty);
    });
    worldBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.setupWorld === world);
    });
    toolBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.editorTool === activeTool);
    });

    if (mazeConfig.isDaily) {
      dailyBadge.textContent = mazeConfig.dailyDate
        ? `Daily • ${mazeConfig.dailyDate}`
        : 'Daily Challenge';
      dailyBadge.classList.remove('is-hidden');
    } else {
      dailyBadge.classList.add('is-hidden');
    }

    if (!currentMaze) {
      statusValEl.textContent = '--';
      statusValEl.className = 'telemetry-val';
      pathValEl.textContent = '--';
      routesValEl.textContent = '--';
      unsolvableWarnEl.classList.add('is-hidden');
      nextBtn.disabled = true;
      return;
    }

    const solvable = Boolean(currentMaze.solvable);
    statusValEl.textContent = solvable ? 'Solvable' : 'Unsolvable';
    statusValEl.className = `telemetry-val ${solvable ? 'is-ok' : 'is-bad'}`;
    pathValEl.textContent = solvable ? `${currentMaze.shortestPathLength} steps` : '--';
    routesValEl.textContent = solvable ? `${currentMaze.shortestPathCount}` : '0';

    unsolvableWarnEl.classList.toggle('is-hidden', solvable);
    generateBtn.disabled = isBusy;
    dailyBtn.disabled = isBusy;
    saveBtn.disabled = isBusy;
    loadBtn.disabled = isBusy || !loadSelect.value;
    backBtn.disabled = isBusy;
    nextBtn.disabled = !solvable || isBusy;
  }

  function renderGrid() {
    const maze = appState.state.currentMaze;
    if (!maze || !maze.grid || !maze.grid.length) {
      mazeGridEl.innerHTML = '';
      syncControls();
      return;
    }

    const rows = maze.rows;
    const cols = maze.cols;
    mazeGridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    mazeGridEl.style.aspectRatio = `${cols} / ${rows}`;
    mazeGridEl.style.width = rows > cols
      ? `${Math.max(96, Math.round(320 * (cols / rows)))}px`
      : '100%';

    const frag = document.createDocumentFragment();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = getGridChar(maze.grid, r, c);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'editor-cell';
        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.dataset.cell = ch;

        if (ch === '#') {
          btn.classList.add('is-wall');
          btn.setAttribute('aria-label', `Row ${r} Col ${c} Wall`);
        } else if (ch === 'S') {
          btn.classList.add('is-start');
          btn.textContent = 'S';
          btn.setAttribute('aria-label', `Row ${r} Col ${c} Start`);
        } else if (ch === 'E') {
          btn.classList.add('is-end');
          btn.textContent = 'E';
          btn.setAttribute('aria-label', `Row ${r} Col ${c} Exit`);
        } else {
          btn.classList.add('is-floor');
          btn.setAttribute('aria-label', `Row ${r} Col ${c} Floor`);
        }

        frag.appendChild(btn);
      }
    }
    mazeGridEl.innerHTML = '';
    mazeGridEl.appendChild(frag);
    syncControls();
  }

  async function refreshSavedList(selectFile = null) {
    try {
      const files = await api.listMazes();
      const prevSelected = selectFile || loadSelect.value;
      loadSelect.innerHTML = '';

      if (!files.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No saved mazes';
        loadSelect.appendChild(opt);
        loadBtn.disabled = true;
        return;
      }

      for (const file of files) {
        const opt = document.createElement('option');
        opt.value = file;
        opt.textContent = file;
        loadSelect.appendChild(opt);
      }

      if (prevSelected && files.includes(prevSelected)) {
        loadSelect.value = prevSelected;
      } else {
        loadSelect.value = files[0];
      }
      loadBtn.disabled = false;
    } catch (err) {
      showToast(`Failed to list saved mazes: ${err.message}`, 2800);
    }
  }

  async function handleCellClick(row, col) {
    if (isBusy) return;
    const maze = appState.state.currentMaze;
    if (!maze || !maze.grid) return;

    const currentChar = getGridChar(maze.grid, row, col);
    if (activeTool === 'toggleWall' && (currentChar === 'S' || currentChar === 'E')) {
      showToast('Cannot place a wall on Start (S) or Exit (E).', 2200);
      return;
    }
    if (activeTool === 'setStart' && currentChar === 'E') {
      showToast('Start (S) cannot be placed on Exit (E).', 2200);
      return;
    }
    if (activeTool === 'setEnd' && currentChar === 'S') {
      showToast('Exit (E) cannot be placed on Start (S).', 2200);
      return;
    }

    isBusy = true;
    syncControls();
    try {
      const updated = await api.editMaze(activeTool, row, col);
      appState.setCurrentMaze(updated);
      appState.setMazeConfig({ isDaily: false, dailyDate: '' });
      renderGrid();
    } catch (err) {
      showToast(`Edit failed: ${err.message}`, 2600);
    } finally {
      isBusy = false;
      syncControls();
    }
  }

  async function onEnter() {
    if (!appState.state.currentMaze) {
      try {
        const maze = await api.getMaze();
        appState.setCurrentMaze(maze);
      } catch (err) {
        showToast(`Failed to fetch maze: ${err.message}`, 2800);
      }
    }
    renderGrid();
    await refreshSavedList();
  }

  // Event listeners
  function bindDimControls(slider, numInput, key) {
    slider.addEventListener('input', () => {
      const v = clampDim(slider.value);
      numInput.value = String(v);
      appState.setMazeConfig({ [key]: v });
    });
    numInput.addEventListener('input', () => {
      const raw = Number(numInput.value);
      if (!Number.isNaN(raw) && raw >= 5 && raw <= 20) {
        const v = clampDim(raw);
        slider.value = String(v);
        appState.setMazeConfig({ [key]: v });
      }
    });
    numInput.addEventListener('blur', () => {
      const v = clampDim(numInput.value);
      numInput.value = String(v);
      slider.value = String(v);
      appState.setMazeConfig({ [key]: v });
    });
  }

  bindDimControls(rowsSlider, rowsInput, 'rows');
  bindDimControls(colsSlider, colsInput, 'cols');

  diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.setMazeConfig({ difficulty: btn.dataset.setupDiff });
      syncControls();
    });
  });

  worldBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectWorld(btn.dataset.setupWorld);
      syncControls();
    });
  });

  toolBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTool = btn.dataset.editorTool;
      syncControls();
    });
  });

  mazeGridEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.editor-cell');
    if (!cell) return;
    handleCellClick(Number(cell.dataset.row), Number(cell.dataset.col));
  });

  generateBtn.addEventListener('click', async () => {
    if (isBusy) return;
    const rows = clampDim(rowsInput.value);
    const cols = clampDim(colsInput.value);
    const diff = appState.state.mazeConfig.difficulty;
    isBusy = true;
    syncControls();
    screenManager.showLoading('Generating Maze...');
    try {
      const maze = await api.generateMaze(rows, cols, diff);
      appState.setMazeConfig({ rows, cols, isDaily: false, dailyDate: '' });
      appState.setCurrentMaze(maze);
      renderGrid();
      showToast(`Generated ${rows}x${cols} ${DIFFICULTY_LABELS[diff]} maze`, 2000);
    } catch (err) {
      showToast(`Generate failed: ${err.message}`, 3000);
    } finally {
      isBusy = false;
      screenManager.hideLoading();
      syncControls();
    }
  });

  dailyBtn.addEventListener('click', async () => {
    if (isBusy) return;
    const rows = clampDim(rowsInput.value);
    const cols = clampDim(colsInput.value);
    const today = getLocalDateString();
    isBusy = true;
    syncControls();
    screenManager.showLoading('Generating Daily Challenge...');
    try {
      const maze = await api.generateDaily(rows, cols, today);
      appState.setMazeConfig({
        rows: maze.rows,
        cols: maze.cols,
        difficulty: 'MEDIUM',
        isDaily: true,
        dailyDate: maze.dailyDate || today
      });
      appState.setCurrentMaze(maze);
      renderGrid();
      showToast(`Loaded Daily Challenge (${maze.dailyDate || today})`, 2200);
    } catch (err) {
      showToast(`Daily Challenge failed: ${err.message}`, 3000);
    } finally {
      isBusy = false;
      screenManager.hideLoading();
      syncControls();
    }
  });

  saveBtn.addEventListener('click', async () => {
    if (isBusy) return;
    const rawName = saveNameInput.value.trim();
    if (!isValidMazeFilename(rawName)) {
      showToast("Enter a valid name using letters, numbers, '-' or '_'.", 2600);
      saveNameInput.focus();
      return;
    }

    isBusy = true;
    syncControls();
    try {
      const res = await api.saveMaze(rawName);
      const savedFile = (res && res.file ? res.file.split('/').pop() : null)
        || (rawName.toLowerCase().endsWith('.txt') ? rawName : `${rawName}.txt`);
      await refreshSavedList(savedFile);
      showToast(`Saved ${savedFile}`, 2200);
    } catch (err) {
      showToast(`Save failed: ${err.message}`, 2800);
    } finally {
      isBusy = false;
      syncControls();
    }
  });

  loadBtn.addEventListener('click', async () => {
    if (isBusy) return;
    const selected = loadSelect.value;
    if (!selected) {
      showToast('Select a saved maze file first.', 2200);
      return;
    }

    isBusy = true;
    syncControls();
    screenManager.showLoading(`Loading ${selected}...`);
    try {
      const maze = await api.loadMaze(selected);
      appState.setMazeConfig({
        rows: maze.rows,
        cols: maze.cols,
        isDaily: false,
        dailyDate: ''
      });
      appState.setCurrentMaze(maze);
      renderGrid();
      showToast(`Loaded ${selected}`, 2000);
    } catch (err) {
      showToast(`Load failed: ${err.message}`, 2800);
    } finally {
      isBusy = false;
      screenManager.hideLoading();
      syncControls();
    }
  });

  saveNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !isBusy) {
      e.preventDefault();
      saveBtn.click();
    }
  });

  backBtn.addEventListener('click', () => {
    if (isBusy) return;
    screenManager.goTo('hero');
  });
  nextBtn.addEventListener('click', () => {
    if (isBusy) return;
    const maze = appState.state.currentMaze;
    if (!maze || !maze.solvable) {
      showToast('Maze must be solvable before continuing.', 2400);
      return;
    }
    screenManager.goTo('mode');
  });

  appState.subscribe(() => syncControls());
  syncControls();

  return {
    onEnter,
    sync: syncControls
  };
}
