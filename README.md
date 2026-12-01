# Kingdom Education LMS (frontend)

The learning-center management system for Kingdom Education — students, registration, enrollments, groups, timetable, attendance, grades, homework, **monthly billing, payments, debts, receipts and the monthly accounting Excel** — for every branch, in simple Uzbek (Latin).

This repository is **the LMS frontend only** (product concept v2.0). It talks to one API layer that today is answered by an in-browser mock and will later point at the centralized Kingdom Education FastAPI backend (`VITE_API_BASE_URL`). The full FMS/HRM/CRM platforms and parent SMS/Telegram messaging are not part of it.

## Roles

| Role | Login (mock) | Main work | Scope |
| --- | --- | --- | --- |
| Direktor | `director.demo` | Money and academics across branches, monthly report approval, all settings, users and permissions | All branches |
| Menejer | `manager.demo` | Students, teachers, groups, schedule, attendance, academic reports — **never any money** | All branches |
| Administrator | `admin.demo` | Registration, enrollments, timetable, payments, debts, payment methods, operational reports | Own branch |
| Ustoz | `teacher.demo` | Attendance, grades, topics, homework (phone-friendly) | Own groups |
| O'quvchi | `student.demo` | Courses, timetable, attendance, grades, homework, payments, debt and deadlines | Self |

All mock passwords: `demo1234`. Details: [`docs/ROLE_PERMISSIONS.md`](docs/ROLE_PERMISSIONS.md). Frontend permission checks are a UI simulation; the backend must enforce them.

## Getting started

Requires Node.js 18+.

```bash
npm install
npm run dev        # http://localhost:5000
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server (mock API) |
| `npm run build` | Static production build into `dist/public` — host on any static server with SPA fallback to `index.html` |
| `npm run start` | Preview the production build |
| `npm run check` | TypeScript type check |
| `npm test` | Billing engine + role/workflow contract tests (Vitest) |
| `node scripts/ui-check.mjs <dir>` | Browser verification (Playwright + Edge/Chromium) with screenshots, workflows, Excel check, button sweep, performance |

### Connecting the real backend

Copy `.env.example` to `.env` and set `VITE_API_BASE_URL`. Every request then goes to `{VITE_API_BASE_URL}/api/v1/...` with a bearer token and the mock is never loaded. Contract: [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md) and [`docs/openapi.yaml`](docs/openapi.yaml); rules: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md).

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — architecture rules and working guide
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — registration, billing, payments, corrections, monthly report, open policy decisions
- [`docs/ROLE_PERMISSIONS.md`](docs/ROLE_PERMISSIONS.md) — roles and permission matrix
- [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md) · [`docs/openapi.yaml`](docs/openapi.yaml) — backend contract, scheduler, FMS/HRM/Executive integration
- [`docs/DESIGN.md`](docs/DESIGN.md) — design system usage and Uzbek terminology
- [`docs/CHECKLIST.md`](docs/CHECKLIST.md) — verification status
