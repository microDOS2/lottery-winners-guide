import { test, expect, type Page } from '@playwright/test';
import type { Assumptions, Inputs } from '../src/lib/calc';
import type { ScenarioSlot } from '../src/sections/CalculatorView';

async function mockSources(page: Page, options: { fail?: string[] } = {}) {
  await page.route('https://sdmx.oecd.org/**/*', async (route) => {
    const target = route.request().url();
    if (options.fail?.some((part) => target.includes(part))) {
      await route.fulfill({ status: 503, body: 'OECD unavailable' });
      return;
    }
    const header = 'STRUCTURE,STRUCTURE_ID,ACTION,REF_AREA,FREQ,METHODOLOGY,MEASURE,UNIT_MEASURE,EXPENDITURE,ADJUSTMENT,TRANSFORMATION,TIME_PERIOD,OBS_VALUE,OBS_STATUS,UNIT_MULT,BASE_PER,DURABILITY,DECIMALS';
    const row = 'DATAFLOW,OECD.SDD.TPS:DSD_PRICES@DF_PRICES_ALL(1.0),I,USA,M,N,CPI,PA,_T,N,GY,2026-09,3.737685,A,,,,2';
    await route.fulfill({ status: 200, contentType: 'text/csv', body: `${header}\n${row}` });
  });
  await page.route('https://api.allorigins.win/*', async (route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    if (options.fail?.some((part) => target.includes(part))) {
      await route.fulfill({ status: 503, body: 'Source unavailable' });
      return;
    }
    let body = '';
    if (target.includes('fmsbonds')) body = '<html><body>as of 12/03/2026 AAA RATED MUNI BONDS national 10 year 3.45 3.40 national 20 year 4.45 4.40 national 30 year 4.90 4.85</body></html>';
    else if (target.includes('tmt-october')) body = '<html><body>providing an annualized 1.7% contribution to returns</body></html>';
    else if (target.includes('jpmorgan')) body = '<html><body>U.S. large cap equities are expected to return 6.7%</body></html>';
    else if (target.includes('net-investment-income-tax')) body = '<html><body>individual taxpayers are liable for a 3.8 percent Net Investment Income Tax</body></html>';
    else if (target.includes('taxtopics')) body = '<html><body>However, a capital gains rate of 20% applies</body></html>';
    await route.fulfill({ status: 200, contentType: target.includes('fredgraph.csv') ? 'text/csv' : 'text/html', body });
  });
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function fresh(page: Page, options: { fail?: string[] } = {}) {
  await mockSources(page, options);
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

async function modelInflation(page: Page): Promise<number> {
  return (await stored<Assumptions>(page, 'lotteryStack.assumptions')).inflation;
}

function inflated(amount: number, inflation: number, steps: number): number {
  return Math.round(amount * Math.pow(1 + inflation, steps));
}

async function bigYearAmount(page: Page, steps = 3): Promise<number> {
  return inflated(2_000_000, await modelInflation(page), steps);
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

test('one-time event shows visible confirmation and replaces regular withdrawal without double counting', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.setViewportSize({ width: 1222, height: 568 });
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();

  const confirmation = page.getByTestId('event-confirmation');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText('$1,000,000 scheduled withdrawal, replacing the regular $500,000 amount');
  const visible = await confirmation.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0;
  });
  expect(visible).toBe(true);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(1000000);
  const cashCell = page.getByTestId('reports-table').locator('tbody tr').nth(4).locator('td').nth(2);
  await expect(cashCell).toHaveText('$1,000,000');

  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(1000000);
  await page.getByRole('button', { name: 'Review year 5 in the schedule' }).click();
  await expect(page.getByLabel('Withdrawal year 5', { exact: true })).toBeFocused();
});

test('one-time event add mode shows the amount equation and stays idempotent', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('1000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Gift');
  await page.getByLabel('One-time event handling').selectOption('add');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();

  await expect(page.getByTestId('event-confirmation')).toContainText('$500,000 regular withdrawal + $1,000,000 event = $1,500,000 scheduled withdrawal');
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(1500000);
  const cashCell = page.getByTestId('reports-table').locator('tbody tr').nth(4).locator('td').nth(2);
  await expect(cashCell).toHaveText('$1,500,000');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(1500000);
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
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 arithmetic checks passed for your current numbers');
  const reportVisible = await page.getByTestId('assumption-verification-report').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0;
  });
  expect(reportVisible).toBe(true);
  await page.getByLabel('Municipal bond yield percentage').fill('5');
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 arithmetic checks passed for your current numbers');
  await page.getByRole('button', { name: 'Update & verify' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 arithmetic checks passed after update');
  await expect(page.getByTestId('assumption-verification-report')).toContainText('Municipal bond yield: 5.00% → 4.00%');
  const assumptions = await stored<Assumptions>(page, 'lotteryStack.assumptions');
  expect(assumptions.inflation).toBe(0.0374);
  expect(assumptions.muniYield).toBe(0.04);
  await expect(page.getByTestId('external-source-report')).toContainText('Latest retrieved OECD CPI inflation: 3.74%');
  await expect(page.getByTestId('external-source-report').getByRole('link', { name: 'Proof: OECD CPI observations and API proof' })).toHaveAttribute('href', 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/USA.M.N.CPI.PA._T.N.GY?startPeriod=2025-01&endPeriod=2026-12');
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
  await expect(page.getByTestId('assumption-verification-report')).toBeVisible();
  const first = await page.evaluate(() => localStorage.getItem('lotteryStack.lastCalculationCheck'));
  expect(first).toBeTruthy();
  expect(Number.isFinite(Date.parse(first!))).toBe(true);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  const firstVisibleTimestamp = await panelTimestamp.textContent();
  expect(firstVisibleTimestamp).toBe(await footerTimestamp.textContent());
  await expect(page.getByText('Rate set reviewed: December 4, 2026')).toBeVisible();
  await expect(page.getByText(/Rates reviewed: December 4, 2026/i)).toBeVisible();

  await page.reload();
  await fineTune(page);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', first!);
  expect(await panelTimestamp.textContent()).toBe(await footerTimestamp.textContent());

  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Update & verify' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('after update');
  const second = await page.evaluate(() => localStorage.getItem('lotteryStack.lastCalculationCheck'));
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await expect(panelTimestamp.locator('time')).toHaveAttribute('dateTime', second!);
  await expect(footerTimestamp.locator('time')).toHaveAttribute('dateTime', second!);
  expect(await panelTimestamp.textContent()).toBe(await footerTimestamp.textContent());
  expect(await panelTimestamp.textContent()).not.toBe(firstVisibleTimestamp);
  await expect(page.getByText('Rate set reviewed: December 4, 2026')).toBeVisible();
});

test('observed inflation is read-only, source-checked, and updated with proof links', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);

  const inflationInput = page.getByLabel('Observed CPI inflation used in model percentage');
  await expect(inflationInput).toBeDisabled();
  await expect(inflationInput).toHaveValue('3.74');
  await expect(page.getByText(/planning buffer|longer-run PCE inflation target/)).toHaveCount(0);

  await page.evaluate(() => {
    const assumptions = JSON.parse(localStorage.getItem('lotteryStack.assumptions') || '{}');
    assumptions.inflation = 0.03;
    localStorage.setItem('lotteryStack.assumptions', JSON.stringify(assumptions));
  });
  await page.reload();
  await fineTune(page);
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('source-check-inflation')).toContainText('Different from source');
  await expect(page.getByTestId('source-check-inflation')).toContainText('Latest retrieved OECD CPI inflation: 3.74% year over year for September 2026');

  await page.getByRole('button', { name: 'Update & verify' }).click();
  await expect(inflationInput).toHaveValue('3.74');
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).inflation).toBe(0.0374);
  await expect(page.getByTestId('assumption-verification-report')).toContainText('Observed CPI inflation used in model: 3.00% → 3.74%');
  await expect(page.getByTestId('source-check-inflation')).toContainText('Source matches');
  await expect(page.getByTestId('source-check-muniYield')).toContainText('10-year 3.45%');
  await expect(page.getByTestId('source-check-muniYield')).toContainText('30-year 4.90%');
  await expect(page.getByTestId('source-check-eqGrowth')).toContainText('forecast');
  await expect(page.getByTestId('source-check-ppliDraw')).toContainText('Not externally verifiable');
  await expect(page.getByTestId('source-check-ppliDraw')).toContainText('No external source exists for this planner choice');
  await expect(page.getByTestId('source-check-ltcgRate').getByRole('link', { name: 'Proof: IRS Topic 409: 20% top net-capital-gain rate' })).toHaveAttribute('href', 'https://www.irs.gov/taxtopics/tc409');
  await expect(page.getByTestId('source-check-muniYield').getByRole('link', { name: 'Proof: FMS Bonds AAA municipal market yields' })).toHaveAttribute('href', 'https://www.fmsbonds.com/market-yields/');
});

test('source failures are visible and never reported as live matches', async ({ page }) => {
  await fresh(page, { fail: ['DSD_PRICES', 'fmsbonds'] });
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'Verify current numbers' }).click();

  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 arithmetic checks passed');
  await expect(page.getByTestId('source-check-inflation')).toContainText('Live source unavailable');
  await expect(page.getByTestId('source-check-inflation')).toContainText('No live match is claimed');
  await expect(page.getByTestId('source-check-muniYield')).toContainText('Live source unavailable');
  await expect(page.getByTestId('source-check-inflation').getByRole('link', { name: 'Proof: OECD CPI observations and API proof' })).toBeVisible();
});

test('inflation-linked active schedule exposes saved override without applying draft patterns', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByRole('button', { name: 'Off — flat withdrawal', exact: true }).click();

  await page.getByLabel('Event year', { exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Event amount', exact: true }).fill('100000000');
  await page.getByLabel('Event label', { exact: true }).selectOption('Home purchase');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();

  const scheduled = async () => page.locator('[data-withdrawal-year]').evaluateAll((rows) => rows.slice(0, 7).map((row) => ({
    year: row.getAttribute('data-withdrawal-year'),
    amount: row.querySelector('input')?.placeholder,
  })));
  const before = await scheduled();
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await page.getByRole('button', { name: 'One big year (year 5)', exact: true }).click();
  await page.waitForTimeout(200);
  const after = await scheduled();

  expect(after).toEqual(before);
  await expect(page.getByTestId('active-schedule-summary')).toContainText('Active schedule: Inflation-linked at 3.74%');
  await expect(page.getByTestId('active-schedule-overrides')).toContainText('Saved custom amounts: Y5 $100.00M');
  await expect(page.getByTestId('active-schedule-events')).toContainText('Saved event labels: Y5 Home purchase');
  await expect(page.getByText('Draft selected', { exact: true })).toHaveCount(2);
  const inputs = await stored<Inputs>(page, 'lotteryStack.inputs');
  expect(inputs.flatDraw).toBe(false);
  expect(inputs.drawOverrides[5]).toBe(100000000);
  expect(inputs.drawOverrides[6]).toBeUndefined();
});

test('flat active schedule reports no custom amounts before a draft is applied', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await expect(page.getByTestId('active-schedule-summary')).toContainText('Active schedule: Flat dollar withdrawals');
  await expect(page.getByTestId('active-schedule-overrides')).toContainText('Saved custom amounts: None');
  await page.getByRole('button', { name: 'Same amount every year', exact: true }).click();
  await expect(page.getByTestId('active-schedule-summary')).toContainText('Active schedule: Flat dollar withdrawals');
  await expect(page.getByText('Draft selected', { exact: true })).toHaveCount(1);
});

test('all withdrawal-pattern buttons expose impact tooltips without changing selection', async ({ page, browser }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);

  const cases = [
    ['Same amount every year', 'Keeps the same dollar withdrawal every year'],
    ['Grow it with prices', 'The current observed CPI rate is 3.74%'],
    ['More early, less later', 'Pays 1.5× your regular amount for the first 10 years'],
    ['Less early, more later', 'Pays 0.5× your regular amount for the first 10 years'],
    ['One big year (year 5)', 'Uses 4× your regular amount in year 5'],
    ['Just grow for 5 years first', 'Sets years 1–5 to $0'],
  ];
  for (const [label, explanation] of cases) {
    const info = page.getByRole('button', { name: `Explain ${label}`, exact: true });
    await expect(info).toBeVisible();
    await info.hover();
    const tooltip = page.locator('[data-slot="tooltip-content"]:visible').last();
    await expect(tooltip).toContainText(explanation);
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
  }

  const keyboardInfo = page.getByRole('button', { name: 'Explain Same amount every year', exact: true });
  await keyboardInfo.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-slot="tooltip-content"]:visible').last()).toContainText('Inflation reduces what each check can buy');

  const mobileContext = await browser.newContext({ viewport: { width: 320, height: 900 }, hasTouch: true, isMobile: true });
  const mobile = await mobileContext.newPage();
  await fresh(mobile);
  await sample(mobile);
  await mobile.locator('select[aria-label="Sections"]').selectOption('calc');
  await mobile.getByRole('button', { name: 'Explain Grow it with prices', exact: true }).tap();
  const tooltip = mobile.locator('[data-slot="tooltip-content"]:visible').last();
  await expect(tooltip).toContainText('The current observed CPI rate is 3.74%');
  const box = await tooltip.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await mobileContext.close();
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
  const inflation = await modelInflation(page);
  expect(inputs.drawOverrides[10]).toBe(inflated(750000, inflation, 8));
  expect(inputs.drawOverrides[11]).toBe(inflated(750000, inflation, 9));
  expect(inputs.drawOverrides[12]).toBe(inflated(750000, inflation, 10));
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
  expect(inputs.drawOverrides[6]).toBe(await bigYearAmount(page, 4));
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
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe((await bigYearAmount(page)) + 1000000);
  await page.getByRole('button', { name: 'Apply combined schedule' }).click();
  await page.waitForTimeout(100);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe((await bigYearAmount(page)) + 1000000);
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
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe(await bigYearAmount(page));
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
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe((await bigYearAmount(page)) + 1000000);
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
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).drawOverrides[5]).toBe((await bigYearAmount(page)) + 1000000);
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
  expect(inputs.drawOverrides[5]).toBe(await bigYearAmount(page));
  expect(inputs.drawEvents[5]).toBe('My special event');
});

test('saved scenarios restore saved assumptions when opened', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByLabel('Municipal bond yield percentage').fill('5');
  await page.getByRole('button', { name: 'Open A', exact: true }).click();
  await page.waitForTimeout(100);
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).muniYield).toBe(0.04);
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
  const input = page.getByLabel('Municipal bond yield percentage');
  await input.fill('999');
  await expect(page.getByTestId('rate-error')).toContainText('allows 0%–25%');
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).muniYield).toBe(0.04);

  // Also cover an invalid value restored from an older or externally edited saved plan.
  await page.evaluate(() => {
    const assumptions = JSON.parse(localStorage.getItem('lotteryStack.assumptions') || '{}');
    assumptions.muniYield = 9.99;
    localStorage.setItem('lotteryStack.assumptions', JSON.stringify(assumptions));
  });
  await page.reload();
  await fineTune(page);
  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  const report = await page.getByTestId('assumption-verification-report').innerText();
  expect(report).toContain('One or more rates is outside its displayed range');
  expect(report).not.toContain('Every rate is finite and within its displayed range');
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
  await expect(page.getByTestId('assumption-verification-report')).toContainText('6/6 arithmetic checks passed');
});

test('assumption source switches between saved and current comparisons', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.locator('[data-tour="saveA"]').first().click();
  await page.getByLabel('Municipal bond yield percentage').fill('5');
  await page.getByRole('button', { name: 'Compare & decide', exact: true }).click();
  const source = page.getByLabel('Assumption source');
  await source.selectOption('current');
  const currentText = await page.locator('[data-testid="scenario-decision-table"]').innerText();
  await source.selectOption('saved');
  const savedText = await page.locator('[data-testid="scenario-decision-table"]').innerText();
  expect(currentText).not.toBe(savedText);
  await expect(source).toHaveValue('saved');
});


test('every editable assumption enforces its displayed maximum without changing the saved plan', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  const before = await stored<Assumptions>(page, 'lotteryStack.assumptions');
  const fields = [
    ['Municipal bond yield', 'muniYield'],
    ['Policy growth before charges', 'ppliGrowth'],
    ['Policy yearly withdrawal rate', 'ppliDraw'],
    ['Equity growth', 'eqGrowth'],
    ['Stock yearly withdrawal rate', 'eqDraw'],
    ['Equity dividends', 'divYield'],
  ] as const;

  await expect(page.getByText('Permitted range: 0–25%', { exact: true })).toHaveCount(fields.length);
  await expect(page.getByText('Read only', { exact: true })).toHaveCount(2);
  for (const [label, key] of fields) {
    const input = page.getByLabel(`${label} percentage`, { exact: true });
    const previous = await input.inputValue();
    await input.fill('26');
    await expect(page.getByTestId('rate-error')).toContainText(`${label} allows 0%–25%`);
    await expect(page.getByTestId('rate-error')).toContainText('nothing was recalculated');
    await expect(input).toHaveValue(previous);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    expect((await stored<Assumptions>(page, 'lotteryStack.assumptions'))[key]).toBe(before[key]);
  }
  expect(await stored<Assumptions>(page, 'lotteryStack.assumptions')).toEqual(before);

  const boundary = page.getByLabel('Equity growth percentage', { exact: true });
  await boundary.fill('25');
  await expect(page.getByTestId('rate-error')).toHaveCount(0);
  expect((await stored<Assumptions>(page, 'lotteryStack.assumptions')).eqGrowth).toBe(0.25);
});

test('CPI badge distinguishes packaged and retrieved observation months without hidden updates', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  const badge = page.getByTestId('cpi-observation-badge');
  await expect(badge).toHaveText('Packaged observation: September 2026');
  await expect(page.getByText(/OECD inflation is retrieved directly/)).toBeVisible();

  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toBeVisible();
  await expect(badge).toHaveText('Source observation: September 2026');
  expect(await modelInflation(page)).toBe(0.0374);

  await page.unroute('https://sdmx.oecd.org/**/*');
  await page.route('https://sdmx.oecd.org/**/*', async (route) => {
    const header = 'STRUCTURE,STRUCTURE_ID,ACTION,REF_AREA,FREQ,METHODOLOGY,MEASURE,UNIT_MEASURE,EXPENDITURE,ADJUSTMENT,TRANSFORMATION,TIME_PERIOD,OBS_VALUE,OBS_STATUS,UNIT_MULT,BASE_PER,DURABILITY,DECIMALS';
    const row = 'DATAFLOW,OECD.SDD.TPS:DSD_PRICES@DF_PRICES_ALL(1.0),I,USA,M,N,CPI,PA,_T,N,GY,2026-10,4.25,A,,,,2';
    await route.fulfill({ status: 200, contentType: 'text/csv', body: `${header}\n${row}` });
  });
  await page.getByRole('button', { name: 'Update & verify' }).click();
  await expect(page.getByTestId('assumption-verification-report')).toContainText('after update');
  await expect(badge).toHaveText('Source observation: October 2026');
  expect(await modelInflation(page)).toBe(0.0425);
});

test('packaged-source notice retries failed live sources without claiming a match', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  let relayCalls = 0;
  await page.unroute('https://api.allorigins.win/*');
  await page.route('https://api.allorigins.win/*', async (route) => {
    relayCalls += 1;
    await route.fulfill({ status: 503, body: 'Source unavailable' });
  });

  await page.getByRole('button', { name: 'Verify current numbers' }).click();
  await expect(page.getByTestId('packaged-source-notice')).toBeVisible();
  await expect(page.getByTestId('packaged-source-notice')).toContainText('No live match is claimed');
  const firstRoundCalls = relayCalls;
  expect(firstRoundCalls).toBe(10);

  await page.getByRole('button', { name: 'Retry live sources' }).click();
  await expect(page.getByRole('button', { name: 'Retry live sources' })).toBeEnabled();
  expect(relayCalls).toBe(firstRoundCalls + 10);
  expect(await modelInflation(page)).toBe(0.0374);
});

test('PPLI zero-allocation reminder explains the zero charge and clears after allocation', async ({ page }) => {
  await fresh(page);
  await sample(page);
  await fineTune(page);
  await page.getByTitle('The slider sets the split. Click to set your own mix.').click();
  await page.getByRole('button', { name: /Not included — explore private placement life insurance/ }).click();

  const reminder = page.getByTestId('ppli-zero-allocation-reminder');
  await expect(reminder).toBeVisible();
  await expect(reminder).toContainText('Policy allocation is $0');
  await expect(reminder).toContainText('percentage-based insurance charge is therefore $0');

  const policySlider = page.getByRole('slider', { name: 'Insurance policy allocation percentage' });
  await policySlider.focus();
  await policySlider.press('End');
  await expect(reminder).toHaveCount(0);
  expect((await stored<Inputs>(page, 'lotteryStack.inputs')).manual.b).toBe(1);
});

test('welcome and footer share the source-review date and welcome controls meet touch sizing', async ({ page }) => {
  await fresh(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => localStorage.removeItem('lotteryStack.welcomed'));
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Welcome' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Rates reviewed: December 4, 2026');
  await expect(dialog).not.toContainText('Rates verified November 2026');
  expect(await page.locator('footer').innerText()).toMatch(/Rates reviewed: December 4, 2026/i);
  for (const button of await dialog.getByRole('button').all()) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});

test('320px high-frequency navigation controls are at least 44px without page overflow', async ({ page }) => {
  await fresh(page);
  await page.setViewportSize({ width: 320, height: 568 });
  const home = page.getByRole('button', { name: /Lottery Winners guide/ }).first();
  const sections = page.locator('select[aria-label="Sections"]');
  expect((await home.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect((await sections.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await sections.selectOption('calc');
  await page.getByRole('spinbutton', { name: 'Prize amount ($)', exact: true }).waitFor();
  expect((await page.getByRole('button', { name: 'Update & verify' }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect((await page.getByRole('button', { name: 'Verify current numbers' }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
