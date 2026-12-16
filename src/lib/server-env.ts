/** Public backend settings the server reads at runtime; both are safe to ship in the build. */
const PUBLIC_BACKEND_KEYS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"] as const;

type Env = Record<string, string | undefined>;

let workerRuntimeEnv: Env = {};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function readFromRecord(
  source: Record<string, unknown> | null | undefined,
  key: string,
): string | undefined {
  if (!source) return undefined;
  const raw = source[key];
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed !== "" ? trimmed : undefined;
}

/** Captures string bindings from the Cloudflare Worker / Nitro `fetch(request, env, ctx)` env object. */
export function setRuntimeEnv(env: unknown): void {
  const record = asRecord(env);
  if (!record) {
    workerRuntimeEnv = {};
    return;
  }
  const next: Env = {};
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === "string") next[k] = v;
  }
  workerRuntimeEnv = next;
}

export type ReadServerEnvOverrides = {
  processEnv?: Env | undefined;
  workerEnv?: Env | undefined;
  metaEnv?: Record<string, unknown> | undefined;
};

/**
 * Reads a server-side variable checking `process.env`, the Cloudflare Worker / runtime `env`
 * captured in `src/server.ts`, Nitro/Cloudflare global env bags, and `import.meta.env`.
 */
export function readServerEnv(key: string, overrides?: ReadServerEnvOverrides): string | undefined {
  const processBag =
    overrides?.processEnv ?? (typeof process !== "undefined" ? process.env : undefined);
  const fromProcess = readFromRecord(processBag, key);
  if (fromProcess !== undefined) return fromProcess;

  const workerBag = overrides?.workerEnv ?? workerRuntimeEnv;
  const fromWorker = readFromRecord(workerBag, key);
  if (fromWorker !== undefined) return fromWorker;

  const g = asRecord(globalThis);
  const fromGlobalEnv = readFromRecord(asRecord(g?.["__env__"]), key);
  if (fromGlobalEnv !== undefined) return fromGlobalEnv;

  const cf = asRecord(g?.["cloudflare"]);
  const fromCfEnv = readFromRecord(asRecord(cf?.["env"]), key);
  if (fromCfEnv !== undefined) return fromCfEnv;

  const metaBag = overrides?.metaEnv ?? asRecord(import.meta.env);
  return readFromRecord(metaBag, key);
}

export function readServerEnvMap<K extends string>(
  keys: readonly K[],
  overrides?: ReadServerEnvOverrides,
): Record<K, string | undefined> {
  const out = {} as Record<K, string | undefined>;
  for (const key of keys) {
    out[key] = readServerEnv(key, overrides);
  }
  return out;
}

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
    console.warn(
      `[config] ${filled.join(", ")} ausente(s) no ambiente; usando o valor da compilação.`,
    );
  }
}
