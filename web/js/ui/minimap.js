/**
 * Crisp 2D <canvas> minimap for MazeQuest 3D.
 * Renders maze walls, floor, Start, Exit, visited trail, Hint marker,
 * directional player arrow, Fog of War visibility / memory dimming,
 * and automatic 25x25 player-centered radar window on mazes > 25x25.
 */

const RADAR_WINDOW = 25;

function getGridChar(grid, r, c) {
  const row = grid[r];
  if (typeof row === 'string') {
    return row.charAt(c);
  }
  return row[c];
}

export function createMinimap({ canvas }) {
  const ctx = canvas.getContext('2d');
  const gridCacheCanvas = document.createElement('canvas');
  const gridCacheCtx = gridCacheCanvas.getContext('2d');
  const exploredCells = new Set();
  const overlayVisitedMap = new Map();

  let currentSession = null;
  let activeHint = null;
  let playerFloatPos = null;
  let facingYaw = 0;
  let overlayPaths = [];
  let overlayActors = null;
  let dirty = true;
  let gridDirty = true;
  let cachedViewR0 = -999;
  let cachedViewC0 = -999;

  function syncCanvasResolution() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || canvas.clientWidth || 184));
    const cssH = Math.max(120, Math.round(rect.height || canvas.clientHeight || 184));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      gridCacheCanvas.width = targetW;
      gridCacheCanvas.height = targetH;
      gridDirty = true;
    }
    return { cssW, cssH, dpr };
  }

  function recordExploration(session) {
    if (!session || !session.maze) return;
    const rows = session.maze.rows;
    const cols = session.maze.cols;
    const vis = session.visibleCells;

    if (session.fogOfWar && vis) {
      for (let r = 0; r < rows; r++) {
        if (!vis[r]) continue;
        for (let c = 0; c < cols; c++) {
          if (vis[r][c]) {
            exploredCells.add(`${r},${c}`);
          }
        }
      }
    }

    if (Array.isArray(session.moveHistory)) {
      for (let i = 0; i < session.moveHistory.length; i++) {
        const p = session.moveHistory[i];
        exploredCells.add(`${p.row},${p.col}`);
      }
    }
  }

  function resetSession(session) {
    exploredCells.clear();
    overlayVisitedMap.clear();
    overlayPaths = [];
    overlayActors = null;
    currentSession = session || null;
    activeHint = null;
    playerFloatPos = session && session.playerPos
      ? { row: session.playerPos.row, col: session.playerPos.col }
      : null;
    cachedViewR0 = -999;
    cachedViewC0 = -999;
    recordExploration(currentSession);
    dirty = true;
    gridDirty = true;
  }

  function updateState({
    session,
    hintPos,
    yaw,
    playerCellFloat,
    visitedCells,
    addVisitedTile,
    paths,
    actors
  }) {
    if (session !== undefined) {
      currentSession = session;
      recordExploration(currentSession);
      gridDirty = true;
    }
    if (hintPos !== undefined) {
      activeHint = hintPos;
    }
    if (yaw !== undefined) {
      facingYaw = yaw;
    }
    if (playerCellFloat !== undefined) {
      playerFloatPos = playerCellFloat;
    } else if (currentSession && currentSession.playerPos) {
      playerFloatPos = {
        row: currentSession.playerPos.row,
        col: currentSession.playerPos.col
      };
    }
    if (visitedCells !== undefined) {
      overlayVisitedMap.clear();
      if (Array.isArray(visitedCells)) {
        for (let i = 0; i < visitedCells.length; i++) {
          const item = visitedCells[i];
          if (item) {
            overlayVisitedMap.set(`${item.row},${item.col}`, item.layer || 'bfs');
          }
        }
      }
      gridDirty = true;
    }
    if (addVisitedTile) {
      const key = `${addVisitedTile.row},${addVisitedTile.col}`;
      if (!addVisitedTile.layer || addVisitedTile.layer === 'none') {
        overlayVisitedMap.delete(key);
      } else {
        overlayVisitedMap.set(key, addVisitedTile.layer);
      }
      gridDirty = true;
    }
    if (paths !== undefined) {
      overlayPaths = Array.isArray(paths) ? paths : [];
    }
    if (actors !== undefined) {
      overlayActors = Array.isArray(actors) ? actors : null;
    }
    dirty = true;
  }

  function computeRadarWindow(maze) {
    const rows = maze.rows;
    const cols = maze.cols;
    const isRadar = rows > RADAR_WINDOW || cols > RADAR_WINDOW;
    const winRows = rows > RADAR_WINDOW ? RADAR_WINDOW : rows;
    const winCols = cols > RADAR_WINDOW ? RADAR_WINDOW : cols;

    let focusR = 0;
    let focusC = 0;
    if (playerFloatPos) {
      focusR = playerFloatPos.row;
      focusC = playerFloatPos.col;
    } else if (overlayActors && overlayActors.length > 0) {
      focusR = overlayActors[0].row;
      focusC = overlayActors[0].col;
    } else if (currentSession && currentSession.playerPos) {
      focusR = currentSession.playerPos.row;
      focusC = currentSession.playerPos.col;
    } else if (maze.start) {
      focusR = maze.start.row;
      focusC = maze.start.col;
    }

    const viewR0 = rows > RADAR_WINDOW
      ? Math.max(0, Math.min(rows - winRows, focusR - (winRows - 1) * 0.5))
      : 0;
    const viewC0 = cols > RADAR_WINDOW
      ? Math.max(0, Math.min(cols - winCols, focusC - (winCols - 1) * 0.5))
      : 0;

    return { isRadar, winRows, winCols, viewR0, viewC0 };
  }

  function rebuildGridCache(cssW, cssH, dpr, originX, originY, gridW, gridH, cellSize, winInfo) {
    const maze = currentSession.maze;
    const rows = maze.rows;
    const cols = maze.cols;
    const grid = maze.grid;
    const fogOfWar = Boolean(currentSession.fogOfWar);
    const visibleCells = currentSession.visibleCells || null;
    const { winRows, winCols, viewR0, viewC0 } = winInfo;

    gridCacheCtx.save();
    gridCacheCtx.scale(dpr, dpr);
    gridCacheCtx.fillStyle = '#14171c';
    gridCacheCtx.fillRect(0, 0, cssW, cssH);

    // Clip cells strictly to the radar frame
    gridCacheCtx.save();
    gridCacheCtx.beginPath();
    gridCacheCtx.rect(originX, originY, gridW, gridH);
    gridCacheCtx.clip();

    const visitedSet = new Set();
    if (Array.isArray(currentSession.moveHistory)) {
      for (let i = 0; i < currentSession.moveHistory.length; i++) {
        const p = currentSession.moveHistory[i];
        visitedSet.add(`${p.row},${p.col}`);
      }
    }

    const rStart = Math.max(0, Math.floor(viewR0));
    const rEnd = Math.min(rows - 1, Math.ceil(viewR0 + winRows));
    const cStart = Math.max(0, Math.floor(viewC0));
    const cEnd = Math.min(cols - 1, Math.ceil(viewC0 + winCols));

    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const x = originX + (c - viewC0) * cellSize;
        const y = originY + (r - viewR0) * cellSize;
        const ch = getGridChar(grid, r, c);
        const key = `${r},${c}`;

        const isVisible = !fogOfWar || (visibleCells && visibleCells[r] && visibleCells[r][c]);
        const isVisited = visitedSet.has(key);
        const isExplored = exploredCells.has(key);

        if (fogOfWar && !isVisible) {
          if (isVisited || isExplored) {
            gridCacheCtx.fillStyle = ch === '#' ? '#262b33' : '#181c22';
            gridCacheCtx.fillRect(x, y, cellSize, cellSize);

            if (isVisited && ch !== '#') {
              gridCacheCtx.fillStyle = 'rgba(124, 156, 191, 0.35)';
              const dotR = Math.max(1.2, cellSize * 0.14);
              gridCacheCtx.beginPath();
              gridCacheCtx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
              gridCacheCtx.fill();
            }
          } else {
            gridCacheCtx.fillStyle = '#0e1115';
            gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          }
          continue;
        }

        if (ch === '#') {
          gridCacheCtx.fillStyle = '#3b424c';
          gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          gridCacheCtx.fillStyle = 'rgba(232, 230, 225, 0.08)';
          gridCacheCtx.fillRect(x, y, cellSize, Math.max(1, Math.floor(cellSize * 0.16)));
        } else {
          gridCacheCtx.fillStyle = '#1b1f24';
          gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          gridCacheCtx.strokeStyle = 'rgba(232, 230, 225, 0.05)';
          gridCacheCtx.lineWidth = 0.5;
          gridCacheCtx.strokeRect(x, y, cellSize, cellSize);

          if (ch === 'S') {
            gridCacheCtx.fillStyle = 'rgba(124, 156, 191, 0.30)';
            gridCacheCtx.fillRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
            gridCacheCtx.strokeStyle = '#7C9CBF';
            gridCacheCtx.lineWidth = 1;
            gridCacheCtx.strokeRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
          } else if (ch === 'E') {
            gridCacheCtx.fillStyle = 'rgba(192, 138, 114, 0.36)';
            gridCacheCtx.fillRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
            gridCacheCtx.strokeStyle = '#C08A72';
            gridCacheCtx.lineWidth = 1.25;
            gridCacheCtx.strokeRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
          } else if (overlayVisitedMap.has(key)) {
            const layer = overlayVisitedMap.get(key);
            if (layer === 'dfs') {
              gridCacheCtx.fillStyle = 'rgba(192, 138, 114, 0.45)';
            } else if (layer === 'both') {
              gridCacheCtx.fillStyle = 'rgba(143, 173, 158, 0.52)';
            } else {
              gridCacheCtx.fillStyle = 'rgba(124, 156, 191, 0.45)';
            }
            gridCacheCtx.fillRect(x + 0.5, y + 0.5, Math.max(1, cellSize - 1), Math.max(1, cellSize - 1));
          } else if (isVisited) {
            gridCacheCtx.fillStyle = 'rgba(124, 156, 191, 0.65)';
            const dotR = Math.max(1.2, cellSize * 0.16);
            gridCacheCtx.beginPath();
            gridCacheCtx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
            gridCacheCtx.fill();
          }
        }
      }
    }

    gridCacheCtx.restore();

    // Outer 1px border around maze/radar viewport
    gridCacheCtx.strokeStyle = 'rgba(232, 230, 225, 0.16)';
    gridCacheCtx.lineWidth = 1;
    gridCacheCtx.strokeRect(originX - 0.5, originY - 0.5, gridW + 1, gridH + 1);

    gridCacheCtx.restore();
    cachedViewR0 = viewR0;
    cachedViewC0 = viewC0;
    gridDirty = false;
  }

  function drawExitBorderArrow(originX, originY, gridW, gridH, cellSize, winInfo, exitCell) {
    if (!exitCell) return;
    const { viewR0, viewC0, winRows, winCols } = winInfo;
    const inView =
      exitCell.row >= viewR0 &&
      exitCell.row < viewR0 + winRows &&
      exitCell.col >= viewC0 &&
      exitCell.col < viewC0 + winCols;
    if (inView) return;

    const ex = originX + (exitCell.col + 0.5 - viewC0) * cellSize;
    const ey = originY + (exitCell.row + 0.5 - viewR0) * cellSize;
    const cx = originX + gridW * 0.5;
    const cy = originY + gridH * 0.5;
    const dx = ex - cx;
    const dy = ey - cy;
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return;

    const halfW = gridW * 0.5 - 6;
    const halfH = gridH * 0.5 - 6;
    const scaleX = Math.abs(dx) > 1e-4 ? halfW / Math.abs(dx) : 1e9;
    const scaleY = Math.abs(dy) > 1e-4 ? halfH / Math.abs(dy) : 1e9;
    const scale = Math.min(scaleX, scaleY);

    const ax = cx + dx * scale;
    const ay = cy + dy * scale;
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = '#C08A72';
    ctx.strokeStyle = '#1B1F24';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4.5, -4.5);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function render(elapsedSec = 0) {
    if (!dirty && !activeHint) return;
    dirty = false;

    const { cssW, cssH, dpr } = syncCanvasResolution();

    if (!currentSession || !currentSession.maze || !currentSession.maze.grid) {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.restore();
      return;
    }

    const maze = currentSession.maze;
    const fogOfWar = Boolean(currentSession.fogOfWar);
    const winInfo = computeRadarWindow(maze);
    const { winRows, winCols, viewR0, viewC0, isRadar } = winInfo;

    const pad = 8;
    const availW = cssW - pad * 2;
    const availH = cssH - pad * 2;
    const cellSize = Math.floor(Math.min(availW / winCols, availH / winRows));
    const gridW = cellSize * winCols;
    const gridH = cellSize * winRows;
    const originX = Math.floor((cssW - gridW) * 0.5);
    const originY = Math.floor((cssH - gridH) * 0.5);

    if (
      gridDirty ||
      Math.abs(viewR0 - cachedViewR0) > 0.005 ||
      Math.abs(viewC0 - cachedViewC0) > 0.005
    ) {
      rebuildGridCache(cssW, cssH, dpr, originX, originY, gridW, gridH, cellSize, winInfo);
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gridCacheCanvas, 0, 0);
    ctx.scale(dpr, dpr);

    // Clip overlays inside radar bounds
    ctx.save();
    ctx.beginPath();
    ctx.rect(originX, originY, gridW, gridH);
    ctx.clip();

    // Draw visited path polyline across explored/visible cells
    if (Array.isArray(currentSession.moveHistory) && currentSession.moveHistory.length > 1) {
      ctx.strokeStyle = fogOfWar ? 'rgba(124, 156, 191, 0.32)' : 'rgba(124, 156, 191, 0.52)';
      ctx.lineWidth = Math.max(1, cellSize * 0.12);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < currentSession.moveHistory.length; i++) {
        const p = currentSession.moveHistory[i];
        const px = originX + (p.col + 0.5 - viewC0) * cellSize;
        const py = originY + (p.row + 0.5 - viewR0) * cellSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Draw overlay comparison / solver paths
    if (overlayPaths.length > 0) {
      for (let pIdx = 0; pIdx < overlayPaths.length; pIdx++) {
        const pathObj = overlayPaths[pIdx];
        if (!pathObj || !Array.isArray(pathObj.cells) || pathObj.cells.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = pathObj.color || '#7C9CBF';
        ctx.lineWidth = Math.max(1.4, cellSize * (pathObj.widthScale || 0.18));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (pathObj.dashed) {
          ctx.setLineDash([Math.max(2, cellSize * 0.24), Math.max(2, cellSize * 0.18)]);
        }
        ctx.beginPath();
        for (let i = 0; i < pathObj.cells.length; i++) {
          const pt = pathObj.cells[i];
          const px = originX + (pt.col + 0.5 - viewC0) * cellSize;
          const py = originY + (pt.row + 0.5 - viewR0) * cellSize;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw active Hint marker
    if (activeHint) {
      const hx = originX + (activeHint.col + 0.5 - viewC0) * cellSize;
      const hy = originY + (activeHint.row + 0.5 - viewR0) * cellSize;
      const pulse = 0.72 + Math.sin(elapsedSec * 5.0) * 0.28;
      const r = Math.max(3, cellSize * 0.34 * pulse);

      ctx.strokeStyle = '#7C9CBF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(124, 156, 191, 0.45)';
      ctx.beginPath();
      ctx.arc(hx, hy, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw directional Player / Multi-Actor Arrows
    const actorsToDraw = (overlayActors && overlayActors.length > 0)
      ? overlayActors
      : (playerFloatPos ? [{ row: playerFloatPos.row, col: playerFloatPos.col, yaw: facingYaw, color: '#E8E6E1' }] : []);

    for (let a = 0; a < actorsToDraw.length; a++) {
      const actor = actorsToDraw[a];
      const px = originX + (actor.col + 0.5 - viewC0) * cellSize;
      const py = originY + (actor.row + 0.5 - viewR0) * cellSize;
      const arrowSize = Math.max(3.4, cellSize * (actorsToDraw.length > 1 ? 0.32 : 0.38));
      const angle = Math.atan2(Math.cos(actor.yaw || 0), Math.sin(actor.yaw || 0));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      ctx.fillStyle = actor.color || '#E8E6E1';
      ctx.strokeStyle = '#1B1F24';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(arrowSize, 0);
      ctx.lineTo(-arrowSize * 0.72, -arrowSize * 0.68);
      ctx.lineTo(-arrowSize * 0.35, 0);
      ctx.lineTo(-arrowSize * 0.72, arrowSize * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore(); // unclip

    // Radar Exit directional arrow when Exit is outside the 25x25 radar window
    if (isRadar) {
      drawExitBorderArrow(originX, originY, gridW, gridH, cellSize, winInfo, maze.end);
    }

    ctx.restore();
  }

  return {
    resetSession,
    updateState,
    render,
    markDirty: () => {
      dirty = true;
      gridDirty = true;
    },
    getWindowInfo: () => (currentSession && currentSession.maze ? computeRadarWindow(currentSession.maze) : null)
  };
}
