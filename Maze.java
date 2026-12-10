public class Maze {

    private char[][] grid;
    private int rows;
    private int cols;
    private Position start;
    private Position end;

    public Maze(char[][] grid, Position start, Position end) {
        this.grid = grid;
        this.rows = grid.length;
        this.cols = grid[0].length;
        this.start = start;
        this.end = end;
    }

    public int getRows() {
        return rows;
    }

    public int getCols() {
        return cols;
    }

    public Position getStart() {
        return start;
    }

    public Position getEnd() {
        return end;
    }

    public char getCell(int row, int col) {
        return grid[row][col];
    }

    public boolean isInside(int row, int col) {
        return row >= 0 && row < rows && col >= 0 && col < cols;
    }

    public boolean isValidMove(int row, int col) {
        return isInside(row, col) && grid[row][col] != '#';
    }
}
