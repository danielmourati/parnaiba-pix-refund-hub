import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { readServerEnv } from "@/lib/server-env";

type Client = SupabaseClient<Database>;

export async function isAdmin(supabase: Client, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  return !error && data === true;
}

export async function assertAdmin(supabase: Client, userId: string): Promise<void> {
  if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: acesso restrito à equipe");
}

/** Dá o papel de administrador a quem entrou com um e-mail convidado. */
export async function claimInvite(userId: string, email: string): Promise<boolean> {
  if (!readServerEnv("SUPABASE_SERVICE_ROLE_KEY")) {
    console.warn(
      "[admin] SUPABASE_SERVICE_ROLE_KEY ausente no servidor; reivindicação automática de convite ignorada.",
    );
    return false;
  }
  const { data: invite, error: inviteError } = await supabaseAdmin
    .from("admin_invites")
    .select("id")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  if (inviteError) {
    console.error("[admin] falha ao consultar convite de administrador", {
      message: inviteError.message,
    });
    throw new Error(`Falha ao consultar convite de administrador: ${inviteError.message}`);
  }
  if (!invite) return false;
  const { error: upsertError } = await supabaseAdmin
    .from("user_roles")
    .upsert(
      { user_id: userId, role: "admin" },
      { onConflict: "user_id,role", ignoreDuplicates: true },
    );
  if (upsertError) {
    console.error("[admin] falha ao ativar papel de administrador", {
      message: upsertError.message,
    });
    throw new Error(`Falha ao ativar papel de administrador: ${upsertError.message}`);
  }
  return true;
}

export function one<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}
