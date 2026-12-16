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
