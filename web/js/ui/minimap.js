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
  const exploredCells = new Set();

  let currentSession = null;
  let activeHint = null;
  let playerFloatPos = null;
  let facingYaw = 0;
  let dirty = true;

  function syncCanvasResolution() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || canvas.clientWidth || 184));
    const cssH = Math.max(120, Math.round(rect.height || canvas.clientHeight || 184));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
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
    currentSession = session || null;
    activeHint = null;
    playerFloatPos = session && session.playerPos
      ? { row: session.playerPos.row, col: session.playerPos.col }
      : null;
    recordExploration(currentSession);
    dirty = true;
  }

  function updateState({ session, hintPos, yaw, playerCellFloat }) {
    if (session !== undefined) {
      currentSession = session;
      recordExploration(currentSession);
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
    dirty = true;
  }

  function render(elapsedSec = 0) {
    if (!dirty && !activeHint) return;
    dirty = false;

    const { cssW, cssH, dpr } = syncCanvasResolution();
    ctx.save();
    ctx.scale(dpr, dpr);

    // Neutral dark backdrop
    ctx.fillStyle = '#0c0c0d';
    ctx.fillRect(0, 0, cssW, cssH);

    if (!currentSession || !currentSession.maze || !currentSession.maze.grid) {
      ctx.restore();
      return;
    }

    const maze = currentSession.maze;
    const rows = maze.rows;
    const cols = maze.cols;
    const grid = maze.grid;
    const fogOfWar = Boolean(currentSession.fogOfWar);
    const visibleCells = currentSession.visibleCells || null;

    const pad = 8;
    const availW = cssW - pad * 2;
    const availH = cssH - pad * 2;
    const cellSize = Math.floor(Math.min(availW / cols, availH / rows));
    const gridW = cellSize * cols;
    const gridH = cellSize * rows;
    const originX = Math.floor((cssW - gridW) * 0.5);
    const originY = Math.floor((cssH - gridH) * 0.5);

    // Outer 1px border around maze footprint
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(originX - 0.5, originY - 0.5, gridW + 1, gridH + 1);

    const visitedSet = new Set();
    if (Array.isArray(currentSession.moveHistory)) {
      for (let i = 0; i < currentSession.moveHistory.length; i++) {
        const p = currentSession.moveHistory[i];
        visitedSet.add(`${p.row},${p.col}`);
      }
    }

    // Draw maze cells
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
            // Subtly dim previously visited / explored cells
            if (ch === '#') {
              ctx.fillStyle = '#1b1c1f';
            } else {
              ctx.fillStyle = '#111214';
            }
            ctx.fillRect(x, y, cellSize, cellSize);

            if (isVisited && ch !== '#') {
              ctx.fillStyle = 'rgba(224, 180, 103, 0.25)';
              const dotR = Math.max(1.2, cellSize * 0.14);
              ctx.beginPath();
              ctx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            // Unexplored fog
            ctx.fillStyle = '#080809';
            ctx.fillRect(x, y, cellSize, cellSize);
          }
          continue;
        }

        // Currently visible cell
        if (ch === '#') {
          ctx.fillStyle = '#383b42';
          ctx.fillRect(x, y, cellSize, cellSize);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(x, y, cellSize, Math.max(1, Math.floor(cellSize * 0.16)));
        } else {
          ctx.fillStyle = '#18191c';
          ctx.fillRect(x, y, cellSize, cellSize);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(x, y, cellSize, cellSize);

          if (ch === 'S') {
            ctx.fillStyle = 'rgba(88, 204, 140, 0.26)';
            ctx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
            ctx.strokeStyle = '#58cc8c';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          } else if (ch === 'E') {
            ctx.fillStyle = 'rgba(224, 180, 103, 0.30)';
            ctx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
            ctx.strokeStyle = '#f2c166';
            ctx.lineWidth = 1.25;
            ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
          } else if (isVisited) {
            ctx.fillStyle = 'rgba(224, 180, 103, 0.65)';
            const dotR = Math.max(1.5, cellSize * 0.16);
            ctx.beginPath();
            ctx.arc(x + cellSize * 0.5, y + cellSize * 0.5, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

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

    // Draw directional Player Arrow
    if (playerFloatPos) {
      const px = originX + (playerFloatPos.col + 0.5) * cellSize;
      const py = originY + (playerFloatPos.row + 0.5) * cellSize;
      const arrowSize = Math.max(3.6, cellSize * 0.38);
      const angle = Math.atan2(Math.cos(facingYaw), Math.sin(facingYaw));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      ctx.fillStyle = '#f5f5f5';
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
    markDirty: () => { dirty = true; }
  };
}
