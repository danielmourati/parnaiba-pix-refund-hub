import { describe, expect, it } from "vitest";
import {
  checkCodeUsable,
  formatCelular,
  isIsencaoDeferida,
  isValidCpf,
  mapHeaders,
  maskCelular,
  maskCpf,
  maskName,
  maskRg,
  normalizeCelular,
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

describe("isenção deferida", () => {
  it("identifica ISENTO/ISENTA e DEFERIDO/DEFERIDA e não confunde com INDEFERIDO", () => {
    expect(isIsencaoDeferida("ISENTO")).toBe(true);
    expect(isIsencaoDeferida(" isento ")).toBe(true);
    expect(isIsencaoDeferida("Isenta")).toBe(true);
    expect(isIsencaoDeferida("DEFERIDO")).toBe(true);
    expect(isIsencaoDeferida(" deferido ")).toBe(true);
    expect(isIsencaoDeferida("Deferida")).toBe(true);
    expect(isIsencaoDeferida("DEFERIDO (CadÚnico)")).toBe(true);
    expect(isIsencaoDeferida("INDEFERIDO")).toBe(false);
    expect(isIsencaoDeferida("Não solicitou")).toBe(false);
    expect(isIsencaoDeferida("CANCELADO")).toBe(false);
    expect(isIsencaoDeferida("")).toBe(false);
    expect(isIsencaoDeferida(null)).toBe(false);
  });
});

describe("dados ocultos na busca", () => {
  it("oculta nome, celular, CPF e RG", () => {
    expect(maskName("Maria Souza")).toBe("Ma*** So***");
    expect(maskCelular("5586999990012")).toBe("(86) 9****-**12");
    expect(maskCelular(null)).toBe("não informado");
    expect(maskCpf("52998224725")).toBe("529.***.***-25");
    expect(maskCpf(null)).toBeNull();
    expect(maskRg("RG 3164583 SSP PI")).toBe("31***83");
    expect(maskRg(null)).toBe("não informado");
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
  it("chave CPF precisa ser o CPF da inscrição quando cadastrado, ou qualquer CPF válido quando ausente", () => {
    expect(validatePixKey("cpf", "529.982.247-25", CPF)).toEqual({ ok: true, key: CPF });
    expect(validatePixKey("cpf", "111.444.777-35", CPF).ok).toBe(false);
    expect(validatePixKey("cpf", "111.444.777-35", null)).toEqual({ ok: true, key: "11144477735" });
  });
  it("valida e-mail", () => {
    expect(validatePixKey("email", " Maria@Exemplo.com ", CPF)).toEqual({
      ok: true,
      key: "maria@exemplo.com",
    });
    expect(validatePixKey("email", "maria@", CPF).ok).toBe(false);
  });
  it("valida celular com DDD", () => {
    expect(validatePixKey("celular", "(86) 99912-3456", CPF)).toEqual({
      ok: true,
      key: "+5586999123456",
    });
    expect(validatePixKey("celular", "+55 86 99912-3456", CPF)).toEqual({
      ok: true,
      key: "+5586999123456",
    });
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
    expect(
      checkCodeUsable({ expiresAt: "2026-12-15T12:14:59Z", attempts: 0, usedAt: null }, now),
    ).toBe("ok");
    expect(
      checkCodeUsable({ expiresAt: "2026-12-15T12:00:00Z", attempts: 0, usedAt: null }, now),
    ).toBe("expired");
  });
  it("bloqueia após 5 tentativas erradas", () => {
    expect(
      checkCodeUsable({ expiresAt: "2026-12-15T12:10:00Z", attempts: 4, usedAt: null }, now),
    ).toBe("ok");
    expect(
      checkCodeUsable({ expiresAt: "2026-12-15T12:10:00Z", attempts: 5, usedAt: null }, now),
    ).toBe("too_many_attempts");
  });
  it("é de uso único", () => {
    expect(
      checkCodeUsable(
        { expiresAt: "2026-12-15T12:10:00Z", attempts: 0, usedAt: "2026-12-15T11:59:00Z" },
        now,
      ),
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
  it("reconhece as 11 colunas oficiais e colunas obrigatórias", () => {
    const { fields, missing } = mapHeaders([
      "edital",
      "matricula",
      "nome",
      "documento_rg",
      "cpf",
      "celular",
      "celular_secundario",
      "email",
      "cargo",
      "status_isencao",
      "valor",
    ]);
    expect(fields).toEqual([
      "edital",
      "matricula",
      "nome",
      "documento_rg",
      "cpf",
      "celular",
      "celular_secundario",
      "email",
      "cargo",
      "status_isencao",
      "valor",
    ]);
    expect(missing).toEqual([]);
    expect(mapHeaders(["nome", "cpf", "email"]).missing).toEqual(["edital", "matricula"]);
  });
  it("aponta linhas com problema", () => {
    const bad = parseImportRow({
      edital: "",
      nome: "Maria",
      cpf: "123",
      matricula: "",
      valor: "abc",
    });
    expect(bad).toEqual({
      ok: false,
      errors: ["edital ausente", "matrícula ausente", "CPF inválido", "valor inválido"],
    });
  });
  it("aceita CPF vazio com documento_rg, valor vazio e fallback para celular_secundario", () => {
    const ok = parseImportRow({
      edital: "001/2026 (SEDUC)",
      matricula: "697",
      nome: "ADALGISA GOMES FEITOSA",
      documento_rg: "RG 3164583 SSP PI",
      cpf: "",
      celular: "(86) 3421-4299",
      celular_secundario: "(86) 99428-7580",
      email: "adalgisafeitosa29@gmail.com",
      cargo: "PROFESSOR",
      status_isencao: "Não solicitou",
      valor: "",
    });
    expect(ok).toEqual({
      ok: true,
      row: {
        edital: "001/2026 (SEDUC)",
        matricula: "697",
        nome: "ADALGISA GOMES FEITOSA",
        documento_rg: "RG 3164583 SSP PI",
        cpf: null,
        celular: "5586994287580",
        celular_secundario: "5586994287580",
        email: "adalgisafeitosa29@gmail.com",
        cargo: "PROFESSOR",
        status_isencao: "Não solicitou",
        valor_centavos: null,
        valor: null,
      },
    });
  });
  it("recupera zeros à esquerda do CPF vindo do Excel", () => {
    const ok = parseImportRow({
      edital: "002/2026 (SEDESC)",
      nome: "João Teste",
      cpf: 1234567890,
      matricula: 77,
      celular: "(86) 98888-7766",
      email: "J@x.com",
      valor: 60,
    });
    expect(ok).toEqual({
      ok: true,
      row: {
        edital: "002/2026 (SEDESC)",
        cpf: "01234567890",
        matricula: "77",
        nome: "João Teste",
        documento_rg: null,
        celular: "5586988887766",
        celular_secundario: null,
        email: "j@x.com",
        cargo: null,
        status_isencao: null,
        valor_centavos: 6000,
        valor: 60,
      },
    });
  });
});
