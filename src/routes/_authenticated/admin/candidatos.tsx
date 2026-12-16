import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { importChunk, listImports, startImport } from "@/lib/refund/admin.functions";
import {
  TEMPLATE_CSV,
  downloadBlob,
  parseCandidatesFile,
  type ParsedFile,
} from "@/lib/refund/parse-file";
import { formatCelular, formatCpf, formatOptionalBRL } from "@/lib/refund/validation";

export const Route = createFileRoute("/_authenticated/admin/candidatos")({
  component: Candidatos,
});

const CHUNK = 300;

function Candidatos() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startFn = useServerFn(startImport);
  const chunkFn = useServerFn(importChunk);
  const importsFn = useServerFn(listImports);
  const history = useQuery({ queryKey: ["admin-imports"], queryFn: () => importsFn() });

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
      ]);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Candidatos</h1>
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
          <Button onClick={() => inputRef.current?.click()} disabled={reading || progress !== null}>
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
          <h2 className="text-lg font-semibold">Pré-visualização: {parsed.fileName}</h2>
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
                  <h3 className="text-sm font-semibold">
                    Linhas com problema (não serão gravadas)
                  </h3>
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
                          <TableCell className="whitespace-nowrap text-xs">{r.edital}</TableCell>
                          <TableCell>{r.matricula}</TableCell>
                          <TableCell>{r.nome}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs">
                            {r.cpf ? formatCpf(r.cpf) : (r.documento_rg ?? "—")}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {r.celular ? formatCelular(r.celular) : "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs">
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
