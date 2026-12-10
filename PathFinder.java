import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Queue;

public class PathFinder {

    private static final int[][] DIRECTIONS = {
        {-1, 0},
        {1, 0},
        {0, -1},
        {0, 1}
    };

    public static SearchResult bfs(Maze maze) {
        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        boolean[][] visited = new boolean[rows][cols];
        Position[][] parent = new Position[rows][cols];
        int visitedCount = 0;

        Queue<Position> queue = new ArrayDeque<Position>();

        visited[start.getRow()][start.getCol()] = true;
        visitedCount++;
        queue.add(start);

        boolean found = false;

        while (!queue.isEmpty()) {
            Position current = queue.poll();

            if (current.equals(end)) {
                found = true;
                break;
            }

            for (int i = 0; i < DIRECTIONS.length; i++) {
                int newRow = current.getRow() + DIRECTIONS[i][0];
                int newCol = current.getCol() + DIRECTIONS[i][1];

                if (maze.isValidMove(newRow, newCol) && !visited[newRow][newCol]) {
                    visited[newRow][newCol] = true;
                    visitedCount++;
                    parent[newRow][newCol] = current;
                    queue.add(new Position(newRow, newCol));
                }
            }
        }

        ArrayList<Position> path;
        if (found) {
            path = reconstructPath(parent, start, end);
        } else {
            path = new ArrayList<Position>();
        }

        return new SearchResult("BFS", found, path, visitedCount);
    }

    public static SearchResult dfs(Maze maze) {
        int rows = maze.getRows();
        int cols = maze.getCols();
        Position start = maze.getStart();
        Position end = maze.getEnd();

        boolean[][] visited = new boolean[rows][cols];
        Position[][] parent = new Position[rows][cols];
        int visitedCount = 0;

        ArrayDeque<Position> stack = new ArrayDeque<Position>();

        visited[start.getRow()][start.getCol()] = true;
        visitedCount++;
        stack.push(start);

        boolean found = false;

        while (!stack.isEmpty()) {
            Position current = stack.pop();

            if (current.equals(end)) {
                found = true;
                break;
            }

            for (int i = DIRECTIONS.length - 1; i >= 0; i--) {
                int newRow = current.getRow() + DIRECTIONS[i][0];
                int newCol = current.getCol() + DIRECTIONS[i][1];

                if (maze.isValidMove(newRow, newCol) && !visited[newRow][newCol]) {
                    visited[newRow][newCol] = true;
                    visitedCount++;
                    parent[newRow][newCol] = current;
                    stack.push(new Position(newRow, newCol));
                }
            }
        }

        ArrayList<Position> path;
        if (found) {
            path = reconstructPath(parent, start, end);
        } else {
            path = new ArrayList<Position>();
        }

        return new SearchResult("DFS", found, path, visitedCount);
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
