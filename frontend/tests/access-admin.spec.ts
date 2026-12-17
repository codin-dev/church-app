import { expect, test } from '@playwright/test';
import { setupAccess } from './accessFixtures';

test('an admin sees the people list and the role cards', async ({ page }) => {
  await setupAccess(page);
  await page.goto('/dashboard/users');
  await expect(page.getByRole('heading', { name: 'Utilizatori și acces' })).toBeVisible();
  const list = page.getByRole('list', { name: 'Oameni' });
  await expect(list.getByRole('listitem')).toHaveCount(7);
  await expect(page.getByRole('region', { name: 'Roluri' }).getByText('Pastor', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Rol nou' })).toBeVisible();
});

test('the Media chip filters the list and goes into the address', async ({ page }) => {
  await setupAccess(page);
  await page.goto('/dashboard/users');
  await page.getByRole('button', { name: 'Media 2' }).click();
  await expect(page.getByRole('list', { name: 'Oameni' }).getByRole('listitem')).toHaveCount(2);
  await expect(page).toHaveURL(/role=media/);
});

test('"Who can…?" shows the people and the role that gives them the permission', async ({ page }) => {
  await setupAccess(page);
  await page.goto('/dashboard/users');
  const panel = page.getByRole('region', { name: 'Cine poate…?' });
  await panel.getByRole('combobox').fill('Emite');
  await panel.getByRole('option', { name: 'Emite adeverințe' }).click();
  await expect(panel.getByText('Ioan Pop')).toBeVisible();
  await expect(panel.getByText('prin rolul Secretar')).toBeVisible();
});

test('a pastor without the admin role is turned away', async ({ page }) => {
  await setupAccess(page, ['pastor'], ['view_members', 'manage_roles']);
  await page.goto('/dashboard/users');
  await expect(page.getByRole('heading', { name: 'Acces interzis' })).toBeVisible();
});

test.describe('person card', () => {
  test('turning on Media sends the change at once and offers Undo', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?user=4');
    const card = page.getByRole('region', { name: 'Andrei Marin' });
    await expect(card.getByRole('switch', { name: 'Media' })).toBeChecked();
    await card.getByRole('switch', { name: 'Pastor' }).click();
    await expect(page.getByText('Andrei Marin are acum rolul Pastor')).toBeVisible();
    expect(calls.some(c => c.method === 'PUT' && c.path === '/access/users/4/roles/2')).toBe(true);
    await expect(card.getByRole('switch', { name: 'Pastor' })).toBeChecked();

    await page.getByRole('button', { name: 'Anulează' }).click();
    await expect.poll(() => calls.some(c => c.method === 'DELETE' && c.path === '/access/users/4/roles/2')).toBe(true);
    await expect(card.getByRole('switch', { name: 'Pastor' })).not.toBeChecked();
  });

  test('a refusal from the server is shown and the switch stays on', async ({ page }) => {
    await setupAccess(page, ['admin'], [], {
      rejectRevoke: { status: 409, message: 'Trebuie să rămână cel puțin un administrator activ.' },
    });
    await page.goto('/dashboard/users?user=1');
    const card = page.getByRole('region', { name: 'Ion Exemplu' });
    await card.getByRole('switch', { name: 'Administrator' }).click();
    await expect(page.getByText('Trebuie să rămână cel puțin un administrator activ.')).toBeVisible();
    await expect(card.getByRole('switch', { name: 'Administrator' })).toBeChecked();
    await expect(card.getByText('Acces complet — prin rolul Administrator')).toBeVisible();
  });

  test('an account with a placeholder email has no password reset button', async ({ page }) => {
    await setupAccess(page);
    await page.goto('/dashboard/users?user=6');
    const card = page.getByRole('region', { name: 'Maria Radu' });
    await expect(card.getByText('fără email real')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Trimite link de resetare parolă' })).toHaveCount(0);
    await expect(card.getByRole('link', { name: '→ Fișa de membru' })).toHaveAttribute('href', '/dashboard/members/106');
  });

  test('deactivating asks for confirmation first', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?user=5');
    const card = page.getByRole('region', { name: 'Mihai Stan' });
    await card.getByRole('button', { name: 'Dezactivează contul' }).click();
    await expect(page.getByText('Mihai Stan nu va mai putea intra în aplicație. Datele și rolurile rămân.')).toBeVisible();
    expect(calls.some(c => c.path.endsWith('/deactivate'))).toBe(false);
    await page.getByRole('button', { name: 'Da, dezactivează' }).click();
    await expect.poll(() => calls.some(c => c.method === 'POST' && c.path === '/access/users/5/deactivate')).toBe(true);
  });
});

test.describe('invitations and old pages', () => {
  test('inviting someone without a member record sends the chosen roles and says who sets the password', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users');
    await page.getByRole('button', { name: '+ Invită' }).click();
    const dialog = page.getByRole('dialog', { name: 'Invită un om' });
    await dialog.getByRole('tab', { name: 'Fără membru' }).click();
    await dialog.getByLabel('Numele').fill('Dan Lupu');
    await dialog.getByLabel('Email').fill('dan.lupu@example.ro');
    await expect(dialog.getByRole('checkbox', { name: 'Membru' })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: 'Membru' })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: 'Media' }).check();
    await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
    await expect(dialog.getByText('Am trimis invitația pe dan.lupu@example.ro. Dan Lupu își va alege singur parola.')).toBeVisible();
    const invite = calls.find(c => c.method === 'POST' && c.path === '/access/users/invite')!;
    expect(invite.body).toEqual({ email: 'dan.lupu@example.ro', displayName: 'Dan Lupu', roleIds: [7] });
  });

  test('inviting from a member fills in the email from the member record', async ({ page }) => {
    const calls = await setupAccess(page);
    await page.goto('/dashboard/users?invite=1');
    const dialog = page.getByRole('dialog', { name: 'Invită un om' });
    await dialog.getByLabel('Caută membrul').fill('Ana');
    await dialog.getByRole('button', { name: /Ana Pavel/ }).click();
    await expect(dialog.getByLabel('Email')).toHaveValue('ana.pavel@example.ro');
    await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
    await expect(dialog.getByText(/Ana Pavel își va alege singur parola/)).toBeVisible();
    const invite = calls.find(c => c.method === 'POST' && c.path === '/access/users/invite')!;
    expect(invite.body).toEqual({ email: 'ana.pavel@example.ro', memberId: 150, roleIds: [] });
  });

  test('the old roles page sends people to Users and access', async ({ page }) => {
    await setupAccess(page);
    await page.goto('/dashboard/rbac');
    await expect(page).toHaveURL(/\/dashboard\/users$/);
  });

  test('the songs hub requires a confirmation before disconnecting and has no role assignments', async ({ page }) => {
    await setupAccess(page);
    let disconnected = false;
    await page.route('**/api/v1/songs-hub', route => {
      if (route.request().method() === 'DELETE') disconnected = true;
      return route.fulfill({ json: { success: true, data: { connected: !disconnected } } });
    });
    await page.goto('/dashboard/settings/songs-hub');
    await expect(page.getByRole('button', { name: /Adaugă/ })).toHaveCount(0);
    const trigger = page.getByRole('button', { name: 'Deconectează', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Deconectare' });
    await dialog.getByText('Anulează').click();
    expect(disconnected).toBe(false);
    await trigger.click();
    await dialog.getByText('Deconectează').click();
    await expect(page.getByLabel('Cod de conectare')).toBeVisible();
    expect(disconnected).toBe(true);
  });
});
