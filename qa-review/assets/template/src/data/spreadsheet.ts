import { extname } from 'node:path';
import ExcelJS from 'exceljs';

export interface Sheet {
  name: string;
  headers: string[];
  /** One record per row that has any value. Every value is trimmed text. */
  rows: Record<string, string>[];
}

/** Reads the first sheet of an .xlsx or .csv file: test data, an export from the product or an import template. */
export async function readSheet(path: string): Promise<Sheet> {
  const workbook = new ExcelJS.Workbook();
  const type = extname(path).toLowerCase();
  if (type === '.xlsx') await workbook.xlsx.readFile(path);
  // Keep CSV values as written. By default "007" would become the number 7.
  else if (type === '.csv') await workbook.csv.readFile(path, { map: (value: string) => value });
  else throw new Error(`Cannot read "${path}": use .xlsx or .csv.`);

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error(`"${path}" has no sheets.`);

  const columns = new Map<number, string>();
  sheet.getRow(1).eachCell((cell, column) => {
    const header = asText(cell.value);
    if (header) columns.set(column, header);
  });
  const rows: Record<string, string>[] = [];
  for (let index = 2; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    const record = Object.fromEntries([...columns].map(([column, header]) => [header, asText(row.getCell(column).value)]));
    if (Object.values(record).some(Boolean)) rows.push(record);
  }
  return { name: sheet.name, headers: [...columns.values()], rows };
}

/** All values of one column. Fails when the column is missing, so that a check cannot pass on nothing. */
export function column(sheet: Sheet, header: string): string[] {
  if (!sheet.headers.includes(header)) {
    throw new Error(`Column "${header}" not found. The sheet has: ${sheet.headers.join(', ')}`);
  }
  return sheet.rows.map((row) => row[header] ?? '');
}

function asText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return String(value).trim();
  if ('richText' in value) return value.richText.map((part) => part.text).join('').trim();
  if ('result' in value) return asText(value.result);
  if ('text' in value) return asText(value.text as ExcelJS.CellValue);
  if ('error' in value) return value.error;
  return '';
}
