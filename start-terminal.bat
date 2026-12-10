@echo off
setlocal
pushd "%~dp0"

if not exist "build" mkdir "build"

echo Compiling MazeQuest Java files...
javac -d build *.java
if errorlevel 1 (
    echo.
    echo [ERROR] Java compilation failed. Please verify JDK ^(javac^) is installed and on your PATH.
    pause
    popd
    exit /b 1
)

echo Launching MazeQuest Terminal Mode...
java -cp build Main
if errorlevel 1 (
    echo.
    echo [ERROR] MazeQuest Terminal Mode exited with an error.
    pause
    popd
    exit /b 1
)

popd
endlocal
