import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, claimInvite, isAdmin, one } from "./admin.server";
import { sendRefundMessage } from "./refund-message.server";
import { isIsencaoDeferida, isValidCpf, isValidEmail, maskPixKey } from "./validation";

const PAGE_SIZE = 50;
const REQUEST_SELECT =
  "id, protocolo, status, pix_key_type, pix_key, requested_at, paid_at, candidates!inner(edital, nome, cpf, documento_rg, matricula, celular, status_isencao, valor_centavos)";

export type AdminRequestRow = {
  id: string;
  protocolo: string;
  status: string;
  pixKeyType: string;
  pixKey: string;
  requestedAt: string;
  paidAt: string | null;
  edital: string;
  nome: string;
  cpf: string | null;
  documentoRg: string | null;
  matricula: string;
  celular: string | null;
  statusIsencao: string | null;
  isExempt: boolean;
  valorCentavos: number | null;
};

type RawCandidate = {
  edital: string;
  nome: string;
  cpf: string | null;
  documento_rg: string | null;
  matricula: string;
  celular: string | null;
  status_isencao: string | null;
  valor_centavos: number | null;
};
type RawRequest = {
  id: string;
  protocolo: string;
  status: string;
  pix_key_type: string;
  pix_key: string;
  requested_at: string;
  paid_at: string | null;
  candidates: RawCandidate | RawCandidate[] | null;
};

function toRow(r: RawRequest): AdminRequestRow {
  const c = one(r.candidates);
  return {
    id: r.id,
    protocolo: r.protocolo,
    status: r.status,
    pixKeyType: r.pix_key_type,
    pixKey: r.pix_key,
    requestedAt: r.requested_at,
    paidAt: r.paid_at,
    edital: c?.edital ?? "",
    nome: c?.nome ?? "",
    cpf: c?.cpf ?? null,
    documentoRg: c?.documento_rg ?? null,
    matricula: c?.matricula ?? "",
    celular: c?.celular ?? null,
    statusIsencao: c?.status_isencao ?? null,
    isExempt: isIsencaoDeferida(c?.status_isencao),
    valorCentavos: c?.valor_centavos ?? null,
  };
}

const filterSchema = z.object({
  status: z.enum(["todos", "solicitado", "pago"]).default("todos"),
  search: z.string().trim().max(60).default(""),
});

function cleanSearch(s: string): string {
  return s.replace(/[,()%*\\"']/g, " ").trim();
}

export const getAdminStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const rawEmail = (context.claims as Record<string, unknown>)["email"];
    const email = typeof rawEmail === "string" ? rawEmail : "";
    let admin = await isAdmin(context.supabase, context.userId);
    if (!admin && email !== "") admin = await claimInvite(context.userId, email);
    return { isAdmin: admin, email };
  });

export const getStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase.rpc("refund_stats");
    if (error) throw new Error("Falha ao carregar os totais");
    const s = one(data);
    return {
      candidatos: Number(s?.candidatos ?? 0),
      candidatosValor: Number(s?.candidatos_valor ?? 0),
      pedidos: Number(s?.pedidos ?? 0),
      pedidosValor: Number(s?.pedidos_valor ?? 0),
      pagos: Number(s?.pagos ?? 0),
      pagosValor: Number(s?.pagos_valor ?? 0),
    };
  });

export const listRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    filterSchema.extend({ page: z.number().int().min(1).max(10_000).default(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    let q = context.supabase.from("refund_requests").select(REQUEST_SELECT, { count: "exact" });
    if (data.status !== "todos") q = q.eq("status", data.status);
    const term = cleanSearch(data.search);
    if (term !== "") {
      q = q.or(
        `nome.ilike.%${term}%,cpf.ilike.%${term}%,matricula.ilike.%${term}%,documento_rg.ilike.%${term}%,edital.ilike.%${term}%`,
        { referencedTable: "candidates" },
      );
    }
    const from = (data.page - 1) * PAGE_SIZE;
    const {
      data: rows,
      count,
      error,
    } = await q
      .order("requested_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error("Falha ao carregar os pedidos");
    return { rows: (rows as RawRequest[]).map(toRow), total: count ?? 0, pageSize: PAGE_SIZE };
  });

export const exportRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => filterSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const term = cleanSearch(data.search);
    const all: AdminRequestRow[] = [];
    const step = 500;
    for (let from = 0; from < 200_000; from += step) {
      let q = context.supabase.from("refund_requests").select(REQUEST_SELECT);
      if (data.status !== "todos") q = q.eq("status", data.status);
      if (term !== "") {
        q = q.or(
          `nome.ilike.%${term}%,cpf.ilike.%${term}%,matricula.ilike.%${term}%,documento_rg.ilike.%${term}%,edital.ilike.%${term}%`,
          { referencedTable: "candidates" },
        );
      }
      const { data: rows, error } = await q
        .order("requested_at")
        .order("id")
        .range(from, from + step - 1);
      if (error) throw new Error("Falha ao exportar os pedidos");
      const page = rows as RawRequest[];
      all.push(...page.map(toRow));
      if (page.length === 0) break;
      if (page.length < step) {
        // Uma página curta pode ser o limite do servidor; confirma com a próxima leitura.
        from = from - step + page.length;
      }
    }
    return { rows: all };
  });

export const markPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ids: z.array(z.string().uuid()).min(1).max(500),
        paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: rows, error } = await context.supabase
      .from("refund_requests")
      .update({
        status: "pago",
        paid_at: data.paidAt,
        paid_by: context.userId,
        updated_at: new Date().toISOString(),
      })
      .in("id", data.ids)
      .eq("status", "solicitado")
      .select(REQUEST_SELECT);
    if (error) throw new Error("Falha ao marcar como pago");
    const updated = (rows as RawRequest[]).map(toRow);
    let messagesSent = 0;
    for (const r of updated) {
      try {
        const res = await sendRefundMessage({
          kind: "pagamento",
          to: r.celular,
          nome: r.nome,
          protocolo: r.protocolo,
          pixMasked: maskPixKey(r.pixKey),
          valorCentavos: r.valorCentavos,
          paidAt: data.paidAt,
        });
        if (res.sent) messagesSent++;
      } catch (e) {
        console.error("[refund] falha ao enviar aviso de pagamento", e);
      }
    }
    return { updated: updated.length, messagesSent };
  });

// ---------- Planilha ----------

const rowSchema = z.object({
  edital: z.string().trim().min(1).max(100),
  matricula: z.string().trim().min(1).max(40),
  nome: z.string().trim().min(3).max(200),
  documento_rg: z.string().max(120).nullable(),
  cpf: z
    .string()
    .regex(/^\d{11}$/)
    .refine(isValidCpf)
    .nullable(),
  celular: z
    .string()
    .regex(/^55\d{11}$/)
    .nullable(),
  celular_secundario: z.string().max(40).nullable(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || isValidEmail(v)),
  cargo: z.string().max(200).nullable(),
  status_isencao: z.string().max(100).nullable(),
  valor_centavos: z.number().int().min(0).max(100_000_000).nullable(),
  valor: z.number().min(0).max(1_000_000).nullable(),
});

export const startImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fileName: z.string().trim().min(1).max(200),
        totalRows: z.number().int().min(0).max(1_000_000),
        rejected: z.number().int().min(0).max(1_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: row, error } = await context.supabase
      .from("imports")
      .insert({
        file_name: data.fileName,
        total_rows: data.totalRows,
        rejected: data.rejected,
        uploaded_by: context.userId,
      })
      .select("id")
      .single();
    if (error || !row) throw new Error("Falha ao registrar o envio");
    return { importId: row.id };
  });

export const importChunk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ importId: z.string().uuid(), rows: z.array(rowSchema).min(1).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const editais = [...new Set(data.rows.map((r) => r.edital))];
    const matriculas = [...new Set(data.rows.map((r) => r.matricula))];
    const { data: existing, error: exErr } = await context.supabase
      .from("candidates")
      .select("edital, matricula")
      .in("edital", editais)
      .in("matricula", matriculas);
    if (exErr) throw new Error("Falha ao conferir candidatos existentes");
    const existingKeys = new Set(existing.map((e) => `${e.edital}\0${e.matricula}`));
    const updated = data.rows.filter((r) => existingKeys.has(`${r.edital}\0${r.matricula}`)).length;
    const now = new Date().toISOString();
    const { error } = await context.supabase.from("candidates").upsert(
      data.rows.map((r) => ({ ...r, import_id: data.importId, updated_at: now })),
      { onConflict: "edital,matricula" },
    );
    if (error) {
      const dup = error.code === "23505";
      return {
        ok: false as const,
        error: dup
          ? "Há inscrição (edital + matrícula) duplicada neste lote. Corrija a planilha e envie de novo."
          : "Não foi possível gravar este lote.",
      };
    }
    const inserted = data.rows.length - updated;
    const { data: imp } = await context.supabase
      .from("imports")
      .select("inserted, updated")
      .eq("id", data.importId)
      .single();
    await context.supabase
      .from("imports")
      .update({ inserted: (imp?.inserted ?? 0) + inserted, updated: (imp?.updated ?? 0) + updated })
      .eq("id", data.importId);
    return { ok: true as const, inserted, updated };
  });

export const listImports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("imports")
      .select("id, file_name, total_rows, inserted, updated, rejected, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw new Error("Falha ao carregar o histórico");
    return { imports: data };
  });

// ---------- Lista de candidatos ----------

export type AdminCandidateRow = {
  id: string;
  edital: string;
  matricula: string;
  nome: string;
  documentoRg: string | null;
  cpf: string | null;
  celular: string | null;
  cargo: string | null;
  statusIsencao: string | null;
  isExempt: boolean;
  valorCentavos: number | null;
  refundStatus: "sem_pedido" | "solicitado" | "pago";
  protocolo: string | null;
  requestedAt: string | null;
  paidAt: string | null;
};

type RawCandidateRefund = {
  protocolo: string;
  status: string;
  requested_at: string;
  paid_at: string | null;
};

type RawCandidateRow = {
  id: string;
  edital: string;
  matricula: string;
  nome: string;
  documento_rg: string | null;
  cpf: string | null;
  celular: string | null;
  cargo: string | null;
  status_isencao: string | null;
  valor_centavos: number | null;
  refund_requests: RawCandidateRefund | RawCandidateRefund[] | null;
};

const CANDIDATE_LIST_BASE =
  "id, edital, matricula, nome, documento_rg, cpf, celular, cargo, status_isencao, valor_centavos";

function toCandidateRow(c: RawCandidateRow): AdminCandidateRow {
  const req = one(c.refund_requests);
  const refundStatus: AdminCandidateRow["refundStatus"] = !req
    ? "sem_pedido"
    : req.status === "pago"
      ? "pago"
      : "solicitado";
  return {
    id: c.id,
    edital: c.edital,
    matricula: c.matricula,
    nome: c.nome,
    documentoRg: c.documento_rg,
    cpf: c.cpf,
    celular: c.celular,
    cargo: c.cargo,
    statusIsencao: c.status_isencao,
    isExempt: isIsencaoDeferida(c.status_isencao),
    valorCentavos: c.valor_centavos,
    refundStatus,
    protocolo: req?.protocolo ?? null,
    requestedAt: req?.requested_at ?? null,
    paidAt: req?.paid_at ?? null,
  };
}

const candidateFilterSchema = z.object({
  grupo: z.enum(["todos", "seduc", "sedesc"]).default("todos"),
  reembolso: z.enum(["todos", "solicitado", "pago", "sem_pedido", "isento"]).default("todos"),
  isencao: z.string().trim().max(60).default("todos"),
  search: z.string().trim().max(80).default(""),
  page: z.number().int().min(1).max(10_000).default(1),
});

export const listCandidates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => candidateFilterSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const join =
      data.reembolso === "solicitado" || data.reembolso === "pago"
        ? "refund_requests!inner(protocolo, status, requested_at, paid_at)"
        : "refund_requests(protocolo, status, requested_at, paid_at)";

    let q = context.supabase
      .from("candidates")
      .select(`${CANDIDATE_LIST_BASE}, ${join}`, { count: "exact" });

    if (data.grupo === "seduc") q = q.ilike("edital", "%SEDUC%");
    else if (data.grupo === "sedesc") q = q.ilike("edital", "%SEDESC%");

    if (data.reembolso === "solicitado" || data.reembolso === "pago") {
      q = q.eq("refund_requests.status", data.reembolso);
    } else if (data.reembolso === "sem_pedido") {
      q = q.is("refund_requests", null);
    } else if (data.reembolso === "isento") {
      q = q.or("status_isencao.ilike.ISENT%,status_isencao.ilike.DEFERID%");
    }

    if (data.isencao !== "todos" && data.isencao !== "") {
      q = q.eq("status_isencao", data.isencao);
    }

    const term = cleanSearch(data.search);
    if (term !== "") {
      q = q.or(
        `nome.ilike.%${term}%,cpf.ilike.%${term}%,matricula.ilike.%${term}%,documento_rg.ilike.%${term}%,cargo.ilike.%${term}%`,
      );
    }

    const from = (data.page - 1) * PAGE_SIZE;
    const [listRes, totalRes, seducRes, sedescRes, solRes, paidRes, exemptRes] = await Promise.all([
      q
        .order("edital", { ascending: true })
        .order("nome", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1),
      context.supabase.from("candidates").select("id", { count: "exact", head: true }),
      context.supabase
        .from("candidates")
        .select("id", { count: "exact", head: true })
        .ilike("edital", "%SEDUC%"),
      context.supabase
        .from("candidates")
        .select("id", { count: "exact", head: true })
        .ilike("edital", "%SEDESC%"),
      context.supabase
        .from("refund_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "solicitado"),
      context.supabase
        .from("refund_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pago"),
      context.supabase
        .from("candidates")
        .select("id", { count: "exact", head: true })
        .or("status_isencao.ilike.ISENT%,status_isencao.ilike.DEFERID%"),
    ]);

    if (listRes.error) throw new Error("Falha ao carregar os candidatos");
    const rows = (listRes.data as unknown as RawCandidateRow[]).map(toCandidateRow);
    return {
      rows,
      total: listRes.count ?? 0,
      pageSize: PAGE_SIZE,
      counts: {
        todos: totalRes.count ?? 0,
        seduc: seducRes.count ?? 0,
        sedesc: sedescRes.count ?? 0,
        solicitados: solRes.count ?? 0,
        pagos: paidRes.count ?? 0,
        isentos: exemptRes.count ?? 0,
      },
    };
  });

// ---------- Equipe ----------

export const listInvites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("admin_invites")
      .select("id, email, created_at")
      .order("created_at");
    if (error) throw new Error("Falha ao carregar a equipe");
    return { invites: data };
  });

export const addInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ email: z.string().trim().toLowerCase().refine(isValidEmail) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase
      .from("admin_invites")
      .insert({ email: data.email, invited_by: context.userId });
    if (error && error.code !== "23505") throw new Error("Falha ao convidar");
    return { ok: true };
  });

export const removeInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("admin_invites").delete().eq("id", data.id);
    if (error) throw new Error("Falha ao remover o convite");
    return { ok: true };
  });
