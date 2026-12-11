import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

/**
 * Automated HTTP integration test suite for MazeQuest 3D Phase 2.
 */
public class Phase2Test {

    private static final int TEST_PORT = 8099;
    private static final String BASE_URL = "http://localhost:" + TEST_PORT;
    private static final String TEST_LEADERBOARD = "data/phase2-test-leaderboard.txt";
    private static final String TEST_MAZE_NAME = "phase2-test-maze";
    private static final String TEST_MAZE_FILE = "mazes/phase2-test-maze.txt";

    private static int passedCount = 0;
    private static int failedCount = 0;

    static class HttpResponse {
        int status;
        String body;
        String contentType;

        HttpResponse(int status, String body, String contentType) {
            this.status = status;
            this.body = body;
            this.contentType = contentType;
        }
    }

    public static void main(String[] args) {
        System.out.println("=== MazeQuest 3D Phase 2 HTTP Integration Tests ===");

        deleteIfExists(TEST_LEADERBOARD);
        deleteIfExists(TEST_MAZE_FILE);
        GameSession.resetSessionStats();

        try {
            GameServer.startServer(TEST_PORT, TEST_LEADERBOARD);

            testStaticFilesAndSecurity();
            testCorsPreflight();
            testJsonUtil();
            testHealthAndInitialMaze();
            testGenerateMaze();
            testDailyChallenge();
            testEditMaze();
            testSaveListAndLoadMaze();
            testSolveAndRace();
            testSessionEndToEnd();
            testStatsAndLeaderboard();
        } catch (Exception e) {
            failedCount++;
            System.out.println("[FAIL] Unexpected test suite error: " + e.getMessage());
            e.printStackTrace();
        } finally {
            GameServer.stopServer();
            deleteIfExists(TEST_LEADERBOARD);
            deleteIfExists(TEST_MAZE_FILE);
            check("Temporary test files cleaned up",
                !new File(TEST_LEADERBOARD).exists() && !new File(TEST_MAZE_FILE).exists());
        }

        System.out.println("---------------------------------------------------");
        System.out.println("Summary: " + passedCount + " passed, " + failedCount + " failed");

        if (failedCount > 0) {
            System.exit(1);
        }
    }

    private static void testStaticFilesAndSecurity() throws IOException {
        HttpResponse home = sendRequest("GET", "/", null);
        check("GET / serves web/index.html with HTTP 200",
            home.status == 200 &&
            home.contentType != null &&
            home.contentType.contains("text/html") &&
            home.body.contains("MazeQuest 3D"));

        HttpResponse apiTest = sendRequest("GET", "/api-test.html", null);
        check("GET /api-test.html serves API test console with HTTP 200",
            apiTest.status == 200 &&
            apiTest.contentType != null &&
            apiTest.contentType.contains("text/html") &&
            apiTest.body.contains("/api/maze"));

        HttpResponse traversal = sendRequest("GET", "/../Main.java", null);
        check("GET /../Main.java blocks path traversal with 403/404",
            (traversal.status == 403 || traversal.status == 404) &&
            !traversal.body.contains("public class Main"));

        HttpResponse encodedTraversal = sendRequest("GET", "/%2e%2e/Main.java", null);
        check("GET /%2e%2e/Main.java blocks encoded traversal with 403/404",
            (encodedTraversal.status == 403 || encodedTraversal.status == 404) &&
            !encodedTraversal.body.contains("public class Main"));
    }

    private static void testCorsPreflight() throws IOException {
        URL url = URI.create(BASE_URL + "/api/maze").toURL();
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("OPTIONS");
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        int status = conn.getResponseCode();
        String allowOrigin = conn.getHeaderField("Access-Control-Allow-Origin");
        conn.disconnect();

        check("OPTIONS /api/maze returns HTTP 204 with CORS header",
            status == 204 && "*".equals(allowOrigin));
    }

    private static void testJsonUtil() {
        String escaped = JsonUtil.escape("a\\b\"c\nd\te");
        check("JsonUtil.escape escapes backslash, quote, newline, tab",
            escaped.equals("a\\\\b\\\"c\\nd\\te"));

        java.util.HashMap<String, String> query = JsonUtil.parseQueryParams("algo=BFS&name=Alex%20Jr");
        check("JsonUtil.parseQueryParams URL-decodes keys and values",
            "BFS".equals(JsonUtil.getString(query, "algo", "")) &&
            "Alex Jr".equals(JsonUtil.getString(query, "name", "")));

        java.util.HashMap<String, String> parsed = JsonUtil.parseSimpleJsonObject(
            " { \"rows\" : 12 , \"difficulty\" : \"HARD\" , \"fogOfWar\" : true , \"playerName\" : \"Alex, \\\"Pro\\\"\" } ");
        check("JsonUtil.parseSimpleJsonObject parses flat JSON with escapes and whitespace",
            JsonUtil.getInt(parsed, "rows", 0) == 12 &&
            "HARD".equals(JsonUtil.getString(parsed, "difficulty", "")) &&
            JsonUtil.getBoolean(parsed, "fogOfWar", false) &&
            "Alex, \"Pro\"".equals(JsonUtil.getString(parsed, "playerName", "")));
    }

    private static void testHealthAndInitialMaze() throws IOException {
        HttpResponse health = sendRequest("GET", "/api/health", null);
        check("GET /api/health returns HTTP 200 and status message",
            health.status == 200 &&
            health.body.contains("\"ok\":true") &&
            health.body.contains("MazeQuest 3D Server Running"));

        HttpResponse initialMaze = sendRequest("GET", "/api/maze", null);
        check("GET /api/maze returns valid initial maze",
            initialMaze.status == 200 &&
            initialMaze.body.contains("\"ok\":true") &&
            initialMaze.body.contains("\"rows\":10") &&
            initialMaze.body.contains("\"cols\":10") &&
            initialMaze.body.contains("\"solvable\":true"));
    }

    private static void testGenerateMaze() throws IOException {
        HttpResponse easy = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":8,\"cols\":9,\"difficulty\":\"EASY\"}");
        check("POST /api/maze/generate EASY returns solvable 8x9 maze",
            easy.status == 200 &&
            easy.body.contains("\"ok\":true") &&
            easy.body.contains("\"difficulty\":\"EASY\"") &&
            easy.body.contains("\"rows\":8") &&
            easy.body.contains("\"cols\":9") &&
            easy.body.contains("\"solvable\":true"));

        HttpResponse hard = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":10,\"cols\":10,\"difficulty\":\"HARD\"}");
        check("POST /api/maze/generate HARD returns solvable 10x10 maze",
            hard.status == 200 &&
            hard.body.contains("\"ok\":true") &&
            hard.body.contains("\"difficulty\":\"HARD\"") &&
            hard.body.contains("\"rows\":10") &&
            hard.body.contains("\"cols\":10") &&
            hard.body.contains("\"solvable\":true"));

        HttpResponse badBounds = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":3,\"cols\":10,\"difficulty\":\"EASY\"}");
        check("POST /api/maze/generate rejects out-of-bounds dimensions with HTTP 400",
            badBounds.status == 400 && badBounds.body.contains("\"ok\":false"));

        HttpResponse overBounds = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":101,\"cols\":10,\"difficulty\":\"EASY\"}");
        check("POST /api/maze/generate rejects dimensions > 100 with HTTP 400",
            overBounds.status == 400 && overBounds.body.contains("\"ok\":false"));

        HttpResponse big100 = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":100,\"cols\":100,\"difficulty\":\"HARD\"}");
        check("POST /api/maze/generate HARD returns solvable 100x100 maze",
            big100.status == 200 &&
            big100.body.contains("\"ok\":true") &&
            big100.body.contains("\"rows\":100") &&
            big100.body.contains("\"cols\":100") &&
            big100.body.contains("\"solvable\":true"));

        HttpResponse solve100 = sendRequest("GET", "/api/solve?algo=BFS", null);
        check("GET /api/solve?algo=BFS solves 100x100 maze",
            solve100.status == 200 &&
            solve100.body.contains("\"ok\":true") &&
            solve100.body.contains("\"pathFound\":true"));

        String bigSaveName = "phase2-test-100x100";
        String bigSaveFile = "mazes/" + bigSaveName + ".txt";
        try {
            HttpResponse save100 = sendRequest("POST", "/api/maze/save",
                "{\"name\":\"" + bigSaveName + "\"}");
            HttpResponse load100 = sendRequest("POST", "/api/maze/load",
                "{\"name\":\"" + bigSaveName + "\"}");
            check("POST /api/maze/save & load round-trips 100x100 maze",
                save100.status == 200 &&
                load100.status == 200 &&
                load100.body.contains("\"rows\":100") &&
                load100.body.contains("\"cols\":100") &&
                load100.body.contains("\"solvable\":true"));
        } finally {
            deleteIfExists(bigSaveFile);
        }

        // Restore a normal 10x10 maze for subsequent edit/session tests
        sendRequest("POST", "/api/maze/generate",
            "{\"rows\":10,\"cols\":10,\"difficulty\":\"MEDIUM\"}");
    }

    private static void testDailyChallenge() throws IOException {
        HttpResponse daily1 = sendRequest("POST", "/api/maze/daily",
            "{\"rows\":8,\"cols\":8,\"date\":\"2026-12-10\"}");
        HttpResponse daily2 = sendRequest("POST", "/api/maze/daily",
            "{\"rows\":8,\"cols\":8,\"date\":\"2026-12-10\"}");
        HttpResponse dailyOther = sendRequest("POST", "/api/maze/daily",
            "{\"rows\":8,\"cols\":8,\"date\":\"2026-12-11\"}");

        String grid1 = extractJsonArrayRaw(daily1.body, "grid");
        String grid2 = extractJsonArrayRaw(daily2.body, "grid");
        String gridOther = extractJsonArrayRaw(dailyOther.body, "grid");

        check("POST /api/maze/daily same date returns identical grid",
            daily1.status == 200 &&
            daily2.status == 200 &&
            !grid1.isEmpty() &&
            grid1.equals(grid2) &&
            daily1.body.contains("\"date\":\"2026-12-10\""));

        check("POST /api/maze/daily different date returns different grid",
            dailyOther.status == 200 &&
            !gridOther.isEmpty() &&
            !grid1.equals(gridOther));
    }

    private static void testEditMaze() throws IOException {
        HttpResponse currentRes = sendRequest("GET", "/api/maze", null);
        ArrayList<String> grid = extractStringArray(currentRes.body, "grid");
        int rows = grid.size();
        int cols = grid.get(0).length();

        int toggleRow = 2;
        int toggleCol = 2;
        char beforeToggle = grid.get(toggleRow).charAt(toggleCol);

        HttpResponse toggleOn = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"toggleWall\",\"row\":" + toggleRow + ",\"col\":" + toggleCol + "}");
        ArrayList<String> toggledGrid = extractStringArray(toggleOn.body, "grid");
        char afterToggle = toggledGrid.get(toggleRow).charAt(toggleCol);

        HttpResponse toggleBack = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"toggleWall\",\"row\":" + toggleRow + ",\"col\":" + toggleCol + "}");
        ArrayList<String> restoredGrid = extractStringArray(toggleBack.body, "grid");
        char afterRestore = restoredGrid.get(toggleRow).charAt(toggleCol);

        check("POST /api/maze/edit toggleWall flips cell and restores it",
            toggleOn.status == 200 &&
            toggleBack.status == 200 &&
            afterToggle != beforeToggle &&
            afterRestore == beforeToggle);

        HttpResponse setCellWall = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"setCell\",\"row\":2,\"col\":2,\"isWall\":true}");
        ArrayList<String> wallGrid = extractStringArray(setCellWall.body, "grid");
        HttpResponse setCellOpen = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"setCell\",\"row\":2,\"col\":2,\"isWall\":false}");
        ArrayList<String> openGrid = extractStringArray(setCellOpen.body, "grid");
        if (beforeToggle == '#') {
            sendRequest("POST", "/api/maze/edit",
                "{\"action\":\"setCell\",\"row\":2,\"col\":2,\"isWall\":true}");
        }
        check("POST /api/maze/edit setCell sets wall and clears wall",
            setCellWall.status == 200 &&
            wallGrid.get(2).charAt(2) == '#' &&
            setCellOpen.status == 200 &&
            openGrid.get(2).charAt(2) == '.');

        int newStartRow = restoredGrid.get(0).charAt(1) == '.' ? 0 : 1;
        int newStartCol = restoredGrid.get(0).charAt(1) == '.' ? 1 : 0;
        HttpResponse setStartRes = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"setStart\",\"row\":" + newStartRow + ",\"col\":" + newStartCol + "}");
        int[] updatedStart = extractPosition(setStartRes.body, "start");

        check("POST /api/maze/edit setStart moves start position",
            setStartRes.status == 200 &&
            updatedStart[0] == newStartRow &&
            updatedStart[1] == newStartCol);

        int newEndRow = restoredGrid.get(rows - 1).charAt(cols - 2) == '.' ? (rows - 1) : (rows - 2);
        int newEndCol = restoredGrid.get(rows - 1).charAt(cols - 2) == '.' ? (cols - 2) : (cols - 1);
        HttpResponse setEndRes = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"setEnd\",\"row\":" + newEndRow + ",\"col\":" + newEndCol + "}");
        int[] updatedEnd = extractPosition(setEndRes.body, "end");

        check("POST /api/maze/edit setEnd moves end position and keeps solvable",
            setEndRes.status == 200 &&
            updatedEnd[0] == newEndRow &&
            updatedEnd[1] == newEndCol &&
            setEndRes.body.contains("\"solvable\":true"));

        HttpResponse invalidEdit = sendRequest("POST", "/api/maze/edit",
            "{\"action\":\"setStart\",\"row\":" + newEndRow + ",\"col\":" + newEndCol + "}");
        check("POST /api/maze/edit rejects placing start on end with HTTP 400",
            invalidEdit.status == 400 && invalidEdit.body.contains("\"ok\":false"));
    }

    private static void testSaveListAndLoadMaze() throws IOException {
        HttpResponse beforeSave = sendRequest("GET", "/api/maze", null);
        String savedGrid = extractJsonArrayRaw(beforeSave.body, "grid");

        HttpResponse badSave = sendRequest("POST", "/api/maze/save", "{\"name\":\"../evil\"}");
        check("POST /api/maze/save rejects path traversal filename with HTTP 400",
            badSave.status == 400 && badSave.body.contains("\"ok\":false"));

        HttpResponse saveRes = sendRequest("POST", "/api/maze/save",
            "{\"name\":\"" + TEST_MAZE_NAME + "\"}");
        check("POST /api/maze/save writes maze file in mazes/",
            saveRes.status == 200 &&
            saveRes.body.contains("\"ok\":true") &&
            saveRes.body.contains(TEST_MAZE_FILE) &&
            new File(TEST_MAZE_FILE).exists());

        HttpResponse listRes = sendRequest("GET", "/api/maze/list", null);
        check("GET /api/maze/list includes saved maze and sample-maze.txt",
            listRes.status == 200 &&
            listRes.body.contains("\"ok\":true") &&
            listRes.body.contains(TEST_MAZE_NAME + ".txt") &&
            listRes.body.contains("sample-maze.txt"));

        sendRequest("POST", "/api/maze/generate", "{\"rows\":5,\"cols\":5,\"difficulty\":\"EASY\"}");

        HttpResponse loadRes = sendRequest("POST", "/api/maze/load",
            "{\"name\":\"" + TEST_MAZE_NAME + ".txt\"}");
        String loadedGrid = extractJsonArrayRaw(loadRes.body, "grid");
        check("POST /api/maze/load restores saved maze grid accurately",
            loadRes.status == 200 &&
            loadRes.body.contains("\"ok\":true") &&
            loadedGrid.equals(savedGrid));
    }

    private static void testSolveAndRace() throws IOException {
        HttpResponse bfsRes = sendRequest("GET", "/api/solve?algo=BFS", null);
        check("GET /api/solve?algo=BFS returns animated BFS solution",
            bfsRes.status == 200 &&
            bfsRes.body.contains("\"ok\":true") &&
            bfsRes.body.contains("\"algorithmName\":\"BFS\"") &&
            bfsRes.body.contains("\"pathFound\":true") &&
            bfsRes.body.contains("\"visitedOrder\":[") &&
            bfsRes.body.contains("\"directions\":[") &&
            bfsRes.body.contains("\"shortestPathCount\":"));

        HttpResponse dfsRes = sendRequest("GET", "/api/solve?algo=DFS", null);
        check("GET /api/solve?algo=DFS returns animated DFS solution",
            dfsRes.status == 200 &&
            dfsRes.body.contains("\"ok\":true") &&
            dfsRes.body.contains("\"algorithmName\":\"DFS\"") &&
            dfsRes.body.contains("\"pathFound\":true"));

        HttpResponse badAlgo = sendRequest("GET", "/api/solve?algo=ASTAR", null);
        check("GET /api/solve rejects unsupported algo with HTTP 400",
            badAlgo.status == 400 && badAlgo.body.contains("\"ok\":false"));

        HttpResponse raceRes = sendRequest("GET", "/api/race", null);
        check("GET /api/race returns both BFS and DFS animated results",
            raceRes.status == 200 &&
            raceRes.body.contains("\"ok\":true") &&
            raceRes.body.contains("\"bfs\":{") &&
            raceRes.body.contains("\"dfs\":{") &&
            raceRes.body.contains("\"shortestPathCount\":"));
    }

    private static void testSessionEndToEnd() throws IOException {
        HttpResponse noSession = sendRequest("GET", "/api/session/state", null);
        check("GET /api/session/state returns HTTP 400 when no session is active",
            noSession.status == 400 && noSession.body.contains("\"ok\":false"));

        HttpResponse genRes = sendRequest("POST", "/api/maze/generate",
            "{\"rows\":8,\"cols\":8,\"difficulty\":\"EASY\"}");
        check("Generated 8x8 EASY maze for session end-to-end test",
            genRes.status == 200 && genRes.body.contains("\"solvable\":true"));

        HttpResponse startRes = sendRequest("POST", "/api/session/start",
            "{\"playerName\":\"Phase2Tester\",\"difficulty\":\"HARD\",\"fogOfWar\":true,\"livingMaze\":true}");
        check("POST /api/session/start initializes active session with Fog of War and Living Maze",
            startRes.status == 200 &&
            startRes.body.contains("\"ok\":true") &&
            startRes.body.contains("\"playerName\":\"Phase2Tester\"") &&
            startRes.body.contains("\"fogOfWar\":true") &&
            startRes.body.contains("\"livingMazeEnabled\":true") &&
            startRes.body.contains("\"visibleCells\":[") &&
            startRes.body.contains("\"completed\":false"));

        HttpResponse stateRes = sendRequest("GET", "/api/session/state", null);
        check("GET /api/session/state returns active session",
            stateRes.status == 200 && stateRes.body.contains("\"playerName\":\"Phase2Tester\""));

        HttpResponse blockedMove = sendRequest("POST", "/api/session/move", "{\"direction\":\"UP\"}");
        check("POST /api/session/move returns moved:false on out-of-bounds move",
            blockedMove.status == 200 &&
            blockedMove.body.contains("\"moved\":false") &&
            blockedMove.body.contains("\"steps\":0"));

        int[] playerPos = extractPosition(startRes.body, "playerPos");
        boolean completed = false;
        boolean allMovesOk = true;
        boolean sawWallShift = false;
        String finalMoveBody = "";
        int guard = 0;

        while (!completed && guard < 200) {
            HttpResponse hintRes = sendRequest("POST", "/api/session/hint", "{}");
            if (hintRes.status != 200 || hintRes.body.contains("\"hint\":null")) {
                allMovesOk = false;
                break;
            }
            int[] hintPos = extractPosition(hintRes.body, "hint");
            String dir = directionBetween(playerPos[0], playerPos[1], hintPos[0], hintPos[1]);
            if (dir.isEmpty()) {
                allMovesOk = false;
                break;
            }

            HttpResponse moveRes = sendRequest("POST", "/api/session/move",
                "{\"direction\":\"" + dir + "\"}");
            if (moveRes.status != 200 || !moveRes.body.contains("\"moved\":true")) {
                allMovesOk = false;
                break;
            }
            if (moveRes.body.contains("\"wallShifted\":true")) {
                sawWallShift = true;
            }

            playerPos = extractPosition(moveRes.body, "playerPos");
            completed = moveRes.body.contains("\"completed\":true");
            finalMoveBody = moveRes.body;
            guard++;
        }

        int finalScore = extractInt(finalMoveBody, "score");
        int finalStars = extractInt(finalMoveBody, "stars");
        int finalSteps = extractInt(finalMoveBody, "steps");

        check("POST /api/session/hint + /move solves maze end-to-end with Living Maze active",
            allMovesOk &&
            completed &&
            finalSteps > 0 &&
            finalScore >= 100 &&
            finalStars >= 1 &&
            sawWallShift &&
            finalMoveBody.contains("\"optimalPath\":[") &&
            finalMoveBody.contains("\"shortestPathCount\":"));

        check("Completed session saved leaderboard entry to test leaderboard file",
            new File(TEST_LEADERBOARD).exists() && new File(TEST_LEADERBOARD).length() > 0);
    }

    private static void testStatsAndLeaderboard() throws IOException {
        HttpResponse statsRes = sendRequest("GET", "/api/stats", null);
        int generated = extractInt(statsRes.body, "mazesGenerated");
        int solved = extractInt(statsRes.body, "mazesSolved");
        int saved = extractInt(statsRes.body, "mazesSaved");

        check("GET /api/stats returns accurate counters and saved leaderboard entry",
            statsRes.status == 200 &&
            statsRes.body.contains("\"ok\":true") &&
            generated >= 4 &&
            solved >= 4 &&
            saved >= 1 &&
            statsRes.body.contains("\"playerName\":\"Phase2Tester\"") &&
            statsRes.body.contains("\"difficulty\":\"HARD\""));
    }

    private static HttpResponse sendRequest(String method, String path, String jsonBody) throws IOException {
        URL url = URI.create(BASE_URL + path).toURL();
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod(method);
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);

        if (jsonBody != null) {
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
            }
        }

        int status = conn.getResponseCode();
        String contentType = conn.getContentType();
        InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        String responseBody = "";
        if (stream != null) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int bytesRead;
            while ((bytesRead = stream.read(buffer)) != -1) {
                out.write(buffer, 0, bytesRead);
            }
            stream.close();
            responseBody = new String(out.toByteArray(), StandardCharsets.UTF_8);
        }

        conn.disconnect();
        return new HttpResponse(status, responseBody, contentType);
    }

    private static String directionBetween(int fromRow, int fromCol, int toRow, int toCol) {
        int dr = toRow - fromRow;
        int dc = toCol - fromCol;
        if (dr == -1 && dc == 0) {
            return "UP";
        }
        if (dr == 1 && dc == 0) {
            return "DOWN";
        }
        if (dr == 0 && dc == -1) {
            return "LEFT";
        }
        if (dr == 0 && dc == 1) {
            return "RIGHT";
        }
        return "";
    }

    private static int[] extractPosition(String json, String key) {
        String token = "\"" + key + "\":{";
        int idx = json.indexOf(token);
        if (idx == -1) {
            return new int[] { -1, -1 };
        }
        int start = idx + token.length() - 1;
        int end = json.indexOf("}", start);
        if (end == -1) {
            return new int[] { -1, -1 };
        }
        String sub = json.substring(start, end + 1);
        int row = extractInt(sub, "row");
        int col = extractInt(sub, "col");
        return new int[] { row, col };
    }

    private static int extractInt(String json, String key) {
        String token = "\"" + key + "\":";
        int idx = json.indexOf(token);
        if (idx == -1) {
            return -1;
        }
        int start = idx + token.length();
        while (start < json.length() && Character.isWhitespace(json.charAt(start))) {
            start++;
        }
        int end = start;
        if (end < json.length() && json.charAt(end) == '-') {
            end++;
        }
        while (end < json.length() && Character.isDigit(json.charAt(end))) {
            end++;
        }
        if (end == start) {
            return -1;
        }
        return Integer.parseInt(json.substring(start, end));
    }

    private static String extractJsonArrayRaw(String json, String key) {
        String token = "\"" + key + "\":[";
        int idx = json.indexOf(token);
        if (idx == -1) {
            return "";
        }
        int start = idx + token.length() - 1;
        int end = json.indexOf("]", start);
        if (end == -1) {
            return "";
        }
        return json.substring(start, end + 1);
    }

    private static ArrayList<String> extractStringArray(String json, String key) {
        ArrayList<String> list = new ArrayList<String>();
        String raw = extractJsonArrayRaw(json, key);
        if (raw.length() < 2) {
            return list;
        }
        int i = 0;
        while (i < raw.length()) {
            int open = raw.indexOf('"', i);
            if (open == -1) {
                break;
            }
            int close = raw.indexOf('"', open + 1);
            if (close == -1) {
                break;
            }
            list.add(raw.substring(open + 1, close));
            i = close + 1;
        }
        return list;
    }

    private static void deleteIfExists(String path) {
        File file = new File(path);
        if (file.exists()) {
            file.delete();
        }
    }

    private static void check(String name, boolean condition) {
        if (condition) {
            passedCount++;
            System.out.println("[PASS] " + name);
        } else {
            failedCount++;
            System.out.println("[FAIL] " + name);
        }
    }
}
