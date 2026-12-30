const assert = require('node:assert/strict');

module.exports = async function checkOrganization(browser, base, publicBase) {
 const page = await browser.newPage({viewport:{width:1360,height:880},reducedMotion:'reduce'});
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const authorization='Bearer browser-smoke-token-at-least-32-characters';
 const meta={agent:'Research',original_request:'Compare voices'};
 const source='<h1>Listening test</h1><audio controls src="data:audio/wav;base64,UklGRg=="></audio>';
 try {
  const res=await fetch(base+'/api/pages',{method:'POST',headers:{authorization,'Content-Type':'application/json'},body:JSON.stringify({...meta,slug:'listen-test',title:'Text to speech for long-form listening',html:source})});
  assert.equal(res.status,201);
  const content=()=>fetch(base+'/_content/listen-test').then(r=>r.text());
  const before=await content();
  for (const voice of ['Sarah','Default','Dolly','Brian','Ethan','Selene']) {
   const form=new FormData();
   form.set('file',new Blob(['ID3']),voice+'.mp3');
   for (const [key,value] of Object.entries({...meta,slug:'voice-'+voice.toLowerCase(),title:'Voice sample '+voice})) form.set(key,value);
   const file=await fetch(base+'/api/files',{method:'POST',headers:{authorization},body:form});
   assert.equal(file.status,201);
  }
  await page.goto(base+'/');
  const dialog=page.locator('#organizer');
  const action=name=>dialog.getByRole('button',{name,exact:true}).click();
  const parent=page.locator('[data-slug="listen-test"]');
  const menu=async()=>{
   await parent.locator('.row-more').click();
   await page.locator('#row-menu [data-act="organize"]').click();
  };
  await menu();
  await action('Add items here');
  await dialog.getByRole('searchbox').fill('Voice sample');
  await dialog.getByRole('checkbox').first().waitFor();
  for(const box of await dialog.getByRole('checkbox').all()) await box.check();
  await action('Add 6 items');
  await parent.locator('.group-count').waitFor();
  const children=page.locator('.group-members [data-slug^="voice-"]');
  await children.first().waitFor();
  assert.equal(await children.count(),6);
  await page.reload();
  assert.equal(await children.count(),0);
  await parent.locator('.group-count').click();
  await children.first().waitFor();
  assert.equal(await children.count(),6);
  assert.equal(await content(),before);
  await parent.locator('.row-title').click();
  await page.waitForURL('**/listen-test');
  assert.equal(await page.frameLocator('.report-frame').locator('audio').count(),1);
  assert.equal(await page.locator('.group-members,.group-count').count(),0);
  await page.goto(base+'/');
  await menu();await action('Edit tags');await action('New tag');
  await dialog.getByLabel('Name',{exact:true}).fill('Sunset');
  await action('🎴');
  await dialog.getByLabel('Colour',{exact:true}).fill('#cd6437');
  await action('Create and apply');
  await parent.locator('.tag-chip').waitFor();
  assert.equal(await parent.locator('.tag-chip').textContent(),'🎴Sunset');
  await page.locator('#tag-filter').click();
  await action('Edit Sunset');
  await dialog.getByLabel('Emoji',{exact:true}).fill('🌅');
  await dialog.getByLabel('Colour',{exact:true}).fill('#238866');
  await action('Save changes');
  await parent.locator('.tag-chip').filter({hasText:'🌅'}).waitFor();
  await parent.locator('.tag-chip').click();
  await page.waitForURL('**/?tags=*');
  assert.equal(await page.locator('.report-row').count(),7);
  await page.locator('#active-tags button').first().click();
  await page.waitForURL(base+'/');
  await parent.locator('.group-count').click();
  await children.first().waitFor();
  for(const width of [1360,820,390,320]) {
   await page.setViewportSize({width,height:840});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
   const layout=await parent.evaluate(row=>{
    const centre=selector=>{
     const r=row.querySelector(selector).getBoundingClientRect();
     return r.y+r.height/2;
    };
    return {
     authorInsets:(()=>{
      const button=row.querySelector('.agent-cell').getBoundingClientRect();
      return [row.querySelector('.avatar').getBoundingClientRect().left-button.left,
       button.right-row.querySelector('.agent-name').getBoundingClientRect().right];
     })(),
     title:getComputedStyle(row.querySelector('.row-title-text')).fontWeight,
     day:getComputedStyle(document.querySelector('.day-label h2')).fontWeight,
     star:centre('.row-star svg'), count:centre('.group-count svg'),
     author:centre('.avatar'), access:centre('.row-badge svg'), more:centre('.row-more svg')
    };
   });
   const [left,right]=layout.authorInsets;
   assert(left>=5 && Math.abs(left-right)<1,'balanced creator padding at '+width);
   if(width<=795){
    const badge=parent.locator('.row-badge');
    await badge.hover();
    assert(await badge.evaluate(el=>Number(getComputedStyle(el).zIndex)>2),
     'sharing tooltip above the following row and its unread dot at '+width);
    assert(await parent.locator('.group-number').isVisible());
    assert(await parent.locator('.group-unit').isHidden());
   }
   await page.mouse.move(0,0);
   const colours=()=>parent.evaluate(row=>[row,row.querySelector('.tag-chip')].map(el=>getComputedStyle(el).backgroundColor));
   const [rowBg,tagBg]=await colours();
   await parent.locator('.tag-chip').hover();
   const [hoverRow,hoverTag]=await colours();
   assert.equal(hoverRow,rowBg,'hovering a tag should not paint the row at '+width);
   assert.notEqual(hoverTag,tagBg,'tag has its own hover state at '+width);
   assert.equal(layout.title,'600');
   assert.equal(layout.day,'600');
   assert(Math.abs(layout.star-layout.count)<1,'group count and star at '+width);
   assert(Math.abs(layout.author-layout.access)<1 && Math.abs(layout.access-layout.more)<1,'author and actions at '+width);
  }
  await page.setViewportSize({width:1280,height:800});
  await page.locator('#organize').click();
  await action('Select items');
  await children.first().locator('.pick-item').check();
  await children.last().locator('.pick-item').check();
  await page.locator('#bulk-tools').getByText('Group',{exact:true}).click();
  await action('Create a standalone group');
  await dialog.getByLabel('Group name').fill('Two voices');
  await action('Create group');
  const group=page.locator('[data-group]').filter({hasText:'Two voices'});
  await group.waitFor();
  await group.locator('.group-count').filter({hasText:'2'}).waitFor();
  await group.locator('[data-group-options]').click();
  await action('Move to…');
  await dialog.getByRole('button',{name:'Text to speech for long-form listening',exact:true}).click();
  await page.locator('.group-members [data-group]').waitFor();
  const nested=page.locator('.group-members .group-members');
  await nested.locator('.sample-play').first().waitFor();
  assert.equal(await nested.locator('.sample-play').count(),2);
  await group.locator('[data-group-options]').click();
  await action('Ungroup');
  await action('Ungroup');
  await group.waitFor({state:'detached'});
  // Promote an existing item directly from the bulk selection.
  await page.locator('#organize').click();
  await action('Select items');
  await parent.locator('.pick-item').check();
  const loose=page.locator('[data-slug^="voice-"]:not(.group-members *)');
  assert.equal(await loose.count(),2);
  await loose.first().locator('.pick-item').check();
  await loose.last().locator('.pick-item').check();
  await page.locator('#bulk-tools').getByText('Group',{exact:true}).click();
  await action('Text to speech for long-form listening');
  await parent.locator('.group-count').filter({hasText:'6'}).waitFor();
  assert.equal(await content(),before);
  assert.equal((await fetch(publicBase+'/voice-sarah')).status,404);
  assert.deepEqual(errors,[]);
 } finally {await page.close();}
};
