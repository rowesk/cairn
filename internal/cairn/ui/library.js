(() => {
 // Drop one-time confirmations from the address so a reload shows the plain list.
 const url = new URL(location.href), once = ['kindle', 'page', 'deleted', 'cleanup', 'done'];
 if (once.some(name => url.searchParams.has(name))) {
  once.forEach(name => url.searchParams.delete(name));
  history.replaceState(history.state, '', url.pathname + url.search + (url.hash === '#notice' ? '' : url.hash));
 }
})();

(() => {
 const sheet = document.getElementById('pages');
 if (!sheet) return;
 const $ = (selector, root = document) => root.querySelector(selector);
 const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
 const root = document.documentElement;
 const csrf = sheet.dataset.csrf, view = sheet.dataset.view;
 const form = $('#filters'), search = $('#search'), results = $('#results'), status = $('#list-status'), count = $('#list-count');
 const rowMenu = $('#row-menu'), dialog = $('#preview'), frame = $('#preview-frame'), sheetOfKeys = $('#shortcuts');
 if (frame) cairnFollowScheme(frame);
 const narrow = matchMedia('(max-width: 650px)');
 const keysOff = () => root.dataset.shortcuts === 'off';
 const pages = n => n + ' ' + (n === 1 ? sheet.dataset.noun : sheet.dataset.nouns);
 const rows = () => $$('#rows .report-row').filter(el => !el.closest('[hidden]'));
 const roots = () => rows().filter(row => !row.closest('.group-members'));
 const rowOf = el => el?.closest?.('.report-row');
 // A row on screen now, even if the list was redrawn since it was picked.
 const live = row => row?.isConnected ? row : rows().find(r => r.dataset.slug === row?.dataset.slug);
 const typing = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
 const keyboard = () => { root.dataset.inputModality = 'keyboard'; };
 $('.search-submit', form).hidden = true;
 const hint = $('#show-shortcuts');
 if (hint && !keysOff()) hint.hidden = false;
 if (keysOff()) {
  $$('[aria-keyshortcuts]', sheet).forEach(el => el.removeAttribute('aria-keyshortcuts'));
  $$('#preview [aria-keyshortcuts]').forEach(el => el.removeAttribute('aria-keyshortcuts'));
 }

 // Keep a normal GET form for scripts-off, and reveal the same inputs
 // when the owner edits the order, searches or filters by author.
 const longPlaceholder = search.placeholder;
 const fitPlaceholder = () => { search.placeholder = narrow.matches ? search.dataset.shortPlaceholder : longPlaceholder; };
 pageListen(narrow, 'change', fitPlaceholder);
 fitPlaceholder();
 const toggle = $('#filter-toggle'), order = form.elements.sort, author = form.elements.agent;
 const expand = open => {
  form.classList.toggle('show-filters', open);
  toggle.setAttribute('aria-expanded', String(open));
 };
 const markFilters = () => {
  const label = order.selectedOptions[0]?.textContent || 'Newest first';
  $('.filter-toggle-label').textContent = label;
  toggle.setAttribute('aria-label', 'Order and filters, ' + label + (author.value ? ', ' + author.value : ''));
  toggle.title = 'Order, author and search';
  toggle.classList.toggle('is-filtered', !!(author.value || search.value));
  if (author.value || search.value) expand(true);
 };
 form.classList.add('enhanced');
 toggle.hidden = false;
 toggle.addEventListener('click', () => {
  const open = !form.classList.contains('show-filters');
  expand(open);
  if (open) order.focus();
 });
 markFilters();

 // Group adjacent rows by local calendar day. Show more can continue the
 // last day in place without moving any focused row or resetting its menu.
 const weekday = new Intl.DateTimeFormat('en-GB', {weekday: 'long'});
 const dayMonth = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'long'});
 const groupDays = () => {
  const list = $('#rows');
  if (!list || order.value === 'title' || (!order.value && search.value.trim())) return;
  const today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  let group = $('.library-day:last-of-type', list);
  for (const row of $$(':scope > .report-row', list)) {
   const date = new Date($('.date', row).dateTime), key = date.toDateString();
   if (group?.dataset.day !== key) {
    const current = key === today.toDateString(), previous = key === yesterday.toDateString();
    const label = current ? 'Today' : previous ? 'Yesterday' : weekday.format(date);
    const path = current ? 'M2 18h20M6 21h12M6 15a6 6 0 0 1 12 0M12 2v4M4 6l2 2M20 6l-2 2M2 12l1 .4M22 12l-1 .4'
     : previous ? 'M2 18h20M6 21h12M6 15a6 6 0 0 1 12 0M12 2v4M10 4l2 2 2-2M4 7l2 2M20 7l-2 2'
     : 'M4 5h16v16H4zM8 3v5m8-5v5M4 11h16';
    group = document.createElement('section');
    group.className = 'library-day';
    group.dataset.day = key;
    group.innerHTML = '<div class="day-label"><h2><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg></h2><p></p></div><div></div>';
    $('h2', group).append(label);
    $('p', group).textContent = dayMonth.format(date) + (date.getFullYear() === today.getFullYear() ? '' : ' ' + date.getFullYear());
    list.append(group);
   }
   group.lastElementChild.append(row);
  }
 };

 // Confirmations and errors go to the page's toast region.
 let lastUndo = null;
 const say = (text, undo, kind = 'success') => {
  lastUndo = undo || null;
  cairnToast({kind, text, actions: undo ? [{label: 'Undo', onClick: () => { lastUndo = null; undo(); }}] : []});
 };

 // The count under the list and the status a screen reader announces.
 const announce = () => {
  const body = $('.list-body', results);
  if (!body) return;
  const total = Number(body.dataset.total), shown = roots().length;
  let text = body.dataset.count;
  if (shown && shown < total && text.includes(' ·')) text = shown + ' of ' + pages(total) + text.slice(text.indexOf(' ·'));
  count.textContent = text;
  $('#library-total').textContent = pages(total);
  status.textContent = search.value.trim() ? (total ? pages(total) + ' match' : 'No ' + sheet.dataset.nouns + ' match') : (text || 'No ' + sheet.dataset.nouns + ' here');
 };

 // Row actions: the "…" link to Manage becomes a menu button.
 const upgrade = root => {
  groupDays();
  organizer.upgrade(root);
  $$('a.row-more', root).forEach(link => {
   const row = rowOf(link), button = document.createElement('button');
   button.type = 'button';
   button.className = 'row-more';
   button.innerHTML = link.innerHTML;
   button.setAttribute('aria-label', 'Actions for ' + row.dataset.title);
   button.setAttribute('aria-haspopup', 'menu');
   button.setAttribute('aria-expanded', 'false');
   button.setAttribute('popovertarget', 'row-menu');
   link.replaceWith(button);
  });
 };
 let menuRow = null, menuButton = null;
 const buildMenu = row => {
  menuRow = row;
  const slug = row.dataset.slug;
  const wanted = {organize: view !== 'archive', preview: !narrow.matches && !!$('.file-template', row), edit: 'editable' in row.dataset || !!row.dataset.target, target: !!row.dataset.target, copy: true, 'copy-direct': !!row.dataset.directLink, archive: view !== 'archive', restore: view === 'archive', kindle: !row.dataset.target, 'kindle-setup': !row.dataset.target, manage: true};
  rowMenu.replaceChildren(...$('#row-menu-items').content.cloneNode(true).children);
  const format = $('.format-action', row);
  if (format) $('[data-act=organize]', rowMenu).before(format.content.cloneNode(true));
  $$('[role=menuitem]', rowMenu).forEach(item => { item.tabIndex = -1; });
  $$('[data-act]', rowMenu).forEach(item => {
   const act = item.dataset.act;
   if (!wanted[act]) { item.remove(); return; }
   if (act === 'kindle') item.action = '/manage/' + slug;
   if (act === 'edit') item.href = (row.dataset.target ? '/manage/' : '/edit/') + slug;
   if (act === 'target') item.href = row.dataset.target;
   if (act === 'manage') item.href = '/manage/' + slug;
  });
 };
 pageListen(document, 'click', event => {
  const button = event.target.closest('button.row-more');
  if (!button || rowMenu.matches(':popover-open')) return;
  menuButton = button;
  buildMenu(rowOf(button));
 });
 // Set the anchor before the first frame of the menu's opening animation.
 rowMenu.addEventListener('beforetoggle', event => {
  menuButton?.setAttribute('aria-expanded', String(event.newState === 'open'));
 });
 rowMenu.addEventListener('toggle', event => {
  if (event.newState === 'open') $('[role=menuitem]', rowMenu)?.focus({preventScroll: true});
  else if (!document.activeElement || document.activeElement === document.body || rowMenu.contains(document.activeElement)) menuButton?.focus();
 });
 rowMenu.addEventListener('keydown', event => {
  const items = $$('[role=menuitem]', rowMenu), at = items.indexOf(document.activeElement);
  const go = i => { event.preventDefault(); items[(i + items.length) % items.length]?.focus(); };
  if (event.key === 'ArrowDown') go(at + 1);
  else if (event.key === 'ArrowUp') go(at - 1);
  else if (event.key === 'Home') go(0);
  else if (event.key === 'End') go(items.length - 1);
  else if (event.key === 'Tab') rowMenu.hidePopover();
 });
 rowMenu.addEventListener('click', event => {
  const item = event.target.closest('[data-act]');
  if (!item || !menuRow) return;
  const row = menuRow, act = item.dataset.act;
  if (act === 'organize') { rowMenu.hidePopover(); organizer.item(row); }
  else if (act === 'preview') { rowMenu.hidePopover(); show(row); }
  else if (act === 'copy' || act === 'copy-direct') { event.preventDefault(); rowMenu.hidePopover(); copyLink(row, act === 'copy-direct'); }
  else if (act === 'archive' || act === 'restore') { event.preventDefault(); rowMenu.hidePopover(); archive(row); }
 });

 const copyLink = async (row, direct = false) => {
  const link = new URL(direct ? row.dataset.directLink : row.dataset.link, location.href).href;
  try {
   if (navigator.clipboard && isSecureContext) await navigator.clipboard.writeText(link);
   else {
    const field = document.createElement('textarea');
    field.value = link;
    field.className = 'sr-only';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (!copied) throw Error();
   }
   say('Link copied: ' + link);
  } catch { say('Cairn couldn’t reach the clipboard. The link is ' + link, null, 'error'); }
 };

 // Archive or restore in place, with Undo.
 const syncNavigation = root => {
  for (const selector of ['.library-tabs', '.library-archive']) {
   const current = $(selector), updated = $(selector, root);
   if (current && updated) current.replaceWith(updated);
  }
 };
 let countRequest;
 const counts = async () => {
  countRequest?.abort();
  const controller = new AbortController();
  countRequest = controller;
  const url = new URL(location.href);
  url.searchParams.set('fragment', 'list');
  try {
   const response = await fetch(url, {signal: controller.signal, headers: {'X-Cairn-Token': csrf}});
   if (!response.ok) return;
   const holder = document.createElement('template');
   holder.innerHTML = await response.text();
   if (controller.signal.aborted) return;
   syncNavigation($('.library-navigation', holder.content).content);
   if (!rows().length) {
    results.replaceChildren(holder.content);
    upgrade(results);
    announce();
   }
  } catch { /* Keep the links already on screen if the refresh fails. */ }
 };

 // Leave the ordinary POST intact for browsers without scripts. The server
 // redirects back to this list, so a successful star never changes sharing.
 results.addEventListener('submit', async event => {
  const star = event.target.closest('.star-form');
  if (!star) return;
  event.preventDefault();
  const button = $('button', star), row = rowOf(star);
  if (button.getAttribute('aria-busy') === 'true') return;
  const data = new FormData(star), starred = data.get('action') === 'star';
  data.set('from', location.pathname + location.search);
  button.setAttribute('aria-busy', 'true');
  try {
   const response = await fetch(star.getAttribute('action'), {method: 'POST', body: new URLSearchParams(data)});
   if (!response.ok) throw Error();
   if (!row.isConnected) return;
   star.elements.namedItem('action').value = starred ? 'unstar' : 'star';
   button.setAttribute('aria-pressed', String(starred));
   button.setAttribute('aria-label', (starred ? 'Unstar ' : 'Star ') + row.dataset.title);
   button.dataset.tip = starred ? 'Remove star' : 'Add star';
   if (!starred && form.elements.starred.checked) {
    const index = rows().indexOf(row);
    await load(location.href, 'none');
    const next = rows()[index] || rows().at(-1);
    (next ? $('.row-star', next) : form.elements.starred).focus({preventScroll: true});
    say('Removed from Starred.');
   }
  } catch { say('Cairn couldn’t change that star. Try again.', null, 'error'); }
  finally { button.removeAttribute('aria-busy'); }
 });
 const post = async (slug, archived) => {
  const body = new URLSearchParams();
  body.set('csrf', csrf);
  body.set('slug', slug);
  body.set('archived', archived ? '1' : '0');
  body.set('return', location.pathname + location.search);
  const response = await fetch('/_library/archive', {method: 'POST', body, headers: {Accept: 'application/json'}});
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(answer.message || 'Cairn couldn’t change that page. Try again.');
  return answer;
 };
 const archive = async row => {
  const toArchive = view !== 'archive', slug = row.dataset.slug, title = row.dataset.title;
  const list = row.parentNode, next = row.nextElementSibling;
  const neighbour = rows()[rows().indexOf(row) + 1] || rows()[rows().indexOf(row) - 1];
  const hadFocus = row.contains(document.activeElement) || dialog.open;
  try { await post(slug, toArchive); } catch (error) { say(error.message, null, 'error'); return; }
  if (row.closest('.group-members') || $('[data-expand]',row) || view === 'archive') {
   await load(location.href, 'none');
   say(toArchive ? 'Page archived.' : 'Page restored.', async () => {
    try { await post(slug, !toArchive); await load(location.href,'none'); } catch (error) { say(error.message,null,'error'); }
   });
   return;
  }
  if (row.isConnected) {
   row.remove();
   adjustTotal(-1);
  }
  counts();
  if (hadFocus && neighbour) select(neighbour, true);
  const undo = async () => {
   try { await post(slug, !toArchive); } catch (error) { say(error.message, null, 'error'); return; }
   if (!list.isConnected) { load(location.href, 'none'); say((toArchive ? 'Restored “' : 'Archived “') + title + '”.'); return; }
   const before = next && next.isConnected ? next : null;
   list.insertBefore(row, before);
   counts();
   adjustTotal(1);
   select(row, true);
   say((toArchive ? 'Restored “' : 'Archived “') + title + (toArchive ? '” to your library.' : '” again.'));
  };
  say((toArchive ? 'Archived “' + title + '”. Its links still work.' : 'Restored “' + title + '” to your library.'), undo);
 };
 const adjustTotal = delta => {
  const body = $('.list-body', results);
  if (!body) return;
  const total = Number(body.dataset.total) + delta;
  body.dataset.total = total;
  body.dataset.count = pages(total) + ' · ' + order.selectedOptions[0].textContent;
  const more = $('.show-more');
  if (more) more.dataset.offset = roots().length;
  announce();
 };

 // Selection: J and K move focus between rows, so a screen reader follows.
 let selected = null;
 const select = (row, focus) => {
  if (!row) return;
  rows().forEach(r => r.classList.toggle('is-selected', r === row));
  selected = row;
  if (focus) {
   keyboard();
   $('.row-title', row).focus({preventScroll: true});
   row.scrollIntoView({block: 'nearest'});
  }
 };
 results.addEventListener('focusin', event => { const row = rowOf(event.target); if (row) select(row, false); });
 const move = step => {
  const all = rows();
  if (!all.length) return;
  const at = all.indexOf(rowOf(document.activeElement) || selected);
  select(all[at < 0 ? (step > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, at + step))], true);
 };

 // Files open in the full reader. Space, Preview file and stepping through
 // the drawer use the same viewer without leaving the list.
 const filePane = $('#preview-file');
 // A short link opens its management page and has no document to preview.
 const previewRows = () => rows().filter(row => !row.dataset.target && !row.hasAttribute('data-group'));
 function clearFile() {
  const player = $('audio, video', filePane);
  if (player) {
   player.pause();
   player.removeAttribute('src');
   player.load();
  }
  filePane.replaceChildren();
  filePane.hidden = true;
 }
 let current = null, trigger = null;
 const show = async row => {
  if (!row) return;
  if (narrow.matches) { cairnVisit($('.row-title', row).href); return; }
  current = row;
  select(row, false);
  const slug = row.dataset.slug, all = previewRows(), at = all.indexOf(row);
  $('#preview-title').textContent = row.dataset.title;
  $('#preview-byline').textContent = 'Prepared by ' + row.dataset.agent + ' · ' + row.dataset.date;
  $('#open-page').href = $('.row-title', row).href;
  $('#manage-preview').href = '/manage/' + slug;
  $('#preview-prev').disabled = at <= 0;
  $('#preview-next').disabled = at >= all.length - 1;
  const requestToggle = $('#preview-request-toggle'), box = $('#preview-request');
  requestToggle.hidden = true;
  requestToggle.setAttribute('aria-expanded', 'false');
  box.hidden = true;
  clearFile();
  const file = $('.file-template', row);
  frame.hidden = !!file;
  if (file) {
   frame.removeAttribute('src');
   filePane.append(file.content.cloneNode(true));
   cairnPlayer($('audio, video', filePane));
   filePane.hidden = false;
   filePane.scrollTop = 0;
  } else {
   frame.src = '/_content/' + slug + cairnSchemeQuery();
  }
  row.classList.remove('is-unread');
  $('.unread-dot', row)?.remove();
  $('.row-title .sr-only', row)?.remove();
  if (!dialog.open) dialog.showModal();
  // Focus starts on the page's title, so a screen reader names the page
  // and the next Tab reaches the drawer's controls.
  $('#preview-title').focus({preventScroll: true});
  try {
   const response = await fetch('/_library/request/' + encodeURIComponent(slug) + (file ? '?preview=file' : ''), {headers: {'X-Cairn-Token': csrf}});
   const answer = response.ok ? await response.json() : {};
   const words = answer.summary || answer.request || '';
   if (current === row && words) { $('#preview-request-text').textContent = answer.request || words; requestToggle.hidden = false; }
  } catch {}
 };
 const step = n => {
  const all = previewRows(), at = all.indexOf(live(current));
  if (at < 0 || !all[at + n]) return;
  show(all[at + n]);
 };
 pageListen(document, 'click', event => {
  const link = event.target.closest('a[data-preview]');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.detail === 0 || narrow.matches || typeof dialog.showModal !== 'function') return;
  event.preventDefault();
  trigger = link;
  show(rowOf(link));
 });
 $('#preview-prev').addEventListener('click', () => step(-1));
 $('#preview-next').addEventListener('click', () => step(1));
 $('#close-preview').addEventListener('click', () => dialog.close());
 $('#preview-request-toggle').addEventListener('click', event => {
  const open = event.currentTarget.getAttribute('aria-expanded') !== 'true';
  event.currentTarget.setAttribute('aria-expanded', String(open));
  $('#preview-request').hidden = !open;
 });
 dialog.addEventListener('click', event => {
  const box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
 });
 const archiveCurrent = () => {
  const row = live(current), all = previewRows(), next = all[all.indexOf(row) + 1] || all[all.indexOf(row) - 1];
  if (row) archive(row).then(() => next ? show(next) : dialog.close());
 };
 dialog.addEventListener('keydown', event => {
  if (event.target.closest('audio, video, .media-player') || typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'arrowdown' || (key === 'j' && !keysOff())) { event.preventDefault(); step(1); }
  else if (key === 'arrowup' || (key === 'k' && !keysOff())) { event.preventDefault(); step(-1); }
  else if (key === 'e' && current && !keysOff()) { event.preventDefault(); archiveCurrent(); }
 });
 // Keys pressed inside the previewed page. The report forwards only the
 // keys asked for, and only after a real key press it did not use itself.
 frame.addEventListener('load', () => {
  try { frame.contentWindow?.postMessage({type: 'cairn:keys', keys: keysOff() ? ['Escape'] : ['Escape', 'j', 'k']}, '*'); } catch {}
 });
 pageListen(window, 'message', event => {
  if (event.source !== frame.contentWindow || event.data?.type !== 'cairn:key') return;
  if (!dialog.open || document.activeElement !== frame) return;
  const key = String(event.data.key);
  if (key === 'Escape') { dialog.close(); return; }
  if (keysOff() || !navigator.userActivation?.isActive) return;
  if (key === 'j') step(1);
  else if (key === 'k') step(-1);
 });
 dialog.addEventListener('close', () => {
  clearFile();
  frame.removeAttribute('src');
  const target = current ? $('.row-title', live(current) || current) : trigger;
  if (target?.isConnected) target.focus();
  current = null;
 });

 // Search as you type. The address follows the list, so a search can be
 // shared and Back returns to where you were.
 let controller = null, timer = 0, session = false;
 cairnPage.signal.addEventListener('abort',()=>{ clearTimeout(timer); controller?.abort(); countRequest?.abort(); });
 const address = () => {
  const params = new URLSearchParams();
  for (const [name, value] of new FormData(form)) if (value !== '') params.set(name, value);
  const query = params.toString();
  return '/' + (query ? '?' + query : '');
 };
 const load = async (url, mode) => {
  countRequest?.abort();
  controller?.abort();
  controller = new AbortController();
  const {signal} = controller;
  const fetchURL = new URL(url, location.href);
  fetchURL.searchParams.set('fragment', 'list');
  sheet.setAttribute('aria-busy', 'true');
  try {
   const response = await fetch(fetchURL, {signal, headers: {'X-Cairn-Token': csrf}});
   if (!response.ok) throw Error(String(response.status));
   const html = await response.text();
   if (signal.aborted) return;
   results.innerHTML = html;
   syncNavigation($('.library-navigation', results).content);
   upgrade(results);
   selected = live(selected) || null;
   if (selected) select(selected, false);
   if (current) { const again = live(current); if (again) { current = again; again.classList.add('is-selected'); } }
   if (mode === 'push') history.pushState({list: true}, '', url);
   else if (mode === 'replace') history.replaceState({list: true}, '', url);
   announce();
  } catch (error) {
   if (error.name !== 'AbortError') location.assign(url);
  } finally {
   if (!signal.aborted) sheet.removeAttribute('aria-busy');
  }
 };
 // The first order is "Best match" while searching and "Newest first" otherwise.
 const syncOrder = () => {
  const searching = search.value.trim() !== '', first = order.options[0];
  const newest = order.querySelector('option[value="newest"]');
  if (searching && first.textContent !== 'Best match') {
   first.textContent = 'Best match';
   if (!newest) order.add(new Option('Newest first', 'newest'), 1);
  } else if (!searching && first.textContent !== 'Newest first') {
   if (order.value === 'newest') order.value = '';
   newest?.remove();
   first.textContent = 'Newest first';
  }
 };
 const refresh = () => { syncOrder(); markFilters(); load(address(), session ? 'replace' : 'push'); session = true; };
 search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 140); });
 search.addEventListener('blur', () => { session = false; });
 search.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
   event.preventDefault();
   if (search.value) { search.value = ''; clearTimeout(timer); refresh(); }
   else search.blur();
  } else if (event.key === 'ArrowDown' && rows().length) { event.preventDefault(); move(1); }
 });
 $$('select, input[type=checkbox]', form).forEach(select => select.addEventListener('change', () => {
  clearTimeout(timer);
  session = false;
  refresh();
  session = false;
 }));
 results.addEventListener('click', event => {
  const link = event.target.closest('.agent-cell');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const name = rowOf(link).dataset.agent;
  author.value = author.value === name ? '' : name;
  expand(true);
  author.dispatchEvent(new Event('change'));
  author.focus();
 });
 form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(timer); refresh(); });
 pageListen(window, 'popstate', () => {
  clearTimeout(timer);
  const params = new URL(location.href).searchParams;
  organizer.restore(params);
  search.value = params.get('q') || '';
  syncOrder();
  for (const select of $$('select', form)) select.value = params.get(select.name) || '';
  for (const input of $$('input[type=checkbox]', form)) input.checked = params.get(input.name) === '1';
  markFilters();
  session = false;
  load(location.href, 'none');
 });
 results.addEventListener('click', event => {
  const clear = event.target.closest('[data-clear-search]');
  if (!clear || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  search.value = '';
  $$('select', form).forEach(select => { select.value = ''; });
  syncOrder();
  expand(true);
  markFilters();
  session = false;
  load(clear.href, 'push');
  search.focus();
 });

 // Show more pages in place; the address keeps how many are showing.
 results.addEventListener('click', async event => {
  const more = event.target.closest('.show-more');
  if (!more || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  if (more.hasAttribute('aria-disabled')) return;
  const offset = Number(more.dataset.offset), url = new URL(location.href);
  url.searchParams.delete('n');
  url.searchParams.set('fragment', 'rows');
  url.searchParams.set('offset', offset);
  more.setAttribute('aria-disabled', 'true');
  more.textContent = 'Loading…';
  try {
   const response = await fetch(url, {headers: {'X-Cairn-Token': csrf}});
   if (!response.ok) throw Error();
   const holder = document.createElement('template');
   holder.innerHTML = await response.text();
   if (!more.isConnected) return;
   const next = holder.content.querySelector('.more');
   next?.remove();
   const added = [...holder.content.children];
   $('#rows').append(...added);
   upgrade($('#rows'));
   more.closest('.more').replaceWith(...(next ? [next] : []));
   const here = new URL(location.href);
   here.searchParams.set('n', roots().length);
   history.replaceState(history.state, '', here.pathname + here.search);
   announce();
   const first = added.find(el => el.classList.contains('report-row'));
   if (first) $('.row-title', first).focus({preventScroll: true});
  } catch {
   if (more.isConnected) location.assign(more.href);
  }
 });

 // Keyboard shortcuts. Single keys act only while focus is in the list or
 // on the page itself, never in a field or another control, and not at all
 // when Settings turns them off. Tab order is unchanged.
 hint?.addEventListener('click', () => sheetOfKeys.showModal());
 $('#close-shortcuts').addEventListener('click', () => sheetOfKeys.close());
 sheetOfKeys.addEventListener('click', event => { if (event.target === sheetOfKeys) sheetOfKeys.close(); });
 pageListen(document, 'keydown', event => {
  if (event.defaultPrevented) return;
  const key = event.key, active = document.activeElement;
  if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === 'z' && lastUndo && !typing(event.target)) {
   event.preventDefault(); const undo = lastUndo; lastUndo = null; cairnDismissToast(); undo(); return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || dialog.open || sheetOfKeys.open || rowMenu.matches(':popover-open')) return;
  const onPage = !active || active === document.body || active.id === 'main';
  const inList = onPage || results.contains(active);
  const onRow = rowOf(active);
  if ((key === 'ArrowDown' || key === 'ArrowUp') && inList) { event.preventDefault(); move(key === 'ArrowDown' ? 1 : -1); return; }
  if (onRow?.hasAttribute('data-group') || keysOff() || !inList) return;
  if (key === '/') { event.preventDefault(); expand(true); search.focus(); search.select(); }
  else if (key === '?') { event.preventDefault(); sheetOfKeys.showModal(); }
  else if (key === 'j' || key === 'J') { event.preventDefault(); move(1); }
  else if (key === 'k' || key === 'K') { event.preventDefault(); move(-1); }
  else if ((key === ' ' || key === 'p' || key === 'P') && onRow && !onRow.dataset.target && event.target.matches('.row-title')) { event.preventDefault(); trigger = event.target; show(onRow); }
  else if ((key === 'e' || key === 'E') && onRow) { event.preventDefault(); archive(onRow); }
 });

 const organizer = libraryOrganizer({sheet, results, form, csrf, upgrade, say, refresh: () => load(address(), 'push'), reload: () => load(location.href, 'none')});
 upgrade(results);
 announce();
 status.textContent = '';
})();

// Traverse panorama. A fixed seed keeps the skyline stable on a redraw.
(() => {
 const canvas = document.getElementById('art');
 const edge = document.querySelector('.sky-edge');
 if (edge && getComputedStyle(edge).display !== 'none') {
  pageObserver(new IntersectionObserver(([entry]) => {
   edge.classList.toggle('past-sky', !entry.isIntersecting);
  })).observe(canvas);
 }
 const mobile = () => matchMedia('(max-width: 795px)').matches;
 let paintedKey = null;
 function paint() {
  // A scrollbar belongs to the list, not the scene. Use the viewport
  // for the drawing so a change of gutter cannot regenerate the mountains.
  const w = window.innerWidth,
   h = canvas.clientHeight;
  const dark = cairnScheme().scheme === 'dark';
  const sky = getComputedStyle(canvas).getPropertyValue('--sky').trim();
  if (!w || !h) return;
  // The default canvas already has dimensions before anything is drawn.
  const key = [w, h, dark, mobile()].join('/');
  if (key === paintedKey) return;
  const m = mobile(),
   scale = Math.min(2, 3200 / w);
  canvas.width = w * scale;
  canvas.height = h * scale;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return;
  c.scale(scale, scale);
  let seed = 95828;
  function r() {
   seed = (seed * 16807) % 2147483647;
   return seed / 2147483647;
  }
  const H = m ? h - 84 : h - 36,
   Y = (v) => h - H + H * v,
   X = (v) => v * w;
  function poly(points, col) {
   c.beginPath();
   for (const [x, y] of points) c.lineTo(x, y);
   c.closePath();
   c.fillStyle = col;
   c.fill();
  }
  function oval(x, y, a, b, col) {
   c.beginPath();
   c.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
   c.fillStyle = col;
   c.fill();
  }
  function grad(y, z, ...colors) {
   let g = c.createLinearGradient(0, y, 0, z);
   colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
   return g;
  }
  function rect(x, y, a, b, col) {
   c.fillStyle = col;
   c.fillRect(x, y, a, b);
  }
  let sx = w * (m ? 0.66 : 0.641),
   sy = Y(m ? 0.405 : 0.378),
   sr = H * (m ? 0.105 : 0.12);
  rect(
   0,
   0,
   w,
   h,
   dark
    ? grad(0, Y(0.6), sky, '#29536b', '#879594')
    : grad(0, Y(0.58), sky, '#f1edbc', '#ffc477'),
  );
  let glow = c.createRadialGradient(sx, sy, sr / 2, sx, sy, H * 0.91);
  glow.addColorStop(0, dark ? '#d5ede575' : '#ffed98');
  glow.addColorStop(1, dark ? '#c9fff100' : '#ffd78c00');
  rect(0, 0, w, h, glow);
  if (dark) for (let i = 0; i < 190; i++) oval(r() * w, r() * sy, 0.3 + r() * 0.75, 0.65, '#ffffe1ad');
  oval(sx, sy, sr, sr, dark ? '#f1fffc' : '#fffde1');
  for (let i = 0; i < 24; i++) {
   let x = r() * w,
    y = Y(0.22 + r() * 0.24),
    a = (r() * 0.13 + 0.02) * w;
   for (let j = 0; j < 5; j++) {
    let dx = r() * a,
     dy = r() * 8;
    poly(
     [
      [x + dx, y + dy],
      [x + dx + a * r(), y + dy - r() * 4],
      [x + dx + a, y + dy + 1],
      [x + dx + a * 0.44, y + dy + 1.2],
     ],
     dark ? '#dfede615' : '#fffede68',
    );
   }
  }
  const pick = (a, b) => (dark ? b : a);
  function edge(arr, rough = 1) {
   let out = [];
   function branch(x, y, u, v) {
    if (u - x < 2) {
     out.push([x, y]);
     return;
    }
    let t = 0.37 + r() * 0.26,
     mid = x + (u - x) * t,
     dy = (r() - 0.5) * Math.pow(u - x, 0.63) * rough * Math.min(1, H / 170);
    branch(x, y, mid, y + (v - y) * t + dy);
    branch(mid, y + (v - y) * t + dy, u, v);
   }
   for (let i = 1; i < arr.length; i++) {
    const [x, y] = arr[i - 1],
     [u, v] = arr[i];
    branch(X(x), Y(y), X(u), Y(v));
   }
   out.push([w, Y(arr.at(-1)[1])]);
   return out;
  }
  function hills(arr, fill, rough = 1) {
   let a = edge(arr, rough);
   poly([...a, [w, h], [0, h]], fill);
   return a;
  }
  hills(
   [
    [0, 0.4],
    [0.1, 0.32],
    [0.29, 0.5],
    [0.39, 0.36],
    [0.43, 0.41],
    [0.472, 0.32],
    [0.56, 0.45],
    [0.61, 0.49],
    [0.705, 0.37],
    [0.73, 0.41],
    [0.82, 0.31],
    [1, 0.42],
   ],
   pick('#e0b374', '#6f8796'),
   1.3,
  );
  hills(
   [
    [0, 0.41],
    [0.12, 0.46],
    [0.23, 0.32],
    [0.39, 0.48],
    [0.43, 0.43],
    [0.51, 0.51],
    [0.56, 0.49],
    [0.62, 0.53],
    [0.74, 0.4],
    [0.83, 0.47],
    [1, 0.3],
   ],
   pick('#c69561', '#557080'),
   1.1,
  );
  function mountain(pts, shadow, light, snow, dir = 1) {
   let path = hills(pts, shadow, 1.28);
   c.save();
   c.clip();
   for (let i = 0; i < path.length - 1; ) {
    let end = Math.min(path.length - 1, i + 1 + Math.floor(r() * 8)),
     [x, y] = path[i],
     [u, v] = path[end];
    let drop = H * (0.07 + r() * 0.39),
     run = dir * drop * (0.22 + r() * 1.46),
     mid = (x + u) / 2;
    const side = (v - y) * dir > 0;
    poly(
     [
      ...path.slice(i, end + 1),
      [u + run * 0.48, v + drop * 0.44],
      [u + run * 0.4, v + drop * 0.46],
      [mid + run, y + drop],
      [x + run * 0.56, y + drop * 0.61],
      [x + run * 0.36, y + drop * 0.33],
     ],
     side ? light : shadow,
    );
    if (y < Y(0.405) && r() > 0.18) {
     let a = Math.max(3, (Y(0.47) - y) * r() * (side ? 1 : 0.4));
     poly(
      [
       [x, y],
       [u, v],
       [u + dir * a * 0.8, v + a * 0.67],
       [u + dir * a * 0.32, v + a * 0.38],
       [mid + dir * a, y + a],
       [x + dir * a * 0.28, y + a * 0.36],
       [x + dir * a * 0.2, y + a * 0.44],
      ],
      snow,
     );
    }
    i = end;
   }
   c.restore();
  }
  mountain(
   [
    [0, 0.38],
    [0.068, 0.31],
    [0.115, 0.36],
    [0.158, 0.275],
    [0.21, 0.38],
    [0.27, 0.239],
    [0.29, 0.29],
    [0.31, 0.302],
    [0.35, 0.416],
    [0.39, 0.45],
    [0.423, 0.405],
    [0.51, 0.555],
    [0.58, 0.59],
    [0.7, 0.65],
    [1, 0.6],
   ],
   pick('#437c77', '#294e63'),
   pick('#93ae82', '#527581'),
   pick('#ffedb4', '#b9d3ce'),
  );
  mountain(
   [
    [0, 0.69],
    [0.44, 0.65],
    [0.587, 0.59],
    [0.69, 0.472],
    [0.735, 0.354],
    [0.766, 0.38],
    [0.83, 0.246],
    [0.855, 0.312],
    [0.87, 0.304],
    [0.931, 0.423],
    [1, 0.31],
   ],
   pick('#3e736e', '#254c5d'),
   pick('#9aae7e', '#456877'),
   pick('#ffe8ad', '#c3dfd7'),
   -1,
  );
  hills(
   [
    [0, 0.32],
    [0.13, 0.45],
    [0.24, 0.408],
    [0.33, 0.49],
    [0.43, 0.55],
    [0.49, 0.525],
    [0.55, 0.58],
    [0.63, 0.61],
    [0.715, 0.475],
    [0.76, 0.49],
    [0.86, 0.39],
    [0.9, 0.46],
    [1, 0.38],
   ],
   pick('#579180', '#295566'),
   0.72,
  );
  hills(
   [
    [0, 0.41],
    [0.15, 0.49],
    [0.3, 0.53],
    [0.41, 0.6],
    [0.49, 0.59],
    [0.55, 0.63],
    [0.59, 0.65],
    [0.68, 0.57],
    [0.755, 0.53],
    [0.78, 0.54],
    [0.98, 0.4],
    [1, 0.4],
   ],
   pick('#77a277', '#376475'),
   0.6,
  );
  rect(
   0,
   Y(0.639),
   w,
   H * 0.36,
   grad(Y(0.64), Y(0.8), pick('#f7df98', '#81a8ac'), pick('#5bb4a4', '#245066')),
  );
  for (let i = 0; i < 210; i++)
   rect(
    sx + (r() - 0.5) * w * 0.52,
    Y(0.64 + r() * 0.155),
    3 + r() * w * 0.04,
    0.3 + r() * 1.3,
    pick('#fff1af9c', '#b0d4d979'),
   );
  function pine(x, y, a, col) {
   let b = a * (0.14 + r() * 0.115);
   rect(x - a * 0.013, y - a, a * 0.022, a, col);
   let steps = 6 + Math.floor(a / 20);
   for (let i = 1; i <= steps; i++) {
    let t = i / steps,
     yy = y - a + a * t * 0.93;
    for (let side of [-1, 1]) {
     let u = side * b * (0.14 + t * 0.88) * (0.55 + r() * 0.67);
     poly(
      [
       [x, yy - a * 0.17],
       [x + u * 0.42, yy - a * 0.064],
       [x + u * 0.67, yy - a * 0.046],
       [x + u * 0.59, yy - a * 0.042],
       [x + u * 0.83, yy - a * 0.018],
       [x + u * 0.73, yy - a * 0.018],
       [x + u, yy + a * 0.025],
       [x + u * 0.64, yy + a * 0.006],
       [x + u * 0.7, yy + a * 0.027],
       [x + u * 0.27, yy],
       [x, yy + a * 0.04],
      ],
      col,
     );
    }
   }
  }
  function forest(arr, col, size, density) {
   let path = hills(arr, col, 0.48);
   for (let i = 0; i < path.length; i += density) {
    let [x, y] = path[i];
    pine(x, y + 2, size * Math.min(1, H / 195) * (0.24 + r() * 0.84), col);
   }
  }
  forest(
   [
    [0, 0.37],
    [0.09, 0.49],
    [0.195, 0.53],
    [0.276, 0.58],
    [0.335, 0.56],
    [0.42, 0.63],
    [0.56, 0.672],
    [0.63, 0.74],
    [0.705, 0.646],
    [0.78, 0.605],
    [0.84, 0.524],
    [1, 0.47],
   ],
   pick('#287864', '#1d4656'),
   10,
   2,
  );
  forest(
   [
    [0, 0.45],
    [0.11, 0.51],
    [0.23, 0.61],
    [0.302, 0.59],
    [0.38, 0.68],
    [0.51, 0.69],
    [0.59, 0.76],
    [0.651, 0.74],
    [0.73, 0.665],
    [0.8, 0.636],
    [0.92, 0.56],
    [1, 0.5],
   ],
   pick('#11634f', '#173c4c'),
   19,
   2,
  );
  forest(
   [
    [0, 0.52],
    [0.12, 0.595],
    [0.19, 0.623],
    [0.26, 0.684],
    [0.33, 0.66],
    [0.42, 0.72],
    [0.563, 0.795],
    [0.63, 0.812],
    [0.74, 0.7],
    [0.88, 0.633],
    [1, 0.5],
   ],
   pick('#0a4e41', '#123342'),
   28,
   3,
  );
  let base = pick('#073c33', '#0c2935');
  forest(
   [
    [0, 0.6],
    [0.12, 0.638],
    [0.24, 0.704],
    [0.35, 0.748],
    [0.45, 0.752],
    [0.56, 0.795],
    [0.66, 0.812],
    [0.73, 0.763],
    [0.85, 0.71],
    [0.93, 0.61],
    [1, 0.55],
   ],
   base,
   17,
   2,
  );
  for (let i = 0; i < 140; i++) {
   let d = r() * 0.18,
    x = (r() < 0.5 ? d : 1 - d) * w;
   pine(x, Y(0.74 + r() * 0.19), H * (0.15 + 0.37 * r()) * (1 - d * 4.6), base);
  }
  for (let s of [0, 1])
   for (let i = 0; i < 29; i++) {
    let d = r() * 0.097,
     x = Math.abs(s - d) * w;
    pine(x, Y(0.97), H * (0.25 + r() * 0.23) * (1 - d * 6.2), pick('#052f2b', '#081f2a'));
   }
  rect(0, Y(0.73), w, H * 0.27, grad(Y(0.73), h, '#042d2900', pick('#062f2b', '#091e29')));
  for (let side of [0, 1])
   for (let [x, a] of [
    [0.004, 0.67],
    [0.027, 0.49],
    [0.043, 0.56],
    [0.066, 0.39],
    [0.084, 0.44],
    [0.115, 0.31],
   ]) {
    pine(Math.abs(side - x) * w, Y(0.99), H * a * (0.94 + r() * 0.17), pick('#062f2b', '#091e29'));
   }
  for (let i = 0; i < 5; i++) {
   let x = sx - H * 0.48 + i * H * 0.046,
    y = sy - H * 0.025 - Math.sin(i * 1.1) * 4 + i * 1.3,
    a = 1.5 + r() * 3;
   c.beginPath();
   c.moveTo(x - a, y - 2);
   c.quadraticCurveTo(x - a * 0.35, y - 2, x, y);
   c.quadraticCurveTo(x + a * 0.35, y - 3, x + a, y - 3);
   c.lineWidth = 1.25;
   c.strokeStyle = pick('#635e39', '#173346');
   c.stroke();
  }
  let im = c.getImageData(0, 0, canvas.width, canvas.height),
   data = im.data;
  for (let i = 0; i < data.length; i += 4) {
   let n = (r() + r() - 1) * 17;
   data[i] += n;
   data[i + 1] += n;
   data[i + 2] += n;
  }
  c.putImageData(im, 0, 0);
  paintedKey = key;
 }
 // Grain and trees are expensive. While resizing, keep displaying the last
 // frame until the new canvas dimensions settle.
 let timer;
 function redraw() {
  clearTimeout(timer);
  timer = setTimeout(paint, 120);
 }
 paint();
 pageObserver(new ResizeObserver(redraw)).observe(canvas);
 pageListen(matchMedia('(prefers-color-scheme: dark)'), 'change', redraw);
 pageObserver(new MutationObserver(redraw)).observe(document.documentElement, { attributeFilter: ['data-theme'] });
})();
