import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { capTextFields } from '../capTextFields';

function run(body: unknown) {
  const next = vi.fn() as unknown as NextFunction;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  capTextFields(10, { notes: 20 })({ body } as Request, res as unknown as Response, next);
  return { next, res };
}

describe('capTextFields', () => {
  it('lets through text within the limits', () => {
    const { next, res } = run({ first_name: 'Ion', notes: 'a'.repeat(20), children: [{ name: 'Maria' }], age: 12345678901 });
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('refuses a field longer than its limit, also inside a list', () => {
    for (const body of [{ first_name: 'a'.repeat(11) }, { notes: 'a'.repeat(21) }, { children: [{ name: 'a'.repeat(11) }] }]) {
      const { next, res } = run(body);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
    }
  });
});
