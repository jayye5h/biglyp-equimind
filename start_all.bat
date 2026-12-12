@echo off
echo ===================================================
echo   Starting EquiMind Backend and Frontend
echo ===================================================

echo Starting Backend on http://localhost:8000 ...
start "EquiMind Backend (Port 8000)" cmd /k "cd /d "%~dp0backend" && python -m uvicorn server:app --reload --port 8000"

echo Starting Frontend on http://localhost:3000 ...
start "EquiMind Frontend (Port 3000)" cmd /k "cd /d "%~dp0frontend" && npx yarn start"

echo.
echo Both services launched in separate windows!
echo - Backend API:  http://localhost:8000/docs
echo - Frontend App: http://localhost:3000
echo ===================================================
