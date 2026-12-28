const assert = require('node:assert/strict');

module.exports = async function checkSharing(browser, base, publicBase) {
 const context = await browser.newContext({viewport:{width:390,height:844}, hasTouch:true, isMobile:true});
 const owner = await context.newPage();
 owner.setDefaultTimeout(7000);
 const visit = path => fetch(publicBase + path, {redirect:'manual'});
 const expectStatus = async (paths, status) => {
  for (const path of paths) assert.equal((await visit(path)).status, status, path);
 };
 const noOverflow = async width => {
  const scrollWidth = await owner.evaluate(() => document.documentElement.scrollWidth);
  assert(scrollWidth <= width + 1, `${owner.url()}: ${scrollWidth}px at ${width}px`);
 };
 const remove = async slug => {
  await owner.goto(base + '/manage/' + slug + '/delete');
  await owner.getByRole('button', {name:'Delete permanently', exact:true}).click();
  await owner.waitForURL(url => url.pathname === '/');
 };
 const title = 'Wednesday afternoon workshop notes with very long answers about the fixtures, lamps, fittings and everything else the workshop is planning to order before the end of the month';
 const file = '/mobile-sharing-file', alias = '/mobile-shared-copy';
 const targets = [file, file+'.zip', file+'?download=1', alias, alias+'.zip', alias+'?download=1'];
 try {
  await owner.goto(base+'/import');
  await owner.locator('#document').setInputFiles({name:'fixture.zip',mimeType:'application/zip',buffer:Buffer.from('PK test fixture')});
  await owner.locator('[name=title]').fill(title);
  await owner.locator('.more-fields summary').click();
  await owner.locator('#import-slug').fill(file.slice(1));
  await owner.getByRole('button',{name:'Save private page'}).click();
  await owner.waitForURL('**'+file);
  await expectStatus(targets,404);

  await owner.goto(base+'/manage'+file);
  await owner.locator('.sharing-setup summary').click();
  await owner.locator('#link-name').fill(alias.slice(1));
  await owner.locator('#share-visibility').selectOption('protected');
  await owner.locator('#share-password').fill('temporary password');
  await expectStatus(targets,404);
  await owner.locator('#sharing-form').getByRole('link',{name:'Cancel',exact:true}).click();
  await owner.locator('.sharing-setup:not([open])').waitFor();
  assert.equal(await owner.locator('#link-name').inputValue(), file.slice(1));
  await expectStatus(targets,404);

  await owner.locator('.sharing-setup summary').click();
  await owner.locator('#link-name').fill(alias.slice(1));
  await owner.locator('#share-visibility').selectOption('protected');
  await owner.getByRole('button',{name:'Share page',exact:true}).click();
  await owner.locator('#share-password-error').getByText('Use at least 8 characters.').waitFor();
  assert.equal(await owner.locator('#link-name').inputValue(), alias.slice(1));
  assert.equal(await owner.locator('.copy-button').count(),0);
  await expectStatus(targets,404);
  await owner.locator('#share-password').fill('temporary password');
  await owner.getByRole('button',{name:'Share page',exact:true}).click();
  await owner.locator('#sharing-state').getByText('Shared with a password.',{exact:true}).waitFor();
  await expectStatus(targets,401);
  await owner.locator('#link-name').fill('still-a-draft');
  assert(await owner.locator('.copy-button').isDisabled());
  assert(await owner.locator('#copy-both').isDisabled());
  await owner.locator('#link-name').fill(alias.slice(1));
  assert(await owner.locator('.copy-button').isEnabled());

  await owner.goto(base+'/new-link');
  const longTarget = 'https://example.org/' + 'x'.repeat(160);
  await owner.getByLabel('Target URL',{exact:true}).fill(longTarget);
  await owner.getByLabel('Link name, optional').fill('mobile-sharing-link');
  await owner.getByRole('button',{name:'Create and share link',exact:true}).click();
  await owner.waitForURL('**/mobile-sharing-link');
  const redirect = await visit('/mobile-sharing-link');
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get('Location'),longTarget);

  await owner.goto(base+'/new');
  await owner.getByLabel('Title',{exact:true}).fill('Mobile editor sharing');
  await owner.getByLabel('Markdown',{exact:true}).fill('Mobile editor fixture.');
  await owner.locator('#access-trigger').click();
  await owner.locator('[name=access][value=protected]').check();
  await owner.locator('#page-slug').fill('mobile-editor-sharing');
  await owner.locator('#editor-password').fill('editor fixture password');
  await owner.getByRole('button',{name:'Close page access'}).click();
  await owner.locator('#save-button').click();
  await owner.waitForURL('**/mobile-editor-sharing?saved=1');
  await expectStatus(['/mobile-editor-sharing'],401);

  // A draft saved before the share changed may restore the writing only.
  await owner.goto(base+'/edit/mobile-editor-sharing');
  const draftKey = await owner.locator('#editor-form').getAttribute('data-draft-key');
  await owner.goto(base+'/manage/mobile-editor-sharing');
  await owner.evaluate(key => {
   localStorage.setItem('cairn.draft:'+key, JSON.stringify({
    title:'Mobile draft title', markdown:'Unsent writing.', slug:'draft-address',
    access:'public', saved:Date.now()
   }));
  }, draftKey);
  await owner.goto(base+'/edit/mobile-editor-sharing');
  assert.equal(await owner.locator('#page-title').inputValue(),'Mobile draft title');
  assert.equal(await owner.locator('[name=access]:checked').inputValue(),'protected');
  assert.equal(await owner.locator('#page-slug').inputValue(),'mobile-editor-sharing');

  for (const width of [320,390]) {
   await owner.setViewportSize({width,height:844});
   await owner.goto(base+'/?kind=files');
   const row = owner.locator('[data-slug="mobile-sharing-file"]');
   assert.equal(await row.getByRole('link',{name:new RegExp('^'+title)}).count(),1);
   const clamp = await row.locator('.row-title-text').evaluate(el => {
    const r = el.getBoundingClientRect(), link = el.parentElement.getBoundingClientRect();
    return {height:r.height, line:parseFloat(getComputedStyle(el).lineHeight),
      padding:parseFloat(getComputedStyle(el).paddingBlockEnd), target:link.height};
   });
   assert(clamp.height <= 2*clamp.line + 1 && clamp.padding === 0 && clamp.target >= 44, JSON.stringify(clamp));
   await noOverflow(width);

   await owner.goto(base+'/manage/mobile-sharing-link');
   await noOverflow(width);
   const actions = await owner.locator('#sharing button').evaluateAll(buttons => buttons.map(button => {
    const {x,y,width,height} = button.getBoundingClientRect();
    return {x,y,width,height,background:getComputedStyle(button).backgroundColor};
   }));
   const [copy, stop] = actions;
   assert(copy.height >= 44 && stop.height >= 44 && copy.background !== stop.background, JSON.stringify(actions));
   assert(stop.x - copy.x - copy.width >= 8 || stop.y - copy.y - copy.height >= 8, JSON.stringify(actions));

   await owner.goto(base+'/edit/mobile-editor-sharing');
   await noOverflow(width);
   const visibility = await owner.locator('#access-label').boundingBox();
   const save = await owner.locator('#save-button').boundingBox();
   assert(visibility.width > 20 && visibility.x + visibility.width <= save.x && save.x + save.width <= width);
   assert.equal(await owner.locator('#access-label').innerText(),'Password');
  }
  await owner.goto(base+'/manage'+file);
  await owner.getByRole('button',{name:'Stop sharing',exact:true}).click();
  await owner.locator('#sharing-state').getByText('Private.',{exact:true}).waitFor();
  await expectStatus(targets,404);
  assert.equal((await fetch(base+file+'.zip')).status,200);
  await remove(file.slice(1));
  await remove('mobile-editor-sharing');
  await remove('mobile-sharing-link');
  console.log('Sharing checks passed in touch Chromium at 320px and 390px.');
 } finally {
  await context.close();
 }
};
