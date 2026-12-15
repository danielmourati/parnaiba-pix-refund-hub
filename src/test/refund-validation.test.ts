import { describe, expect, it } from "vitest";
import {
  checkCodeUsable,
  formatCelular,
  isValidCpf,
  mapHeaders,
  maskCelular,
  normalizeCelular,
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
  it("oculta nome e celular como no exemplo do plano", () => {
    expect(maskName("Maria Souza")).toBe("Ma*** So***");
    expect(maskCelular("5586999990012")).toBe("(86) 9****-**12");
    expect(maskCelular(null)).toBe("não informado");
  });
});

describe("celular do cadastro (WhatsApp)", () => {
  it("aceita celular com DDD, com ou sem 55 e pontuação", () => {
    expect(normalizeCelular("(86) 99999-0012")).toBe("5586999990012");
    expect(normalizeCelular("+55 86 99999 0012")).toBe("5586999990012");
    expect(normalizeCelular("86999990012")).toBe("5586999990012");
    expect(formatCelular("5586999990012")).toBe("(86) 99999-0012");
  });
  it("recusa número sem DDD, fixo ou incompleto", () => {
    expect(normalizeCelular("99999-0012")).toBeNull();
    expect(normalizeCelular("(86) 3322-0012")).toBeNull();
    expect(normalizeCelular("")).toBeNull();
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
    const { fields, missing } = mapHeaders(["Nome Completo", "CPF", "Nº de Inscrição", "WhatsApp", "E-mail", "Cargo", "Valor"]);
    expect(fields).toEqual(["nome", "cpf", "matricula", "celular", "email", "cargo", "valor"]);
    expect(missing).toEqual([]);
    expect(mapHeaders(["nome", "cpf", "email"]).missing).toEqual(["matricula", "celular", "valor"]);
  });
  it("aponta linhas com problema", () => {
    const bad = parseImportRow({ nome: "Maria", cpf: "123", matricula: "1", celular: "", valor: "" });
    expect(bad).toEqual({ ok: false, errors: ["CPF inválido", "celular vazio", "valor ausente ou inválido"] });
    const fixo = parseImportRow({ nome: "Maria", cpf: CPF, matricula: "1", celular: "8633220012", valor: 60 });
    expect(fixo).toEqual({ ok: false, errors: ["celular inválido"] });
  });
  it("exige o celular e aceita planilha sem e-mail", () => {
    const ok = parseImportRow({ nome: "Maria Souza", cpf: CPF, matricula: "1", celular: 86999990012, valor: "60,00" });
    expect(ok).toEqual({
      ok: true,
      row: { cpf: CPF, matricula: "1", nome: "Maria Souza", celular: "5586999990012", email: "", cargo: null, valor_centavos: 6000 },
    });
  });
  it("recupera zeros à esquerda do CPF vindo do Excel", () => {
    const ok = parseImportRow({ nome: "João Teste", cpf: 1234567890, matricula: 77, celular: "(86) 98888-7766", email: "J@x.com", valor: 60 });
    expect(ok).toEqual({
      ok: true,
      row: { cpf: "01234567890", matricula: "77", nome: "João Teste", celular: "5586988887766", email: "j@x.com", cargo: null, valor_centavos: 6000 },
    });
  });
});
