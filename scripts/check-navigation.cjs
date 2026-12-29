const assert = require('node:assert/strict');

module.exports = async function checkNavigation(browser, base, slug) {
 const page = await browser.newPage({reducedMotion:'reduce'});
 page.setDefaultTimeout(5000);
 const errors = [];
 page.on('pageerror', error => errors.push(error.message));
 const geometry = () => page.evaluate(() => {
  const box = selector => {
   const {x,y,width,height} = document.querySelector(selector).getBoundingClientRect();
   return [x,y,width,height].map(Math.round);
  };
  return ['.brand','#launch','.topbar-settings','.split-create'].map(box);
 });
 try {
  for (const width of [1920, 796, 390, 320]) {
   await page.setViewportSize({width,height:844});
   await page.goto(base+'/');
   await page.evaluate(()=>document.fonts.ready);
   const home = await geometry();
   for (const route of ['/settings','/new','/import','/new-link','/manage/'+slug,'/?archived=1']) {
    await page.goto(base+route);
    await page.evaluate(()=>document.fonts.ready);
    assert.deepEqual(await geometry(),home,route+' shifted at '+width);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    if (width === 390) {
     await page.keyboard.press('Control+k');
     await page.locator('#query').waitFor();
     assert.deepEqual(await geometry(),home);
     const result = page.waitForResponse(r=>r.url().includes('/_library/command-items?'));
     await page.locator('#query').fill('garden');
     assert((await result).ok(),route+' could not search');
     await page.keyboard.press('Escape');
     if (route === '/new-link') {
      await page.locator('#launch').click();
      await page.locator('#query').press('ArrowDown');
      await page.locator('#query').press('ArrowRight');
      await page.locator('#palette-target').fill('invalid');
      await page.locator('#saveLink').click();
      await page.locator('#palette-target-error').waitFor();
      assert.equal(await page.locator('#target').inputValue(),'');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
     }
     await page.locator('.create-menu summary').click();
     await page.locator('.create-options a[href="/import"]').click({trial:true});
     await page.keyboard.press('Escape');
     assert.equal(await page.locator('.create-menu[open]').count(),0);
    }
   }
   await page.goto(base+'/settings#appearance');
   for(const hash of ['appearance','writing','storage','people']) {
    const link = page.locator('.settings-index a[href="#'+hash+'"]');
    if(hash !== 'appearance') await link.click();
    await page.waitForFunction(id=>document.querySelector('.settings-index [aria-current]')?.hash==='#'+id,hash);
    assert.deepEqual(await geometry(),home);
    const heading = await page.locator('#'+hash+' h2').first().boundingBox();
    const bottom = await page.locator(width<=945?'.settings-index':'.topbar').evaluate(el=>el.getBoundingClientRect().bottom);
    assert(heading.y >= bottom-1 && heading.y < 844,hash+' obscured at '+width);
   }
   await page.goto(base+'/'+slug);
   await page.evaluate(()=>document.fonts.ready);
   const {x,y,width:w,height:h} = await page.locator('.reader-cover .brand').boundingBox();
   assert.deepEqual([x,y,w,h].map(Math.round),home[0],'Owner reader logo at '+width);
  }
  // Desktop browser engines have no physical notch. Exercise the iOS CSS
  // with both Safari's top inset and a standalone viewport reporting zero.
  await page.setViewportSize({width:393,height:852});
  await page.route('**/*.css', async route => {
   const response = await route.fetch();
   const body = (await response.text()).replace('@supports (-webkit-touch-callout: none)', '@supports (display: grid)');
   await route.fulfill({response,body});
  });
  await page.goto(base+'/');
  await page.evaluate(()=>document.fonts.ready);
  const original = await geometry();
  assert(original[0][1]>=38);
  for (const inset of [38,59]) {
   await page.evaluate(top=>document.documentElement.style.setProperty('--owner-top',top+'px'),inset);
   const current = await geometry();
   assert.deepEqual(current,original.map(([x,y,w,h])=>[x,y+inset-38,w,h]));
   const sky = await page.evaluate(()=>{
    const cap = document.querySelector('.sky-edge'), art = document.querySelector('#art');
    const css = getComputedStyle(cap), rect = cap.getBoundingClientRect();
    const theme = [...document.querySelectorAll('meta[name=theme-color]')].find(m=>!m.media || matchMedia(m.media).matches);
    return {position:css.position,top:rect.top,width:rect.width,height:rect.height,
     colour:css.backgroundColor,header:getComputedStyle(document.querySelector(".topbar")).backgroundColor,
     sky:css.getPropertyValue('--sky').trim(),theme:theme.content,artTop:art.getBoundingClientRect().top,artHeight:art.clientHeight};
   });
   assert.equal(sky.position,'fixed');
   assert.equal(sky.top,0);
   // The desktop scrollbar can reserve a gutter outside the header.
   assert.equal(sky.width,await page.locator('.topbar').evaluate(bar=>bar.clientWidth));
   assert(sky.height>=Math.max(inset,11) && sky.height<=Math.min(...current.map(box=>box[1])));
   assert.equal(sky.colour,sky.header);
   assert.equal(sky.sky,sky.theme);
   assert.equal(sky.artTop,inset);
   assert.equal(sky.artHeight,180);
  }
  for (const route of ['/settings','/new','/import','/manage/'+slug,'/'+slug]) {
   await page.goto(base+route);
   const top = await page.locator('.brand').first().evaluate(el=>el.getBoundingClientRect().top);
   assert(top>=38,route+' puts controls under the iOS top fade');
   assert.equal(await page.locator('.sky-edge').evaluate(el=>el.getBoundingClientRect().height),38);
  }
  assert.deepEqual(errors,[]);
  console.log('Owner navigation, command search and settings anchors passed.');
 } finally { await page.close(); }
};
