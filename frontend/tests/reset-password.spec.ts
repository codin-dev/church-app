import { expect, test } from '@playwright/test';

test('lets users reveal and hide each password field independently', async ({ page }) => {
  await page.goto(`/reset-password?token=${'a'.repeat(64)}`);
  const password = page.getByLabel('Parolă Nouă', { exact: true });
  const confirmation = page.getByLabel('Confirmă Parola Nouă', { exact: true });
  await password.fill('ExampleTest9');
  await confirmation.fill('ExampleTest9');
  await expect(password).toHaveAttribute('type', 'password');
  await expect(confirmation).toHaveAttribute('type', 'password');

  await page.getByRole('button', { name: 'Afișează parola nouă' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(confirmation).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Afișează confirmarea parolei' }).click();
  await expect(confirmation).toHaveAttribute('type', 'text');

  await page.getByRole('button', { name: 'Ascunde parola nouă' }).click();
  await page.getByRole('button', { name: 'Ascunde confirmarea parolei' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(confirmation).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('ExampleTest9');
  await expect(confirmation).toHaveValue('ExampleTest9');
});

test('shows the server reset error and accepts a fresh link', async ({ page }) => {
  const expiredToken = 'a'.repeat(64);
  const freshToken = 'b'.repeat(64);
  const password = 'ExampleTest9';
  const expiredMessage = 'Linkul de resetare a expirat. Solicită un link nou.';

  await page.route('**/api/v1/auth/reset-password', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    const { token, newPassword } = request.postDataJSON();
    expect(newPassword).toBe(password);
    if (token === expiredToken) {
      await route.fulfill({ status: 400, json: { success: false, message: expiredMessage } });
      return;
    }

    expect(token).toBe(freshToken);
    await route.fulfill({ status: 200, json: { success: true } });
  });

  async function submitReset(token: string) {
    await page.goto(`/reset-password?token=${token}`);
    await page.getByLabel('Parolă Nouă', { exact: true }).fill(password);
    await page.getByLabel('Confirmă Parola Nouă', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Resetează Parola' }).click();
  }

  await submitReset(expiredToken);
  await expect(page.getByText(expiredMessage, { exact: true })).toBeVisible();
  await submitReset(freshToken);
  await expect(page.getByRole('heading', { name: 'Parolă Resetată cu Succes' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
});
