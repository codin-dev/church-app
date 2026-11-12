import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { limited } = vi.hoisted(() => ({ limited: [] as string[] }));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
// Each limiter records its key on the request it lets through
vi.mock('../../middleware/publicRateLimit', () => ({
  publicRateLimit: (key: string) => (_req: Request, _res: Response, next: NextFunction) => { limited.push(key); next(); },
}));
// Every handler of these controllers answers 201: only what runs before them is tested
const { AnyController } = vi.hoisted(() => ({
  AnyController: class {
    constructor() {
      return new Proxy({}, { get: () => (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) => res.status(201).json({ success: true }) });
    }
  },
}));
vi.mock('../../controllers/BaptismRequestController', () => ({ BaptismRequestController: AnyController }));
vi.mock('../../controllers/RegistrationController', () => ({ RegistrationController: AnyController }));

import baptismRoutes from '../baptismRequest.routes';
import registrationRoutes from '../registration.routes';

const app = express();
app.use(express.json());
app.use('/baptism-requests', baptismRoutes);
app.use('/registrations', registrationRoutes);

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const post = (path: string, body: unknown) => fetch(`${baseUrl}${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const baptism = (over: Record<string, unknown> = {}) => ({
  first_name: 'Ion', last_name: 'Test', birth_date: '1990-01-01', birth_place: 'Oras', birth_county: 'Judet',
  residence_city: 'Oras', residence_address: 'Strada 1', phone: '0712345678', gdpr_consent: 'true', ...over,
});
const registration = (over: Record<string, unknown> = {}) => ({
  first_name: 'Ion', last_name: 'Test', birth_date: '1990-01-01', gender: 'M', ...over,
});

describe('public baptism and registration forms', () => {
  beforeAll(() => {
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  it('go through a limit per network of their own', async () => {
    expect((await post('/baptism-requests', baptism())).status).toBe(201);
    expect((await post('/registrations', registration())).status).toBe(201);
    expect(limited).toEqual(['baptism-request', 'registration-request']);
  });

  it('refuse a field longer than a form needs', async () => {
    expect((await post('/baptism-requests', baptism({ first_name: 'a'.repeat(101) }))).status).toBe(400);
    expect((await post('/baptism-requests', baptism({ notes: 'a'.repeat(2001) }))).status).toBe(400);
    expect((await post('/registrations', registration({ address_city: 'a'.repeat(256) }))).status).toBe(400);
    expect((await post('/registrations', registration({ children: [{ name: 'a'.repeat(256) }] }))).status).toBe(400);
  });
});
