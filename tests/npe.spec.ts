import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { npeLocators } from '../helpers/locators';
import { readNpes, parseDate, type NpeData } from '../helpers/read-npes';

const storageState = process.env.DYNAMICS_STORAGE_STATE ||
  path.resolve(__dirname, '..', 'playwright', '.auth', 'dynamics.json');
const listUrl = 'https://fieldopsfit03.crm11.dynamics.com/main.aspx?' +
  'appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_nonproductiveevents' +
  '&viewid=6430fed8-44ee-4ea5-8f77-60dbe293fd70&viewType=1039';

test.use({ storageState });

async function findEvents(page: Page, event: NpeData) {
  const name = `${event.bookableResource}-${event.eventType}-${event.validFrom}`;
  return page.evaluate(async (eventName) => {
    const records = await Xrm.WebApi.retrieveMultipleRecords(
      'ukf_nonproductiveevents',
      `?$select=ukf_name,ukf_validfrom,ukf_validto,ukf_eventreason&` +
      `$filter=ukf_name eq '${eventName.replace(/'/g, "''")}'`,
    );
    return records.entities;
  }, name);
}

async function createEvent(page: Page, event: NpeData) {
  const validFrom = `${parseDate(event.validFrom).toISOString().slice(0, 10)}T` +
    `${event.startTime}:00Z`;
  const validTo = `${parseDate(event.validTo).toISOString().slice(0, 10)}T` +
    `${event.endTime}:00Z`;
  const lookupIds = await page.evaluate(async (requested) => {
    const [types, resources] = await Promise.all([
      Xrm.WebApi.retrieveMultipleRecords(
        'ukf_eventtype',
        `?$select=ukf_eventtypeid,ukf_name&` +
        `$filter=ukf_name eq '${requested.eventType.replace(/'/g, "''")}'`,
      ),
      Xrm.WebApi.retrieveMultipleRecords(
        'bookableresource',
        `?$select=bookableresourceid,name&` +
        `$filter=name eq '${requested.resource.replace(/'/g, "''")}'`,
      ),
    ]);
    return {
      typeIds: types.entities.map((type) => type.ukf_eventtypeid),
      resourceIds: resources.entities.map((resource) => resource.bookableresourceid),
    };
  }, { eventType: event.eventType, resource: event.bookableResource });

  expect(lookupIds.typeIds, `Event type "${event.eventType}" must resolve uniquely`)
    .toHaveLength(1);
  expect(lookupIds.resourceIds, `Resource "${event.bookableResource}" must resolve uniquely`)
    .toHaveLength(1);

  await page.evaluate(async (request) => Xrm.WebApi.createRecord('ukf_nonproductiveevents', {
    'ukf_EventType@odata.bind': `/ukf_eventtypes(${request.typeId})`,
    'ukf_BookableResource@odata.bind': `/bookableresources(${request.resourceId})`,
    ukf_validfrom: request.validFrom,
    ukf_validto: request.validTo,
    ukf_eventreason: request.eventReason,
  }), {
    typeId: lookupIds.typeIds[0],
    resourceId: lookupIds.resourceIds[0],
    validFrom,
    validTo,
    eventReason: event.eventReason,
  });
}

test('ensures NPEs from Excel exist without duplicates', async ({ page }, testInfo) => {
  page.setDefaultTimeout(60_000);
  const events = await readNpes(path.resolve(__dirname, 'TestData', 'engineer-shifts.xlsx'));
  test.setTimeout(240_000 * events.length);
  await page.goto(listUrl);
  await expect(npeLocators(page).heading).toBeVisible({
    timeout: 60_000,
  });

  for (const event of events) {
    await test.step(`Excel row ${event.rowNumber}: ${event.bookableResource}, ${event.eventType}, ` +
      `${event.validFrom} ${event.startTime} to ${event.validTo} ${event.endTime}`, async () => {
      let candidates = await findEvents(page, event);
      const count = candidates.length;
      expect(count, 'Duplicate NPEs found; no record will be created or modified').toBeLessThan(2);
      let outcome = 'Existing event verified';
      if (count === 0) {
        await createEvent(page, event);
        outcome = 'Created and verified';
        await expect.poll(
          () => findEvents(page, event),
          { message: `Expected created NPE for ${event.bookableResource}`, timeout: 60_000 },
        ).toHaveLength(1);
        candidates = await findEvents(page, event);
      }
      const datePrefix = (value: string) => {
        const date = parseDate(value);
        return date.toISOString().slice(0, 10);
      };
      const matching = candidates.filter((candidate) =>
        candidate.ukf_validfrom === `${datePrefix(event.validFrom)}T${event.startTime}:00Z` &&
        candidate.ukf_validto === `${datePrefix(event.validTo)}T${event.endTime}:00Z` &&
        candidate.ukf_eventreason === event.eventReason,
      );
      expect(matching, 'Expected exactly one NPE matching all seven Excel values')
        .toHaveLength(1);
      await testInfo.attach(`NPE Excel row ${event.rowNumber}`, {
        body: JSON.stringify({ ...event, outcome }, null, 2), contentType: 'application/json',
      });
      console.log(`NPE Excel row ${event.rowNumber}: ${outcome}`);
    });
  }
});
