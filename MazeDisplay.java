public class MazeDisplay {

    public static void displayMaze(Maze maze) {
        System.out.println("\n--- Maze (" + maze.getRows() + " x " + maze.getCols() + ") ---");
        printGrid(maze);
    }

    public static void displaySolution(Maze maze, SearchResult result) {
        System.out.println("\n--- Solution Path (" + result.getAlgorithmName() + ") ---");

        if (!result.isPathFound()) {
            System.out.println("No path exists between Start (S) and Destination (E).");
            displayMaze(maze);
            displayResult(result);
            return;
        }

        char[][] copy = new char[maze.getRows()][maze.getCols()];
        for (int r = 0; r < maze.getRows(); r++) {
            for (int c = 0; c < maze.getCols(); c++) {
                copy[r][c] = maze.getCell(r, c);
            }
        }

        Position start = maze.getStart();
        Position end = maze.getEnd();

        for (int i = 0; i < result.getPath().size(); i++) {
            Position pos = result.getPath().get(i);
            if (!pos.equals(start) && !pos.equals(end)) {
                copy[pos.getRow()][pos.getCol()] = '*';
            }
        }

        for (int r = 0; r < maze.getRows(); r++) {
            for (int c = 0; c < maze.getCols(); c++) {
                System.out.print(copy[r][c]);
                if (c < maze.getCols() - 1) {
                    System.out.print(' ');
                }
            }
            System.out.println();
        }
        System.out.println();

        displayResult(result);
    }

    public static void displayResult(SearchResult result) {
        System.out.println("----------------------------------------");
        System.out.println("Algorithm:       " + result.getAlgorithmName());
        System.out.println("Path Found:      " + (result.isPathFound() ? "Yes" : "No"));
        System.out.println("Path Length:     " + (result.isPathFound() ? (result.getPathLength() + " moves") : "N/A"));
        System.out.println("Cells Visited:   " + result.getVisitedCount());
        System.out.println("----------------------------------------\n");
    }

    public static void displayComparison(SearchResult bfsResult, SearchResult dfsResult) {
        String bfsPathStr = bfsResult.isPathFound() ? (bfsResult.getPathLength() + " moves") : "N/A";
        String dfsPathStr = dfsResult.isPathFound() ? (dfsResult.getPathLength() + " moves") : "N/A";

        System.out.println("\n=========================== ALGORITHM COMPARISON ===========================");
        System.out.printf("%-20s %-28s %-28s%n", "Metric", "Breadth-First Search (BFS)", "Depth-First Search (DFS)");
        System.out.println("----------------------------------------------------------------------------");
        System.out.printf("%-20s %-28s %-28s%n", "Path Found:", (bfsResult.isPathFound() ? "Yes" : "No"), (dfsResult.isPathFound() ? "Yes" : "No"));
        System.out.printf("%-20s %-28s %-28s%n", "Path Length:", bfsPathStr, dfsPathStr);
        System.out.printf("%-20s %-28s %-28s%n", "Cells Visited:", bfsResult.getVisitedCount() + " cells", dfsResult.getVisitedCount() + " cells");
        System.out.println("----------------------------------------------------------------------------");
        System.out.println("BFS always gives the shortest path, DFS gives any valid path.");
        System.out.println("============================================================================\n");
    }

    private static void printGrid(Maze maze) {
        for (int r = 0; r < maze.getRows(); r++) {
            for (int c = 0; c < maze.getCols(); c++) {
                System.out.print(maze.getCell(r, c));
                if (c < maze.getCols() - 1) {
                    System.out.print(' ');
                }
            }
            System.out.println();
        }
        System.out.println();
    }
}
