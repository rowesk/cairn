const assert = require('node:assert/strict');

// Called with check-browser.cjs's disposable instance and headless browser.
module.exports = async function checkPublicDisplay(browser, base, publicBase) {
 const owner = await browser.newPage();
 const visitor = await browser.newPage({viewport:{width:390,height:844}});
 const errors = [];
 visitor.on('pageerror', error => errors.push(error.message));
 visitor.setDefaultTimeout(7000);
 owner.setDefaultTimeout(7000);
 try {
  async function homepage(enabled) {
   await owner.goto(base + '/settings#homepage');
   const saved = owner.waitForResponse(r => r.url() === base + '/settings' && r.request().method() === 'POST');
   await owner.locator('#homepage-enabled').setChecked(enabled);
   assert.equal((await (await saved).json()).ok, true);
  }
  async function branding(slug, hidden) {
   await owner.goto(base + '/manage/' + slug + '#sharing');
   const control = owner.locator('#hide-branding');
   assert.equal(await control.isChecked(), !hidden);
   await control.setChecked(hidden);
   await owner.getByRole('button',{name:'Save sharing',exact:true}).click();
   await owner.getByText('Shared page appearance saved.').waitFor();
   assert.equal(await control.isChecked(), hidden);
  }
  async function upload(slug, name, bytes, asFile) {
   await owner.goto(base + '/import');
   const form = new FormData();
   form.set('csrf', await owner.locator('input[name=csrf]').first().inputValue());
   form.set('slug', slug);
   if (asFile) form.set('as_file','1');
   form.set('document', new Blob([bytes]),name);
   const response = await fetch(base + '/import', {method:'POST',headers:{Origin:base},body:form,redirect:'manual'});
   assert.equal(response.status,303);
   await owner.goto(base + '/manage/' + slug + '#sharing');
   await owner.locator('.sharing-setup summary').click();
   await owner.getByRole('button',{name:'Share page',exact:true}).click();
   await owner.locator('#hide-branding').waitFor();
  }
  await homepage(true);
  await visitor.goto(publicBase + '/');
  const pebble = visitor.getByRole('button',{name:'Golden pebble'});
  await pebble.waitFor();
  assert.equal(await visitor.locator('.stone').count(),5);
  const start = await pebble.boundingBox();
  await visitor.mouse.move(start.x + start.width/2, start.y + start.height/2);
  await visitor.mouse.down();
  await visitor.mouse.move(start.x + start.width*2.4, start.y - 14, {steps:15});
  await visitor.waitForFunction(x => document.querySelector('.lift')?.getBoundingClientRect().x > x, start.x + start.width*1.6);
  await visitor.mouse.up();
  await visitor.waitForFunction(y => document.querySelector('.stone:last-child').getBoundingClientRect().y > y, start.y + 90);
  await visitor.getByRole('button',{name:'Reset stones'}).click();
  assert(Math.abs((await pebble.boundingBox()).y - start.y) < 2);
  await homepage(false);
  assert.equal((await fetch(publicBase+'/')).status,404);

  const tall = '<!doctype html><title>Test page</title><style>body{margin:0;height:400vh}</style><h1>Start</h1><script>document.body.dataset.ready="yes"</script>';
  for (const [slug,asFile] of [['plain-html',false],['plain-file',true]]) {
   await upload(slug,'sample.html',tall,asFile);
   await branding(slug,true);
   for (const width of [390,1280]) {
    await visitor.setViewportSize({width,height:800});
    await visitor.goto(publicBase + '/' + slug);
    const frame = visitor.frames()[1];
    await frame.locator('body[data-ready=yes]').waitFor();
    assert(await frame.evaluate(()=>{try{return !parent.document.body}catch{return true}}));
    assert.equal(await frame.evaluate(()=>{scrollTo(0,900);return scrollY}),900);
    assert.deepEqual(await visitor.evaluate(()=>[document.documentElement.scrollHeight,scrollY,document.querySelector('iframe').clientHeight]),[800,0,800]);
    assert.equal(await visitor.locator('header,footer,.compact-reader,script,button').count(),0);
   }
   if (asFile) {
    await owner.goto(base+'/'+slug);
    const frame=owner.frames()[1];
    await frame.locator('body[data-ready=yes]').waitFor();
    assert.equal(await owner.locator('.file-card,#reader-queue,.reader-cover').count(),0);
    assert(await frame.evaluate(()=>{try{return !parent.document.body}catch{return true}}));
    assert.equal(await frame.evaluate(()=>{scrollTo(0,900);return scrollY}),900);
    await owner.goto(base+'/manage/'+slug);
    await owner.getByRole('link',{name:'File controls'}).click();
    await owner.locator('.file-download').waitFor();
   }
   await branding(slug,false);
   if (asFile) {
    await owner.goto(base+'/'+slug);
    await owner.locator('.file-download').waitFor();
   }
   await visitor.goto(publicBase + '/' + slug);
   await visitor.locator('.reader-cover').waitFor();
  }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  await upload('plain-image','photo.png',png,true);
  await branding('plain-image',true);
  await visitor.goto(publicBase + '/plain-image');
  assert.deepEqual(await visitor.evaluate(()=>[document.body.childElementCount,document.querySelector('img').naturalWidth,document.body.innerText.trim()]),[1,1,'']);
  await upload('plain-text','heading.md','# A heading\n\nThe first line.',false);
  await branding('plain-text',true);
  await visitor.goto(publicBase + '/plain-text');
  const heading = visitor.frameLocator('iframe').getByRole('heading',{name:'A heading',exact:true});
  await heading.waitFor();
  assert((await heading.boundingBox()).height > 12, 'the reader hid the only copy of the title');

  // Upload, inspect and replace a cover independently of the reader.
  await owner.setViewportSize({width:390,height:844});
  await owner.goto(base+'/manage/plain-html#sharing');
  const picker = owner.locator('#share-image');
  const save = owner.getByRole('button',{name:'Save sharing',exact:true});
  const cover = await visitor.screenshot({type:'png'});
  let previous;
  for (const type of ['png','jpeg']) {
   const buffer = type === 'png' ? cover : await visitor.screenshot({type:'jpeg'});
   await picker.setInputFiles({name:'cover.'+type,mimeType:'image/'+type,buffer});
   await owner.waitForFunction(() => document.querySelector('#share-image-preview').naturalWidth > 0);
   assert(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await save.click();
   await owner.getByText('Shared page appearance saved.').waitFor();
   await visitor.goto(publicBase+'/plain-html');
   const src = await visitor.locator('meta[property="og:image"]').getAttribute('content');
   assert.equal(await visitor.locator('meta[name="twitter:image"]').getAttribute('content'),src);
   assert(src.includes('/_preview/plain-html/'));
   const link = publicBase+new URL(src).pathname;
   assert.equal((await fetch(link)).headers.get('content-type'),'image/'+type);
   if (previous) assert.equal((await fetch(previous)).status,404);
   previous = link;
  }
  await owner.getByLabel('Remove custom image').check();
  await save.click();
  await owner.locator('#share-image-preview').waitFor({state:'hidden'});
  assert.equal((await fetch(previous)).status,404);

  // A password still protects the unbranded page and its original file.
  await owner.goto(base + '/manage/plain-image');
  await owner.locator('#share-visibility').selectOption('protected');
  await owner.locator('#share-password').fill('sample-password');
  await owner.getByRole('button',{name:'Save sharing',exact:true}).click();
  await owner.locator('#sharing-state').getByText('Shared with a password.',{exact:true}).waitFor();
  const response = await visitor.goto(publicBase + '/plain-image');
  assert.equal(response.status(),401);
  assert.equal(await visitor.locator('.brand, .gate-portrait, meta[property="og:image"]').count(),0);
  await visitor.locator('#gate-password').fill('sample-password');
  await visitor.getByRole('button',{name:'Unlock page'}).click();
  await visitor.waitForFunction(()=>document.querySelector('.content-only img')?.naturalWidth === 1);
  await owner.getByRole('button',{name:'Stop sharing',exact:true}).click();
  await owner.locator('#hide-branding').waitFor({state:'hidden'});
  for (const path of ['/plain-image','/plain-image.png']) {
   assert.equal((await visitor.goto(publicBase + path)).status(),404);
  }
  assert.deepEqual(errors,[]);
 } finally {
  await visitor.close();
  await owner.close();
 }
};
