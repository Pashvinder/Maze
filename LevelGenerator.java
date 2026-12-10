import java.time.LocalDate;
import java.util.Random;

public class LevelGenerator {

    public static final double EASY_WALL_PROB = 0.20;
    public static final double MEDIUM_WALL_PROB = 0.30;
    public static final double HARD_WALL_PROB = 0.35;
    public static final int MAX_ATTEMPTS = 100;

    public static Maze generateByDifficulty(int rows, int cols, String difficulty) {
        validateDimensions(rows, cols);

        double wallProb = MEDIUM_WALL_PROB;
        if (difficulty != null) {
            String normalized = difficulty.trim().toUpperCase();
            if (normalized.equals("EASY")) {
                wallProb = EASY_WALL_PROB;
            } else if (normalized.equals("HARD")) {
                wallProb = HARD_WALL_PROB;
            }
        }

        Random seedRandom = new Random();
        long seed = seedRandom.nextLong();
        return generateWithSeed(rows, cols, wallProb, seed);
    }

    public static Maze generateDailyChallenge(int rows, int cols, String dateKey) {
        validateDimensions(rows, cols);

        String key = dateKey;
        if (key == null || key.trim().isEmpty()) {
            key = LocalDate.now().toString();
        }

        long seed = 1125899906842597L;
        for (int i = 0; i < key.length(); i++) {
            seed = seed * 31L + key.charAt(i);
        }
        seed = seed * 31L + rows;
        seed = seed * 31L + cols;

        return generateWithSeed(rows, cols, MEDIUM_WALL_PROB, seed);
    }

    public static Maze generateWithSeed(int rows, int cols, double wallProb, long seed) {
        validateDimensions(rows, cols);

        Random random = new Random(seed);
        Position start = new Position(0, 0);
        Position end = new Position(rows - 1, cols - 1);

        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            char[][] grid = new char[rows][cols];

            for (int r = 0; r < rows; r++) {
                for (int c = 0; c < cols; c++) {
                    if (random.nextDouble() < wallProb) {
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

    private static void validateDimensions(int rows, int cols) {
        if (rows < MazeGenerator.MIN_SIZE || rows > MazeGenerator.MAX_SIZE ||
            cols < MazeGenerator.MIN_SIZE || cols > MazeGenerator.MAX_SIZE) {
            throw new IllegalArgumentException(
                "Dimensions must be between " + MazeGenerator.MIN_SIZE + " and " + MazeGenerator.MAX_SIZE + ".");
        }
    }
}
