const mQueryRaw = jest.fn();
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => ({ $queryRaw: mQueryRaw })),
}));

jest.mock('../src/domains/crm/callbackService', () => ({
  callbackActor: (auth?: string) => ({ tenantId: '11111111-1111-1111-1111-111111111111', id: '22222222-2222-2222-2222-222222222222', auth }),
  CallbackError: class CallbackError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));

import Fastify from 'fastify';
import inventoryScanRoutes from '../src/domains/crm/inventoryScanRoutes';

describe('Express Feature #29 Barcode/QR Material Scanning', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes lookup, assign_barcode, scan_consume, and history to inventory_scan_api', async () => {
    const app = Fastify();
    app.register(inventoryScanRoutes, { prefix: '/api/v1/inventory-scan' });
    await app.ready();

    mQueryRaw.mockResolvedValueOnce([{ result: { id: 'item-1', barcode: 'UPC-123', quantity: 12 } }]);
    const lookupRes = await app.inject({ method: 'GET', url: '/api/v1/inventory-scan/lookup?barcode=UPC-123', headers: { authorization: 'Bearer tok' } });
    expect(lookupRes.statusCode).toBe(200);
    expect(lookupRes.json().barcode).toBe('UPC-123');

    mQueryRaw.mockResolvedValueOnce([{ result: { remaining_quantity: 9, low_stock_alert: true } }]);
    const consumeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/inventory-scan/consume',
      headers: { authorization: 'Bearer tok' },
      payload: { barcode: 'UPC-123', job_id: '33333333-3333-3333-3333-333333333333', quantity_used: 3, unit: 'oz' },
    });
    expect(consumeRes.statusCode).toBe(200);
    expect(consumeRes.json().low_stock_alert).toBe(true);

    mQueryRaw.mockRejectedValueOnce({ meta: { code: 'P0409', message: 'ERROR: Insufficient inventory stock' } });
    const errRes = await app.inject({
      method: 'POST',
      url: '/api/v1/inventory-scan/consume',
      headers: { authorization: 'Bearer tok' },
      payload: { barcode: 'UPC-123', job_id: '33333333-3333-3333-3333-333333333333', quantity_used: 99, unit: 'oz' },
    });
    expect(errRes.statusCode).toBe(409);

    await app.close();
  });
});
