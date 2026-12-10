import java.util.ArrayDeque;
import java.util.Queue;

public class PathCounter {

    private static final int[][] DIRECTIONS = {
        {-1, 0},
        {1, 0},
        {0, -1},
        {0, 1}
    };

    private static final long MAX_WAYS = 1000000000L;

    public static long countShortestPaths(Maze maze) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }

        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        int[][] dist = new int[rows][cols];
        long[][] ways = new long[rows][cols];

        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                dist[r][c] = -1;
                ways[r][c] = 0L;
            }
        }

        Queue<Position> queue = new ArrayDeque<Position>();
        dist[start.getRow()][start.getCol()] = 0;
        ways[start.getRow()][start.getCol()] = 1L;
        queue.add(start);

        while (!queue.isEmpty()) {
            Position current = queue.poll();
            int r = current.getRow();
            int c = current.getCol();

            for (int i = 0; i < DIRECTIONS.length; i++) {
                int nr = r + DIRECTIONS[i][0];
                int nc = c + DIRECTIONS[i][1];

                if (!maze.isValidMove(nr, nc)) {
                    continue;
                }

                if (dist[nr][nc] == -1) {
                    dist[nr][nc] = dist[r][c] + 1;
                    ways[nr][nc] = ways[r][c];
                    queue.add(new Position(nr, nc));
                } else if (dist[nr][nc] == dist[r][c] + 1) {
                    long sum = ways[nr][nc] + ways[r][c];
                    if (sum > MAX_WAYS) {
                        sum = MAX_WAYS;
                    }
                    ways[nr][nc] = sum;
                }
            }
        }

        return ways[end.getRow()][end.getCol()];
    }
}
