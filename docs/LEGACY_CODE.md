# Legacy (v1) code — removed, recoverable from Git

Until 2026-12-03 the repository kept an `archive/` folder with the v1 code. It was never compiled (not in `tsconfig.json`, not imported by `client/src`) and every file in it is unchanged since the initial commit, so it was removed from the working tree on 2026-12-03. Nothing was lost: it stays in Git history.

What it held:

- `archive/fms/` — the v1 payment code that was moved out of the LMS on 30 Nov 2026. **Superseded on 1 Dec 2026 by concept v2.0**, which brought billing and payments back into the LMS with a new model (`client/src/domain/billing.ts`, `client/src/features/finance`). `demo-data.payments-source.ts` and `mock-db.payments-source.ts` were byte-identical copies of `legacy-frontend/lib/demo-data.ts` and `legacy-frontend/lib/mock-db.ts`.
- `archive/legacy-frontend/` — the previous LMS pages, layouts, mock API and helpers (components, contexts, hooks, lib, pages, student and teacher pages), replaced by the redesign in `client/src/features`.

## How to look at it

The last commit that contains it is `6085d4b` (it is also unchanged in the initial commit `c43f3ee`).

```bash
git ls-tree -r --name-only 6085d4b -- archive          # list the files
git show 6085d4b:archive/legacy-frontend/pages/Schedule.tsx   # read one file
git checkout 6085d4b -- archive                         # restore the whole folder (do not commit it back)
```
