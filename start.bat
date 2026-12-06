@echo off
setlocal
if not exist .env copy .env.example .env
echo Starting ParikshaHub. Keep this window open.
docker compose up --build
