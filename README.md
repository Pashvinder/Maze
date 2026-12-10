# MazeQuest 3D

**MazeQuest 3D** pairs a beginner-level Java pathfinding engine (`com.sun.net.httpserver.HttpServer` + BFS/DFS solvers) with a **100% offline Three.js 3D game frontend** served locally with zero external network dependencies.

---

## Quick Start

### 1. 3D Web Mode (Recommended)
Double-click **`start-3d.bat`** on Windows, or compile and run from a terminal in the repository root:

```sh
javac -d build *.java
java -cp build GameServer
```

Then open [http://localhost:8080](http://localhost:8080) in your browser. You can optionally pass a custom port as the first argument (`java -cp build GameServer 9090`).

### 2. Original Terminal Mode
Double-click **`start-terminal.bat`** on Windows, or run:

```sh
javac -d build *.java
java -cp build Main
```

All 9 original console Java files remain unmodified in the root directory so the original CLI workflow runs identically.

---

## Architecture

| Layer | Files / Directories | Role |
| --- | --- | --- |
| **Original 9 Unmodified Java Files** | `Main`, `Maze`, `MazeDisplay`, `MazeFileHandler`, `MazeGenerator`, `PathFinder`, `Position`, `SearchResult`, `InvalidMazeException` | Core maze representation, generator, file I/O, terminal UI, and BFS/DFS pathfinders preserved untouched from `v0-original`. |
| **New Beginner-Level Java Backend** | `MazeEditor`, `LevelGenerator`, `PathCounter`, `AnimatedSearchResult`, `SearchAnimator`, `LivingMaze`, `LeaderboardEntry`, `GameSession`, `JsonUtil`, `GameServer` | Difficulty-scaled maze generation, daily deterministic seeds, interactive editing, shortest-path counting, animated BFS/DFS traces, shifting walls, scoring/leaderboard persistence, JSON serialization, and REST/static HTTP server. |
| **Offline 3D Frontend** | `web/vendor/three/`, `web/js/engine/`, `web/js/ui/`, `web/assets/` | Vendored Three.js r175 runtime, CC0 `.glb` heroes & props, 1K PBR biome textures, instanced 3D maze renderer, search-wave visualizer, dual ghost replay, minimap, procedural Web Audio synthesizer, and 6-screen UI router. |

---

## Key Features

- **3 Atmospheric Biomes:** Dungeon (torched flagstone vaults), Jungle (overgrown ruin sanctum), and Ice (carved glacier cavern) with custom lighting, fog, and ambient particles.
- **3 Customizable Animated Heroes:** Knight, Ranger, and Mage `.glb` rigs with interactive 3D turntable inspection, custom name, and outfit color swatch recoloring.
- **Interactive Wall Editor & Persistence:** Click-to-toggle walls, move Start (`S`) and Exit (`E`), live solvability & shortest-route counter, plus Save/Load to `mazes/*.txt`.
- **Daily Challenge:** Deterministic date-seeded daily maze generator consistent across sessions on the same calendar date.
- **Play Yourself Mode:** Smooth grid-synced WASD/Arrow movement with 1-step input prefetching, intro camera flyover, Follow/Overview camera toggle, Fog of War (torch visibility radius + memory dimming), Living Maze (walls shift every 5 steps while keeping the maze solvable), and BFS Hints.
- **Auto Solve (BFS / DFS):** Animated 3D search exploration wave followed by illuminated shortest/discovered path, step-by-step direction feed, and 3D hero traversal (`0.5x`–`4x` playback controls).
- **BFS vs DFS Race:** Head-to-head lockstep exploration waves and dual 3D hero sprints comparing Breadth-First optimality against Depth-First exploration.
- **2D & 3D Path Comparison + Dual Ghost Replay:** Post-run side-by-side 2D/3D path comparison against Optimal BFS and translucent Ghost Replay with optional Optimal BFS ghost race.
- **100% Offline Procedural Web Audio:** Synthesized footsteps (biome-tinted), UI clicks, wall bumps, crystalline hint pings, stone-grinding wall shifts, rate-limited search ticks, victory arpeggio, and smooth biome ambience.
- **Session Stats & Leaderboard:** Persistent top-20 leaderboard (`data/leaderboard.txt`) with Easy/Medium/Hard difficulty filtering and session counters.
- **High & Low Graphics Presets:** High preset with ACES Filmic tone mapping, soft shadows, PMREM reflections, and half-res UnrealBloomPass; Low preset tuned for smooth 60 FPS on integrated GPUs.

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `W A S D` / `Arrow Keys` | Move Hero |
| `H` | Request BFS Hint |
| `C` | Toggle Follow / Overview Camera |
| `Space` | Skip Intro Flyover / Play-Pause Playback |
| `M` | Toggle Sound Mute |
| `Esc` | Pause / Close Overlay |
| `?` | Toggle Controls Guide |

---

## Documentation & Rules

- Asset and library licensing details: [CREDITS.md](./CREDITS.md)
- Engineering and preservation guidelines: [PROJECT_RULES.md](./PROJECT_RULES.md)
