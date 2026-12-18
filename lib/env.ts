export function getDatabaseUrl(): string | undefined {
  const value = process.env.DATABASE_URL?.trim();
  return value ? value : undefined;
}

export function getAdminToken(): string | undefined {
  const value = process.env.ADMIN_TOKEN?.trim();
  return value ? value : undefined;
}

export function getUserHashSecret(): string {
  const value = process.env.USER_HASH_SECRET?.trim();
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('USER_HASH_SECRET must be set in production');
  }
  return 'dev-only-user-hash-secret';
}

export const appName = process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'Mela Transit';
