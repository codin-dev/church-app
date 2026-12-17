import { expect, test } from '@playwright/test';

test('a member can claim an account using the email verification wizard', async ({ page }) => {
  let verificationRequest: Record<string, unknown> | undefined;
  let accountRequest: Record<string, unknown> | undefined;

  await page.route('**/legal/privacy-policy', async route => {
    await route.fulfill({ json: { success: true, data: { version: '2026-01' } } });
  });
  await page.route('**/legal/terms-of-service', async route => {
    await route.fulfill({ json: { success: true, data: { version: '2026-01' } } });
  });
  await page.route('**/certificates/public/verification', async route => {
    verificationRequest = route.request().postDataJSON();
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
          prefill: { applicantName: '', childName: '', childNames: [] },
        },
      },
    });
  });
  await page.route('**/account-claim/eligibility', async route => {
    await route.fulfill({ json: { success: true, data: { eligible: true } } });
  });
  await page.route('**/account-claim/create', async route => {
    accountRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: { success: true, data: { email: 'ana@example.ro' } },
    });
  });

  await page.goto('/claim-account');
  await expect(page.getByRole('heading', { name: 'Activează-ți contul' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pagina principală' })).toHaveAttribute('href', '/');
  await page.getByRole('button', { name: /Email/ }).click();
  await page.getByLabel('Adresă de email').fill('ana@example.ro');
  await expect(page.getByText(/Fiecare email și fiecare telefon poate avea un singur cont/)).toBeVisible();
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await expect(page.getByText('Am trimis un cod')).toBeVisible();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();
  await page.getByRole('button', { name: 'Continuă' }).click();

  await page.getByLabel('Parolă nouă').fill('parola-sigura');
  await page.getByLabel('Confirmă parola').fill('parola-sigura');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Activează contul' }).click();

  await expect(page.getByRole('heading', { name: 'Mulțumim!' })).toBeVisible();
  await expect(page.getByText(/după ce secretarul bisericii o aprobă/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Autentificare' })).toHaveAttribute('href', '/login');
  expect(verificationRequest).toEqual({
    channel: 'email',
    contact: 'ana@example.ro',
    purpose: 'account_claim',
  });
  expect(accountRequest).toMatchObject({
    verificationToken: 'a'.repeat(64),
    password: 'parola-sigura',
    gdprConsent: {
      consentGiven: true,
      privacyPolicyVersion: '2026-01',
      termsVersion: '2026-01',
    },
  });
});

test('a verified contact that is not an active member cannot continue claiming an account', async ({ page }) => {
  const message = 'Datele confirmate nu sunt asociate unui membru activ. Folosește exact emailul sau numărul de telefon din cererea de înscriere ca membru.';

  await page.route('**/legal/privacy-policy', async route => {
    await route.fulfill({ json: { success: true, data: { version: '2026-01' } } });
  });
  await page.route('**/legal/terms-of-service', async route => {
    await route.fulfill({ json: { success: true, data: { version: '2026-01' } } });
  });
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
          prefill: { applicantName: '', childName: '', childNames: [] },
        },
      },
    });
  });
  await page.route('**/account-claim/eligibility', async route => {
    await route.fulfill({
      status: 400,
      json: { success: false, message },
    });
  });

  await page.goto('/claim-account');
  await page.getByRole('button', { name: /Email/ }).click();
  await page.getByLabel('Adresă de email').fill('outsider@example.ro');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await page.getByLabel('Cod de verificare').fill('123456');
  await page.getByRole('button', { name: 'Confirmă codul' }).click();

  // Next.js adds its own role="alert" route announcer; read the page's error box.
  await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
  await expect(page.getByLabel('Parolă nouă')).not.toBeVisible();
});

test('the page names the person the account is for, and sends a shared contact to the secretary', async ({ page }) => {
  const shared = 'Acest email sau număr de telefon este trecut în evidență la mai multe persoane, deci nu poate fi folosit pentru activarea online. Contactează secretarul bisericii sau un administrator al site-ului ca fiecare persoană să aibă propriul email sau telefon.';
  let eligibility: Record<string, unknown> = { status: 200, json: { success: true, data: { eligible: true, name: 'Popescu Ion' } } };
  await page.route('**/legal/privacy-policy', route => route.fulfill({ json: { success: true, data: { version: '1' } } }));
  await page.route('**/legal/terms-of-service', route => route.fulfill({ json: { success: true, data: { version: '1' } } }));
  await page.route('**/certificates/public/verification', route => route.fulfill({
    json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1', reused: false } },
  }));
  await page.route('**/certificates/public/verification/confirm', route => route.fulfill({
    json: { success: true, data: { verificationToken: 'a'.repeat(64), prefill: { applicantName: '', childName: '', childNames: [] } } },
  }));
  await page.route('**/account-claim/eligibility', route => route.fulfill(eligibility));

  const confirmContact = async () => {
    await page.goto('/claim-account');
    await page.getByLabel('Număr de telefon').fill('0722 000 001');
    await page.getByRole('button', { name: 'Trimite codul' }).click();
    await page.getByLabel('Cod de verificare').fill('123456');
    await page.getByRole('button', { name: 'Confirmă codul' }).click();
  };

  await confirmContact();
  await page.getByRole('button', { name: 'Continuă' }).click();
  await expect(page.getByText('Activezi contul pentru:')).toContainText('Popescu Ion');

  eligibility = { status: 400, json: { success: false, message: shared } };
  await confirmContact();
  await expect(page.getByText(shared)).toBeVisible();
  await expect(page.getByLabel('Parolă nouă')).not.toBeVisible();
});

test('a code lost in spam: the page says where to look, and sending again repeats the same code', async ({ page }) => {
  const deliveries = [
    { reused: false, resent: false },
    { reused: true, resent: true },
    { reused: true, resent: false },
  ];
  await page.route('**/legal/privacy-policy', route => route.fulfill({ json: { success: true, data: { version: '1' } } }));
  await page.route('**/legal/terms-of-service', route => route.fulfill({ json: { success: true, data: { version: '1' } } }));
  await page.route('**/certificates/public/verification', route => route.fulfill({
    json: { success: true, data: { challengeId: 'b9ac31fb-3ed0-4462-9bfc-629f9bbce5a1', ...deliveries.shift() } },
  }));

  await page.goto('/claim-account');
  await page.getByLabel('Număr de telefon').fill('0722 000 001');
  // Fake timers only once the page is up, so the one-minute wait can be skipped.
  await page.clock.install();
  // Said before the code is sent too, so nobody thinks the site is broken.
  await expect(page.getByRole('note')).toContainText('Nu găsești codul? Verifică și dosarul Spam.');
  await page.getByRole('button', { name: 'Trimite codul' }).click();
  await expect(page.getByText('Am trimis un cod')).toBeVisible();
  await expect(page.getByRole('note')).toContainText('dosarul de spam al aplicației de mesaje');

  const resend = page.getByRole('button', { name: /Trimite-l din nou|Poți cere din nou/ });
  await expect(resend).toBeDisabled();
  // The countdown sets its next one-second timer only after each render.
  const waitOneMinute = async () => {
    for (let second = 0; second < 61; second++) await page.clock.runFor(1000);
  };
  await waitOneMinute();
  await resend.click();
  await expect(page.getByText('Am retrimis același cod')).toBeVisible();

  await waitOneMinute();
  await resend.click();
  await expect(page.getByText('Codul a fost deja trimis')).toBeVisible();
  await expect(page.getByText(/Codul din mesajele deja primite este în continuare valabil/)).toBeVisible();
});
