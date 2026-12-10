import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.util.ArrayList;

public class GameSession {

    public static final String DEFAULT_LEADERBOARD_PATH = "data/leaderboard.txt";

    private static int mazesGenerated = 0;
    private static int mazesSolved = 0;
    private static int mazesSaved = 0;

    private Maze maze;
    private Position playerPos;
    private String playerName;
    private String difficulty;
    private int steps;
    private int hintsUsed;
    private int optimalSteps;
    private boolean fogOfWar;
    private int fogRadius;
    private boolean livingMazeEnabled;
    private int livingMazeInterval;
    private int wallShiftsCount;
    private ArrayList<Position> moveHistory;
    private boolean completed;
    private long startTimeMs;
    private long endTimeMs;

    public GameSession(
        Maze maze,
        String playerName,
        String difficulty,
        boolean fogOfWar,
        boolean livingMazeEnabled
    ) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }

        this.maze = maze;
        this.playerPos = maze.getStart();

        if (playerName == null || playerName.trim().isEmpty()) {
            this.playerName = "Player";
        } else {
            this.playerName = playerName.trim();
        }

        if (difficulty == null || difficulty.trim().isEmpty()) {
            this.difficulty = "MEDIUM";
        } else {
            this.difficulty = difficulty.trim().toUpperCase();
        }

        this.steps = 0;
        this.hintsUsed = 0;
        SearchResult optimalResult = PathFinder.bfs(maze);
        this.optimalSteps = optimalResult.getPathLength();

        this.fogOfWar = fogOfWar;
        this.fogRadius = 2;
        this.livingMazeEnabled = livingMazeEnabled;
        this.livingMazeInterval = 5;
        this.wallShiftsCount = 0;

        this.moveHistory = new ArrayList<Position>();
        this.moveHistory.add(this.playerPos);

        this.completed = false;
        this.startTimeMs = System.currentTimeMillis();
        this.endTimeMs = 0L;
    }

    public boolean move(String direction) {
        if (completed || direction == null) {
            return false;
        }

        String normalized = direction.trim().toUpperCase();
        int nr = playerPos.getRow();
        int nc = playerPos.getCol();

        if (normalized.equals("UP") || normalized.equals("W")) {
            nr--;
        } else if (normalized.equals("DOWN") || normalized.equals("S")) {
            nr++;
        } else if (normalized.equals("LEFT") || normalized.equals("A")) {
            nc--;
        } else if (normalized.equals("RIGHT") || normalized.equals("D")) {
            nc++;
        } else {
            return false;
        }

        if (!maze.isValidMove(nr, nc)) {
            return false;
        }

        playerPos = new Position(nr, nc);
        steps++;
        moveHistory.add(playerPos);

        if (playerPos.equals(maze.getEnd())) {
            completed = true;
            endTimeMs = System.currentTimeMillis();
        } else if (livingMazeEnabled && steps % livingMazeInterval == 0) {
            this.maze = LivingMaze.shiftWalls(this.maze, this.playerPos, 2);
            wallShiftsCount++;
        }

        return true;
    }

    public Position getHint() {
        if (completed) {
            return null;
        }

        Maze currentView = new Maze(MazeEditor.copyGrid(maze), playerPos, maze.getEnd());
        SearchResult result = PathFinder.bfs(currentView);

        if (result.isPathFound() && result.getPath().size() >= 2) {
            hintsUsed++;
            return result.getPath().get(1);
        }

        return null;
    }

    public boolean isCellVisible(int row, int col) {
        if (!fogOfWar) {
            return true;
        }
        return Math.abs(row - playerPos.getRow()) <= fogRadius &&
            Math.abs(col - playerPos.getCol()) <= fogRadius;
    }

    public int calculateScore() {
        if (!completed) {
            return 0;
        }

        int extraSteps = Math.max(0, steps - optimalSteps);
        int score = 1000 - (extraSteps * 25) - (hintsUsed * 50);

        if (difficulty.equals("EASY")) {
            score += 0;
        } else if (difficulty.equals("HARD")) {
            score += 300;
        } else {
            score += 150;
        }

        if (score < 100) {
            score = 100;
        }

        return score;
    }

    public int calculateStars() {
        if (!completed) {
            return 0;
        }

        if (steps <= optimalSteps && hintsUsed == 0) {
            return 3;
        }

        if (steps <= (int) Math.ceil(optimalSteps * 1.4)) {
            return 2;
        }

        return 1;
    }

    public long getElapsedSeconds() {
        long endMs = completed ? endTimeMs : System.currentTimeMillis();
        long diffMs = endMs - startTimeMs;
        if (diffMs < 0L) {
            return 0L;
        }
        return diffMs / 1000L;
    }

    public Maze getMaze() {
        return maze;
    }

    public Position getPlayerPos() {
        return playerPos;
    }

    public String getPlayerName() {
        return playerName;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public int getSteps() {
        return steps;
    }

    public int getHintsUsed() {
        return hintsUsed;
    }

    public int getOptimalSteps() {
        return optimalSteps;
    }

    public boolean isFogOfWar() {
        return fogOfWar;
    }

    public int getFogRadius() {
        return fogRadius;
    }

    public boolean isLivingMazeEnabled() {
        return livingMazeEnabled;
    }

    public int getLivingMazeInterval() {
        return livingMazeInterval;
    }

    public int getWallShiftsCount() {
        return wallShiftsCount;
    }

    public ArrayList<Position> getMoveHistory() {
        return moveHistory;
    }

    public boolean isCompleted() {
        return completed;
    }

    public static void recordMazeGenerated() {
        mazesGenerated++;
    }

    public static void recordMazeSolved() {
        mazesSolved++;
    }

    public static void recordMazeSaved() {
        mazesSaved++;
    }

    public static int getMazesGenerated() {
        return mazesGenerated;
    }

    public static int getMazesSolved() {
        return mazesSolved;
    }

    public static int getMazesSaved() {
        return mazesSaved;
    }

    public static void resetSessionStats() {
        mazesGenerated = 0;
        mazesSolved = 0;
        mazesSaved = 0;
    }

    public static void saveLeaderboardEntry(LeaderboardEntry entry, String filePath) {
        if (entry == null) {
            return;
        }

        String targetPath = filePath;
        if (targetPath == null || targetPath.trim().isEmpty()) {
            targetPath = DEFAULT_LEADERBOARD_PATH;
        }

        File file = new File(targetPath);
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) {
            parent.mkdirs();
        }

        try (BufferedWriter writer = new BufferedWriter(new FileWriter(file, true))) {
            writer.write(entry.toFileLine());
            writer.newLine();
        } catch (IOException e) {
            throw new RuntimeException("Failed to save leaderboard entry: " + e.getMessage(), e);
        }
    }

    public static ArrayList<LeaderboardEntry> loadLeaderboard(String filePath, int maxEntries) {
        ArrayList<LeaderboardEntry> entries = new ArrayList<LeaderboardEntry>();
        if (maxEntries <= 0) {
            return entries;
        }

        String targetPath = filePath;
        if (targetPath == null || targetPath.trim().isEmpty()) {
            targetPath = DEFAULT_LEADERBOARD_PATH;
        }

        File file = new File(targetPath);
        if (!file.exists()) {
            return entries;
        }

        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            String line;
            while ((line = reader.readLine()) != null) {
                LeaderboardEntry entry = LeaderboardEntry.fromFileLine(line);
                if (entry != null) {
                    entries.add(entry);
                }
            }
        } catch (IOException e) {
            return new ArrayList<LeaderboardEntry>();
        }

        for (int i = 0; i < entries.size() - 1; i++) {
            int bestIndex = i;
            for (int j = i + 1; j < entries.size(); j++) {
                LeaderboardEntry best = entries.get(bestIndex);
                LeaderboardEntry candidate = entries.get(j);
                if (candidate.getScore() > best.getScore() ||
                    (candidate.getScore() == best.getScore() &&
                     candidate.getTimeSeconds() < best.getTimeSeconds())) {
                    bestIndex = j;
                }
            }
            if (bestIndex != i) {
                LeaderboardEntry temp = entries.get(i);
                entries.set(i, entries.get(bestIndex));
                entries.set(bestIndex, temp);
            }
        }

        while (entries.size() > maxEntries) {
            entries.remove(entries.size() - 1);
        }

        return entries;
    }
}
