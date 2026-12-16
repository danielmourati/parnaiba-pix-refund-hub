import { beforeEach, describe, expect, it, vi } from "vitest";

const ops = vi.hoisted(() => ({
  searchCandidate: vi.fn(async () => ({ found: false })),
  requestCode: vi.fn(async () => ({ ok: true })),
  verifyCode: vi.fn(async () => ({ ok: false })),
  submitPix: vi.fn(async () => ({ ok: true })),
}));
const rollbackVerificationCode = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/refund/refund-ops.server", () => ({ refundOps: ops, rollbackVerificationCode }));

import { Route } from "@/routes/api/public/otp-bridge";

const SECRET = "s".repeat(40);

type Handler = (ctx: { request: Request }) => Promise<Response>;
function post(body: unknown, authorization?: string): Promise<Response> {
  const handlers = (Route.options as unknown as { server: { handlers: { POST: Handler } } }).server
    .handlers;
  return handlers.POST({
    request: new Request("https://app.example/api/public/otp-bridge", {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  });
}

const search = { operation: "searchCandidate", data: { query: "52998224725" } };

describe("OTP bridge endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env["OTP_BRIDGE_SECRET"] = SECRET;
  });

  it("refuses every call while the shared secret is missing or too short", async () => {
    delete process.env["OTP_BRIDGE_SECRET"];
    expect((await post(search, `Bearer ${SECRET}`)).status).toBe(503);
    process.env["OTP_BRIDGE_SECRET"] = "curto";
    expect((await post(search, "Bearer curto")).status).toBe(503);
    expect(ops.searchCandidate).not.toHaveBeenCalled();
  });

  it("refuses callers without the exact shared secret", async () => {
    expect((await post(search)).status).toBe(401);
    expect((await post(search, `Bearer ${SECRET}x`)).status).toBe(401);
    expect((await post(search, SECRET)).status).toBe(401);
    expect(ops.searchCandidate).not.toHaveBeenCalled();
  });

  it("runs the requested operation for an authorized caller", async () => {
    const res = await post(search, `Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ found: false });
    expect(ops.searchCandidate).toHaveBeenCalledWith({ query: "52998224725" });

    await post(
      { operation: "verifyCode", data: { query: "TESTE-001", code: "123456" } },
      `Bearer ${SECRET}`,
    );
    expect(ops.verifyCode).toHaveBeenCalledWith({ query: "TESTE-001", code: "123456" });

    await post(
      { operation: "requestCode", data: { query: "52998224725" }, deferWhatsApp: true },
      `Bearer ${SECRET}`,
    );
    expect(ops.requestCode).toHaveBeenCalledWith({ query: "52998224725" }, { deferWhatsApp: true });

    const codeId = "33333333-3333-4333-8333-333333333333";
    const rb = await post({ operation: "rollbackCode", data: { codeId } }, `Bearer ${SECRET}`);
    expect(rb.status).toBe(200);
    expect(rollbackVerificationCode).toHaveBeenCalledWith(codeId);
  });

  it("forwards deferred WhatsApp delivery for both code requests and PIX submissions", async () => {
    await post(
      { operation: "requestCode", data: { query: "52998224725" }, deferWhatsApp: true },
      `Bearer ${SECRET}`,
    );
    expect(ops.requestCode).toHaveBeenCalledWith(
      { query: "52998224725" },
      { deferWhatsApp: true },
    );

    const data = {
      query: "52998224725",
      token: "a".repeat(64),
      pixKeyType: "email",
      pixKey: "candidato@example.org",
      declaracao: true,
    };
    await post({ operation: "submitPix", data, deferWhatsApp: true }, `Bearer ${SECRET}`);
    expect(ops.submitPix).toHaveBeenCalledWith(data, { deferWhatsApp: true });
  });

  it("rejects unknown operations and malformed input", async () => {
    const auth = `Bearer ${SECRET}`;
    expect((await post({ operation: "deleteAll", data: {} }, auth)).status).toBe(400);
    expect(
      (await post({ operation: "verifyCode", data: { query: "x", code: "12" } }, auth)).status,
    ).toBe(400);
    expect((await post("not json", auth)).status).toBe(400);
    expect(ops.verifyCode).not.toHaveBeenCalled();
  });
});
