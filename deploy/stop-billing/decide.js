// The kill switch's decision, kept separate from Google's APIs so it can be tested locally.

/**
 * Handles one budget notification (the JSON that Cloud Billing publishes to Pub/Sub).
 *   data:      { costAmount, budgetAmount, budgetDisplayName, currencyCode, ... }
 *   billing:   { isEnabled(): Promise<boolean>, disable(): Promise<void> }
 *   dryRun:    true = only log what would happen
 * Returns a short description of what it did (also logged).
 */
export async function handleBudgetNotification({ data, billing, dryRun, log = console.log }) {
  const cost = Number(data.costAmount);
  const budget = Number(data.budgetAmount);
  const summary =
    `${data.budgetDisplayName ?? 'budget'}: ${cost} of ${budget} ${data.currencyCode ?? ''}`.trim();

  if (!Number.isFinite(cost) || !Number.isFinite(budget)) {
    log(`Ignoring a message without cost/budget amounts (${summary})`);
    return 'ignored';
  }
  if (cost <= budget) {
    log(`Under budget, nothing to do (${summary})`);
    return 'under-budget';
  }
  if (!(await billing.isEnabled())) {
    log(`Over budget, but billing is already disabled (${summary})`);
    return 'already-disabled';
  }
  if (dryRun) {
    log(`DRY RUN: over budget, billing WOULD be disabled now (${summary})`);
    return 'dry-run';
  }
  await billing.disable();
  log(`Over budget: billing DISABLED for the project (${summary})`);
  return 'disabled';
}
