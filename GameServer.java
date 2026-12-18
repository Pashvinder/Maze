import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Built-in HTTP server exposing the MazeQuest 3D REST API and serving static files from web/.
 */
public class GameServer {

    public static final int DEFAULT_PORT = 8080;

    private static final Object STATE_LOCK = new Object();
    private static HttpServer server = null;
    private static ExecutorService serverExecutor = null;
    private static Maze currentMaze = LevelGenerator.generateByDifficulty(10, 10, "MEDIUM");
    private static GameSession currentSession = null;
    private static String leaderboardPath = GameSession.DEFAULT_LEADERBOARD_PATH;

    public static void main(String[] args) {
        int port = DEFAULT_PORT;
        if (args != null && args.length > 0) {
            try {
                port = Integer.parseInt(args[0].trim());
                if (port < 1 || port > 65535) {
                    System.err.println("Invalid port number. Port must be between 1 and 65535.");
                    System.exit(1);
                }
            } catch (NumberFormatException e) {
                System.err.println("Invalid port argument: " + args[0]);
                System.exit(1);
            }
        }

        try {
            startServer(port);
            System.out.println("MazeQuest 3D Server running at http://localhost:" + port);
            System.out.println("Press Ctrl+C to stop.");
        } catch (IOException e) {
            System.err.println("Failed to start server on port " + port + ": " + e.getMessage());
            System.exit(1);
        }
    }

    public static HttpServer startServer(int port) throws IOException {
        synchronized (STATE_LOCK) {
            if (server != null) {
                server.stop(0);
                server = null;
            }
            if (currentMaze == null) {
                currentMaze = LevelGenerator.generateByDifficulty(10, 10, "MEDIUM");
            }
            currentSession = null;

            HttpServer newServer = HttpServer.create(new InetSocketAddress(port), 0);
            newServer.createContext("/api/", new ApiHandler());
            newServer.createContext("/", new StaticHandler());
            serverExecutor = Executors.newFixedThreadPool(8);
            newServer.setExecutor(serverExecutor);
            newServer.start();
            server = newServer;
            return server;
        }
    }

    public static HttpServer startServer(int port, String customLeaderboardPath) throws IOException {
        setLeaderboardPath(customLeaderboardPath);
        return startServer(port);
    }

    public static void stopServer() {
        synchronized (STATE_LOCK) {
            if (server != null) {
                server.stop(0);
                server = null;
            }
            if (serverExecutor != null) {
                serverExecutor.shutdownNow();
                serverExecutor = null;
            }
            currentSession = null;
        }
    }

    public static void setLeaderboardPath(String path) {
        synchronized (STATE_LOCK) {
            if (path == null || path.trim().isEmpty()) {
                leaderboardPath = GameSession.DEFAULT_LEADERBOARD_PATH;
            } else {
                leaderboardPath = path.trim();
            }
        }
    }

    public static String getLeaderboardPath() {
        synchronized (STATE_LOCK) {
            return leaderboardPath;
        }
    }

    static class ApiHandler implements HttpHandler {

        public void handle(HttpExchange exchange) throws IOException {
            addCorsHeaders(exchange.getResponseHeaders());

            String method = exchange.getRequestMethod();
            if (method != null && method.equalsIgnoreCase("OPTIONS")) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            String path = exchange.getRequestURI().getPath();
            try {
                if (path == null) {
                    sendJson(exchange, 404, JsonUtil.errorJson("Unknown API endpoint."));
                    return;
                }

                if (path.equals("/api/health")) {
                    handleHealth(exchange, method);
                } else if (path.equals("/api/maze")) {
                    handleGetMaze(exchange, method);
                } else if (path.equals("/api/maze/generate")) {
                    handleGenerateMaze(exchange, method);
                } else if (path.equals("/api/maze/daily")) {
                    handleDailyMaze(exchange, method);
                } else if (path.equals("/api/maze/edit")) {
                    handleEditMaze(exchange, method);
                } else if (path.equals("/api/maze/list")) {
                    handleListMazes(exchange, method);
                } else if (path.equals("/api/maze/save")) {
                    handleSaveMaze(exchange, method);
                } else if (path.equals("/api/maze/load")) {
                    handleLoadMaze(exchange, method);
                } else if (path.equals("/api/solve")) {
                    handleSolve(exchange, method);
                } else if (path.equals("/api/race")) {
                    handleRace(exchange, method);
                } else if (path.equals("/api/session/start")) {
                    handleSessionStart(exchange, method);
                } else if (path.equals("/api/session/state")) {
                    handleSessionState(exchange, method);
                } else if (path.equals("/api/session/move")) {
                    handleSessionMove(exchange, method);
                } else if (path.equals("/api/session/hint")) {
                    handleSessionHint(exchange, method);
                } else if (path.equals("/api/stats")) {
                    handleStats(exchange, method);
                } else {
                    sendJson(exchange, 404, JsonUtil.errorJson("Unknown API endpoint: " + path));
                }
            } catch (IllegalArgumentException e) {
                sendJson(exchange, 400, JsonUtil.errorJson(e.getMessage()));
            } catch (Exception e) {
                sendJson(exchange, 500, JsonUtil.errorJson("Server error: " + e.getMessage()));
            }
        }
    }

    static class StaticHandler implements HttpHandler {

        public void handle(HttpExchange exchange) throws IOException {
            addCorsHeaders(exchange.getResponseHeaders());

            String method = exchange.getRequestMethod();
            if (method != null && method.equalsIgnoreCase("OPTIONS")) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }
            if (method == null || (!method.equalsIgnoreCase("GET") && !method.equalsIgnoreCase("HEAD"))) {
                sendPlainText(exchange, 405, "405 Method Not Allowed");
                return;
            }

            String requestPath = exchange.getRequestURI().getPath();
            if (requestPath == null || requestPath.equals("/") || requestPath.isEmpty()) {
                requestPath = "/index.html";
            }

            if (requestPath.contains("..") || requestPath.contains("\\")) {
                sendPlainText(exchange, 403, "403 Forbidden");
                return;
            }

            String relativePath = requestPath.startsWith("/") ? requestPath.substring(1) : requestPath;
            Path webRoot = Paths.get("web").toAbsolutePath().normalize();
            Path resolved = webRoot.resolve(relativePath).normalize();

            if (!resolved.startsWith(webRoot)) {
                sendPlainText(exchange, 403, "403 Forbidden");
                return;
            }

            if (!Files.exists(resolved) || Files.isDirectory(resolved)) {
                sendPlainText(exchange, 404, "404 Not Found");
                return;
            }

            byte[] fileBytes = Files.readAllBytes(resolved);
            String contentType = getContentType(resolved.getFileName().toString());
            exchange.getResponseHeaders().set("Content-Type", contentType);

            if (method.equalsIgnoreCase("HEAD")) {
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
                return;
            }

            sendBytes(exchange, 200, fileBytes);
        }
    }

    private static void handleHealth(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }
        sendJson(exchange, 200, "{\"ok\":true,\"status\":\"MazeQuest 3D Server Running\"}");
    }

    private static void handleGetMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }
        String mazeJson;
        synchronized (STATE_LOCK) {
            mazeJson = JsonUtil.mazeToJson(currentMaze);
        }
        sendJson(exchange, 200, "{\"ok\":true,\"maze\":" + mazeJson + "}");
    }

    private static void handleGenerateMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        int rows = parseIntParam(params, "rows", 10);
        int cols = parseIntParam(params, "cols", 10);
        validateMazeDimensions(rows, cols);

        String difficulty = normalizeDifficulty(JsonUtil.getString(params, "difficulty", "MEDIUM"));
        Maze generated = LevelGenerator.generateByDifficulty(rows, cols, difficulty);

        String mazeJson;
        synchronized (STATE_LOCK) {
            currentMaze = generated;
            currentSession = null;
            GameSession.recordMazeGenerated();
            mazeJson = JsonUtil.mazeToJson(currentMaze);
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"difficulty\":\"" + JsonUtil.escape(difficulty) + "\",\"maze\":" + mazeJson + "}");
    }

    private static void handleDailyMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        int rows = parseIntParam(params, "rows", 10);
        int cols = parseIntParam(params, "cols", 10);
        validateMazeDimensions(rows, cols);

        String dateKey = JsonUtil.getString(params, "date", "").trim();
        if (dateKey.isEmpty()) {
            dateKey = LocalDate.now().toString();
        }

        Maze dailyMaze = LevelGenerator.generateDailyChallenge(rows, cols, dateKey);

        String mazeJson;
        synchronized (STATE_LOCK) {
            currentMaze = dailyMaze;
            currentSession = null;
            GameSession.recordMazeGenerated();
            mazeJson = JsonUtil.mazeToJson(currentMaze);
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"date\":\"" + JsonUtil.escape(dateKey) + "\",\"maze\":" + mazeJson + "}");
    }

    private static void handleEditMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        String action = JsonUtil.getString(params, "action", "").trim();
        if (action.isEmpty()) {
            sendJson(exchange, 400, JsonUtil.errorJson("Edit action is required."));
            return;
        }

        int row = parseRequiredIntParam(params, "row");
        int col = parseRequiredIntParam(params, "col");

        String mazeJson;
        synchronized (STATE_LOCK) {
            Maze updated;
            if (action.equals("setStart")) {
                updated = MazeEditor.setStart(currentMaze, row, col);
            } else if (action.equals("setEnd")) {
                updated = MazeEditor.setEnd(currentMaze, row, col);
            } else if (action.equals("toggleWall")) {
                updated = MazeEditor.toggleWall(currentMaze, row, col);
            } else if (action.equals("setCell")) {
                boolean isWall = JsonUtil.getBoolean(params, "isWall", false);
                updated = MazeEditor.setCell(currentMaze, row, col, isWall);
            } else {
                sendJson(exchange, 400, JsonUtil.errorJson("Invalid edit action: " + action));
                return;
            }
            currentMaze = updated;
            currentSession = null;
            mazeJson = JsonUtil.mazeToJson(currentMaze);
        }

        sendJson(exchange, 200, "{\"ok\":true,\"maze\":" + mazeJson + "}");
    }

    private static void handleListMazes(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }

        ArrayList<String> files = new ArrayList<String>();
        File dir = new File("mazes");
        if (dir.exists() && dir.isDirectory()) {
            File[] entries = dir.listFiles();
            if (entries != null) {
                for (int i = 0; i < entries.length; i++) {
                    File entry = entries[i];
                    if (entry.isFile() && entry.getName().toLowerCase().endsWith(".txt")) {
                        files.add(entry.getName());
                    }
                }
            }
        }
        Collections.sort(files);

        sendJson(exchange, 200, "{\"ok\":true,\"files\":" + JsonUtil.stringListToJson(files) + "}");
    }

    private static void handleSaveMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        String fileName = sanitizeMazeFileName(JsonUtil.getString(params, "name", ""));
        String filePath = "mazes/" + fileName;

        File mazesDir = new File("mazes");
        if (!mazesDir.exists()) {
            mazesDir.mkdirs();
        }

        synchronized (STATE_LOCK) {
            MazeFileHandler.saveMaze(currentMaze, filePath);
            GameSession.recordMazeSaved();
        }

        sendJson(exchange, 200, "{\"ok\":true,\"file\":\"" + JsonUtil.escape(filePath) + "\"}");
    }

    private static void handleLoadMaze(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        String fileName = sanitizeMazeFileName(JsonUtil.getString(params, "name", ""));
        String filePath = "mazes/" + fileName;

        Maze loaded;
        try {
            loaded = MazeEditor.loadMazeExtended(filePath, LevelGenerator.MIN_SIZE, LevelGenerator.MAX_SIZE);
        } catch (FileNotFoundException e) {
            sendJson(exchange, 404, JsonUtil.errorJson("Maze file not found: " + filePath));
            return;
        } catch (InvalidMazeException e) {
            sendJson(exchange, 400, JsonUtil.errorJson("Invalid maze file: " + e.getMessage()));
            return;
        }

        String mazeJson;
        synchronized (STATE_LOCK) {
            currentMaze = loaded;
            currentSession = null;
            mazeJson = JsonUtil.mazeToJson(currentMaze);
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"file\":\"" + JsonUtil.escape(filePath) + "\",\"maze\":" + mazeJson + "}");
    }

    private static void handleSolve(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }

        HashMap<String, String> query = JsonUtil.parseQueryParams(exchange.getRequestURI().getRawQuery());
        String algo = JsonUtil.getString(query, "algo", "BFS").trim().toUpperCase();
        if (!algo.equals("BFS") && !algo.equals("DFS")) {
            sendJson(exchange, 400, JsonUtil.errorJson("Unsupported algorithm: " + algo + ". Use BFS or DFS."));
            return;
        }

        AnimatedSearchResult result;
        long shortestPathCount;
        synchronized (STATE_LOCK) {
            if (algo.equals("BFS")) {
                result = SearchAnimator.animateBfs(currentMaze);
            } else {
                result = SearchAnimator.animateDfs(currentMaze);
            }
            shortestPathCount = PathCounter.countShortestPaths(currentMaze);
            GameSession.recordMazeSolved();
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"result\":" + JsonUtil.animatedResultToJson(result)
                + ",\"shortestPathCount\":" + shortestPathCount + "}");
    }

    private static void handleRace(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }

        AnimatedSearchResult bfsResult;
        AnimatedSearchResult dfsResult;
        long shortestPathCount;
        synchronized (STATE_LOCK) {
            bfsResult = SearchAnimator.animateBfs(currentMaze);
            dfsResult = SearchAnimator.animateDfs(currentMaze);
            shortestPathCount = PathCounter.countShortestPaths(currentMaze);
            GameSession.recordMazeSolved();
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"bfs\":" + JsonUtil.animatedResultToJson(bfsResult)
                + ",\"dfs\":" + JsonUtil.animatedResultToJson(dfsResult)
                + ",\"shortestPathCount\":" + shortestPathCount + "}");
    }

    private static void handleSessionStart(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        String playerName = JsonUtil.getString(params, "playerName", "Player");
        String difficulty = normalizeDifficulty(JsonUtil.getString(params, "difficulty", "MEDIUM"));
        boolean fogOfWar = JsonUtil.getBoolean(params, "fogOfWar", false);
        boolean livingMaze = params.containsKey("livingMaze")
            ? JsonUtil.getBoolean(params, "livingMaze", false)
            : JsonUtil.getBoolean(params, "livingMazeEnabled", false);

        String sessionJson;
        synchronized (STATE_LOCK) {
            SearchResult check = PathFinder.bfs(currentMaze);
            if (!check.isPathFound()) {
                sendJson(exchange, 400, JsonUtil.errorJson("Current maze is not solvable."));
                return;
            }
            currentSession = new GameSession(currentMaze, playerName, difficulty, fogOfWar, livingMaze);
            sessionJson = sessionStateToJson(currentSession);
        }

        sendJson(exchange, 200, "{\"ok\":true,\"session\":" + sessionJson + "}");
    }

    private static void handleSessionState(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }

        String sessionJson;
        synchronized (STATE_LOCK) {
            if (currentSession == null) {
                sendJson(exchange, 400, JsonUtil.errorJson("No active game session."));
                return;
            }
            sessionJson = sessionStateToJson(currentSession);
        }

        sendJson(exchange, 200, "{\"ok\":true,\"session\":" + sessionJson + "}");
    }

    private static void handleSessionMove(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        HashMap<String, String> params = JsonUtil.parseSimpleJsonObject(readRequestBody(exchange));
        String direction = JsonUtil.getString(params, "direction", "").trim();
        if (direction.isEmpty()) {
            sendJson(exchange, 400, JsonUtil.errorJson("Direction is required."));
            return;
        }

        boolean moved;
        boolean wallShifted;
        String sessionJson;

        synchronized (STATE_LOCK) {
            if (currentSession == null) {
                sendJson(exchange, 400, JsonUtil.errorJson("No active game session."));
                return;
            }

            int prevShifts = currentSession.getWallShiftsCount();
            boolean wasCompleted = currentSession.isCompleted();
            moved = currentSession.move(direction);
            wallShifted = currentSession.getWallShiftsCount() > prevShifts;

            if (!wasCompleted && currentSession.isCompleted()) {
                GameSession.recordMazeSolved();
                Maze finishedMaze = currentSession.getMaze();
                LeaderboardEntry entry = new LeaderboardEntry(
                    currentSession.getPlayerName(),
                    currentSession.getDifficulty(),
                    finishedMaze.getRows(),
                    finishedMaze.getCols(),
                    currentSession.getSteps(),
                    currentSession.getOptimalSteps(),
                    currentSession.calculateScore(),
                    currentSession.calculateStars(),
                    currentSession.getElapsedSeconds(),
                    LocalDate.now().toString()
                );
                GameSession.saveLeaderboardEntry(entry, leaderboardPath);
            }

            sessionJson = sessionStateToJson(currentSession);
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"moved\":" + moved + ",\"wallShifted\":" + wallShifted
                + ",\"session\":" + sessionJson + "}");
    }

    private static void handleSessionHint(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "POST")) {
            return;
        }

        Position hint;
        int hintsUsed;
        synchronized (STATE_LOCK) {
            if (currentSession == null) {
                sendJson(exchange, 400, JsonUtil.errorJson("No active game session."));
                return;
            }
            hint = currentSession.getHint();
            hintsUsed = currentSession.getHintsUsed();
        }

        sendJson(exchange, 200,
            "{\"ok\":true,\"hint\":" + JsonUtil.positionToJson(hint) + ",\"hintsUsed\":" + hintsUsed + "}");
    }

    private static void handleStats(HttpExchange exchange, String method) throws IOException {
        if (!requireMethod(exchange, method, "GET")) {
            return;
        }

        int generated;
        int solved;
        int saved;
        ArrayList<LeaderboardEntry> leaderboard;
        synchronized (STATE_LOCK) {
            generated = GameSession.getMazesGenerated();
            solved = GameSession.getMazesSolved();
            saved = GameSession.getMazesSaved();
            leaderboard = GameSession.loadLeaderboard(leaderboardPath, 20);
        }

        StringBuilder sb = new StringBuilder();
        sb.append("{\"ok\":true,\"stats\":{");
        sb.append("\"mazesGenerated\":").append(generated).append(",");
        sb.append("\"mazesSolved\":").append(solved).append(",");
        sb.append("\"mazesSaved\":").append(saved);
        sb.append("},\"leaderboard\":").append(JsonUtil.leaderboardToJson(leaderboard)).append("}");
        sendJson(exchange, 200, sb.toString());
    }

    private static String sessionStateToJson(GameSession session) {
        Maze sessionMaze = session.getMaze();
        int rows = sessionMaze.getRows();
        int cols = sessionMaze.getCols();

        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"playerName\":\"").append(JsonUtil.escape(session.getPlayerName())).append("\",");
        sb.append("\"difficulty\":\"").append(JsonUtil.escape(session.getDifficulty())).append("\",");
        sb.append("\"playerPos\":").append(JsonUtil.positionToJson(session.getPlayerPos())).append(",");
        sb.append("\"steps\":").append(session.getSteps()).append(",");
        sb.append("\"optimalSteps\":").append(session.getOptimalSteps()).append(",");
        sb.append("\"hintsUsed\":").append(session.getHintsUsed()).append(",");
        sb.append("\"fogOfWar\":").append(session.isFogOfWar()).append(",");
        sb.append("\"livingMazeEnabled\":").append(session.isLivingMazeEnabled()).append(",");
        sb.append("\"wallShiftsCount\":").append(session.getWallShiftsCount()).append(",");
        sb.append("\"completed\":").append(session.isCompleted()).append(",");
        sb.append("\"elapsedSeconds\":").append(session.getElapsedSeconds()).append(",");
        sb.append("\"score\":").append(session.calculateScore()).append(",");
        sb.append("\"stars\":").append(session.calculateStars()).append(",");
        sb.append("\"moveHistory\":").append(JsonUtil.positionListToJson(session.getMoveHistory())).append(",");
        sb.append("\"maze\":").append(JsonUtil.mazeToJson(sessionMaze)).append(",");

        sb.append("\"visibleCells\":[");
        for (int r = 0; r < rows; r++) {
            if (r > 0) {
                sb.append(",");
            }
            sb.append("[");
            for (int c = 0; c < cols; c++) {
                if (c > 0) {
                    sb.append(",");
                }
                sb.append(session.isCellVisible(r, c));
            }
            sb.append("]");
        }
        sb.append("]");

        if (session.isCompleted()) {
            ArrayList<Position> optimalPath = PathFinder.bfs(sessionMaze).getPath();
            long shortestPathCount = PathCounter.countShortestPaths(sessionMaze);
            sb.append(",\"optimalPath\":").append(JsonUtil.positionListToJson(optimalPath));
            sb.append(",\"shortestPathCount\":").append(shortestPathCount);
        }

        sb.append("}");
        return sb.toString();
    }

    private static boolean requireMethod(HttpExchange exchange, String actualMethod, String expectedMethod)
        throws IOException {
        if (actualMethod == null || !actualMethod.equalsIgnoreCase(expectedMethod)) {
            sendJson(exchange, 405, JsonUtil.errorJson("Method not allowed. Expected " + expectedMethod + "."));
            return false;
        }
        return true;
    }

    private static int parseIntParam(HashMap<String, String> params, String key, int defaultVal) {
        if (!params.containsKey(key) || params.get(key) == null || params.get(key).trim().isEmpty()) {
            return defaultVal;
        }
        try {
            return Integer.parseInt(params.get(key).trim());
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Invalid integer for '" + key + "'.");
        }
    }

    private static int parseRequiredIntParam(HashMap<String, String> params, String key) {
        if (!params.containsKey(key) || params.get(key) == null || params.get(key).trim().isEmpty()) {
            throw new IllegalArgumentException("Missing required integer '" + key + "'.");
        }
        try {
            return Integer.parseInt(params.get(key).trim());
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Invalid integer for '" + key + "'.");
        }
    }

    private static void validateMazeDimensions(int rows, int cols) {
        if (rows < LevelGenerator.MIN_SIZE || rows > LevelGenerator.MAX_SIZE ||
            cols < LevelGenerator.MIN_SIZE || cols > LevelGenerator.MAX_SIZE) {
            throw new IllegalArgumentException(
                "Dimensions must be between " + LevelGenerator.MIN_SIZE + " and " + LevelGenerator.MAX_SIZE + ".");
        }
    }

    private static String normalizeDifficulty(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "MEDIUM";
        }
        String upper = raw.trim().toUpperCase();
        if (upper.equals("EASY") || upper.equals("HARD") || upper.equals("MEDIUM")) {
            return upper;
        }
        return "MEDIUM";
    }

    private static String sanitizeMazeFileName(String rawName) {
        if (rawName == null) {
            throw new IllegalArgumentException("Maze file name is required.");
        }
        String trimmed = rawName.trim();
        if (trimmed.isEmpty() || trimmed.contains("..") || trimmed.contains("/") || trimmed.contains("\\")) {
            throw new IllegalArgumentException("Invalid maze file name.");
        }

        String baseName = trimmed;
        if (baseName.toLowerCase().endsWith(".txt")) {
            baseName = baseName.substring(0, baseName.length() - 4);
        }
        if (baseName.isEmpty()) {
            throw new IllegalArgumentException("Maze file name cannot be empty.");
        }

        for (int i = 0; i < baseName.length(); i++) {
            char ch = baseName.charAt(i);
            boolean isLetter = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
            boolean isDigit = ch >= '0' && ch <= '9';
            boolean isAllowedPunct = ch == '-' || ch == '_';
            if (!isLetter && !isDigit && !isAllowedPunct) {
                throw new IllegalArgumentException(
                    "Maze name may only contain letters, numbers, '-', and '_'.");
            }
        }

        return baseName + ".txt";
    }

    private static void addCorsHeaders(Headers headers) {
        headers.set("Access-Control-Allow-Origin", "*");
        headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type");
    }

    private static String readRequestBody(HttpExchange exchange) throws IOException {
        InputStream in = exchange.getRequestBody();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int bytesRead;
        while ((bytesRead = in.read(buffer)) != -1) {
            out.write(buffer, 0, bytesRead);
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void sendJson(HttpExchange exchange, int statusCode, String jsonBody) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        sendBytes(exchange, statusCode, bytes);
    }

    private static void sendPlainText(HttpExchange exchange, int statusCode, String text) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        sendBytes(exchange, statusCode, bytes);
    }

    private static void sendBytes(HttpExchange exchange, int statusCode, byte[] bytes) throws IOException {
        long responseLength = bytes.length > 0 ? bytes.length : -1L;
        exchange.sendResponseHeaders(statusCode, responseLength);
        if (bytes.length > 0) {
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        } else {
            exchange.close();
        }
    }

    private static String getContentType(String fileName) {
        String lower = fileName.toLowerCase();
        if (lower.endsWith(".html")) {
            return "text/html; charset=utf-8";
        }
        if (lower.endsWith(".css")) {
            return "text/css; charset=utf-8";
        }
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
            return "application/javascript; charset=utf-8";
        }
        if (lower.endsWith(".json")) {
            return "application/json; charset=utf-8";
        }
        if (lower.endsWith(".png")) {
            return "image/png";
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return "image/jpeg";
        }
        if (lower.endsWith(".svg")) {
            return "image/svg+xml";
        }
        if (lower.endsWith(".glb")) {
            return "model/gltf-binary";
        }
        if (lower.endsWith(".gltf")) {
            return "model/gltf+json";
        }
        if (lower.endsWith(".bin")) {
            return "application/octet-stream";
        }
        if (lower.endsWith(".hdr")) {
            return "image/vnd.radiance";
        }
        if (lower.endsWith(".mp3")) {
            return "audio/mpeg";
        }
        if (lower.endsWith(".wav")) {
            return "audio/wav";
        }
        if (lower.endsWith(".ogg")) {
            return "audio/ogg";
        }
        if (lower.endsWith(".woff2")) {
            return "font/woff2";
        }
        if (lower.endsWith(".txt")) {
            return "text/plain; charset=utf-8";
        }
        return "application/octet-stream";
    }
}
