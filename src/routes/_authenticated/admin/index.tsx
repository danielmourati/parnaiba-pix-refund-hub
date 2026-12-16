import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { exportRequests, getStats, listRequests, markPaid } from "@/lib/refund/admin.functions";
import { downloadBlob, toCsv } from "@/lib/refund/parse-file";
import {
  PIX_KEY_LABELS,
  formatBRL,
  formatCelular,
  formatCpf,
  formatDateBR,
  formatOptionalBRL,
  type PixKeyType,
} from "@/lib/refund/validation";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: Pedidos,
});

type StatusFilter = "todos" | "solicitado" | "pago";

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function pixLabel(t: string) {
  return PIX_KEY_LABELS[t as PixKeyType] ?? t;
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}

function Pedidos() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("todos");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [payOpen, setPayOpen] = useState(false);
  const [paidAt, setPaidAt] = useState(todayISO);
  const [exporting, setExporting] = useState(false);

  const statsFn = useServerFn(getStats);
  const listFn = useServerFn(listRequests);
  const exportFn = useServerFn(exportRequests);
  const markPaidFn = useServerFn(markPaid);

  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: () => statsFn() });
  const list = useQuery({
    queryKey: ["admin-requests", status, search, page],
    queryFn: () => listFn({ data: { status, search, page } }),
    placeholderData: (prev) => prev,
  });

  const pay = useMutation({
    mutationFn: () => markPaidFn({ data: { ids: [...selected], paidAt } }),
    onSuccess: async (res) => {
      setPayOpen(false);
      setSelected(new Set());
      toast.success(`${res.updated} pedido(s) marcado(s) como pago.`, {
        description:
          res.messagesSent < res.updated
            ? "O aviso por WhatsApp ainda não está disponível; os candidatos veem o pagamento ao consultar."
            : "Os candidatos foram avisados por WhatsApp.",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-stats"] }),
      ]);
    },
    onError: () => toast.error("Não foi possível marcar como pago."),
  });

  async function onExport() {
    setExporting(true);
    try {
      const { rows } = await exportFn({ data: { status, search } });
      if (rows.length === 0) {
        toast.info("Nenhum pedido para baixar com este filtro.");
        return;
      }
      const csv = toCsv([
        [
          "Protocolo",
          "Edital",
          "Matrícula",
          "Nome",
          "Documento RG",
          "CPF",
          "Celular",
          "Status isenção",
          "Valor",
          "Tipo de chave",
          "Chave PIX",
          "Situação",
          "Data do pedido",
          "Data do pagamento",
        ],
        ...rows.map((r) => [
          r.protocolo,
          r.edital,
          r.matricula,
          r.nome,
          r.documentoRg ?? "",
          r.cpf ? formatCpf(r.cpf) : "",
          r.celular ? formatCelular(r.celular) : "",
          r.statusIsencao ?? "",
          r.valorCentavos != null ? (r.valorCentavos / 100).toFixed(2).replace(".", ",") : "",
          pixLabel(r.pixKeyType),
          r.pixKey,
          r.status === "pago" ? "Pago" : "Solicitado",
          formatDateBR(r.requestedAt),
          r.paidAt ? formatDateBR(r.paidAt) : "",
        ]),
      ]);
      downloadBlob(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
        `pedidos-reembolso-${todayISO()}.csv`,
      );
    } catch {
      toast.error("Não foi possível gerar a planilha.");
    } finally {
      setExporting(false);
    }
  }

  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const pageSize = list.data?.pageSize ?? 50;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const selectable = rows.filter((r) => r.status === "solicitado");
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.id));

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const s = stats.data;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Pedidos de reembolso</h1>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Candidatos aptos"
          value={s ? String(s.candidatos) : "—"}
          sub={s ? formatBRL(s.candidatosValor) : ""}
        />
        <Stat
          label="Pedidos a pagar"
          value={s ? String(s.pedidos) : "—"}
          sub={s ? formatBRL(s.pedidosValor) : ""}
        />
        <Stat
          label="Pagos"
          value={s ? String(s.pagos) : "—"}
          sub={s ? formatBRL(s.pagosValor) : ""}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <Input
            aria-label="Buscar por nome, CPF, RG, matrícula ou edital"
            placeholder="Buscar por nome, CPF, RG, matrícula ou edital"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="min-w-48"
          />
          <Button type="submit" variant="secondary">
            <Search /> Buscar
          </Button>
        </form>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v as StatusFilter);
            setPage(1);
            setSelected(new Set());
          }}
        >
          <SelectTrigger className="w-44" aria-label="Situação">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as situações</SelectItem>
            <SelectItem value="solicitado">A pagar</SelectItem>
            <SelectItem value="pago">Pagos</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={onExport} disabled={exporting}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />} Baixar planilha
        </Button>
        <Button disabled={selected.size === 0} onClick={() => setPayOpen(true)}>
          Marcar como pago{selected.size > 0 ? ` (${selected.size})` : ""}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Selecionar todos a pagar desta página"
                  checked={allSelected}
                  disabled={selectable.length === 0}
                  onCheckedChange={(v) =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      for (const r of selectable) {
                        if (v === true) next.add(r.id);
                        else next.delete(r.id);
                      }
                      return next;
                    })
                  }
                />
              </TableHead>
              <TableHead>Protocolo</TableHead>
              <TableHead>Candidato</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Chave PIX</TableHead>
              <TableHead>Pedido em</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Carregando…
                </TableCell>
              </TableRow>
            ) : list.isError ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-destructive">
                  Não foi possível carregar os pedidos.
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Nenhum pedido encontrado.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Selecionar ${r.protocolo}`}
                      checked={selected.has(r.id)}
                      disabled={r.status !== "solicitado"}
                      onCheckedChange={(v) => toggle(r.id, v === true)}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.protocolo}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.nome}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.edital ? `${r.edital} · ` : ""}mat. {r.matricula}
                      {r.cpf ? ` · ${formatCpf(r.cpf)}` : ""}
                      {r.documentoRg ? ` · ${r.documentoRg}` : ""}
                      {r.statusIsencao ? ` · Isenção: ${r.statusIsencao}` : ""}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatOptionalBRL(r.valorCentavos)}
                  </TableCell>
                  <TableCell>
                    <div className="text-xs text-muted-foreground">{pixLabel(r.pixKeyType)}</div>
                    <div className="font-mono text-xs break-all">{r.pixKey}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateBR(r.requestedAt)}</TableCell>
                  <TableCell>
                    {r.status === "pago" ? (
                      <Badge className="bg-success text-success-foreground hover:bg-success">
                        Pago {r.paidAt ? formatDateBR(r.paidAt) : ""}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">A pagar</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{total} pedido(s)</span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Anterior
          </Button>
          <span>
            Página {page} de {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima
          </Button>
        </div>
      </div>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Marcar como pago</DialogTitle>
            <DialogDescription>
              {selected.size} pedido(s) selecionado(s). Depois de marcado, o candidato não pode mais
              alterar a chave PIX.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="paid-at">Data do pagamento</Label>
            <Input
              id="paid-at"
              type="date"
              value={paidAt}
              max={todayISO()}
              onChange={(e) => setPaidAt(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={pay.isPending || paidAt === ""} onClick={() => pay.mutate()}>
              {pay.isPending && <Loader2 className="animate-spin" />} Confirmar pagamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
