This is a Next.js (App Router) mobile-web app (PWA) backed by Supabase. Prioritize mobile-first patterns and performance.

## Next.js has changed — do not trust your training data

This version has breaking changes. Before writing code that touches Next.js APIs, read the matching guide in `node_modules/next/dist/docs/` (start at `index.md`; App Router docs are under `app/`). Heed deprecation notices. For example, `searchParams` in a page is a Promise and must be awaited.

## Commands

```bash
npm run dev         # start the dev server (http://localhost:3000)
npm run build       # production build
npm run lint        # lint
npm run typecheck   # typecheck (tsc --noEmit)
```

Run lint and typecheck before declaring any task done.

## Structure

- Routes live in `src/app/` (App Router). Every folder with a `page.tsx` is a screen; `layout.tsx` wraps all screens (430px phone frame + bottom tab bar).
- Keep non-route code (components, lib, constants) outside route folders: `src/components`, `src/lib`, `src/constants`.
- Supabase client: `src/lib/supabase.ts` (`getSupabase()`), configured by `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.
- Database: `supabase/migrations/` (run in the SQL Editor), seed data and build scripts in `supabase/seed/` and `scripts/` (Python).

## Rules

- Never put secret keys (service_role, Kakao REST key) in client code, chat, or git. They belong only in `.env.local`.
- Do not push to the remote or write to the Supabase database unless the user asks.
