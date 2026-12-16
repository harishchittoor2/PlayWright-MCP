# Dynamics Playwright tests

Run `npm run typecheck` to check the TypeScript tests and helpers without
connecting to Dynamics.

## Test reports

Each test run creates a separate HTML report under `playwright-report`, with
test case names, outcomes, and available attachments. Earlier reports are not
overwritten. Open a report with `npx playwright show-report <report-folder>`.
Set `PLAYWRIGHT_REPORTS_DIR` to change the reports directory. Reports can
contain sensitive business data; restrict access and remove old reports
according to your organization's policies.

## Azure DevOps pipeline

The pipeline in `azure-pipelines.yml` runs the engineer shift and NPE tests
manually on a Windows agent in the `Default` pool. Create an Azure DevOps
pipeline pointing to this repository and YAML file, then select **Run
pipeline**. YAML push and PR triggers are disabled; Azure Repos branch-policy
build validations must also be left unconfigured for manual-only execution.

Before running:

1. Make sure the selected agent can access Dynamics and download Node.js, npm
   packages, and Playwright's Chromium browser. Every eligible agent in the
   pool must have the session file below, or the pool must be restricted to an
   appropriately configured agent.
2. Authenticate interactively with `npm run credentials` followed by
   `npm run auth`. Securely place the resulting
   `playwright\.auth\dynamics.json` at
   `C:\Automation\PlayWright MCP\CI\auth\dynamics.json` on the agent machine.
   The Windows account running the agent must be able to read it. Change
   `dynamicsStorageState` in the pipeline if a different path is required.
3. Keep the session file private and out of source control. It contains
   authentication material. Renew it when it expires or Dynamics requires
   another interactive sign-in; the pipeline cannot complete MFA.
4. Review `tests\TestData\engineer-shifts.xlsx` before running. Both tests can
   create Dynamics records. Avoid overlapping runs against the same data.

The pipeline uses Chromium and runs one worker. Test failures fail the build.
The HTML report is published as the `playwright-report` pipeline artifact,
including on test failure. Download the artifact and open its report folder
with `npx playwright show-report <report-folder>`. Earlier CI reports remain
available subject to Azure DevOps run and artifact retention policies. Restrict
artifact access because reports and traces can contain sensitive business data.
