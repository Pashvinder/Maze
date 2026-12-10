import java.util.ArrayList;

public class SearchResult {

    private String algorithmName;
    private boolean pathFound;
    private ArrayList<Position> path;
    private int visitedCount;

    public SearchResult(String algorithmName, boolean pathFound, ArrayList<Position> path, int visitedCount) {
        this.algorithmName = algorithmName;
        this.pathFound = pathFound;
        this.path = path;
        this.visitedCount = visitedCount;
    }

    public String getAlgorithmName() {
        return algorithmName;
    }

    public boolean isPathFound() {
        return pathFound;
    }

    public ArrayList<Position> getPath() {
        return path;
    }

    public int getVisitedCount() {
        return visitedCount;
    }

    public int getPathLength() {
        if (!pathFound || path.isEmpty()) {
            return 0;
        }
        return path.size() - 1;
    }
}
