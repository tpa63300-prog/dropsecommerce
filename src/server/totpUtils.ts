import crypto from 'crypto';

// ============================================================================
// BASE32 & TOTP (RFC 6238 — SHA-1, 6 digits, 30s period, ±1 step window)
// ============================================================================

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function buildOtpAuthUri(params: {
  secret: string;
  accountEmail: string;
  issuer?: string;
}): string {
  const issuer = (params.issuer || 'Logiciel E-Commerce').trim();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountEmail)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(params.secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpCode(secretBase32: string, stepCounter: number): string {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  const high = Math.floor(stepCounter / 0x100000000);
  const low = stepCounter >>> 0;
  msg.writeUInt32BE(high, 0);
  msg.writeUInt32BE(low, 4);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, inputCode: string, windowSteps = 1): boolean {
  const clean = String(inputCode || '').replace(/\D/g, '');
  if (clean.length !== 6 || !secretBase32) return false;
  const nowStep = Math.floor(Date.now() / 1000 / 30);
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const candidate = computeTotpCode(secretBase32, nowStep + w);
    const a = Buffer.from(candidate);
    const b = Buffer.from(clean);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

// ============================================================================
// CHIFFREMENT AES-256-GCM DU SECRET TOTP & CODES DE SECOURS
// ============================================================================

const EPHEMERAL_TOTP_KEY = crypto.randomBytes(32).toString('hex');

function getTotpEncryptionKey(): Buffer {
  const raw =
    process.env.SESSION_SECRET ||
    process.env.POSTGRESQL_ADDON_URI ||
    process.env.DATABASE_URL ||
    EPHEMERAL_TOTP_KEY;
  return crypto.createHash('sha256').update(`erp-totp-aes-v1:${raw}`).digest();
}

export function encryptTotpSecret(plainSecret: string): string {
  const key = getTotpEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptTotpSecret(payload: string): string {
  if (!payload || !payload.startsWith('gcm1:')) return '';
  const parts = payload.split(':');
  if (parts.length !== 4) return '';
  try {
    const key = getTotpEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const data = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function generateRecoveryCodes(count = 8): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plain.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }
  return { plain, hashes };
}

export function hashRecoveryCode(code: string): string {
  const norm = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHmac('sha256', getTotpEncryptionKey()).update(norm).digest('hex');
}

export function verifyAndConsumeRecoveryCode(
  inputCode: string,
  hashes: string[]
): { valid: boolean; remainingHashes: string[] } {
  if (!Array.isArray(hashes) || hashes.length === 0) {
    return { valid: false, remainingHashes: [] };
  }
  const candidateHash = hashRecoveryCode(inputCode);
  const idx = hashes.findIndex((h) => {
    try {
      const a = Buffer.from(h, 'hex');
      const b = Buffer.from(candidateHash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  });
  if (idx === -1) return { valid: false, remainingHashes: hashes };
  const remainingHashes = hashes.filter((_, i) => i !== idx);
  return { valid: true, remainingHashes };
}

// ============================================================================
// JETONS CHALLENGE 2FA COURTES DUREES (5 minutes)
// ============================================================================

export interface TwoFactorChallengePayload {
  empId: number;
  email: string;
  mode: 'verify' | 'enroll';
  tempSecretEnc?: string;
  exp: number;
}

export function signTwoFactorChallenge(payload: TwoFactorChallengePayload): string {
  const key = getTotpEncryptionKey();
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(`2fa:${data}`).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyTwoFactorChallenge(token: string | undefined): TwoFactorChallengePayload | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  try {
    const key = getTotpEncryptionKey();
    const expectedSig = crypto.createHmac('sha256', key).update(`2fa:${data}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TwoFactorChallengePayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ============================================================================
// BARÈME KILOMÉTRIQUE FISCAL FRANÇAIS (DGFiP — Véhicules thermiques / hybrides)
// ============================================================================

export function calculateFrenchMileageAllowance(
  kmDistance: number,
  fiscalHp: number
): { rateApplied: number; amountEur: number; bracketLabel: string } {
  const km = Math.max(0, Number(kmDistance || 0));
  const hp = Math.max(3, Math.min(7, Math.round(Number(fiscalHp || 5))));

  // Barème officiel DGFiP (jusqu'à 5 000 km / de 5 001 à 20 000 km / > 20 000 km)
  const TABLE: Record<number, { lowRate: number; midRate: number; midFixed: number; highRate: number }> = {
    3: { lowRate: 0.529, midRate: 0.316, midFixed: 1065, highRate: 0.370 },
    4: { lowRate: 0.606, midRate: 0.340, midFixed: 1330, highRate: 0.407 },
    5: { lowRate: 0.636, midRate: 0.357, midFixed: 1395, highRate: 0.427 },
    6: { lowRate: 0.665, midRate: 0.374, midFixed: 1457, highRate: 0.447 },
    7: { lowRate: 0.697, midRate: 0.394, midFixed: 1515, highRate: 0.470 },
  };
  const row = TABLE[hp] || TABLE[5];
  if (km <= 5000) {
    return {
      rateApplied: row.lowRate,
      amountEur: Math.round(km * row.lowRate * 100) / 100,
      bracketLabel: `${hp} CV — Tranche ≤ 5 000 km (${row.lowRate.toFixed(3)} €/km)`,
    };
  }
  if (km <= 20000) {
    const amountEur = Math.round((km * row.midRate + row.midFixed) * 100) / 100;
    const effectiveRate = km > 0 ? Math.round((amountEur / km) * 1000) / 1000 : row.midRate;
    return {
      rateApplied: effectiveRate,
      amountEur,
      bracketLabel: `${hp} CV — Tranche 5 001 à 20 000 km ((d × ${row.midRate.toFixed(3)}) + ${row.midFixed} €)`,
    };
  }
  return {
    rateApplied: row.highRate,
    amountEur: Math.round(km * row.highRate * 100) / 100,
    bracketLabel: `${hp} CV — Tranche > 20 000 km (${row.highRate.toFixed(3)} €/km)`,
  };
}
