/**
 * MazeQuest 3D REST API Client
 * Thin offline fetch wrapper around GameServer endpoints (/api/*).
 */

async function requestJson(url, options = {}) {
  const fetchOptions = {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  };

  if (options.body !== undefined) {
    fetchOptions.body = typeof options.body === 'string'
      ? options.body
      : JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch {
    const err = new Error('Unable to reach server. Verify MazeQuest 3D server is running.');
    err.status = 0;
    throw err;
  }

  let data = null;
  try {
    data = await response.json();
  } catch (parseErr) {
    const err = new Error(`Invalid response from ${url} (HTTP ${response.status})`);
    err.status = response.status;
    throw err;
  }

  if (!response.ok || (data && data.ok === false)) {
    const message = (data && data.error) ? data.error : `Request failed with HTTP ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export async function checkHealth() {
  return requestJson('/api/health');
}

export async function getMaze() {
  const data = await requestJson('/api/maze');
  return data.maze;
}

export async function generateMaze(rows = 10, cols = 10, difficulty = 'MEDIUM') {
  const data = await requestJson('/api/maze/generate', {
    method: 'POST',
    body: { rows, cols, difficulty }
  });
  return data.maze;
}

export async function generateDaily(rows = 10, cols = 10, date = '') {
  const data = await requestJson('/api/maze/daily', {
    method: 'POST',
    body: { rows, cols, date }
  });
  if (data.maze && data.date) {
    data.maze.dailyDate = data.date;
  }
  return data.maze;
}

export async function editMaze(actionOrOpts, row, col, isWall) {
  const payload = typeof actionOrOpts === 'object' && actionOrOpts !== null
    ? actionOrOpts
    : { action: actionOrOpts, row, col, isWall };

  const data = await requestJson('/api/maze/edit', {
    method: 'POST',
    body: payload
  });
  return data.maze;
}

export async function listMazes() {
  const data = await requestJson('/api/maze/list');
  return data.files || [];
}

export async function saveMaze(name) {
  return requestJson('/api/maze/save', {
    method: 'POST',
    body: { name }
  });
}

export async function loadMaze(name) {
  const data = await requestJson('/api/maze/load', {
    method: 'POST',
    body: { name }
  });
  return data.maze;
}

export async function solveMaze(algo = 'BFS') {
  return requestJson(`/api/solve?algo=${encodeURIComponent(algo)}`);
}

export async function raceMaze() {
  return requestJson('/api/race');
}

export async function raceAlgorithms() {
  return raceMaze();
}

export async function startSession(opts = {}) {
  const payload = {
    playerName: opts.playerName || 'Explorer',
    difficulty: opts.difficulty || 'MEDIUM',
    fogOfWar: Boolean(opts.fogOfWar),
    livingMaze: Boolean(opts.livingMaze ?? opts.livingMazeEnabled)
  };
  const data = await requestJson('/api/session/start', {
    method: 'POST',
    body: payload
  });
  return data.session;
}

export async function getSessionState() {
  const data = await requestJson('/api/session/state');
  return data.session;
}

export async function movePlayer(direction) {
  return requestJson('/api/session/move', {
    method: 'POST',
    body: { direction }
  });
}

export async function requestHint() {
  return requestJson('/api/session/hint', {
    method: 'POST',
    body: {}
  });
}

export async function getStats() {
  return requestJson('/api/stats');
}
