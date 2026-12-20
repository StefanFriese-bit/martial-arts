// Content kept on the device (works offline) and in step with the private GitHub store.
import { useEffect, useReducer } from 'preact/hooks';
import { emptyContent, merge, sameContent, upgrade, type CollectionName, type Content } from './model';
import { readFile, writeFile, SyncError, type Conn } from './sync/github';

const K_STATE = 'ma-content-v1';
const K_DIRTY = 'ma-dirty';
const K_CONN = 'ma-conn';
export const OWNER = 'StefanFriese-bit';
export const REPO = 'martial-arts-data';
export const DATA_PATH = 'content.json';

function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
}

let content: Content = (() => {
  const raw = lsGet(K_STATE);
  if (!raw) return emptyContent();
  try {
    return upgrade(JSON.parse(raw));
  } catch {
    return emptyContent();
  }
})();
let dirty = lsGet(K_DIRTY) === '1';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getContent() {
  return content;
}
export function useContent(): Content {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const f = () => bump(undefined as never);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return content;
}

function save() {
  lsSet(K_STATE, JSON.stringify(content));
}

/** Change one record (or add it). */
export function put<K extends CollectionName>(coll: K, rec: Content[K][number]) {
  const list = content[coll] as any[];
  const r = { ...rec, u: Math.max(Date.now(), (rec as any).u + 1 || 0) };
  const i = list.findIndex((x) => x.id === r.id);
  const next = i >= 0 ? list.map((x, j) => (j === i ? r : x)) : [...list, r];
  content = { ...content, [coll]: next };
  save();
  dirty = true;
  lsSet(K_DIRTY, '1');
  emit();
  scheduleSync();
}
export function remove<K extends CollectionName>(coll: K, id: string) {
  const r = (content[coll] as any[]).find((x) => x.id === id);
  if (r) put(coll, { ...r, del: true });
}

export function replaceContent(c: Content) {
  content = c;
  save();
  emit();
}

// ---------------- connection ----------------

export function getConn(): Conn | null {
  const t = lsGet(K_CONN);
  return t ? { owner: OWNER, repo: REPO, token: t } : null;
}
export function setConn(token: string | null) {
  lsSet(K_CONN, token);
  status = token ? { kind: 'syncing' } : { kind: 'off' };
  emitStatus();
  if (token) void syncNow();
}

export type SyncStatus = { kind: 'off' } | { kind: 'syncing' } | { kind: 'ok'; at: number } | { kind: 'offline' } | { kind: 'error'; message: string };
let status: SyncStatus = getConn() ? { kind: 'syncing' } : { kind: 'off' };
const statusListeners = new Set<() => void>();
const emitStatus = () => statusListeners.forEach((l) => l());
export function useSyncStatus(): SyncStatus {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const f = () => bump(undefined as never);
    statusListeners.add(f);
    return () => void statusListeners.delete(f);
  }, []);
  return status;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 1500);
}

let running: Promise<void> | null = null;
export function syncNow(): Promise<void> {
  if (running) return running;
  running = doSync().finally(() => (running = null));
  return running;
}

async function doSync(attempt = 0): Promise<void> {
  const c = getConn();
  if (!c) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    status = { kind: 'offline' };
    emitStatus();
    return;
  }
  status = { kind: 'syncing' };
  emitStatus();
  try {
    const remote = await readFile(c, DATA_PATH);
    const theirs = remote ? upgrade(JSON.parse(remote.text)) : emptyContent();
    const merged = merge(theirs, content);
    if (!sameContent(merged, content)) replaceContent(merged);
    if (dirty || !remote || !sameContent(merged, theirs)) {
      const res = await writeFile(c, DATA_PATH, JSON.stringify(merged, null, 1), remote?.sha ?? null, 'Update from the app');
      if (res === 'conflict') {
        if (attempt < 3) return doSync(attempt + 1);
        throw new SyncError(409, 'Another device saved at the same moment — try again.');
      }
    }
    dirty = false;
    lsSet(K_DIRTY, null);
    status = { kind: 'ok', at: Date.now() };
  } catch (e) {
    status = e instanceof SyncError ? { kind: 'error', message: e.message } : navigator.onLine === false ? { kind: 'offline' } : { kind: 'error', message: 'Could not reach GitHub.' };
  }
  emitStatus();
}

export function startSyncLoop() {
  if (getConn()) void syncNow();
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
}
