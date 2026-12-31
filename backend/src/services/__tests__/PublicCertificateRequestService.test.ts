import { createHmac } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { client, connect, query, sendVerificationCode, sendEmailVerificationCode } = vi.hoisted(() => ({
  client: { query: vi.fn(), release: vi.fn() },
  connect: vi.fn(),
  query: vi.fn(),
  sendVerificationCode: vi.fn(),
  sendEmailVerificationCode: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  pool: { connect, query },
}));

vi.mock('../../repositories/NotificationQueueRepository', () => ({
  queue: { enqueue: (job: { channel: string }, options: unknown) =>
    (job.channel === 'sms' ? sendVerificationCode : sendEmailVerificationCode)(job, options) },
}));

import { config } from '../../config/env';
import {
  PublicCertificateRequestService,
  PublicCertificateRequestInput,
  validatePublicCertificateRequest,
} from '../PublicCertificateRequestService';

const validRequest: PublicCertificateRequestInput = {
  verificationToken: 'a'.repeat(64),
  certificateType: 'sunday_school_initial',
  applicantName: 'Ana Popescu',
  childName: 'Maria Popescu',
  schoolName: 'Școala Gimnazială nr. 5',
  className: 'a V-a B',
  privacyNoticeAccepted: true,
};

describe('validatePublicCertificateRequest', () => {
  it('accepts a school certificate request without grades', () => {
    expect(() => validatePublicCertificateRequest(validRequest)).not.toThrow();
    expect(() => validatePublicCertificateRequest({ ...validRequest, applicantName: '' })).not.toThrow();
  });

  it('requires dated grades for a certificate with grades', () => {
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      certificateType: 'sunday_school',
      grades: [{ date: '2026-09-15', grade: '10' }],
    })).not.toThrow();
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      certificateType: 'sunday_school',
      grades: [],
    })).toThrow('Adăugați cel puțin o notă');
  });

  it.each([
    { grades: [{ date: '2026-02-30', grade: '10' }] },
    { grades: [{ date: '2099-01-01', grade: '10' }] },
    { grades: [{ date: '2026-01-01', grade: ' ' }] },
    { grades: [null] },
  ])('rejects malformed grade data', ({ grades }) => {
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      certificateType: 'sunday_school',
      grades: grades as PublicCertificateRequestInput['grades'],
    })).toThrow('Verificați data și valoarea');
  });

  it('accepts a boy or girl choice and rejects anything else', () => {
    expect(() => validatePublicCertificateRequest({ ...validRequest, childGender: 'F' })).not.toThrow();
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      childGender: 'X' as PublicCertificateRequestInput['childGender'],
    })).toThrow('băiat sau fată');
  });

  it('requires privacy acknowledgement and rejects unsupported certificate types', () => {
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      privacyNoticeAccepted: false,
    })).toThrow('confirmați informarea');
    expect(() => validatePublicCertificateRequest({
      ...validRequest,
      certificateType: 'membership',
    })).toThrow('nu este disponibil');
  });
});

const rateRow = (overrides: Record<string, unknown> = {}) => ({
  contact_count: '0',
  ip_count: '0',
  contact_retry_minutes: null,
  ip_retry_minutes: null,
  contact_rate_limited: false,
  ...overrides,
});

/** The code the service derives from a challenge's stored seed (see challengeCode). */
const codeFor = (seed: string) => {
  const hash = (value: string) => createHmac('sha256', config.publicCertificate.verificationSecret).update(value).digest('hex');
  return (100000 + parseInt(hash(`otp:${seed}`).slice(0, 12), 16) % 900000).toString();
};

describe('PublicCertificateRequestService verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connect.mockResolvedValue(client);
    query.mockResolvedValue({ rows: [{ exists: true }] });
    sendVerificationCode.mockResolvedValue(true);
    sendEmailVerificationCode.mockResolvedValue(undefined);
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT id') && sql.includes('contact_hash')) return { rows: [] };
      if (sql.includes('AS contact_count')) return { rows: [rateRow()] };
      if (sql.includes('AS sms_count')) return { rows: [{ sms_count: '0' }] };
      return { rows: [] };
    });
  });

  it('accepts only Romanian mobile numbers for SMS verification', async () => {
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('phone', '+14155552671', '127.0.0.1'))
      .rejects.toThrow('număr mobil din România');
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects malformed email addresses before opening a database connection', async () => {
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('email', 'a@b.com,other@example.com', '127.0.0.1'))
      .rejects.toThrow('Adresa de email');
    expect(connect).not.toHaveBeenCalled();
  });

  it.each([
    ['phone', '0712345678', sendVerificationCode],
    ['email', 'member@example.ro', sendEmailVerificationCode],
  ] as const)('does not send an account-claim code to an unlisted %s contact, and answers as if it did', async (channel, contact, deliveryMock) => {
    // Anyone could type any number: a code goes only to a contact the church has on record
    query.mockResolvedValue({ rows: [{ exists: false }] });
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode(channel, contact, '127.0.0.1', 'account_claim'))
      .resolves.toMatchObject({ reused: false });

    expect(deliveryMock).not.toHaveBeenCalled();
  });

  it.each([
    ['phone', '0712345678', sendVerificationCode],
    ['email', 'member@example.ro', sendEmailVerificationCode],
  ] as const)('sends an account-claim code to a %s contact of an active member', async (channel, contact, deliveryMock) => {
    query.mockResolvedValue({ rows: [{ exists: true }] });
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode(channel, contact, '127.0.0.1', 'account_claim'))
      .resolves.toMatchObject({ reused: false });

    expect(deliveryMock).toHaveBeenCalled();
  });

  it('does not send a certificate verification code to a contact that is not a member', async () => {
    query.mockResolvedValue({ rows: [{ exists: false }] });
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('email', 'other@example.ro', '127.0.0.1'))
      .resolves.toMatchObject({ reused: false });

    expect(sendEmailVerificationCode).not.toHaveBeenCalled();
  });

  it('sends a verification email to a matching member email address', async () => {
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('email', 'Member@Example.ro', '127.0.0.1'))
      .resolves.toMatchObject({ reused: false });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("member_status = 'active' AND LOWER(BTRIM(email)) = $1"),
      ['member@example.ro']
    );
    expect(sendEmailVerificationCode).toHaveBeenCalledWith(
      { channel: 'email', challenge: expect.any(String), purpose: 'certificate' },
      { client, urgent: true, ttl: 600 }
    );
  });

  it('sends a new SMS challenge and enforces the shared hourly cap', async () => {
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('phone', '0712345678', '127.0.0.1'))
      .resolves.toMatchObject({ reused: false });

    expect(client.query).toHaveBeenCalledWith(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      ['certificate-global-sms-rate']
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("REGEXP_REPLACE(phone_number, '[^0-9]', '', 'g')"),
      [['40712345678', '0712345678']]
    );
    expect(sendVerificationCode).toHaveBeenCalledWith(
      { channel: 'sms', challenge: expect.any(String), purpose: 'certificate' },
      { client, urgent: true, ttl: 600 }
    );

    vi.clearAllMocks();
    connect.mockResolvedValue(client);
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT id') && sql.includes('contact_hash')) return { rows: [] };
      if (sql.includes('AS contact_count')) return { rows: [rateRow()] };
      if (sql.includes('AS sms_count')) {
        return { rows: [{ sms_count: String(config.publicCertificate.verificationSmsMaxPerHour) }] };
      }
      return { rows: [] };
    });
    const limitedService = new PublicCertificateRequestService();

    await expect(limitedService.sendVerificationCode('phone', '0722222222', '127.0.0.2'))
      .rejects.toThrow('Momentan nu putem trimite SMS-uri');
    expect(sendVerificationCode).not.toHaveBeenCalled();
  });

  it('lets a second person on the same network ask for a code within the same minute', async () => {
    const service = new PublicCertificateRequestService();

    await expect(service.sendVerificationCode('phone', '0712345678', '127.0.0.1')).resolves.toMatchObject({ reused: false });
    const rateSql = String(client.query.mock.calls.find(([sql]) => String(sql).includes('AS contact_count'))?.[0]);
    expect(rateSql).not.toContain('ip_rate_limited');
  });

  it('asks for a minute between codes to the same contact', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT id') && sql.includes('contact_hash')) return { rows: [] };
      if (sql.includes('AS contact_count')) return { rows: [rateRow({ contact_count: '1', contact_rate_limited: true })] };
      return { rows: [] };
    });

    await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
      .rejects.toThrow('Așteptați un minut');
    expect(sendVerificationCode).not.toHaveBeenCalled();
  });

  it('allows five codes an hour per contact, then says when to try again and to check spam', async () => {
    const limited = (count: string) => client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT id') && sql.includes('contact_hash')) return { rows: [] };
      if (sql.includes('AS contact_count')) return { rows: [rateRow({ contact_count: count, contact_retry_minutes: '23' })] };
      if (sql.includes('AS sms_count')) return { rows: [{ sms_count: '0' }] };
      return { rows: [] };
    });

    limited('4');
    await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
      .resolves.toMatchObject({ reused: false });

    limited('5');
    await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
      .rejects.toThrow(/peste aproximativ 23 de minute\. .*dosarul Spam/);
  });

  describe('security review fixes', () => {
    const inserted = () => {
      const call = client.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO certificate_request_verifications'));
      return call?.[1] as unknown[];
    };

    it('derives the code from a stored random seed, never from the challenge id the client gets', async () => {
      const { challengeId } = await new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1');
      const [id, , , , , codeHash, seed] = inserted();
      const sentCode = codeFor(seed as string);
      expect(sendVerificationCode.mock.calls[0][0]).toEqual({ channel: 'sms', challenge: id, purpose: 'certificate' });

      expect(id).toBe(challengeId);
      expect(seed).toMatch(/^[0-9a-f]{64}$/);
      expect(sentCode).not.toBe(codeFor(challengeId));
      const hash = createHmac('sha256', config.publicCertificate.verificationSecret).update(`code:${challengeId}:${sentCode}`).digest('hex');
      expect(codeHash).toBe(hash);
    });

    it('never reuses a challenge whose five attempts are used up', async () => {
      await new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1');
      const active = client.query.mock.calls.find(([sql]) => String(sql).includes('SELECT id, code_seed'));
      expect(String(active?.[0])).toContain('attempts < $2');
      expect(active?.[1]).toEqual([expect.any(String), 5]);
    });

    it('stops new codes for a contact after ten wrong codes in a day', async () => {
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '10', network_failed_attempts: '10', requested: '2' }] };
        return { rows: [] };
      });

      await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
        .rejects.toThrow('prea multe coduri greșite');
      expect(sendVerificationCode).not.toHaveBeenCalled();
    });

    it('stops sending to a contact after fifteen messages in a day', async () => {
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '15' }] };
        if (sql.includes('AS contact_count')) return { rows: [rateRow()] };
        return { rows: [] };
      });

      await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
        .rejects.toThrow('prea multe coduri astăzi');
    });

    it('does not count a code that is never sent against the SMS budget', async () => {
      query.mockResolvedValue({ rows: [{ exists: false }] });

      await new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1');

      expect(inserted()[7]).toBe(0);
      expect(sendVerificationCode).not.toHaveBeenCalled();
    });

    it('stops new codes from a network after twenty wrong codes in a day', async () => {
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '20', requested: '0' }] };
        return { rows: [] };
      });

      await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
        .rejects.toThrow('Din această rețea au fost introduse prea multe coduri greșite');
    });

    describe('answers the same for members and non-members, so membership stays private', () => {
      const outcome = async (member: boolean, limits: { requested?: string; sms?: string; active?: boolean }) => {
        vi.clearAllMocks();
        connect.mockResolvedValue(client);
        sendVerificationCode.mockResolvedValue(true);
        query.mockResolvedValue({ rows: [{ exists: member }] });
        client.query.mockImplementation(async (sql: string) => {
          if (sql.includes('AS failed_attempts')) {
            return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: limits.requested ?? '0' }] };
          }
          if (sql.includes('SELECT id, code_seed') && limits.active) {
            return { rows: [{ id: 'active', code_seed: 'c'.repeat(64), send_count: 1, sent_recently: false }] };
          }
          if (sql.includes('AS contact_count')) return { rows: [rateRow()] };
          if (sql.includes('AS sms_count')) return { rows: [{ sms_count: limits.sms ?? '0' }] };
          return { rows: [] };
        });
        return new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1')
          .then(result => ({ ok: true, reused: result.reused, resent: result.resent }))
          .catch((error: Error & { statusCode?: number }) => ({ ok: false, status: error.statusCode, message: error.message }));
      };
      const full = String(config.publicCertificate.verificationSmsMaxPerHour);

      it.each([
        ['the daily request cap', { requested: '15' }],
        ['the daily request cap on a resend', { requested: '15', active: true }],
        ['a full hourly SMS budget', { sms: full }],
        ['a full hourly SMS budget on a resend', { sms: full, active: true }],
        ['no limit reached', {}],
        ['a resend with no limit reached', { active: true }],
      ])('%s', async (_label, limits) => {
        expect(await outcome(false, limits)).toEqual(await outcome(true, limits));
      });
    });

    it('counts IPv6 senders per /64 network', async () => {
      const service = new PublicCertificateRequestService();
      await service.sendVerificationCode('phone', '0712345678', '2001:db8:aa:1::1');
      const first = inserted()[4];
      vi.clearAllMocks();
      connect.mockResolvedValue(client);
      await service.sendVerificationCode('phone', '0712345679', '2001:db8:aa:1:ffff::2');

      expect(inserted()[4]).toBe(first);
    });

    it('refuses a correct code once the contact has used up the day\'s wrong attempts', async () => {
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT code_hash, attempts')) {
          return { rows: [{ code_hash: '0'.repeat(64), attempts: 0, channel: 'phone', contact: '+40712345678', contact_hash: 'h' }] };
        }
        if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '10' }] };
        return { rows: [] };
      });

      await expect(new PublicCertificateRequestService().verifyCode('0b1c2d3e-4f50-4617-8899-aabbccddeeff', '123456'))
        .rejects.toThrow('prea multe coduri greșite');
    });
  });

  describe('asking again while a code is still valid', () => {
    const challengeId = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';
    const seed = 'c'.repeat(64);
    const activeWith = (overrides: Record<string, unknown>) => client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT id') && sql.includes('contact_hash')) {
        return { rows: [{ id: challengeId, code_seed: seed, send_count: 1, sent_recently: false, ...overrides }] };
      }
      if (sql.includes('AS sms_count')) return { rows: [{ sms_count: '0' }] };
      return { rows: [] };
    });

    it('sends the same code again, so an earlier message that landed in spam still works', async () => {
      activeWith({});

      await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
        .resolves.toEqual({ challengeId, reused: true, resent: true });

      expect(sendVerificationCode).toHaveBeenCalledWith({ challenge: challengeId, channel: 'sms', purpose: 'certificate' }, expect.anything());
      expect(client.query).toHaveBeenCalledWith(expect.stringContaining('SET send_count = send_count + 1'), [challengeId, 1]);
    });

    it('does not resend within a minute, or after three sends', async () => {
      for (const overrides of [{ sent_recently: true }, { send_count: 3 }]) {
        vi.clearAllMocks();
        connect.mockResolvedValue(client);
        activeWith(overrides);

        await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
          .resolves.toEqual({ challengeId, reused: true, resent: false });
        expect(sendVerificationCode).not.toHaveBeenCalled();
        expect(client.query).not.toHaveBeenCalledWith(expect.stringContaining('SET send_count'), expect.anything());
      }
    });

    it('keeps a challenge from before code seeds active without resending a wrong code', async () => {
      activeWith({ code_seed: null });

      await expect(new PublicCertificateRequestService().sendVerificationCode('phone', '0712345678', '127.0.0.1'))
        .resolves.toEqual({ challengeId, reused: true, resent: false });
      expect(sendVerificationCode).not.toHaveBeenCalled();
    });
  });

  it('extends the verified challenge lifetime to 30 minutes for form completion', async () => {
    const service = new PublicCertificateRequestService();
    const challengeId = 'd9f72fab-cd7e-4f56-8bb1-0426e8f66bb9';
    const code = '123456';
    const codeHash = createHmac('sha256', config.publicCertificate.verificationSecret)
      .update(`code:${challengeId}:${code}`)
      .digest('hex');
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT m.full_name')) {
        expect(sql).toContain("m.member_status = 'active'");
        expect(sql).toContain("parent.member_status = 'active'");
        expect(sql).toContain("child.member_status = 'active'");
        expect(sql).toContain("m.birth_date > CURRENT_DATE - INTERVAL '19 years'");
        expect(sql).toContain("child.birth_date > CURRENT_DATE - INTERVAL '19 years'");
        expect(sql).toContain('ARRAY_AGG(DISTINCT parent.full_name ORDER BY parent.full_name)');
        expect(sql).toContain('(fr.member_id = m.id OR fr.related_member_id = m.id)');
        return {
          rows: [{
            full_name: 'Maria Popescu',
            is_child: true,
            parent_names: ['Ana Popescu'],
            child_names: [],
          }],
        };
      }
      return { rows: [] };
    });
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT code_hash')) {
        return {
          rows: [{
            code_hash: codeHash,
            attempts: 0,
            channel: 'phone',
            contact: '+40712345678',
          }],
        };
      }
      return {};
    });

    await expect(service.verifyCode(challengeId, code)).resolves.toMatchObject({
      prefill: {
        applicantName: 'Ana Popescu',
        childName: 'Maria Popescu',
        childNames: [],
      },
    });

    expect(client.query.mock.calls.find(([sql]) => String(sql).includes('SET verified_at'))?.[0])
      .toContain("expires_at = CURRENT_TIMESTAMP + INTERVAL '30 minutes'");
  });

  it('offers linked children under 19 from either family relationship direction', async () => {
    const service = new PublicCertificateRequestService();
    const challengeId = 'd9f72fab-cd7e-4f56-8bb1-0426e8f66bb9';
    const code = '123456';
    const codeHash = createHmac('sha256', config.publicCertificate.verificationSecret)
      .update(`code:${challengeId}:${code}`)
      .digest('hex');
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('AS failed_attempts')) return { rows: [{ failed_attempts: '0', network_failed_attempts: '0', requested: '0' }] };
      if (sql.includes('SELECT code_hash')) {
        return {
          rows: [{
            code_hash: codeHash,
            attempts: 0,
            channel: 'email',
            contact: 'parent@example.ro',
          }],
        };
      }
      return {};
    });
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT m.full_name')) {
        expect(sql).toContain("child.birth_date <= CURRENT_DATE");
        expect(sql).toContain('(fr.member_id = m.id OR fr.related_member_id = m.id)');
        expect(sql).toContain("fr.relationship_type IN ('parent', 'child')");
        expect(sql).toContain('ARRAY_AGG(DISTINCT child.full_name ORDER BY child.full_name)');
        return {
          rows: [{
            full_name: 'Ana Popescu',
            is_child: false,
            parent_names: [],
            child_names: ['Maria Popescu', 'Andrei Popescu'],
            // An adult relative's gender may come back too; only the offered children's are passed on
            child_genders: { 'Maria Popescu': 'F', 'Ion Popescu': 'M' },
          }],
        };
      }
      return { rows: [] };
    });

    await expect(service.verifyCode(challengeId, code)).resolves.toMatchObject({
      prefill: {
        applicantName: 'Ana Popescu',
        childName: '',
        childNames: ['Maria Popescu', 'Andrei Popescu'],
        childGenders: { 'Maria Popescu': 'F' },
      },
    });
  });

  it('prefills the most recent school for the selected child using the verified contact', async () => {
    const service = new PublicCertificateRequestService();
    const verificationToken = 'a'.repeat(64);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT contact, channel')) {
        return { rows: [{ contact: 'parent@example.ro', channel: 'email' }] };
      }
      if (sql.includes('allowed_children')) {
        expect(sql).toContain('matching_members');
        expect(sql).toContain('family_relationships');
        expect(sql).toContain('(fr.member_id = parent.id OR fr.related_member_id = parent.id)');
        expect(sql).toContain("fr.relationship_type IN ('parent', 'child')");
        return { rows: [{ allowed: true }] };
      }
      if (sql.includes('SELECT notes')) {
        return {
          rows: [
            { notes: JSON.stringify({ childName: 'Andrei Popescu', schoolName: 'Other school' }) },
            { notes: JSON.stringify({ childName: 'Maria Popescu', schoolName: 'Latest school' }) },
            { notes: JSON.stringify({ childName: 'Maria Popescu', schoolName: 'Older school' }) },
          ],
        };
      }
      return { rows: [] };
    });

    await expect(service.getSchoolPrefill(verificationToken, ' maria popescu '))
      .resolves.toEqual({ schoolName: 'Latest school' });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('consumed_at IS NULL'), [
      createHmac('sha256', config.publicCertificate.verificationSecret)
        .update(`token:${verificationToken}`)
        .digest('hex'),
    ]);
  });
});
