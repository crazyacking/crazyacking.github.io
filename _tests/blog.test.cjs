const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const engine = require('playwright')[process.env.TEST_BROWSER || 'chromium'];

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'zhihan-test-'));
const site = path.join(temp, 'site');
const origin = 'http://zhihan.test';
let browser;

before(async () => {
  const source = path.join(temp, 'source');
  // Build a disposable copy so the boundary-case article never reaches the real site.
  for (const name of ['_config.yml', '_data', '_includes', '_layouts', '_posts', '_sass',
    'assets', 'cv', 'archives', 'tag', 'tags', 'index.html', 'search.xml']) {
    fs.cpSync(path.join(root, name), path.join(source, name), { recursive: true });
  }
  const fixture = '2000-01-01-search-fixture.md';
  fs.copyFileSync(path.join(__dirname, fixture), path.join(source, '_posts', fixture));
  execFileSync('jekyll', ['build', '--strict_front_matter', '--destination', site],
    { cwd: source, stdio: 'inherit' });
  browser = await engine.launch();
});

after(async () => {
  await browser?.close();
  fs.rmSync(temp, { recursive: true, force: true });
});

async function visit(t, url = '/', options = {}) {
  const page = await browser.newPage({ baseURL: origin, ...options });
  t.after(() => page.close());
  page.setDefaultTimeout(3500);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return route.fulfill({ path: path.join(site, file) });
  });
  await page.goto(url);
  return page;
}

async function openSearch(page) {
  await page.getByRole('button', { name: '搜索文章' }).click();
  await page.locator('dialog a').first().waitFor();
  return page.locator('dialog input');
}

test('search matches rendered commands without decoding literal entities twice', async t => {
  const page = await visit(t);
  const input = await openSearch(page);
  for (const [query, title] of [
    ['docker load < /root/busybox.tar', /Docker/],
    ['sudo yum update && sudo yum install ceph-deploy', /Ceph/],
    ['left < right && right > left', /Search fixture/],
    ['literal &lt; entity', /Search fixture/]
  ]) {
    await input.fill(query);
    assert.match(await page.locator('dialog').innerText(), title, query);
  }
});

test('search never rewrites Markdown headings or binds print to them', async t => {
  const page = await visit(t, '/search-fixture/');
  const headings = page.locator('.prose h2');
  assert.deepEqual(await headings.allTextContents(), ['Results', 'Print']);
  assert.equal(await page.locator('.prose #print').evaluate(el => el.onclick === null), true);
  const input = await openSearch(page);
  await input.fill('GitLab');
  await page.getByRole('button', { name: '关闭搜索' }).click();
  assert.deepEqual(await headings.allTextContents(), ['Results', 'Print']);
});

test('Enter opens the first matching article, not the close button', async t => {
  const page = await visit(t);
  const input = await openSearch(page);
  await input.fill('GitLab');
  const first = await page.locator('dialog a').first().getAttribute('href');
  await input.press('Enter');
  await page.waitForURL(new URL(first, origin).href);
  assert.match(await page.title(), /Docker/);
});

test('empty or unmatched searches stay open on Enter; Escape closes immediately', async t => {
  const page = await visit(t);
  const input = await openSearch(page);
  for (const value of ['   ', 'no-matching-note-xyz']) {
    await input.fill(value);
    await input.press('Enter');
    assert.equal(await input.isVisible(), true);
  }
  await input.press('Escape');
  await page.locator('dialog').waitFor({ state: 'hidden' });
  assert.equal(page.url(), origin + '/');
});

test('an unavailable index can be retried after closing search', async t => {
  const page = await visit(t);
  await page.route('**/search.xml', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.keyboard.press('/');
  await page.locator('dialog').getByText(/搜索索引暂时不可用/).waitFor();
  await page.getByRole('button', { name: '关闭搜索' }).click();
  const input = await openSearch(page);
  await input.fill('GitLab');
  assert.match(await page.locator('dialog a').first().textContent(), /Docker/);
});

test('tag targets never select page controls and work without JavaScript', async t => {
  const page = await visit(t, '/search-fixture/', { javaScriptEnabled: false });
  await page.locator('.byline a').filter({ hasText: '#search' }).click();
  assert.equal(await page.locator(':target').getAttribute('class'), 'post-group');
  for (const tag of ['search', 'theme', 'main', 'top', 'results', 'C++', '数据库']) {
    await page.locator('.topics').getByText('#' + tag, { exact: true }).click();
    assert.equal(await page.locator('.post-group:target h2').textContent(), tag);
  }
});

test('previous unprefixed tag links still work; page shortcuts keep their targets', async t => {
  const page = await visit(t, '/tags/#ceph');
  assert.equal(await page.locator('.post-group:target h2').textContent(), 'ceph');
  await page.locator('footer a[href="#top"]').click();
  assert.equal(await page.locator('body:target').count(), 1);
  for (const tag of ['docker', 'C++', '数据库']) {
    await page.goto('/tags/#' + tag);
    await page.waitForURL(url => decodeURIComponent(url.hash) === '#tag-' + tag);
    assert.equal(await page.locator('.post-group:target h2').textContent(), tag);
  }
});

for (const tag of ['front-end', 'weex']) {
  test(`legacy ${tag} bookmark reaches its original article`, async t => {
    const page = await visit(t, `/tag/#/${tag}%2C`);
    await page.waitForURL('**/tags/#*');
    const group = page.locator('.post-group:target');
    assert.equal(await group.locator('h2').textContent(), tag);
    assert.match(await group.locator('a').first().getAttribute('href'), /basic-of-front-end/);
  });
}

test('JavaScript-only controls stay hidden when scripts cannot run', async t => {
  const page = await visit(t, '/cv/', { javaScriptEnabled: false });
  assert.equal(await page.locator('button:visible').count(), 0);
  assert.equal(await page.locator('.masthead nav a:visible').count(), 3);
});
