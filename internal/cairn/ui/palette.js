(() => {
 if (!/Mac|iPhone|iPad/.test(navigator.platform)) {
  document.querySelectorAll('[data-mod]').forEach(key => { key.textContent = 'Ctrl'; });
 }
 for (const menu of document.querySelectorAll('.create-menu, .type-menu')) {
  menu.addEventListener('focusout', event => {
   if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
  });
  document.addEventListener('click', event => { if (!menu.contains(event.target)) menu.open = false; });
  document.addEventListener('keydown', event => {
   if (event.key === 'Escape' && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
   }
  });
 }
})();

(() => {
 const dialog = document.getElementById('searchDialog');
 const launch = document.getElementById('launch');
 if (!dialog || !launch) return;

 const $ = selector => dialog.querySelector(selector);
 const query = $('#query'), list = $('#palette-results'), status = $('#palette-status');
 const form = $('#addLink'), target = $('#palette-target'), slug = $('#palette-slug'), save = $('#saveLink');
 const icons = new Map([...$('#palette-icons').content.children].map(el => [el.dataset.glyph, el.firstElementChild]));
 const icon = name => (icons.get(name) || icons.get('filter')).cloneNode(true);
 const levels = [];
 let pane, options, active, timer, pending, recent;
 const isURL = value => /^https?:\/\//i.test(value);

 // Only command counts belong in storage. Keep searches and item details in this dialog.
 const usageKey = 'cairn-command-counts';
 function counts() {
  try { return JSON.parse(localStorage.getItem(usageKey)) || {}; } catch { return {}; }
 }
 function runCommand(command) {
  if (command.pane) return enter(command.pane);
  if (command.key) {
   const uses = counts();
   try {
    uses[command.key] = (Number(uses[command.key]) || 0) + 1;
    localStorage.setItem(usageKey, JSON.stringify(uses));
   } catch { /* Storage can be disabled. */ }
  }
  dialog.close();
  location.assign(command.href);
 }

 const create = [
  {title: 'New page', icon: 'new', href: '/new'},
  {title: 'Add link', icon: 'Links', pane: 'link'}
 ];
 const all = {title: 'All commands', icon: 'commands', pane: 'commands'};
 const latest = {title: 'Recent items', icon: 'recent', pane: 'recent'};
 function actions() {
  const commands = [
   {key: 'starred', title: 'Show starred items', icon: 'starred', href: '/?starred=1'},
   {key: 'shared', title: 'Show shared items', icon: 'shared', href: '/?shared=1'},
   {key: 'all', title: 'Show all items', icon: 'All types', href: '/'},
   ...['Pages', 'HTML', 'Files', 'Images', 'Video', 'Links'].map(icon => {
    const key = icon.toLowerCase();
    return {key, title: 'Show ' + (icon === 'HTML' ? icon : key), icon, href: '/?kind=' + key};
   }),
   {key: 'import', title: 'Import a file', icon: 'import', href: '/import'},
   {key: 'archive', title: 'Show archive', icon: 'archive', href: '/?archived=1'},
   {key: 'theme', title: 'Change theme', icon: 'filter', href: '/settings#appearance'},
   {key: 'settings', title: 'Open settings', icon: 'settings', href: '/settings'}
  ];
  for (const author of document.querySelectorAll('#filters select[name=agent] option')) {
   if (author.value) commands.push({title: 'Prepared by ' + author.value, icon: 'All types', href: '/?agent=' + encodeURIComponent(author.value)});
  }
  const uses = counts();
  return commands.sort((a, b) => (uses[b.key] || 0) - (uses[a.key] || 0));
 }

 function select(index, reveal = true) {
  if (!options.length) return;
  options[active]?.button.setAttribute('aria-selected', 'false');
  active = (index + options.length) % options.length;
  const button = options[active].button;
  button.setAttribute('aria-selected', 'true');
  query.setAttribute('aria-activedescendant', button.id);
  if (reveal) button.scrollIntoView({block: 'nearest'});
 }

 function highlight(el, text, term) {
  const at = term ? text.toLowerCase().indexOf(term) : -1;
  if (at < 0) { el.textContent = text; return; }
  const mark = document.createElement('mark');
  mark.textContent = text.slice(at, at + term.length);
  el.append(text.slice(0, at), mark, text.slice(at + term.length));
 }

 function option(command, term = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.id = 'palette-hit-' + options.length;
  button.setAttribute('role', 'option');
  button.setAttribute('aria-selected', 'false');
  const title = document.createElement('span');
  title.className = 'palette-title';
  highlight(title, command.title, term);
  if (command.detail) {
   const detail = document.createElement('small');
   highlight(detail, command.detail, term);
   title.append(detail);
  }
  if (command.item) {
   const type = document.createElement('span');
   type.className = 'palette-type';
   type.append(icon(command.icon));
   button.append(type);
  } else button.append(icon(command.icon));
  button.append(title);
  if (command.pane) button.append(icon('next'));
  const index = options.length;
  button.addEventListener('pointermove', event => {
   if (event.pointerType === 'mouse' && active !== index) select(index, false);
  });
  button.addEventListener('click', () => { active = index; runCommand(command); });
  options.push({button, command});
  list.append(button);
 }

 function group(title, rows, term) {
  if (!rows.length) return;
  const heading = document.createElement('h3');
  heading.setAttribute('role', 'presentation');
  heading.textContent = title;
  list.append(heading);
  for (const row of rows) option(row, term);
 }

 function showItems(items, term) {
  const rows = [];
  for (const item of items) {
   // Open the private reader or management page, never a short link's target.
   if (!item.href?.startsWith('/') || new URL(item.href, location.origin).origin !== location.origin) continue;
   const detail = [item.agent, item.format, term && item.excerpt].filter(Boolean).join(' · ');
   if (pane === 'recent' && term && ![item.title, detail, item.slug].join(' ').toLowerCase().includes(term)) continue;
   const type = {Page: 'Pages', Image: 'Images', Link: 'Links', HTML: 'HTML', Video: 'Video'}[item.format] || 'Files';
   rows.push({title: item.title || item.slug, icon: type, detail, href: item.href, item: true});
  }
  group(pane === 'recent' ? 'Recent items' : 'In your library', rows, term);
  status.textContent = rows.length ? '' : pane === 'recent' && !term ? 'No recent items.' : 'No matching items in your library.';
  if (active < 0) select(0);
 }

 function stopSearch() {
  clearTimeout(timer);
  pending?.abort();
  pending = null;
 }

 async function loadItems(value, term) {
  const request = new AbortController();
  pending = request;
  try {
   const response = await fetch('/_library/command-items?' + new URLSearchParams({q: value}), {
    headers: {'X-Cairn-Token': form.elements.csrf.value}, signal: request.signal, mode: 'same-origin', cache: 'no-store', redirect: 'error'
   });
   if (!response.ok) throw Error();
   const {items} = await response.json();
   if (request !== pending) return;
   if (pane === 'recent') recent = items || [];
   showItems(items || [], term);
  } catch {
   if (request === pending) status.textContent = 'Could not load library items. Try again.';
  }
 }

 function render(position = 0) {
  stopSearch();
  options = [];
  active = -1;
  list.replaceChildren();
  list.scrollTop = 0;
  query.removeAttribute('aria-activedescendant');
  status.textContent = '';
  const value = query.value.trim();
  const commandsOnly = pane === 'commands' || (pane === 'main' && value.startsWith('>'));
  const term = (commandsOnly ? value.replace(/^>\s*/, '') : value).toLowerCase();
  if (pane === 'recent') {
   if (recent) showItems(recent, term);
   else {
    status.textContent = 'Loading recent items…';
    loadItems('', term);
   }
  } else if (pane === 'main' && !value) {
   group('Create', create);
   group('Quick actions', actions().slice(0, 4));
   list.append(document.createElement('hr'));
   option(all);
   option(latest);
  } else if (isURL(value)) {
   group('Create', [{...create[1], detail: value}]);
  } else {
   const matches = row => row.title.toLowerCase().includes(term);
   const commands = [...create, ...actions()].filter(matches);
   const search = {title: 'Search library for “' + value + '”', icon: 'search', href: '/?q=' + encodeURIComponent(value)};
   const exact = commands.some(row => row.title.toLowerCase() === term) || term === 'recent items';
   if (!commandsOnly) {
    if (!exact) option(search);
    status.textContent = 'Searching your library…';
    timer = setTimeout(() => loadItems(value, term), 140);
   }
   group(commandsOnly ? 'All commands' : 'Commands', commands, term);
   if (!commandsOnly && matches(latest)) option(latest, term);
   if (!commandsOnly && exact) option(search);
   if (!options.length) status.textContent = 'No matches. Try a shorter search.';
  }
  $('#expandHint').hidden = !options.some(row => row.command.pane);
  select(position);
 }

 function show(name, value = '', position = 0) {
  stopSearch();
  pane = name;
  dialog.scrollTop = 0;
  const link = name === 'link';
  $('#finder').hidden = link;
  form.hidden = !link;
  const label = {main: 'Search or run a command', recent: 'Recent items', commands: 'All commands', link: 'Add link'}[name];
  dialog.setAttribute('aria-label', label);
  if (link) {
   clearErrors();
   if (isURL(value) && target.value !== value) {
    form.reset();
    target.value = value;
   }
   describeScope();
   target.focus();
   return;
  }
  const sub = name !== 'main';
  $('#upLevel').hidden = !sub;
  $('.palette-entry > .icon').toggleAttribute('hidden', sub);
  $('#escapeHint').textContent = sub ? 'Back' : 'Close';
  query.placeholder = sub ? (name === 'recent' ? 'Search recent items' : 'Find a command') :
   (innerWidth <= 380 ? 'Search or run command' : label);
  query.setAttribute('aria-label', sub ? query.placeholder : 'Search library and commands');
  query.value = value;
  render(position);
  if (dialog.open) query.focus({preventScroll: true});
 }

 function enter(name) {
  levels.push([pane, query.value, active]);
  show(name, name === 'link' ? query.value.trim() : '');
 }

 function back() {
  if (levels.length) show(...levels.pop());
  else dialog.close();
 }

 function open() {
  if (dialog.open) return;
  document.querySelectorAll('.create-menu[open], .type-menu[open]').forEach(menu => { menu.open = false; });
  levels.length = 0;
  recent = null;
  form.reset();
  show('main');
  dialog.showModal();
  query.focus({preventScroll: true});
 }

 launch.addEventListener('click', open);
 document.addEventListener('keydown', event => {
  if (event.isComposing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
  if (!dialog.open && document.querySelector('dialog[open]')) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) dialog.open ? dialog.close() : open();
 }, true);
 dialog.addEventListener('close', () => {
  if (dialog.open) return;
  stopSearch();
  recent = null;
  list.replaceChildren();
  options = [];
  query.value = '';
  form.reset();
 });
 dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });
 dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
 });
 for (const button of dialog.querySelectorAll('[data-palette-close]')) button.addEventListener('click', () => dialog.close());
 $('#upLevel').addEventListener('click', back);
 $('#backFromLink').addEventListener('click', back);
 dialog.addEventListener('keydown', event => {
  event.stopPropagation();
  if (event.isComposing) return;
  if (event.key === 'Escape') { event.preventDefault(); back(); }
 });
 query.addEventListener('input', () => render());
 query.addEventListener('keydown', event => {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const key = event.key;
  const command = options[active]?.command;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
   event.preventDefault();
   select(active + (key === 'ArrowDown' ? 1 : -1));
  } else if (key === 'Enter' || (key === 'ArrowRight' && command?.pane && query.selectionStart === query.value.length)) {
   event.preventDefault();
   if (command) runCommand(command);
  } else if ((key === 'ArrowLeft' || key === 'Backspace') && !query.value && levels.length) {
   event.preventDefault();
   back();
  }
 });

 function describeScope() {
  const share = form.elements.namedItem('action').value === 'share';
  $('#scopeNote').textContent = share ? 'Anyone with the short link can visit the destination.' : 'Only you can open this link in your library.';
  save.textContent = share ? 'Create and share link' : 'Save privately';
 }
 function clearErrors() {
  cairnFields.clear(target);
  cairnFields.clear(slug);
  $('#linkError').textContent = '';
 }
 for (const field of [target, slug]) field.addEventListener('input', () => cairnFields.clear(field));
 // Replacing the button label on URL blur can cancel the click in WebKit.
 form.addEventListener('change', event => {
  if (event.target.name === 'action') describeScope();
 });
 form.addEventListener('submit', async event => {
  event.preventDefault();
  if (save.disabled) return;
  clearErrors();
  const value = target.value.trim();
  let url;
  try { url = new URL(value); } catch { /* Show the same message for all malformed addresses. */ }
  if (!isURL(value) || !url?.hostname || url.username || url.password || /\s/.test(value) || url.port === '0') {
   cairnFields.show(target, 'Enter a full http:// or https:// address without login details.');
   target.focus();
   return;
  }
  if (slug.value.trim() && !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(slug.value.trim())) {
   cairnFields.show(slug, 'Start with a letter or number. Use letters, numbers, hyphens or underscores.');
   slug.focus();
   return;
  }
  save.disabled = true;
  try {
   const response = await fetch(form.getAttribute('action'), {
    method: 'POST', mode: 'same-origin', body: new URLSearchParams(new FormData(form))
   });
   if (response.redirected && response.ok) {
    dialog.close();
    location.assign(response.url);
    return;
   }
   const page = new DOMParser().parseFromString(await response.text(), 'text/html');
   const fieldMessage = id => page.querySelector('#' + id + ' + .field-error')?.textContent;
   if (fieldMessage('target')) cairnFields.show(target, fieldMessage('target'));
   if (fieldMessage('slug')) cairnFields.show(slug, 'Choose another link name or leave it blank for an automatic name.');
   const invalid = form.querySelector('[aria-invalid=true]');
   if (invalid) invalid.focus();
   else $('#linkError').textContent = page.querySelector('.problem p')?.textContent || 'Cairn could not save the link. Try again.';
  } catch {
   $('#linkError').textContent = 'Could not confirm whether the link was saved. Check your links before trying again.';
  } finally {
   save.disabled = false;
  }
 });
})();
