import ExcelJS from 'exceljs';

export interface RebookData {
  rowNumber: number;
  scheduleFor: 'Any Engineer';
  rebookedBy: 'Centrica' | 'Customer' | 'Bring Forward' | 'Office';
  reason: string;
  note: string;
}

export async function readRebook(filePath: string): Promise<RebookData> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.getWorksheet('Rebook');
  if (!sheet) throw new Error('Excel worksheet "Rebook" was not found.');

  const headers = ['Schedule for', 'Rebooked By', 'Reason', 'Note'];
  headers.forEach((header, index) => {
    if (sheet.getRow(1).getCell(index + 1).text.trim() !== header) {
      throw new Error(`Rebook column ${index + 1} must be "${header}".`);
    }
  });

  const rows: RebookData[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = headers.map((header, index) => {
      const value = row.getCell(index + 1).value;
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`Rebook row ${rowNumber}: "${header}" must be non-empty text.`);
      }
      return value.trim();
    });
    const [scheduleFor, rebookedBy, reason, note] = values;
    if (scheduleFor !== 'Any Engineer') {
      throw new Error(`Rebook row ${rowNumber}: Schedule for must be "Any Engineer"; ` +
        'a specific engineer requires additional data.');
    }
    if (rebookedBy !== 'Centrica' && rebookedBy !== 'Customer' &&
        rebookedBy !== 'Bring Forward' && rebookedBy !== 'Office') {
      throw new Error(`Rebook row ${rowNumber}: unsupported Rebooked By value "${rebookedBy}".`);
    }
    rows.push({ rowNumber, scheduleFor, rebookedBy, reason, note });
  });
  if (rows.length !== 1) {
    throw new Error('The Rebook worksheet must contain exactly one data row per run.');
  }
  return rows[0];
}
