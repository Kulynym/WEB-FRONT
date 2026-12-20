# Silteme — creator-commerce hub for Kazakhstan

> *Сілтеме* (kaz.) — "link". One link in bio that **sells**: a fast public page for Instagram / TikTok / Telegram sellers and bloggers in Kazakhstan, with links, digital products, paid consultations (booking), email/phone capture, Kaspi-friendly checkout and Telegram order notifications.

**Track:** B #19 — Linktree / Stan Store (Creator Commerce Hub)
**Wedge:** localized KZ/CIS edition: KZ/RU UI, ₸ prices, Kaspi-first payment flow, orders delivered to the seller's Telegram (where KZ sellers already work), WhatsApp/Telegram contact buttons.

> **Status (20 Dec 2026): infrastructure paused to stop cloud billing.**
> The AWS stack (EKS cluster with 4 nodes, RDS PostgreSQL, ElastiCache Redis, NAT gateway, load balancer) was costing about $15–17 a day of our course credit, so after the defense we removed it with `terraform destroy`. The URLs below do not open until the stack is brought back.
> Nothing in this repository was removed: the infrastructure is code (Terraform + Helm) and can be recreated in about 40 minutes, see [Bring the stack back](#bring-the-stack-back). Database contents (test sellers and orders) were not kept.
> Evidence of the live system stays in `docs/`: [deploy-day checks](docs/infra/evidence/deploy-day-2026-12-17-prod/checks.md), [load test](docs/load-testing/REPORT.md), [chaos game day](docs/infra/postmortem-03.md), [SSL Labs A+](docs/infra/evidence/tls-2026-12-17/), [phone-triggered agent runs](docs/agents/runs/README.md).
>
> *Қазақша:* AWS ақша жеп жатқандықтан, инфрақұрылымды 20.12.2026-да уақытша өшірдік. Код, Terraform және Helm толық сақталған, стек шамамен 40 минутта қайта көтеріледі.

| Env | URL |
| --- | --- |
| Prod (public pages + app) | <https://silteme.org.kz> (e.g. <https://silteme.org.kz/@silteme>) |
| API | <https://api.silteme.org.kz> |
| Dev (phone-triggered deploys) | <https://dev.silteme.org.kz> (its API host has no valid TLS yet: #84) |
| Observability | `https://obs.silteme.org.kz` (protected; TLS pending: #84) |

> **Status (17 Dec 2026, before the pause):** live on EKS behind Cloudflare. Prod passed all 12 deploy-day checks (DNS, HTTP→HTTPS, TLS, HSTS, web, public page, API health/readiness, `traceparent`, CDN): [evidence](docs/infra/evidence/deploy-day-2026-12-17-prod/checks.md). Records and the check script: [docs/infra/dns.md](docs/infra/dns.md).

## Bring the stack back

The remote-state bucket (`silteme-tfstate-696277998603`) was kept, so Terraform starts from an empty state. Full details: [infra/terraform/README.md](infra/terraform/README.md).

1. `terraform -chdir=infra/terraform init -backend-config="bucket=silteme-tfstate-696277998603" -backend-config="region=eu-central-1"`, then `terraform -chdir=infra/terraform apply` (EKS, RDS, Redis, VPC, ECR, Secrets Manager, Cloudflare DNS; about 25 minutes).
2. Create the dev database and put the real keys (`TELEGRAM_BOT_TOKEN` of @sdusilteme_bot and others) into `silteme/<env>/app` in Secrets Manager.
3. Build and push the `api`, `web` and `worker` images to ECR, then `helm upgrade --install` the chart in `infra/k8s/silteme` for prod and dev (migrations run as a pre-upgrade job).
4. Seed the demo page (`pnpm db:seed`) and run the deploy-day checks from [docs/infra/dns.md](docs/infra/dns.md).

## Architecture (short)

```mermaid
flowchart LR
  V[Visitor] -->|GET /@handle| CDN[Cloudflare CDN/WAF]
  CDN --> ING[NGINX Ingress]
  ING --> WEB[Next.js web<br/>ISR public pages]
  ING --> API[Fastify API<br/>OpenAPI 3.1]
  WEB --> API
  API --> PGB[RDS Proxy<br/>pooling] --> PG[(PostgreSQL 16)]
  API --> R[(Redis<br/>cache + BullMQ)]
  R --> WK[Worker]
  WK --> STRIPE[Stripe / Kaspi link]
  WK --> TG[Telegram Bot API]
  WK --> RS[Resend email]
  WK --> AI[Gemini: AI profile builder]
  API & WEB & WK -.OTel.-> COL[OTel Collector] --> LGTM[Grafana LGTM]
```

Full detail: [`docs/specs/ARCHITECTURE.md`](docs/specs/ARCHITECTURE.md).

## Repository map

| Path | What |
| --- | --- |
| `docs/product/` | gstack outputs, Mom Test script/log/synthesis, validation proofs, unit economics, `CHANGELOG.md` |
| `docs/specs/` | `PRD.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `ACCEPTANCE.md`, `openapi.yaml` (single source of truth) |
| `docs/adr/` | Architecture Decision Records |
| `docs/agents/` | Skills inventory, orchestrator graph, run traces, `$/feature` FinOps |
| `docs/load-testing/` | Load plan + `REPORT.md` (1K → 100K) |
| `docs/infra/` | TLS/DNS proof, backup-restore drill, postmortems, runbooks, FinOps |
| `apps/web` | Next.js (public pages + creator dashboard) |
| `apps/api` | Fastify + Drizzle API implementing `openapi.yaml` |
| `apps/worker` | BullMQ worker (payments webhooks, Telegram, email, AI) |
| `packages/api-client` | Typed client generated from `openapi.yaml` |
| `orchestrator/` | Multi-agent graph runner (Intake → PM → Eng → Dev → QA → Deploy) |
| `load-testing/` | k6 + k6/browser simulation suite (configurable by tier) |
| `infra/` | Terraform (AWS EKS, RDS + Proxy, ElastiCache, ECR, OIDC, Cloudflare DNS), Helm charts, OTel/LGTM config |
| `.agents/skills/` | 3 custom skills + 13 vendored GitHub skills ([inventory](docs/agents/SKILLS_INVENTORY.md)) |
| `presentation/` | Defense deck + product/dev/infra info sheets |

## Quickstart (local)

```bash
pnpm install
pnpm gen:api                  # openapi.yaml -> packages/api-client
pnpm db:seed                  # demo pages (@demo); API defaults to embedded PGlite, no Docker needed
pnpm dev                      # web :3000, api :4000 (worker needs REDIS_URL)
```
For Postgres + Redis instead of PGlite: `cp .env.example .env` (never commit `.env`) and point `DATABASE_URL` / `REDIS_URL` at your instances.

## Quality gates (CI on every PR)

| Gate | Command / job |
| --- | --- |
| Lint, types, unit, integration, OpenAPI contract, drift | `pnpm verify` |
| AI golden-set eval (30 cases, ≥ 90 %, 0 invented prices) | `pnpm eval:ai` (live Gemini: `--mode live`) |
| E2E (Playwright, Pixel 7) | `pnpm test:e2e` |
| Secrets / SAST / images | gitleaks (full history), semgrep (`.semgrep.yml`), Trivy (CRITICAL blocks) |
| Infra | `helm lint` + kubeconform, `terraform validate` + plan comment |

## Workflow rules

* Repo: https://github.com/Kulynym/WEB-FRONT · backlog: [docs/ISSUES_BACKLOG.md](docs/ISSUES_BACKLOG.md) (initial issues #1–#36) · status vs. course criteria: [docs/ROADMAP.md](docs/ROADMAP.md)
* **Every change starts from a labeled GitHub Issue.** PRs must say `Closes #N`. No issue = does not count.
* No direct pushes to `main`. Branch `type/N-short-name`, PR, CI green, review.
* Agents follow [`AGENTS.md`](AGENTS.md).

## Team

Members on GitHub: [@Kulynym](https://github.com/Kulynym) (Maksat), [@zhantooo](https://github.com/zhantooo) (Zhantore), [@Darkknight307](https://github.com/Darkknight307) (Zhankeldi).

| Role | Member |
| --- | --- |
| Product & Growth Lead | Maksat Kuanyshbek |
| AI & Agent Systems Engineer | Zhantore Armanuly |
| Full-Stack & API Lead | Zhankeldi Baikey |
| Platform, SRE & Load Lead (infra / QA) | Sardorbek Ergashov |
