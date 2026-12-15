import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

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
  const { data: invite } = await supabaseAdmin
    .from("admin_invites")
    .select("id")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  if (!invite) return false;
  const { error } = await supabaseAdmin
    .from("user_roles")
    .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
  return !error;
}

export function one<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}
