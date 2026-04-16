import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

// File-based KV store for development — persists across hot reloads and workers.
// Replace with Upstash Redis for production.

const STORE_PATH = join(process.cwd(), ".kv-store.json");

function readStore(): Record<string, { value: string; expiresAt?: number }> {
  try {
    if (existsSync(STORE_PATH)) {
      return JSON.parse(readFileSync(STORE_PATH, "utf-8"));
    }
  } catch {
    // corrupted file, start fresh
  }
  return {};
}

function writeStore(store: Record<string, { value: string; expiresAt?: number }>): void {
  writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

export const kv = {
  async get<T = string>(key: string): Promise<T | null> {
    const store = readStore();
    const entry = store[key];
    if (!entry) return null;

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      delete store[key];
      writeStore(store);
      return null;
    }

    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return entry.value as unknown as T;
    }
  },

  async set(key: string, value: unknown, options?: { ex?: number }): Promise<void> {
    const store = readStore();
    store[key] = {
      value: JSON.stringify(value),
      expiresAt: options?.ex ? Date.now() + options.ex * 1000 : undefined,
    };
    writeStore(store);
  },

  async del(key: string): Promise<void> {
    const store = readStore();
    delete store[key];
    writeStore(store);
  },

  /**
   * Atomic read-modify-write: reads the value, passes it to `fn`, writes the result.
   * The entire read+write happens synchronously so no other operation can interleave.
   */
  update<T>(key: string, fn: (current: T | null) => T): T {
    const store = readStore();
    const entry = store[key];
    let current: T | null = null;

    if (entry) {
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        current = null;
      } else {
        try {
          current = JSON.parse(entry.value) as T;
        } catch {
          current = null;
        }
      }
    }

    const updated = fn(current);
    store[key] = { value: JSON.stringify(updated) };
    writeStore(store);
    return updated;
  },
};
