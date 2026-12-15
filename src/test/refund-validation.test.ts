import { describe, expect, it } from "vitest";
import {
  checkCodeUsable,
  isValidCpf,
  mapHeaders,
  maskEmail,
  maskName,
  parseImportRow,
  parseValorToCentavos,
  validatePixKey,
} from "@/lib/refund/validation";

const CPF = "52998224725";

describe("CPF", () => {
  it("aceita CPF válido com ou sem pontuação", () => {
    expect(isValidCpf(CPF)).toBe(true);
    expect(isValidCpf("529.982.247-25")).toBe(true);
  });
  it("recusa dígito errado, repetidos e tamanho errado", () => {
    expect(isValidCpf("52998224726")).toBe(false);
    expect(isValidCpf("11111111111")).toBe(false);
    expect(isValidCpf("5299822472")).toBe(false);
  });
});

describe("dados ocultos na busca", () => {
  it("oculta nome e e-mail como no exemplo do plano", () => {
    expect(maskName("Maria Souza")).toBe("Ma*** So***");
    expect(maskEmail("maria.souza@gmail.com")).toBe("ma***@gmail.com");
  });
});

describe("chave PIX", () => {
  it("chave CPF precisa ser o CPF da inscrição", () => {
    expect(validatePixKey("cpf", "529.982.247-25", CPF)).toEqual({ ok: true, key: CPF });
    expect(validatePixKey("cpf", "111.444.777-35", CPF).ok).toBe(false);
  });
  it("valida e-mail", () => {
    expect(validatePixKey("email", " Maria@Exemplo.com ", CPF)).toEqual({ ok: true, key: "maria@exemplo.com" });
    expect(validatePixKey("email", "maria@", CPF).ok).toBe(false);
  });
  it("valida celular com DDD", () => {
    expect(validatePixKey("celular", "(86) 99912-3456", CPF)).toEqual({ ok: true, key: "+5586999123456" });
    expect(validatePixKey("celular", "+55 86 99912-3456", CPF)).toEqual({ ok: true, key: "+5586999123456" });
    expect(validatePixKey("celular", "3322-1234", CPF).ok).toBe(false);
  });
  it("valida chave aleatória", () => {
    expect(validatePixKey("aleatoria", "123E4567-e89b-12d3-a456-426614174000", CPF)).toEqual({
      ok: true,
      key: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(validatePixKey("aleatoria", "123456", CPF).ok).toBe(false);
  });
});

describe("código de verificação", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  it("vale por 15 minutos", () => {
    expect(checkCodeUsable({ expiresAt: "2026-12-15T12:14:59Z", attempts: 0, usedAt: null }, now)).toBe("ok");
    expect(checkCodeUsable({ expiresAt: "2026-12-15T12:00:00Z", attempts: 0, usedAt: null }, now)).toBe("expired");
  });
  it("bloqueia após 5 tentativas erradas", () => {
    expect(checkCodeUsable({ expiresAt: "2026-12-15T12:10:00Z", attempts: 4, usedAt: null }, now)).toBe("ok");
    expect(checkCodeUsable({ expiresAt: "2026-12-15T12:10:00Z", attempts: 5, usedAt: null }, now)).toBe(
      "too_many_attempts",
    );
  });
  it("é de uso único", () => {
    expect(
      checkCodeUsable({ expiresAt: "2026-12-15T12:10:00Z", attempts: 0, usedAt: "2026-12-15T11:59:00Z" }, now),
    ).toBe("used");
  });
});

describe("planilha de candidatos", () => {
  it("lê valores em vários formatos", () => {
    expect(parseValorToCentavos("R$ 1.085,50")).toBe(108550);
    expect(parseValorToCentavos("85,00")).toBe(8500);
    expect(parseValorToCentavos(85)).toBe(8500);
    expect(parseValorToCentavos("")).toBeNull();
    expect(parseValorToCentavos("abc")).toBeNull();
  });
  it("reconhece colunas com acento e nomes alternativos", () => {
    const { fields, missing } = mapHeaders(["Nome Completo", "CPF", "Nº de Inscrição", "E-mail", "Cargo", "Valor"]);
    expect(fields).toEqual(["nome", "cpf", "matricula", "email", "cargo", "valor"]);
    expect(missing).toEqual([]);
    expect(mapHeaders(["nome", "cpf"]).missing).toEqual(["matricula", "email", "valor"]);
  });
  it("aponta linhas com problema", () => {
    const bad = parseImportRow({ nome: "Maria", cpf: "123", matricula: "1", email: "", valor: "" });
    expect(bad).toEqual({ ok: false, errors: ["CPF inválido", "e-mail vazio", "valor ausente ou inválido"] });
  });
  it("recupera zeros à esquerda do CPF vindo do Excel", () => {
    const ok = parseImportRow({ nome: "João Teste", cpf: 1234567890, matricula: 77, email: "J@x.com", valor: 60 });
    expect(ok).toEqual({
      ok: true,
      row: { cpf: "01234567890", matricula: "77", nome: "João Teste", email: "j@x.com", cargo: null, valor_centavos: 6000 },
    });
  });
});
