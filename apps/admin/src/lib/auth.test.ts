import { describe, expect, it } from 'vitest';
import { AdminUser, createSessionToken, hasRole, verifySessionToken } from './auth';

const sampleUser: AdminUser = {
  id: 'adm-01',
  name: 'Operations Lead',
  email: 'ops@quickbasket.local',
  role: 'store_manager',
  storeId: 'vendor-1',
  storeName: 'Dark Store #04',
  avatar: '',
};

describe('admin signed session tokens', () => {
  it('creates and verifies a valid signed token', async () => {
    const token = await createSessionToken(sampleUser, 60);
    const verified = await verifySessionToken(token);
    expect(verified).toEqual(sampleUser);
  });

  it('rejects tampered payloads and forged unsigned tokens', async () => {
    const token = await createSessionToken(sampleUser, 60);
    const [, sig] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        user: { ...sampleUser, role: 'super_admin' },
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');

    expect(await verifySessionToken(`${forgedPayload}.${sig}`)).toBeNull();
    expect(await verifySessionToken(Buffer.from(JSON.stringify(sampleUser)).toString('base64'))).toBeNull();
    expect(await verifySessionToken('invalid-token')).toBeNull();
  });

  it('rejects expired tokens', async () => {
    const expiredToken = await createSessionToken(sampleUser, -10);
    expect(await verifySessionToken(expiredToken)).toBeNull();
  });
});

describe('hasRole', () => {
  it('enforces RBAC role membership', () => {
    expect(hasRole(sampleUser, ['store_manager', 'super_admin'])).toBe(true);
    expect(hasRole(sampleUser, ['super_admin'])).toBe(false);
    expect(hasRole(null, ['store_manager'])).toBe(false);
  });
});
