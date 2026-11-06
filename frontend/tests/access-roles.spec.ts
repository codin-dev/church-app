import { expect, test } from '@playwright/test';
import { setupAccess } from './accessFixtures';

test.describe('role editor', () => {
  test('raising Media to full on songs shows who gains what before saving', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?editRole=7');
    const songs = page.getByRole('radiogroup', { name: 'Cântări și program serviciu' });
    await songs.getByRole('radio', { name: 'Complet' }).click();
    await page.getByRole('button', { name: 'Salvează' }).click();
    await expect(page.getByText('2 oameni vor primi: Cântări și program serviciu — complet')).toBeVisible();
    await page.getByRole('button', { name: 'Da, salvează' }).click();
    await expect.poll(() => calls.find(c => c.method === 'PUT' && c.path === '/access/roles/7')).toBeTruthy();
    const put = calls.find(c => c.method === 'PUT' && c.path === '/access/roles/7')!;
    expect((put.body as { permissions: string[] }).permissions).toContain('manage_song_categories');
  });

  test('the registry zone offers "poate anula numere" instead of approval', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?editRole=7');
    await expect(page.getByRole('button', { name: '+ poate aproba' })).toHaveCount(1);
    await page.getByRole('button', { name: '+ poate anula numere' }).click();
    await page.getByRole('button', { name: 'Salvează' }).click();
    await expect(page.getByText('2 oameni vor primi: Registru de intrare-ieșire — poate anula numere')).toBeVisible();
    await page.getByRole('button', { name: 'Da, salvează' }).click();
    await expect.poll(() => calls.find(c => c.method === 'PUT' && c.path === '/access/roles/7')).toBeTruthy();
    const put = calls.find(c => c.method === 'PUT' && c.path === '/access/roles/7')!;
    expect((put.body as { permissions: string[] }).permissions).toContain('cancel_registry_numbers');
  });

  test('the Administrator role opens read-only', async ({ page }) => {
    await setupAccess(page);
    await page.goto('/dashboard/users?editRole=1');
    await expect(page.getByText('Acces complet — nu se poate restrânge')).toBeVisible();
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
  });

  test('duplicating Media creates the copy and opens it', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?editRole=7');
    await page.getByRole('button', { name: 'Duplică' }).click();
    await expect(page.getByRole('textbox', { name: 'Numele rolului' })).toHaveValue('Copie a Media');
    expect(calls.some(c => c.method === 'POST' && c.path === '/access/roles/7/duplicate')).toBe(true);
    await expect(page).toHaveURL(/editRole=9/);
  });

  test('a system role such as Pastor has no delete button', async ({ page }) => {
    await setupAccess(page);
    await page.goto('/dashboard/users?editRole=2');
    await expect(page.getByRole('radiogroup', { name: 'Adeverințe' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Șterge' })).toHaveCount(0);
  });
});
