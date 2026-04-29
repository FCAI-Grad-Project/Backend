FROM oven/bun:latest

WORKDIR /app

# Install OpenSSL (required by Prisma engine)
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

# Copy package files first for better layer caching
COPY package.json bun.lockb* ./

# Install all dependencies (including devDependencies for Prisma CLI)
RUN bun install

# Copy Prisma schema before generating client
COPY prisma ./prisma

# Generate Prisma client
RUN bunx prisma generate --schema=prisma/schema.prisma

# Copy the rest of the source
COPY . .

# Expose the dev server port (adjust if your server uses a different port)
EXPOSE 3000

# On container start: migrate → seed → run dev server
CMD bunx prisma migrate deploy --schema=prisma/schema.prisma \
  && bunx prisma db seed \
  && bun --watch src/server.ts
