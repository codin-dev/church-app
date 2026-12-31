import { beforeEach, describe, expect, it, vi } from 'vitest';

const { client, connect, poolQuery, member } = vi.hoisted(() => ({
  client: { query: vi.fn(), release: vi.fn() },
  connect: vi.fn(),
  poolQuery: vi.fn(),
  member: {
    id: 42,
    full_name: 'Ana Florescu',
    email: ' Member@Example.ro ',
    church_position: null,
    is_registered_member: true,
    matches_application: true,
  },
}));

vi.mock('../../config/database', () => ({
  pool: { connect, query: poolQuery },
}));

vi.mock('../../repositories/MemberRepository', () => ({
  MemberRepository: class {},
}));

vi.mock('../../repositories/UserRepository', () => ({
  UserRepository: class {},
}));

vi.mock('../../utils/smsService', () => ({
  smsService: {},
}));

vi.mock('../EmailService', () => ({
  EmailService: class {},
}));

const { accountClaimRequested } = vi.hoisted(() => ({ accountClaimRequested: vi.fn() }));
vi.mock('../approvalNotifier', () => ({ notifyApplicant: vi.fn(), certificateApplicant: vi.fn(), notifyApprovers: accountClaimRequested }));

import { AccountClaimService } from '../AccountClaimService';
import { isPlaceholderEmail } from '../../access/format';

describe('AccountClaimService eligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connect.mockResolvedValue(client);
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT channel, contact')) {
        return { rows: [{ channel: 'email', contact: 'member@example.ro' }] };
      }
      if (sql.includes('SELECT m.id, m.full_name')) {
        return { rows: [member] };
      }
      if (sql.includes('FROM users WHERE LOWER(BTRIM(email))')) {
        return { rows: [{ member_id: null }] };
      }
      return { rows: [] };
    });
  });

  it('blocks an account already using the verified email even when it has no member_id', async () => {
    const service = new AccountClaimService();

    await expect(service.checkClaimEligibility('a'.repeat(64)))
      .rejects.toThrow('Acest cont a fost deja activat. Încercați să vă autentificați.');

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT member_id FROM users WHERE LOWER(BTRIM(email))'),
      ['Member@Example.ro']
    );
  });

  it('requires a unique active member matching the verified email', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT channel, contact')) {
        return { rows: [{ channel: 'email', contact: 'member@example.ro' }] };
      }
      if (sql.includes('SELECT m.id, m.full_name')) {
        return { rows: [] };
      }
      return { rows: [] };
    });
    const service = new AccountClaimService();

    await expect(service.checkClaimEligibility('a'.repeat(64)))
      .rejects.toThrow('Datele confirmate nu sunt asociate unui membru activ.');

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("m.member_status = 'active' AND LOWER(BTRIM(m.email)) = $1"),
      ['member@example.ro']
    );
    expect(client.query.mock.calls.find(([sql]) => String(sql).includes('SELECT m.id, m.full_name'))?.[0])
      .toContain('LOWER(BTRIM(rr.email)) = $1');
  });

  describe('a contact several people share', () => {
    const parent = { ...member, email: null };
    const child = { id: 43, full_name: 'Ioana Florescu', email: null, church_position: null, is_registered_member: false, matches_application: true };
    const spouse = { ...member, id: 44, full_name: 'Maria Florescu', email: null };
    const state = { rows: [] as unknown[], accounts: [] as number[], pending: [] as number[] };
    const eligibility = () => new AccountClaimService().checkClaimEligibility('a'.repeat(64));

    beforeEach(() => {
      state.accounts = [];
      state.pending = [];
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'phone', contact: '+40722000001' }] };
        if (sql.includes('SELECT m.id, m.full_name')) return { rows: state.rows };
        if (sql.includes('WHERE member_id = ANY')) {
          return { rows: [
            ...state.accounts.map(member_id => ({ member_id, approval_status: 'approved' })),
            ...state.pending.map(member_id => ({ member_id, approval_status: 'pending' })),
          ] };
        }
        return { rows: [] };
      });
    });

    it('belongs to the registered parent, never to the dependent listed with it', async () => {
      state.rows = [parent, child];
      await expect(eligibility()).resolves.toMatchObject({ name: 'Ana Florescu' });

      state.accounts = [42];
      await expect(eligibility()).rejects.toThrow('este deja folosit de un cont');
    });

    it('tells a second claimant that the account already waits for approval', async () => {
      state.rows = [parent];
      state.pending = [42];
      await expect(eligibility()).rejects.toThrow(
        'Există deja o cerere de activare pentru acest cont. Așteaptă aprobarea secretarului bisericii.'
      );
    });

    it('still lets the parent in when the dependent already has an account', async () => {
      state.rows = [parent, child];
      state.accounts = [43];
      await expect(eligibility()).resolves.toMatchObject({ name: 'Ana Florescu' });
    });

    it('lets a record whose application gives another contact block the others, and claim nothing', async () => {
      state.rows = [{ ...parent, matches_application: false }, child];
      await expect(eligibility()).rejects.toThrow('Contactează secretarul bisericii sau un administrator');

      state.rows = [{ ...parent, matches_application: false }];
      await expect(eligibility()).rejects.toThrow('Datele confirmate nu sunt asociate unui membru activ.');
    });

    it('sends spouses, or dependents on their own, to the secretary', async () => {
      state.rows = [parent, spouse];
      await expect(eligibility()).rejects.toThrow('Contactează secretarul bisericii sau un administrator');

      state.rows = [child, { ...child, id: 45 }];
      await expect(eligibility()).rejects.toThrow('Contactează secretarul bisericii sau un administrator');
    });
  });

  it('logs a phone claim in with the phone when the member\'s email belongs to someone else', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'phone', contact: '+40722000002' }] };
      if (sql.includes('SELECT m.id, m.full_name')) {
        return { rows: [{ ...member, id: 43, email: 'parent@example.ro', is_registered_member: false }] };
      }
      if (sql.includes('SELECT m.id, m.is_registered_member')) {
        return { rows: [{ id: 42, is_registered_member: true, has_account: false }, { id: 43, is_registered_member: false, has_account: false }] };
      }
      return { rows: [] };
    });

    await new AccountClaimService().checkClaimEligibility('a'.repeat(64));

    const loginChecks = client.query.mock.calls
      .filter(([sql]) => String(sql).includes('WHERE LOWER(BTRIM(email)) = LOWER(BTRIM($1)) LIMIT 1'))
      .map(([, params]) => (params as unknown[])[0]);
    expect(loginChecks).toEqual(['40722000002@temp.invalid', '40722000002@temp.church.ro']);
  });

  it('new placeholder accounts use a reserved domain', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'phone', contact: '+40722000002' }] };
      if (sql.includes('SELECT m.id, m.full_name')) return { rows: [{ ...member, email: null }] };
      if (sql.includes('SELECT m.id, m.is_registered_member')) {
        return { rows: [{ id: 42, is_registered_member: true, has_account: false }] };
      }
      return { rows: [] };
    });

    const result = await new AccountClaimService().checkClaimEligibility('a'.repeat(64));

    expect(result.needsEmail).toBe(true);
    const logins = client.query.mock.calls
      .filter(([sql]) => String(sql).includes('WHERE LOWER(BTRIM(email))'))
      .map(([, params]) => String((params as unknown[])[0]));
    expect(logins.every((login) => login.endsWith('@temp.invalid') || login.endsWith('@temp.church.ro'))).toBe(true);
    expect(logins[0]).toMatch(/@temp\.invalid$/);
  });

  it('existing placeholder accounts still resolve', async () => {
    client.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'phone', contact: '+40722000002' }] };
      if (sql.includes('SELECT m.id, m.full_name')) return { rows: [{ ...member, email: null }] };
      if (sql.includes('SELECT m.id, m.is_registered_member')) {
        return { rows: [{ id: 42, is_registered_member: true, has_account: false }] };
      }
      if (sql.includes('WHERE LOWER(BTRIM(email))') && params?.[0] === '40722000002@temp.church.ro') {
        return { rows: [{ member_id: 42 }] };
      }
      return { rows: [] };
    });

    const result = await new AccountClaimService().checkClaimEligibility('a'.repeat(64));

    // The old-format account is recognized as taken, so the member-id fallback is used.
    const logins = client.query.mock.calls
      .filter(([sql]) => String(sql).includes('WHERE LOWER(BTRIM(email))'))
      .map(([, params]) => String((params as unknown[])[0]));
    expect(logins).toContain('40722000002@temp.church.ro');
    expect(logins).toContain('membru42@temp.invalid');
    expect(result.needsEmail).toBe(true);
    expect(isPlaceholderEmail('40722000002@temp.church.ro')).toBe(true);
    expect(isPlaceholderEmail('40722000002@temp.invalid')).toBe(true);
    expect(isPlaceholderEmail('ana@example.ro')).toBe(false);
  });

  it('requires the verified phone to match the approved membership application too', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT channel, contact')) {
        return { rows: [{ channel: 'phone', contact: '+40712345678' }] };
      }
      if (sql.includes('SELECT m.id, m.full_name')) {
        return { rows: [] };
      }
      return { rows: [] };
    });
    const service = new AccountClaimService();

    await expect(service.checkClaimEligibility('a'.repeat(64)))
      .rejects.toThrow('Datele confirmate nu sunt asociate unui membru activ.');

    expect(client.query.mock.calls.find(([sql]) => String(sql).includes('SELECT m.id, m.full_name'))?.[0])
      .toContain("REGEXP_REPLACE(rr.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])");
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("m.member_status = 'active'"),
      [['40712345678', '0712345678']]
    );
  });
});

describe('AccountClaimService account from a verified contact', () => {
  const ROLE_IDS: Record<string, number> = { member: 40, pastor: 20 };

  beforeEach(() => {
    vi.clearAllMocks();
    connect.mockResolvedValue(client);
    client.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'email', contact: 'member@example.ro' }] };
      if (sql.includes('SELECT m.id, m.full_name')) return { rows: [{ ...member, church_position: 'Pastor' }] };
      if (sql.includes('INSERT INTO users')) return { rows: [{ id: 77 }] };
      // The member's position is a servant type that leads the church, whatever it is called
      if (sql.includes('FROM servant_types')) return { rows: [{ id: 1, name: params[0], leads_church: true }] };
      if (sql.includes('FROM roles WHERE name')) {
        const id = ROLE_IDS[params[0] as string];
        return { rows: id ? [{ id, display_name: params[0] === 'pastor' ? 'Pastor' : 'Membru' }] : [] };
      }
      if (sql.includes('INSERT INTO user_roles')) return { rowCount: 1, rows: [] };
      return { rows: [] };
    });
  });

  it('answers a claim that lost a race to the unique index with the already-activated message', async () => {
    const base = client.query.getMockImplementation()!;
    client.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO users')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      return base(sql, params);
    });

    await expect(new AccountClaimService().createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', {
      consentGiven: true, ipAddress: '127.0.0.1', privacyPolicyVersion: '1', termsVersion: '1',
    })).rejects.toThrow('Acest cont a fost deja activat.');
    expect(client.query.mock.calls.map(([sql]) => String(sql))).toContain('ROLLBACK');
  });

  const consentGiven = { consentGiven: true, ipAddress: '127.0.0.1', privacyPolicyVersion: '1', termsVersion: '1' };

  function serviceWithEmail() {
    const service = new AccountClaimService();
    const sendAccountWelcomeEmail = vi.fn().mockResolvedValue(undefined);
    (service as unknown as { emailService: object }).emailService = { sendAccountWelcomeEmail };
    return { service, sendAccountWelcomeEmail };
  }

  it('creates the account inactive and pending, with the claim contact', async () => {
    const result = await serviceWithEmail().service.createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consentGiven);

    expect(result).toEqual({ email: 'Member@Example.ro', pending: true });
    const insert = client.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO users'));
    expect(String(insert?.[0])).toContain("is_active, approval_status, claim_channel, claim_contact, claim_requested_at");
    expect(String(insert?.[0])).toContain("false, 'pending'");
    expect(insert?.[1]).toEqual(['Member@Example.ro', expect.any(String), 42, 'email', 'member@example.ro']);
  });

  it('does not assign roles or send the welcome email on claim', async () => {
    const { service, sendAccountWelcomeEmail } = serviceWithEmail();
    await service.createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consentGiven);

    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO user_roles'))).toBe(false);
    expect(sendAccountWelcomeEmail).not.toHaveBeenCalled();
  });

  it('notifies approvers of a new claim once it is saved', async () => {
    await serviceWithEmail().service.createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consentGiven);
    expect(accountClaimRequested).toHaveBeenCalledTimes(1);
  });

  it('does not notify approvers when the claim fails', async () => {
    const base = client.query.getMockImplementation()!;
    client.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO users')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      return base(sql, params);
    });
    await expect(serviceWithEmail().service.createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consentGiven))
      .rejects.toThrow();
    expect(accountClaimRequested).not.toHaveBeenCalled();
  });

  describe('phone claim for a member without email', () => {
    const consent = { consentGiven: true, ipAddress: '127.0.0.1', privacyPolicyVersion: '1', termsVersion: '1' };

    function phoneMember(takenEmail = false) {
      client.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT channel, contact')) return { rows: [{ channel: 'phone', contact: '+40712345678' }] };
        if (sql.includes('SELECT m.id, m.full_name')) return { rows: [{ ...member, email: null }] };
        if (sql.includes('SELECT 1 FROM users')) return { rows: takenEmail ? [{ '?column?': 1 }] : [] };
        if (sql.includes('INSERT INTO users')) return { rows: [{ id: 77 }] };
        return { rows: [] };
      });
    }

    function newService() {
      const service = new AccountClaimService();
      (service as unknown as { emailService: object }).emailService = { sendAccountWelcomeEmail: vi.fn().mockResolvedValue(undefined) };
      return service;
    }

    it('tells the page an email can be given', async () => {
      phoneMember();
      await expect(newService().checkClaimEligibility('a'.repeat(64))).resolves.toMatchObject({ needsEmail: true });
    });

    it('uses the email the person gives for the account, leaving the member file for the approval', async () => {
      phoneMember();
      const result = await newService().createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consent as never, ' Ana@Example.ro ');
      expect(result).toEqual({ email: 'ana@example.ro', pending: true });
      const insert = client.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO users'));
      expect(insert?.[1]?.[0]).toBe('ana@example.ro');
      expect(client.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE members SET email'))).toBe(false);
    });

    it('keeps the placeholder out of the member file when no email is given', async () => {
      phoneMember();
      const result = await newService().createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consent as never);
      expect(result).toEqual({ email: '40712345678@temp.invalid', pending: true });
      expect(client.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE members SET email'))).toBe(false);
    });

    it('refuses an email another account already uses', async () => {
      phoneMember(true);
      await expect(newService().createAccountFromVerifiedContact('a'.repeat(64), 'parola-sigura', consent as never, 'ana@example.ro'))
        .rejects.toThrow('Această adresă de email este folosită deja de alt cont.');
      expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    });
  });
});
