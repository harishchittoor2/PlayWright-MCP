import type { Page } from '@playwright/test';

export const npeComponentSelectors = {
  eventTypeButtons: 'button[aria-label="Event Type"]',
  buttons: 'button',
  signInTextPattern: '^sign in$',
};

export function loginLocators(page: Page) {
  return {
    email: page.locator('input[type="email"]'),
    password: page.locator('input[type="password"]'),
    next: page.getByRole('button', { name: 'Next', exact: true }),
    submit: page.getByRole('button', { name: /^(sign in|log in)$/i }),
    heading: page.getByRole('heading', { name: 'Active Engineer Shifts', exact: true }),
    staySignedIn: page.getByRole('heading', { name: 'Stay signed in?', exact: true }),
    staySignedInNo: page.getByRole('button', { name: 'No', exact: true }),
    createNpe: page.getByRole('menuitem', { name: 'Create NPE', exact: true }),
    componentSignIn: page.getByRole('button', {
      name: new RegExp(npeComponentSelectors.signInTextPattern, 'i'),
    }),
  };
}

export function engineerShiftLocators(page: Page) {
  return {
    heading: page.getByRole('heading', { name: 'Active Engineer Shifts' }),
    search: page.getByRole('main').getByRole('searchbox'),
    newShift: page.getByRole('menuitem', {
      name: 'New Create a new Engineer Shift record.', exact: true,
    }),
    moreCommands: page.getByRole('menuitem', {
      name: 'More commands for Engineer Shift', exact: true,
    }),
    shiftType: page.getByRole('combobox', { name: 'Shift Type, Lookup', exact: true }),
    shiftTypeOption: (name: string) =>
      page.getByRole('treeitem', { name: `${name}, Yes`, exact: true }),
    startTime: page.getByRole('combobox', { name: 'Start Time', exact: true }),
    resource: page.getByRole('combobox', { name: 'Bookable Resource, Lookup', exact: true }),
    searchResources: page.getByRole('button', {
      name: 'Search records for Bookable Resource, Lookup field', exact: true,
    }),
    resourceOption: (name: string, payrollNumber: string) =>
      page.getByRole('treeitem', { name: `${name}, ${payrollNumber}`, exact: true }),
    date: page.getByRole('combobox', { name: 'Date', exact: true }),
    endTime: page.getByRole('combobox', { name: 'End Time', exact: true }),
    saveAndClose: page.getByRole('menuitem', {
      name: 'Save & Close Save and close this Engineer Shift.', exact: true,
    }),
  };
}

export function npeLocators(page: Page) {
  return {
    heading: page.getByRole('heading', { name: 'Active Non-Productive Event' }),
  };
}

export function rebookLocators(page: Page) {
  const dialog = page.frameLocator('iframe[src*="rebookslot.html"]');
  return {
    workOrderSearch: page.locator('input[aria-label="Work Order Filter by keyword"]'),
    workOrderRow: (number: string) => page.locator('[role="row"]:visible').filter({
      has: page.locator('[col-id="msdyn_name"] a[aria-label]').filter({ hasText: number }),
    }),
    promisedFrom: page.locator('input[aria-label="Time From Promised"]'),
    promisedTo: page.locator('input[aria-label="Time To Promised"]'),
    territorySelected: (field: string) =>
      page.locator(`[data-id="${field}.fieldControl-LookupResultsDropdown_${field}_SelectedRecordList"]`),
    territoryInput: (label: string) => page.locator(`input[aria-label="${label}, Lookup"]`),
    territoryOption: (name: string) =>
      page.locator(`[role="treeitem"][aria-label^="${name},"]`),
    save: page.locator('button[role="menuitem"][aria-label^="Save (CTRL+S)"]'),
    generalTab: page.locator('[role="tab"][aria-label="General"]'),
    moreTabs: page.locator('[role="tab"][aria-label="More Tabs"]'),
    requirementsTab: page.locator('[role="menuitem"][data-id="tablist-tab_12"]'),
    openRequirementsTab: page.locator('[role="tab"][aria-label="Resource Requirements"]'),
    requirementsRows: page.locator('[role="row"][row-id]:visible'),
    requirementsMore: page.locator('button[aria-label="More commands for Resource Requirement"]'),
    associatedRecords: page.locator('[role="menuitem"][aria-label="See the records associated with this view"]'),
    associatedView: page.getByText('Resource Requirement Associated View', { exact: true }),
    inactiveView: page.getByText('Inactive Resource Requirements', { exact: true }),
    moreCommands: page.locator('button[aria-label="More commands for Work Order"]'),
    rebook: page.locator('button[aria-label="Rebook"]'),
    nextPage: dialog.getByRole('button', { name: 'Next Page', exact: true }),
    anyEngineer: dialog.locator('#anyEngineerRadio'),
    rebookedBy: (value: string) => dialog.locator(`input[name="inlineRadioOptions"][value="${value}"]`),
    reason: dialog.locator('#RescheduleReason'),
    note: dialog.locator('#Notes'),
    dayFrom: dialog.locator('#DateFrom'),
    search: dialog.locator('#search'),
    slots: dialog.locator('#slotTable td[onclick*="SlotSelection"]'),
    submit: dialog.locator('#submit'),
    dialogBody: dialog.locator('body'),
    close: dialog.locator('input[type="button"][value="Close"]'),
  };
}
