# Deployment Guide

## Option 1: Local Node.js Deployment
```bash
npm install
npm run build
DEMO_MODE=true PORT=4000 node apps/api/dist/server.js
# Serve apps/web/dist via static server or Vite preview
```

## Option 2: Docker Compose (API + Nginx Web + PostgreSQL/PostGIS)
```bash
cp .env.example .env
# Edit AUTH_SECRET and any live connector keys
docker compose up --build -d
```
- Web UI: `http://localhost:8080`
- API Health: `http://localhost:4000/api/health`
- PostGIS DB: `localhost:5432` (schema auto-initialized via `apps/api/db/schema.postgres.sql`)
