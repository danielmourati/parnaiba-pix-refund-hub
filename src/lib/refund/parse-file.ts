// Leitura de .xlsx/.csv no navegador para a pré-visualização do envio.
import {
  IMPORT_FIELDS,
  mapHeaders,
  parseImportRow,
  type ImportField,
  type ImportRow,
} from "./validation";

export type RejectedRow = { line: number; errors: string[]; label: string };
export type ParsedFile = {
  fileName: string;
  totalRows: number;
  valid: ImportRow[];
  rejected: RejectedRow[];
  missingColumns: ImportField[];
};

async function readMatrix(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    const res = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
    return res.data;
  }
  const { readSheet } = await import("read-excel-file/browser");
  return (await readSheet(file)) as unknown[][];
}

export async function parseCandidatesFile(file: File): Promise<ParsedFile> {
  const matrix = await readMatrix(file);
  const header = (matrix[0] ?? []).map((h) => (h == null ? "" : String(h)));
  const { fields, missing } = mapHeaders(header);
  const body = matrix.slice(1).filter((r) => r.some((c) => c != null && String(c).trim() !== ""));
  const result: ParsedFile = {
    fileName: file.name,
    totalRows: body.length,
    valid: [],
    rejected: [],
    missingColumns: missing,
  };
  if (missing.length > 0) return result;

  const seenKey = new Set<string>();
  body.forEach((cells, i) => {
    const rec: Partial<Record<ImportField, unknown>> = {};
    fields.forEach((f, col) => {
      if (f && rec[f] === undefined) rec[f] = cells[col];
    });
    const line = i + 2;
    const label = String(rec.nome ?? rec.matricula ?? rec.cpf ?? "").slice(0, 60);
    const parsed = parseImportRow(rec);
    if (!parsed.ok) {
      result.rejected.push({ line, errors: parsed.errors, label });
      return;
    }
    const compositeKey = `${parsed.row.edital}\0${parsed.row.matricula}`;
    if (seenKey.has(compositeKey)) {
      result.rejected.push({
        line,
        errors: ["inscrição (edital + matrícula) duplicada na planilha"],
        label,
      });
      return;
    }
    seenKey.add(compositeKey);
    result.valid.push(parsed.row);
  });
  return result;
}

export const TEMPLATE_CSV =
  "\uFEFF" +
  IMPORT_FIELDS.join(";") +
  "\r\n001/2026 (SEDUC);697;MARIA EXEMPLO DA SILVA;RG 3164583 SSP PI;529.982.247-25;(86) 99999-0000;;maria@exemplo.com;PROFESSOR DOS ANOS INICIAIS DA EDUCAÇÃO BÁSICA - PARNAÍBA;Não solicitou;85,00\r\n";

export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + rows.map((r) => r.map(esc).join(";")).join("\r\n") + "\r\n";
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
