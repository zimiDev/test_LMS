# Archive (not part of the LMS build)

Nothing here is compiled (`tsconfig.json` only includes `client/src` and `shared`).

- `fms/` — the v1 payment code that was moved out of the LMS on 30 Nov 2026. **Superseded on 1 Dec 2026 by concept v2.0**, which brought billing and payments back into the LMS with a new model (`client/src/domain/billing.ts`, `client/src/features/finance`). Kept only as history.
- `legacy-frontend/` — the previous LMS pages, layouts, mock API and helpers replaced by the redesign (`client/src/features`). Kept for reference; safe to delete once the new LMS is accepted.
