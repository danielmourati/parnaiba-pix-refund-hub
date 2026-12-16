/** Public backend settings the server reads at runtime; both are safe to ship in the build. */
const PUBLIC_BACKEND_KEYS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"] as const;

type Env = Record<string, string | undefined>;

/**
 * Fills the missing public backend settings of the runtime environment from the values
 * compiled into the build (VITE_*). A value set at runtime always wins; secrets are never filled.
 */
export function fillPublicBackendEnv(runtime: Env, built: Env): string[] {
  const filled: string[] = [];
  for (const key of PUBLIC_BACKEND_KEYS) {
    if (runtime[key]?.trim()) continue;
    const value = built[`VITE_${key}`]?.trim();
    if (!value) continue;
    runtime[key] = value;
    filled.push(key);
  }
  return filled;
}

/** Called explicitly (package.json has sideEffects: false, so a bare import is dropped from the build). */
export function applyPublicBackendEnv(): void {
  if (!import.meta.env.SSR || typeof process === "undefined") return;
  const filled = fillPublicBackendEnv(process.env, {
    VITE_SUPABASE_URL: import.meta.env["VITE_SUPABASE_URL"],
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  });
  if (filled.length > 0) {
    console.warn(`[config] ${filled.join(", ")} ausente(s) no ambiente; usando o valor da compilação.`);
  }
}
