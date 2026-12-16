import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Ban,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  importChunk,
  listCandidates,
  listImports,
  startImport,
  type AdminCandidateRow,
} from "@/lib/refund/admin.functions";
import {
  TEMPLATE_CSV,
  downloadBlob,
  parseCandidatesFile,
  type ParsedFile,
} from "@/lib/refund/parse-file";
import { formatCelular, formatCpf, formatDateBR, formatOptionalBRL } from "@/lib/refund/validation";

export const Route = createFileRoute("/_authenticated/admin/candidatos")({
  component: Candidatos,
});

const CHUNK = 300;

type GrupoFilter = "todos" | "seduc" | "sedesc";
type ReembolsoFilter = "todos" | "solicitado" | "pago" | "sem_pedido" | "isento";

function groupBadgeLabel(edital: string): "SEDUC" | "SEDESC" | null {
  const upper = edital.toUpperCase();
  if (upper.includes("SEDUC")) return "SEDUC";
  if (upper.includes("SEDESC")) return "SEDESC";
  return null;
}

function RefundBadge({ row }: { row: AdminCandidateRow }) {
  if (row.isExempt) {
    return (
      <Badge
        variant="secondary"
        className="border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        <Ban className="mr-1 h-3 w-3" />
        Isento / Sem direito a reembolso
      </Badge>
    );
  }
  if (row.refundStatus === "pago") {
    return (
      <div className="space-y-1">
        <Badge className="bg-success text-success-foreground hover:bg-success">
          <CheckCircle2 className="mr-1 h-3 w-3" />
          Pago {row.paidAt ? formatDateBR(row.paidAt) : ""}
        </Badge>
        {row.protocolo && (
          <div className="font-mono text-[11px] text-muted-foreground">{row.protocolo}</div>
        )}
      </div>
    );
  }
  if (row.refundStatus === "solicitado") {
    return (
      <div className="space-y-1">
        <Badge className="border border-amber-500/40 bg-warning-soft text-foreground hover:bg-warning-soft">
          <Clock className="mr-1 h-3 w-3" />
          Reembolso solicitado
        </Badge>
        {row.protocolo && (
          <div className="font-mono text-[11px] text-muted-foreground">{row.protocolo}</div>
        )}
      </div>
    );
  }
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      Sem pedido
    </Badge>
  );
}

function Candidatos() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [grupo, setGrupo] = useState<GrupoFilter>("todos");
  const [reembolso, setReembolso] = useState<ReembolsoFilter>("todos");
  const [isencao, setIsencao] = useState<string>("todos");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const startFn = useServerFn(startImport);
  const chunkFn = useServerFn(importChunk);
  const importsFn = useServerFn(listImports);
  const listCandidatesFn = useServerFn(listCandidates);

  const history = useQuery({ queryKey: ["admin-imports"], queryFn: () => importsFn() });
  const candidates = useQuery({
    queryKey: ["admin-candidates", grupo, reembolso, isencao, search, page],
    queryFn: () => listCandidatesFn({ data: { grupo, reembolso, isencao, search, page } }),
    placeholderData: (prev) => prev,
  });

  const total = candidates.data?.total ?? 0;
  const pageSize = candidates.data?.pageSize ?? 50;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const counts = candidates.data?.counts;

  const groupedRows = useMemo(() => {
    const rows = candidates.data?.rows ?? [];
    const groups: { edital: string; items: AdminCandidateRow[] }[] = [];
    for (const r of rows) {
      const label = r.edital || "Sem edital";
      const last = groups.at(-1);
      if (last && last.edital === label) last.items.push(r);
      else groups.push({ edital: label, items: [r] });
    }
    return groups;
  }, [candidates.data?.rows]);

  const hasFilters =
    grupo !== "todos" || reembolso !== "todos" || isencao !== "todos" || search !== "";

  function clearFilters() {
    setGrupo("todos");
    setReembolso("todos");
    setIsencao("todos");
    setSearchInput("");
    setSearch("");
    setPage(1);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setParsed(null);
    setReading(true);
    try {
      setParsed(await parseCandidatesFile(file));
    } catch {
      setError("Não foi possível ler o arquivo. Envie uma planilha .xlsx ou .csv.");
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onImport() {
    if (!parsed || parsed.valid.length === 0) return;
    setError(null);
    setProgress(0);
    let inserted = 0;
    let updated = 0;
    try {
      const { importId } = await startFn({
        data: {
          fileName: parsed.fileName,
          totalRows: parsed.totalRows,
          rejected: parsed.rejected.length,
        },
      });
      for (let i = 0; i < parsed.valid.length; i += CHUNK) {
        const res = await chunkFn({ data: { importId, rows: parsed.valid.slice(i, i + CHUNK) } });
        if (!res.ok) {
          setError(`${res.error} (linhas gravadas até aqui: ${inserted + updated})`);
          return;
        }
        inserted += res.inserted;
        updated += res.updated;
        setProgress(
          Math.round((Math.min(i + CHUNK, parsed.valid.length) / parsed.valid.length) * 100),
        );
      }
      toast.success(`Planilha gravada: ${inserted} novo(s), ${updated} atualizado(s).`);
      setParsed(null);
    } catch {
      setError(
        "O envio foi interrompido. Envie a planilha novamente; quem já foi gravado será apenas atualizado.",
      );
    } finally {
      setProgress(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-imports"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-stats"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-candidates"] }),
      ]);
    }
  }

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Candidatos da base</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Visualize todos os inscritos agrupados por SEDUC e SEDESC e acompanhe quem já
              solicitou reembolso.
            </p>
          </div>
          {counts && (
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="secondary">SEDUC: {counts.seduc}</Badge>
              <Badge variant="secondary">SEDESC: {counts.sedesc}</Badge>
              <Badge className="border border-amber-500/40 bg-warning-soft text-foreground hover:bg-warning-soft">
                Solicitados: {counts.solicitados}
              </Badge>
              <Badge className="bg-success text-success-foreground hover:bg-success">
                Pagos: {counts.pagos}
              </Badge>
              <Badge variant="outline" className="text-muted-foreground">
                Isentos: {counts.isentos}
              </Badge>
            </div>
          )}
        </div>

        <Tabs
          value={grupo}
          onValueChange={(v) => {
            setGrupo(v as GrupoFilter);
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="todos">Todos ({counts ? counts.todos : "—"})</TabsTrigger>
            <TabsTrigger value="seduc">SEDUC ({counts ? counts.seduc : "—"})</TabsTrigger>
            <TabsTrigger value="sedesc">SEDESC ({counts ? counts.sedesc : "—"})</TabsTrigger>
          </TabsList>
        </Tabs>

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
              aria-label="Buscar por nome, CPF, RG, matrícula ou cargo"
              placeholder="Buscar por nome, CPF, RG, inscrição ou cargo"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="min-w-52"
            />
            <Button type="submit" variant="secondary">
              <Search /> Buscar
            </Button>
          </form>

          <Select
            value={reembolso}
            onValueChange={(v) => {
              setReembolso(v as ReembolsoFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-48" aria-label="Filtrar por reembolso">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os reembolsos</SelectItem>
              <SelectItem value="solicitado">Reembolso solicitado</SelectItem>
              <SelectItem value="pago">Reembolso pago</SelectItem>
              <SelectItem value="sem_pedido">Sem pedido</SelectItem>
              <SelectItem value="isento">Isento / Sem direito</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={isencao}
            onValueChange={(v) => {
              setIsencao(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44" aria-label="Filtrar por isenção">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as isenções</SelectItem>
              <SelectItem value="ISENTO">ISENTO</SelectItem>
              <SelectItem value="DEFERIDO">DEFERIDO</SelectItem>
              <SelectItem value="Não solicitou">Não solicitou</SelectItem>
              <SelectItem value="INDEFERIDO">INDEFERIDO</SelectItem>
              <SelectItem value="CANCELADO">CANCELADO</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4" /> Limpar
            </Button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Inscrição</TableHead>
                <TableHead>Candidato</TableHead>
                <TableHead>Documento / CPF</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead>Isenção</TableHead>
                <TableHead>Reembolso</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.isPending ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    Carregando candidatos…
                  </TableCell>
                </TableRow>
              ) : candidates.isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-destructive">
                    Não foi possível carregar os candidatos.
                  </TableCell>
                </TableRow>
              ) : groupedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    Nenhum candidato encontrado com os filtros informados.
                  </TableCell>
                </TableRow>
              ) : (
                groupedRows.map((g) => {
                  const tag = groupBadgeLabel(g.edital);
                  return (
                    <Fragment key={g.edital}>
                      <TableRow className="bg-muted/60 hover:bg-muted/60">
                        <TableCell colSpan={6} className="py-2 font-semibold">
                          <div className="flex items-center gap-2">
                            {tag && (
                              <Badge variant={tag === "SEDUC" ? "default" : "secondary"}>
                                {tag}
                              </Badge>
                            )}
                            <span className="text-sm">{g.edital}</span>
                            <span className="text-xs font-normal text-muted-foreground">
                              ({g.items.length} nesta página)
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                      {g.items.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {r.matricula}
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{r.nome}</div>
                            {r.cargo && (
                              <div className="text-xs text-muted-foreground">{r.cargo}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {r.cpf && <div>CPF: {formatCpf(r.cpf)}</div>}
                            {r.documentoRg && (
                              <div className="text-muted-foreground">{r.documentoRg}</div>
                            )}
                            {!r.cpf && !r.documentoRg && "—"}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {r.celular ? formatCelular(r.celular) : "—"}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {r.statusIsencao ?? "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <RefundBadge row={r} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{total} candidato(s) encontrado(s)</span>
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
      </section>

      <section className="space-y-4 border-t pt-8">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Importar planilha</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Envie a planilha oficial (CSV separado por <code>;</code> ou .xlsx) com as 11 colunas:
            edital, matricula, nome, documento_rg, cpf (opcional), celular, celular_secundario
            (opcional), email (opcional), cargo (opcional), status_isencao (opcional) e valor
            (opcional). Reenviar atualiza quem já existe por edital + matrícula, sem apagar pedidos
            feitos.
          </p>
        </div>

        <div className="rounded-xl border-2 border-dashed bg-card p-8 text-center">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-primary" />
          <p className="mt-3 font-medium">Planilha .xlsx ou .csv</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            aria-label="Arquivo da planilha"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Button
              onClick={() => inputRef.current?.click()}
              disabled={reading || progress !== null}
            >
              {reading ? <Loader2 className="animate-spin" /> : <Upload />} Escolher arquivo
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                downloadBlob(
                  new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8" }),
                  "modelo-candidatos.csv",
                )
              }
            >
              Baixar modelo
            </Button>
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {parsed && (
          <section className="space-y-4 rounded-xl border bg-card p-6">
            <h3 className="text-lg font-semibold">Pré-visualização: {parsed.fileName}</h3>
            {parsed.missingColumns.length > 0 ? (
              <Alert variant="destructive">
                <AlertTitle>Colunas obrigatórias ausentes</AlertTitle>
                <AlertDescription>
                  Não encontrei: {parsed.missingColumns.join(", ")}. Confira a primeira linha da
                  planilha.
                </AlertDescription>
              </Alert>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-muted p-4">
                    <p className="text-xs text-muted-foreground uppercase">Linhas no arquivo</p>
                    <p className="text-xl font-bold">{parsed.totalRows}</p>
                  </div>
                  <div className="rounded-lg bg-success-soft p-4">
                    <p className="text-xs text-muted-foreground uppercase">Prontas para gravar</p>
                    <p className="text-xl font-bold">{parsed.valid.length}</p>
                  </div>
                  <div className="rounded-lg bg-warning-soft p-4">
                    <p className="text-xs text-muted-foreground uppercase">Com problema</p>
                    <p className="text-xl font-bold">{parsed.rejected.length}</p>
                  </div>
                </div>

                {parsed.rejected.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold">
                      Linhas com problema (não serão gravadas)
                    </h4>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-md border p-3 text-sm">
                      {parsed.rejected.slice(0, 200).map((r) => (
                        <li key={r.line}>
                          <span className="font-medium">Linha {r.line}</span>
                          {r.label ? ` (${r.label})` : ""}: {r.errors.join("; ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {parsed.valid.length > 0 && (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Edital</TableHead>
                          <TableHead>Matrícula</TableHead>
                          <TableHead>Nome</TableHead>
                          <TableHead>Documento / CPF</TableHead>
                          <TableHead>Celular</TableHead>
                          <TableHead>Isenção</TableHead>
                          <TableHead>Valor</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {parsed.valid.slice(0, 10).map((r) => (
                          <TableRow key={`${r.edital}-${r.matricula}`}>
                            <TableCell className="text-xs whitespace-nowrap">{r.edital}</TableCell>
                            <TableCell>{r.matricula}</TableCell>
                            <TableCell>{r.nome}</TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {r.cpf ? formatCpf(r.cpf) : (r.documento_rg ?? "—")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {r.celular ? formatCelular(r.celular) : "—"}
                            </TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {r.status_isencao ?? "—"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatOptionalBRL(r.valor_centavos)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {progress !== null && <Progress value={progress} aria-label="Progresso do envio" />}
                <div className="flex gap-3">
                  <Button
                    onClick={onImport}
                    disabled={parsed.valid.length === 0 || progress !== null}
                  >
                    {progress !== null && <Loader2 className="animate-spin" />}
                    Gravar {parsed.valid.length} candidato(s)
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setParsed(null)}
                    disabled={progress !== null}
                  >
                    Cancelar
                  </Button>
                </div>
              </>
            )}
          </section>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">Histórico de envios</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Arquivo</TableHead>
                <TableHead>Linhas</TableHead>
                <TableHead>Novos</TableHead>
                <TableHead>Atualizados</TableHead>
                <TableHead>Rejeitados</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(history.data?.imports ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {history.isPending ? "Carregando…" : "Nenhuma planilha enviada ainda."}
                  </TableCell>
                </TableRow>
              ) : (
                history.data?.imports.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="whitespace-nowrap">
                      {new Date(i.created_at).toLocaleString("pt-BR")}
                    </TableCell>
                    <TableCell>{i.file_name}</TableCell>
                    <TableCell>{i.total_rows}</TableCell>
                    <TableCell>{i.inserted}</TableCell>
                    <TableCell>{i.updated}</TableCell>
                    <TableCell>{i.rejected}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
