import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Queue;

public class SearchAnimator {

    private static final int[][] DIRECTIONS = {
        {-1, 0},
        {1, 0},
        {0, -1},
        {0, 1}
    };

    public static AnimatedSearchResult animateBfs(Maze maze) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }

        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        boolean[][] visited = new boolean[rows][cols];
        Position[][] parent = new Position[rows][cols];
        ArrayList<Position> visitedOrder = new ArrayList<Position>();

        Queue<Position> queue = new ArrayDeque<Position>();
        visited[start.getRow()][start.getCol()] = true;
        queue.add(start);

        boolean found = false;

        while (!queue.isEmpty()) {
            Position current = queue.poll();
            visitedOrder.add(current);

            if (current.equals(end)) {
                found = true;
                break;
            }

            for (int i = 0; i < DIRECTIONS.length; i++) {
                int newRow = current.getRow() + DIRECTIONS[i][0];
                int newCol = current.getCol() + DIRECTIONS[i][1];

                if (maze.isValidMove(newRow, newCol) && !visited[newRow][newCol]) {
                    visited[newRow][newCol] = true;
                    parent[newRow][newCol] = current;
                    queue.add(new Position(newRow, newCol));
                }
            }
        }

        ArrayList<Position> path;
        ArrayList<String> directions;
        if (found) {
            path = reconstructPath(parent, start, end);
            directions = getStepDirections(path);
        } else {
            path = new ArrayList<Position>();
            directions = new ArrayList<String>();
        }

        return new AnimatedSearchResult("BFS", found, visitedOrder, path, directions);
    }

    public static AnimatedSearchResult animateDfs(Maze maze) {
        if (maze == null) {
            throw new IllegalArgumentException("Maze cannot be null.");
        }

        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        boolean[][] visited = new boolean[rows][cols];
        Position[][] parent = new Position[rows][cols];
        ArrayList<Position> visitedOrder = new ArrayList<Position>();

        ArrayDeque<Position> stack = new ArrayDeque<Position>();
        visited[start.getRow()][start.getCol()] = true;
        stack.push(start);

        boolean found = false;

        while (!stack.isEmpty()) {
            Position current = stack.pop();
            visitedOrder.add(current);

            if (current.equals(end)) {
                found = true;
                break;
            }

            for (int i = DIRECTIONS.length - 1; i >= 0; i--) {
                int newRow = current.getRow() + DIRECTIONS[i][0];
                int newCol = current.getCol() + DIRECTIONS[i][1];

                if (maze.isValidMove(newRow, newCol) && !visited[newRow][newCol]) {
                    visited[newRow][newCol] = true;
                    parent[newRow][newCol] = current;
                    stack.push(new Position(newRow, newCol));
                }
            }
        }

        ArrayList<Position> path;
        ArrayList<String> directions;
        if (found) {
            path = reconstructPath(parent, start, end);
            directions = getStepDirections(path);
        } else {
            path = new ArrayList<Position>();
            directions = new ArrayList<String>();
        }

        return new AnimatedSearchResult("DFS", found, visitedOrder, path, directions);
    }

    public static ArrayList<String> getStepDirections(ArrayList<Position> path) {
        ArrayList<String> directions = new ArrayList<String>();
        if (path == null || path.size() < 2) {
            return directions;
        }

        for (int i = 0; i < path.size() - 1; i++) {
            Position current = path.get(i);
            Position next = path.get(i + 1);
            int dr = next.getRow() - current.getRow();
            int dc = next.getCol() - current.getCol();

            if (dr == -1 && dc == 0) {
                directions.add("Up");
            } else if (dr == 1 && dc == 0) {
                directions.add("Down");
            } else if (dr == 0 && dc == -1) {
                directions.add("Left");
            } else if (dr == 0 && dc == 1) {
                directions.add("Right");
            }
        }

        return directions;
    }

    private static ArrayList<Position> reconstructPath(Position[][] parent, Position start, Position end) {
        ArrayList<Position> path = new ArrayList<Position>();
        Position current = end;

        while (current != null) {
            path.add(current);
            if (current.equals(start)) {
                break;
            }
            current = parent[current.getRow()][current.getCol()];
        }

        Collections.reverse(path);
        return path;
    }
}
