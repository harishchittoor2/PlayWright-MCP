import ExcelJS from 'exceljs';

export interface ClosePostData {
  rowNumber: number;
  customerAccount: string;
  systemStatus: string;
  schedulingTerritory: string;
  capacityTerritory: string;
  bookingStatus: string;
  resource: string;
  startTime: string;
  endTime: string;
  workedOnAppliance: string;
  visuallyChecked: string;
  currentStandardsAdvised: string;
  applianceSafe: string;
}

const headers = [
  'Customer Account',
  'System Status',
  'Scheduling Territory',
  'Capacity Territory',
  'Booking Status',
  'Resource',
  'Start Time',
  'End Time',
  'Did you work on the appliance?',
  'Did you visually check / relight?',
  'To Current Standards (Customer Advised)?',
  'Is the appliance safe?',
];

function requiredText(value: string, header: string, rowNumber: number): string {
  if (!value) {
    throw new Error(`Close Post row ${rowNumber}: "${header}" is missing.`);
  }
  return value;
}

function readTime(cell: ExcelJS.Cell, header: string, rowNumber: number): string {
  const displayValue = cell.text.trim();
  const textMatch = /^(\d{1,2}):([0-5]\d)$/.exec(displayValue);
  if (textMatch) {
    const hour = Number(textMatch[1]);
    if (hour < 24) {
      return `${String(hour).padStart(2, '0')}:${textMatch[2]}`;
    }
  }

  const value = cell.value;
  if (value instanceof Date) {
    return `${String(value.getUTCHours()).padStart(2, '0')}:` +
      `${String(value.getUTCMinutes()).padStart(2, '0')}`;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1) {
    const minutes = Math.round(value * 1440);
    if (minutes < 1440 && Math.abs(value * 1440 - minutes) < 0.000001) {
      return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:` +
        String(minutes % 60).padStart(2, '0');
    }
  }
  throw new Error(`Close Post row ${rowNumber}: "${header}" must be an Excel time.`);
}

export async function readClosePosts(filePath: string): Promise<ClosePostData[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sheet = workbook.getWorksheet('Close Post');
  if (!sheet) {
    throw new Error('Excel worksheet "Close Post" was not found.');
  }

  headers.forEach((header, index) => {
    if (sheet.getRow(1).getCell(index + 1).text.trim() !== header) {
      throw new Error(`Close Post column ${index + 1} must be "${header}".`);
    }
  });

  const rows: ClosePostData[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const values = headers.map((header, index) => {
      const cell = row.getCell(index + 1);
      if (header === 'Start Time' || header === 'End Time') {
        return readTime(cell, header, rowNumber);
      }
      return requiredText(cell.text.trim(), header, rowNumber);
    });

    const startMinutes = Number(values[6].slice(0, 2)) * 60 + Number(values[6].slice(3));
    const endMinutes = Number(values[7].slice(0, 2)) * 60 + Number(values[7].slice(3));
    if (endMinutes <= startMinutes) {
      throw new Error(`Close Post row ${rowNumber}: End Time must be after Start Time.`);
    }

    rows.push({
      rowNumber,
      customerAccount: values[0],
      systemStatus: values[1],
      schedulingTerritory: values[2],
      capacityTerritory: values[3],
      bookingStatus: values[4],
      resource: values[5],
      startTime: values[6],
      endTime: values[7],
      workedOnAppliance: values[8],
      visuallyChecked: values[9],
      currentStandardsAdvised: values[10],
      applianceSafe: values[11],
    });
  });

  if (rows.length === 0) {
    throw new Error('The Close Post worksheet contains no data rows.');
  }
  return rows;
}
