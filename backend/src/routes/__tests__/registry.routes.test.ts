import { AddressInfo } from 'net';
import fs from 'fs/promises';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { service, generateFromTemplate, getSettings, currentUser } = vi.hoisted(() => ({
  service: {
    listYears: vi.fn(),
    list: vi.fn(),
    takeNumber: vi.fn(),
    updateText: vi.fn(),
    cancel: vi.fn(),
    setStartNumber: vi.fn(),
    closeYear: vi.fn(),
    getYear: vi.fn(),
  },
  generateFromTemplate: vi.fn(),
  getSettings: vi.fn(),
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/RegistryService', () => ({ RegistryService: class { constructor() { return service; } } }));
vi.mock('../../services/SettingsService', () => ({ SettingsService: class { getSettings = getSettings; } }));
vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: { generateFromTemplate } }));
vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>('../../middleware/auth');
  return {
    ...actual,
    authenticate: (req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      req.user = currentUser.value ?? undefined;
      next();
    },
  };
});

import registryRoutes from '../registry.routes';
import { registryDateFor } from '../../utils/registryDate';

const app = express();
app.use(express.json());
app.use('/registry', registryRoutes);
app.use((
  error: { statusCode?: number; message: string },
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const asUser = (permissions: string[], roles: string[] = ['member']) => {
  currentUser.value = { id: 7, email: 'a@b.ro', roles, permissions };
};

const call = (method: string, path: string, body?: unknown) =>
  fetch(`${baseUrl}/registry${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('registry API', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    currentUser.value = null;
    getSettings.mockResolvedValue({ church_name: 'Biserica Test' });
    generateFromTemplate.mockImplementation(async (_t: string, _d: unknown, outputPath: string) => {
      await fs.writeFile(outputPath, '%PDF-1.4 test');
      return outputPath;
    });
  });

  it('rejects taking a number without take_registry_numbers', async () => {
    asUser(['view_document_registry']);
    const response = await call('POST', '', { direction: 'in', subject: 'Invitație' });
    expect(response.status).toBe(403);
    expect(service.takeNumber).not.toHaveBeenCalled();
  });

  it('rejects an empty subject with a Romanian message', async () => {
    asUser(['take_registry_numbers']);
    const response = await call('POST', '', { direction: 'in', subject: '   ' });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toBe('Scrie pentru ce e numărul.');
  });

  it('rejects an invalid direction', async () => {
    asUser(['take_registry_numbers']);
    const response = await call('POST', '', { direction: 'sideways', subject: 'x' });
    expect(response.status).toBe(400);
  });

  it('takes a number as the authenticated user, including roles', async () => {
    asUser(['take_registry_numbers']);
    service.takeNumber.mockResolvedValue({ id: 1, number: 5 });
    const response = await call('POST', '', { direction: 'out', subject: 'Scrisoare', counterparty: 'Primărie' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true, data: { id: 1, number: 5 } });
    expect(service.takeNumber).toHaveBeenCalledWith(
      { id: 7, roles: ['member'], permissions: ['take_registry_numbers'] },
      { direction: 'out', subject: 'Scrisoare', counterparty: 'Primărie' }
    );
  });

  it('defaults the list to the current Bucharest year', async () => {
    asUser(['view_document_registry']);
    service.list.mockResolvedValue([]);
    const response = await call('GET', '');
    expect(response.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith({ year: registryDateFor(new Date()).year });
  });

  it('passes list filters through', async () => {
    asUser(['view_document_registry']);
    service.list.mockResolvedValue([]);
    await call('GET', '?year=2025&direction=in&cancelled=true&q=abc');
    expect(service.list).toHaveBeenCalledWith({ year: 2025, direction: 'in', cancelled: true, q: 'abc' });
  });

  it('rejects an invalid year in the list query', async () => {
    asUser(['view_document_registry']);
    expect((await call('GET', '?year=25')).status).toBe(400);
  });

  it('lists years for viewers and not for others', async () => {
    asUser([]);
    expect((await call('GET', '/years')).status).toBe(403);
    asUser(['view_document_registry']);
    service.listYears.mockResolvedValue([{ year: 2026 }]);
    const response = await call('GET', '/years');
    expect((await response.json()).data).toEqual([{ year: 2026 }]);
  });

  it('rejects cancelling without cancel_registry_numbers, even with take and manage', async () => {
    asUser(['view_document_registry', 'take_registry_numbers', 'manage_document_registry']);
    expect((await call('POST', '/3/cancel', { reason: 'Greșit' })).status).toBe(403);
    expect(service.cancel).not.toHaveBeenCalled();
  });

  it('requires a reason to cancel', async () => {
    asUser(['cancel_registry_numbers']);
    expect((await call('POST', '/3/cancel', { reason: ' ' })).status).toBe(400);
    service.cancel.mockResolvedValue({ id: 3 });
    expect((await call('POST', '/3/cancel', { reason: 'Greșit' })).status).toBe(200);
    expect(service.cancel).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), 3, 'Greșit');
  });

  it('updates the text of an entry', async () => {
    asUser(['take_registry_numbers']);
    service.updateText.mockResolvedValue({ id: 3 });
    const response = await call('PATCH', '/3', { subject: 'Nou' });
    expect(response.status).toBe(200);
    expect(service.updateText).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7 }), 3, { subject: 'Nou', counterparty: undefined }
    );
  });

  it('sets the start number only for managers and validates it', async () => {
    asUser(['take_registry_numbers']);
    expect((await call('PUT', '/years/2026/start', { startNumber: 10 })).status).toBe(403);
    asUser(['manage_document_registry']);
    expect((await call('PUT', '/years/2026/start', { startNumber: 0 })).status).toBe(400);
    service.setStartNumber.mockResolvedValue({ year: 2026 });
    expect((await call('PUT', '/years/2026/start', { startNumber: 10 })).status).toBe(200);
    expect(service.setStartNumber).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), 2026, 10);
  });

  it('closes a year for managers', async () => {
    asUser(['manage_document_registry']);
    service.closeYear.mockResolvedValue({ year: 2025 });
    const response = await call('POST', '/years/2025/close');
    expect(response.status).toBe(200);
    expect(service.closeYear).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), 2025);
  });

  it('returns the yearly PDF', async () => {
    asUser(['view_document_registry']);
    service.getYear.mockResolvedValue({ year: 2025, closedAt: null, closingNote: null });
    service.list.mockResolvedValue([{
      number: 1, registeredOn: '2025-03-04', direction: 'in', subject: 'A', counterparty: null,
      cancelledAt: null, cancelReason: null, linkedNumber: null,
    }]);
    const response = await call('GET', '/years/2025/pdf');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('registru_2025.pdf');
    const [template, data] = generateFromTemplate.mock.calls[0];
    expect(template).toBe('registry_year');
    expect(data.churchName).toBe('Biserica Test');
    expect(data.rows[0]).toMatchObject({ number: 1, date: '04.03.2025', type: 'Intrare' });
  });

  it('prints PDF rows in ascending number order', async () => {
    asUser(['view_document_registry']);
    service.getYear.mockResolvedValue({ year: 2025, closedAt: null, closingNote: null });
    const base = { registeredOn: '2025-03-04', direction: 'out', subject: 'A', counterparty: null, cancelledAt: null, cancelReason: null, linkedNumber: null };
    service.list.mockResolvedValue([{ ...base, number: 2 }, { ...base, number: 1 }]);
    await call('GET', '/years/2025/pdf');
    expect(generateFromTemplate.mock.calls[0][1].rows.map((r: { number: number }) => r.number)).toEqual([1, 2]);
  });

  it('rejects cancelled=false and oversized ids', async () => {
    asUser(['view_document_registry', 'take_registry_numbers', 'manage_document_registry', 'cancel_registry_numbers']);
    expect((await call('GET', '?cancelled=false')).status).toBe(400);
    expect((await call('POST', '/99999999999/cancel', { reason: 'x' })).status).toBe(400);
    expect((await call('PUT', '/years/2026/start', { startNumber: 99999999999 })).status).toBe(400);
  });

  it('returns 404 for the PDF of an unknown year', async () => {
    asUser(['view_document_registry']);
    service.getYear.mockResolvedValue(null);
    expect((await call('GET', '/years/2019/pdf')).status).toBe(404);
  });
});
