import java.time.LocalDate;

public class LeaderboardEntry {

    private String playerName;
    private String difficulty;
    private int rows;
    private int cols;
    private int steps;
    private int optimalSteps;
    private int score;
    private int stars;
    private long timeSeconds;
    private String date;

    public LeaderboardEntry(
        String playerName,
        String difficulty,
        int rows,
        int cols,
        int steps,
        int optimalSteps,
        int score,
        int stars,
        long timeSeconds,
        String date
    ) {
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

        this.rows = rows;
        this.cols = cols;
        this.steps = steps;
        this.optimalSteps = optimalSteps;
        this.score = score;
        this.stars = stars;
        this.timeSeconds = timeSeconds;

        if (date == null || date.trim().isEmpty()) {
            this.date = LocalDate.now().toString();
        } else {
            this.date = date.trim();
        }
    }

    public String getPlayerName() {
        return playerName;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public int getRows() {
        return rows;
    }

    public int getCols() {
        return cols;
    }

    public int getSteps() {
        return steps;
    }

    public int getOptimalSteps() {
        return optimalSteps;
    }

    public int getScore() {
        return score;
    }

    public int getStars() {
        return stars;
    }

    public long getTimeSeconds() {
        return timeSeconds;
    }

    public String getDate() {
        return date;
    }

    public String toFileLine() {
        String safeName = sanitize(playerName, "Player");
        String safeDifficulty = sanitize(difficulty, "MEDIUM");
        String safeDate = sanitize(date, LocalDate.now().toString());

        return safeName + "|" + safeDifficulty + "|" + rows + "|" + cols + "|" +
            steps + "|" + optimalSteps + "|" + score + "|" + stars + "|" +
            timeSeconds + "|" + safeDate;
    }

    public static LeaderboardEntry fromFileLine(String line) {
        if (line == null || line.trim().isEmpty()) {
            return null;
        }

        String[] parts = line.split("\\|", -1);
        if (parts.length != 10) {
            return null;
        }

        String name = parts[0].trim();
        String diff = parts[1].trim();
        String dateStr = parts[9].trim();
        if (name.isEmpty() || diff.isEmpty() || dateStr.isEmpty()) {
            return null;
        }

        try {
            int parsedRows = Integer.parseInt(parts[2].trim());
            int parsedCols = Integer.parseInt(parts[3].trim());
            int parsedSteps = Integer.parseInt(parts[4].trim());
            int parsedOptimalSteps = Integer.parseInt(parts[5].trim());
            int parsedScore = Integer.parseInt(parts[6].trim());
            int parsedStars = Integer.parseInt(parts[7].trim());
            long parsedTimeSeconds = Long.parseLong(parts[8].trim());

            return new LeaderboardEntry(
                name,
                diff,
                parsedRows,
                parsedCols,
                parsedSteps,
                parsedOptimalSteps,
                parsedScore,
                parsedStars,
                parsedTimeSeconds,
                dateStr
            );
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String sanitize(String value, String fallback) {
        if (value == null) {
            return fallback;
        }
        String cleaned = value.replace('|', ' ').replace('\r', ' ').replace('\n', ' ').trim();
        if (cleaned.isEmpty()) {
            return fallback;
        }
        return cleaned;
    }
}
