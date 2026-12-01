# Dynamics Playwright tests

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
Playwright reports and traces are kept on the agent rather than published as
pipeline artifacts; they can contain sensitive business data and should be
protected and cleaned up according to your organization's policies.
