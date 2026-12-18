import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.Scanner;

public class Main {

    private static final int DEFAULT_ROWS = 10;
    private static final int DEFAULT_COLS = 10;
    private static final String DEFAULT_SAVE_PATH = "mazes/saved-maze.txt";
    private static final String DEFAULT_LOAD_PATH = "mazes/sample-maze.txt";

    private static Maze currentMaze = null;

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        boolean running = true;

        System.out.println("=================================================");
        System.out.println("   Welcome to MazeQuest Pathfinding System!     ");
        System.out.println("=================================================");

        while (running) {
            printMenu();
            System.out.print("Enter your choice (1-8): ");
            String input = scanner.nextLine().trim();

            if (input.isEmpty()) {
                continue;
            }

            int choice;
            try {
                choice = Integer.parseInt(input);
            } catch (NumberFormatException e) {
                System.out.println("\n[!] Invalid input! Please enter a number between 1 and 8.\n");
                continue;
            }

            switch (choice) {
                case 1:
                    handleGenerateMaze(scanner);
                    break;
                case 2:
                    handleDisplayMaze();
                    break;
                case 3:
                    handleSolveBFS();
                    break;
                case 4:
                    handleSolveDFS();
                    break;
                case 5:
                    handleCompareAlgorithms();
                    break;
                case 6:
                    handleSaveMaze(scanner);
                    break;
                case 7:
                    handleLoadMaze(scanner);
                    break;
                case 8:
                    System.out.println("\nThank you for exploring with MazeQuest! Goodbye.\n");
                    running = false;
                    break;
                default:
                    System.out.println("\n[!] Choice out of range! Please enter a number between 1 and 8.\n");
                    break;
            }
        }
    }

    private static void printMenu() {
        System.out.println("========== MAZEQUEST ==========");
        System.out.println("1. Generate New Maze");
        System.out.println("2. Display Current Maze");
        System.out.println("3. Solve Using BFS");
        System.out.println("4. Solve Using DFS");
        System.out.println("5. Compare BFS and DFS");
        System.out.println("6. Save Maze");
        System.out.println("7. Load Maze");
        System.out.println("8. Exit");
        System.out.println("===============================");
    }

    private static void handleGenerateMaze(Scanner scanner) {
        System.out.println("\n--- Generate New Maze ---");
        int rows = promptDimension(scanner, "rows", DEFAULT_ROWS);
        if (rows < 0) {
            return;
        }

        int cols = promptDimension(scanner, "columns", DEFAULT_COLS);
        if (cols < 0) {
            return;
        }

        try {
            System.out.println("Generating solvable " + rows + " x " + cols + " maze...");
            currentMaze = MazeGenerator.generateMaze(rows, cols);
            System.out.println("[OK] Maze successfully generated! Start: "
                    + currentMaze.getStart() + ", Destination: " + currentMaze.getEnd());
            MazeDisplay.displayMaze(currentMaze);
        } catch (RuntimeException e) {
            System.out.println("[!] Generation failed: " + e.getMessage() + "\n");
        }
    }

    private static int promptDimension(Scanner scanner, String name, int defaultVal) {
        System.out.print("Enter number of " + name + " ("
                + MazeGenerator.MIN_SIZE + "-" + MazeGenerator.MAX_SIZE
                + ") [Press Enter for " + defaultVal + "]: ");
        String line = scanner.nextLine().trim();
        if (line.isEmpty()) {
            return defaultVal;
        }
        try {
            int val = Integer.parseInt(line);
            if (val < MazeGenerator.MIN_SIZE || val > MazeGenerator.MAX_SIZE) {
                System.out.println("[!] " + name + " must be between "
                        + MazeGenerator.MIN_SIZE + " and " + MazeGenerator.MAX_SIZE + ".\n");
                return -1;
            }
            return val;
        } catch (NumberFormatException e) {
            System.out.println("[!] Invalid number entered for " + name + ".\n");
            return -1;
        }
    }

    private static void handleDisplayMaze() {
        if (!hasCurrentMaze()) {
            return;
        }
        MazeDisplay.displayMaze(currentMaze);
    }

    private static void handleSolveBFS() {
        if (!hasCurrentMaze()) {
            return;
        }
        SearchResult result = PathFinder.bfs(currentMaze);
        MazeDisplay.displaySolution(currentMaze, result);
    }

    private static void handleSolveDFS() {
        if (!hasCurrentMaze()) {
            return;
        }
        SearchResult result = PathFinder.dfs(currentMaze);
        MazeDisplay.displaySolution(currentMaze, result);
    }

    private static void handleCompareAlgorithms() {
        if (!hasCurrentMaze()) {
            return;
        }
        SearchResult bfsResult = PathFinder.bfs(currentMaze);
        SearchResult dfsResult = PathFinder.dfs(currentMaze);
        MazeDisplay.displayComparison(bfsResult, dfsResult);
    }

    private static void handleSaveMaze(Scanner scanner) {
        if (!hasCurrentMaze()) {
            return;
        }
        System.out.print("Enter file path to save [Press Enter for \"" + DEFAULT_SAVE_PATH + "\"]: ");
        String path = scanner.nextLine().trim();
        if (path.isEmpty()) {
            path = DEFAULT_SAVE_PATH;
        }

        try {
            MazeFileHandler.saveMaze(currentMaze, path);
            System.out.println("[OK] Maze successfully saved to: " + path + "\n");
        } catch (IOException e) {
            System.out.println("[!] Error saving maze: " + e.getMessage() + "\n");
        }
    }

    private static void handleLoadMaze(Scanner scanner) {
        System.out.print("Enter file path to load [Press Enter for \"" + DEFAULT_LOAD_PATH + "\"]: ");
        String path = scanner.nextLine().trim();
        if (path.isEmpty()) {
            path = DEFAULT_LOAD_PATH;
        }

        try {
            Maze loaded = MazeFileHandler.loadMaze(path);
            currentMaze = loaded;
            System.out.println("[OK] Maze successfully loaded from: " + path);
            MazeDisplay.displayMaze(currentMaze);
        } catch (FileNotFoundException e) {
            System.out.println("[!] File not found: " + path + "\n");
        } catch (InvalidMazeException e) {
            System.out.println("[!] Invalid maze file: " + e.getMessage() + "\n");
        } catch (IOException e) {
            System.out.println("[!] Error reading file: " + e.getMessage() + "\n");
        }
    }

    private static boolean hasCurrentMaze() {
        if (currentMaze == null) {
            System.out.println("\n[!] No maze currently exists!");
            System.out.println("    Please generate a new maze (Option 1) or load one (Option 7) first.\n");
            return false;
        }
        return true;
    }
}

// comment

// viva comment