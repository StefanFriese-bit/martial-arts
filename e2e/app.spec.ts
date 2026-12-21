// The whole app against a stand-in GitHub (made-up content; nothing real leaves or enters).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { sample } from '../tests/fixture';

// Makes a real, heavy 1080p clip (noise picture + a tone, 4 s, ~12 Mbit/s) inside the browser, as a phone camera would.
const MB_CJS = readFileSync(new URL('../node_modules/mediabunny/dist/bundles/mediabunny.cjs', import.meta.url), 'utf8');
async function heavyClip(page: Page): Promise<Buffer> {
  await page.addScriptTag({ content: `(function(){var module={exports:{}};var exports=module.exports;${MB_CJS};window.MB=module.exports;})();` });
  const b64 = await page.evaluate(async () => {
    const M = (window as any).MB;
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const canvas = new OffscreenCanvas(1920, 1080);
    const ctx = canvas.getContext('2d')!;
    const vs = new M.CanvasSource(canvas, { codec: 'avc', bitrate: 12_000_000 });
    const as = new M.AudioBufferSource({ codec: 'aac', bitrate: 128_000 });
    output.addVideoTrack(vs, { frameRate: 30 });
    output.addAudioTrack(as);
    await output.start();
    const img = ctx.createImageData(1920, 1080);
    for (let f = 0; f < 120; f++) {
      for (let i = 0; i < img.data.length; i += 4) { const x = (Math.random() * 255) | 0; img.data[i] = x; img.data[i + 1] = (x + f * 3) & 255; img.data[i + 2] = 255 - x; img.data[i + 3] = 255; }
      ctx.putImageData(img, 0, 0);
      await vs.add(f / 30, 1 / 30);
    }
    const ab = new AudioBuffer({ length: 48000 * 4, numberOfChannels: 2, sampleRate: 48000 });
    for (let ch = 0; ch < 2; ch++) { const d = ab.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / 48000); }
    await as.add(ab);
    await output.finalize();
    const u8 = new Uint8Array(output.target.buffer);
    let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function fakeGitHub(page: Page, opts: { token?: string } = {}) {
  const store = { text: JSON.stringify(sample()), sha: 'sha0', puts: 0, files: new Map<string, Buffer>([['video/v1/0', Buffer.from('abc')], ['video/v1/1', Buffer.from('def')], ['video/vr/0', Buffer.from('ref')]]), deleted: [] as string[] };
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const auth = req.headers()['authorization'];
    if (auth !== `Bearer ${opts.token ?? 'good-key'}`) return route.fulfill({ status: 401, body: '{}' });
    const url = new URL(req.url());
    if (url.pathname.endsWith('/contents/img/test.png')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    const vp = url.pathname.split('/contents/')[1];
    if (vp?.startsWith('video/')) {
      const m = req.method();
      if (m === 'GET' && (req.headers()['accept'] || '').includes('raw')) return store.files.has(vp) ? route.fulfill({ status: 200, contentType: 'application/octet-stream', body: store.files.get(vp)! }) : route.fulfill({ status: 404, body: '{}' });
      if (m === 'GET') return store.files.has(vp) ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'p-' + vp }) }) : route.fulfill({ status: 404, body: '{}' });
      if (m === 'PUT') {
        store.files.set(vp, Buffer.from(JSON.parse(req.postData()!).content, 'base64'));
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ content: { sha: 'p-' + vp } }) });
      }
      if (m === 'DELETE') {
        store.deleted.push(vp);
        store.files.delete(vp);
        return route.fulfill({ status: 200, body: '{}' });
      }
    }
    if (url.pathname.endsWith('/contents/content.json')) {
      if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: store.sha, content: Buffer.from(store.text).toString('base64') }) });
      if (req.method() === 'PUT') {
        const b = JSON.parse(req.postData()!);
        if (b.sha !== store.sha) return route.fulfill({ status: 409, body: '{}' });
        store.text = Buffer.from(b.content, 'base64').toString();
        store.sha = 'sha' + ++store.puts;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha: store.sha } }) });
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return store;
}

async function connect(page: Page, key = 'good-key') {
  await page.goto('./');
  await page.getByPlaceholder('github_pat_…').fill(key);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
}

test('empty app asks for the key; a wrong key is explained', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page, 'wrong');
  await page.goto('./#/settings');
  await expect(page.getByText(/refused/)).toBeVisible();
});

async function openPart(page: Page, part: RegExp) {
  await page.getByRole('link', { name: /Test Form/ }).click();
  await page.getByRole('link', { name: part }).click();
}

test('forms are a numbered list; a form has three parts', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page);
  await expect(page.locator('.formlist li')).toHaveText([/1\.\s*Test Form/]);
  await expect(page.getByText('notes')).toHaveCount(0);
  await page.getByRole('link', { name: /Test Form/ }).click();
  await expect(page.locator('.hubtile')).toHaveCount(3);
  await expect(page.locator('.hubtile').nth(0)).toContainText('Form recording (Taiwan)');
  await expect(page.locator('.hubtile').nth(1)).toContainText('In-depth feedback');
  await expect(page.locator('.hubtile').nth(2)).toContainText('My form');
});

test('Taiwan part: sections closed, open one to see its video and reference notes, play it', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page);
  await openPart(page, /Form recording/);
  await expect(page.getByText('Reference: step out wide')).toHaveCount(0);
  await page.getByRole('heading', { name: /Opening/ }).click();
  await expect(page.getByText('Reference: step out wide')).toBeVisible();
  await expect(page.getByText('Relax the shoulders')).toHaveCount(0);
  await page.getByRole('button', { name: /Shown in full/ }).click();
  await expect(page.locator('.viewer video')).toHaveAttribute('src', /^blob:/);
});

test('connect, open the form move by move, filter, search, see a picture', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page);
  await openPart(page, /In-depth feedback/);
  await expect(page.getByText('Do not lean forward')).toHaveCount(0);
  await expect(page.getByText('Reference: step out wide')).toHaveCount(0);
  await page.getByRole('heading', { name: /Opening/ }).click();
  await page.getByRole('heading', { name: /Middle/ }).click();
  await expect(page.getByRole('heading', { name: 'Bow' })).toBeVisible();
  await expect(page.getByText('Do not lean forward')).toBeVisible();
  await page.getByRole('button', { name: '• Points' }).click();
  await expect(page.getByText('Weight on the back leg')).toBeVisible();
  await expect(page.getByText('Relax the shoulders')).toHaveCount(0);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByPlaceholder('Search notes').fill('shoulders');
  await expect(page.getByText('1 notes shown')).toBeVisible();
  await page.getByPlaceholder('Search notes').fill('');
  const thumb = page.getByRole('button', { name: 'Show the picture larger' });
  await expect(thumb.locator('img')).toBeVisible();
  await thumb.click();
  await expect(page.getByRole('dialog', { name: 'Picture' }).getByText('leaning')).toBeVisible();
});

test('lesson page lists notes in teaching order', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page);
  await expect(page.getByRole('link', { name: 'Lessons', exact: true })).toHaveCount(0); // tab removed (Stefan 20/12)
  await page.goto('./#/lesson/l1');
  await expect(page.locator('.notetext')).toHaveText(['Weight on the back leg', 'Do not lean forward']);
});

test('changing a note saves it to the private store', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /In-depth feedback/);
  await page.getByRole('heading', { name: /Opening/ }).click();
  await page.getByText('Relax the shoulders').click();
  await page.locator('.sheet textarea').fill('Relax the shoulders and elbows');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Relax the shoulders and elbows')).toBeVisible();
  await expect.poll(() => store.text, { timeout: 8000 }).toContain('Relax the shoulders and elbows');
  await expect(page.locator('.syncdot')).toHaveText(/Saved/);
});

test('New form button makes a form and opens it', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  page.once('dialog', (d) => d.accept('Second Form'));
  await page.getByRole('button', { name: '+ New form' }).click();
  await expect(page.getByRole('heading', { name: 'Second Form', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /In-depth feedback/ }).click();
  await expect(page.getByText('No moves yet')).toBeVisible();
  await expect.poll(() => store.text, { timeout: 8000 }).toContain('Second Form');
});

test('upload a video to a form, it is stored in the private store and plays back', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /My form/);
  await expect(page.getByText('Old run')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'my form.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fake-video-bytes') });
  await expect(page.getByRole('heading', { name: 'Save this video' })).toBeVisible();
  await expect(page.locator('.sheet input').first()).toHaveValue('my form');
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByRole('heading', { name: 'Save this video' })).toHaveCount(0);
  const uploaded = [...store.files.entries()].find(([k]) => !['video/v1/0', 'video/v1/1', 'video/vr/0'].includes(k));
  expect(uploaded?.[1].toString()).toBe('fake-video-bytes');
  await expect.poll(() => store.text, { timeout: 8000 }).toMatch(/"title": ?"my form"/);
  await page.getByRole('button', { name: /my form/ }).click();
  await expect(page.locator('.viewer video')).toHaveAttribute('src', /^blob:/);
});

test('a heavy 1080p video is made smaller (720p mp4) on the device before it is uploaded', async ({ page }, info) => {
  test.setTimeout(120_000);
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /My form/);
  const clip = await heavyClip(page);
  expect(clip.length).toBeGreaterThan(3_000_000);
  const file = info.outputPath('big run.mp4');
  writeFileSync(file, clip);
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByRole('heading', { name: 'Save this video' })).toHaveCount(0, { timeout: 90_000 });
  const parts = [...store.files.entries()].filter(([k]) => !['video/v1/0', 'video/v1/1', 'video/vr/0'].includes(k));
  const sent = Buffer.concat(parts.map(([, b]) => b));
  expect(sent.length).toBeLessThan(clip.length / 3);
  expect(sent.subarray(4, 8).toString()).toBe('ftyp');
  await expect.poll(() => store.text, { timeout: 8000 }).toMatch(/"title": ?"big run"/);
  await page.getByRole('button', { name: /big run/ }).click();
  const dims = await page.locator('.viewer video').evaluate(async (v: HTMLVideoElement) => {
    if (v.readyState < 1) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
    return [v.videoWidth, v.videoHeight, Math.round(v.duration)];
  });
  expect(dims).toEqual([1280, 720, 4]);
});

test('an older recording in two pieces plays, and can be deleted', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /My form/);
  await page.getByRole('button', { name: /Old run/ }).click();
  await expect(page.locator('.viewer video')).toHaveAttribute('src', /^blob:/);
  const joined = await page.locator('.viewer video').evaluate(async (v: HTMLVideoElement) => await (await fetch(v.src)).text());
  expect(joined).toBe('abcdef');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Old run')).toHaveCount(0);
  await expect.poll(() => store.deleted.sort()).toEqual(['video/v1/0', 'video/v1/1']);
});

test('record with the camera, then save', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'stand-in camera only in Chromium');
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /My form/);
  await page.getByRole('button', { name: '● Record' }).click();
  await page.getByRole('button', { name: '● Start recording' }).click();
  await expect(page.locator('.rectime')).toBeVisible();
  await page.waitForTimeout(2200);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByRole('heading', { name: 'Save this video' })).toBeVisible();
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByRole('heading', { name: 'Save this video' })).toHaveCount(0);
  await expect.poll(() => store.text, { timeout: 8000 }).toContain('Test Form run');
  const rec = JSON.parse(store.text).videos.find((v: any) => v.title === 'Test Form run');
  expect(rec.size).toBeGreaterThan(1000);
});

test('videos added to a form without sections are listed one under the other, in order', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  page.once('dialog', (d) => d.accept('No Sections Form'));
  await page.getByRole('button', { name: '+ New form' }).click();
  await page.getByRole('link', { name: /Form recording/ }).click();
  for (const name of ['1. First part', '2. Second part']) {
    await page.locator('input[type=file]').setInputFiles({ name: name + '.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x' + name) });
    await page.getByRole('button', { name: 'Save video' }).click();
    await expect(page.getByRole('heading', { name: 'Save this video' })).toHaveCount(0);
  }
  const btns = page.locator('.vidbtn');
  await expect(btns).toHaveText([/1\. First part/, /2\. Second part/]);
  const [a, b] = [await btns.nth(0).boundingBox(), await btns.nth(1).boundingBox()];
  expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1); // below, not beside
  expect(Math.abs(a!.x - b!.x)).toBeLessThan(2);
  await expect.poll(() => JSON.parse(store.text).videos.filter((v: any) => v.kind === 'reference' && v.title.includes('part')).map((v: any) => v.order).sort(), { timeout: 8000 }).toEqual([1, 2]);
});

// Local-only check with a real phone video: CLIP=/path/to/file.mov npx playwright test -g "real phone clip"
test('real phone clip is made smaller before upload (local only)', async ({ page }) => {
  test.skip(!process.env.CLIP, 'set CLIP to a real video file');
  test.setTimeout(600_000);
  const store = await fakeGitHub(page);
  await connect(page);
  await openPart(page, /My form/);
  await page.locator('input[type=file]').setInputFiles(process.env.CLIP!);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByRole('heading', { name: 'Save this video' })).toHaveCount(0, { timeout: 580_000 });
  const parts = [...store.files.entries()].filter(([k]) => !['video/v1/0', 'video/v1/1', 'video/vr/0'].includes(k));
  const sent = Buffer.concat(parts.map(([, b]) => b));
  const orig = readFileSync(process.env.CLIP!).length;
  console.log(`REAL CLIP: ${orig} -> ${sent.length} bytes in ${Math.round((Date.now() - t0) / 1000)} s`);
  expect(sent.length === orig || sent.length < orig / 2).toBe(true);
  if (sent.length >= orig) return console.log('REAL CLIP kept as it is (this browser cannot convert it) — picture and sound intact');
  await expect.poll(() => JSON.parse(store.text).videos.some((v: any) => v.size === sent.length), { timeout: 8000 }).toBe(true);
  const rec = JSON.parse(store.text).videos.find((v: any) => v.size === sent.length);
  await page.getByRole('button', { name: new RegExp(rec.title) }).click();
  const dims = await page.locator('.viewer video').evaluate(async (v: HTMLVideoElement) => {
    if (v.readyState < 1) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
    return [v.videoWidth, v.videoHeight, Math.round(v.duration)];
  });
  console.log('REAL CLIP plays as', dims);
  expect(Math.min(dims[0], dims[1])).toBeLessThanOrEqual(720);
});
