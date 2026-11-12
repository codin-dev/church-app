import jwt from 'jsonwebtoken';
import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { config } from '../../config/env';
import { hasValidAccessToken } from '../apiRateLimitSkip';

const withAuthorization = (value?: string) => ({ headers: value === undefined ? {} : { authorization: value } }) as Request;

describe('the global rate limit skip', () => {
  // Any header used to skip the limit, so "Authorization: x" made the public forms unlimited
  it('does not skip a request without a token or with a made-up one', () => {
    expect(hasValidAccessToken(withAuthorization())).toBe(false);
    expect(hasValidAccessToken(withAuthorization('x'))).toBe(false);
    expect(hasValidAccessToken(withAuthorization('Bearer not-a-jwt'))).toBe(false);
    const forged = jwt.sign({ userId: 1 }, 'some-other-secret');
    expect(hasValidAccessToken(withAuthorization(`Bearer ${forged}`))).toBe(false);
  });

  it('skips a request signed in with a valid access token', () => {
    const token = jwt.sign({ userId: 1, email: 'a@example.test', roles: [], permissions: [] }, config.jwt.secret, { expiresIn: '5m' });
    expect(hasValidAccessToken(withAuthorization(`Bearer ${token}`))).toBe(true);
  });

  it('does not skip an expired token', () => {
    const token = jwt.sign({ userId: 1, exp: Math.floor(Date.now() / 1000) - 60 }, config.jwt.secret);
    expect(hasValidAccessToken(withAuthorization(`Bearer ${token}`))).toBe(false);
  });
});
