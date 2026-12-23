# Caffino Grand platform

Restaurant ordering, table booking, party hall and management platform for Caffino Grand, Karimnagar, Telangana.

```
.
├── designs/              Approved UI/UX designs (read-only source of truth)
├── apps/
│   ├── web/              Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 (App Router)
│   └── api/              Java 21 + Spring Boot 4.1 modular monolith (Maven)
├── infrastructure/       Nginx / deployment config (Phase 10)
├── docs/                 ARCHITECTURE, AUTH, FRONTEND, WEBSITE, DESIGN-AUDIT, database/
├── docker-compose.yml    PostgreSQL 17, Redis 8, RabbitMQ 4 (+ api/web with --profile app)
└── .env.example          All environment variables (copy to .env)
```

## Prerequisites

| Tool | Version used |
|---|---|
| JDK | Temurin 21 LTS |
| Maven | 3.9 (or the bundled `./mvnw`) |
| Node.js / npm | 24 / 11 |
| Docker Desktop | 29 (with Compose) |

## First-time setup

```bash
cp .env.example .env                      # then set strong passwords in .env
cp apps/web/.env.example apps/web/.env.local
docker compose up -d --wait               # PostgreSQL :5433, Redis :6379, RabbitMQ :5672 (UI :15672)
```

PostgreSQL is published on **5433** so it does not clash with a locally installed PostgreSQL on 5432. All ports are bound to 127.0.0.1 only.

## Run the backend (http://localhost:8080)

```bash
cd apps/api
./mvnw spring-boot:run -Dspring-boot.run.profiles=local     # Windows: mvnw.cmd ...
```

The API reads the repo-root `.env` automatically. Flyway runs migrations on startup.

- Status: `GET http://localhost:8080/api/v1/public/status`
- Health (DB, Redis, RabbitMQ): `GET http://localhost:8080/actuator/health`
- Swagger UI (local only): http://localhost:8080/swagger-ui.html
- Tests (need Docker, use Testcontainers): `./mvnw test`
- Package: `./mvnw -DskipTests package` produces `target/caffino-api-0.0.1-SNAPSHOT.jar`

### Logging in locally

- **Customer** (http://localhost:3000/login): with the `local` profile, OTPs are not sent by SMS. They appear in the API log as `>>> [DEV SMS] to +91…: 123456 is your Caffino Grand login OTP…`.
- **Staff** (http://localhost:3000/admin/login): there are no default accounts. Create the first Owner once:
  ```bash
  # in .env (then remove these lines after the first start)
  BOOTSTRAP_OWNER_EMAIL=you@example.com
  BOOTSTRAP_OWNER_PASSWORD=<12+ characters, letters and numbers>
  BOOTSTRAP_OWNER_NAME=Your Name
  ```

See [docs/AUTH.md](docs/AUTH.md) for the full authentication and security design, and [docs/WEBSITE.md](docs/WEBSITE.md) for the customer website (routes, APIs, tests, open business inputs).

## Run the frontend (http://localhost:3000)

```bash
cd apps/web
npm install
npm run dev          # development
npm run lint
npm run build && npm start
```

## Run everything in Docker

```bash
docker compose --profile app up -d --build
```

## Database

```bash
docker compose exec postgres psql -U caffino -d caffino_grand
# select * from flyway_schema_history;
```

New migrations go in `apps/api/src/main/resources/db/migration/` as `V{n}__{description}.sql`. Never edit a migration that has already been applied.

## Rules

- Never modify files in `designs/`.
- Do not invent menu items, prices, contact details, hours or policies. Use placeholders until Caffino Grand supplies them.
- Never commit `.env` or secrets. Payment and messaging secrets stay on the server.
