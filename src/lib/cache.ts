const PREFIX = 'kora_b2b_v1_';
const memoryCache = new Map<string, unknown>();

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function readCache<T>(key: string, fallback: T): T {
  const fullKey = `${PREFIX}${key}`;
  if (memoryCache.has(fullKey)) {
    return memoryCache.get(fullKey) as T;
  }
  if (!canUseStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(fullKey);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as { v: number; data: T };
    memoryCache.set(fullKey, parsed.data);
    return parsed.data;
  } catch {
    return fallback;
  }
}

export function writeCache<T>(key: string, value: T): void {
  const fullKey = `${PREFIX}${key}`;
  memoryCache.set(fullKey, value);
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(fullKey, JSON.stringify({ v: 1, data: value }));
  } catch {
    // Storage quota full or blocked — keep in-memory cache working silently.
  }
}

export function clearCacheKey(key: string): void {
  const fullKey = `${PREFIX}${key}`;
  memoryCache.delete(fullKey);
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(fullKey);
  } catch {
    // Ignore storage removal errors.
  }
}
