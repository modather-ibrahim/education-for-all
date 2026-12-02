import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { StoragePort, StoredObject } from '../storage.js';
import type { TenantId } from '../ids.js';

const KEY_RE = /^[a-z0-9][a-z0-9_.-]*(\/[a-z0-9][a-z0-9_.-]*)*$/;

/**
 * Local-disk storage adapter (lan profile and demo). Objects live under <root>/<tenantId>/<key>;
 * keys are validated so no path can escape its tenant directory. Cells use the S3 adapter (later).
 */
export class LocalStorageAdapter implements StoragePort {
  constructor(private readonly root: string) {}

  private path(tenantId: TenantId, key: string): string {
    if (!KEY_RE.test(key) || key.includes('..')) throw new Error('invalid storage key');
    const base = resolve(this.root, tenantId);
    const full = resolve(base, key);
    if (!full.startsWith(base + sep)) throw new Error('invalid storage key');
    return full;
  }

  async put(tenantId: TenantId, key: string, body: AsyncIterable<Uint8Array> | Uint8Array, contentType: string): Promise<StoredObject> {
    const target = this.path(tenantId, key);
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.part-${process.pid}-${Date.now()}`;
    const hash = createHash('sha256');
    let size = 0;
    const out = createWriteStream(tmp);
    try {
      const chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array> = body instanceof Uint8Array ? [body] : body;
      for await (const chunk of chunks) {
        hash.update(chunk);
        size += chunk.byteLength;
        if (!out.write(chunk)) await new Promise<void>((r) => out.once('drain', () => r()));
      }
      await new Promise<void>((res, rej) => out.end((err?: Error | null) => (err ? rej(err) : res())));
      await rename(tmp, target);
    } catch (error) {
      out.destroy();
      await rm(tmp, { force: true });
      throw error;
    }
    return { key, size, sha256: hash.digest('hex'), contentType };
  }

  async get(tenantId: TenantId, key: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.path(tenantId, key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
}
