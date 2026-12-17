import { expect, test } from '@playwright/test';
import { MANAGE, setup } from './projectsAdminFixtures';
import { SECRETARY, setupRegistry } from './registryFixtures';

for (const mobile of [false, true]) {
  for (const theme of ['dark', 'light'] as const) {
    test(`confirmation layout, focus and cancellation on ${mobile ? 'mobile' : 'desktop'} in ${theme} mode`, async ({ page }) => {
      const width = mobile ? 375 : 1200;
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const calls = await setup(page, MANAGE);
      await page.goto('/dashboard/projects/1/etape/4');
      const trigger = page.getByRole('button', { name: 'Șterge etapa' });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Ștergi etapa „Grupurile sanitare”?' });
      await expect(dialog.getByText('După ștergere, nu o mai poți recupera.')).toBeVisible();
      await expect(dialog.getByText('Anulează')).toBeFocused();
      const panel = dialog.locator('form');
      await expect(panel).toHaveCSS('background-color', theme === 'dark' ? 'rgb(30, 41, 59)' : 'rgb(255, 255, 255)');
      if (process.env.DIALOG_SCREENS_DIR) {
        await page.screenshot({ path: `${process.env.DIALOG_SCREENS_DIR}/confirmation-${width}-${theme}.png` });
      }
      const box = (await panel.boundingBox())!;
      expect(box.width).toBe(mobile ? width : 448);
      expect(Math.round(box.y + box.height * (mobile ? 1 : .5))).toBe(mobile ? 800 : 400);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      expect(calls.some(call => call.method === 'DELETE')).toBe(false);
    });
  }
}

test('appearance persists and a nested discard dialog preserves edits on cancellation', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/dashboard/registry');
  await page.getByLabel('Aspectul aplicației').selectOption('dark');
  await page.reload();
  await expect(page.getByLabel('Aspectul aplicației')).toHaveValue('dark');
  await page.getByTestId('registry-row').filter({ hasText: 'Convocare' }).getByRole('button', { name: 'Corectează' }).click();
  const field = page.getByLabel('Pentru ce');
  await field.fill('Text modificat');
  await page.keyboard.press('Escape');
  const dialog = page.getByRole('dialog', { name: 'Renunți la modificări?' });
  await dialog.getByText('Anulează').click();
  await expect(field).toHaveValue('Text modificat');
  await page.keyboard.press('Escape');
  await dialog.getByText('Renunță la modificări').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('device name validates inline, saves a trimmed value and shows a non-blocking status', async ({ page }) => {
  await setup(page, MANAGE);
  let name = 'Laptop personal';
  await page.route('**/profile/me', route => route.fulfill({ json: { success: true, data: { fullName: 'Ana Exemplu' } } }));
  await page.route('**/auth/webauthn/config', route => route.fulfill({ json: { success: true, data: { enabled: true } } }));
  await page.route('**/auth/webauthn/credentials', route => route.fulfill({
    json: { success: true, data: [{ id: 2, deviceName: name }] },
  }));
  await page.route('**/auth/webauthn/credentials/2', route => {
    name = route.request().postDataJSON().deviceName;
    return route.fulfill({ json: { success: true } });
  });
  await page.goto('/dashboard/profile');
  await page.getByTitle('Redenumește').click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByLabel('Numele dispozitivului');
  await expect(input).toHaveValue(name);
  await input.fill('   ');
  await input.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('Introdu un nume pentru dispozitiv.');
  await input.fill(' Laptop nou ');
  await input.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Laptop nou')).toBeVisible();
  expect(name).toBe('Laptop nou');
  await expect(page.getByRole('status').filter({ hasText: /redenumit/ })).toBeVisible();
});

test('on a phone a short sheet can be swiped away while an expanded form stays open', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  try {
    await setupRegistry(page, SECRETARY);
    await page.goto('/dashboard/registry');
    const row = page.getByTestId('registry-row').filter({ hasText: 'Convocare' });
    await row.getByRole('button', { name: 'Corectează' }).click();
    const dialog = page.getByRole('dialog');
    const form = dialog.locator('form');
    const swipe = async () => {
      const touch = await page.context().newCDPSession(page);
      const box = (await form.boundingBox())!;
      const start = { x: 120, y: box.y + 24 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, y: start.y + 125 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    };
    await expect(form).toBeVisible();
    await form.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    await swipe();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Cere un număr' }).click();
    await expect(form).toHaveCSS('height', '640px');
    await swipe();
    await expect(dialog).toBeVisible();
  } finally {
    await page.close();
  }
});
