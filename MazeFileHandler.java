import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;

public class MazeFileHandler {

    public static void saveMaze(Maze maze, String filePath) throws IOException {
        try (BufferedWriter writer = new BufferedWriter(new FileWriter(filePath))) {
            writer.write(maze.getRows() + " " + maze.getCols());
            writer.newLine();

            for (int r = 0; r < maze.getRows(); r++) {
                StringBuilder rowStr = new StringBuilder();
                for (int c = 0; c < maze.getCols(); c++) {
                    rowStr.append(maze.getCell(r, c));
                }
                writer.write(rowStr.toString());
                writer.newLine();
            }
        }
    }

    public static Maze loadMaze(String filePath) throws IOException, InvalidMazeException {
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

            if (rows < MazeGenerator.MIN_SIZE || rows > MazeGenerator.MAX_SIZE ||
                cols < MazeGenerator.MIN_SIZE || cols > MazeGenerator.MAX_SIZE) {
                throw new InvalidMazeException("Dimensions must be between " 
                    + MazeGenerator.MIN_SIZE + " and " + MazeGenerator.MAX_SIZE + ".");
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
