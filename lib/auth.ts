import { createHmac } from 'node:crypto';
import { getAdminToken, getUserHashSecret } from './env';
import { HttpError } from './http-error';

export function userHashFromRequest(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const ip = forwarded.split(',')[0]?.trim() || 'local';
  const userAgent = request.headers.get('user-agent') ?? 'unknown';
  return createHmac('sha256', getUserHashSecret())
    .update(`${ip}|${userAgent}`)
    .digest('hex')
    .slice(0, 32);
}

export function assertAdmin(request: Request): void {
  const expected = getAdminToken();
  if (!expected) {
    throw new HttpError(503, 'Admin moderation is not configured');
  }
  const supplied = request.headers.get('x-admin-token') ?? '';
  if (supplied !== expected) {
    throw new HttpError(401, 'Invalid admin token');
  }
}
