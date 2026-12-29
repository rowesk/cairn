// Library-only controls. Readers and shared pages never load this script.
function libraryOrganizer({sheet, results, form, csrf, upgrade, say, refresh, reload}) {
 const dialog = document.querySelector('#organizer');
 const toolbar = document.querySelector('#bulk-tools');
 const active = document.querySelector('#active-tags');
 const filter = document.querySelector('#tag-filter');
 const headers = {'X-Cairn-Token': csrf};
 const path = '/_library/organize';
 const picked = new Set(), expanded = new Set(), titles = new Map();
 let selecting = false, tags = [], labels = {}, saving = false;
 const el = (name, text, cls) => {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
 };
 const button = (text, action, cls = 'org-button') => {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = action;
  return b;
 };
 const chip = (tag, action) => {
  const b = button('', action, 'tag-chip');
  b.style.setProperty('--tag-colour', tag.Colour);
  const emoji = el('span', tag.Emoji);
  emoji.setAttribute('aria-hidden', 'true');
  b.append(emoji, el('span', tag.Name));
  b.title = tag.Name;
  return b;
 };
 function panel(title, ...nodes) {
  const heading = el('h2', title);
  heading.id = 'organizer-title';
  const close = button('×', () => dialog.close(), 'org-close');
  close.setAttribute('aria-label', 'Close');
  const bar = el('div', '', 'org-line');
  bar.append(heading, close);
  const error = el('p', '', 'org-error');
  error.setAttribute('role','alert');
  dialog.replaceChildren(bar,...nodes,error);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  (dialog.querySelector('input:not([type=checkbox])') || close).focus();
 }
 function field(title, input) {
  const label = el('label', title);
  label.append(input);
  return label;
 }
 function line(...children) {
  const div = el('div','','org-line');
  div.append(...children);
  return div;
 }
 const submit = (text, action) => button(text, action, 'button');
 const fail = message => {
  if (dialog.open) dialog.querySelector('.org-error').textContent = message;
  else say(message,null,'error');
 };
 async function save(change) {
  if (saving) return;
  saving = true;
  dialog.setAttribute('aria-busy','true');
  try {
   const res = await fetch(path, {method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(change)});
   if (!res.ok) { fail(await res.text()); return; }
   const {id} = await res.json();
   if (change.Action === 'group' || change.Action === 'move') expanded.add(id);
   dialog.close();
   selectMode(false);
   if (change.Action === 'delete-tag' && chosen().includes(change.Tag.ID)) {
    await apply(chosen().filter(key => key !== change.Tag.ID));
   } else await reload();
   say(change.Action === 'move' ? 'Items moved. Sharing is unchanged.' : 'Library updated.');
  } catch { fail('Could not save. Check your connection and try again.'); }
  finally { saving = false; dialog.removeAttribute('aria-busy'); }
 }
 function groupSelection(items) {
  if (items.length < 2) return namedGroup(items);
  const choices = el('div','','org-list');
  for (const id of items) {
   const rest = items.filter(key=>key!==id);
   choices.append(button(titles.get(id),()=>save({Action:'move',Items:rest,Parent:id}),'org-destination'));
  }
  panel('Group selected items',button('Create a standalone group',()=>namedGroup(items)),
   el('p','Or choose one item as the parent. Its title opens the original, and its count expands the other items.'),choices);
 }
 function namedGroup(items, row) {
  const title = el('input');
  title.maxLength = 120;
  title.value = row?.dataset.title || '';
  const apply = () => save({Action:row?'rename':'group',Title:title.value,Items:items,Parent:row?.dataset.id});
  title.onkeydown = e => {if (e.key === 'Enter') apply();};
  panel(row?'Rename group':'New group', field('Group name',title),
   el('p',items.length ? 'The selected items will move into this group. Their links and sharing stay the same.' : 'Groups organize your library. They have no public link.'),
   submit(row?'Save name':'Create group',apply));
 }
 const chosen = () => form.elements.tags.value.split(',').filter(Boolean);
 function restore(params) {
  form.elements.tags.value = params.get('tags') || '';
  form.elements.match.value = params.get('match') === 'all' ? 'all' : '';
 }
 restore(new URLSearchParams(location.search));
 function apply(ids, all = form.elements.match.value === 'all') {
  form.elements.tags.value = ids.join(',');
  form.elements.match.value = all && ids.length > 1 ? 'all' : '';
  dialog.close();
  return refresh();
 }
 function showActive() {
  const ids = chosen();
  active.hidden = !ids.length;
  active.replaceChildren();
  for (const id of ids) {
   const t = tags.find(t => t.ID === id) || {Name:'Missing tag',Emoji:'🏷️',Colour:'#889999'};
   const remove = chip(t,()=>apply(ids.filter(v => v!==id)));
   remove.setAttribute('aria-label','Remove filter '+t.Name);
   remove.append(' ×');
   active.append(remove);
  }
  if (ids.length>1) active.append(button('Clear tags',()=>apply([])));
 }
 function tagEditor(tag, items = []) {
  const name = el('input'), emoji = el('input'), colour = el('input');
  name.maxLength = 40;
  name.value = tag?.Name || '';
  emoji.value = tag?.Emoji || '🏷️';
  emoji.maxLength = 32;
  colour.type = 'color';
  colour.value = tag?.Colour || '#c86537';
  const value = () => ({ID:tag?.ID,Name:name.value.trim(),Emoji:emoji.value.trim(),Colour:colour.value});
  const preview = el('div','','tag-sample');
  const paint = () => {
   const sample = chip({...value(),Name:name.value.trim() || 'Tag name'},()=>{});
   sample.tabIndex = -1;
   preview.replaceChildren(sample);
  };
  for (const input of [name,emoji,colour]) input.oninput = paint;
  const symbols = el('div','','tag-swatches');
  for (const icon of ['🎴','🌿','🧠','💌','🎧','🔎','🎨','📚','⭐','🏷️']) {
   symbols.append(button(icon,()=>{emoji.value=icon;paint();}));
  }
  const colours = el('div','','tag-swatches');
  for (const [label,hex] of Object.entries({Sunset:'#cd6437',Gold:'#b28427',Moss:'#6f8634',Teal:'#397e73',Ocean:'#407aa3',Indigo:'#4e62a1',Plum:'#8664a1',Rose:'#b64e64'})) {
   const swatch=button('',()=>{colour.value=hex;paint();},'tag-swatch');
   swatch.setAttribute('aria-label',label);
   swatch.style.backgroundColor=hex;
   colours.append(swatch);
  }
  const store = () => {
   const data=value();
   if (!data.Name || !data.Emoji) return fail('Choose a name and an emoji.');
   if (typeof Intl.Segmenter === 'function' && [...new Intl.Segmenter().segment(data.Emoji)].length!==1) return fail('Choose one emoji.');
   save({Action:'tag',Tag:data,Items:items});
  };
  name.onkeydown = e => {if (e.key==='Enter') store();};
  paint();
  panel(tag?'Edit tag':'New tag',preview,field('Name',name),line(field('Emoji',emoji),field('Colour',colour)),symbols,colours,
   tag ? el('p','Changes apply everywhere you use this tag.') : el('p','Paste any emoji or choose one above. Click the colour field for a custom shade.'),
   submit(tag?'Save changes':items.length?'Create and apply':'Create tag',store));
  if (tag) dialog.append(button('Delete tag',()=>panel('Delete '+tag.Name+'?',el('p','This removes the tag from every item. Your pages and groups stay in place.'),submit('Delete tag',()=>save({Action:'delete-tag',Tag:tag})))));
 }
 function tagPanel(items = []) {
  const editing = items.length>0, current = chosen();
  const list = el('div','','org-list');
  const changes = new Map();
  const match = el('select');
  match.append(new Option('Match any selected tag',''),new Option('Match all selected tags','all'));
  match.value = form.elements.match.value;
  match.setAttribute('aria-label','Tag matching');
  for (const t of tags) {
   const check = el('input');
   check.type='checkbox';
   check.setAttribute('aria-label',t.Name);
   const n=items.filter(id=>labels[id]?.includes(t.ID)).length;
   check.checked=editing ? n===items.length : current.includes(t.ID);
   check.indeterminate=editing && n>0 && n<items.length;
   check.onchange=()=>changes.set(t.ID,check.checked);
   const edit=button('Edit',()=>tagEditor(t));
   edit.setAttribute('aria-label','Edit '+t.Name);
   list.append(line(check,chip(t,()=>check.click()),edit));
  }
  const changed = state => [...changes].filter(([,value])=>value===state).map(([key])=>key);
  const saveTags = () => editing ? save({Action:'labels',Items:items,Add:changed(true),Remove:changed(false)}) :
   apply([...new Set([...current,...changed(true)])].filter(id=>changes.get(id)!==false),match.value==='all');
  panel(editing?'Tag items':'Filter by tag',
   editing ? el('p','Select direct tags. Items also match tags from their parent groups.') : match,
   list,line(button('New tag',()=>tagEditor(null,items)),submit(editing?'Save tags':'Apply filters',saveTags)));
 }
 async function destinations(items, parentRow) {
  const add = !!parentRow, input = el('input'), list = el('div','','org-list'), selected = new Set();
  input.type = 'search';
  input.placeholder = 'Find a page or group';
  input.setAttribute('aria-label',input.placeholder);
  const move = (ids,parent) => save({Action:'move',Items:ids,Parent:parent});
  const done=submit('Add items',()=>move([...selected],parentRow.dataset.id));
  done.disabled=true;
  panel(add?'Add items to '+parentRow.dataset.title:'Move to',
   el('p',add?'The title still opens the original. Expand the count to see these items in the library.':'Choose an existing item to make it the parent, or create a standalone group.'),
   input,list,add?done:line(button('Library root',()=>move(items,'')),button('New group',()=>namedGroup(items))));
  try {
   const response = await fetch(path,{headers});
   if (!response.ok) throw Error();
   const nodes = await response.json();
   if (!list.isConnected) return;
   const byID = new Map(nodes.map(n=>[n.ID,n]));
   const ancestors = id => {
    const chain=[];
    for(let n=byID.get(id);n;n=byID.get(n.Parent)) chain.push(n.ID);
    return chain;
   };
   const exclude = add ? ancestors(parentRow.dataset.id) : items;
   const available = nodes.filter(n=>add ? !exclude.includes(n.ID) && n.Parent!==parentRow.dataset.id : !ancestors(n.ID).some(id=>exclude.includes(id)));
   const render = () => {
    list.replaceChildren();
    for (const n of available) {
     if (!n.Title.toLowerCase().includes(input.value.toLowerCase())) continue;
     const control = button(n.Title,()=>move(items,n.ID),'org-destination');
     const group = byID.get(n.Parent);
     if (n.Group || group) control.append(el('small',[n.Group?'Group':'',group?.Title].filter(Boolean).join(' · ')));
     if (add) {
      const check=el('input');
      check.type='checkbox';
      check.checked=selected.has(n.ID);
      check.onchange=()=>{
       if(check.checked) selected.add(n.ID); else selected.delete(n.ID);
       done.disabled=!selected.size;
       done.textContent=selected.size?'Add '+selected.size+(selected.size===1?' item':' items'):'Add items';
      };
      check.setAttribute('aria-label',n.Title);
      control.onclick=()=>check.click();
      list.append(line(check,control));
     } else list.append(control);
    }
    if (!list.children.length) list.append(el('p','No matching items here.'));
   };
   input.oninput=render;
   render();
  } catch { fail('Could not load library items. Try again.'); }
 }
 function item(row) {
  const id=row.dataset.id;
  panel(row.dataset.title,button('Edit tags',()=>tagPanel([id])),
   button('Move to…',()=>destinations([id])),
   button('Add items here',()=>destinations([],row)),
   el('p','Grouping only changes the library. Each item keeps its own sharing settings.'));
  if (row.hasAttribute('data-group')) dialog.append(button('Rename group',()=>namedGroup([],row)),
   button('Ungroup',()=>panel('Ungroup these items?',el('p','The group and its tags will disappear. Its contents will return to the library root.'),submit('Ungroup',()=>save({Action:'ungroup',Parent:id})))));
 }
 function updateTools() {
  toolbar.hidden=!selecting;
  toolbar.replaceChildren();
  if (!selecting) return;
  toolbar.append(el('strong',picked.size+' selected'));
  for (const [label,fn] of [['Tag',tagPanel],['Move',destinations],['Group',groupSelection]]) {
   const control=button(label,()=>fn([...picked]));
   control.disabled=!picked.size;
   toolbar.append(control);
  }
  toolbar.append(button('Done',()=>selectMode(false)));
 }
 function selectMode(enabled) {
  selecting=enabled;
  picked.clear();
  sheet.classList.toggle('selecting-items',enabled);
  for(const box of results.querySelectorAll('.pick-item')) box.checked=false;
  dialog.close();
  updateTools();
 }
 const organize=document.querySelector('#organize');
 if (organize) {
  organize.hidden=false;
  organize.onclick=()=>panel('Organize library',button('Select items',()=>selectMode(true)),button('New group',()=>namedGroup([])),button('Manage tags',()=>tagPanel()));
 }
 filter.hidden=false;
 filter.onclick=()=>tagPanel();
 async function expand(row) {
  const id=row.dataset.id;
  let branch=row.nextElementSibling;
  if (branch?.dataset.branch!==id) {
   if(row.hasAttribute('aria-busy')) return;
   row.setAttribute('aria-busy','true');
   try {
    const url=new URL('/',location.href);
    url.searchParams.set('fragment','children');
    url.searchParams.set('parent',id);
    if(form.elements.sort.value) url.searchParams.set('sort',form.elements.sort.value);
    const response=await fetch(url,{headers});
    if(!response.ok) throw Error();
    branch=el('div','','group-members');
    branch.dataset.branch=id;
    branch.hidden=true;
    branch.innerHTML=await response.text();
    if(!row.isConnected) return;
    for(const child of branch.querySelectorAll('.report-row')) child.id='child-'+child.dataset.id;
    if(!branch.querySelector('.report-row')) branch.append(button('Add items',()=>destinations([],row)));
    row.after(branch);
    upgrade(branch);
   } catch { say('Could not open this group. Try again.',null,'error');return; }
   finally {row.removeAttribute('aria-busy');}
  }
  branch.hidden=!branch.hidden;
  if(branch.hidden) expanded.delete(id); else expanded.add(id);
  for(const control of row.querySelectorAll('[data-expand]')) control.setAttribute('aria-expanded',String(!branch.hidden));
 }
 results.addEventListener('click',e=>{
  const row=e.target.closest('.report-row');
  if(!row) return;
  if(e.target.closest('[data-expand]')) expand(row);
  if(e.target.closest('[data-group-options]')) item(row);
 });
 // Use the private file URL from the existing preview template, never a public link.
 let playing = null;
 function play(row, control) {
  if (playing?.control === control) {
   if (playing.audio.paused) playing.audio.play().catch(playing.error);
   else playing.audio.pause();
   return;
  }
  playing?.stop();
  const audio = row.querySelector('.file-template').content.querySelector('audio').cloneNode(true);
  const label = el('strong',row.dataset.title);
  const stop = () => {
   audio.pause();
   reflect(false);
   player.remove();
   audio.removeAttribute('src');
   audio.load();
   playing = null;
  };
  const close = button('×',stop,'org-close');
  close.setAttribute('aria-label','Close audio player');
  const player = line(label,close,audio);
  player.id='sample-player';
  function reflect(on) {
   control.setAttribute('aria-pressed',String(on));
   control.setAttribute('aria-label',(on?'Pause ':'Play ')+row.dataset.title);
   control.querySelector('path').setAttribute('d',on?'M6 4h4v16H6zM14 4h4v16h-4z':'M7 4v16l13-8Z');
  }
  const error = reason => { if (reason.name !== 'AbortError' && playing?.audio===audio) say('Audio playback failed. Open the file to download it.',null,'error'); };
  audio.onplay=()=>reflect(true);
  audio.onpause=()=>reflect(false);
  cairnPlayer(audio);
  sheet.append(player);
  playing={audio,control,stop,error};
  audio.play().catch(error);
 }
 function decorate(root) {
  if (playing && !playing.control.isConnected) playing.stop();
  for(const info of root.querySelectorAll('template.organization')) {
   const data=JSON.parse(info.dataset.info);
   tags=data.Tags;
   const tree=info.hasAttribute('data-tree');


   const container=info.parentNode;
   info.remove();
   showActive();
   for(const row of container.querySelectorAll(':scope .report-row:not([data-organized])')) {
    row.dataset.organized='';
    const audioButton=row.querySelector('.sample-play');
    if(audioButton && row.querySelector('.file-template').content.querySelector('audio')) {
     audioButton.hidden=false;
     audioButton.onclick=()=>play(row,audioButton);
    }
    const id=row.dataset.id;
    labels[id]=data.Labels[id] || [];
    titles.set(id,row.dataset.title);
    const pick=el('input','','pick-item');
    pick.type='checkbox';
    pick.checked=picked.has(id);
    pick.setAttribute('aria-label','Select '+row.dataset.title);
    pick.onchange=()=>{if(pick.checked)picked.add(id);else picked.delete(id);updateTools();};
    row.prepend(pick);
    const assigned=new Set(labels[id]);
    if (!tree) for(let p=data.Parents[id];p;p=data.Parents[p]) for(const key of data.Labels[p]||[]) assigned.add(key);
    const rowTags=tags.filter(t=>assigned.has(t.ID));
    if(rowTags.length) {
     const meta=el('div','','row-labels');
     const text=row.querySelector('.excerpt,.snippet');
     for (const t of rowTags.slice(0,2)) meta.append(chip(t,()=>apply([t.ID])));
     if(rowTags.length>1) {
      const more=button('+'+(rowTags.length-1),()=>panel('Tags',...rowTags.map(t=>chip(t,()=>apply([t.ID])))),'extra-tags compact-tags');
      more.setAttribute('aria-label','All tags for '+row.dataset.title);
      meta.append(more);
     }
     if(rowTags.length>2) meta.append(button('+'+(rowTags.length-2),()=>panel('Tags',...rowTags.map(t=>chip(t,()=>apply([t.ID])))),'extra-tags wide-tags'));
     if(text) meta.append(text);
     row.querySelector('.row-head').after(meta);
    }
    if(tree && expanded.has(id) && row.querySelector('[data-expand]')) expand(row);
   }
  }
 }
 return {upgrade:decorate,item,restore};
}
