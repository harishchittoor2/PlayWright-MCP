import ExcelJS from 'exceljs';
import { isValidTime, parseDate } from './date-time';

export interface ShiftData {
  rowNumber: number;
  shiftType: string;
  bookableResource: string;
  payrollNumber: string;
  date: string;
  startTime: string;
  endTime: string;
}

export async function readShifts(filePath: string): Promise<ShiftData[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sheet = workbook.getWorksheet('Shifts');
  if (!sheet) {
    throw new Error('Excel worksheet "Shifts" was not found.');
  }

  const headers = [
    'ShiftType', 'BookableResource', 'PayrollNumber',
    'Date', 'StartTime', 'EndTime',
  ];

  headers.forEach((header, index) => {
    if (sheet.getRow(1).getCell(index + 1).text.trim() !== header) {
      throw new Error(`Expected column ${index + 1} to be "${header}".`);
    }
  });

  const shifts: ShiftData[] = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const values = headers.map((header, index) => {
      const cell = row.getCell(index + 1);
      const value = cell.value;
      if (header === 'PayrollNumber' && typeof value === 'number' &&
          Number.isSafeInteger(value) && value >= 0) {
        return String(value);
      }
      if (header === 'Date' && (value instanceof Date || typeof value === 'number')) {
        const date = value instanceof Date ? value : new Date(
          Date.UTC(workbook.properties.date1904 ? 1904 : 1899,
            workbook.properties.date1904 ? 0 : 11, workbook.properties.date1904 ? 1 : 30) +
          value * 86_400_000,
        );
        if (!Number.isFinite(date.getTime()) || date.getUTCHours() !== 0 ||
            date.getUTCMinutes() !== 0 || date.getUTCSeconds() !== 0 ||
            date.getUTCMilliseconds() !== 0) {
          throw new Error(`Excel row ${rowNumber}: "Date" must be a date without a time.`);
        }
        return `${String(date.getUTCDate()).padStart(2, '0')}/` +
          `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
      }
      if ((header === 'StartTime' || header === 'EndTime') && typeof value === 'number' &&
          Number.isFinite(value) && value >= 0 && value < 1) {
        const minutes = Math.round(value * 24 * 60);
        if (minutes >= 1440 || Math.abs(value * 1440 - minutes) > 0.000001) {
          throw new Error(`Excel row ${rowNumber}: "${header}" must have whole-minute precision.`);
        }
        return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:` +
          String(minutes % 60).padStart(2, '0');
      }
      if (typeof cell.value !== 'string' || !cell.value.trim()) {
        throw new Error(
          `Excel row ${rowNumber}: "${header}" must contain a text value.`,
        );
      }
      const text = cell.value.trim();
      if (header === 'Date') {
        parseDate(text, `Excel row ${rowNumber}: "Date"`);
      } else if ((header === 'StartTime' || header === 'EndTime') && !isValidTime(text)) {
        throw new Error(`Excel row ${rowNumber}: "${header}" must be a time in HH:mm format.`);
      }
      return text;
    });

    shifts.push({
      rowNumber,
      shiftType: values[0],
      bookableResource: values[1],
      payrollNumber: values[2],
      date: values[3],
      startTime: values[4],
      endTime: values[5],
    });
  });

  if (shifts.length === 0) {
    throw new Error('The Shifts worksheet contains no shift data.');
  }

  return shifts;
}