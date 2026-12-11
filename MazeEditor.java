import java.io.BufferedReader;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileReader;
import java.io.IOException;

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

    public static Maze loadMazeExtended(String filePath, int minSize, int maxSize)
        throws IOException, InvalidMazeException {
        if (filePath == null || filePath.trim().isEmpty()) {
            throw new InvalidMazeException("Maze file path is required.");
        }

        File file = new File(filePath);
        if (!file.exists()) {
            throw new FileNotFoundException("Maze file not found: " + filePath);
        }

        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            String header = reader.readLine();
            if (header == null) {
                throw new InvalidMazeException("Maze file is empty.");
            }

            String[] parts = header.trim().split("\\s+");
            if (parts.length != 2) {
                throw new InvalidMazeException("Header must contain two integers: rows and columns.");
            }

            int rows;
            int cols;
            try {
                rows = Integer.parseInt(parts[0]);
                cols = Integer.parseInt(parts[1]);
            } catch (NumberFormatException e) {
                throw new InvalidMazeException("Dimensions must be numeric integers.");
            }

            if (rows < minSize || rows > maxSize || cols < minSize || cols > maxSize) {
                throw new InvalidMazeException("Dimensions must be between " + minSize + " and " + maxSize + ".");
            }

            char[][] grid = new char[rows][cols];
            Position start = null;
            Position end = null;
            int sCount = 0;
            int eCount = 0;

            for (int r = 0; r < rows; r++) {
                String line = reader.readLine();
                if (line == null) {
                    throw new InvalidMazeException("File has fewer rows than expected: " + rows);
                }
                if (line.length() != cols) {
                    throw new InvalidMazeException("Row " + (r + 1) + " length does not match column count: " + cols);
                }

                for (int c = 0; c < cols; c++) {
                    char ch = line.charAt(c);
                    if (ch != 'S' && ch != 'E' && ch != '#' && ch != '.') {
                        throw new InvalidMazeException("Invalid character '" + ch + "' in maze.");
                    }
                    if (ch == 'S') {
                        sCount++;
                        start = new Position(r, c);
                    } else if (ch == 'E') {
                        eCount++;
                        end = new Position(r, c);
                    }
                    grid[r][c] = ch;
                }
            }

            if (sCount != 1) {
                throw new InvalidMazeException("Maze must contain exactly one start ('S'). Found: " + sCount);
            }
            if (eCount != 1) {
                throw new InvalidMazeException("Maze must contain exactly one destination ('E'). Found: " + eCount);
            }

            return new Maze(grid, start, end);
        }
    }
}
