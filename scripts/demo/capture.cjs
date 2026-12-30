// From the repo root after building ./cairn and setting up Playwright:
//   node scripts/demo/capture.cjs                 # README images
//   node scripts/demo/capture.cjs --seed NEW_DIR  # keep only a new demo library
// CAIRN_BINARY, CAIRN_CHROMIUM_EXECUTABLE and CAIRN_DEMO_OUT override local paths.
const assert = require('node:assert/strict');
const {execFileSync, spawn} = require('node:child_process');
const {randomInt} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {chromium} = require('playwright');
const {examples, question, query, title, slug} = require('./examples.cjs');

const binary = path.resolve(process.env.CAIRN_BINARY || 'cairn');
const out = path.resolve(process.env.CAIRN_DEMO_OUT || 'docs/images');
const env = {TZ: 'UTC'}; // Never inherit personal Cairn, mail or proxy settings.
const address = () => '127.0.0.1:' + randomInt(49152, 65536);

async function serve(dir) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const owner = address(), visitor = address();
    if (owner === visitor) continue;
    const base = 'http://' + owner, shared = 'http://' + visitor;
    const child = spawn(binary, ['serve', '-data', dir, '-listen', owner,
      '-public-listen', visitor, '-public-base-url', shared], {env, stdio: ['ignore', 'ignore', 'pipe']});
    const closed = new Promise(resolve => child.once('close', resolve));
    const stop = async () => {
      if (child.exitCode === null && !child.signalCode) child.kill();
      await closed;
    };
    let log = '', timer;
    try {
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('Cairn did not start')), 10000);
        child.once('error', reject);
        child.once('exit', () => reject(Error(log || 'Cairn stopped before startup')));
        child.stderr.on('data', chunk => {
          log += chunk;
          if (log.includes('Cairn private listener: ' + owner)) resolve();
        });
      });
      console.log('Local owner ' + base + '/ and visitor ' + shared + '/');
      return {base, shared, stop};
    } catch (error) {
      await stop();
      if (!log.includes('another program is using that port')) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw Error('Could not bind two loopback ports');
}

async function seed(browser, base, dir, now) {
  const token = fs.readFileSync(path.join(dir, 'publisher-token'), 'utf8').trim();
  const items = await examples(browser);
  for (const item of items) {
    const headers = {authorization: 'Bearer ' + token};
    let body, endpoint;
    if (item.file) {
      const {file, bytes, type, ...fields} = item;
      endpoint = 'files';
      body = new FormData();
      body.set('file', new Blob([bytes], {type}), file);
      for (const [key, value] of Object.entries(fields)) body.set(key, value);
    } else {
      endpoint = item.url ? 'links' : 'pages';
      headers['content-type'] = 'application/json';
      body = JSON.stringify(item);
    }
    const reply = await fetch(base + '/api/' + endpoint, {method: 'POST', headers, body, redirect: 'error'});
    if (reply.status !== 201) throw Error(item.slug + ': ' + await reply.text());
    assert.equal((await reply.json()).slug, item.slug);
  }

  // Publishing sets today's date. Spread only these new fixtures over several
  // days, so the real library can show date groups and a mix of reading states.
  const db = new DatabaseSync(path.join(dir, 'cairn.sqlite'));
  try {
    const edit = db.prepare('UPDATE pages SET created_at=?,updated_at=?,opened_at=?,starred=? WHERE slug=?');
    items.forEach(({slug}, i) => {
      const date = new Date(now - (Math.floor(i / 3) * 24 + i % 3 * 2) * 3600000 - 420000).toISOString();
      assert.equal(edit.run(date, date, i < 2 ? '' : date, Number(['phare', 'proofs'].includes(slug)), slug).changes, 1);
    });
  } finally {
    db.close();
  }
  console.log('Published ' + items.length + ' fictional items.');
}

async function capture(browser, {base, shared}, now, staging) {
  const errors = [];
  const pageFor = async (width, height, colorScheme = 'light') => {
    const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: 1, isMobile: width < 600, hasTouch: width < 600,
      locale: 'en-GB', timezoneId: 'UTC', reducedMotion: 'reduce', colorScheme});
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(now);
    await page.route('**/*', route => [base, shared].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort());
    return page;
  };
  const shot = async (page, name, clip) => {
    for (const frame of page.frames()) await frame.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(img => img.getBoundingClientRect().top < innerHeight && img.width)
        .map(img => img.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await page.waitForFunction(() => !document.querySelector('.toc-panel')?.getAnimations()
      .some(animation => animation.playState === 'running'));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ' overflows');
    const session = await page.context().newCDPSession(page);
    const {data} = await session.send('Page.captureScreenshot', {
      format: 'webp', quality: 80, clip: clip && {...clip, scale: 1}
    });
    await session.detach();
    fs.writeFileSync(path.join(staging, name + '.webp'), data, 'base64');
  };
  const read = async page => {
    const frame = page.frameLocator('iframe.report-frame');
    await frame.getByText('Yes. Put a 60 cm deep desk under the window.').waitFor();
    await frame.locator('img').first().waitFor();
    await page.waitForFunction(() => document.querySelector('iframe.report-frame').offsetHeight > 400);
    assert(!await page.locator('#reader-queue').isVisible());
  };

  const owner = await pageFor(1240, 755);
  await owner.goto(base + '/');
  await owner.locator('[data-slug="' + slug + '"] .row-title').waitFor();
  await shot(owner, 'library');
  await owner.keyboard.press('Control+k');
  await owner.locator('#query').fill(query);
  await owner.locator('#palette-results [role=option]').filter({hasText: title}).waitFor();
  const rect = await owner.locator('#searchDialog').boundingBox();
  await shot(owner, 'search', {x: Math.floor(rect.x) - 45, y: Math.floor(rect.y) - 35,
    width: Math.ceil(rect.width) + 90, height: Math.ceil(rect.height) + 70});
  await owner.getByRole('option', {name: /^Search library for/}).click();
  const found = owner.locator('[data-slug="' + slug + '"]');
  await found.locator('.snippet mark').first().waitFor();
  assert.match(await found.innerText(), /In your request/i);
  await found.locator('.row-title').press('Enter');
  await read(owner);
  await owner.locator('#report-request-text mark').first().waitFor();
  assert((await owner.locator('#report-request-text').innerText()).includes(query));
  assert.equal(await owner.locator('.reader-match p').count(), 0, 'Do not repeat the full request');
  // Compare the same canonical page on both listeners, without the search trail.
  await owner.setViewportSize({width: 980, height: 822});
  await owner.goto(base + '/' + slug);
  await read(owner);
  assert.equal(await owner.locator('#report-request-text').innerText(), question);
  await shot(owner, 'answer');

  const link = shared + '/' + slug;
  assert.equal((await fetch(link)).status, 404);
  await owner.goto(base + '/manage/' + slug);
  await owner.locator('.sharing-setup summary').click();
  await owner.getByRole('button', {name: 'Share page', exact: true}).click();
  await owner.getByRole('button', {name: 'Stop sharing', exact: true}).waitFor();

  const visitor = await pageFor(390, 680, 'dark');
  const response = await visitor.goto(link);
  assert.equal(response.status(), 200);
  assert(!(await response.text()).toLowerCase().includes(query), 'Visitor HTML contains private text');
  await read(visitor);
  assert.equal(await visitor.locator('#reader-queue, .report-request, .reader-match, #reader-menu').count(), 0);
  for (const frame of visitor.frames()) {
    const html = await frame.content();
    assert(!html.includes(question) && !html.toLowerCase().includes(query), 'Visitor received private text');
  }
  await shot(visitor, 'shared');
  assert.deepEqual(errors, [], 'Page script errors during capture');
  fs.mkdirSync(out, {recursive: true});
  for (const name of fs.readdirSync(staging)) fs.copyFileSync(path.join(staging, name), path.join(out, name));
  console.log('Verified private search and visitor access. Wrote four screenshots to ' + out);
}

async function main() {
  const args = process.argv.slice(2);
  const keep = args.length === 2 && args[0] === '--seed' && args[1];
  if (args.length && !keep) throw Error('Usage: node scripts/demo/capture.cjs [--seed NEW_DIR]');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cairn-traverse-'));
  const dir = keep ? path.resolve(keep) : path.join(tmp, 'data');
  let server, browser;
  try {
    fs.mkdirSync(dir, {mode: 0o700}); // Refuse any existing directory, even if empty.
    execFileSync(binary, ['init', '-data', dir, '-owner', 'Alex'], {env});
    server = await serve(dir);
    browser = await chromium.launch({headless: true, executablePath: process.env.CAIRN_CHROMIUM_EXECUTABLE || undefined});
    const now = keep ? Date.now() : Date.parse('2026-10-16T16:30:00Z');
    await seed(browser, server.base, dir, now);
    if (keep) {
      console.log('Demo library ready at ' + dir);
      return;
    }
    const staging = path.join(tmp, 'images');
    fs.mkdirSync(staging);
    await capture(browser, server, now, staging);
  } finally {
    try {
      await browser?.close();
    } finally {
      await server?.stop();
      fs.rmSync(tmp, {recursive: true, force: true});
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
