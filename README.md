# Dynamics Playwright tests

Run `npm run typecheck` to check the TypeScript tests and helpers without
connecting to Dynamics.

Run `npm run test:unit` to check spreadsheet validation without connecting to
Dynamics. Shift text dates must be valid calendar dates in `dd/MM/yyyy` format;
text times must use 24-hour `HH:mm`. Native Excel dates and time fractions
remain supported. Invalid data fails before the tests interact with Dynamics.

## Test data and sessions

- Engineer Shift and NPE may create records, which are not automatically
  deleted. Review the workbook rows and test report before manually cleaning up
  test data; do not delete records belonging to another run or user.
- There is currently no cross-machine run lock. Coordinate with other users
  and CI operators before running against the same Dynamics data. One CI
  worker only limits concurrency within that run; it does not prevent another
  run from starting. A failed or interrupted run may have created records, so
  check the results before retrying.
- Run `npm run credentials` and then `npm run auth` to prepare a session.
  Complete MFA and conditional-access prompts in the browser. The saved
  password is encrypted for the Windows account and machine that stored it;
  the username is not encrypted.
- The saved Playwright session can contain authentication cookies and is not
  encrypted. Keep it private, restrict file access using your organization's
  Windows permissions, and never commit or share it. Run `npm run auth` again
  when it expires; CI needs a separately provisioned, current session file.

## Test reports

Each test run creates a separate HTML report under `playwright-report`, with
one named test result per Excel row, outcomes, and available attachments.
Rows within each workflow run sequentially; a failed row does not skip later
rows. Do not edit the workbook while tests are being discovered or run.
Earlier reports are not overwritten. Open a report with
`npx playwright show-report <report-folder>`.
Set `PLAYWRIGHT_REPORTS_DIR` to change the reports directory. Reports can
contain sensitive business data; restrict access and remove old reports
according to your organization's policies.

## Rebook work order

Rebooking changes Dynamics records and is skipped unless explicitly enabled.
Prepare a current authenticated session, coordinate with other users, and
select an eligible work order for customer `Harish_customer` in
`Open - Unscheduled` status. In the `Rebook` worksheet, provide exactly one
data row under `Schedule for`, `Rebooked By`, `Reason`, and `Note`. The current
test supports `Any Engineer`; `Specific Engineer` requires additional engineer
data that is not present in the worksheet. `Rebooked By` may be `Centrica`,
`Customer`, `Bring Forward`, or `Office`; the reason must be available in the
dialog for that choice.

Run deliberately in PowerShell, replacing the placeholder with the intended order number:

```powershell
$env:RUN_REBOOK_WO = '1'
$env:REBOOK_WORK_ORDER = '<eligible-work-order-number>'
npx playwright test rebook-WO.spec.mts --project=chromium
Remove-Item Env:RUN_REBOOK_WO, Env:REBOOK_WORK_ORDER
```

The test selects a random available slot and submits once. Playwright retries and
`--repeat-each` repetitions are disabled, including on CI, and only the Chromium
project may run it. A failure can still mean that field changes were saved or an appointment was
booked: inspect the work order, requirements, and report before any rerun. The
test stops if promised dates need
updating but are read-only, if the existing active requirement is ambiguous,
or if required data or slots are unavailable. The regular CI pipeline does not
run this test.

## Azure DevOps pipeline

The pipeline in `azure-pipelines.yml` runs the engineer shift, NPE, and Close Post
tests manually on a Windows agent in the `Default` pool. Create an Azure DevOps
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
4. Review `tests\TestData\testdata.xlsx` before running. The engineer
   shift and NPE tests can create Dynamics records; Close Post verifies existing
   records. Avoid overlapping runs against the same data.

The pipeline uses Chromium and runs one worker. Test failures fail the build.
The HTML report is published as the `playwright-report` pipeline artifact,
including on test failure. Download the artifact and open its report folder
with `npx playwright show-report <report-folder>`. Earlier CI reports remain
available subject to Azure DevOps run and artifact retention policies. Restrict
artifact access because reports and traces can contain sensitive business data.
