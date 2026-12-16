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

  it("delivers WhatsApp OTP locally via Evolution API when bridge defers delivery and strips pendingMessage", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", SECRET);
    vi.stubEnv("OTP_BRIDGE_URL", "https://bridge.example/api/public/otp-bridge");
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "evo-key");

    const codeId = "11111111-1111-4111-8111-111111111111";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            celular: "(86) 9****-**12",
            validMinutes: 15,
            pendingMessage: {
              codeId,
              message: {
                kind: "codigo",
                to: "5586999990012",
                nome: "Maria Souza",
                code: "654321",
                valorCentavos: 8500,
              },
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ key: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("requestCode", { query: "52998224725" });

    expect(result).toEqual({
      ok: true,
      celular: "(86) 9****-**12",
      usedFallback: false,
      validMinutes: 15,
    });
    expect("pendingMessage" in result).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [bridgeUrl, bridgeInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(bridgeUrl).toBe("https://bridge.example/api/public/otp-bridge");
    expect(JSON.parse(String(bridgeInit.body))).toEqual({
      operation: "requestCode",
      data: { query: "52998224725" },
      deferWhatsApp: true,
    });

    const [evoUrl, evoInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(evoUrl).toBe("http://127.0.0.1:8080/message/sendText/seduc-otp");
    expect(evoInit.headers).toEqual({
      "Content-Type": "application/json",
      apikey: "evo-key",
    });
    expect(JSON.parse(String(evoInit.body))).toMatchObject({
      number: "5586999990012",
    });
  });

  it("rolls back the verification code on the bridge if local Evolution API delivery fails", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", SECRET);
    vi.stubEnv("OTP_BRIDGE_URL", "https://bridge.example/api/public/otp-bridge");
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "evo-key");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const codeId = "22222222-2222-4222-8222-222222222222";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            celular: "(86) 9****-**12",
            validMinutes: 15,
            pendingMessage: {
              codeId,
              message: {
                kind: "codigo",
                to: "5586999990012",
                nome: "Maria Souza",
                code: "654321",
                valorCentavos: 8500,
              },
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response("evo down", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("requestCode", { query: "52998224725" });

    expect(result).toEqual({ ok: false, reason: "whatsapp_unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [rollbackUrl, rollbackInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(rollbackUrl).toBe("https://bridge.example/api/public/otp-bridge");
    expect(JSON.parse(String(rollbackInit.body))).toEqual({
      operation: "rollbackCode",
      data: { codeId },
    });
  });

  it("falls back to secondary phone on the VPS when primary number is not on WhatsApp", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", SECRET);
    vi.stubEnv("OTP_BRIDGE_URL", "https://bridge.example/api/public/otp-bridge");
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "evo-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const codeId = "33333333-3333-4333-8333-333333333333";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            celular: "(86) 9****-**12",
            usedFallback: false,
            validMinutes: 15,
            pendingMessage: {
              codeId,
              message: {
                kind: "codigo",
                to: "5586999990012",
                nome: "Maria Souza",
                code: "654321",
                valorCentavos: 8500,
              },
              fallbackTo: ["5586988880099"],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 400, response: { message: [{ exists: false }] } }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ key: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("requestCode", { query: "52998224725" });

    expect(result).toEqual({
      ok: true,
      celular: "(86) 9****-**99",
      usedFallback: true,
      validMinutes: 15,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rolls back the code and returns not_whatsapp when all registered numbers have no WhatsApp", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("OTP_BRIDGE_SECRET", SECRET);
    vi.stubEnv("OTP_BRIDGE_URL", "https://bridge.example/api/public/otp-bridge");
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "evo-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const codeId = "44444444-4444-4444-8444-444444444444";
    const notWhatsapp = JSON.stringify({
      status: 400,
      response: { message: [{ exists: false }] },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            celular: "(86) 9****-**12",
            usedFallback: false,
            validMinutes: 15,
            pendingMessage: {
              codeId,
              message: {
                kind: "codigo",
                to: "5586999990012",
                nome: "Maria Souza",
                code: "654321",
                valorCentavos: 8500,
              },
              fallbackTo: ["5586988880099"],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(notWhatsapp, { status: 400 }))
      .mockResolvedValueOnce(new Response(notWhatsapp, { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runRefundOp("requestCode", { query: "52998224725" });

    expect(result).toEqual({ ok: false, reason: "not_whatsapp", triedFallback: true });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [, rollbackInit] = fetchMock.mock.calls[3] as [string, RequestInit];
    expect(JSON.parse(String(rollbackInit.body))).toEqual({
      operation: "rollbackCode",
      data: { codeId },
    });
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
