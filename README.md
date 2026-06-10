# FitBite Backend

## Prerequisites

| Tool | Purpose |
|------|---------|
| [Docker](https://docs.docker.com/get-docker/) + Docker Compose | Running all services (Postgres, Redis, MinIO) |
| [Bun](https://bun.sh/) | Running the backend locally (backend team only) |

---

## Frontend Team — Running the Full Stack

The frontend team only needs Docker. This spins up the backend app together with all its services.

**1. Clone the repository and enter the project directory.**

**2. Copy the production environment file and fill in your values:**
```bash
cp .env.sample .env
```

**3. Start everything:**
```bash
bun run docker:up
```

The API will be available at `http://localhost:<PORT>` (whatever `PORT` is set to in your `.env`).

**4. To stop:**
```bash
bun run docker:down
```

> To stop and also delete all data volumes (full reset):
> ```bash
> bun run docker:down:v
> ```

---

## Backend Team — Running Services Locally

The backend is a Bun + Express app backed by Postgres, Redis, and MinIO. In development you run the services via Docker and the app directly with Bun.

### 1. Environment

Copy the dev environment file and fill in your values:
```bash
cp .env.sample .env
```

Key variables to set:

| Variable | Description |
|----------|-------------|
| `POSTGRES_USER` | Postgres username |
| `POSTGRES_PASSWORD` | Postgres password |
| `POSTGRES_DB` | Database name |
| `POSTGRES_PORT` | Host port for Postgres (e.g. `5432`) |
| `REDIS_PORT` | Host port for Redis (e.g. `6379`) |
| `MINIO_CONSOLE_PORT` | MinIO API port (e.g. `9000`) |
| `MINIO_WEB_INTERFACE_PORT` | MinIO web UI port (e.g. `9001`) |
| `OBJECT_STORAGE_ACCESS_KEY` | MinIO root user |
| `OBJECT_STORAGE_SECRET_KEY` | MinIO root password |
| `POSTGRES_URL` | Full connection string used by Prisma (e.g. `postgresql://user:pass@localhost:5432/dbname`) |

### 2. Install dependencies
```bash
bun install
```

### 3. Start the infrastructure services
```bash
bun run docker:up:dev
```

This starts Postgres, Redis, and MinIO. The app itself is **not** in this Compose file — you run it directly.

> Wait for Postgres to be healthy before proceeding. You can check with:
> ```bash
> docker ps
> ```
> The `dev-postgres` container should show `(healthy)`.

### 4. Set up the database
```bash
# Generate the Prisma client
bun run prisma:generate

# Push the schema to the database
bun run prisma:push

# Seed with initial data (admin user, ingredients, meals, etc.)
bun run prisma:seed
```

After seeding, two accounts are available:

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@app.com` | `Admin@123456` |
| User | `user@app.com` | `User@123456` |

### 5. Start the development server
```bash
bun run start:dev
```

The server runs with hot reload. Any file change restarts it automatically.

---

## Useful Commands

| Command | What it does |
|---------|-------------|
| `bun run start:dev` | Start the app with hot reload |
| `bun run build` | Build the app for production |
| `bun run start:prod` | Run the production build |
| `bun test` | Run the test suite |
| `bun run test` | Run the test suite (requires the Docker app container to be running) |
| `bun run worker:reminders:dev` | Start the reminders worker with hot reload |
| `bun run prisma:migrate` | Create a new migration after schema changes |
| `bun run prisma:migrate:reset` | Reset the DB and re-run all migrations (destroys data) |
| `bun run prisma:seed` | Re-seed the database |
| `bun run docker:up:dev` | Start dev infrastructure (Postgres, Redis, MinIO) |
| `bun run docker:down:dev` | Stop dev infrastructure |
| `docker compose -f docker-compose.dev.yml down -v` | Stop dev infrastructure and wipe volumes |

---

