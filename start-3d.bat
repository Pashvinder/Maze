@echo off
setlocal
pushd "%~dp0"

if not exist "build" mkdir "build"

echo Compiling MazeQuest 3D Java files...
javac -d build *.java
if errorlevel 1 (
    echo.
    echo [ERROR] Java compilation failed. Please verify JDK ^(javac^) is installed and on your PATH.
    pause
    popd
    exit /b 1
)

echo Starting MazeQuest 3D Server at http://localhost:8080 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8080"
java -cp build GameServer
if errorlevel 1 (
    echo.
    echo [ERROR] MazeQuest 3D Server exited with an error.
    pause
    popd
    exit /b 1
)

popd
endlocal
