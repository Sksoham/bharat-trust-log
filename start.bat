@echo off
cd /d "%~dp0"
set BTL_SEED=1
set PORT=3004
echo Starting Bharat Trust Log Final at http://localhost:3004
echo Open this URL in your browser. Press Ctrl+C to stop.
node server.mjs
pause
