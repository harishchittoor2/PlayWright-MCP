import { expect, test, type Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rebookLocators } from '../helpers/locators.js';
import { readRebook } from '../helpers/read-rebook.js';
import { slotDate } from '../helpers/rebook-slot.js';

const directory = path.dirname(fileURLToPath(import.meta.url));
const storageState = process.env.DYNAMICS_STORAGE_STATE ||
  path.resolve(directory, '..', 'playwright', '.auth', 'dynamics.json');
const listUrl = 'https://fieldopsfit03.crm11.dynamics.com/main.aspx?' +
  'appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=msdyn_workorder' +
  '&viewid=fce37246-eba1-4e92-bb9d-f8cb3ec38e3f&viewType=1039';

test.describe('Rebook work order', () => {
  test.describe.configure({ retries: 0 });
  test.use({ storageState });
  test.skip(process.env.RUN_REBOOK_WO !== '1', 'Set RUN_REBOOK_WO=1 to enable this mutating test.');
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Rebook runs only in the chromium project.');
    test.skip(testInfo.repeatEachIndex !== 0, 'Rebook does not repeat automatically.');
  });

  test('rebooks a work order using the Rebook Excel row', async ({ page }, testInfo) => {
    test.setTimeout(360_000);
    page.setDefaultTimeout(60_000);
    const number = process.env.REBOOK_WORK_ORDER?.trim();
    if (!number || !/^\d+$/.test(number)) {
      throw new Error('Set REBOOK_WORK_ORDER to the exact numeric work order number.');
    }
    const row = await readRebook(path.resolve(directory, 'TestData', 'testdata.xlsx'));
    const locators = rebookLocators(page);

    await page.goto(listUrl, { waitUntil: 'domcontentloaded' });
    await locators.workOrderSearch.fill(number);
    await locators.workOrderSearch.press('Enter');
    const workOrder = locators.workOrderRow(number);
    await expect(workOrder).toHaveCount(1);
    await expect(workOrder.locator('[col-id="msdyn_name"] a'))
      .toHaveAttribute('aria-label', number);
    await expect(workOrder.locator('[col-id="msdyn_serviceaccount"] a'))
      .toHaveAttribute('aria-label', /^Harish_customer$/i);
    await expect(workOrder.locator('[col-id="msdyn_systemstatus"] label'))
      .toHaveAttribute('aria-label', 'Open - Unscheduled');
    await workOrder.locator('[col-id="msdyn_name"] a').click();
    await expect(locators.promisedFrom).toBeVisible();

    const today = await page.evaluate(() => new Date().toLocaleDateString('en-GB'));
    for (const [label, input] of [
      ['Time From Promised', locators.promisedFrom],
      ['Time To Promised', locators.promisedTo],
    ] as const) {
      if (await input.inputValue() !== today && !await input.isEditable()) {
        throw new Error(`${label} is not today and is read-only; no booking was submitted.`);
      }
    }

    await openRequirements(page);
    const active = locators.requirementsRows.filter({
      has: page.locator('[col-id="msdyn_status"] a[aria-label="Active"]'),
    });
    await expect(active, 'Expected one existing active resource requirement').toHaveCount(1);
    const oldId = await active.getAttribute('row-id');
    if (!oldId || !/^[0-9a-f-]{36}$/i.test(oldId)) {
      throw new Error('Could not identify the existing requirement.');
    }
    const oldCreated = await active.locator('[col-id="createdon"] label').getAttribute('aria-label');
    const oldCreatedAt = parseGridDateTime(oldCreated);
    await locators.generalTab.click();

    let changed = false;
    for (const input of [locators.promisedFrom, locators.promisedTo]) {
      if (await input.inputValue() !== today) {
        await input.fill(today);
        await input.press('Tab');
        await expect(input).toHaveValue(today);
        changed = true;
      }
    }
    changed = await ensureTerritory(page, 'msdyn_serviceterritory',
      'Scheduling Territory', 'N11A Inverness') || changed;
    changed = await ensureTerritory(page, 'ukf_capacityterritory',
      'Capacity Territory', 'N11A') || changed;
    if (changed) {
      await locators.save.click();
      await expect(page.getByText('- Saved', { exact: true })).toBeVisible();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(locators.promisedFrom).toHaveValue(today);
      await expect(locators.promisedTo).toHaveValue(today);
      await expect(locators.territorySelected('msdyn_serviceterritory')
        .locator('[role="link"]')).toHaveAttribute('aria-label', 'N11A Inverness');
      await expect(locators.territorySelected('ukf_capacityterritory')
        .locator('[role="link"]')).toHaveAttribute('aria-label', 'N11A');
    }

    await locators.moreCommands.click();
    await locators.rebook.click();
    await locators.nextPage.waitFor();
    // Dynamics enables Next Page before the embedded component has finished loading its data.
    await page.waitForTimeout(15_000);
    await locators.nextPage.click();
    await locators.anyEngineer.check();
    const rebookedByValues = {
      Centrica: 'Centrica', Customer: 'Customer', 'Bring Forward': 'BringForward', Office: 'Office',
    };
    await locators.rebookedBy(rebookedByValues[row.rebookedBy]).check();
    await expect(locators.reason.locator('option').filter({ hasText: row.reason }).first())
      .toBeAttached();
    await locators.reason.selectOption({ label: row.reason });
    await locators.note.fill(row.note);
    await expect(locators.dayFrom).toHaveValue(today);
    await locators.search.click();
    await expect(locators.slots.first(), 'No available slots were returned').toBeVisible();
    const selected = locators.slots.nth(randomInt(await locators.slots.count()));
    const selectedSlot = await selected.evaluate((cell) => {
      const row = cell.parentElement;
      const table = cell.closest('table');
      if (!row || !table) throw new Error('Could not read the selected slot table.');
      const index = Array.from(row.children).indexOf(cell);
      return {
        header: table.querySelectorAll('thead th')[index]?.textContent?.trim() || '',
        time: cell.textContent?.trim() || '',
      };
    });
    if (!/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(selectedSlot.time)) {
      throw new Error(`Unexpected slot time "${selectedSlot.time}".`);
    }
    const selectedDate = slotDate(selectedSlot.header, today);
    const confirmationDate = selectedDate.toLocaleDateString('en-GB', {
      timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
    });
    await selected.click();
    await testInfo.attach('Rebook selection before submission', {
      body: JSON.stringify({ workOrder: number, excelRow: row.rowNumber, oldId, ...selectedSlot }),
      contentType: 'application/json',
    });
    console.log(`Submitting one Rebook for ${number}: ${confirmationDate} ${selectedSlot.time}`);
    await locators.submit.click();
    await expect(locators.dialogBody).toContainText('Slot Booking Confirmed.', { timeout: 120_000 });
    await expect(locators.dialogBody).toContainText(confirmationDate);
    await expect(locators.dialogBody).toContainText(selectedSlot.time);
    await locators.close.click();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await openRequirements(page);
    const activeRequirements = locators.requirementsRows.filter({
      has: page.locator('[col-id="msdyn_status"] a[aria-label="Active"]'),
    });
    const newActive = page.locator(`[role="row"][row-id]:not([row-id="${oldId}"]):visible`).filter({
      has: page.locator('[col-id="msdyn_status"] a[aria-label="Active"]'),
    });
    await expect(newActive, 'Expected a new active requirement').toHaveCount(1, { timeout: 120_000 });
    await expect(activeRequirements).toHaveCount(1);
    const newId = await newActive.getAttribute('row-id');
    expect(newId, 'The active requirement must be new').toBeTruthy();
    expect(newId).not.toBe(oldId);
    const created = await newActive.locator('[col-id="createdon"] label').getAttribute('aria-label');
    const createdAt = parseGridDateTime(created);
    expect(createdAt, 'The new requirement must not predate the old requirement')
      .toBeGreaterThanOrEqual(oldCreatedAt);
    const displayDate = selectedDate.toLocaleDateString('en-GB', { timeZone: 'UTC' });
    const [startTime, endTime] = selectedSlot.time.split('-');
    await expect(newActive.locator('[col-id="msdyn_timefrompromised"] label'))
      .toHaveAttribute('aria-label', `${displayDate} ${startTime}`);
    await expect(newActive.locator('[col-id="msdyn_timetopromised"] label'))
      .toHaveAttribute('aria-label', `${displayDate} ${endTime}`);

    await locators.requirementsMore.click();
    await locators.associatedRecords.click();
    await locators.associatedView.click();
    await locators.inactiveView.click();
    const oldRequirement = locators.requirementsRows.filter({
      has: page.locator(`[col-id="msdyn_name"] a[href*="${oldId}"]`),
    });
    await expect(oldRequirement).toHaveCount(1);
    await expect(oldRequirement.locator('[col-id="msdyn_status"] a'))
      .toHaveAttribute('aria-label', 'Completed');
    await testInfo.attach(`Rebook Excel row ${row.rowNumber}`, {
      body: JSON.stringify({ workOrder: number, oldId, oldCreated, newId, created, ...selectedSlot }),
      contentType: 'application/json',
    });
  });
});

async function openRequirements(page: Page): Promise<void> {
  const locators = rebookLocators(page);
  if (await locators.openRequirementsTab.isVisible()) {
    await locators.openRequirementsTab.click();
  } else {
    await locators.moreTabs.click();
    await locators.requirementsTab.click();
  }
}

async function ensureTerritory(page: Page, field: string, label: string,
  expected: string): Promise<boolean> {
  const locators = rebookLocators(page);
  const selected = locators.territorySelected(field);
  const current = selected.locator('[role="link"]');
  if (await current.count() && await current.getAttribute('aria-label') === expected) return false;
  const remove = selected.locator('button[aria-label^="Delete "]');
  if (await remove.count()) await remove.click();
  const input = locators.territoryInput(label);
  await input.fill(expected);
  const option = locators.territoryOption(expected);
  await expect(option, `Expected a unique ${label} named ${expected}`).toHaveCount(1, { timeout: 10_000 });
  await option.click();
  await expect(current).toHaveAttribute('aria-label', expected);
  return true;
}

function parseGridDateTime(value: string | null): number {
  const match = value && /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error(`Unexpected requirement timestamp "${value}".`);
  const [, day, month, year, hour, minute] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day) || date.getHours() !== Number(hour) ||
      date.getMinutes() !== Number(minute)) {
    throw new Error(`Invalid requirement timestamp "${value}".`);
  }
  return date.getTime();
}
