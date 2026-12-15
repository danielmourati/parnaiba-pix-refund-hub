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

const CANDIDATE_COLUMNS = "id, cpf, matricula, nome, celular, cargo, valor_centavos";

/** Busca por CPF (11 dígitos válidos) ou por número de matrícula. */
export async function findCandidate(query: string) {
  const raw = query.trim();
  const digits = onlyDigits(raw);
  if (digits.length === 11 && isValidCpf(digits)) {
    const { data, error } = await supabaseAdmin
      .from("candidates")
      .select(CANDIDATE_COLUMNS)
      .eq("cpf", digits)
      .maybeSingle();
    if (error) throw new Error("Falha ao consultar candidato");
    if (data) return data;
  }
  for (const m of new Set([raw, digits].filter((v) => v !== ""))) {
    const { data, error } = await supabaseAdmin
      .from("candidates")
      .select(CANDIDATE_COLUMNS)
      .eq("matricula", m)
      .maybeSingle();
    if (error) throw new Error("Falha ao consultar candidato");
    if (data) return data;
  }
  return null;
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
