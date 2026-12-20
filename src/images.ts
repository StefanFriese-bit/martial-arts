// Pictures live in the private store; each is fetched once with the access key and then kept on the device
// (Cache Storage), so the app shows them offline afterwards.
import { useEffect, useState } from 'preact/hooks';
import { getConn } from './store';

const CACHE = 'ma-images-v1';
const mem = new Map<string, string>();

async function fetchBlob(path: string): Promise<Blob | null> {
  const key = `https://private.store/${path}`;
  try {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) return await hit.blob();
    const c = getConn();
    if (!c) return null;
    const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${path}`, {
      headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github.raw', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!r.ok) return null;
    const blob = await r.blob();
    await cache.put(key, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }));
    return blob;
  } catch {
    return null;
  }
}

/** Object address of a stored picture, or null while loading / not available. */
export function usePicture(path?: string): string | null | 'missing' {
  const [url, setUrl] = useState<string | null | 'missing'>(path ? mem.get(path) ?? null : 'missing');
  useEffect(() => {
    if (!path) return setUrl('missing');
    if (mem.has(path)) return setUrl(mem.get(path)!);
    let alive = true;
    void fetchBlob(path).then((b) => {
      if (!alive) return;
      if (!b) return setUrl('missing');
      const u = URL.createObjectURL(b);
      mem.set(path, u);
      setUrl(u);
    });
    return () => void (alive = false);
  }, [path]);
  return url;
}

export async function cachedCount(): Promise<number> {
  try {
    return (await (await caches.open(CACHE)).keys()).length;
  } catch {
    return 0;
  }
}
export async function clearPictures() {
  mem.clear();
  await caches.delete(CACHE);
}
