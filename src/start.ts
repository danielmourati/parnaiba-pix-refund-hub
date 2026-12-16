import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { isTrustedRequestOrigin, SELF_HOSTED_ORIGIN } from "./lib/request-origin";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  // HTTP IP deployments may lack Sec-Fetch-Site and reach an internal proxy URL.
  // Trust only the exact configured public origin, never forwarded headers.
  origin: (origin, ctx) => isTrustedRequestOrigin(
    origin,
    ctx.request.url,
    process.env["APP_PUBLIC_ORIGIN"] || SELF_HOSTED_ORIGIN,
  ),
  failureResponse: () => {
    console.error("[access] Origem da chamada bloqueada. Confira APP_PUBLIC_ORIGIN e o Host do proxy.");
    return new Response("A origem da chamada não corresponde ao endereço público configurado no servidor.", { status: 403 });
  },
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
