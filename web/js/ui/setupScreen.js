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

const SIZE_PRESETS = [5, 10, 20, 50, 100];

function clampDim(val) {
  return Math.max(5, Math.min(100, Math.round(Number(val) || 10)));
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
 * Screen 2 — Maze Setup & Interactive 2D <canvas> Wall Editor (5x5 to 100x100).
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
          <!-- Left Column: Generator, Presets, World & Save/Load -->
          <div class="setup-left">
            <section class="field-group">
              <div class="field-label">Quick Size Presets</div>
              <div class="seg-group seg-5" id="setupSizePresets">
                ${SIZE_PRESETS.map((sz) => `
                  <button type="button" class="seg-btn btn-sm" data-size-preset="${sz}">${sz}x${sz}</button>
                `).join('')}
              </div>
            </section>

            <section class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="setupRowsSlider">Rows (5-100)</label>
                <div class="dim-control">
                  <input id="setupRowsInput" class="num-input" type="number" min="5" max="100" value="10" aria-label="Rows">
                </div>
              </div>
              <input id="setupRowsSlider" class="range-input" type="range" min="5" max="100" step="1" value="10">
            </section>

            <section class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="setupColsSlider">Cols (5-100)</label>
                <div class="dim-control">
                  <input id="setupColsInput" class="num-input" type="number" min="5" max="100" value="10" aria-label="Columns">
                </div>
              </div>
              <input id="setupColsSlider" class="range-input" type="range" min="5" max="100" step="1" value="10">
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

          <!-- Right Column: Interactive 2D <canvas> Maze Editor -->
          <div class="setup-right">
            <div class="editor-toolbar">
              <div class="editor-toolbar-left">
                <span class="field-label">2D Wall Editor</span>
                <span id="setupHoverCoord" class="mono-muted">(--, --)</span>
              </div>
              <div class="editor-zoom-controls" aria-label="Editor Canvas Zoom">
                <button id="editorZoomOutBtn" type="button" class="btn btn-sm" title="Zoom Out">-</button>
                <button id="editorZoomResetBtn" type="button" class="btn btn-sm" title="Reset Zoom & Pan">100%</button>
                <button id="editorZoomInBtn" type="button" class="btn btn-sm" title="Zoom In">+</button>
              </div>
            </div>

            <div class="seg-group seg-3 editor-tools-bar">
              <button type="button" class="seg-btn is-active" data-editor-tool="toggleWall">Toggle Wall</button>
              <button type="button" class="seg-btn" data-editor-tool="setStart">Set Start (S)</button>
              <button type="button" class="seg-btn" data-editor-tool="setEnd">Set End (E)</button>
            </div>

            <div id="setupEditorFrame" class="editor-grid-frame">
              <canvas id="setupMazeCanvas" class="editor-canvas" aria-label="Interactive 2D Maze Grid"></canvas>
            </div>

            <div class="editor-legend">
              <span class="legend-item"><i class="legend-swatch sw-start"></i>Start (S)</span>
              <span class="legend-item"><i class="legend-swatch sw-end"></i>Exit (E)</span>
              <span class="legend-item"><i class="legend-swatch sw-wall"></i>Wall (#)</span>
              <span class="legend-item"><i class="legend-swatch sw-floor"></i>Floor (.)</span>
              <span class="field-hint editor-zoom-hint">Scroll to zoom • Drag to pan</span>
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
  const presetBtns = Array.from(container.querySelectorAll('[data-size-preset]'));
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
  const editorFrameEl = container.querySelector('#setupEditorFrame');
  const mazeCanvas = container.querySelector('#setupMazeCanvas');
  const ctx = mazeCanvas.getContext('2d');
  const hoverCoordEl = container.querySelector('#setupHoverCoord');
  const zoomOutBtn = container.querySelector('#editorZoomOutBtn');
  const zoomResetBtn = container.querySelector('#editorZoomResetBtn');
  const zoomInBtn = container.querySelector('#editorZoomInBtn');

  const statusValEl = container.querySelector('#setupStatusValue');
  const pathValEl = container.querySelector('#setupPathValue');
  const routesValEl = container.querySelector('#setupRoutesValue');
  const unsolvableWarnEl = container.querySelector('#setupUnsolvableWarn');

  const backBtn = container.querySelector('#setupBackBtn');
  const nextBtn = container.querySelector('#setupNextBtn');

  let activeTool = 'toggleWall';
  let isBusy = false;

  // Canvas viewport & pan/zoom state
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let lastMazeKey = '';
  let hoverCell = null;

  let pointerDown = false;
  let pointerButton = 0;
  let downX = 0;
  let downY = 0;
  let downPanX = 0;
  let downPanY = 0;
  let didPan = false;

  function getMaxZoom(maze) {
    if (!maze) return 6;
    const maxDim = Math.max(maze.rows || 10, maze.cols || 10);
    return Math.max(4, Math.min(12, Math.round(maxDim / 8) + 2));
  }

  function getCanvasMetrics(maze) {
    const rect = editorFrameEl.getBoundingClientRect();
    const cssW = Math.max(240, Math.round((rect.width || editorFrameEl.clientWidth || 440) - 16));
    const cssH = Math.max(240, Math.round((rect.height || editorFrameEl.clientHeight || 340) - 16));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const rows = maze ? maze.rows : 10;
    const cols = maze ? maze.cols : 10;
    const pad = 10;
    const baseCell = Math.min((cssW - pad * 2) / cols, (cssH - pad * 2) / rows);
    const cellSize = baseCell * zoom;
    const gridW = cellSize * cols;
    const gridH = cellSize * rows;

    const maxPanX = Math.max(0, (gridW - (cssW - pad * 2)) * 0.5 + 24);
    const maxPanY = Math.max(0, (gridH - (cssH - pad * 2)) * 0.5 + 24);
    panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    panY = Math.max(-maxPanY, Math.min(maxPanY, panY));

    const originX = (cssW - gridW) * 0.5 + panX;
    const originY = (cssH - gridH) * 0.5 + panY;

    return { cssW, cssH, dpr, rows, cols, cellSize, gridW, gridH, originX, originY };
  }

  function screenToCell(offsetX, offsetY) {
    const maze = appState.state.currentMaze;
    if (!maze || !maze.grid) return null;
    const m = getCanvasMetrics(maze);
    const col = Math.floor((offsetX - m.originX) / m.cellSize);
    const row = Math.floor((offsetY - m.originY) / m.cellSize);
    if (row < 0 || row >= m.rows || col < 0 || col >= m.cols) {
      return null;
    }
    return { row, col };
  }

  function resetView() {
    zoom = 1;
    panX = 0;
    panY = 0;
    zoomResetBtn.textContent = '100%';
    drawCanvas();
  }

  function setZoom(nextZoom, anchorX = null, anchorY = null) {
    const maze = appState.state.currentMaze;
    const maxZ = getMaxZoom(maze);
    const clamped = Math.max(1, Math.min(maxZ, nextZoom));
    if (Math.abs(clamped - zoom) < 0.001) return;

    if (maze && anchorX !== null && anchorY !== null) {
      const oldM = getCanvasMetrics(maze);
      const gridFracX = (anchorX - oldM.originX) / Math.max(1, oldM.gridW);
      const gridFracY = (anchorY - oldM.originY) / Math.max(1, oldM.gridH);
      zoom = clamped;
      const newM = getCanvasMetrics(maze);
      const targetOriginX = anchorX - gridFracX * newM.gridW;
      const targetOriginY = anchorY - gridFracY * newM.gridH;
      panX = targetOriginX - (newM.cssW - newM.gridW) * 0.5;
      panY = targetOriginY - (newM.cssH - newM.gridH) * 0.5;
    } else {
      zoom = clamped;
    }

    if (zoom <= 1.001) {
      zoom = 1;
      panX = 0;
      panY = 0;
    }
    zoomResetBtn.textContent = `${Math.round(zoom * 100)}%`;
    drawCanvas();
  }

  function drawCanvas() {
    const maze = appState.state.currentMaze;
    if (!maze || !maze.grid || !maze.grid.length || !ctx) {
      return;
    }

    const m = getCanvasMetrics(maze);
    const targetW = Math.round(m.cssW * m.dpr);
    const targetH = Math.round(m.cssH * m.dpr);
    if (mazeCanvas.width !== targetW || mazeCanvas.height !== targetH) {
      mazeCanvas.width = targetW;
      mazeCanvas.height = targetH;
    }
    mazeCanvas.style.width = `${m.cssW}px`;
    mazeCanvas.style.height = `${m.cssH}px`;
    mazeCanvas.dataset.rows = String(m.rows);
    mazeCanvas.dataset.cols = String(m.cols);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(m.dpr, m.dpr);

    // Flat slate canvas background
    ctx.fillStyle = '#15191e';
    ctx.fillRect(0, 0, m.cssW, m.cssH);

    // Outer maze frame border
    ctx.strokeStyle = 'rgba(232, 230, 225, 0.20)';
    ctx.lineWidth = 1;
    ctx.strokeRect(m.originX - 0.5, m.originY - 0.5, m.gridW + 1, m.gridH + 1);

    const drawGridLines = m.cellSize >= 5;
    const rStart = Math.max(0, Math.floor(-m.originY / m.cellSize));
    const rEnd = Math.min(m.rows - 1, Math.ceil((m.cssH - m.originY) / m.cellSize));
    const cStart = Math.max(0, Math.floor(-m.originX / m.cellSize));
    const cEnd = Math.min(m.cols - 1, Math.ceil((m.cssW - m.originX) / m.cellSize));

    for (let r = rStart; r <= rEnd; r++) {
      const y = m.originY + r * m.cellSize;
      for (let c = cStart; c <= cEnd; c++) {
        const x = m.originX + c * m.cellSize;
        const ch = getGridChar(maze.grid, r, c);

        if (ch === '#') {
          ctx.fillStyle = '#3d4450';
          ctx.fillRect(x, y, m.cellSize, m.cellSize);
        } else if (ch === 'S') {
          ctx.fillStyle = 'rgba(124, 156, 191, 0.34)';
          ctx.fillRect(x, y, m.cellSize, m.cellSize);
          ctx.strokeStyle = '#7C9CBF';
          ctx.lineWidth = Math.max(1, Math.min(2, m.cellSize * 0.12));
          ctx.strokeRect(x + 0.5, y + 0.5, Math.max(1, m.cellSize - 1), Math.max(1, m.cellSize - 1));
        } else if (ch === 'E') {
          ctx.fillStyle = 'rgba(192, 138, 114, 0.36)';
          ctx.fillRect(x, y, m.cellSize, m.cellSize);
          ctx.strokeStyle = '#C08A72';
          ctx.lineWidth = Math.max(1, Math.min(2, m.cellSize * 0.12));
          ctx.strokeRect(x + 0.5, y + 0.5, Math.max(1, m.cellSize - 1), Math.max(1, m.cellSize - 1));
        } else {
          ctx.fillStyle = '#1b1f24';
          ctx.fillRect(x, y, m.cellSize, m.cellSize);
        }

        if (drawGridLines) {
          ctx.strokeStyle = 'rgba(232, 230, 225, 0.07)';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(x, y, m.cellSize, m.cellSize);
        }
      }
    }

    // Crisp S and E markers (draw after cells so always visible even at small sizes)
    if (maze.start) {
      const sx = m.originX + maze.start.col * m.cellSize;
      const sy = m.originY + maze.start.row * m.cellSize;
      if (m.cellSize >= 10) {
        ctx.font = `700 ${Math.max(9, Math.floor(m.cellSize * 0.56))}px "Google Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#E8E6E1';
        ctx.fillText('S', sx + m.cellSize * 0.5, sy + m.cellSize * 0.53);
      }
    }
    if (maze.end) {
      const ex = m.originX + maze.end.col * m.cellSize;
      const ey = m.originY + maze.end.row * m.cellSize;
      if (m.cellSize >= 10) {
        ctx.font = `700 ${Math.max(9, Math.floor(m.cellSize * 0.56))}px "Google Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#E8E6E1';
        ctx.fillText('E', ex + m.cellSize * 0.5, ey + m.cellSize * 0.53);
      }
    }

    // Hovered cell outline
    if (hoverCell && hoverCell.row < m.rows && hoverCell.col < m.cols) {
      const hx = m.originX + hoverCell.col * m.cellSize;
      const hy = m.originY + hoverCell.row * m.cellSize;
      ctx.strokeStyle = '#E8E6E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hx + 0.5, hy + 0.5, Math.max(2, m.cellSize - 1), Math.max(2, m.cellSize - 1));
    }

    ctx.restore();
  }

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

    presetBtns.forEach((btn) => {
      const sz = Number(btn.dataset.sizePreset);
      btn.classList.toggle('is-active', mazeConfig.rows === sz && mazeConfig.cols === sz);
    });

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
    if (maze) {
      const dimKey = `${maze.rows}x${maze.cols}`;
      if (dimKey !== lastMazeKey) {
        lastMazeKey = dimKey;
        zoom = 1;
        panX = 0;
        panY = 0;
        zoomResetBtn.textContent = '100%';
      }
    }
    drawCanvas();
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
    requestAnimationFrame(() => drawCanvas());
    await refreshSavedList();
  }

  // Dimension controls (5..100) + quick presets
  function bindDimControls(slider, numInput, key) {
    slider.addEventListener('input', () => {
      const v = clampDim(slider.value);
      numInput.value = String(v);
      appState.setMazeConfig({ [key]: v });
    });
    numInput.addEventListener('input', () => {
      const raw = Number(numInput.value);
      if (!Number.isNaN(raw) && raw >= 5 && raw <= 100) {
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

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sz = clampDim(btn.dataset.sizePreset);
      rowsSlider.value = String(sz);
      rowsInput.value = String(sz);
      colsSlider.value = String(sz);
      colsInput.value = String(sz);
      appState.setMazeConfig({ rows: sz, cols: sz });
      syncControls();
    });
  });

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

  zoomOutBtn.addEventListener('click', () => setZoom(zoom / 1.35));
  zoomInBtn.addEventListener('click', () => setZoom(zoom * 1.35));
  zoomResetBtn.addEventListener('click', resetView);

  mazeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  mazeCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = mazeCanvas.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setZoom(zoom * factor, ox, oy);
  }, { passive: false });

  mazeCanvas.addEventListener('pointerdown', (e) => {
    pointerDown = true;
    pointerButton = e.button;
    downX = e.clientX;
    downY = e.clientY;
    downPanX = panX;
    downPanY = panY;
    didPan = false;
    if (mazeCanvas.setPointerCapture) {
      try { mazeCanvas.setPointerCapture(e.pointerId); } catch {}
    }
  });

  mazeCanvas.addEventListener('pointermove', (e) => {
    const rect = mazeCanvas.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;

    if (pointerDown) {
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      const dist = Math.hypot(dx, dy);
      if (pointerButton === 1 || pointerButton === 2 || (pointerButton === 0 && zoom > 1.02 && dist > 5)) {
        didPan = true;
        panX = downPanX + dx;
        panY = downPanY + dy;
        drawCanvas();
        return;
      }
    }

    const nextHover = screenToCell(ox, oy);
    const prevKey = hoverCell ? `${hoverCell.row},${hoverCell.col}` : '';
    const nextKey = nextHover ? `${nextHover.row},${nextHover.col}` : '';
    if (prevKey !== nextKey) {
      hoverCell = nextHover;
      hoverCoordEl.textContent = nextHover ? `(${nextHover.row}, ${nextHover.col})` : '(--, --)';
      drawCanvas();
    }
  });

  mazeCanvas.addEventListener('pointerup', (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (mazeCanvas.releasePointerCapture) {
      try { mazeCanvas.releasePointerCapture(e.pointerId); } catch {}
    }
    if (e.button === 0 && !didPan) {
      const rect = mazeCanvas.getBoundingClientRect();
      const cell = screenToCell(e.clientX - rect.left, e.clientY - rect.top);
      if (cell) {
        handleCellClick(cell.row, cell.col);
      }
    }
  });

  mazeCanvas.addEventListener('pointerleave', () => {
    if (!pointerDown && hoverCell) {
      hoverCell = null;
      hoverCoordEl.textContent = '(--, --)';
      drawCanvas();
    }
  });

  window.addEventListener('resize', () => {
    if (!container.classList.contains('is-hidden')) {
      drawCanvas();
    }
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
    sync: syncControls,
    getCanvasCellCoords: (row, col) => {
      const maze = appState.state.currentMaze;
      if (!maze) return null;
      const m = getCanvasMetrics(maze);
      return {
        x: m.originX + (col + 0.5) * m.cellSize,
        y: m.originY + (row + 0.5) * m.cellSize
      };
    }
  };
}
