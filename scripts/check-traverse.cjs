const assert = require('node:assert/strict');

// Runs only against the suite's disposable, two-listener installation.
module.exports = async function checkTraverse(browser, base, publicBase) {
 const slug = 'winter-footpath';
 const page = {
  slug, title:'Short winter walks', agent:'Kit', original_request:'Private route question',
  markdown:'Start at the gate.\n\n' + 'Read the blue sign and turn down the path.\n\n'.repeat(45)
   + 'Find the glacial boulder before the next stile.\n\n' + 'Follow the track through the wood.\n\n'.repeat(28)
 };
 const response = await fetch(base+'/api/pages', {method:'POST', headers:{
  'Content-Type':'application/json', Authorization:'Bearer browser-smoke-token-at-least-32-characters'
 }, body:JSON.stringify(page)});
 assert.equal(response.status,201);
 const owner = await browser.newPage({viewport:{width:1280,height:720}, reducedMotion:'reduce'});
 owner.setDefaultTimeout(8000);
 let requests = 0;
 owner.on('request', r => { if (new URL(r.url()).pathname === '/_library/command-items') requests++; });
 try {
  await owner.goto(base+'/');
  const first = owner.locator('[data-slug="'+slug+'"] .row-title');
  const left = await first.evaluate(el => el.getBoundingClientRect().left);
  await owner.keyboard.press('Control+k');
  const query = owner.locator('#query');
  await query.waitFor();
  assert.equal(await first.evaluate(el => el.getBoundingClientRect().left),left);
  await query.press('ArrowUp');
  await query.press('ArrowRight');
  await owner.getByRole('option',{name:/Short winter walks/}).waitFor();
  await query.press('Escape');
  await query.press('ArrowDown'); // Wrap from Recent items to New page.
  await query.press('ArrowDown');
  await query.press('ArrowRight');
  await owner.locator('#palette-target').waitFor();
  assert(await owner.locator('#addLink input[value=private]').isChecked());
  await owner.keyboard.press('Escape');
  await query.fill('glacial');
  await owner.getByRole('option',{name:/Short winter walks/}).click();
  await owner.waitForFunction(()=>document.querySelector('.report-frame')?.offsetHeight>1600);
  assert(!(await owner.locator('#reader-queue').isVisible()));
  await owner.locator('[data-passage]').click();
  await owner.waitForFunction(()=>scrollY>800);
  const report = owner.frameLocator('.report-frame');
  const match = report.getByText('Find the glacial boulder',{exact:false});
  await match.waitFor();
  assert.equal(await match.evaluate(el => el.ownerDocument.referrer),'');
  const {y} = await match.boundingBox();
  assert(y>=0 && y<500,'match must land below the reader bar and in view');
  await owner.evaluate(()=>scrollTo(0,0));
  await owner.locator('.nav-button.more-button').click();
  await owner.locator('[data-open-queue]').click();
  await owner.locator('#reader-queue nav a').first().waitFor();
  const before = requests;
  await owner.reload();
  assert(!(await owner.locator('#reader-queue').isVisible()));
  await owner.goto(base+'/manage/'+slug);
  await owner.locator('.sharing-setup summary').click();
  await owner.locator('#hide-branding').check();
  const preview = new URL(await owner.locator('.visitor-preview').getAttribute('href'),base);
  assert.equal(preview.origin,base);
  await owner.goto(preview.href);
  await owner.locator('body.content-only').waitFor();
  assert.equal(await owner.locator('#reader-queue,[data-open-queue]').count(),0);
  assert.equal(requests,before,'hidden queue must not load items');
  assert.equal((await fetch(publicBase+'/'+slug)).status,404);
  console.log('Traverse passed command navigation, passage jumps, queue reset and private visitor preview.');
 } finally {
  await owner.close();
 }
};
