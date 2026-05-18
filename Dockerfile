# ---------- Base ----------
FROM oven/bun:1 AS base

WORKDIR /app

RUN apt-get update && \
  apt-get install -y openssl curl && \
  rm -rf /var/lib/apt/lists/*

# ---------- Dependencies ----------
FROM base AS deps

COPY package.json bun.lock* bun.lockb* ./

RUN bun install --frozen-lockfile

# ---------- Build ----------
FROM deps AS build

COPY prisma ./prisma

RUN bunx prisma generate

COPY . .

# ---------- Production ----------
FROM base AS production

ENV NODE_ENV=production

COPY --from=build /app /app

EXPOSE 3000

CMD ["sh", "-c", "bunx prisma db push && bunx prisma db seed && bun src/server.ts"]
