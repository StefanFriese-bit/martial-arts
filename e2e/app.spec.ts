// The whole app against a stand-in GitHub (made-up content; nothing real leaves or enters).
import { expect, test, type Page } from '@playwright/test';
import { sample } from '../tests/fixture';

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
