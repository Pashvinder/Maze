import java.util.ArrayList;

public class AnimatedSearchResult {

    private String algorithmName;
    private boolean pathFound;
    private ArrayList<Position> visitedOrder;
    private ArrayList<Position> path;
    private ArrayList<String> directions;

    public AnimatedSearchResult(
        String algorithmName,
        boolean pathFound,
        ArrayList<Position> visitedOrder,
        ArrayList<Position> path,
        ArrayList<String> directions
    ) {
        this.algorithmName = algorithmName;
        this.pathFound = pathFound;
        this.visitedOrder = visitedOrder != null ? visitedOrder : new ArrayList<Position>();
        this.path = path != null ? path : new ArrayList<Position>();
        this.directions = directions != null ? directions : new ArrayList<String>();
    }

    public String getAlgorithmName() {
        return algorithmName;
    }

    public boolean isPathFound() {
        return pathFound;
    }

    public ArrayList<Position> getVisitedOrder() {
        return visitedOrder;
    }

    public ArrayList<Position> getPath() {
        return path;
    }

    public ArrayList<String> getDirections() {
        return directions;
    }

    public int getVisitedCount() {
        return visitedOrder.size();
    }

    public int getPathLength() {
        if (!pathFound || path.isEmpty()) {
            return 0;
        }
        return path.size() - 1;
    }
}
