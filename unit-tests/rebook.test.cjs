const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const ExcelJS = require('exceljs');
const { readRebook } = require('../helpers/read-rebook.ts');
const { slotDate } = require('../helpers/rebook-slot.ts');

async function writeWorkbook(t, rows) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rebook-validation-'));
  const file = path.join(directory, 'testdata.xlsx');
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(directory);
  });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Rebook');
  sheet.addRow(['Schedule for', 'Rebooked By', 'Reason', 'Note']);
  rows.forEach((row) => sheet.addRow(row));
  await workbook.xlsx.writeFile(file);
  return file;
}

test('reads the four Rebook values from one Excel row', async (t) => {
  const file = await writeWorkbook(t, [['Any Engineer', 'Centrica', 'Customer Informed', 'test']]);
  assert.deepEqual(await readRebook(file), {
    rowNumber: 2, scheduleFor: 'Any Engineer', rebookedBy: 'Centrica',
    reason: 'Customer Informed', note: 'test',
  });
});

test('rejects missing data and multiple rows before booking', async (t) => {
  const missing = await writeWorkbook(t, [['Any Engineer', 'Centrica', 'Customer Informed', '']]);
  await assert.rejects(readRebook(missing), /Rebook row 2: "Note"/);
  const multiple = await writeWorkbook(t, [
    ['Any Engineer', 'Centrica', 'Customer Informed', 'first'],
    ['Any Engineer', 'Centrica', 'Customer Informed', 'second'],
  ]);
  await assert.rejects(readRebook(multiple), /exactly one data row/);
});

test('rejects specific engineer scheduling without the required engineer data', async (t) => {
  const file = await writeWorkbook(t, [['Specific Engineer', 'Centrica', 'Reason', 'Note']]);
  await assert.rejects(readRebook(file), /specific engineer requires additional data/);
});

test('resolves slot dates across year boundaries and rejects out-of-week dates', () => {
  assert.equal(slotDate('Fr 01-Jan', '30/12/2026').toISOString(), '2027-01-01T00:00:00.000Z');
  assert.throws(() => slotDate('Tu 12-Jan', '30/12/2026'), /outside the displayed week/);
  assert.throws(() => slotDate('Sa 19-Dec', '31/02/2026'), /Invalid Day From/);
});
