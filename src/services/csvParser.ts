import { parse } from "csv-parse/sync";
import { ParsedCSVRow } from "../types/crm";

export interface CSVParseResult {
  headers: string[];
  rows: ParsedCSVRow[];
  totalRows: number;
}

export function parseCSV(buffer: Buffer): CSVParseResult {
  const records = parse(buffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true,
  }) as ParsedCSVRow[];

  const headers = records.length > 0 ? Object.keys(records[0]) : [];

  return {
    headers,
    rows: records,
    totalRows: records.length,
  };
}

export function chunkArray<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}
