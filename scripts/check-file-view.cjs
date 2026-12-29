const assert = require('node:assert/strict');

// A short, silent mono WAV exercises the player without a codec dependency.
function silence() {
 const wav = Buffer.alloc(8044, 128);
 wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8,4); wav.write('WAVEfmt ',8);
 wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
 wav.writeUInt32LE(8000,24); wav.writeUInt32LE(8000,28);
 wav.writeUInt16LE(1,32); wav.writeUInt16LE(8,34);
 wav.write('data',36); wav.writeUInt32LE(8000,40);
 return wav;
}

module.exports = async function checkFileView(browser, base, publicBase) {
 const owner = await browser.newPage({viewport:{width:1440,height:720}, reducedMotion:'reduce'});
 owner.setDefaultTimeout(6000);
 const errors = [];
 owner.on('pageerror', e => errors.push(e.message));
 const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 async function upload(slug, name, data) {
  const form = new FormData();
  form.set('file',new Blob([data]),name);
  for(const [key,value] of Object.entries({slug,title:slug,agent:'File test',original_request:'Private example'})) form.set(key,value);
  const r = await fetch(base+'/api/files',{method:'POST',headers:{authorization:'Bearer browser-smoke-token-at-least-32-characters'},body:form});
  assert.equal(r.status,201);
  assert.equal((await fetch(publicBase+'/'+slug)).status,404);
 }
 try {
  await upload('viewer-zip','bundle.zip',Buffer.from('PK\x05\x06'+'\x00'.repeat(18)));
  await upload('viewer-unsupported','unsupported.webm','not a video');
  await upload('viewer-audio','voice.wav',silence());
  await upload('viewer-image','photo.png',png);
  await upload('viewer-html','sample.html','<!doctype html><body><script>document.body.textContent=window.origin</script>');
  async function checkIcons() {
   const icons = owner.locator('.report-row .file-mark .file-icon');
   assert(await icons.count() >= 3);
   for (const gap of await icons.evaluateAll(nodes => nodes.map(icon => {
    const tile = icon.parentElement.getBoundingClientRect();
    const box = icon.getBoundingClientRect();
    return [box.left-tile.left, tile.right-box.right, box.top-tile.top, tile.bottom-box.bottom];
   }))) {
    const [left,right,top,bottom] = gap;
    assert(Math.min(...gap) >= 3 && Math.abs(left-right) < 1 && Math.abs(top-bottom) < 1,
     'Library file icon must be inset and centred: '+gap);
   }
  }
  const list = base+'/?agent=File+test&sort=title';
  const row = type => owner.locator('[data-slug="viewer-'+type+'"]');
  const title = type => row(type).locator('.row-title');
  // The full library has a scrollbar. A new author's empty Starred view
  // must keep the same control positions and the exact same panorama.
  await owner.goto(base+'/?sort=title');
  await owner.evaluate(()=>document.fonts.ready);
  const layout = () => owner.evaluate(()=>{
   const bar = document.querySelector('.topbar');
   const rects = ['.brand','#launch','.split-create','#filters','.collection-filter'].map(s=>{
    const {x,y,width} = document.querySelector(s).getBoundingClientRect();
    return [x,y,width];
   });
   const art = document.querySelector('#art');
   return {height:bar.offsetHeight,rects,artWidth:art.width};
  });
  const before = await layout();
  assert(before.height<=172);
  assert(before.artWidth>0);
  const picture = await owner.locator('.topbar').screenshot();
  await owner.locator('#launch').click();
  await owner.locator('#query').waitFor();
  assert.deepEqual(await layout(),before);
  await owner.keyboard.press('Escape');
  await owner.goto(list);
  await owner.locator('.collection-filter').first().click();
  await owner.locator('#results .empty').waitFor();
  await owner.evaluate(()=>document.fonts.ready);
  assert.deepEqual(await layout(),before);
  assert(picture.equals(await owner.locator('.topbar').screenshot()),'filter changed the header');
  await owner.locator('.collection-filter').first().click();
  await title('audio').waitFor();
  await checkIcons();
  assert.equal(await owner.locator('audio,video,.file-preview').count(),0);
  await row('audio').locator('.sample-play').click();
  await owner.waitForFunction(()=>document.querySelector('#sample-player audio')?.currentTime>0);
  assert.equal(await owner.locator('#sample-player audio').getAttribute('src'),'/viewer-audio.wav');
  const dock = owner.locator('#sample-player');
  const original = await dock.locator('audio').elementHandle();
  await original.evaluate(el=>{el.loop=true;});
  assert.equal(await row('audio').locator('.sample-play').getAttribute('aria-pressed'),'true');
  await dock.locator('.fold').click();
  assert(await dock.locator('.media-main').isVisible());
  assert(await dock.locator('.media-rates').isHidden());
  await owner.locator('.collection-filter').first().click();
  await owner.locator('#results .empty').waitFor();
  await owner.locator('.collection-filter').first().click();
  await title('audio').waitFor();
  await owner.locator('.topbar-settings').click();
  await owner.locator('.settings-content').waitFor();
  await owner.goBack();
  await title('audio').waitFor();
  await owner.waitForFunction(()=>document.querySelector('.sample-play[aria-pressed=true]'));
  assert(await original.evaluate(el=>el.isConnected && !el.paused));
  await dock.locator('.fold').click();
  await dock.locator('.media-main').click();
  assert(await dock.locator('audio').evaluate(el=>el.paused));
  await original.evaluate(el=>{el.loop=false;});
  for (const speed of [1.25,2,1,1.5]) {
   const choice = dock.getByRole('button',{name:speed+'×',exact:true});
   await choice.click();
   assert.equal(await choice.getAttribute('aria-pressed'),'true');
   assert.equal(await dock.locator('audio').evaluate(el=>el.playbackRate),speed);
  }
  const seek = dock.getByRole('slider',{name:'Playback position'});
  await seek.press('Home');
  await seek.press('ArrowRight');
  assert.equal(await dock.locator('audio').evaluate(el=>el.currentTime),1);
  await dock.getByRole('button',{name:'Back 10 seconds'}).click();
  assert.equal(await dock.locator('audio').evaluate(el=>el.currentTime),0);
  await dock.getByRole('button',{name:'Forward 10 seconds'}).click();
  assert.equal(await dock.locator('audio').evaluate(el=>el.currentTime),1);
  await dock.getByRole('button',{name:'Mute',exact:true}).click();
  assert(await dock.locator('audio').evaluate(el=>el.muted));
  await owner.getByRole('button',{name:'Close audio player'}).click();
  assert.equal(await owner.locator('#sample-player').count(),0);
  await title('audio').click();
  await owner.waitForURL(url=>url.pathname==='/viewer-audio');
  await owner.waitForFunction(()=>document.querySelector('.media-player audio')?.duration===1);
  assert.equal(await owner.locator('audio').evaluate(el=>el.playbackRate),1.5);
  assert.equal(await owner.locator('.media-rate[aria-pressed=true]').innerText(),'1.5×');
  const filePlayer = await owner.locator('audio').elementHandle();
  await filePlayer.evaluate(el=>{el.loop=true;});
  await owner.locator('.media-main').click();
  await owner.waitForFunction(()=>document.querySelector('audio').currentTime>0);
  assert.equal(await owner.locator('audio').getAttribute('src'),'/viewer-audio.wav');
  await owner.goBack();
  await row('audio').waitFor();
  await owner.goForward();
  await owner.locator('main.file-page').waitFor();
  await owner.goBack();
  await row('audio').waitFor();
  assert(await filePlayer.evaluate(el=>el.isConnected && !el.paused));
  await dock.locator('.dismiss').click();
  await row('audio').locator('.row-more').click();
  await owner.getByRole('menuitem',{name:'Preview file'}).click();
  await owner.waitForFunction(()=>document.querySelector('#preview-file audio')?.duration===1);
  assert.equal(await owner.locator('#preview-file .media-rate').count(),4);
  const player = await owner.locator('#preview-file audio').elementHandle();
  await player.evaluate(el=>{el.loop=true; return el.play()});
  await owner.locator('#preview-next').click();
  assert(await player.evaluate(el=>el.paused && !el.isConnected));
  const frame = owner.frameLocator('#preview-file iframe');
  await frame.getByText('null',{exact:true}).waitFor();
  await owner.locator('#preview-next').click();
  await owner.waitForFunction(()=>document.querySelector('#preview-file img')?.naturalWidth===1);
  assert.equal(await owner.locator('#preview-file .file-download').getAttribute('href'),'/viewer-image?download=1');
  await owner.locator('#preview-next').click();
  await owner.waitForFunction(()=>document.querySelector('#preview-file video')?.hidden);
  await owner.locator('#preview-file .file-icon-video').waitFor();
  await owner.locator('#preview-next').click();
  await owner.locator('#preview-file .file-icon-archive').waitFor();
  assert.equal(await owner.locator('#preview-file .file-preview').count(),0);
  assert.equal(await owner.locator('#preview-file .file-name').innerText(),'bundle.zip');
  assert.equal(await owner.locator('#preview-file .file-facts').innerText(),'ZIP archive · 22 bytes');
  await owner.keyboard.press('Escape');
  await owner.waitForFunction(()=>!document.querySelector('#preview-file').childElementCount);
  await title('audio').press('Space');
  await owner.locator('#preview-file .media-main').waitFor();
  await owner.keyboard.press('Escape');
  await owner.setViewportSize({width:390,height:844});
  await checkIcons();
  await title('image').click();
  await owner.waitForFunction(()=>document.querySelector('main.file-page img')?.naturalWidth===1);
  assert.equal(new URL(owner.url()).pathname,'/viewer-image');
  assert.deepEqual(errors,[]);
  console.log('Private file pages, drawer playback, sandbox, image previews and player cleanup passed.');
 } finally { await owner.close(); }
};
