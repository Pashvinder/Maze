import java.io.UnsupportedEncodingException;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.HashMap;

/**
 * Beginner-friendly JSON serialization and flat-object parsing utilities.
 */
public class JsonUtil {

    public static String escape(String text) {
        if (text == null) {
            return "";
        }

        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (ch == '\\') {
                sb.append("\\\\");
            } else if (ch == '"') {
                sb.append("\\\"");
            } else if (ch == '\n') {
                sb.append("\\n");
            } else if (ch == '\r') {
                sb.append("\\r");
            } else if (ch == '\t') {
                sb.append("\\t");
            } else if (ch == '\b') {
                sb.append("\\b");
            } else if (ch == '\f') {
                sb.append("\\f");
            } else if (ch < 32) {
                String hex = Integer.toHexString(ch);
                sb.append("\\u");
                for (int k = hex.length(); k < 4; k++) {
                    sb.append('0');
                }
                sb.append(hex);
            } else {
                sb.append(ch);
            }
        }
        return sb.toString();
    }

    public static String positionToJson(Position p) {
        if (p == null) {
            return "null";
        }
        return "{\"row\":" + p.getRow() + ",\"col\":" + p.getCol() + "}";
    }

    public static String positionListToJson(ArrayList<Position> list) {
        if (list == null) {
            return "[]";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("[");
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) {
                sb.append(",");
            }
            sb.append(positionToJson(list.get(i)));
        }
        sb.append("]");
        return sb.toString();
    }

    public static String stringListToJson(ArrayList<String> list) {
        if (list == null) {
            return "[]";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("[");
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) {
                sb.append(",");
            }
            sb.append("\"").append(escape(list.get(i))).append("\"");
        }
        sb.append("]");
        return sb.toString();
    }

    public static String mazeToJson(Maze maze) {
        if (maze == null) {
            return "null";
        }

        SearchResult bfsResult = PathFinder.bfs(maze);
        long shortestPathCount = PathCounter.countShortestPaths(maze);

        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"rows\":").append(maze.getRows()).append(",");
        sb.append("\"cols\":").append(maze.getCols()).append(",");
        sb.append("\"start\":").append(positionToJson(maze.getStart())).append(",");
        sb.append("\"end\":").append(positionToJson(maze.getEnd())).append(",");

        sb.append("\"grid\":[");
        for (int r = 0; r < maze.getRows(); r++) {
            if (r > 0) {
                sb.append(",");
            }
            StringBuilder rowStr = new StringBuilder();
            for (int c = 0; c < maze.getCols(); c++) {
                rowStr.append(maze.getCell(r, c));
            }
            sb.append("\"").append(escape(rowStr.toString())).append("\"");
        }
        sb.append("],");

        sb.append("\"solvable\":").append(bfsResult.isPathFound()).append(",");
        sb.append("\"shortestPathLength\":").append(bfsResult.getPathLength()).append(",");
        sb.append("\"shortestPathCount\":").append(shortestPathCount);
        sb.append("}");
        return sb.toString();
    }

    public static String animatedResultToJson(AnimatedSearchResult result) {
        if (result == null) {
            return "null";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"algorithmName\":\"").append(escape(result.getAlgorithmName())).append("\",");
        sb.append("\"pathFound\":").append(result.isPathFound()).append(",");
        sb.append("\"visitedCount\":").append(result.getVisitedCount()).append(",");
        sb.append("\"pathLength\":").append(result.getPathLength()).append(",");
        sb.append("\"visitedOrder\":").append(positionListToJson(result.getVisitedOrder())).append(",");
        sb.append("\"path\":").append(positionListToJson(result.getPath())).append(",");
        sb.append("\"directions\":").append(stringListToJson(result.getDirections()));
        sb.append("}");
        return sb.toString();
    }

    public static String leaderboardEntryToJson(LeaderboardEntry entry) {
        if (entry == null) {
            return "null";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"playerName\":\"").append(escape(entry.getPlayerName())).append("\",");
        sb.append("\"difficulty\":\"").append(escape(entry.getDifficulty())).append("\",");
        sb.append("\"rows\":").append(entry.getRows()).append(",");
        sb.append("\"cols\":").append(entry.getCols()).append(",");
        sb.append("\"steps\":").append(entry.getSteps()).append(",");
        sb.append("\"optimalSteps\":").append(entry.getOptimalSteps()).append(",");
        sb.append("\"score\":").append(entry.getScore()).append(",");
        sb.append("\"stars\":").append(entry.getStars()).append(",");
        sb.append("\"timeSeconds\":").append(entry.getTimeSeconds()).append(",");
        sb.append("\"date\":\"").append(escape(entry.getDate())).append("\"");
        sb.append("}");
        return sb.toString();
    }

    public static String leaderboardToJson(ArrayList<LeaderboardEntry> entries) {
        if (entries == null) {
            return "[]";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("[");
        for (int i = 0; i < entries.size(); i++) {
            if (i > 0) {
                sb.append(",");
            }
            sb.append(leaderboardEntryToJson(entries.get(i)));
        }
        sb.append("]");
        return sb.toString();
    }

    public static String errorJson(String message) {
        return "{\"ok\":false,\"error\":\"" + escape(message) + "\"}";
    }

    public static HashMap<String, String> parseQueryParams(String query) {
        HashMap<String, String> params = new HashMap<String, String>();
        if (query == null || query.trim().isEmpty()) {
            return params;
        }

        String[] pairs = query.split("&");
        for (int i = 0; i < pairs.length; i++) {
            String pair = pairs[i];
            if (pair.isEmpty()) {
                continue;
            }
            int eqIndex = pair.indexOf('=');
            String rawKey;
            String rawValue;
            if (eqIndex == -1) {
                rawKey = pair;
                rawValue = "";
            } else {
                rawKey = pair.substring(0, eqIndex);
                rawValue = pair.substring(eqIndex + 1);
            }

            String key = decodeUrlComponent(rawKey);
            String value = decodeUrlComponent(rawValue);
            if (!key.isEmpty()) {
                params.put(key, value);
            }
        }
        return params;
    }

    public static HashMap<String, String> parseSimpleJsonObject(String body) {
        HashMap<String, String> map = new HashMap<String, String>();
        if (body == null) {
            return map;
        }

        String text = body.trim();
        if (text.isEmpty()) {
            return map;
        }

        int[] indexRef = new int[] { 0 };
        skipWhitespace(text, indexRef);
        if (indexRef[0] >= text.length() || text.charAt(indexRef[0]) != '{') {
            return map;
        }
        indexRef[0]++;

        while (indexRef[0] < text.length()) {
            skipWhitespace(text, indexRef);
            if (indexRef[0] >= text.length() || text.charAt(indexRef[0]) == '}') {
                break;
            }

            if (text.charAt(indexRef[0]) == ',') {
                indexRef[0]++;
                continue;
            }

            String key;
            if (text.charAt(indexRef[0]) == '"') {
                key = readQuotedString(text, indexRef);
            } else {
                break;
            }

            skipWhitespace(text, indexRef);
            if (indexRef[0] >= text.length() || text.charAt(indexRef[0]) != ':') {
                break;
            }
            indexRef[0]++;

            skipWhitespace(text, indexRef);
            if (indexRef[0] >= text.length()) {
                break;
            }

            char valueStart = text.charAt(indexRef[0]);
            if (valueStart == '"') {
                String value = readQuotedString(text, indexRef);
                map.put(key, value);
            } else if (valueStart == '{' || valueStart == '[') {
                skipNestedStructure(text, indexRef);
            } else {
                int start = indexRef[0];
                while (indexRef[0] < text.length()) {
                    char ch = text.charAt(indexRef[0]);
                    if (ch == ',' || ch == '}' || Character.isWhitespace(ch)) {
                        break;
                    }
                    indexRef[0]++;
                }
                String token = text.substring(start, indexRef[0]).trim();
                if (token.equals("null")) {
                    map.put(key, null);
                } else if (!token.isEmpty()) {
                    map.put(key, token);
                }
            }

            skipWhitespace(text, indexRef);
            if (indexRef[0] < text.length() && text.charAt(indexRef[0]) == ',') {
                indexRef[0]++;
            } else if (indexRef[0] < text.length() && text.charAt(indexRef[0]) == '}') {
                break;
            }
        }

        return map;
    }

    public static String getString(HashMap<String, String> map, String key, String defaultVal) {
        if (map == null || key == null || !map.containsKey(key)) {
            return defaultVal;
        }
        String value = map.get(key);
        if (value == null) {
            return defaultVal;
        }
        return value;
    }

    public static int getInt(HashMap<String, String> map, String key, int defaultVal) {
        if (map == null || key == null || !map.containsKey(key)) {
            return defaultVal;
        }
        String value = map.get(key);
        if (value == null || value.trim().isEmpty()) {
            return defaultVal;
        }
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException e) {
            return defaultVal;
        }
    }

    public static boolean getBoolean(HashMap<String, String> map, String key, boolean defaultVal) {
        if (map == null || key == null || !map.containsKey(key)) {
            return defaultVal;
        }
        String value = map.get(key);
        if (value == null || value.trim().isEmpty()) {
            return defaultVal;
        }
        String normalized = value.trim().toLowerCase();
        if (normalized.equals("true")) {
            return true;
        }
        if (normalized.equals("false")) {
            return false;
        }
        return defaultVal;
    }

    private static String decodeUrlComponent(String raw) {
        try {
            return URLDecoder.decode(raw, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            return raw;
        } catch (IllegalArgumentException e) {
            return raw;
        }
    }

    private static void skipWhitespace(String text, int[] indexRef) {
        while (indexRef[0] < text.length() && Character.isWhitespace(text.charAt(indexRef[0]))) {
            indexRef[0]++;
        }
    }

    private static String readQuotedString(String text, int[] indexRef) {
        int i = indexRef[0] + 1;
        StringBuilder sb = new StringBuilder();
        while (i < text.length()) {
            char ch = text.charAt(i);
            if (ch == '"') {
                indexRef[0] = i + 1;
                return sb.toString();
            }
            if (ch == '\\' && i + 1 < text.length()) {
                char next = text.charAt(i + 1);
                if (next == '"' || next == '\\' || next == '/') {
                    sb.append(next);
                    i += 2;
                    continue;
                } else if (next == 'n') {
                    sb.append('\n');
                    i += 2;
                    continue;
                } else if (next == 'r') {
                    sb.append('\r');
                    i += 2;
                    continue;
                } else if (next == 't') {
                    sb.append('\t');
                    i += 2;
                    continue;
                } else if (next == 'b') {
                    sb.append('\b');
                    i += 2;
                    continue;
                } else if (next == 'f') {
                    sb.append('\f');
                    i += 2;
                    continue;
                } else if (next == 'u' && i + 5 < text.length()) {
                    String hex = text.substring(i + 2, i + 6);
                    try {
                        int code = Integer.parseInt(hex, 16);
                        sb.append((char) code);
                        i += 6;
                        continue;
                    } catch (NumberFormatException e) {
                        sb.append(next);
                        i += 2;
                        continue;
                    }
                } else {
                    sb.append(next);
                    i += 2;
                    continue;
                }
            }
            sb.append(ch);
            i++;
        }
        indexRef[0] = i;
        return sb.toString();
    }

    private static void skipNestedStructure(String text, int[] indexRef) {
        int depth = 0;
        while (indexRef[0] < text.length()) {
            char ch = text.charAt(indexRef[0]);
            if (ch == '"') {
                readQuotedString(text, indexRef);
                continue;
            }
            if (ch == '{' || ch == '[') {
                depth++;
            } else if (ch == '}' || ch == ']') {
                depth--;
                indexRef[0]++;
                if (depth <= 0) {
                    break;
                }
                continue;
            }
            indexRef[0]++;
        }
    }
}
