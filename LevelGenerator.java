import java.time.LocalDate;
import java.util.Random;

public class LevelGenerator {

    public static final int MIN_SIZE = 5;
    public static final int MAX_SIZE = 100;
    public static final double EASY_WALL_PROB = 0.20;
    public static final double MEDIUM_WALL_PROB = 0.30;
    public static final double HARD_WALL_PROB = 0.35;
    public static final int FAST_RANDOM_ATTEMPTS = 15;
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

        for (int attempt = 1; attempt <= FAST_RANDOM_ATTEMPTS; attempt++) {
            char[][] grid = buildRandomGrid(rows, cols, wallProb, random, start, end);
            Maze maze = new Maze(grid, start, end);
            SearchResult result = PathFinder.bfs(maze);

            if (result.isPathFound()) {
                return maze;
            }
        }

        for (int attempt = FAST_RANDOM_ATTEMPTS + 1; attempt <= MAX_ATTEMPTS; attempt++) {
            char[][] grid = buildRandomGrid(rows, cols, wallProb, random, start, end);
            carveGuaranteedCorridor(grid, rows, cols, random);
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

    private static char[][] buildRandomGrid(
        int rows,
        int cols,
        double wallProb,
        Random random,
        Position start,
        Position end
    ) {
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
        return grid;
    }

    private static void carveGuaranteedCorridor(char[][] grid, int rows, int cols, Random random) {
        int r = 0;
        int c = 0;
        int endRow = rows - 1;
        int endCol = cols - 1;
        int maxWiggleSteps = (rows + cols) * 4;
        int steps = 0;

        while (r != endRow || c != endCol) {
            grid[r][c] = '.';

            if (steps % 5 == 0 && random.nextDouble() < 0.35) {
                carveShortBranch(grid, rows, cols, r, c, random);
            }

            if (steps < maxWiggleSteps) {
                double roll = random.nextDouble();
                if (roll < 0.36 && c < endCol) {
                    c++;
                } else if (roll < 0.72 && r < endRow) {
                    r++;
                } else if (roll < 0.86) {
                    int dir = random.nextInt(4);
                    if (dir == 0 && r > 0) {
                        r--;
                    } else if (dir == 1 && r < endRow) {
                        r++;
                    } else if (dir == 2 && c > 0) {
                        c--;
                    } else if (dir == 3 && c < endCol) {
                        c++;
                    }
                } else {
                    if (endRow - r >= endCol - c && r < endRow) {
                        r++;
                    } else if (c < endCol) {
                        c++;
                    } else if (r < endRow) {
                        r++;
                    }
                }
            } else {
                if (r < endRow && (c == endCol || random.nextBoolean())) {
                    r++;
                } else if (c < endCol) {
                    c++;
                } else if (r < endRow) {
                    r++;
                }
            }
            steps++;
        }

        grid[0][0] = 'S';
        grid[endRow][endCol] = 'E';
    }

    private static void carveShortBranch(char[][] grid, int rows, int cols, int startR, int startC, Random random) {
        int[][] dirs = { {-1, 0}, {1, 0}, {0, -1}, {0, 1} };
        int[] d = dirs[random.nextInt(dirs.length)];
        int len = 2 + random.nextInt(3);
        int br = startR;
        int bc = startC;
        for (int i = 0; i < len; i++) {
            br += d[0];
            bc += d[1];
            if (br < 0 || br >= rows || bc < 0 || bc >= cols) {
                break;
            }
            if (grid[br][bc] == '#') {
                grid[br][bc] = '.';
            }
        }
    }

    private static void validateDimensions(int rows, int cols) {
        if (rows < MIN_SIZE || rows > MAX_SIZE ||
            cols < MIN_SIZE || cols > MAX_SIZE) {
            throw new IllegalArgumentException(
                "Dimensions must be between " + MIN_SIZE + " and " + MAX_SIZE + ".");
        }
    }
}
