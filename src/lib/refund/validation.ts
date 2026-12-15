// Regras puras do reembolso, usadas no navegador e no servidor.

export const CODE_TTL_MINUTES = 15;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;
export const SESSION_TTL_MINUTES = 20;

export const PIX_KEY_TYPES = ["cpf", "email", "celular", "aleatoria"] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export const PIX_KEY_LABELS: Record<PixKeyType, string> = {
  cpf: "CPF",
  email: "E-mail",
  celular: "Celular",
  aleatoria: "Chave aleatória",
};

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function isValidCpf(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const t of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += Number(d.charAt(i)) * (t + 1 - i);
    const check = ((sum * 10) % 11) % 10;
    if (check !== Number(d.charAt(t))) return false;
  }
  return true;
}

export function formatCpf(value: string): string {
  const d = onlyDigits(value);
  if (d.length !== 11) return value;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function maskName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w : `${w.slice(0, 2)}***`))
    .join(" ");
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

/** Celular do Brasil com DDD. Devolve 55 + DDD + número (13 dígitos) ou null. */
export function normalizeCelular(value: string): string | null {
  let d = onlyDigits(value);
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return null;
  if (d.length !== 11 || d.charAt(2) !== "9") return null;
  return `55${d}`;
}

/** (86) 99999-0012 */
export function formatCelular(celular: string): string {
  const d = onlyDigits(celular).slice(-11);
  if (d.length !== 11) return celular;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** (86) 9****-**12 */
export function maskCelular(celular: string | null): string {
  const d = onlyDigits(celular ?? "").slice(-11);
  if (d.length !== 11) return "não informado";
  return `(${d.slice(0, 2)}) ${d.charAt(2)}****-**${d.slice(9)}`;
}

export function maskPixKey(key: string): string {
  if (key.length <= 5) return "***";
  return `${key.slice(0, 3)}***${key.slice(-2)}`;
}

export function formatBRL(centavos: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    centavos / 100,
  );
}

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d ?? ""}/${m ?? ""}/${y ?? ""}`;
}

/** Aceita 85, "85", "85,00", "R$ 1.085,50", "85.00". Devolve centavos ou null. */
export function parseValorToCentavos(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
  }
  if (typeof value !== "string") return null;
  let s = value.replace(/[R$\s]/g, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? Math.round(n * 100) : null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

export type PixValidation = { ok: true; key: string } | { ok: false; error: string };

/** Confere o formato da chave e devolve a chave normalizada. Chave CPF precisa ser o CPF da inscrição. */
export function validatePixKey(type: PixKeyType, rawKey: string, candidateCpf: string): PixValidation {
  const key = rawKey.trim();
  switch (type) {
    case "cpf": {
      const d = onlyDigits(key);
      if (!isValidCpf(d)) return { ok: false, error: "CPF inválido." };
      if (d !== onlyDigits(candidateCpf)) {
        return { ok: false, error: "A chave CPF precisa ser o CPF da inscrição." };
      }
      return { ok: true, key: d };
    }
    case "email": {
      const e = key.toLowerCase();
      if (!isValidEmail(e) || e.length > 77) return { ok: false, error: "E-mail inválido." };
      return { ok: true, key: e };
    }
    case "celular": {
      const c = normalizeCelular(key);
      if (!c) return { ok: false, error: "Informe o celular com DDD, por exemplo (86) 99999-0000." };
      return { ok: true, key: `+${c}` };
    }
    case "aleatoria": {
      if (!UUID_RE.test(key)) {
        return { ok: false, error: "Chave aleatória inválida. Copie a chave completa do aplicativo do banco." };
      }
      return { ok: true, key: key.toLowerCase() };
    }
  }
}

export type CodeState = { expiresAt: string | Date; attempts: number; usedAt: string | Date | null };
export type CodeCheck = "ok" | "expired" | "too_many_attempts" | "used";

/** Um código vale 15 minutos, aceita no máximo 5 tentativas erradas e só pode ser usado uma vez. */
export function checkCodeUsable(state: CodeState, now: Date = new Date()): CodeCheck {
  if (state.usedAt) return "used";
  if (state.attempts >= MAX_CODE_ATTEMPTS) return "too_many_attempts";
  if (new Date(state.expiresAt).getTime() <= now.getTime()) return "expired";
  return "ok";
}

// ---------- Planilha de candidatos ----------

export const IMPORT_FIELDS = ["nome", "cpf", "matricula", "celular", "email", "cargo", "valor"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
// O código de verificação vai para o WhatsApp do cadastro; o e-mail é opcional.
export const REQUIRED_IMPORT_FIELDS: ImportField[] = ["nome", "cpf", "matricula", "celular", "valor"];

export type ImportRow = {
  cpf: string;
  matricula: string;
  nome: string;
  celular: string;
  email: string;
  cargo: string | null;
  valor_centavos: number;
};

const HEADER_ALIASES: Record<string, ImportField> = {
  nome: "nome",
  nomecompleto: "nome",
  candidato: "nome",
  nomedocandidato: "nome",
  cpf: "cpf",
  matricula: "matricula",
  numeromatricula: "matricula",
  numerodematricula: "matricula",
  numerodamatricula: "matricula",
  inscricao: "matricula",
  numeroinscricao: "matricula",
  numerodeinscricao: "matricula",
  numerodainscricao: "matricula",
  ninscricao: "matricula",
  ndeinscricao: "matricula",
  ndainscricao: "matricula",
  nmatricula: "matricula",
  ndematricula: "matricula",
  numinscricao: "matricula",
  email: "email",
  celular: "celular",
  cel: "celular",
  telefone: "celular",
  telefonecelular: "celular",
  fone: "celular",
  whatsapp: "celular",
  celularwhatsapp: "celular",
  telefonewhatsapp: "celular",
  numerocelular: "celular",
  numerodocelular: "celular",
  contato: "celular",
  cargo: "cargo",
  vaga: "cargo",
  valor: "valor",
  valorpago: "valor",
  valortaxa: "valor",
  valordataxa: "valor",
  valorinscricao: "valor",
  valordainscricao: "valor",
  taxa: "valor",
};

export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Para cada coluna do arquivo, o campo que ela representa (ou null), e os campos obrigatórios ausentes. */
export function mapHeaders(headers: string[]): { fields: (ImportField | null)[]; missing: ImportField[] } {
  const fields = headers.map((h) => HEADER_ALIASES[normalizeHeader(h)] ?? null);
  const missing = REQUIRED_IMPORT_FIELDS.filter((f) => !fields.includes(f));
  return { fields, missing };
}

function cellToString(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(value);
  return String(value).trim();
}

export type ImportRowResult = { ok: true; row: ImportRow } | { ok: false; errors: string[] };

export function parseImportRow(rec: Partial<Record<ImportField, unknown>>): ImportRowResult {
  const errors: string[] = [];
  const nome = cellToString(rec.nome).replace(/\s+/g, " ");
  if (nome.length < 3) errors.push("nome ausente");

  let cpf = onlyDigits(cellToString(rec.cpf));
  // O Excel remove zeros à esquerda de CPFs guardados como número.
  if (cpf.length >= 8 && cpf.length < 11) cpf = cpf.padStart(11, "0");
  if (!isValidCpf(cpf)) errors.push("CPF inválido");

  const matricula = cellToString(rec.matricula);
  if (matricula === "") errors.push("matrícula ausente");
  else if (matricula.length > 40) errors.push("matrícula muito longa");

  const email = cellToString(rec.email).toLowerCase();
  if (email !== "" && !isValidEmail(email)) errors.push("e-mail inválido");

  const celularRaw = cellToString(rec.celular);
  const celular = normalizeCelular(celularRaw);
  if (celularRaw === "") errors.push("celular vazio");
  else if (!celular) errors.push("celular inválido");

  const valor = parseValorToCentavos(typeof rec.valor === "number" ? rec.valor : cellToString(rec.valor));
  if (valor == null) errors.push("valor ausente ou inválido");

  const cargo = cellToString(rec.cargo);

  if (errors.length > 0 || valor == null || !celular) return { ok: false, errors };
  return {
    ok: true,
    row: { cpf, matricula, nome, celular, email, cargo: cargo === "" ? null : cargo.slice(0, 200), valor_centavos: valor },
  };
}
