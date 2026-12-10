import java.util.Random;

public class LivingMaze {

    public static Maze shiftWalls(Maze maze, Position playerPos, int changesCount) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }
        if (playerPos == null || !maze.isInside(playerPos.getRow(), playerPos.getCol())) {
            throw new IllegalArgumentException("Player position is invalid.");
        }

        int targetChanges = changesCount;
        if (targetChanges < 1) {
            targetChanges = 1;
        }

        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        char[][] grid = MazeEditor.copyGrid(maze);
        boolean[][] changed = new boolean[rows][cols];
        Random random = new Random();

        int applied = 0;
        int attempts = 0;
        int maxAttempts = targetChanges * 20;

        while (applied < targetChanges && attempts < maxAttempts) {
            attempts++;
            int r = random.nextInt(rows);
            int c = random.nextInt(cols);

            if ((r == start.getRow() && c == start.getCol()) ||
                (r == end.getRow() && c == end.getCol()) ||
                (r == playerPos.getRow() && c == playerPos.getCol())) {
                continue;
            }

            if (changed[r][c]) {
                continue;
            }

            char original = grid[r][c];
            if (original == '#') {
                grid[r][c] = '.';
            } else if (original == '.') {
                grid[r][c] = '#';
            } else {
                continue;
            }

            SearchResult fromPlayer = PathFinder.bfs(new Maze(grid, playerPos, end));
            SearchResult fromStart = PathFinder.bfs(new Maze(grid, start, end));

            if (fromPlayer.isPathFound() && fromStart.isPathFound()) {
                changed[r][c] = true;
                applied++;
            } else {
                grid[r][c] = original;
            }
        }

        return new Maze(grid, start, end);
    }
}
