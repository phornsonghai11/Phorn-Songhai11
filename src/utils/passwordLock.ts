const LOCK_META_KEY = 'xauusd_lock_meta_v1';
const LOCK_SESSION_KEY = 'xauusd_unlocked_session_v1';

export interface LockCredentials {
  hash: string;
  salt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createPasswordSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  const actual = await hashPassword(password, salt);
  if (actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) {
    diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function loadLocalLockMeta(): LockCredentials | null {
  try {
    const raw = localStorage.getItem(LOCK_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockCredentials>;
    if (typeof parsed.hash === 'string' && typeof parsed.salt === 'string' && parsed.hash && parsed.salt) {
      return { hash: parsed.hash, salt: parsed.salt };
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

export function saveLocalLockMeta(creds: LockCredentials | null): void {
  try {
    if (!creds || !creds.hash || !creds.salt) {
      localStorage.removeItem(LOCK_META_KEY);
    } else {
      localStorage.setItem(LOCK_META_KEY, JSON.stringify(creds));
    }
  } catch {
    // ignore storage write error
  }
}

export function isSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(LOCK_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      sessionStorage.setItem(LOCK_SESSION_KEY, '1');
    } else {
      sessionStorage.removeItem(LOCK_SESSION_KEY);
    }
  } catch {
    // ignore sessionStorage error
  }
}
