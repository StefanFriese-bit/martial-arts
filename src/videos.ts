// My own form videos: uploaded to the private store in pieces, then the record is saved (so a record
// never points at a video that is not fully there). Played back by fetching the pieces with the key.
import { MAX_VIDEO_BYTES, shrunkBytes, PART_BYTES, niceBytes, niceSeconds, uid, videoPartPath, type Video } from './model';
import { blobToB64, deleteBinary, readBinary, writeBinary, SyncError } from './sync/github';
import { getConn, put, remove } from './store';

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Length of a video file in seconds, or undefined when the browser cannot tell (some recordings). */
export function probeSeconds(b: Blob): Promise<number | undefined> {
  return new Promise((res) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(b);
    const done = (x?: number) => (URL.revokeObjectURL(url), res(x && isFinite(x) ? x : undefined));
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done();
    setTimeout(() => done(), 4000);
    v.src = url;
  });
}

/** The most a file may be BEFORE it is made smaller on the device (a long 4K clip). */
export const MAX_INPUT_BYTES = 4 * 1024 * 1024 * 1024;
export function checkInput(b: Blob, seconds?: number): string | null {
  if (b.size === 0) return 'This video is empty.';
  if (seconds && b.size > MAX_VIDEO_BYTES && shrunkBytes(seconds) > 0.95 * MAX_VIDEO_BYTES) return `This video is ${niceSeconds(seconds)} long — even made smaller it would be over ${niceBytes(MAX_VIDEO_BYTES)}, the most one video can be. About 25 minutes fits: trim it in Photos, or split it in two.`;
  if (b.size > MAX_INPUT_BYTES) return `This video is ${niceBytes(b.size)} — too big to handle on this device. Trim it in Photos first.`;
  return null;
}

/** The most the store takes, checked on the file that is actually uploaded (after making it smaller). */
export function checkSize(b: Blob): string | null {
  if (b.size > MAX_VIDEO_BYTES) return `This video is ${niceBytes(b.size)} — the most the store takes is ${niceBytes(MAX_VIDEO_BYTES)}. Record a shorter piece (about 25 minutes fits), or trim it in Photos first.`;
  if (b.size === 0) return 'This video is empty.';
  return null;
}

export async function uploadVideo(blob: Blob, meta: { formId: string; title: string; date: string; note?: string; seconds?: number; kind?: 'mine' | 'reference'; sectionId?: string; order?: number }, onProgress: (done: number, total: number) => void): Promise<Video> {
  const c = getConn();
  if (!c) throw new SyncError(0, 'Connect the private store first (Settings).');
  const err = checkSize(blob);
  if (err) throw new SyncError(0, err);
  const id = uid('v');
  const parts = Math.ceil(blob.size / PART_BYTES);
  onProgress(0, parts);
  for (let i = 0; i < parts; i++) {
    const b64 = await blobToB64(blob.slice(i * PART_BYTES, (i + 1) * PART_BYTES));
    let tries = 0;
    for (;;) {
      try {
        await writeBinary(c, videoPartPath(id, i), b64, `Video ${meta.title} (${i + 1}/${parts})`);
        break;
      } catch (e) {
        if (++tries >= 3) throw e;
        await new Promise((r) => setTimeout(r, 1500 * tries));
      }
    }
    onProgress(i + 1, parts);
  }
  const v: Video = { id, u: 0, formId: meta.formId, title: meta.title, date: meta.date, mime: blob.type || 'video/mp4', size: blob.size, parts, seconds: meta.seconds, note: meta.note || undefined, ...(meta.kind === 'reference' ? { kind: 'reference' as const, sectionId: meta.sectionId, order: meta.order } : {}) };
  put('videos', v);
  return v;
}

const loaded = new Map<string, string>();
export async function loadVideo(v: Video, onProgress?: (done: number, total: number) => void): Promise<string> {
  const hit = loaded.get(v.id);
  if (hit) return hit;
  const c = getConn();
  if (!c) throw new SyncError(0, 'Connect the private store first (Settings).');
  const pieces: Blob[] = [];
  for (let i = 0; i < v.parts; i++) {
    pieces.push(await readBinary(c, videoPartPath(v.id, i)));
    onProgress?.(i + 1, v.parts);
  }
  const url = URL.createObjectURL(new Blob(pieces, { type: v.mime }));
  loaded.set(v.id, url);
  return url;
}

/** Removes the record first (gone from every device), then the pieces in the store. */
export async function deleteVideo(v: Video): Promise<void> {
  remove('videos', v.id);
  const c = getConn();
  if (!c) return;
  for (let i = 0; i < v.parts; i++) await deleteBinary(c, videoPartPath(v.id, i), `Delete video ${v.title}`).catch(() => undefined);
}

/** Best recording format this browser offers (iPhone Safari: mp4; Chrome: webm or mp4). */
export function recorderMime(): string {
  const options = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  if (typeof MediaRecorder === 'undefined') return '';
  return options.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
export const RECORD_BITS = 2_000_000; // ~15 MB a minute at 720p
