import { expect, test } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import { readClosePosts } from '../helpers/read-close-post';

declare const Xrm: {
  WebApi: {
    retrieveMultipleRecords: (
      entityLogicalName: string,
      options: string,
    ) => Promise<{ entities: Array<Record<string, string>> }>;
  };
};

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const storageState = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env?.DYNAMICS_STORAGE_STATE ||
  path.resolve(testDirectory, '..', 'playwright', '.auth', 'dynamics.json');
const mobileAppUrl = 'https://fieldopsfit03.crm11.dynamics.com/main.aspx?' +
  'appid=5165579a-f590-ed11-aad1-00224842549b';
const workbookPath = path.resolve(testDirectory, 'TestData', 'engineer-shifts.xlsx');

test.describe('Close Post', () => {
  test.use({ storageState });

  test('verifies completed Close Post rows from Excel', async ({ page }, testInfo) => {
    page.setDefaultTimeout(60_000);
    const rows = await readClosePosts(workbookPath);
    test.setTimeout(120_000 * rows.length);

    for (const row of rows) {
      await test.step(`Excel row ${row.rowNumber}: ${row.customerAccount}`, async () => {
        await page.goto(mobileAppUrl);
        await page.waitForFunction(
          () => typeof Xrm !== 'undefined' && Boolean(Xrm.WebApi),
          null,
          { timeout: 60_000 },
        );

        const result = await page.evaluate(async (requested) => {
          const escape = (value: string) => value.replace(/'/g, "''");
          const today = new Date().toISOString().slice(0, 10);
          const [accounts, resources] = await Promise.all([
            Xrm.WebApi.retrieveMultipleRecords(
              'account',
              `?$select=accountid,name&$filter=name eq '${escape(requested.customerAccount)}'`,
            ),
            Xrm.WebApi.retrieveMultipleRecords(
              'bookableresource',
              `?$select=bookableresourceid,name&$filter=name eq '${escape(requested.resource)}'`,
            ),
          ]);
          const matchingAccounts = accounts.entities.filter(
            (account) => account.name.toLowerCase() === requested.customerAccount.toLowerCase(),
          );
          const matchingResources = resources.entities.filter(
            (resource) => resource.name.toLowerCase() === requested.resource.toLowerCase(),
          );
          const workOrders = [];

          for (const account of matchingAccounts) {
            const records = await Xrm.WebApi.retrieveMultipleRecords(
              'msdyn_workorder',
              `?$select=msdyn_workorderid,msdyn_name,msdyn_systemstatus,msdyn_completedon,` +
                `msdyn_timefrompromised,` +
                `_msdyn_substatus_value,_msdyn_serviceterritory_value,` +
                `_ukf_capacityterritory_value&` +
                `$filter=_msdyn_serviceaccount_value eq ${account.accountid}`,
            );
            for (const workOrder of records.entities) {
              const isCompletedToday =
                workOrder.msdyn_completedon?.slice(0, 10) === today;
              const isPromisedToday =
                workOrder.msdyn_timefrompromised?.slice(0, 10) === today;
              const isExpectedResult =
                workOrder['msdyn_systemstatus@OData.Community.Display.V1.FormattedValue'] ===
                  'Closed - Posted' &&
                workOrder['_msdyn_substatus_value@OData.Community.Display.V1.FormattedValue'] ===
                  'Closed' &&
                workOrder['_msdyn_serviceterritory_value@OData.Community.Display.V1.FormattedValue'] ===
                  requested.schedulingTerritory &&
                workOrder['_ukf_capacityterritory_value@OData.Community.Display.V1.FormattedValue'] ===
                  requested.capacityTerritory;
              if (!isCompletedToday || !isPromisedToday || !isExpectedResult) continue;

              const [bookings, actions] = await Promise.all([
                Xrm.WebApi.retrieveMultipleRecords(
                  'bookableresourcebooking',
                  `?$select=bookableresourcebookingid,_resource_value,_bookingstatus_value&` +
                    `$filter=_msdyn_workorder_value eq ${workOrder.msdyn_workorderid}`,
                ),
                Xrm.WebApi.retrieveMultipleRecords(
                  'msdyn_workorderincident',
                  `?$select=msdyn_workorderincidentid,statuscode&` +
                    `$filter=_msdyn_workorder_value eq ${workOrder.msdyn_workorderid}`,
                ),
              ]);
              const completedBookings = bookings.entities.filter((booking) =>
                matchingResources.some((resource) =>
                  resource.bookableresourceid.toLowerCase() ===
                    booking._resource_value?.toLowerCase()) &&
                booking['_bookingstatus_value@OData.Community.Display.V1.FormattedValue'] ===
                  'Completed',
              );
              workOrders.push({
                id: workOrder.msdyn_workorderid,
                number: workOrder.msdyn_name,
                systemStatus:
                  workOrder['msdyn_systemstatus@OData.Community.Display.V1.FormattedValue'],
                timeFromPromised: workOrder.msdyn_timefrompromised,
                substatus:
                  workOrder['_msdyn_substatus_value@OData.Community.Display.V1.FormattedValue'],
                schedulingTerritory:
                  workOrder['_msdyn_serviceterritory_value@OData.Community.Display.V1.FormattedValue'],
                capacityTerritory:
                  workOrder['_ukf_capacityterritory_value@OData.Community.Display.V1.FormattedValue'],
                completedBookings: completedBookings.map((booking) => ({
                  resource: booking['_resource_value@OData.Community.Display.V1.FormattedValue'],
                  status: booking['_bookingstatus_value@OData.Community.Display.V1.FormattedValue'],
                })),
                actions: actions.entities.map((action) => ({
                  status: action['statuscode@OData.Community.Display.V1.FormattedValue'],
                })),
              });
            }
          }

          return {
            today,
            accountCount: matchingAccounts.length,
            resourceCount: matchingResources.length,
            workOrders,
          };
        }, row);

        expect(result.accountCount, `Account "${row.customerAccount}" must exist`)
          .toBeGreaterThan(0);
        expect(result.resourceCount, `Resource "${row.resource}" must resolve uniquely`)
          .toBe(1);
        expect(result.workOrders, 'Expected one matching work order completed today')
          .toHaveLength(1);

        const [workOrder] = result.workOrders;
        expect(workOrder.systemStatus).toBe('Closed - Posted');
        expect(workOrder.timeFromPromised?.slice(0, 10)).toBe(result.today);
        expect(workOrder.substatus).toBe('Closed');
        expect(workOrder.schedulingTerritory).toBe(row.schedulingTerritory);
        expect(workOrder.capacityTerritory).toBe(row.capacityTerritory);
        expect(workOrder.completedBookings).toHaveLength(1);
        expect(workOrder.completedBookings[0].resource).toBe(row.resource);
        expect(workOrder.completedBookings[0].status).toBe('Completed');
        expect(workOrder.actions.some((action) => action.status === 'Completed'))
          .toBeTruthy();

        await testInfo.attach(`Close Post Excel row ${row.rowNumber}`, {
          body: JSON.stringify({ ...row, result: workOrder }, null, 2),
          contentType: 'application/json',
        });
      });
    }
  });
});
