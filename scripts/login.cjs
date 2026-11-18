const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const statePath = path.resolve(
  process.env.DYNAMICS_STORAGE_STATE || path.join(__dirname, '..', 'playwright', '.auth', 'dynamics.json'),
);
const dynamicsUrl =
  'https://fieldopsfit03.crm11.dynamics.com/main.aspx?appid=8786cc33-065f-ea11-a811-000d3abaa548&pagetype=entitylist&etn=ukf_engineershift&viewid=54cef1a9-414d-4c68-9e1e-414af1df2350&viewType=1039';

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

  let browser;
  try {
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(dynamicsUrl);
    await page.locator('input[type="email"]').fill(credentials.username);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.locator('input[type="password"]').fill(credentials.password);
    credentials.password = '';
    await page.getByRole('button', { name: /^(sign in|log in)$/i }).click();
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

login().catch(() => {
  console.error(
    'Login failed. Check your saved credentials, browser installation, and sign-in/MFA prompts. ' +
    'Run npm run credentials to replace credentials or npm run auth to retry. ' +
    'Authentication diagnostics are not printed because they could contain credentials.',
  );
  process.exitCode = 1;
});
