# EM Courier Express Service

A React and Vite courier website with public shipment tracking and a Supabase-backed admin dashboard.

## Local development

1. Copy `.env.example` to `.env`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the Supabase project URL and publishable key.
3. Install dependencies with `npm install`.
4. Start the development server with `npm run dev`.

The Supabase publishable key is intended for browser use. Never put a Supabase service-role or other private key in a `VITE_` or `NEXT_PUBLIC_` variable, source file, or static-hosting environment exposed to client builds.

## Production build

- Use Node.js `^20.19.0` or `>=22.12.0` (Vite's supported runtime range).
- Run `npm run lint` and `npm run build`.
- Deploy the generated `dist/` directory to a static host. Configure the two public Supabase variables in that host's build environment before building.
- This app uses hash-based navigation (`#admin` and page section hashes), so static hosting does not require server-side route rewrites.
- In Supabase Auth, configure the production site URL and allowed redirect URLs for the deployed HTTPS origin. Confirm that only intended operator accounts are listed in `public.shipment_admins`.
- Apply the existing SQL migrations in timestamp order when required. Do not rerun an already-applied migration; verify the live database migration state first.

## Available checks

- `npm run lint`
- `npm run build`

There is currently no automated test script in `package.json`.
