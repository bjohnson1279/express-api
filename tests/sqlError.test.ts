import { sqlError } from '../src/shared/sqlError';

test('reads the SQLSTATE and message from the Prisma 7 driver adapter shape', () => {
  // Captured from Prisma 7.10 with @prisma/adapter-pg on PostgreSQL 19.
  const error = { code: 'P2010', meta: { driverAdapterError: { name: 'DriverAdapterError', cause: {
    originalCode: 'P0403', originalMessage: 'Staff or technician required', kind: 'postgres', code: 'P0403', severity: 'ERROR', message: 'Staff or technician required' } } } };
  expect(sqlError(error)).toEqual({ code: 'P0403', message: 'Staff or technician required' });
});

test('still reads the older shape, and is empty for other failures', () => {
  expect(sqlError({ meta: { code: 'P0404', message: 'ERROR: Not found' } })).toEqual({ code: 'P0404', message: 'ERROR: Not found' });
  for (const other of [undefined, new Error('offline')]) expect(sqlError(other)).toEqual({ code: '', message: '' });
});
