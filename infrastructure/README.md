# Infrastructure

Deployment configuration is prepared in Phase 10 (testing and deployment preparation):

- `nginx/`: reverse proxy (`/` to web:3000, `/api` and `/ws` to api:8080), security headers, upload limits.
- `docker-compose.prod.yml`: production stack on the Ubuntu VPS (no published database ports, secrets from the server environment).
- Cloudflare: DNS proxy, Full (strict) TLS with an origin certificate, WAF rules for `/api/v1/auth/*`.

Nothing here is deployed yet.
