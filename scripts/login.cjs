const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const statePath = path.resolve(
  process.env.DYNAMICS_STORAGE_STATE || path.join(__dirname, '..', 'playwright', '.auth', 'dynamics.json'),
);
const dynamicsUrl =
  'https://fieldopsfit03.crm11.dynamics.com/main.aspx?appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_engineershift&viewid=54cef1a9-414d-4c68-9e1e-414af1df2350&viewType=1039';
let authStage = 'loading credentials';

async function login() {
  if (process.platform !== 'win32') {
    throw new Error('DPAPI credentials require the Windows account and machine that saved them.');
  }

  let credentials;
  try {
    credentials = JSON.parse(execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'credentials.ps1'), '-Mode', 'Read',
    ], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Cannot read or decrypt credentials. Run npm run credentials under this Windows account.');
  }
  console.log('Credentials loaded.');

  let browser;
  try {
    browser = await chromium.launch({ headless: false });
    console.log('Browser launched.');
    authStage = 'opening Dynamics sign-in';
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(dynamicsUrl);
    console.log('Dynamics sign-in page opened.');
    await page.locator('input[type="email"]').fill(credentials.username);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.locator('input[type="password"]').fill(credentials.password);
    credentials.password = '';
    await page.getByRole('button', { name: /^(sign in|log in)$/i }).click();
    authStage = 'completing Dynamics sign-in, MFA, or conditional access';
    console.log('Complete any MFA or conditional-access prompts in the browser (up to 5 minutes).');

    const heading = page.getByRole('heading', { name: 'Active Engineer Shifts', exact: true });
    const staySignedIn = page.getByRole('heading', { name: 'Stay signed in?', exact: true });
    const outcome = await Promise.race([
      heading.waitFor({ state: 'visible', timeout: 300_000 }).then(() => 'signed-in'),
      staySignedIn.waitFor({ state: 'visible', timeout: 300_000 }).then(() => 'stay-signed-in'),
    ]);
    if (outcome === 'stay-signed-in') {
      await page.getByRole('button', { name: 'No', exact: true }).click();
      await heading.waitFor({ state: 'visible', timeout: 300_000 });
    }
    console.log('Dynamics sign-in completed.');
      authStage = 'opening the NPE page';

    const npeUrl =
      'https://fieldopsfit03.crm11.dynamics.com/main.aspx?appid=8786cc33-065f-ea11-a811-000d3abaa548' +
      '&pagetype=entitylist&etn=ukf_nonproductiveevents' +
      '&viewid=6430fed8-44ee-4ea5-8f77-60dbe293fd70&viewType=1039';
    await page.goto(npeUrl);
    console.log('NPE page opened.');
    await page.getByRole('heading', { name: 'Active Non-Productive Event' }).waitFor({
      timeout: 60_000,
    });
    await page.getByRole('menuitem', { name: 'Create NPE', exact: true }).click();
    authStage = 'completing the separate Power Apps component sign-in';
    const signIn = page.getByRole('button', { name: /^sign in$/i });
    await page.waitForFunction(
      () => document.querySelectorAll('button[aria-label="Event Type"]').length > 1 ||
        [...document.querySelectorAll('button')].some(
          (button) => /^sign in$/i.test((button.innerText || '').trim()),
        ),
      undefined,
      { timeout: 30_000 },
    );
    if (await signIn.isVisible()) {
      console.log('Complete the NPE Power Apps component sign-in and MFA in the browser (up to 5 minutes).');
      await signIn.click();
      await page.waitForFunction(
        () => document.querySelectorAll('button[aria-label="Event Type"]').length > 1,
        undefined,
        { timeout: 300_000 },
      );
    }
    console.log('NPE component sign-in completed.');

    mkdirSync(path.dirname(statePath), { recursive: true });
    await context.storageState({ path: statePath });
    console.log('Authenticated session saved. Run npm test to execute the Chromium tests.');
  } finally {
    credentials.password = '';
    if (browser) {
      await browser.close();
    }
  }
}

login().catch((error) => {
  console.error(error.name === 'TimeoutError'
    ? `Authentication timed out during ${authStage}.`
    : `Authentication failed during: ${error.message.split('\n')[0]}`);
  console.error(
    'Login failed. Check your saved credentials, browser installation, and sign-in/MFA prompts. ' +
    'Run npm run credentials to replace credentials or npm run auth to retry. ' +
    'Authentication diagnostics are not printed because they could contain credentials.',
  );
  process.exitCode = 1;
});
