# MazeQuest 3D — Project Rules

These non-negotiable rules apply to every phase of **MazeQuest 3D**.

## 1. Preserve the 9 Original Java Files Unmodified
Do **not** modify a single line of the 9 original Java files:
- `Main.java`
- `Maze.java`
- `MazeDisplay.java`
- `MazeFileHandler.java`
- `MazeGenerator.java`
- `PathFinder.java`
- `Position.java`
- `SearchResult.java`
- `InvalidMazeException.java`

Keep all 9 files in their original root directory and default package so `java Main` continues to work identically. The original state is pinned by the `v0-original` Git tag and can be verified anytime with:
```sh
git diff v0-original -- Main.java Maze.java MazeDisplay.java MazeFileHandler.java MazeGenerator.java PathFinder.java Position.java SearchResult.java InvalidMazeException.java
```

## 2. Never Force-Push or Overwrite Remote History
Never run force-pushes or overwrite/rewrite existing remote commits without stopping and obtaining explicit confirmation from the project owner first.

## 3. Never Store Secrets in Files, Scripts, or Remotes
Never write any GitHub token, password, API key, or other secret into any file, script, or Git remote URL. Always use the system's existing Git credentials / credential helper.

## 4. Keep All New Java Code Beginner-Level
All future `.java` files added to the repository must remain beginner-level:
- Use simple classes, basic loops, and standard collections.
- **No** Java streams.
- **No** lambdas.
- **No** external Java frameworks.
- **No** `@Override` annotations.

## 5. Keep Frontend Libraries & 3D Assets Offline and Properly Credited
All frontend libraries (including Three.js) and 3D/media assets (models, textures, audio) must live locally inside this repository (`web/vendor/` and `web/assets/`) so the project runs completely offline without external network dependencies. Every external library or asset must have a free licence (CC0 / MIT) and be documented in `CREDITS.md`.
