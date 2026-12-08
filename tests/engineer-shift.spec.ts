import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readShifts } from '../helpers/read-shifts';

const storageState = process.env.DYNAMICS_STORAGE_STATE ||
  path.resolve(__dirname, '..', 'playwright', '.auth', 'dynamics.json');
const listUrl = 'https://fieldopsfit03.crm11.dynamics.com/main.aspx?' +
  'appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_engineershift' +
  '&viewid=54cef1a9-414d-4c68-9e1e-414af1df2350&viewType=1039';

function isoDate(value: string) {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}T00:00:00.000Z`;
}

test.describe('Engineer shift', () => {
  if (!existsSync(storageState)) {
    throw new Error('Authenticated session not found. Run npm run credentials, then npm run auth.');
  }
  test.use({ storageState });

  test('ensures shifts from Excel exist', async ({ page }) => {
    page.setDefaultTimeout(30_000);
    const shifts = await readShifts(
      path.resolve(__dirname, 'TestData', 'engineer-shifts.xlsx'),
    );
    test.setTimeout(180_000 * shifts.length);

    for (const [index, shift] of shifts.entries()) {
      await test.step(
        `Excel row ${index + 2}: ${shift.bookableResource} (${shift.payrollNumber}), ` +
        `${shift.shiftType}, ${shift.date} ${shift.startTime}-${shift.endTime}`,
        async () => {
          await page.goto(listUrl);
      
          await expect(page.getByRole('heading', { name: 'Active Engineer Shifts' })).toBeVisible({
            timeout: 60_000,
          });

          const existing = await page.evaluate(async (requested) => {
            const resources = await Xrm.WebApi.retrieveMultipleRecords(
              'bookableresource',
              `?$select=name,bookableresourceid,ukf_resourcepayrollnumber&` +
              `$filter=name eq '${requested.resource.replace(/'/g, "''")}'`,
            );
            const exactResources = resources.entities.filter(
              (resource) => resource.ukf_resourcepayrollnumber === requested.payrollNumber,
            );
            if (exactResources.length !== 1) {
              return { resourceCount: exactResources.length, records: [] };
            }
            const resourceId = exactResources[0].bookableresourceid;
            const records = await Xrm.WebApi.retrieveMultipleRecords(
              'ukf_engineershift',
              `?$select=ukf_name,ukf_starttime,ukf_endtime,ukf_date&` +
              `$filter=_ukf_bookableresource_value eq ${resourceId} and ukf_date eq ${requested.date}`,
            );
            return {
              resourceCount: exactResources.length,
              records: records.entities
                .filter((record) => record.ukf_name ===
                  `${requested.resource}-${requested.shiftType}-${requested.displayDate}`),
            };
          }, {
            resource: shift.bookableResource,
            payrollNumber: shift.payrollNumber,
            shiftType: shift.shiftType,
            date: isoDate(shift.date),
            displayDate: shift.date,
          });

          expect(existing.resourceCount,
            `Expected one resource named ${shift.bookableResource} with payroll ${shift.payrollNumber}`)
            .toBe(1);
          expect(existing.records.length,
            `Multiple shifts of type ${shift.shiftType} exist for ` +
            `${shift.bookableResource} on ${shift.date}`)
            .toBeLessThan(2);

          if (existing.records.length === 1) {
            const record = existing.records[0];
            expect(record.ukf_starttime).toBe(`${isoDate(shift.date).slice(0, 11)}` +
              `${shift.startTime}:00Z`);
            expect(record.ukf_endtime).toBe(`${isoDate(shift.date).slice(0, 11)}` +
              `${shift.endTime}:00Z`);
            return;
          }

          const search = page.getByRole('main').getByRole('searchbox');
          await search.fill(shift.bookableResource);
          await search.press('Enter');

          const newShift = page.getByRole('menuitem', {
            name: 'New Create a new Engineer Shift record.', exact: true,
          });
          if (!await newShift.isVisible()) {
            await page.getByRole('menuitem', {
              name: 'More commands for Engineer Shift', exact: true,
            }).click();
          }
          await newShift.click();
      
          const shiftType = page.getByRole('combobox', {
            name: 'Shift Type, Lookup', exact: true,
          });
          await shiftType.fill(shift.shiftType);
          await page.getByRole('treeitem', { name: `${shift.shiftType}, Yes`, exact: true }).click();
      
          const startTime = page.getByRole('combobox', { name: 'Start Time', exact: true });
          await startTime.fill(shift.startTime);
          await startTime.press('Tab');
      
          const resource = page.getByRole('combobox', {
            name: 'Bookable Resource, Lookup', exact: true,
          });
          await resource.click();
          await resource.fill(shift.bookableResource);
          await expect(resource).toHaveValue(shift.bookableResource);
          await page.getByRole('button', {
            name: 'Search records for Bookable Resource, Lookup field', exact: true,
          }).click();
          await page.getByRole('treeitem', {
            name: `${shift.bookableResource}, ${shift.payrollNumber}`, exact: true,
          }).click();
      
          const date = page.getByRole('combobox', { name: 'Date', exact: true });
          for (let attempt = 0; attempt < 2; attempt++) {
            await date.click();
            await date.press(process.platform === 'win32' ? 'Control+A' : 'Meta+A');
            await date.type(shift.date);
            await date.press('Tab');
            if (await date.inputValue() === shift.date) break;
          }
          await expect(date, `Date field must retain ${shift.date}`).toHaveValue(shift.date);
      
          const endTime = page.getByRole('combobox', { name: 'End Time', exact: true });
          await endTime.fill(shift.endTime);
          await endTime.press('Tab');
          await page.getByRole('menuitem', {
            name: 'Save & Close Save and close this Engineer Shift.', exact: true,
          }).click();
          await expect.poll(async () => page.evaluate(async (requested) => {
            const records = await Xrm.WebApi.retrieveMultipleRecords(
              'ukf_engineershift',
              `?$select=ukf_starttime,ukf_endtime&` +
              `$filter=ukf_name eq '${requested.name.replace(/'/g, "''")}'`,
            );
            return records.entities.map((record) =>
              `${record.ukf_starttime}|${record.ukf_endtime}`);
          }, {
            name: `${shift.bookableResource}-${shift.shiftType}-${shift.date}`,
          }), {
            message: `Expected created shift for ${shift.bookableResource} on ${shift.date}`,
            timeout: 60_000,
          }).toContain(
            `${isoDate(shift.date).slice(0, 11)}${shift.startTime}:00Z|` +
            `${isoDate(shift.date).slice(0, 11)}${shift.endTime}:00Z`,
          );
        },
      );
    }
  });
});
