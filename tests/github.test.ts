import { describe, expect, it } from 'vitest';
import { b64decode, b64encode, readFile, SyncError, writeFile } from '../src/sync/github';

const conn = { owner: 'o', repo: 'r', token: 't' };
const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe('github store', () => {
  it('base64 round-trips non-ASCII text', () => {
    const s = 'Lián Bù Quán — “step” ✓';
    expect(b64decode(b64encode(s))).toBe(s);
  });
  it('readFile: missing file in a visible repo = null; invisible repo = clear error', async () => {
    const ok404 = (async (u: string) => (u.includes('/contents/') ? res(404) : res(200))) as any;
    expect(await readFile(conn, 'content.json', ok404)).toBeNull();
    const bad = (async () => res(404)) as any;
    await expect(readFile(conn, 'content.json', bad)).rejects.toBeInstanceOf(SyncError);
    const refused = (async () => res(401)) as any;
    await expect(readFile(conn, 'content.json', refused)).rejects.toThrow(/refused/);
  });
  it('writeFile reports a conflict instead of overwriting', async () => {
    const conflict = (async () => res(409)) as any;
    expect(await writeFile(conn, 'content.json', '{}', 'sha1', 'm', conflict)).toBe('conflict');
    let sent: any;
    const ok = (async (_u: string, init: any) => ((sent = JSON.parse(init.body)), res(200, { content: { sha: 'new' } }))) as any;
    expect(await writeFile(conn, 'content.json', '{"a":1}', 'sha1', 'm', ok)).toBe('new');
    expect(sent.sha).toBe('sha1');
    expect(b64decode(sent.content)).toBe('{"a":1}');
  });
});
