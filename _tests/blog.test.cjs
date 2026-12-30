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
  const config = ['_config.yml', path.join(__dirname, 'pagination.yml')].join(',');
  execFileSync('jekyll', ['build', '--config', config, '--strict_front_matter', '--destination', site],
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
    const file = path.join(site, url.pathname);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file });
  });
  await page.goto(url);
  return page;
}

async function openSearch(page) {
  await page.getByRole('button', { name: '搜索文章' }).click();
  await page.locator('dialog a').first().waitFor();
  return page.locator('dialog input');
}

test('navigation stays icon-only and labelled on desktop and mobile', async t => {
  const page = await visit(t);
  const nav = page.getByRole('navigation', { name: '站点导航' });
  const brand = page.locator('.brand');
  for (const width of [1180, 577, 540, 390, 320]) {
    await page.setViewportSize({ width, height: 810 });
    assert.equal((await nav.innerText()).trim(), '');
    assert.equal(await nav.locator('svg:visible').count(), 5);
    for (const name of ['归档', '标签', '简历', '搜索文章', '切换深色模式']) {
      const action = nav.getByLabel(name, { exact: true });
      assert.ok(await action.getAttribute('title'));
      const box = await action.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= width);
    }
    const header = await brand.boundingBox();
    const icons = await nav.boundingBox();
    assert.ok(header.x >= 0 && header.x + header.width <= width);
    assert.equal(icons.y > header.y + header.height, width <= 576);
  }
  await nav.getByRole('link', { name: '归档' }).click();
  assert.equal(await nav.locator('[aria-current="page"]').getAttribute('aria-label'), '归档');
});

test('large text keeps the whole brand and icon row on screen', async t => {
  const page = await visit(t);
  await page.addStyleTag({ content: 'html { font-size: 24px }' });
  for (const width of [320, 371, 390, 412, 577]) {
    await page.setViewportSize({ width, height: 810 });
    const title = await page.locator('.brand').boundingBox();
    const nav = await page.locator('.masthead nav').boundingBox();
    assert.ok(title.x >= 0 && title.x + title.width <= width, `title at ${width}px`);
    assert.ok(nav.x >= 0 && nav.x + nav.width <= width, `navigation at ${width}px`);
    assert.ok(title.y + title.height <= nav.y || title.x + title.width <= nav.x);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('post summaries and tags navigate independently across paginated lists', async t => {
  const page = await visit(t);
  assert.equal(await page.locator('.entry').count(), 2);
  const summary = page.locator('.entry-link[href="/search-fixture/"] p');
  const visited = new Set();
  while (!await summary.count()) {
    assert.ok(!visited.has(page.url()), 'pagination loop');
    visited.add(page.url());
    await page.locator('.adjacent a[rel="next"]').click();
  }
  await summary.click();
  await page.waitForURL('**/search-fixture/');
  await page.locator('.byline a[rel="tag"]').first().click();
  assert.equal(await page.locator('.post-group:target h2').textContent(), 'search');
});

test('tabbing back to search gives the input a visible focus indicator', async t => {
  const page = await visit(t);
  const input = await openSearch(page);
  const focusStyle = () => input.evaluate(el => {
    const style = getComputedStyle(el);
    const form = getComputedStyle(el.form);
    return [style.outline, style.boxShadow, form.borderBottom, form.boxShadow];
  });
  await input.press('Tab');
  const unfocused = await focusStyle();
  await page.keyboard.press('Shift+Tab');
  assert.ok(await input.evaluate(el => el.matches(':focus-visible')));
  assert.notDeepEqual(await focusStyle(), unfocused);
});

test('search shows context for body matches and closes on backdrop clicks', async t => {
  const page = await visit(t, '/', { viewport: { width: 390, height: 660 } });
  const input = await openSearch(page);
  assert.equal(await page.locator('dialog form svg:visible').count(), 2);
  assert.equal(await page.locator('dialog small').count(), 0);
  const command = 'docker load < /root/busybox.tar';
  await input.fill(command);
  const excerpt = await page.locator('.search-results a small').textContent();
  assert.ok(excerpt.includes(command) && excerpt.length > command.length);
  await input.click();
  assert.ok(await input.isVisible());
  await page.mouse.click(4, 4);
  await page.locator('dialog').waitFor({ state: 'hidden' });
});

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

async function stallFirstSearch(page) {
  await page.route('**/search.xml', () => {}, { times: 1 });
  await Promise.all([page.waitForRequest('**/search.xml'), page.keyboard.press('/')]);
  await page.getByText('正在加载文章…').waitFor();
}

test('closing search cancels a stuck request and reopening fetches fresh results', async t => {
  const page = await visit(t);
  await stallFirstSearch(page);
  const cancelled = page.waitForEvent('requestfailed', req => req.url().endsWith('/search.xml'));
  await page.keyboard.press('Escape');
  await cancelled;
  const input = await openSearch(page);
  await input.fill('left < right');
  assert.match(await page.locator('dialog a').first().textContent(), /Search fixture/);
});

test('a queued close event cannot cancel a newly opened search', async t => {
  const page = await visit(t);
  await stallFirstSearch(page);
  await page.evaluate(() => {
    document.querySelector('dialog').close();
    document.querySelector('[data-open-search]').click();
  });
  await page.locator('dialog a').first().waitFor();
  assert.ok(await page.locator('dialog').isVisible());
});

test('a timed-out index request can be retried without reloading the page', async t => {
  const page = await visit(t);
  await page.clock.install();
  await stallFirstSearch(page);
  await page.clock.fastForward(11_000);
  await page.locator('dialog').getByText(/超时/).waitFor();
  await page.getByRole('button', { name: '关闭搜索' }).click();
  await openSearch(page);
});

test('tag targets never select page controls and work without JavaScript', async t => {
  const page = await visit(t, '/search-fixture/', { javaScriptEnabled: false });
  await page.locator('.byline a').filter({ hasText: 'search' }).click();
  assert.equal(await page.locator(':target').getAttribute('class'), 'post-group');
  for (const tag of ['search', 'theme', 'main', 'top', 'results', 'C++', '数据库']) {
    await page.locator('.topics').getByText(tag, { exact: true }).click();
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
