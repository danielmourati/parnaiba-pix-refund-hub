import { afterEach, describe, expect, it, vi } from "vitest";
import { claimInvite } from "@/lib/refund/admin.server";
import { DEFAULT_OTP_BRIDGE_URL } from "@/lib/refund/otp-bridge";
import { runRefundOp } from "@/lib/refund/refund-ops.server";
import { RUNTIME_ENV_SYMBOL, setRuntimeEnv } from "@/lib/server-env";

const SECRET = "b".repeat(32);

describe("Self-hosted runtime without SUPABASE_SERVICE_ROLE_KEY", () => {
  afterEach(() => {
    setRuntimeEnv(undefined);
    delete (globalThis as Record<string, unknown>)["__env__"];
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("routes candidate operations through the OTP bridge when OTP_BRIDGE_SECRET is in Worker env", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", "");
    vi.stubEnv("OTP_BRIDGE_URL", "");
    setRuntimeEnv({
      OTP_BRIDGE_SECRET: SECRET,
      OTP_BRIDGE_URL: "https://bridge.example/api/public/otp-bridge",
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ found: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("searchCandidate", { query: "52998224725" });

    expect(result).toEqual({ found: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://bridge.example/api/public/otp-bridge");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "content-type": "application/json",
      authorization: `Bearer ${SECRET}`,
    });
  });

  it("uses globalThis shared runtime env and DEFAULT_OTP_BRIDGE_URL across separate ESM chunks", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", "");
    vi.stubEnv("OTP_BRIDGE_URL", "");
    setRuntimeEnv(undefined);
    (globalThis as Record<PropertyKey, unknown>)[RUNTIME_ENV_SYMBOL] = {
      strings: { OTP_BRIDGE_SECRET: SECRET },
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ found: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("searchCandidate", { query: "52998224725" });

    expect(result).toEqual({ found: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(DEFAULT_OTP_BRIDGE_URL);
    expect(init.headers).toEqual({
      "content-type": "application/json",
      authorization: `Bearer ${SECRET}`,
    });
  });

  it("fails with a clear message instead of touching supabaseAdmin when neither service key nor bridge secret is set", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", "");
    setRuntimeEnv(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(runRefundOp("searchCandidate", { query: "52998224725" })).rejects.toThrow(
      /OTP_BRIDGE_SECRET/,
    );
  });

  it("returns false from claimInvite without throwing when SUPABASE_SERVICE_ROLE_KEY is absent", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    setRuntimeEnv(undefined);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await claimInvite("00000000-0000-0000-0000-000000000001", "staff@example.org")).toBe(
      false,
    );
  });
});
