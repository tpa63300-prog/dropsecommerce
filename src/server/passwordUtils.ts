import crypto from 'crypto';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const raw =
    process.env.SESSION_SECRET ||
    process.env.POSTGRESQL_ADDON_URI ||
    process.env.DATABASE_URL ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(`erp-session-v1:${raw}`).digest('hex');
}

export function buildAdminCookieHeader(token: string, maxAgeSeconds: number): string {
  return `erp_admin_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored || !plain) return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSecurePassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?-';
  const all = upper + lower + digits + symbols;
  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  while (chars.length < Math.max(8, length)) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export interface EmployeeSessionPayload {
  empId: number | null;
  email: string;
  exp: number; // unix timestamp ms
  jti?: string;
}

export function signEmployeeSession(payload: EmployeeSessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyEmployeeSession(token: string | undefined): EmployeeSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as EmployeeSessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildEmployeeCookieHeader(token: string, maxAgeSeconds: number): string {
  return `erp_emp_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}

export function sanitizeCustomerRow<T extends { passwordHash?: string | null }>(
  row: T
): Omit<T, 'passwordHash'> & { hasPassword: boolean } {
  const { passwordHash, ...rest } = row;
  return {
    ...rest,
    hasPassword: Boolean(passwordHash && passwordHash.length > 0),
  };
}

export function sanitizeEmployeeRow<
  T extends {
    passwordHash?: string | null;
    totpSecretEnc?: string | null;
    totpRecoveryHashes?: unknown;
  },
>(
  row: T
): Omit<T, 'passwordHash' | 'totpSecretEnc' | 'totpRecoveryHashes'> & { hasPassword: boolean } {
  const { passwordHash, totpSecretEnc: _sec, totpRecoveryHashes: _rec, ...rest } = row;
  return {
    ...rest,
    hasPassword: Boolean(passwordHash && passwordHash.length > 0),
  };
}
