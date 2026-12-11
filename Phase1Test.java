import java.io.File;
import java.util.ArrayList;

public class Phase1Test {

    private static int passedCount = 0;
    private static int failedCount = 0;

    public static void main(String[] args) {
        System.out.println("=== MazeQuest 3D Phase 1 Backend Tests ===");

        testMazeEditor();
        testLevelGenerator();
        testPathCounter();
        testSearchAnimator();
        testLivingMaze();
        testGameSessionAndLeaderboard();

        System.out.println("-------------------------------------------");
        System.out.println("Summary: " + passedCount + " passed, " + failedCount + " failed");

        if (failedCount > 0) {
            System.exit(1);
        }
    }

    private static void check(String name, boolean condition) {
        if (condition) {
            passedCount++;
            System.out.println("[PASS] " + name);
        } else {
            failedCount++;
            System.out.println("[FAIL] " + name);
        }
    }

    private static Maze buildOpenMaze(int rows, int cols) {
        char[][] grid = new char[rows][cols];
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                grid[r][c] = '.';
            }
        }
        Position start = new Position(0, 0);
        Position end = new Position(rows - 1, cols - 1);
        grid[start.getRow()][start.getCol()] = 'S';
        grid[end.getRow()][end.getCol()] = 'E';
        return new Maze(grid, start, end);
    }

    private static boolean gridsEqual(Maze a, Maze b) {
        if (a.getRows() != b.getRows() || a.getCols() != b.getCols()) {
            return false;
        }
        for (int r = 0; r < a.getRows(); r++) {
            for (int c = 0; c < a.getCols(); c++) {
                if (a.getCell(r, c) != b.getCell(r, c)) {
                    return false;
                }
            }
        }
        return true;
    }

    private static String directionBetween(Position from, Position to) {
        int dr = to.getRow() - from.getRow();
        int dc = to.getCol() - from.getCol();
        if (dr == -1 && dc == 0) {
            return "UP";
        }
        if (dr == 1 && dc == 0) {
            return "DOWN";
        }
        if (dr == 0 && dc == -1) {
            return "LEFT";
        }
        if (dr == 0 && dc == 1) {
            return "RIGHT";
        }
        return "";
    }

    private static void testMazeEditor() {
        Maze original = buildOpenMaze(5, 5);

        Maze movedStart = MazeEditor.setStart(original, 1, 2);
        check("MazeEditor.setStart updates start position",
            movedStart.getStart().equals(new Position(1, 2)) &&
            movedStart.getCell(1, 2) == 'S' &&
            movedStart.getCell(0, 0) == '.');
        check("MazeEditor.setStart does not mutate original maze",
            original.getStart().equals(new Position(0, 0)) &&
            original.getCell(0, 0) == 'S' &&
            original.getCell(1, 2) == '.');

        Maze movedEnd = MazeEditor.setEnd(movedStart, 3, 1);
        check("MazeEditor.setEnd updates end position",
            movedEnd.getEnd().equals(new Position(3, 1)) &&
            movedEnd.getCell(3, 1) == 'E' &&
            movedEnd.getCell(4, 4) == '.');

        boolean rejectedStartOnEnd = false;
        try {
            MazeEditor.setStart(original, 4, 4);
        } catch (IllegalArgumentException e) {
            rejectedStartOnEnd = true;
        }
        check("MazeEditor.setStart rejects Start == End", rejectedStartOnEnd);

        boolean rejectedEndOnStart = false;
        try {
            MazeEditor.setEnd(original, 0, 0);
        } catch (IllegalArgumentException e) {
            rejectedEndOnStart = true;
        }
        check("MazeEditor.setEnd rejects End == Start", rejectedEndOnStart);

        Maze toggledOn = MazeEditor.toggleWall(original, 2, 2);
        Maze toggledOff = MazeEditor.toggleWall(toggledOn, 2, 2);
        check("MazeEditor.toggleWall flips '.' to '#' and back",
            toggledOn.getCell(2, 2) == '#' &&
            toggledOff.getCell(2, 2) == '.' &&
            original.getCell(2, 2) == '.');

        Maze setWallTrue = MazeEditor.setCell(original, 1, 1, true);
        Maze setWallFalse = MazeEditor.setCell(setWallTrue, 1, 1, false);
        check("MazeEditor.setCell sets and clears wall without mutating original",
            setWallTrue.getCell(1, 1) == '#' &&
            setWallFalse.getCell(1, 1) == '.' &&
            original.getCell(1, 1) == '.');

        boolean rejectedToggleStart = false;
        try {
            MazeEditor.toggleWall(original, 0, 0);
        } catch (IllegalArgumentException e) {
            rejectedToggleStart = true;
        }
        check("MazeEditor.toggleWall rejects Start cell", rejectedToggleStart);

        Maze sameStart = MazeEditor.setStart(original, 0, 0);
        check("MazeEditor.setStart on existing Start keeps 'S'",
            sameStart.getStart().equals(new Position(0, 0)) &&
            sameStart.getCell(0, 0) == 'S');
    }

    private static void testLevelGenerator() {
        Maze easy = LevelGenerator.generateByDifficulty(8, 8, "EASY");
        Maze medium = LevelGenerator.generateByDifficulty(8, 8, "medium");
        Maze hard = LevelGenerator.generateByDifficulty(8, 8, "HARD");
        Maze unknown = LevelGenerator.generateByDifficulty(6, 6, "UNKNOWN_TIER");

        check("LevelGenerator EASY produces solvable maze", PathFinder.bfs(easy).isPathFound());
        check("LevelGenerator MEDIUM produces solvable maze", PathFinder.bfs(medium).isPathFound());
        check("LevelGenerator HARD produces solvable maze", PathFinder.bfs(hard).isPathFound());
        check("LevelGenerator unknown difficulty defaults cleanly to solvable maze",
            PathFinder.bfs(unknown).isPathFound());

        boolean rejectedSmallDim = false;
        try {
            LevelGenerator.generateByDifficulty(4, 8, "EASY");
        } catch (IllegalArgumentException e) {
            rejectedSmallDim = true;
        }
        check("LevelGenerator rejects invalid dimensions", rejectedSmallDim);

        Maze dailyA1 = LevelGenerator.generateDailyChallenge(10, 10, "2026-12-10");
        Maze dailyA2 = LevelGenerator.generateDailyChallenge(10, 10, "2026-12-10");
        Maze dailyB = LevelGenerator.generateDailyChallenge(10, 10, "2026-12-11");
        Maze dailyToday1 = LevelGenerator.generateDailyChallenge(7, 7, "");
        Maze dailyToday2 = LevelGenerator.generateDailyChallenge(7, 7, null);

        check("LevelGenerator daily challenge same date produces identical grid",
            gridsEqual(dailyA1, dailyA2) && PathFinder.bfs(dailyA1).isPathFound());
        check("LevelGenerator daily challenge different date produces different grid",
            !gridsEqual(dailyA1, dailyB) && PathFinder.bfs(dailyB).isPathFound());
        check("LevelGenerator daily challenge null/empty dateKey uses today deterministically",
            gridsEqual(dailyToday1, dailyToday2) && PathFinder.bfs(dailyToday1).isPathFound());

        Maze seeded1 = LevelGenerator.generateWithSeed(7, 7, 0.25, 42L);
        Maze seeded2 = LevelGenerator.generateWithSeed(7, 7, 0.25, 42L);
        check("LevelGenerator.generateWithSeed is deterministic", gridsEqual(seeded1, seeded2));

        long t0 = System.currentTimeMillis();
        Maze hard100 = LevelGenerator.generateByDifficulty(100, 100, "HARD");
        long elapsed100 = System.currentTimeMillis() - t0;
        SearchResult hard100Bfs = PathFinder.bfs(hard100);
        check("LevelGenerator generates solvable 100x100 HARD maze quickly",
            hard100.getRows() == 100 &&
            hard100.getCols() == 100 &&
            hard100Bfs.isPathFound() &&
            elapsed100 < 2000L);

        Maze daily100A = LevelGenerator.generateDailyChallenge(100, 100, "2026-12-10");
        Maze daily100B = LevelGenerator.generateDailyChallenge(100, 100, "2026-12-10");
        check("LevelGenerator 100x100 daily challenge is deterministic and solvable",
            gridsEqual(daily100A, daily100B) && PathFinder.bfs(daily100A).isPathFound());

        boolean rejectedOverMax = false;
        try {
            LevelGenerator.generateByDifficulty(101, 10, "EASY");
        } catch (IllegalArgumentException e) {
            rejectedOverMax = true;
        }
        check("LevelGenerator rejects dimensions over 100", rejectedOverMax);

        String bigMazePath = "mazes/phase1-test-100x100.txt";
        File bigMazeFile = new File(bigMazePath);
        try {
            MazeFileHandler.saveMaze(hard100, bigMazePath);
            Maze loaded100 = MazeEditor.loadMazeExtended(bigMazePath, LevelGenerator.MIN_SIZE, LevelGenerator.MAX_SIZE);
            check("MazeEditor.loadMazeExtended loads saved 100x100 maze cleanly",
                gridsEqual(hard100, loaded100) && PathFinder.bfs(loaded100).isPathFound());
        } catch (Exception e) {
            check("MazeEditor.loadMazeExtended loads saved 100x100 maze cleanly", false);
        } finally {
            if (bigMazeFile.exists()) {
                bigMazeFile.delete();
            }
        }
    }

    private static void testPathCounter() {
        Maze open5x5 = buildOpenMaze(5, 5);
        long openPaths = PathCounter.countShortestPaths(open5x5);
        check("PathCounter open 5x5 grid has exactly 70 shortest paths", openPaths == 70L);

        char[][] blockedGrid = {
            {'S', '.', '#'},
            {'.', '#', '.'},
            {'#', '.', 'E'}
        };
        Maze unsolvable = new Maze(blockedGrid, new Position(0, 0), new Position(2, 2));
        check("PathCounter unsolvable grid returns 0", PathCounter.countShortestPaths(unsolvable) == 0L);

        char[][] twoPathsGrid = {
            {'S', '.', '.'},
            {'.', '#', '.'},
            {'.', '.', 'E'}
        };
        Maze twoPaths = new Maze(twoPathsGrid, new Position(0, 0), new Position(2, 2));
        check("PathCounter 3x3 ring grid returns 2 shortest paths",
            PathCounter.countShortestPaths(twoPaths) == 2L);
    }

    private static void testSearchAnimator() {
        Maze maze = LevelGenerator.generateWithSeed(9, 9, LevelGenerator.MEDIUM_WALL_PROB, 12345L);

        SearchResult stdBfs = PathFinder.bfs(maze);
        AnimatedSearchResult animBfs = SearchAnimator.animateBfs(maze);
        check("SearchAnimator.animateBfs finds path matching PathFinder.bfs length",
            animBfs.isPathFound() &&
            animBfs.getAlgorithmName().equals("BFS") &&
            animBfs.getPathLength() == stdBfs.getPathLength() &&
            animBfs.getVisitedCount() > 0 &&
            animBfs.getVisitedOrder().get(0).equals(maze.getStart()) &&
            animBfs.getDirections().size() == animBfs.getPath().size() - 1);

        SearchResult stdDfs = PathFinder.dfs(maze);
        AnimatedSearchResult animDfs = SearchAnimator.animateDfs(maze);
        check("SearchAnimator.animateDfs finds path matching PathFinder.dfs length",
            animDfs.isPathFound() &&
            animDfs.getAlgorithmName().equals("DFS") &&
            animDfs.getPathLength() == stdDfs.getPathLength() &&
            animDfs.getVisitedCount() > 0 &&
            animDfs.getVisitedOrder().get(0).equals(maze.getStart()) &&
            animDfs.getDirections().size() == animDfs.getPath().size() - 1);

        ArrayList<Position> samplePath = new ArrayList<Position>();
        samplePath.add(new Position(1, 1));
        samplePath.add(new Position(0, 1));
        samplePath.add(new Position(0, 2));
        samplePath.add(new Position(1, 2));
        samplePath.add(new Position(1, 1));
        ArrayList<String> dirs = SearchAnimator.getStepDirections(samplePath);
        check("SearchAnimator.getStepDirections maps Up/Right/Down/Left accurately",
            dirs.size() == 4 &&
            dirs.get(0).equals("Up") &&
            dirs.get(1).equals("Right") &&
            dirs.get(2).equals("Down") &&
            dirs.get(3).equals("Left"));

        char[][] blockedGrid = {
            {'S', '.', '#'},
            {'.', '#', '.'},
            {'#', '.', 'E'}
        };
        Maze unsolvable = new Maze(blockedGrid, new Position(0, 0), new Position(2, 2));
        AnimatedSearchResult unsolvableBfs = SearchAnimator.animateBfs(unsolvable);
        check("SearchAnimator handles unsolvable maze cleanly",
            !unsolvableBfs.isPathFound() &&
            unsolvableBfs.getPath().isEmpty() &&
            unsolvableBfs.getDirections().isEmpty() &&
            unsolvableBfs.getPathLength() == 0 &&
            unsolvableBfs.getVisitedCount() == 3);
    }

    private static void testLivingMaze() {
        Maze maze = buildOpenMaze(8, 8);
        Position playerPos = new Position(3, 3);
        boolean allValid = true;

        for (int i = 0; i < 5; i++) {
            maze = LivingMaze.shiftWalls(maze, playerPos, 3);
            boolean startOk = maze.getCell(maze.getStart().getRow(), maze.getStart().getCol()) == 'S';
            boolean endOk = maze.getCell(maze.getEnd().getRow(), maze.getEnd().getCol()) == 'E';
            boolean playerOk = maze.getCell(playerPos.getRow(), playerPos.getCol()) != '#';
            boolean startPathOk = PathFinder.bfs(maze).isPathFound();
            boolean playerPathOk = PathFinder.bfs(
                new Maze(MazeEditor.copyGrid(maze), playerPos, maze.getEnd())).isPathFound();

            if (!startOk || !endOk || !playerOk || !startPathOk || !playerPathOk) {
                allValid = false;
                break;
            }
        }

        check("LivingMaze.shiftWalls keeps start, end, playerPos valid and maze solvable across 5 shifts",
            allValid);
    }

    private static void testGameSessionAndLeaderboard() {
        Maze livingBase = buildOpenMaze(8, 8);
        GameSession livingSession = new GameSession(livingBase, "Explorer", "HARD", true, true);

        check("GameSession Fog of War hides distant cells and shows nearby cells",
            livingSession.isCellVisible(0, 0) &&
            livingSession.isCellVisible(2, 2) &&
            !livingSession.isCellVisible(3, 0) &&
            !livingSession.isCellVisible(0, 3));

        check("GameSession rejects invalid move into out-of-bounds", !livingSession.move("UP"));
        check("GameSession incomplete score and stars return 0",
            livingSession.calculateScore() == 0 && livingSession.calculateStars() == 0);

        int guard = 0;
        while (!livingSession.isCompleted() && guard < 200) {
            Position current = livingSession.getPlayerPos();
            Position nextHint = livingSession.getHint();
            if (nextHint == null) {
                break;
            }
            String dir = directionBetween(current, nextHint);
            livingSession.move(dir);
            guard++;
        }

        check("GameSession reaches completion via getHint + move with LivingMaze active",
            livingSession.isCompleted() &&
            livingSession.getPlayerPos().equals(livingSession.getMaze().getEnd()) &&
            livingSession.getWallShiftsCount() >= 1 &&
            livingSession.getHintsUsed() == livingSession.getSteps() &&
            livingSession.getMoveHistory().size() == livingSession.getSteps() + 1 &&
            livingSession.getMoveHistory().get(0).equals(livingBase.getStart()) &&
            livingSession.calculateScore() >= 100 &&
            livingSession.calculateStars() >= 1 &&
            livingSession.getElapsedSeconds() >= 0L);

        check("GameSession blocks moves after completion", !livingSession.move("LEFT"));
        check("GameSession getHint returns null after completion", livingSession.getHint() == null);

        Maze perfectMaze = buildOpenMaze(5, 5);
        GameSession perfectSession = new GameSession(perfectMaze, "Speedrunner", "MEDIUM", false, false);
        check("GameSession with Fog of War off shows distant cells", perfectSession.isCellVisible(4, 4));
        ArrayList<Position> optimalPath = PathFinder.bfs(perfectMaze).getPath();
        for (int i = 0; i < optimalPath.size() - 1; i++) {
            String dir = directionBetween(optimalPath.get(i), optimalPath.get(i + 1));
            perfectSession.move(dir);
        }
        check("GameSession optimal run awards 3 stars and exact MEDIUM score (1150)",
            perfectSession.isCompleted() &&
            perfectSession.calculateStars() == 3 &&
            perfectSession.calculateScore() == 1150);

        Maze wasdMaze = buildOpenMaze(5, 5);
        GameSession slowSession = new GameSession(wasdMaze, "Wanderer", "EASY", false, false);
        for (int i = 0; i < 4; i++) {
            slowSession.move("d");
            slowSession.move("a");
        }
        for (int i = 0; i < 4; i++) {
            slowSession.move("d");
        }
        for (int i = 0; i < 4; i++) {
            slowSession.move("s");
        }
        check("GameSession WASD moves work and extra steps drop rating to 1 star",
            slowSession.isCompleted() &&
            slowSession.getSteps() == 16 &&
            slowSession.calculateStars() == 1 &&
            slowSession.calculateScore() == 800);

        GameSession.resetSessionStats();
        GameSession.recordMazeGenerated();
        GameSession.recordMazeGenerated();
        GameSession.recordMazeSolved();
        GameSession.recordMazeSaved();
        check("GameSession static session stats track counts",
            GameSession.getMazesGenerated() == 2 &&
            GameSession.getMazesSolved() == 1 &&
            GameSession.getMazesSaved() == 1);
        GameSession.resetSessionStats();
        check("GameSession.resetSessionStats clears counts",
            GameSession.getMazesGenerated() == 0 &&
            GameSession.getMazesSolved() == 0 &&
            GameSession.getMazesSaved() == 0);

        String tempPath = "data/test-leaderboard.txt";
        File tempFile = new File(tempPath);
        if (tempFile.exists()) {
            tempFile.delete();
        }

        try {
            ArrayList<LeaderboardEntry> emptyList = GameSession.loadLeaderboard(tempPath, 10);
            check("GameSession.loadLeaderboard returns empty list when file does not exist",
                emptyList.isEmpty());

            LeaderboardEntry e1 = new LeaderboardEntry("Alice|One", "EASY", 5, 5, 8, 8, 1000, 3, 25L, "2026-12-10");
            LeaderboardEntry e2 = new LeaderboardEntry("Bob", "HARD", 10, 10, 20, 18, 1250, 2, 40L, "2026-12-10");
            LeaderboardEntry e3 = new LeaderboardEntry("Charlie", "MEDIUM", 8, 8, 14, 14, 1150, 3, 30L, "2026-12-10");
            LeaderboardEntry e4 = new LeaderboardEntry("Dana", "MEDIUM", 8, 8, 14, 14, 1150, 3, 18L, "2026-12-10");

            GameSession.saveLeaderboardEntry(e1, tempPath);
            GameSession.saveLeaderboardEntry(e2, tempPath);
            GameSession.saveLeaderboardEntry(e3, tempPath);
            GameSession.saveLeaderboardEntry(e4, tempPath);

            ArrayList<LeaderboardEntry> top3 = GameSession.loadLeaderboard(tempPath, 3);
            check("GameSession leaderboard sorts by score desc, tie-breaks by time asc, and trims to maxEntries",
                top3.size() == 3 &&
                top3.get(0).getPlayerName().equals("Bob") &&
                top3.get(1).getPlayerName().equals("Dana") &&
                top3.get(2).getPlayerName().equals("Charlie"));

            ArrayList<LeaderboardEntry> all4 = GameSession.loadLeaderboard(tempPath, 10);
            check("LeaderboardEntry sanitizes pipe characters in playerName",
                all4.size() == 4 &&
                all4.get(3).getPlayerName().equals("Alice One"));

            check("LeaderboardEntry.fromFileLine rejects malformed lines",
                LeaderboardEntry.fromFileLine(null) == null &&
                LeaderboardEntry.fromFileLine("bad|line") == null &&
                LeaderboardEntry.fromFileLine("A|EASY|bad|5|5|5|5|3|10|2026-12-10") == null);
        } finally {
            if (tempFile.exists()) {
                tempFile.delete();
            }
            check("Temporary leaderboard file cleaned up", !tempFile.exists());
        }
    }
}
