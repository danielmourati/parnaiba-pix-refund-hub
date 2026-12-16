import { afterEach, describe, expect, it } from "vitest";
import {
  RUNTIME_ENV_SYMBOL,
  fillPublicBackendEnv,
  readServerEnv,
  readServerEnvMap,
  setRuntimeEnv,
} from "@/lib/server-env";

describe("Public backend settings at runtime", () => {
  const built = {
    VITE_SUPABASE_URL: "https://backend.example",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    VITE_SUPABASE_SERVICE_ROLE_KEY: "never",
  };

  it("uses the compiled values when the server environment lacks them", () => {
    const env: Record<string, string | undefined> = { SUPABASE_URL: " " };
    expect(fillPublicBackendEnv(env, built)).toEqual(["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]);
    expect(env["SUPABASE_URL"]).toBe("https://backend.example");
    expect(env["SUPABASE_PUBLISHABLE_KEY"]).toBe("sb_publishable_x");
  });

  it("keeps values set on the server and never fills the secret key", () => {
    const env: Record<string, string | undefined> = { SUPABASE_URL: "https://runtime.example" };
    fillPublicBackendEnv(env, built);
    expect(env["SUPABASE_URL"]).toBe("https://runtime.example");
    expect(env["SUPABASE_SERVICE_ROLE_KEY"]).toBeUndefined();
  });
});

describe("Multi-source server env lookup", () => {
  afterEach(() => {
    setRuntimeEnv(undefined);
    delete (globalThis as Record<string, unknown>)["__env__"];
  });

  it("falls back from process.env to Worker runtime env, globalThis.__env__, and import.meta.env", () => {
    setRuntimeEnv({ OTP_BRIDGE_SECRET: "  worker-secret-value-1234567890  " });
    (globalThis as Record<string, unknown>)["__env__"] = {
      OTP_BRIDGE_URL: "https://global.example/api/public/otp-bridge",
    };

    expect(
      readServerEnv("OTP_BRIDGE_SECRET", {
        processEnv: {},
        metaEnv: { OTP_BRIDGE_SECRET: "meta-secret" },
      }),
    ).toBe("worker-secret-value-1234567890");

    expect(
      readServerEnv("OTP_BRIDGE_SECRET", {
        processEnv: { OTP_BRIDGE_SECRET: "process-secret" },
        metaEnv: { OTP_BRIDGE_SECRET: "meta-secret" },
      }),
    ).toBe("process-secret");

    expect(readServerEnv("OTP_BRIDGE_URL", { processEnv: {}, metaEnv: {} })).toBe(
      "https://global.example/api/public/otp-bridge",
    );

    expect(
      readServerEnv("CUSTOM_META_ONLY", {
        processEnv: {},
        workerEnv: {},
        metaEnv: { CUSTOM_META_ONLY: "from-meta" },
      }),
    ).toBe("from-meta");
  });

  it("persists runtime env on globalThis symbol for separate ESM chunks and supports getter-backed workerd env objects", () => {
    const protoEnv = Object.create({
      OTP_BRIDGE_SECRET: "  proto-secret-12345678901234567890  ",
    }) as Record<string, unknown>;
    setRuntimeEnv(protoEnv);

    const g = globalThis as Record<PropertyKey, unknown>;
    expect(g[RUNTIME_ENV_SYMBOL]).toBeDefined();

    // Even though Object.entries(protoEnv) is empty, readServerEnv reads through the stored raw reference.
    expect(readServerEnv("OTP_BRIDGE_SECRET", { processEnv: {}, metaEnv: {} })).toBe(
      "proto-secret-12345678901234567890",
    );

    // Simulates another ESM chunk writing directly to the shared globalThis symbol without touching local module state.
    setRuntimeEnv(undefined);
    g[RUNTIME_ENV_SYMBOL] = {
      strings: { OTP_BRIDGE_SECRET: "shared-chunk-secret-123456789012" },
    };
    expect(readServerEnv("OTP_BRIDGE_SECRET", { processEnv: {}, metaEnv: {} })).toBe(
      "shared-chunk-secret-123456789012",
    );
  });

  it("builds a map of resolved keys", () => {
    setRuntimeEnv({
      OTP_BRIDGE_SECRET: "worker-secret",
      OTP_BRIDGE_URL: "https://bridge.example/api/public/otp-bridge",
    });
    const map = readServerEnvMap(
      ["SUPABASE_SERVICE_ROLE_KEY", "OTP_BRIDGE_SECRET", "OTP_BRIDGE_URL"],
      { processEnv: {}, metaEnv: {} },
    );
    expect(map).toEqual({
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      OTP_BRIDGE_SECRET: "worker-secret",
      OTP_BRIDGE_URL: "https://bridge.example/api/public/otp-bridge",
    });
  });
});
