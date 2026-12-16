import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isValidCpf, onlyDigits } from "./validation";

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateCode(): string {
  const arr = new Uint32Array(1);
  let n = 0;
  // Rejeita valores que enviesariam o resto da divisão.
  do {
    crypto.getRandomValues(arr);
    n = arr[0] ?? 0;
  } while (n >= 4_294_000_000);
  return String(n % 1_000_000).padStart(6, "0");
}

export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function hashCode(candidateId: string, code: string): Promise<string> {
  return sha256Hex(`${candidateId}:${code}`);
}

const CANDIDATE_COLUMNS =
  "id, edital, cpf, documento_rg, matricula, nome, celular, celular_secundario, cargo, status_isencao, valor_centavos";

export type CandidateRecord = {
  id: string;
  edital: string;
  cpf: string | null;
  documento_rg: string | null;
  matricula: string;
  nome: string;
  celular: string | null;
  celular_secundario: string | null;
  cargo: string | null;
  status_isencao: string | null;
  valor_centavos: number | null;
};

function sanitizeIlike(value: string): string {
  return value.replace(/[%_\\]/g, "").trim();
}

/** Busca candidatos por CPF (11 dígitos válidos), matrícula ou documento RG (texto ou dígitos), filtrando por edital quando informado. */
export async function findCandidates(query: string, edital?: string): Promise<CandidateRecord[]> {
  const raw = query.trim();
  const digits = onlyDigits(raw);
  const byId = new Map<string, CandidateRecord>();
  const addRows = (rows: CandidateRecord[] | null) => {
    for (const row of rows ?? []) byId.set(row.id, row);
  };
  const withEdital = <T extends { eq: (col: string, val: string) => T }>(q: T): T =>
    edital && edital.trim() !== "" ? q.eq("edital", edital.trim()) : q;

  // 1. Busca por CPF válido (11 dígitos)
  if (digits.length === 11 && isValidCpf(digits)) {
    const { data, error } = await withEdital(
      supabaseAdmin.from("candidates").select(CANDIDATE_COLUMNS).eq("cpf", digits),
    ).limit(10);
    if (error) throw new Error("Falha ao consultar candidato");
    addRows(data);
    if (byId.size > 0) return Array.from(byId.values());
  }

  // 2. Busca por número de inscrição (matrícula)
  const matriculaTerms = Array.from(new Set([raw, digits].filter((v) => v !== "")));
  if (matriculaTerms.length > 0) {
    const { data, error } = await withEdital(
      supabaseAdmin.from("candidates").select(CANDIDATE_COLUMNS).in("matricula", matriculaTerms),
    ).limit(10);
    if (error) throw new Error("Falha ao consultar candidato");
    addRows(data);
    if (byId.size > 0) return Array.from(byId.values());
  }

  // 3. Busca por Documento RG (texto completo ou somente dígitos)
  const cleanRaw = sanitizeIlike(raw);
  if (cleanRaw.length >= 4) {
    const { data, error } = await withEdital(
      supabaseAdmin
        .from("candidates")
        .select(CANDIDATE_COLUMNS)
        .ilike("documento_rg", `%${cleanRaw}%`),
    ).limit(10);
    if (error) throw new Error("Falha ao consultar candidato");
    addRows(data);
  }

  if (byId.size === 0 && digits.length >= 5) {
    // Permite localizar RGs formatados como "RG 1.877.935 SSP PI" quando o candidato digita "1877935".
    const digitPattern = `%${digits.split("").join("%")}%`;
    const { data, error } = await withEdital(
      supabaseAdmin
        .from("candidates")
        .select(CANDIDATE_COLUMNS)
        .ilike("documento_rg", digitPattern),
    ).limit(20);
    if (error) throw new Error("Falha ao consultar candidato");
    const exactDigits = (data ?? []).filter((row) => {
      const rgDigits = onlyDigits(row.documento_rg ?? "");
      return rgDigits === digits || rgDigits.includes(digits);
    });
    addRows(exactDigits);
  }

  return Array.from(byId.values());
}

/** Busca um único candidato (por CPF, matrícula ou RG, opcionalmente restringindo pelo edital). */
export async function findCandidate(
  query: string,
  edital?: string,
): Promise<CandidateRecord | null> {
  const matches = await findCandidates(query, edital);
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

export async function findRequest(candidateId: string) {
  const { data, error } = await supabaseAdmin
    .from("refund_requests")
    .select("id, protocolo, status, pix_key_type, pix_key, paid_at, requested_at")
    .eq("candidate_id", candidateId)
    .maybeSingle();
  if (error) throw new Error("Falha ao consultar pedido");
  return data;
}

export { supabaseAdmin };
