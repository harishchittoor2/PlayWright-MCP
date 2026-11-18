import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readShifts } from '../helpers/read-shifts';
import { fileURLToPath } from 'node:url';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const storageState = process.env.DYNAMICS_STORAGE_STATE ||
  path.resolve(currentDirectory, '..', 'playwright', '.auth', 'dynamics.json');

test.describe('Engineer shift', () => {
  if (!existsSync(storageState)) {
    throw new Error('Authenticated session not found. Run npm run credentials, then npm run auth.');
  }
  test.use({ storageState });

  test('ensures shifts from Excel exist', async ({ page }) => {
    page.setDefaultTimeout(30_000);
    const shifts = await readShifts(
      path.resolve(currentDirectory, 'TestData', 'engineer-shifts.xlsx'),
    );
    test.setTimeout(180_000 * shifts.length);

    for (const [index, shift] of shifts.entries()) {
      await test.step(
        `Excel row ${index + 2}: ${shift.bookableResource} (${shift.payrollNumber}), ` +
        `${shift.shiftType}, ${shift.date} ${shift.startTime}-${shift.endTime}`,
        async () => {
          await page.goto(
            'https://fieldopsfit03.crm11.dynamics.com/main.aspx?appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_engineershift&viewid=54cef1a9-414d-4c68-9e1e-414af1df2350&viewType=1039',
          );
      
          await expect(page.getByRole('heading', { name: 'Active Engineer Shifts' })).toBeVisible({
            timeout: 60_000,
          });
          const search = page.getByRole('main').getByRole('searchbox');
          await search.fill(shift.bookableResource);
          await search.press('Enter');
      
          const grid = page.getByRole('treegrid', { name: 'Active Engineer Shifts' });
          const resourceRows = grid.getByRole('row').filter({
            has: page.getByRole('link', { name: shift.bookableResource, exact: true }),
          });
          const payrollRows = resourceRows.filter({
            has: page.getByRole('gridcell', { name: shift.payrollNumber, exact: true }),
          });
          await expect(resourceRows.first()).toBeVisible({ timeout: 30_000 });
          await expect(grid.getByRole('row')
            .filter({ has: page.getByRole('gridcell') })
            .filter({ hasNot: page.getByRole('link', { name: shift.bookableResource, exact: true }) }))
            .toHaveCount(0, { timeout: 30_000 });
      
          const dateShift = payrollRows
            .filter({ has: page.getByRole('link', { name: shift.shiftType, exact: true }) })
            .filter({ has: page.getByRole('gridcell', { name: shift.date, exact: true }) });
          const matchingShift = dateShift
            .filter({ has: page.getByRole('gridcell', { name: `${shift.date} ${shift.startTime}`, exact: true }) })
            .filter({ has: page.getByRole('gridcell', { name: `${shift.date} ${shift.endTime}`, exact: true }) });
      
          if (await dateShift.count() === 0) {
            const newShift = page.getByRole('menuitem', { name: 'New Create a new Engineer Shift record.', exact: true });
            if (!await newShift.isVisible()) {
              await page.getByRole('menuitem', { name: 'More commands for Engineer Shift', exact: true }).click();
            }
            await newShift.click();
      
            const shiftType = page.getByRole('combobox', { name: 'Shift Type, Lookup', exact: true });
            await shiftType.fill(shift.shiftType);
            await page.getByRole('treeitem', { name: `${shift.shiftType}, Yes`, exact: true }).click();
      
            await page.getByRole('combobox', { name: 'Start Time', exact: true })
              .locator('..').getByRole('button', { name: 'expand collapse', exact: true }).click();
            await page.getByRole('button', { name: shift.startTime, exact: true }).click();
      
            const resource = page.getByRole('combobox', { name: 'Bookable Resource, Lookup', exact: true });
            await resource.click();
            await resource.fill(shift.bookableResource);
            await expect(resource).toHaveValue(shift.bookableResource);
            await page.getByRole('button', { name: 'Search records for Bookable Resource, Lookup field', exact: true }).click();
            await page.getByRole('treeitem', { name: `${shift.bookableResource}, ${shift.payrollNumber}`, exact: true }).click();
      
            const date = page.getByRole('combobox', { name: 'Date', exact: true });
            await date.fill(shift.date);
            await date.press('Tab');
            await expect(date).toHaveValue(shift.date);
      
            await page.getByRole('combobox', { name: 'End Time', exact: true })
              .locator('..').getByRole('button', { name: 'expand collapse', exact: true }).click();
            await page.getByRole('button', { name: shift.endTime, exact: true }).click();
            await page.getByRole('menuitem', { name: 'Save & Close Save and close this Engineer Shift.', exact: true }).click();
      
            await expect(page.getByRole('heading', { name: 'Active Engineer Shifts' })).toBeVisible({
              timeout: 60_000,
            });
            await search.fill(shift.bookableResource);
            await search.press('Enter');
          }
      
          await expect(matchingShift,
            `Expected one ${shift.shiftType} shift for ${shift.bookableResource} (${shift.payrollNumber}) ` +
            `on ${shift.date} from ${shift.startTime} to ${shift.endTime}`)
            .toHaveCount(1, { timeout: 30_000 });
        },
      );
    }
  });
});
