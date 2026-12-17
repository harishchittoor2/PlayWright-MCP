const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const ExcelJS = require('exceljs');
const { readShifts } = require('../helpers/read-shifts.ts');
const { parseDate } = require('../helpers/read-npes.ts');

async function writeShifts(t, rows) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shift-validation-'));
  const file = path.join(directory, 'shifts.xlsx');
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(directory);
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Shifts');
  sheet.addRow(['ShiftType', 'BookableResource', 'PayrollNumber', 'Date', 'StartTime', 'EndTime']);
  for (const row of rows) {
    const sheetRow = sheet.addRow(row);
    if (row[3] instanceof Date) sheetRow.getCell(4).numFmt = 'dd/mm/yyyy';
  }
  await workbook.xlsx.writeFile(file);
  return file;
}

test('accepts valid text and native Excel dates and times', async (t) => {
  const file = await writeShifts(t, [
    ['Day', 'Resource A', '001', ' 29/02/2024 ', ' 09:00 ', '17:30'],
    ['Night', 'Resource B', 123, new Date(Date.UTC(2024, 1, 29)), 0.9375, 0.25],
  ]);
  const shifts = await readShifts(file);
  assert.deepEqual(shifts.map(({ rowNumber, date, startTime, endTime, payrollNumber }) =>
    ({ rowNumber, date, startTime, endTime, payrollNumber })), [
    { rowNumber: 2, date: '29/02/2024', startTime: '09:00', endTime: '17:30', payrollNumber: '001' },
    { rowNumber: 3, date: '29/02/2024', startTime: '22:30', endTime: '06:00', payrollNumber: '123' },
  ]);
});

test('rejects invalid text dates with the Excel row and field', async (t) => {
  for (const date of ['29/02/2023', '31/04/2026', '01/13/2026', '1/02/2026', '2026-02-01']) {
    await t.test(date, async (subtest) => {
      const file = await writeShifts(subtest, [
        ['Day', 'Resource A', '001', '01/01/2026', '09:00', '17:00'],
        ['Day', 'Resource B', '002', date, '09:00', '17:00'],
      ]);
      await assert.rejects(readShifts(file), /Excel row 3: "Date": Invalid (?:calendar )?date/);
    });
  }
});

test('rejects invalid text times with the Excel row and field', async (t) => {
  for (const [field, start, end] of [
    ['StartTime', '24:00', '17:00'],
    ['StartTime', '9:00', '17:00'],
    ['EndTime', '09:00', '17:60'],
    ['EndTime', '09:00', '17:5'],
  ]) {
    await t.test(`${field} ${field === 'StartTime' ? start : end}`, async (subtest) => {
      const file = await writeShifts(subtest, [
        ['Day', 'Resource A', '001', '01/01/2026', start, end],
      ]);
      await assert.rejects(readShifts(file),
        new RegExp(`Excel row 2: "${field}" must be a time in HH:mm format`));
    });
  }
});

test('preserves the NPE date parser behavior', () => {
  assert.equal(parseDate('29/02/2024').toISOString(), '2024-02-29T00:00:00.000Z');
  assert.throws(() => parseDate('29/02/2023'), /Invalid calendar date/);
});
