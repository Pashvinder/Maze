/**
 * Crisp 2D <canvas> minimap for MazeQuest 3D.
 * Renders maze walls, floor, Start, Exit, visited trail, Hint marker,
 * directional player arrow, and Fog of War visibility / memory dimming.
 */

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

  function rebuildGridCache(cssW, cssH, dpr, originX, originY, gridW, gridH, cellSize) {
    const maze = currentSession.maze;
    const rows = maze.rows;
    const cols = maze.cols;
    const grid = maze.grid;
    const fogOfWar = Boolean(currentSession.fogOfWar);
    const visibleCells = currentSession.visibleCells || null;

    gridCacheCtx.save();
    gridCacheCtx.scale(dpr, dpr);
    gridCacheCtx.fillStyle = '#0c0c0d';
    gridCacheCtx.fillRect(0, 0, cssW, cssH);

    // Outer 1px border around maze footprint
    gridCacheCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    gridCacheCtx.lineWidth = 1;
    gridCacheCtx.strokeRect(originX - 0.5, originY - 0.5, gridW + 1, gridH + 1);

    const visitedSet = new Set();
    if (Array.isArray(currentSession.moveHistory)) {
      for (let i = 0; i < currentSession.moveHistory.length; i++) {
        const p = currentSession.moveHistory[i];
        visitedSet.add(`${p.row},${p.col}`);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cellSize;
        const y = originY + r * cellSize;
        const ch = getGridChar(grid, r, c);
        const key = `${r},${c}`;

        const isVisible = !fogOfWar || (visibleCells && visibleCells[r] && visibleCells[r][c]);
        const isVisited = visitedSet.has(key);
        const isExplored = exploredCells.has(key);

        if (fogOfWar && !isVisible) {
          if (isVisited || isExplored) {
            gridCacheCtx.fillStyle = ch === '#' ? '#1b1c1f' : '#111214';
            gridCacheCtx.fillRect(x, y, cellSize, cellSize);

            if (isVisited && ch !== '#') {
              gridCacheCtx.fillStyle = 'rgba(224, 180, 103, 0.25)';
              const dotR = Math.max(1.2, cellSize * 0.14);
              gridCacheCtx.beginPath();
              gridCacheCtx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
              gridCacheCtx.fill();
            }
          } else {
            gridCacheCtx.fillStyle = '#080809';
            gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          }
          continue;
        }

        if (ch === '#') {
          gridCacheCtx.fillStyle = '#383b42';
          gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          gridCacheCtx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          gridCacheCtx.fillRect(x, y, cellSize, Math.max(1, Math.floor(cellSize * 0.16)));
        } else {
          gridCacheCtx.fillStyle = '#18191c';
          gridCacheCtx.fillRect(x, y, cellSize, cellSize);
          gridCacheCtx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
          gridCacheCtx.lineWidth = 0.5;
          gridCacheCtx.strokeRect(x, y, cellSize, cellSize);

          if (ch === 'S') {
            gridCacheCtx.fillStyle = 'rgba(88, 204, 140, 0.26)';
            gridCacheCtx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
            gridCacheCtx.strokeStyle = '#58cc8c';
            gridCacheCtx.lineWidth = 1;
            gridCacheCtx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          } else if (ch === 'E') {
            gridCacheCtx.fillStyle = 'rgba(224, 180, 103, 0.30)';
            gridCacheCtx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
            gridCacheCtx.strokeStyle = '#f2c166';
            gridCacheCtx.lineWidth = 1.25;
            gridCacheCtx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          } else if (overlayVisitedMap.has(key)) {
            const layer = overlayVisitedMap.get(key);
            if (layer === 'dfs') {
              gridCacheCtx.fillStyle = 'rgba(245, 158, 11, 0.42)';
            } else if (layer === 'both') {
              gridCacheCtx.fillStyle = 'rgba(22, 163, 74, 0.50)';
            } else {
              gridCacheCtx.fillStyle = 'rgba(56, 189, 248, 0.42)';
            }
            gridCacheCtx.fillRect(x + 1, y + 1, Math.max(1, cellSize - 2), Math.max(1, cellSize - 2));
          } else if (isVisited) {
            gridCacheCtx.fillStyle = 'rgba(224, 180, 103, 0.65)';
            const dotR = Math.max(1.5, cellSize * 0.16);
            gridCacheCtx.beginPath();
            gridCacheCtx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
            gridCacheCtx.fill();
          }
        }
      }
    }

    gridCacheCtx.restore();
    gridDirty = false;
  }

  function render(elapsedSec = 0) {
    if (!dirty && !activeHint) return;
    dirty = false;

    const { cssW, cssH, dpr } = syncCanvasResolution();

    if (!currentSession || !currentSession.maze || !currentSession.maze.grid) {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#0c0c0d';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.restore();
      return;
    }

    const maze = currentSession.maze;
    const rows = maze.rows;
    const cols = maze.cols;
    const fogOfWar = Boolean(currentSession.fogOfWar);

    const pad = 8;
    const availW = cssW - pad * 2;
    const availH = cssH - pad * 2;
    const cellSize = Math.floor(Math.min(availW / cols, availH / rows));
    const gridW = cellSize * cols;
    const gridH = cellSize * rows;
    const originX = Math.floor((cssW - gridW) * 0.5);
    const originY = Math.floor((cssH - gridH) * 0.5);

    if (gridDirty) {
      rebuildGridCache(cssW, cssH, dpr, originX, originY, gridW, gridH, cellSize);
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gridCacheCanvas, 0, 0);
    ctx.scale(dpr, dpr);

    // Draw visited path polyline across explored/visible cells
    if (Array.isArray(currentSession.moveHistory) && currentSession.moveHistory.length > 1) {
      ctx.strokeStyle = fogOfWar ? 'rgba(224, 180, 103, 0.28)' : 'rgba(224, 180, 103, 0.42)';
      ctx.lineWidth = Math.max(1, cellSize * 0.12);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < currentSession.moveHistory.length; i++) {
        const p = currentSession.moveHistory[i];
        const px = originX + (p.col + 0.5) * cellSize;
        const py = originY + (p.row + 0.5) * cellSize;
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
        ctx.strokeStyle = pathObj.color || '#38bdf8';
        ctx.lineWidth = Math.max(1.4, cellSize * (pathObj.widthScale || 0.18));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (pathObj.dashed) {
          ctx.setLineDash([Math.max(2, cellSize * 0.24), Math.max(2, cellSize * 0.18)]);
        }
        ctx.beginPath();
        for (let i = 0; i < pathObj.cells.length; i++) {
          const pt = pathObj.cells[i];
          const px = originX + (pt.col + 0.5) * cellSize;
          const py = originY + (pt.row + 0.5) * cellSize;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw active Hint marker
    if (activeHint) {
      const hx = originX + (activeHint.col + 0.5) * cellSize;
      const hy = originY + (activeHint.row + 0.5) * cellSize;
      const pulse = 0.72 + Math.sin(elapsedSec * 5.0) * 0.28;
      const r = Math.max(3, cellSize * 0.34 * pulse);

      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 209, 102, 0.45)';
      ctx.beginPath();
      ctx.arc(hx, hy, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw directional Player / Multi-Actor Arrows
    const actorsToDraw = (overlayActors && overlayActors.length > 0)
      ? overlayActors
      : (playerFloatPos ? [{ row: playerFloatPos.row, col: playerFloatPos.col, yaw: facingYaw, color: '#f5f5f5' }] : []);

    for (let a = 0; a < actorsToDraw.length; a++) {
      const actor = actorsToDraw[a];
      const px = originX + (actor.col + 0.5) * cellSize;
      const py = originY + (actor.row + 0.5) * cellSize;
      const arrowSize = Math.max(3.4, cellSize * (actorsToDraw.length > 1 ? 0.32 : 0.38));
      const angle = Math.atan2(Math.cos(actor.yaw || 0), Math.sin(actor.yaw || 0));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      ctx.fillStyle = actor.color || '#f5f5f5';
      ctx.strokeStyle = '#0c0c0d';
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

    ctx.restore();
  }

  return {
    resetSession,
    updateState,
    render,
    markDirty: () => {
      dirty = true;
      gridDirty = true;
    }
  };
}
