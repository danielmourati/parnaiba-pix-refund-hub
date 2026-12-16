import { ORIGIN_BLOCKED_MARKER } from "./request-origin";

export type AccessErrorKind = "origin" | "server-config" | "session" | "network" | "unknown";

export type AccessErrorInfo = { kind: AccessErrorKind; explanation: string; detail: string };

/** Turns the failure of the staff access check into a cause the server owner can act on. */
export function describeAccessError(error: unknown, pageOrigin: string): AccessErrorInfo {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const detail = raw.replace(/\s+/g, " ").trim().slice(0, 240);

  if (raw.includes(ORIGIN_BLOCKED_MARKER)) {
    return {
      kind: "origin",
      explanation: `O servidor não reconhece este endereço (${pageOrigin}). Defina APP_PUBLIC_ORIGIN=${pageOrigin} no ambiente do servidor e reinicie a aplicação.`,
      detail,
    };
  }
  if (/Missing Supabase environment|SUPABASE_URL|SUPABASE_PUBLISHABLE_KEY/i.test(raw)) {
    return {
      kind: "server-config",
      explanation:
        "O servidor está sem as variáveis SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no ambiente de execução. Defina-as com os mesmos valores de VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY e reinicie a aplicação.",
      detail,
    };
  }
  if (/Unauthorized/i.test(raw)) {
    return {
      kind: "session",
      explanation:
        "O servidor não aceitou a sua sessão. Saia e entre novamente. Se continuar, confira se SUPABASE_URL do servidor é o mesmo endereço usado na tela de entrada e se o servidor tem acesso de saída à internet.",
      detail,
    };
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(raw)) {
    return {
      kind: "network",
      explanation: "A chamada não chegou ao servidor. Confira a conexão e se o proxy encaminha o caminho /_serverFn/ para a aplicação.",
      detail,
    };
  }
  return {
    kind: "unknown",
    explanation: "O servidor respondeu com um erro inesperado. Confira o registro (log) da aplicação no servidor.",
    detail,
  };
}
