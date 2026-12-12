// Cloud Run function triggered by the project's budget notifications (Pub/Sub). When the month's
// cost passes the budget, it unlinks the project from its billing account, which stops all paid
// services. Setup and re-enabling: ../gcp.md, "Automatic budget cutoff".
import { CloudBillingClient } from '@google-cloud/billing';
import * as functions from '@google-cloud/functions-framework';
import { handleBudgetNotification } from './decide.js';

const PROJECT_ID = process.env.PROJECT_ID;
const DRY_RUN = process.env.DRY_RUN !== 'false'; // safe default: only log until explicitly armed
const client = new CloudBillingClient();
const name = `projects/${PROJECT_ID}`;

const billing = {
  isEnabled: async () => {
    const [info] = await client.getProjectBillingInfo({ name });
    return Boolean(info.billingEnabled);
  },
  // An empty billing account name unlinks the project (= billing disabled).
  disable: async () => {
    await client.updateProjectBillingInfo({ name, projectBillingInfo: { billingAccountName: '' } });
  },
};

functions.cloudEvent('stopBilling', async (cloudEvent) => {
  if (!PROJECT_ID) throw new Error('PROJECT_ID environment variable is not set');
  const data = JSON.parse(Buffer.from(cloudEvent.data.message.data, 'base64').toString('utf8'));
  await handleBudgetNotification({ data, billing, dryRun: DRY_RUN });
});
