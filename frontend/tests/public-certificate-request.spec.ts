import { expect, test } from '@playwright/test';

test('a parent can request a school certificate without creating an account', async ({ page }) => {
  let submittedRequest: Record<string, unknown> | undefined;
  await page.setViewportSize({ width: 390, height: 844 });

  await page.route('**/certificates/public/verification', async route => {
    await route.fulfill({
      json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1', reused: false } },
    });
  });
  await page.route('**/certificates/public/verification/confirm', async route => {
    await route.fulfill({
      json: {
        success: true,
        data: {
          verificationToken: 'a'.repeat(64),
          prefill: {
            applicantName: 'Ana Florescu',
            childName: '',
            childNames: ['Maria Florescu', 'Andrei Florescu', 'Ioana Florescu', 'David Florescu'],
          },
        },
      },
    });
  });
  let schoolPrefillRequest: Record<string, unknown> | undefined;
  await page.route('**/certificates/public/requests/school-prefill', async route => {
    schoolPrefillRequest = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: { schoolName: 'Școala anterioară' } } });
  });
  await page.route('**/certificates/public/requests', async route => {
    submittedRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: { success: true, data: { reference: 314 } },
    });
  });

  await page.goto('/');
  await page.getByRole('link', { name: 'Solicită o adeverință' }).click();
  await expect(page.getByRole('heading', { name: 'Solicită o adeverință' })).toBeVisible();
  await page.getByRole('button', { name: /Fără note/ }).click();
  await page.getByRole('button', { name: /Continuă/ }).click();

  await page.getByLabel('Număr de telefon').fill('0712345678');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await expect(page.getByText('Am trimis un cod')).toBeVisible();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();

  await page.getByLabel('Numele părintelui sau tutorelui (opțional)').fill('Ana Florescu');
  await page.getByRole('button', { name: 'Afișează lista copiilor' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(4);
  await page.getByRole('option', { name: 'David Florescu' }).click();
  await expect(page.getByLabel('Numele copilului')).toHaveValue('David Florescu');
  await page.getByLabel('Numele copilului').fill('Nume introdus manual');
  await expect(page.getByRole('status').filter({ hasText: 'Puteți introduce numele copilului manual.' })).toBeVisible();
  await expect(page.getByLabel('Numele copilului')).toHaveValue('Nume introdus manual');
  await page.getByLabel('Numele copilului').fill('Maria');
  await page.getByRole('option', { name: 'Maria Florescu' }).click();
  await page.getByLabel('Numele școlii').focus();
  await expect(page.getByLabel('Numele școlii')).toHaveValue('Școala anterioară');
  expect(schoolPrefillRequest).toEqual({
    verificationToken: 'a'.repeat(64),
    childName: 'Maria Florescu',
  });
  await page.getByLabel('Numele școlii').fill('Școala Gimnazială nr. 5');
  await page.getByText('Fată', { exact: true }).click();
  await page.getByLabel('Clasa copilului').fill('a V-a B');
  await page.getByRole('button', { name: 'Verifică cererea' }).click();

  await expect(page.getByText('Maria Florescu')).toBeVisible();
  await expect(page.getByText(/Personalul bisericii va verifica manual/)).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();

  await expect(page.getByRole('heading', { name: 'Mulțumim!' })).toBeVisible();
  await expect(page.getByText('#314')).toBeVisible();
  expect(submittedRequest).toMatchObject({
    certificateType: 'sunday_school_initial',
    applicantName: 'Ana Florescu',
    children: [{ childName: 'Maria Florescu', childGender: 'F', schoolName: 'Școala Gimnazială nr. 5', className: 'a V-a B' }],
    privacyNoticeAccepted: true,
  });
  expect((submittedRequest!.children as Array<Record<string, unknown>>)[0]).not.toHaveProperty('grades');
});

test('the with-grades option lets the applicant add multiple dated grades', async ({ page }) => {
  let submittedRequest: Record<string, unknown> | undefined;
  await page.route('**/certificates/public/verification', async route => {
    await route.fulfill({
      json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1' } },
    });
  });
  await page.route('**/certificates/public/verification/confirm', async route => {
    await route.fulfill({
      json: {
        success: true,
        data: {
          verificationToken: 'a'.repeat(64),
          prefill: { applicantName: 'Ana Florescu', childName: '', childNames: ['Maria Florescu'] },
        },
      },
    });
  });
  await page.route('**/certificates/public/requests/school-prefill', async route => {
    await route.fulfill({ json: { success: true, data: { schoolName: '' } } });
  });
  await page.route('**/certificates/public/requests', async route => {
    submittedRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: { success: true, data: { reference: 315 } },
    });
  });
  await page.goto('/certificate-request');
  await page.getByRole('button', { name: /Cu note/ }).click();
  await page.getByRole('button', { name: /Continuă/ }).click();
  await page.getByRole('button', { name: /Email/ }).click();
  await page.getByLabel('Adresă de email').fill('parinte@example.ro');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await expect(page.getByText('Am trimis un cod')).toBeVisible();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();

  await page.getByLabel('Numele părintelui sau tutorelui (opțional)').fill('Ana Florescu');
  await page.getByLabel('Numele copilului').fill('Maria Florescu');
  await page.getByLabel('Numele școlii').fill('Școala Gimnazială nr. 5');
  await page.getByText('Fată', { exact: true }).click();
  await page.getByLabel('Clasa copilului').fill('a V-a B');
  await page.getByLabel('Data notei').fill('2026-09-15');
  await page.getByLabel('Nota', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Adaugă notă' }).click();
  await page.getByLabel('Data notei').nth(1).fill('2026-10-01');
  await page.getByLabel('Nota', { exact: true }).nth(1).fill('FB');
  await page.getByRole('button', { name: 'Verifică cererea' }).click();

  await expect(page.getByText('15.09.2026 · 10')).toBeVisible();
  await expect(page.getByText('01.10.2026 · FB')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();
  await expect(page.getByText('#315')).toBeVisible();
  expect(submittedRequest).toMatchObject({
    certificateType: 'sunday_school',
    children: [{
      childName: 'Maria Florescu', childGender: 'F',
      grades: [
        { date: '2026-09-15', grade: '10' },
        { date: '2026-10-01', grade: 'FB' },
      ],
    }],
  });
});

test('a parent asks for three children at once, with the family\'s children added in one click', async ({ page }) => {
  let submittedRequest: Record<string, unknown> | undefined;
  const schools: Record<string, string> = { 'Maria Florescu': 'Școala nr. 5', 'Andrei Florescu': 'Liceul Teoretic' };
  await page.route('**/certificates/public/verification', route => route.fulfill({
    json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1', reused: false } },
  }));
  await page.route('**/certificates/public/verification/confirm', route => route.fulfill({
    json: {
      success: true,
      data: {
        verificationToken: 'a'.repeat(64),
        prefill: { applicantName: 'Ana Florescu', childName: '', childNames: ['Maria Florescu', 'Andrei Florescu', 'Ioana Florescu'] },
      },
    },
  }));
  await page.route('**/certificates/public/requests/school-prefill', async route => {
    const { childName } = route.request().postDataJSON() as { childName: string };
    await route.fulfill({ json: { success: true, data: { schoolName: schools[childName] ?? '' } } });
  });
  await page.route('**/certificates/public/requests', async route => {
    submittedRequest = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { success: true, data: { reference: 401, references: [401, 402, 403] } } });
  });

  await page.goto('/certificate-request');
  await page.getByRole('button', { name: /Fără note/ }).click();
  await page.getByRole('button', { name: /Continuă/ }).click();
  await page.getByLabel('Număr de telefon').fill('0712345678');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();

  await expect(page.getByText('În evidență apar și:')).toContainText('Maria Florescu, Andrei Florescu, Ioana Florescu');
  await page.getByRole('button', { name: 'Adaugă-i în cerere' }).click();
  await expect(page.getByRole('heading', { name: /^Copilul \d$/ })).toHaveCount(3);
  await expect(page.getByText('În evidență apar și:')).toHaveCount(0);

  const names = page.getByLabel('Numele copilului');
  await expect(names).toHaveCount(3);
  await expect(names.nth(0)).toHaveValue('Maria Florescu');
  await expect(page.getByLabel('Numele școlii').nth(0)).toHaveValue('Școala nr. 5');
  await expect(page.getByLabel('Numele școlii').nth(1)).toHaveValue('Liceul Teoretic');
  await page.getByLabel('Numele școlii').nth(2).fill('Școala nr. 12');
  for (const [index, className] of ['a V-a B', 'a IX-a A', 'a II-a C'].entries()) {
    await page.getByLabel('Clasa copilului').nth(index).fill(className);
  }

  await page.getByRole('button', { name: 'Elimină Ioana Florescu' }).click();
  await expect(names).toHaveCount(2);
  await page.getByRole('button', { name: '+ Adaugă încă un copil' }).click();
  await names.nth(2).fill('Ioana Florescu');
  await page.getByLabel('Numele școlii').nth(2).fill('Școala nr. 12');
  await page.getByText('Fată', { exact: true }).nth(0).click();
  await page.getByText('Băiat', { exact: true }).nth(1).click();
  await page.getByText('Fată', { exact: true }).nth(2).click();
  await page.getByLabel('Clasa copilului').nth(2).fill('a II-a C');

  await page.getByRole('button', { name: 'Verifică cererea' }).click();
  await expect(page.getByText('3 adeverințe, câte una pentru fiecare copil:')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Trimite cele 3 cereri' }).click();

  await expect(page.getByRole('heading', { name: 'Mulțumim!' })).toBeVisible();
  await expect(page.getByText('Andrei Florescu: #402')).toBeVisible();
  expect(submittedRequest).toMatchObject({
    applicantName: 'Ana Florescu',
    children: [
      { childName: 'Maria Florescu', childGender: 'F', schoolName: 'Școala nr. 5', className: 'a V-a B' },
      { childName: 'Andrei Florescu', schoolName: 'Liceul Teoretic', className: 'a IX-a A' },
      { childName: 'Ioana Florescu', schoolName: 'Școala nr. 12', className: 'a II-a C' },
    ],
  });
});

test('the same child twice is caught before the review step', async ({ page }) => {
  await page.route('**/certificates/public/verification', route => route.fulfill({
    json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1', reused: false } },
  }));
  await page.route('**/certificates/public/verification/confirm', route => route.fulfill({
    json: { success: true, data: { verificationToken: 'a'.repeat(64), prefill: { applicantName: '', childName: '', childNames: [] } } },
  }));
  await page.route('**/certificates/public/requests/school-prefill', route => route.fulfill({ json: { success: true, data: { schoolName: '' } } }));

  await page.goto('/certificate-request');
  await page.getByRole('button', { name: /Fără note/ }).click();
  await page.getByRole('button', { name: /Continuă/ }).click();
  await page.getByLabel('Număr de telefon').fill('0712345678');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();
  await page.getByRole('button', { name: '+ Adaugă încă un copil' }).click();
  for (const index of [0, 1]) {
    await page.getByLabel('Numele copilului').nth(index).fill(index ? 'maria florescu' : 'Maria Florescu');
    await page.getByLabel('Numele școlii').nth(index).fill('Școala nr. 5');
    await page.getByText('Fată', { exact: true }).nth(index).click();
    await page.getByLabel('Clasa copilului').nth(index).fill('a V-a');
  }
  await page.getByRole('button', { name: 'Verifică cererea' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'apare de mai multe ori' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Verificați înainte de trimitere' })).toHaveCount(0);
});
