import bcrypt from 'bcrypt';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { findByEmailOrPhone } = vi.hoisted(() => ({ findByEmailOrPhone: vi.fn() }));

vi.mock('../../repositories/UserRepository', () => ({
  UserRepository: class {
    findByEmailOrPhone = findByEmailOrPhone;
  },
}));
vi.mock('../EmailService', () => ({ EmailService: class {} }));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { AuthService } from '../AuthService';

describe('AuthService login by a phone several accounts share', () => {
  let parentPassword = '';
  let spousePassword = '';

  beforeAll(async () => {
    parentPassword = await bcrypt.hash('parola-tata', 4);
    spousePassword = await bcrypt.hash('parola-mama', 4);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    findByEmailOrPhone.mockResolvedValue({
      shared: [
        { id: 1, email: 'tata@example.ro', password: parentPassword, is_active: true },
        { id: 2, email: 'mama@example.ro', password: spousePassword, is_active: true },
      ],
    });
  });

  it('tells someone who knows one of the passwords to use their email', async () => {
    await expect(new AuthService().login('0722 000 001', 'parola-mama'))
      .rejects.toThrow('Acest număr de telefon este folosit de mai multe conturi');
  });

  it('gives a stranger only the usual error, so the shared number is not revealed', async () => {
    await expect(new AuthService().login('0722 000 001', 'ghicit'))
      .rejects.toThrow('Email/telefon sau parolă incorectă');
  });

  it('shows an inactive account only to someone with its password', async () => {
    findByEmailOrPhone.mockResolvedValue({ id: 3, email: 'x@example.ro', password: parentPassword, is_active: false });

    await expect(new AuthService().login('x@example.ro', 'ghicit')).rejects.toThrow('Email/telefon sau parolă incorectă');
    await expect(new AuthService().login('x@example.ro', 'parola-tata')).rejects.toThrow('Contul este inactiv');
  });
});

describe('AuthService login does not tell which accounts exist', () => {
  let password = '';

  beforeAll(async () => {
    password = await bcrypt.hash('parola-buna', 4);
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gives the same message for an unknown login and a wrong password', async () => {
    findByEmailOrPhone.mockResolvedValue(null);
    const unknown = await new AuthService().login('nimeni@example.ro', 'ghicit').catch((error: Error) => error.message);
    findByEmailOrPhone.mockResolvedValue({ id: 3, email: 'x@example.ro', password, is_active: true });
    const wrong = await new AuthService().login('x@example.ro', 'ghicit').catch((error: Error) => error.message);
    expect(unknown).toBe(wrong);
  });

  // Without a password check an unknown login answers much faster, which tells it apart
  it('checks a password even when the login is unknown', async () => {
    findByEmailOrPhone.mockResolvedValue(null);
    const compare = vi.spyOn(bcrypt, 'compare');
    await new AuthService().login('nimeni@example.ro', 'ghicit').catch(() => undefined);
    expect(compare).toHaveBeenCalled();
    compare.mockRestore();
  });
});
