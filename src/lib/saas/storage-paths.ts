import fs from 'fs';
import os from 'os';
import path from 'path';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: storage-paths.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - SERVERLESS & VERCEL-SAFE WRITABLE PATH RESOLVER
// Prevents EROFS (read-only filesystem) crashes on Vercel / AWS Lambda / Edge.
// =============================================================================

let cachedIsProjectDirWritable: boolean | null = null;

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL === '1' ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

export function isProjectDirWritable(): boolean {
  if (isServerlessRuntime()) return false;
  if (cachedIsProjectDirWritable !== null) return cachedIsProjectDirWritable;
  try {
    const probeDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(probeDir)) {
      fs.mkdirSync(probeDir, { recursive: true });
    }
    fs.accessSync(probeDir, fs.constants.W_OK);
    cachedIsProjectDirWritable = true;
  } catch {
    cachedIsProjectDirWritable = false;
  }
  return cachedIsProjectDirWritable;
}

/**
 * Returns a writable base directory for runtime files:
 * - On local/VPS servers: `<projectRoot>/<rootFolder>`
 * - On Vercel/Serverless (read-only cwd): `<os.tmpdir()>/sanad-erp/<rootFolder>`
 */
export function getWritableBaseDir(rootFolder: 'data' | 'backups' = 'data'): string {
  if (isProjectDirWritable()) {
    return path.join(process.cwd(), rootFolder);
  }
  return path.join(os.tmpdir(), 'sanad-erp', rootFolder);
}

/**
 * Ensures a directory exists without ever throwing EROFS on read-only environments.
 */
export function safeEnsureDir(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes a file safely without crashing serverless environments on EROFS.
 */
export function safeWriteFile(filePath: string, content: string | Buffer): boolean {
  try {
    const dir = path.dirname(filePath);
    if (!safeEnsureDir(dir)) return false;
    fs.writeFileSync(filePath, content, typeof content === 'string' ? 'utf8' : undefined);
    return true;
  } catch {
    return false;
  }
}
