import crypto from 'crypto';
import { DecryptedTenantCredentials, TenantEncryptedSecretRecord } from './types';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: secret-vault.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - SERVER-SIDE ENCRYPTED TENANT SECRET VAULT
// Security Rule (PART 1 #8 & PART 2 #2):
// - NEVER store plaintext service_role keys or DB passwords in tenant_database_registry.
// - NEVER expose tenant credentials to the browser bundle or client API responses.
// - Encrypt all tenant credentials at rest using AES-256-GCM.
// =============================================================================

const ALGORITHM = 'aes-256-gcm';

function getMasterKeyBuffer(): Buffer {
  const rawSecret =
    process.env.SANAD_MASTER_ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'sanad-enterprise-saas-control-plane-master-vault-key-2026';
  return crypto.createHash('sha256').update(`sanad-vault-v1:${rawSecret}`).digest();
}

export class TenantSecretVault {
  /**
   * Encrypts tenant Supabase credentials using AES-256-GCM.
   */
  static encryptCredentials(
    companyId: string,
    credentials: DecryptedTenantCredentials,
    existingId?: string
  ): TenantEncryptedSecretRecord {
    const key = getMasterKeyBuffer();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    cipher.setAAD(Buffer.from(companyId, 'utf8'));

    const plaintext = JSON.stringify(credentials);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const now = new Date().toISOString();

    return {
      id: existingId || crypto.randomUUID(),
      companyId,
      encryptionAlgorithm: 'aes-256-gcm',
      keyVersion: 1,
      encryptedPayload: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      rotatedAt: now,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Decrypts tenant Supabase credentials strictly inside server-side memory.
   */
  static decryptCredentials(
    companyId: string,
    record: TenantEncryptedSecretRecord
  ): DecryptedTenantCredentials {
    if (record.companyId !== companyId) {
      throw new Error('SECURITY_VIOLATION: Secret record companyId mismatch during decryption.');
    }

    const key = getMasterKeyBuffer();
    const iv = Buffer.from(record.iv, 'base64');
    const authTag = Buffer.from(record.authTag, 'base64');
    const ciphertext = Buffer.from(record.encryptedPayload, 'base64');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(companyId, 'utf8'));
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as DecryptedTenantCredentials;
  }

  /**
   * Hash password with salted scrypt for Central Platform Users authentication.
   */
  static hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  /**
   * Constant-time password verification for Central Platform Users.
   */
  static verifyPassword(password: string, storedHash: string): boolean {
    if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, originalHex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const originalBuf = Buffer.from(originalHex, 'hex');
    if (derived.length !== originalBuf.length) return false;
    return crypto.timingSafeEqual(derived, originalBuf);
  }

  /**
   * Signs an HTTP-only session token (HMAC-SHA256) containing userId and activeCompanyId.
   */
  static signSessionToken(payload: {
    userId: string;
    email: string;
    platformRole: string;
    activeCompanyId: string;
    issuedAt: number;
    expiresAt: number;
  }): string {
    const key = getMasterKeyBuffer();
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = crypto
      .createHmac('sha256', key)
      .update(encodedPayload)
      .digest('base64url');
    return `${encodedPayload}.${signature}`;
  }

  /**
   * Verifies and decodes a signed session token. Returns null if tampered or expired.
   */
  static verifySessionToken(token?: string | null): {
    userId: string;
    email: string;
    platformRole: string;
    activeCompanyId: string;
    issuedAt: number;
    expiresAt: number;
  } | null {
    if (!token || !token.includes('.')) return null;
    const [encodedPayload, providedSig] = token.split('.');
    if (!encodedPayload || !providedSig) return null;

    const key = getMasterKeyBuffer();
    const expectedSig = crypto
      .createHmac('sha256', key)
      .update(encodedPayload)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
      if (typeof decoded.expiresAt === 'number' && Date.now() > decoded.expiresAt) {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Signs an arbitrary short-lived HMAC-SHA256 token (e.g. Google OAuth state / pending signup identity).
   */
  static signShortLivedToken<T extends Record<string, unknown>>(payload: T, ttlMs = 15 * 60 * 1000): string {
    const key = getMasterKeyBuffer();
    const wrapped = {
      ...payload,
      issuedAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    };
    const encoded = Buffer.from(JSON.stringify(wrapped), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  /**
   * Verifies and decodes a short-lived HMAC-SHA256 token.
   */
  static verifyShortLivedToken<T extends Record<string, unknown>>(token?: string | null): (T & { issuedAt: number; expiresAt: number }) | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, providedSig] = token.split('.');
    if (!encoded || !providedSig) return null;

    const key = getMasterKeyBuffer();
    const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (typeof decoded.expiresAt === 'number' && Date.now() > decoded.expiresAt) {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  }
}