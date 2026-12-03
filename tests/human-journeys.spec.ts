import { test, expect, type Page } from '@playwright/test';
import type { Assumptions, Inputs } from '../src/lib/calc';
import type { ScenarioSlot } from '../src/sections/CalculatorView';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function fresh(page: Page) {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('lotteryStack.welcomed', '1');
  });
  await page.reload();
}

async function sample(page: Page, amount = '100000000') {
  await page.getByLabel('Try a sample by size').selectOption(amount);
  await page.waitForFunction((expected) => JSON.parse(localStorage.getItem('lotteryStack.inputs') || '{}').amount === expected, Number(amount));
}

async function stored<T = unknown>(page: Page, key: string): Promise<T> {
  return page.evaluate((name) => JSON.parse(localStorage.getItem(name) || 'null'), key);
}

async function fineTune(page: Page) {
  await page.getByRole('button', { name: 'Fine-tune', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Prize amount ($)', exact: true }).waitFor();
}

async function startHere(page: Page) {
  await page.getByRole('button', { name: 'Start here', exact: true }).click();
}

async function discardDraft(page: Page) {
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Discard draft and use my active plan' }).click();
}

async function prepareCustomEvents(page: Page) {
  await page.getByLabel('Range start year').fill('1');
  await page.getByLabel('Range end year').fill('1');
  await page.getByLabel('Range amount A').fill('2000000');
  await page.getByRole('button', { name: 'Apply to years 1–1' }).click();
  await page.getByLabel('Event year', { exact: true }).selectOption('8');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('100000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
}

async function shareScenarioA(page: Page, name: string, note: string): Promise<string> {
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByLabel('Name scenario A').fill(name);
  await page.getByLabel('Note for Scenario A').fill(note);
  await page.getByRole('button', { name: 'Share proposed plan' }).click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

test('unapplied draft preferences do not change the active best-fit recommendation', async ({ page }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const scenarios = [
    { name: 'Scenario A', inputs: { ...inputs, mode: 'balanced', dial: 100 } },
    { name: 'Scenario B', inputs: { ...inputs, mode: 'balanced', dial: 0 } },
  ];
  await page.evaluate((value) => {
    localStorage.setItem('lotteryStack.scenarios', JSON.stringify(value));
    localStorage.setItem('lotteryStack.startChoices', JSON.stringify({ risk: 'steady', legacy: 'no', ppli: 'not_now', purchase: 'later' }));
  }, scenarios);
  await page.reload();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await expect(page.getByText('Scenario A fits your choices best')).toBeVisible();

  await startHere(page);
  await page.getByRole('button', { name: /Keep growing/ }).click();
  await page.waitForFunction(() => localStorage.getItem('lotteryStack.startDraft') !== null);
  expect((await stored<{ risk: string }>(page, 'lotteryStack.startChoices')).risk).toBe('steady');
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).dial).toBe(50);

  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await expect(page.getByText('Scenario A fits your choices best')).toBeVisible();
  await startHere(page);
  await discardDraft(page);
  expect(await stored(page, 'lotteryStack.startDraft')).toBeNull();
  await expect(page.getByRole('button', { name: /Protect my income/ })).toHaveAttribute('aria-pressed', 'true');
});

test('draft discard restores active inputs without a full reset', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await page.getByLabel('Winning amount', { exact: true }).fill('20000000');
  await expect(page.getByText(/Draft saved in this browser/)).toBeVisible();
  await fineTune(page);
  await expect(page.getByRole('spinbutton', { name: 'Prize amount ($)', exact: true })).toHaveValue('100000000');
  await startHere(page);
  await discardDraft(page);
  await expect(page.getByLabel('Winning amount', { exact: true })).toHaveValue('100000000');
  expect(await stored(page, 'lotteryStack.startDraft')).toBeNull();
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(100000000);
});

test('custom annual costs reject all-zero itemization and retain entered totals', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await page.getByLabel('Annual-cost scenario', { exact: true }).selectOption('custom');
  const labels = ['Trustee and trust administration', 'Certified public accountant (CPA) and annual tax preparation', 'Attorney, legal, and compliance', 'LLC and registered-agent costs', 'Reporting, custody, and other administration'];
  for (const label of labels) await page.getByLabel(`Start here: ${label}`).fill('0');
  await expect(page.getByText('your itemized annual costs')).toBeVisible();
  await page.getByLabel('Start here: Trustee and trust administration').fill('20000');
  await page.getByRole('button', { name: 'Use this starting plan' }).click();
  await page.waitForTimeout(150);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).annualAdmin).toBe(20000);
});

test('deliberate zero spending survives navigation and application', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await page.getByRole('button', { name: '$0 for now', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use this starting plan' })).toBeVisible();
  await fineTune(page);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).spend).toBe(500000);
  await startHere(page);
  await expect(page.getByRole('button', { name: 'Use this starting plan' })).toBeVisible();
  await page.getByRole('button', { name: 'Use this starting plan' }).click();
  await page.waitForTimeout(150);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).spend).toBe(0);
  await startHere(page);
  await expect(page.getByRole('button', { name: 'Use this starting plan' })).toBeVisible();
});

test('Unicode event labels survive a share-link round trip', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('750000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Other event');
  await page.getByLabel('Custom event label').fill('Café 🚢');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'Copy shareable link' }).click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto(url);
  await page.reload();
  await page.getByRole('button', { name: 'Use this shared plan' }).click();
  await page.waitForTimeout(150);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawEvents?.[5]).toBe('Café 🚢');
});

test('malformed shared links show a safe readable rejection', async ({ page }) => {
  await fresh(page);
  await sample(page, '10000000');
  await page.goto('./#s=%%%%');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Shared plan unavailable' })).toBeVisible();
  await expect(page.getByText('This shared link could not be read.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this shared plan' })).toHaveCount(0);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(10000000);
  await page.getByRole('button', { name: 'Keep my current plan' }).click();
  await expect(page).not.toHaveURL(/#s=/);
});

test('advisor summary includes notes without duplicating default scenario names', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByLabel('Note for Scenario A').fill('Review withdrawal timing with the CPA.');
  await page.getByRole('button', { name: 'Plan Summary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Scenario notes for your advisor' })).toBeVisible();
  await expect(page.getByText('Review withdrawal timing with the CPA.')).toBeVisible();
  await expect(page.getByText('Scenario A — Scenario A')).toHaveCount(0);
});

test('shared comparison stays within a 320px viewport', async ({ page }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const assumptions = await stored<Assumptions>(page, 'lotteryStack.assumptions');
  const shared = { ...inputs, amount: 25000000, spend: 250000 };
  const hash = await page.evaluate((payload) => btoa(JSON.stringify(payload)), { v: 3, inputs: shared, assumptions });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`./#s=${hash}`);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Shared plan preview' })).toBeVisible();
  await expect(page.getByText('Shared − current')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
});


test('explicitly applied preference changes update the active recommendation', async ({ page }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const scenarios = [
    { name: 'Scenario A', inputs: { ...inputs, mode: 'balanced', dial: 100 } },
    { name: 'Scenario B', inputs: { ...inputs, mode: 'balanced', dial: 0 } },
  ];
  await page.evaluate((value) => {
    localStorage.setItem('lotteryStack.scenarios', JSON.stringify(value));
    localStorage.setItem('lotteryStack.startChoices', JSON.stringify({ risk: 'steady', legacy: 'no', ppli: 'not_now', purchase: 'later' }));
  }, scenarios);
  await page.reload();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await expect(page.getByText('Scenario A fits your choices best')).toBeVisible();

  await startHere(page);
  await page.getByRole('button', { name: /Keep growing/ }).click();
  await page.getByRole('button', { name: 'Use this starting plan' }).click();
  await page.waitForTimeout(150);
  expect((await stored<{ risk: string }>(page, 'lotteryStack.startChoices')).risk).toBe('growth');
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).dial).toBe(0);

  await page.evaluate((value) => localStorage.setItem('lotteryStack.scenarios', JSON.stringify(value)), scenarios);
  await page.reload();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await expect(page.getByText('Scenario B fits your choices best')).toBeVisible();
});

test('discard after reload requires confirmation and restores active inputs and preferences', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await page.getByLabel('Winning amount', { exact: true }).fill('20000000');
  await page.getByRole('button', { name: /Keep growing/ }).click();
  await page.getByRole('button', { name: '$0 for now', exact: true }).click();
  await expect(page.getByText(/Draft saved in this browser/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Winning amount', { exact: true })).toHaveValue('20000000');
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(100000000);
  expect((await stored<{ risk: string }>(page, 'lotteryStack.startChoices')).risk).toBe('balanced');

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Discard draft and use my active plan' }).click();
  expect(await stored(page, 'lotteryStack.startDraft')).not.toBeNull();
  await expect(page.getByLabel('Winning amount', { exact: true })).toHaveValue('20000000');

  await discardDraft(page);
  await expect(page.getByLabel('Winning amount', { exact: true })).toHaveValue('100000000');
  await expect(page.getByLabel('Yearly spending amount', { exact: true })).toHaveValue('500000');
  expect(await stored(page, 'lotteryStack.startDraft')).toBeNull();
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(100000000);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).spend).toBe(500000);
  expect((await stored<{ risk: string }>(page, 'lotteryStack.startChoices')).risk).toBe('balanced');
  await expect(page.getByRole('button', { name: /Stay balanced/ })).toHaveAttribute('aria-pressed', 'true');
});

test('advisor summary excludes unapplied draft amounts', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await startHere(page);
  await page.getByLabel('Winning amount', { exact: true }).fill('20000000');
  await expect(page.getByText(/Draft saved in this browser/)).toBeVisible();
  await page.getByRole('button', { name: 'Plan Summary', exact: true }).click();
  const summary = await page.locator('main').innerText();
  expect(summary).toContain('$100,000,000');
  expect(summary).not.toContain('$20,000,000');
});

test('custom scenario names reach comparison and advisor notes', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByLabel('Name scenario A').fill('Conservative');
  await page.getByLabel('Note for Scenario A').fill('Use this as the lower-risk comparison.');
  await page.getByRole('button', { name: 'Plan Summary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Scenario A — Conservative' })).toBeVisible();
  await expect(page.getByText('Use this as the lower-risk comparison.')).toBeVisible();
  await expect(page.getByText('Scenario A — Scenario A')).toHaveCount(0);
});

test('shared preview carries scenario name and note without applying them', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByLabel('Name scenario A').fill('Conservative');
  await page.getByLabel('Note for Scenario A').fill('Why this setup needs advisor review.');
  await page.getByRole('button', { name: 'Share proposed plan' }).click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto(url);
  await page.reload();
  const identity = page.getByTestId('shared-scenario-identity');
  await expect(identity).toBeVisible();
  await expect(identity).toContainText('Scenario A — Conservative');
  await expect(identity).toContainText('Why this setup needs advisor review.');
  await expect(identity).toContainText('Last edited:');
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(100000000);
});


test('deleting and recreating a scenario clears its old custom identity', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByLabel('Name scenario A').fill('Conservative');
  await page.getByLabel('Note for Scenario A').fill('Old plan note');
  await page.getByTitle('Delete scenario A').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Scenario A', exact: true }).click();
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await expect(page.getByLabel('Name scenario A')).toHaveValue('');
  expect(await stored(page, 'lotteryStack.scenarioNames')).toEqual({});
  await page.getByRole('button', { name: 'Plan Summary', exact: true }).click();
  await expect(page.getByText('Conservative')).toHaveCount(0);
});

test('first-time shared-link recipient reaches preview without a welcome overlay', async ({ page, browser }) => {
  await fresh(page);
  await sample(page);
  const url = await shareScenarioA(page, 'Conservative', 'Recipient preview');
  const context = await browser.newContext();
  const recipient = await context.newPage();
  await recipient.goto(url);
  await expect(recipient.getByRole('dialog', { name: 'Welcome' })).toHaveCount(0);
  await expect(recipient.getByRole('heading', { name: 'Shared plan preview' })).toBeVisible();
  await expect(recipient.getByTestId('shared-scenario-identity')).toContainText('Conservative');
  await recipient.getByRole('button', { name: 'Use this shared plan', exact: true }).click();
  await recipient.waitForTimeout(150);
  expect((await stored<Inputs>(recipient, 'lotteryStack.inputs')).amount).toBe(100000000);
  await context.close();
});

test('use and save preserves identity in the first empty slot without overwriting', async ({ page, browser }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const url = await shareScenarioA(page, 'Conservative', 'Preserve this shared note');
  const sourceScenarios = await stored<ScenarioSlot[]>(page, 'lotteryStack.scenarios');
  const sourceUpdatedAt = sourceScenarios[0].updatedAt;
  const context = await browser.newContext();
  const recipient = await context.newPage();
  await recipient.goto('./');
  const ownScenario = { name: 'Scenario A', inputs: { ...inputs, amount: 20000000 }, note: 'My existing plan', updatedAt: new Date().toISOString() };
  await recipient.evaluate((scenario) => {
    localStorage.clear();
    localStorage.setItem('lotteryStack.welcomed', '1');
    localStorage.setItem('lotteryStack.inputs', JSON.stringify(scenario.inputs));
    localStorage.setItem('lotteryStack.scenarios', JSON.stringify([scenario]));
    localStorage.setItem('lotteryStack.scenarioNames', JSON.stringify({ A: 'My current plan' }));
  }, ownScenario);
  await recipient.goto(url);
  await recipient.reload();
  await expect(recipient.getByRole('button', { name: 'Use and save as Scenario B' })).toBeVisible();
  await recipient.getByRole('button', { name: 'Use and save as Scenario B' }).click();
  await recipient.waitForTimeout(150);
  const scenarios = await stored<ScenarioSlot[]>(recipient, 'lotteryStack.scenarios');
  expect(scenarios[0].inputs.amount).toBe(20000000);
  expect(scenarios[1].inputs.amount).toBe(100000000);
  expect(scenarios[1].note).toBe('Preserve this shared note');
  expect(scenarios[1].updatedAt).toBe(sourceUpdatedAt);
  expect((await stored<Record<string, string>>(recipient, 'lotteryStack.scenarioNames')).B).toBe('Conservative');
  await expect(recipient.getByLabel('Name scenario B')).toHaveValue('Conservative');
  await recipient.getByRole('button', { name: 'Plan Summary', exact: true }).click();
  await expect(recipient.getByRole('heading', { name: 'Scenario B — Conservative' })).toBeVisible();
  await expect(recipient.getByText('Preserve this shared note')).toBeVisible();
  await context.close();
});

test('use and save is disabled when every scenario slot is full', async ({ page, browser }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const url = await shareScenarioA(page, 'Conservative', 'No slot available');
  const context = await browser.newContext();
  const recipient = await context.newPage();
  await recipient.goto('./');
  await recipient.evaluate((sourceInputs) => {
    localStorage.clear();
    localStorage.setItem('lotteryStack.welcomed', '1');
    localStorage.setItem('lotteryStack.scenarios', JSON.stringify(Array.from({ length: 5 }, (_, index) => ({ name: `Scenario ${'ABCDE'[index]}`, inputs: sourceInputs }))));
  }, inputs);
  await recipient.goto(url);
  await recipient.reload();
  await expect(recipient.getByRole('button', { name: 'Use and save as a new scenario' })).toBeDisabled();
  await expect(recipient.getByText('All five scenario slots are full. You can still use the plan without saving it, or keep your current plan.')).toBeVisible();
  await expect(recipient.getByRole('button', { name: 'Use this shared plan', exact: true })).toBeEnabled();
  await recipient.getByRole('button', { name: 'Review saved scenarios' }).click();
  await expect(recipient.getByRole('button', { name: 'Back to shared preview' })).toBeVisible();
  await recipient.getByTitle('Delete scenario A').click();
  await recipient.getByRole('alertdialog').getByRole('button', { name: 'Delete Scenario A', exact: true }).click();
  await recipient.getByRole('button', { name: 'Back to shared preview' }).click();
  await expect(recipient.getByRole('button', { name: 'Use and save as Scenario A' })).toBeEnabled();
  await context.close();
});


test('first-time invalid link shows rejection without a welcome overlay', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('./#s=%%%%');
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Welcome' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Shared plan unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep my current plan' }).click();
  await expect(page.locator('section[aria-labelledby="shared-plan-preview-title"]')).toHaveCount(0);
  await expect(page).not.toHaveURL(/#s=/);
  await context.close();
});

test('long Unicode identity and all sharing actions fit a 320px viewport', async ({ page, browser }) => {
  await fresh(page);
  await sample(page);
  const name = '保守🚀'.repeat(12);
  const note = 'Café🚢review '.repeat(40);
  const url = await shareScenarioA(page, name, note);
  const context = await browser.newContext();
  const recipient = await context.newPage();
  await recipient.setViewportSize({ width: 320, height: 900 });
  await recipient.goto(url);
  await recipient.reload();
  const identity = recipient.getByTestId('shared-scenario-identity');
  await expect(identity).toBeVisible();
  await expect(identity).toContainText('保守🚀');
  expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await recipient.evaluate(() => document.body.scrollWidth)).toBe(320);
  const buttons = await recipient.locator('section[aria-labelledby="shared-plan-preview-title"] button').evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right };
  }));
  expect(buttons.every((button) => button.left >= 0 && button.right <= 321)).toBe(true);
  await context.close();
});


test('operating-system reduced motion disables CSS transitions and animations', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('lotteryStack.welcomed', '1');
  });
  await page.reload();
  const styles = await page.locator('button').evaluateAll((buttons) => buttons.map((button) => {
    const style = getComputedStyle(button);
    return { transition: style.transitionDuration, animation: style.animationName };
  }));
  expect(styles.every((style) => style.transition === '0s' && style.animation === 'none')).toBe(true);
  await context.close();
});

test('welcome traps focus and returns it to the first site control on close', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Welcome' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try a sample $100M' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Start with my own numbers' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Try a sample $100M' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Lottery Winners guide/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Start here', exact: true })).toBeFocused();
});


test('verification buttons pass all checks and restore reviewed assumptions', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.setViewportSize({ width: 1222, height: 568 });
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 checks passed for your current numbers');
  const reportVisible = await page.getByTestId('assumption-verification-report').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0;
  });
  expect(reportVisible).toBe(true);
  await page.getByLabel('Inflation percentage').fill('3');
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 checks passed for your current numbers');
  await page.getByRole('button', { name: 'Update & verify' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 checks passed after update');
  await expect(page.getByTestId('assumption-verification-report')).toContainText('Inflation: 3.00% → 2.50%');
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).inflation).toBe(0.025);
});

test('verification buttons share a persistent calculation-check timestamp without changing the review date', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);

  const panelTimestamp = page.getByTestId('panel-last-calculation-check');
  const footerTimestamp = page.getByTestId('footer-last-calculation-check');
  await expect(panelTimestamp).toHaveText('Last calculation check: Not run yet');
  await expect(footerTimestamp).toHaveText('Last calculation check: Not run yet');

  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  const first = await page.evaluate(() => localStorage.getItem('lotteryStack.lastCalculationCheck'));
  expect(first).toBeTruthy();
  expect(Number.isFinite(Date.parse(first!))).toBe(true);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  const firstVisibleTimestamp = await panelTimestamp.textContent();
  expect(firstVisibleTimestamp).toBe(await footerTimestamp.textContent());
  await expect(page.getByText('Model assumptions reviewed: November 24, 2026')).toBeVisible();
  await expect(page.getByText(/Rates reviewed: November 2026/)).toBeVisible();

  await page.reload();
  await fineTune(page);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  expect(await panelTimestamp.textContent()).toBe(await footerTimestamp.textContent());

  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Update & verify' }).click();
  const second = await page.evaluate(() => localStorage.getItem('lotteryStack.lastCalculationCheck'));
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', second!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', second!);
  expect(await panelTimestamp.textContent()).toBe(await footerTimestamp.textContent());
  expect(await panelTimestamp.textContent()).not.toBe(firstVisibleTimestamp);
  await expect(page.getByText('Model assumptions reviewed: November 24, 2026')).toBeVisible();
});

test('flat base and one big year compose without losing existing named events', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('8');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('100000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByLabel('Existing custom amounts').selectOption('keep');
  await expect(page.getByTestId('combined-pattern-ready')).toContainText('Compatible');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.flatDraw).toBe(true);
  expect(inputs.drawOverrides[5]).toBe(2000000);
  expect(inputs.drawEvents[8]).toBe('Home purchase');
  expect(inputs.drawOverrides[8]).toBe(100000);
});

test('base-style conflict requires an explicit base choice', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'Grow it with prices', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Contradiction');
  await expect(page.getByRole('button', { name: 'Apply combined schedule' })).toBeDisabled();
  await page.getByLabel('Base withdrawal style').selectOption('flat');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).flatDraw).toBe(true);
});

test('directional patterns require and honor a split year', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'More early, less later', exact: true }).click();
  await page.getByRole('button', { name: 'Less early, more later', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Needs year ranges');
  await page.getByLabel('Pattern split year').selectOption('11');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[10]).toBe(Math.round(500000 * Math.pow(1.025, 8) * 1.5));
  expect(inputs.drawOverrides[11]).toBe(Math.round(500000 * Math.pow(1.025, 9) * 1.5));
  expect(inputs.drawOverrides[12]).toBe(Math.round(500000 * Math.pow(1.025, 10) * 1.5));
});

test('deferral and big-year conflict resolves by moving the big year', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'Just grow for 5 years first', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Contradiction');
  await page.getByLabel('One big year amount year').selectOption('6');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  for (let year = 1; year <= 5; year++) expect(inputs.drawOverrides[year]).toBe(0);
  expect(inputs.drawOverrides[6]).toBe(Math.round(500000 * Math.pow(1.025, 4) * 4));
});

test('withdrawal composer and conflict controls fit a 320px viewport', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'Grow it with prices', exact: true }).click();
  await page.getByRole('button', { name: 'More early, less later', exact: true }).click();
  await page.getByRole('button', { name: 'Less early, more later', exact: true }).click();
  await expect(page.getByTestId('withdrawal-pattern-composer')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
});


test('same-year add choice shows estimated cash and never double-counts', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Amount collision');
  await page.getByLabel('Same-year amount choice').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(3153781);
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(3153781);
  await expect(page.getByTestId('combined-pattern-ready')).toContainText('Estimated yearly cash');
});

test('same-year keep choice preserves the original custom amount', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByLabel('Same-year amount choice').selectOption('keep');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(1000000);
});

test('same-year replace choice uses the big-year amount', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByLabel('Same-year amount choice').selectOption('replace');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(2153781);
});

test('named combined pattern restores source rules and add resolution', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByLabel('Same-year amount choice').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.getByLabel('Named withdrawal pattern').fill('Collision combo');
  await page.getByRole('button', { name: 'Save named pattern' }).click();
  const patterns = await stored(page, 'lotteryStack.drawPatterns');
  const pattern = patterns[patterns.length - 1];
  expect(pattern.selectedPatterns).toContain('oneoff');
  expect(pattern.resolution.oneoffResolution).toBe('add');
  expect(pattern.resolution.oneoffOriginalAmount).toBe(1000000);
  expect(pattern.rules[5]).toContain('One big year');
  await page.getByRole('button', { name: 'Reset entire schedule' }).click();
  await page.getByLabel('Saved withdrawal patterns').selectOption(pattern.id);
  await page.getByRole('button', { name: 'Apply pattern', exact: true }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(3153781);
});


test('year one of the combined draft shows the actual reserve amount', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByText('Review all 30 draft years').click();
  const rows = page.locator('[data-testid="withdrawal-pattern-composer"] tbody tr');
  await expect(rows).toHaveCount(30);
  const firstYear = await rows.first().innerText();
  expect(firstYear).toContain('$500,000');
  expect(firstYear).toContain('Year 1 reserve');
  expect(firstYear).not.toContain('$0');
});

test('empty selection cannot be applied and draft-only reset clears selection', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await expect(page.getByRole('button', { name: 'Apply combined schedule' })).toBeDisabled();
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Apply combined schedule' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reset entire schedule' }).click();
  await expect(page.locator('section[aria-labelledby="draw-workbench-title"] [aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByText('No patterns selected yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply combined schedule' })).toBeDisabled();
});

test('reset clears collision resolution but allows named-pattern reapplication', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.getByLabel('Same-year amount choice').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.getByLabel('Named withdrawal pattern').fill('Reset and restore');
  await page.getByRole('button', { name: 'Save named pattern' }).click();
  const patterns = await stored(page, 'lotteryStack.drawPatterns');
  const pattern = patterns[patterns.length - 1];
  await page.getByRole('button', { name: 'Reset entire schedule' }).click();
  await expect(page.locator('section[aria-labelledby="draw-workbench-title"] [aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Apply combined schedule' })).toBeDisabled();
  await page.getByLabel('Saved withdrawal patterns').selectOption(pattern.id);
  await page.getByRole('button', { name: 'Apply pattern', exact: true }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(3153781);
});


test('keep preserves existing custom event amounts and year-one override', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await prepareCustomEvents(page);
  await page.getByLabel('Existing custom amounts').selectOption('keep');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[1]).toBe(2000000);
  expect(inputs.drawOverrides[8]).toBe(100000);
  expect(inputs.drawOverrides[5]).toBe(2000000);
  expect(inputs.drawEvents[8]).toBe('Home purchase');
});

test('replace uses combined pattern amounts for existing custom events', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await prepareCustomEvents(page);
  await page.getByLabel('Existing custom amounts').selectOption('replace');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[1]).toBe(500000);
  expect(inputs.drawOverrides[8]).toBe(500000);
  expect(inputs.drawOverrides[5]).toBe(2000000);
});

test('add combines custom and pattern amounts without double counting', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await prepareCustomEvents(page);
  await page.getByLabel('Existing custom amounts').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  let inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[1]).toBe(2500000);
  expect(inputs.drawOverrides[8]).toBe(600000);
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[1]).toBe(2500000);
  expect(inputs.drawOverrides[8]).toBe(600000);
});

test('label-only event receives a warning and preserves its label', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event label year 5').fill('My special event');
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await expect(page.getByTestId('label-only-collision-note')).toContainText('no custom withdrawal amount');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.drawOverrides[5]).toBe(2153781);
  expect(inputs.drawEvents[5]).toBe('My special event');
});

test('saved scenarios restore saved assumptions when opened', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByLabel('Inflation percentage').fill('6');
  await page.getByRole('button', { name: 'Open A', exact: true }).click();
  await page.waitForTimeout(100);
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).inflation).toBe(0.025);
});

test('scenario deletion can be canceled or confirmed', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  await page.getByTitle('Delete scenario A').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await stored(page, 'lotteryStack.scenarios'))[0]).not.toBeNull();
  await page.getByTitle('Delete scenario A').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Scenario A', exact: true }).click();
  expect((await stored(page, 'lotteryStack.scenarios'))[0]).toBeNull();
});

test('invalid rates use failure-specific wording', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Municipal bond yield percentage').fill('999');
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  const report = await page.getByTestId('assumption-verification-report').innerText();
  expect(report).toContain('One or more assumptions is outside its permitted range');
  expect(report).not.toContain('Every assumption is finite and within its permitted range');
});

test('empty updatedAt is rejected without changing the current plan', async ({ page }) => {
  await fresh(page);
  await sample(page);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  const assumptions = await stored<Assumptions>(page, 'lotteryStack.assumptions');
  const payload = { v: 3, inputs, assumptions, scenario: { letter: 'A', name: 'Scenario A', note: 'Dated', updatedAt: '' } };
  const hash = await page.evaluate((value) => btoa(JSON.stringify(value)), payload);
  await page.goto(`./#s=${hash}`);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Shared plan unavailable' })).toBeVisible();
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).amount).toBe(100000000);
});


test('editing after Add requires fresh resolution and uses the new amount', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await prepareCustomEvents(page);
  await page.getByLabel('Withdrawal year 1', { exact: true }).fill('3000000');
  await expect(page.getByRole('alert')).toContainText('Custom withdrawals need a choice');
  await page.getByLabel('Existing custom amounts').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[1]).toBe(3500000);
});

test('editing after named-pattern application also refreshes the original amount', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await prepareCustomEvents(page);
  await page.getByLabel('Named withdrawal pattern').fill('Edit combo');
  await page.getByRole('button', { name: 'Save named pattern' }).click();
  const patterns = await stored(page, 'lotteryStack.drawPatterns');
  const pattern = patterns[patterns.length - 1];
  await page.getByLabel('Saved withdrawal patterns').selectOption(pattern.id);
  await page.getByRole('button', { name: 'Apply pattern', exact: true }).click();
  await page.getByLabel('Withdrawal year 1', { exact: true }).fill('3000000');
  await expect(page.getByRole('alert')).toContainText('Custom withdrawals need a choice');
  await page.getByLabel('Existing custom amounts').selectOption('add');
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[1]).toBe(3500000);
});

test('charitable bunching evaluates AGI instead of displaying template code', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await page.getByRole('button', { name: 'Estate & Legacy', exact: true }).click();
  await page.getByRole('button', { name: '$1M', exact: true }).click();
  await page.getByText('Cash (60% of adjusted gross income)', { exact: true }).click();
  await page.waitForTimeout(100);
  const text = await page.locator('main').innerText();
  expect(text).not.toContain('{fmtCompact');
  expect(text).toContain('$100.00M');
  expect(text).toContain('$60.00M limit');
});

test('negative rates show validation and do not change the saved assumption', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Municipal bond yield percentage').fill('-0.5');
  await expect(page.getByTestId('rate-error')).toContainText('must be non-negative');
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).muniYield).toBe(0.04);
  await page.getByLabel('Municipal bond yield percentage').fill('5');
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 checks passed');
});

test('assumption source switches between saved and current comparisons', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByLabel('Inflation percentage').fill('6');
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  const source = page.getByLabel('Assumption source');
  await source.selectOption('current');
  const currentText = await page.locator('[data-testid="scenario-decision-table"]').innerText();
  await source.selectOption('saved');
  const savedText = await page.locator('[data-testid="scenario-decision-table"]').innerText();
  expect(currentText).not.toBe(savedText);
  await expect(source).toHaveValue('saved');
});
