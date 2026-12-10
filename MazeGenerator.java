import java.util.Random;

public class MazeGenerator {

    public static final int MIN_SIZE = 5;
    public static final int MAX_SIZE = 20;
    private static final double WALL_PROBABILITY = 0.30;
    private static final int MAX_ATTEMPTS = 100;

    public static Maze generateMaze(int rows, int cols) {
        if (rows < MIN_SIZE || rows > MAX_SIZE || cols < MIN_SIZE || cols > MAX_SIZE) {
            throw new IllegalArgumentException(
                "Dimensions must be between " + MIN_SIZE + " and " + MAX_SIZE + ".");
        }

        Random random = new Random();
        Position start = new Position(0, 0);
        Position end = new Position(rows - 1, cols - 1);

        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            char[][] grid = new char[rows][cols];

            for (int r = 0; r < rows; r++) {
                for (int c = 0; c < cols; c++) {
                    if (random.nextDouble() < WALL_PROBABILITY) {
                        grid[r][c] = '#';
                    } else {
                        grid[r][c] = '.';
                    }
                }
            }

            grid[start.getRow()][start.getCol()] = 'S';
            grid[end.getRow()][end.getCol()] = 'E';

            Maze maze = new Maze(grid, start, end);
            SearchResult result = PathFinder.bfs(maze);

            if (result.isPathFound()) {
                return maze;
            }
        }

        throw new RuntimeException("Failed to generate a solvable maze. Please try again.");
    }
}
