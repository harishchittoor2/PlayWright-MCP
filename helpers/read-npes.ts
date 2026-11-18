import ExcelJS from 'exceljs';

export interface NpeData {
  rowNumber: number;
  eventType: string;
  bookableResource: string;
  validFrom: string;
  validTo: string;
  startTime: string;
  endTime: string;
  eventReason: string;
}

export function parseDate(value: string): Date {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new Error(`Invalid date "${value}"; expected dd/MM/yyyy.`);
  const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  if (date.getUTCFullYear() !== Number(match[3]) ||
      date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[1])) {
    throw new Error(`Invalid calendar date "${value}".`);
  }
  return date;
}

export async function readNpes(filePath: string): Promise<NpeData[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.getWorksheet('NPE');
  if (!sheet) throw new Error('Excel worksheet "NPE" was not found.');
  const headers = [
    'EventType', 'BookableResource', 'ValidFrom', 'ValidTo', 'StartTime', 'EndTime', 'EventReason',
  ];
  headers.forEach((header, i) => {
    if (sheet.getRow(1).getCell(i + 1).text.trim() !== header) {
      throw new Error(`NPE column ${i + 1} must be "${header}".`);
    }
  });
  const events: NpeData[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = headers.map((header, i) => {
      const value = row.getCell(i + 1).value;
      if ((header === 'ValidFrom' || header === 'ValidTo') &&
          (value instanceof Date || typeof value === 'number')) {
        const date = value instanceof Date ? value : new Date(
          Date.UTC(workbook.properties.date1904 ? 1904 : 1899,
            workbook.properties.date1904 ? 0 : 11, workbook.properties.date1904 ? 1 : 30) +
          value * 86_400_000,
        );
        if (!Number.isFinite(date.getTime()) || date.getTime() % 86_400_000 !== 0) {
          throw new Error(`NPE row ${rowNumber}: ${header} must be a date without a time.`);
        }
        return `${String(date.getUTCDate()).padStart(2, '0')}/` +
          `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
      }
      if ((header === 'StartTime' || header === 'EndTime') && typeof value === 'number') {
        const minutes = Math.round(value * 1440);
        if (!Number.isFinite(value) || value < 0 || value >= 1 || minutes >= 1440 ||
            Math.abs(value * 1440 - minutes) > 0.000001) {
          throw new Error(`NPE row ${rowNumber}: ${header} must be a whole-minute time.`);
        }
        return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:` +
          String(minutes % 60).padStart(2, '0');
      }
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`NPE row ${rowNumber}: ${header} is missing or has an unsupported cell type.`);
      }
      return value.trim();
    });
    const event: NpeData = {
      rowNumber, eventType: values[0], bookableResource: values[1],
      validFrom: values[2], validTo: values[3], startTime: values[4],
      endTime: values[5], eventReason: values[6],
    };
    for (const time of [event.startTime, event.endTime]) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        throw new Error(`NPE row ${rowNumber}: invalid HH:mm time "${time}".`);
      }
    }
    const start = parseDate(event.validFrom).getTime() +
      Number(event.startTime.slice(0, 2)) * 3_600_000 + Number(event.startTime.slice(3)) * 60_000;
    const end = parseDate(event.validTo).getTime() +
      Number(event.endTime.slice(0, 2)) * 3_600_000 + Number(event.endTime.slice(3)) * 60_000;
    if (end <= start) throw new Error(`NPE row ${rowNumber}: end must be after start.`);
    events.push(event);
  });
  if (!events.length) throw new Error('The NPE worksheet contains no event data.');
  return events;
}
