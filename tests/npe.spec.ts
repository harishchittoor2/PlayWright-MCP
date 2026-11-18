import { expect, test, type Page } from '@playwright/test';
import { readNpes, parseDate, type NpeData } from '../helpers/read-npes';

const filePath = (url: URL) => decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const storageState = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env?.DYNAMICS_STORAGE_STATE ||
  filePath(new URL('../playwright/.auth/dynamics.json', import.meta.url));
const listUrl = 'https://fieldopsfit03.crm11.dynamics.com/main.aspx?' +
  'appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_nonproductiveevents' +
  '&viewid=6430fed8-44ee-4ea5-8f77-60dbe293fd70&viewType=1039';

test.use({ storageState });

async function findEvents(page: Page, event: NpeData) {
  await page.goto(listUrl);
  const search = page.locator('input[role="searchbox"]');
  await search.fill(`${event.bookableResource}-${event.eventType}-${event.validFrom}`);
  await search.press('Enter');
  const grid = page.getByRole('treegrid', { name: 'Active Non-Productive Event', exact: true });
  await expect(grid).toBeVisible();
  const rows = grid.getByRole('row').filter({ has: page.getByRole('gridcell') });
  await expect.poll(async () =>
    await rows.count() > 0 || await page.getByText("We didn't find anything to show here",
      { exact: true }).isVisible(),
  ).toBe(true);
  return rows
    .filter({ has: page.getByRole('gridcell', { name: event.bookableResource, exact: true }) })
    .filter({ has: page.getByRole('gridcell', { name: event.eventType, exact: true }) });
}

async function selectDate(page: Page, field: string, value: string) {
  const date = parseDate(value);
  const input = page.getByRole('textbox', { name: field, exact: true });
  if (await input.isDisabled()) {
    await expect(input, `${field} is fixed by the selected event type`).toHaveValue(value);
    return;
  }
  await input.click();
  const dialog = page.getByRole('dialog');
  const monthName = date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  await dialog.locator('select').nth(1).selectOption({ label: String(date.getUTCFullYear()) });
  await dialog.locator('select').nth(0).selectOption({ label: monthName });
  const dayName = date.toLocaleString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const shortMonth = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  await dialog.getByRole('button', {
    name: new RegExp(`^${dayName} ${shortMonth} ${String(date.getUTCDate()).padStart(2, '0')} ` +
      `${date.getUTCFullYear()}(?:\\. Selected\\.)?$`),
  }).click();
  await dialog.getByRole('button', { name: 'Ok', exact: true }).click();
  await expect(input).toHaveValue(value);
}

async function createEvent(page: Page, event: NpeData) {
  await page.getByRole('menuitem', { name: 'Create NPE', exact: true }).click();
  await page.getByRole('button', { name: 'Event Type', exact: true }).click();
  await page.getByRole('textbox', { name: 'Event Type', exact: true }).fill(event.eventType);
  const types = page.getByRole('option').filter({
    has: page.getByText(event.eventType, { exact: true }),
  });
  await expect(types, 'Event type lookup must return exactly one exact match').toHaveCount(1);
  await types.click();
  await page.getByRole('button', { name: 'Bookable Resource', exact: true }).click();
  await page.getByRole('textbox', { name: 'Bookable Resource', exact: true }).fill(event.bookableResource);
  const resources = page.getByRole('option').filter({
    has: page.getByText(event.bookableResource, { exact: true }),
  });
  await expect(resources,
    'Resource lookup must be unique; clarify ambiguous resources before retrying').toHaveCount(1);
  await resources.click();
  await selectDate(page, 'Valid From', event.validFrom);
  await selectDate(page, 'Valid To', event.validTo);

  // The custom page exposes four unnamed time selectors in start/end hour/minute order.
  const times = page.getByRole('button', { name: /^Selected: \d{2}$/ });
  await expect(times).toHaveCount(4);
  const parts = [...event.startTime.split(':'), ...event.endTime.split(':')];
  for (let i = 0; i < parts.length; i++) {
    await times.nth(i).click();
    await page.getByRole('option', { name: parts[i], exact: true }).click();
  }
  await page.getByRole('textbox', { name: 'Event Reason', exact: true }).fill(event.eventReason);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('treegrid')).toBeVisible({ timeout: 90_000 });
}

test('ensures NPEs from Excel exist without duplicates', async ({ page }, testInfo) => {
  page.setDefaultTimeout(60_000);
  const events = await readNpes(filePath(new URL('./TestData/engineer-shifts.xlsx', import.meta.url)));
  test.setTimeout(240_000 * events.length);
  for (const event of events) {
    await test.step(`Excel row ${event.rowNumber}: ${event.bookableResource}, ${event.eventType}, ` +
      `${event.validFrom} ${event.startTime} to ${event.validTo} ${event.endTime}`, async () => {
      let candidates = await findEvents(page, event);
      const dates = candidates.filter({
        has: page.getByRole('gridcell', {
          name: new RegExp(`^${event.validFrom.replace(/\//g, '\\/')} \\d{2}:\\d{2}$`),
        }),
      }).filter({
        has: page.getByRole('gridcell', {
          name: new RegExp(`^${event.validTo.replace(/\//g, '\\/')} \\d{2}:\\d{2}$`),
        }),
      });
      const count = await dates.count();
      expect(count, 'Duplicate NPEs found; no record will be created or modified').toBeLessThan(2);
      let outcome = 'Existing event verified';
      if (count === 0) {
        await createEvent(page, event);
        outcome = 'Created and verified';
        candidates = await findEvents(page, event);
      }
      const matching = candidates
        .filter({ has: page.getByRole('gridcell', { name: `${event.validFrom} ${event.startTime}`, exact: true }) })
        .filter({ has: page.getByRole('gridcell', { name: `${event.validTo} ${event.endTime}`, exact: true }) });
      await expect(matching, 'Expected exactly one NPE matching all six identity values').toHaveCount(1);
      await expect(matching.getByRole('gridcell', { name: event.eventReason, exact: true })).toBeVisible();
      await testInfo.attach(`NPE Excel row ${event.rowNumber}`, {
        body: JSON.stringify({ ...event, outcome }, null, 2), contentType: 'application/json',
      });
      console.log(`NPE Excel row ${event.rowNumber}: ${outcome}`);
    });
  }
});
