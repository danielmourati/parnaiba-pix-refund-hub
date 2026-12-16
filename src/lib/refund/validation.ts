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

export function maskRg(rg: string | null): string {
  const raw = (rg ?? "").trim();
  if (raw === "") return "não informado";
  const digits = onlyDigits(raw);
  if (digits.length < 4) return "***";
  return `${digits.slice(0, 2)}***${digits.slice(-2)}`;
}

export function maskCpf(cpf: string | null): string | null {
  const d = onlyDigits(cpf ?? "");
  if (d.length !== 11) return null;
  return `${d.slice(0, 3)}.***.***-${d.slice(9)}`;
}

export function formatBRL(centavos: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    centavos / 100,
  );
}

export function formatOptionalBRL(centavos: number | null | undefined): string {
  return centavos == null ? "A confirmar" : formatBRL(centavos);
}

/** Verdadeiro quando o status de isenção da taxa é ISENTO/ISENTA ou DEFERIDO/DEFERIDA (não há taxa paga a devolver). */
export function isIsencaoDeferida(statusIsencao: string | null | undefined): boolean {
  if (!statusIsencao) return false;
  const normalized = statusIsencao
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
  return /^(ISENT[OA]|DEFERID[OA])\b/.test(normalized);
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

/** Aceita vazio (-> null), 0, 85, "85,00", "R$ 1.085,50". */
export function parseOptionalValorToCentavos(
  value: unknown,
): { ok: true; centavos: number | null } | { ok: false } {
  if (value == null) return { ok: true, centavos: null };
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0
      ? { ok: true, centavos: Math.round(value * 100) }
      : { ok: false };
  }
  if (typeof value !== "string") return { ok: false };
  let s = value.replace(/[R$\s]/g, "");
  if (s === "") return { ok: true, centavos: null };
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false };
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? { ok: true, centavos: Math.round(n * 100) } : { ok: false };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

export type PixValidation = { ok: true; key: string } | { ok: false; error: string };

/** Confere o formato da chave e devolve a chave normalizada. Chave CPF precisa ser o CPF da inscrição quando cadastrado. */
export function validatePixKey(
  type: PixKeyType,
  rawKey: string,
  candidateCpf: string | null,
): PixValidation {
  const key = rawKey.trim();
  switch (type) {
    case "cpf": {
      const d = onlyDigits(key);
      if (!isValidCpf(d)) return { ok: false, error: "CPF inválido." };
      const expected = candidateCpf ? onlyDigits(candidateCpf) : "";
      if (expected !== "" && d !== expected) {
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
      if (!c)
        return { ok: false, error: "Informe o celular com DDD, por exemplo (86) 99999-0000." };
      return { ok: true, key: `+${c}` };
    }
    case "aleatoria": {
      if (!UUID_RE.test(key)) {
        return {
          ok: false,
          error: "Chave aleatória inválida. Copie a chave completa do aplicativo do banco.",
        };
      }
      return { ok: true, key: key.toLowerCase() };
    }
  }
}

export type CodeState = {
  expiresAt: string | Date;
  attempts: number;
  usedAt: string | Date | null;
};
export type CodeCheck = "ok" | "expired" | "too_many_attempts" | "used";

/** Um código vale 15 minutos, aceita no máximo 5 tentativas erradas e só pode ser usado uma vez. */
export function checkCodeUsable(state: CodeState, now: Date = new Date()): CodeCheck {
  if (state.usedAt) return "used";
  if (state.attempts >= MAX_CODE_ATTEMPTS) return "too_many_attempts";
  if (new Date(state.expiresAt).getTime() <= now.getTime()) return "expired";
  return "ok";
}

// ---------- Planilha de candidatos ----------

export const IMPORT_FIELDS = [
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
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
// Chave única composta: (edital, matricula). CPF, documento_rg, celular, e-mail e valor podem ser opcionais.
export const REQUIRED_IMPORT_FIELDS: ImportField[] = ["edital", "matricula", "nome"];

export type ImportRow = {
  edital: string;
  matricula: string;
  nome: string;
  documento_rg: string | null;
  cpf: string | null;
  celular: string | null;
  celular_secundario: string | null;
  email: string;
  cargo: string | null;
  status_isencao: string | null;
  valor_centavos: number | null;
  valor: number | null;
};

const HEADER_ALIASES: Record<string, ImportField> = {
  edital: "edital",
  seletivo: "edital",
  concurso: "edital",
  nome: "nome",
  nomecompleto: "nome",
  candidato: "nome",
  nomedocandidato: "nome",
  documentorg: "documento_rg",
  rg: "documento_rg",
  documento: "documento_rg",
  docrg: "documento_rg",
  identidade: "documento_rg",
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
  celularsecundario: "celular_secundario",
  telefonesecundario: "celular_secundario",
  celular2: "celular_secundario",
  telefone2: "celular_secundario",
  whatsapp2: "celular_secundario",
  cargo: "cargo",
  vaga: "cargo",
  statusisencao: "status_isencao",
  isencao: "status_isencao",
  situacaoisencao: "status_isencao",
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
export function mapHeaders(headers: string[]): {
  fields: (ImportField | null)[];
  missing: ImportField[];
} {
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

  const edital = cellToString(rec.edital).replace(/\s+/g, " ");
  if (edital === "") errors.push("edital ausente");
  else if (edital.length > 100) errors.push("edital muito longo");

  const matricula = cellToString(rec.matricula);
  if (matricula === "") errors.push("matrícula ausente");
  else if (matricula.length > 40) errors.push("matrícula muito longa");

  const nome = cellToString(rec.nome).replace(/\s+/g, " ");
  if (nome.length < 3) errors.push("nome ausente");

  const documentoRgRaw = cellToString(rec.documento_rg).replace(/\s+/g, " ");
  const documento_rg = documentoRgRaw === "" ? null : documentoRgRaw.slice(0, 120);

  const cpfRaw = cellToString(rec.cpf);
  let cpf: string | null = null;
  if (cpfRaw !== "") {
    let d = onlyDigits(cpfRaw);
    // O Excel remove zeros à esquerda de CPFs guardados como número.
    if (d.length >= 8 && d.length < 11) d = d.padStart(11, "0");
    if (!isValidCpf(d)) errors.push("CPF inválido");
    else cpf = d;
  }

  const email = cellToString(rec.email).toLowerCase();
  if (email !== "" && !isValidEmail(email)) errors.push("e-mail inválido");

  const celularRaw = cellToString(rec.celular);
  const celularSecRaw = cellToString(rec.celular_secundario);
  const celularNorm = normalizeCelular(celularRaw);
  const celularSecNorm = normalizeCelular(celularSecRaw);
  // Se o telefone principal for fixo ou malformado, usa o secundário quando este for um WhatsApp válido.
  const celular = celularNorm ?? celularSecNorm;
  const celular_secundario =
    celularSecRaw === "" ? null : (celularSecNorm ?? celularSecRaw.slice(0, 40));

  const valorParsed = parseOptionalValorToCentavos(
    typeof rec.valor === "number" ? rec.valor : cellToString(rec.valor),
  );
  if (!valorParsed.ok) errors.push("valor inválido");

  const cargoRaw = cellToString(rec.cargo);
  const cargo = cargoRaw === "" ? null : cargoRaw.slice(0, 200);

  const statusIsencaoRaw = cellToString(rec.status_isencao).replace(/\s+/g, " ");
  const status_isencao = statusIsencaoRaw === "" ? null : statusIsencaoRaw.slice(0, 100);

  if (errors.length > 0 || !valorParsed.ok) return { ok: false, errors };
  const valor_centavos = valorParsed.centavos;
  const valor = valor_centavos == null ? null : Number((valor_centavos / 100).toFixed(2));
  return {
    ok: true,
    row: {
      edital,
      matricula,
      nome: nome.slice(0, 200),
      documento_rg,
      cpf,
      celular,
      celular_secundario,
      email,
      cargo,
      status_isencao,
      valor_centavos,
      valor,
    },
  };
}
