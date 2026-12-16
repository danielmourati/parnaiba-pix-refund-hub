<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Candidate-facing server functions (`src/lib/refund/refund.functions.ts`) are public and use the service client; they return masked data until the WhatsApp code is verified. Why: candidate tables have no visitor RLS policy.
- The post-verification session is a random token whose hash lives on the `verification_codes` row, passed back by the client; no cookie or signing secret. Why: nothing to configure and it expires with the row.
- Admin server functions use `requireSupabaseAuth` + `assertAdmin` and query through `context.supabase` (RLS as admin). Why: the service client must never decide who is an admin.
- Admin accounts are granted by e-mail invite (`admin_invites`) claimed on first sign-in in `getAdminStatus`; no trigger on auth tables. Why: a failing auth trigger blocks sign-up.
- All candidate notifications go through `sendRefundMessage` in `src/lib/refund/refund-message.server.ts` (WhatsApp); no e-mail is sent to candidates. Why: one place to wire the Evolution API.
- The verification code goes only to the `celular` stored on the candidate row, never to a number typed by the visitor. Why: the stored number is the identity proof.
- Brand images are compressed WebP assets rendered through `BrandLogo`; split pages use `SplitScreen` (both in `src/components/site-chrome.tsx`). Why: one layout and one logo source.
- Resolve brand asset pointers against the public Lovable deployment origin in `BrandLogo`. Why: self-hosted exports do not serve Lovable's `/__l5e/assets-v1/` infrastructure.
- Pure refund rules (CPF, PIX key, code validity, masking, spreadsheet rows) live in `src/lib/refund/validation.ts` with tests in `src/test/refund-validation.test.ts`. Why: shared by browser preview and server validation.
- Official texts and contacts live in `src/lib/site-config.ts`. Why: placeholders are replaced in one file.
- Sign-in route is `/admin/entrar`; protected pages live under `src/routes/_authenticated/admin/`. Why: the staff area sits at a separate address from the public lookup.
- CSRF accepts only the request origin or the exact self-hosted public origin (`APP_PUBLIC_ORIGIN`, with the owner's current address as default); never trust forwarded headers. Why: HTTP IP deployments behind a proxy lack Fetch Metadata and otherwise reject legitimate RPCs.
- The staff access-check error screen names its cause through `describeAccessError` (`src/lib/access-error.ts`), keyed on the `ORIGIN_BLOCKED_MARKER` the CSRF 403 body carries. Why: the self-hosted server is unreachable from Lovable, so the screen is the only diagnostic.
- `src/lib/server-env.ts` (`applyPublicBackendEnv()`, called explicitly in `src/start.ts` because `sideEffects: false` drops bare imports) fills missing runtime `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` from the build-time `VITE_*` values; never the service role key. Why: the self-hosted process starts without them and the generated auth middleware cannot be edited.
- Candidate operations live in `refundOps` (`src/lib/refund/refund-ops.server.ts`); server functions call `runRefundOp`, which forwards to `/api/public/otp-bridge` on the Lovable deployment when the process has no service role key and `OTP_BRIDGE_SECRET` is set. The bridge is a server route (no new Edge Functions on this stack) and requires `Authorization: Bearer <OTP_BRIDGE_SECRET>`. Why: the self-hosted copy cannot obtain the service key.
