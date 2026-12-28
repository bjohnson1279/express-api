export interface SqlError { code: string; message: string }

/**
 * The SQLSTATE and message of a failed raw query. Prisma 7's driver adapter
 * nests them in meta.driverAdapterError.cause; older engines put them on meta.
 * Both are empty when the failure did not come from the database.
 */
export function sqlError(error: any): SqlError {
  const cause = error?.meta?.driverAdapterError?.cause;
  return {
    code: cause?.originalCode ?? error?.meta?.code ?? '',
    message: cause?.originalMessage ?? error?.meta?.message ?? '',
  };
}
