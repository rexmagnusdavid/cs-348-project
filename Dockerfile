# Production image for Google Cloud Run (or any container host).
# Build:  docker build -t trip-planner .
# Run:    docker run -p 8080:8080 -e DATABASE_URL=... -e SESSION_SECRET=... trip-planner

# ---- Stage 1: install everything and build the client + server ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

# ---- Stage 2: only what's needed to run ----
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
# Production dependencies of the server only (no build tools, linters, test runner...)
RUN npm ci --omit=dev --workspace server && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
COPY server/db server/db
# Don't run as root inside the container.
USER node
# Cloud Run sends traffic to $PORT (8080 by default); the server reads PORT.
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/dist/index.js"]
