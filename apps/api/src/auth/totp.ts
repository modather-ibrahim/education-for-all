import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;

function deriveKey(appSecret: string, info: string, salt = ''): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(appSecret, 'utf8'), Buffer.from(salt, 'utf8'), Buffer.from(info, 'utf8'), 32));
}

export function generateBase32Secret(byteLength = 20): string {
  const bytes = randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return output;
}

export function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character in TOTP secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secret: string, timestampMs = Date.now(), stepOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpCodeWithCounter(secret: string, candidate: string, timestampMs = Date.now()): number | null {
  if (!/^\d{6}$/.test(candidate)) return null;
  const candidateBuf = Buffer.from(candidate, 'utf8');
  const baseCounter = Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
  let matchedCounter: number | null = null;
  for (const offset of [-1, 0, 1]) {
    const expected = Buffer.from(generateTotpCode(secret, timestampMs, offset), 'utf8');
    if (expected.length === candidateBuf.length && timingSafeEqual(expected, candidateBuf)) {
      matchedCounter = baseCounter + offset;
    }
  }
  return matchedCounter;
}

export function verifyTotpCode(secret: string, candidate: string, timestampMs = Date.now()): boolean {
  return verifyTotpCodeWithCounter(secret, candidate, timestampMs) !== null;
}

export function buildOtpAuthUri(email: string, secret: string, issuer = 'PlatformCore'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SECONDS}`;
}

export function encryptSensitiveString(
  plaintext: string,
  appSecret: string,
  context = 'pc:iam:totp:aes-256-gcm:v1',
  tenantSalt = '',
): string {
  const key = deriveKey(appSecret, context, tenantSalt);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptSensitiveString(
  packed: string,
  appSecret: string,
  context = 'pc:iam:totp:aes-256-gcm:v1',
  tenantSalt = '',
): string {
  const [ivB64, tagB64, ctB64] = packed.split('.');
  if (!ivB64 || !tagB64 || !ctB64) throw new Error('Malformed encrypted secret envelope');
  const key = deriveKey(appSecret, context, tenantSalt);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]);
  return plain.toString('utf8');
}

export function blindIndexValue(value: string, appSecret: string, tenantId: string): string {
  const key = deriveKey(appSecret, 'pc:tenancy:identity_doc:blind_index:v1', tenantId);
  return createHmac('sha256', key).update(value.trim(), 'utf8').digest('hex');
}

export function maskIdentityNumber(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}
