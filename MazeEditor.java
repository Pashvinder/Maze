public class MazeEditor {

    public static char[][] copyGrid(Maze maze) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }

        int rows = maze.getRows();
        int cols = maze.getCols();
        char[][] copy = new char[rows][cols];

        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                copy[r][c] = maze.getCell(r, c);
            }
        }

        return copy;
    }

    public static Maze setStart(Maze maze, int row, int col) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }
        if (!maze.isInside(row, col)) {
            throw new IllegalArgumentException("Position (" + row + ", " + col + ") is out of bounds.");
        }

        Position end = maze.getEnd();
        if (row == end.getRow() && col == end.getCol()) {
            throw new IllegalArgumentException("Start position cannot be the same as End position.");
        }

        char[][] grid = copyGrid(maze);
        Position oldStart = maze.getStart();
        grid[oldStart.getRow()][oldStart.getCol()] = '.';
        grid[row][col] = 'S';

        return new Maze(grid, new Position(row, col), end);
    }

    public static Maze setEnd(Maze maze, int row, int col) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }
        if (!maze.isInside(row, col)) {
            throw new IllegalArgumentException("Position (" + row + ", " + col + ") is out of bounds.");
        }

        Position start = maze.getStart();
        if (row == start.getRow() && col == start.getCol()) {
            throw new IllegalArgumentException("End position cannot be the same as Start position.");
        }

        char[][] grid = copyGrid(maze);
        Position oldEnd = maze.getEnd();
        grid[oldEnd.getRow()][oldEnd.getCol()] = '.';
        grid[row][col] = 'E';

        return new Maze(grid, start, new Position(row, col));
    }

    public static Maze toggleWall(Maze maze, int row, int col) {
        validateEditableCell(maze, row, col);

        char[][] grid = copyGrid(maze);
        if (grid[row][col] == '#') {
            grid[row][col] = '.';
        } else {
            grid[row][col] = '#';
        }

        return new Maze(grid, maze.getStart(), maze.getEnd());
    }

    public static Maze setCell(Maze maze, int row, int col, boolean isWall) {
        validateEditableCell(maze, row, col);

        char[][] grid = copyGrid(maze);
        if (isWall) {
            grid[row][col] = '#';
        } else {
            grid[row][col] = '.';
        }

        return new Maze(grid, maze.getStart(), maze.getEnd());
    }

    private static void validateEditableCell(Maze maze, int row, int col) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }
        if (!maze.isInside(row, col)) {
            throw new IllegalArgumentException("Position (" + row + ", " + col + ") is out of bounds.");
        }

        Position start = maze.getStart();
        Position end = maze.getEnd();
        if ((row == start.getRow() && col == start.getCol()) ||
            (row == end.getRow() && col == end.getCol())) {
            throw new IllegalArgumentException("Cannot modify Start or End cell.");
        }
    }
}
