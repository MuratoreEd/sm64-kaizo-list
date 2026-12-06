# Fallback deploy (e.g. Koyeb). Build from the repo root:
#   docker build -f apps/api/Dockerfile .
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN npm ci -w apps/api --include-workspace-root=false
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /app/apps/api
ENV PORT=8000
EXPOSE 8000
CMD ["npx", "tsx", "src/node.ts"]
