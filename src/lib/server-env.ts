/** Public backend settings the server reads at runtime; both are safe to ship in the build. */
const PUBLIC_BACKEND_KEYS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"] as const;

type Env = Record<string, string | undefined>;

/** Shared across ESM chunks (e.g. workerd with no_bundle: true) via globalThis. */
export const RUNTIME_ENV_SYMBOL = Symbol.for("parnaiba.runtimeEnv");

type StoredRuntimeEnv = {
  strings: Env;
  raw?: Record<string, unknown> | undefined;
};

let workerRuntimeEnv: StoredRuntimeEnv = { strings: {} };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function readFromRecord(
  source: Record<string, unknown> | null | undefined,
  key: string,
): string | undefined {
  if (!source) return undefined;
  let raw: unknown;
  try {
    raw = source[key];
  } catch {
    return undefined;
  }
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed !== "" ? trimmed : undefined;
}

function getGlobalRuntimeStore(): StoredRuntimeEnv | null {
  const g = globalThis as Record<PropertyKey, unknown>;
  const existing = g[RUNTIME_ENV_SYMBOL];
  if (typeof existing === "object" && existing !== null && "strings" in existing) {
    return existing as StoredRuntimeEnv;
  }
  return null;
}

function setGlobalRuntimeStore(store: StoredRuntimeEnv | null): void {
  const g = globalThis as Record<PropertyKey, unknown>;
  if (store === null) {
    delete g[RUNTIME_ENV_SYMBOL];
  } else {
    g[RUNTIME_ENV_SYMBOL] = store;
  }
}

/**
 * Captures string bindings from the Cloudflare Worker / Nitro `env` object into both
 * module state and a shared `globalThis` symbol so separate ESM chunks see the same values.
 */
export function setRuntimeEnv(env: unknown): void {
  const record = asRecord(env);
  if (!record) {
    workerRuntimeEnv = { strings: {} };
    setGlobalRuntimeStore(null);
    return;
  }
  const strings: Env = {};
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === "string") strings[k] = v;
  }
  const stored: StoredRuntimeEnv = { strings, raw: record };
  workerRuntimeEnv = stored;
  setGlobalRuntimeStore(stored);
}

export type ReadServerEnvOverrides = {
  processEnv?: Env | undefined;
  workerEnv?: Env | undefined;
  metaEnv?: Record<string, unknown> | undefined;
};

/**
 * Reads a server-side variable checking `process.env`, the shared `globalThis` runtime env
 * symbol, module runtime env, Nitro/Cloudflare global env bags, and `import.meta.env`.
 */
export function readServerEnv(key: string, overrides?: ReadServerEnvOverrides): string | undefined {
  const processBag =
    overrides?.processEnv ?? (typeof process !== "undefined" ? process.env : undefined);
  const fromProcess = readFromRecord(processBag, key);
  if (fromProcess !== undefined) return fromProcess;

  if (overrides?.workerEnv) {
    const fromOverrideWorker = readFromRecord(overrides.workerEnv, key);
    if (fromOverrideWorker !== undefined) return fromOverrideWorker;
  } else {
    const globalStore = getGlobalRuntimeStore();
    const fromGlobalStrings = readFromRecord(globalStore?.strings, key);
    if (fromGlobalStrings !== undefined) return fromGlobalStrings;
    const fromGlobalRaw = readFromRecord(globalStore?.raw, key);
    if (fromGlobalRaw !== undefined) return fromGlobalRaw;

    const fromModuleStrings = readFromRecord(workerRuntimeEnv.strings, key);
    if (fromModuleStrings !== undefined) return fromModuleStrings;
    const fromModuleRaw = readFromRecord(workerRuntimeEnv.raw, key);
    if (fromModuleRaw !== undefined) return fromModuleRaw;
  }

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

/** Returns only the binding/variable names visible in the Worker runtime env (never values). */
export function listRuntimeEnvKeys(): string[] {
  const names = new Set<string>();
  const addKeys = (obj: Record<string, unknown> | null | undefined) => {
    if (!obj) return;
    for (const k of Object.keys(obj)) names.add(k);
  };
  const globalStore = getGlobalRuntimeStore();
  addKeys(globalStore?.strings);
  addKeys(globalStore?.raw);
  const g = asRecord(globalThis);
  addKeys(asRecord(g?.["__env__"]));
  const cf = asRecord(g?.["cloudflare"]);
  addKeys(asRecord(cf?.["env"]));
  return Array.from(names).sort();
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
