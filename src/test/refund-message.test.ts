import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildRefundMessage,
  classifyEvolutionFailure,
  sendRefundMessage,
  sendRefundMessageWithFallback,
} from "@/lib/refund/refund-message.server";

describe("mensagens WhatsApp via Evolution API", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("formata mensagens de código, pedido e pagamento", () => {
    const codigo = buildRefundMessage({
      kind: "codigo",
      to: "5586999990012",
      nome: "Maria Souza",
      valorCentavos: 8500,
      code: "123456",
    });
    expect(codigo).toContain("Olá, Maria.");
    expect(codigo).toContain("*123456*");
    expect(codigo).toContain("R$\u00a085,00");

    const pedido = buildRefundMessage({
      kind: "pedido",
      to: "5586999990012",
      nome: "Maria Souza",
      valorCentavos: 8500,
      protocolo: "RB2026-000001",
      pixMasked: "529***25",
    });
    expect(pedido).toContain("*RB2026-000001*");
    expect(pedido).toContain("529***25");

    const pagamento = buildRefundMessage({
      kind: "pagamento",
      to: "5586999990012",
      nome: "Maria Souza",
      valorCentavos: 8500,
      protocolo: "RB2026-000001",
      pixMasked: "529***25",
      paidAt: "2026-12-15",
    });
    expect(pagamento).toContain("15/12/2026");
    expect(pagamento).toContain("*RB2026-000001*");
  });

  it("não chama fetch quando o destinatário é nulo ou inválido", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(
      await sendRefundMessage({
        kind: "codigo",
        to: null,
        nome: "Maria",
        valorCentavos: 8500,
        code: "123456",
      }),
    ).toEqual({ sent: false, reason: "invalid_number" });

    expect(
      await sendRefundMessage({
        kind: "codigo",
        to: "8633220012",
        nome: "Maria",
        valorCentavos: 8500,
        code: "123456",
      }),
    ).toEqual({ sent: false, reason: "invalid_number" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("não chama fetch quando variáveis da Evolution API estão ausentes", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await sendRefundMessage({
      kind: "codigo",
      to: "5586999990012",
      nome: "Maria",
      valorCentavos: 8500,
      code: "123456",
    });

    expect(res).toEqual({ sent: false, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envia POST para sendText com número normalizado e barra final removida", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080///");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ key: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      kind: "codigo" as const,
      to: "(86) 99999-0012",
      nome: "Maria Souza",
      valorCentavos: 8500,
      code: "654321",
    };

    const res = await sendRefundMessage(payload);

    expect(res).toEqual({ sent: true, number: "5586999990012" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8080/message/sendText/seduc-otp");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      apikey: "test-key",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      number: "5586999990012",
      text: buildRefundMessage(payload),
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("retorna { sent: false } quando Evolution API responde erro HTTP", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});

    for (const status of [401, 500]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("erro", { status })));
      const res = await sendRefundMessage({
        kind: "codigo",
        to: "5586999990012",
        nome: "Maria",
        valorCentavos: 8500,
        code: "123456",
      });
      expect(res).toEqual({ sent: false, reason: "unavailable" });
    }
  });

  it("classifica resposta 400 com exists:false da Evolution API como not_whatsapp", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const body = JSON.stringify({
      status: 400,
      error: "Bad Request",
      response: {
        message: [{ jid: "5586999990012@s.whatsapp.net", exists: false, number: "5586999990012" }],
      },
    });
    expect(classifyEvolutionFailure(400, body)).toBe("not_whatsapp");
    expect(classifyEvolutionFailure(401, body)).toBe("unavailable");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 400 })));
    const res = await sendRefundMessage({
      kind: "codigo",
      to: "5586999990012",
      nome: "Maria",
      valorCentavos: 8500,
      code: "123456",
    });
    expect(res).toEqual({ sent: false, reason: "not_whatsapp" });
  });

  it("faz nova tentativa no número secundário quando o principal não possui WhatsApp", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const notWhatsappBody = JSON.stringify({
      status: 400,
      response: { message: [{ exists: false, number: "5586999990012" }] },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(notWhatsappBody, { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ key: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await sendRefundMessageWithFallback(
      {
        kind: "codigo",
        to: "(86) 99999-0012",
        nome: "Maria",
        valorCentavos: 8500,
        code: "123456",
      },
      ["(86) 98888-0099"],
    );

    expect(res).toEqual({
      sent: true,
      deliveredTo: "5586988880099",
      usedFallback: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, secondInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(secondInit.body))).toMatchObject({ number: "5586988880099" });
  });

  it("retorna not_whatsapp com triedCount=2 quando nenhum dos números possui WhatsApp", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const notWhatsappBody = JSON.stringify({
      status: 400,
      response: { message: [{ exists: false }] },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(notWhatsappBody, { status: 400 }))
      .mockResolvedValueOnce(new Response(notWhatsappBody, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await sendRefundMessageWithFallback(
      {
        kind: "codigo",
        to: "(86) 99999-0012",
        nome: "Maria",
        valorCentavos: 8500,
        code: "123456",
      },
      ["(86) 98888-0099"],
    );

    expect(res).toEqual({ sent: false, reason: "not_whatsapp", triedCount: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retorna { sent: false, reason: 'unavailable' } quando fetch falha por erro de rede", async () => {
    vi.stubEnv("EVOLUTION_API_URL", "http://127.0.0.1:8080");
    vi.stubEnv("EVOLUTION_INSTANCE", "seduc-otp");
    vi.stubEnv("EVOLUTION_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));

    const res = await sendRefundMessage({
      kind: "codigo",
      to: "5586999990012",
      nome: "Maria",
      valorCentavos: 8500,
      code: "123456",
    });

    expect(res).toEqual({ sent: false, reason: "unavailable" });
  });
});
