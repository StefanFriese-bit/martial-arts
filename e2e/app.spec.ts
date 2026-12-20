// The whole app against a stand-in GitHub (made-up content; nothing real leaves or enters).
import { expect, test, type Page } from '@playwright/test';
import { sample } from '../tests/fixture';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function fakeGitHub(page: Page, opts: { token?: string } = {}) {
  const store = { text: JSON.stringify(sample()), sha: 'sha0', puts: 0 };
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const auth = req.headers()['authorization'];
    if (auth !== `Bearer ${opts.token ?? 'good-key'}`) return route.fulfill({ status: 401, body: '{}' });
    const url = new URL(req.url());
    if (url.pathname.endsWith('/contents/img/test.png')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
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

test('connect, open the form move by move, filter, search, see a picture', async ({ page }) => {
  await fakeGitHub(page);
  await connect(page);
  await page.getByText('Test Form').click();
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
  await page.getByRole('link', { name: 'Lessons', exact: true }).click();
  await page.getByText('Lesson A').click();
  await expect(page.locator('.notetext')).toHaveText(['Weight on the back leg', 'Do not lean forward']);
});

test('changing a note saves it to the private store', async ({ page }) => {
  const store = await fakeGitHub(page);
  await connect(page);
  await page.getByText('Test Form').click();
  await page.getByText('Relax the shoulders').click();
  await page.locator('.sheet textarea').fill('Relax the shoulders and elbows');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Relax the shoulders and elbows')).toBeVisible();
  await expect.poll(() => store.text, { timeout: 8000 }).toContain('Relax the shoulders and elbows');
  await expect(page.locator('.syncdot')).toHaveText(/Saved/);
});
