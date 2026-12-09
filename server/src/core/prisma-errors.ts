/**
 * True when a database write failed because a unique rule was broken
 * (Prisma error P2002), e.g. a phone number or house name already in use.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}
