// Page listeners and observers have a shorter lifetime than a playing file.
window.cairnPage = new AbortController();
function pageListen(target, event, listener, options) {
 const opts = typeof options === 'boolean' ? {capture:options} : options;
 target?.addEventListener?.(event,listener,{...opts,signal:cairnPage.signal});
}
function pageObserver(observer) {
 cairnPage.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
 return observer;
}

// Opening a media file starts a session so Back can keep playing too.
// Only private views opt in. Never import an upload, visitor page or redirect.
window.cairnVisit ??= (() => {
 let path = location.pathname, pending, queued, swapped = false, mounting = false;
 function eligible(url,openingMedia=false) {
  return document.body.matches('.owner-workspace,.reading-shell.is-owner') &&
   (openingMedia || document.getElementById('sample-player')) && url.origin===location.origin &&
   !url.searchParams.has('download') && !url.searchParams.has('fragment') &&
   !/^\/(?:_|api\/)/.test(url.pathname) && !url.pathname.includes('.') &&
   !(url.pathname===path && url.search===location.search && url.hash) &&
   !cairnPage.dirty?.();
 }
 async function visit(url,back=false) {
  // Back and Forward can arrive between attaching the new view and
  // loading its scripts. Finish that mount before serving the last intent.
  if (mounting) { queued = {url,back}; return; }
  pending?.abort();
  const controller = pending = new AbortController();
  try {
   const response = await fetch(url,{signal:controller.signal,redirect:'error'});
   if (!response.ok || response.headers.get('X-Cairn-View')!=='owner' ||
       !response.headers.get('Content-Type')?.startsWith('text/html')) throw Error();
   const next = new DOMParser().parseFromString(await response.text(),'text/html');
   if (controller.signal.aborted) return;
   if (!next.body.matches('.owner-workspace,.reading-shell.is-owner') ||
       next.querySelector('link[rel=stylesheet]')?.getAttribute('href')!==document.querySelector('link[rel=stylesheet]').getAttribute('href')) throw Error();
   const scripts = Array.from(next.scripts,script=>{
    const src = script.getAttribute('src');
    if (!src?.startsWith('/_ui/') || !src.endsWith('.js')) throw Error();
    script.remove();
    return src;
   });
   if (cairnPage.dirty?.()) throw Error();
   mounting = true;
   if (!back) {
    history.replaceState({...history.state,readerY:scrollY},'');
    history.pushState(null,'',url);
   }
   swapped = true;
   path = url.pathname;
   cairnPage.abort();
   window.cairnDock?.fold(true);
   const body = document.body;
   for (const node of [...body.childNodes]) if (node.id!=='sample-player') node.remove();
   for (const attr of [...body.attributes]) body.removeAttribute(attr.name);
   for (const attr of next.body.attributes) body.setAttribute(attr.name,attr.value);
   for (const key of ['theme','shortcuts']) {
    const value = next.documentElement.dataset[key];
    if (value) document.documentElement.dataset[key] = value;
    else delete document.documentElement.dataset[key];
   }
   document.title = next.title;
   document.head.querySelectorAll('meta[name=theme-color],meta[name=color-scheme]').forEach(el=>el.remove());
   document.head.append(...next.head.querySelectorAll('meta[name=theme-color],meta[name=color-scheme]'));
   // Import rather than adopt so template contents use this document's registry.
   body.prepend(...Array.from(next.body.childNodes,node=>document.importNode(node,true)));
   window.scrollTo(0,0);
   window.cairnRestoring = back;
   for (const src of scripts) {
    await new Promise((resolve,reject)=>{
     const script = document.createElement('script');
     script.onload = resolve;
     script.onerror = reject;
     script.src = src;
     body.append(script);
    });
   }
   const main = document.querySelector('main');
   if (main) { main.tabIndex = -1; main.focus({preventScroll:true}); }
   if (url.hash) document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
   else if (back && history.state?.readerY) window.scrollTo(0,history.state.readerY);
  } catch (error) {
   if (!controller.signal.aborted) {
    if (back || mounting) location.replace(url);
    else location.assign(url);
   }
  } finally {
   if (pending===controller) {
    pending=null;
    mounting=false;
    window.cairnRestoring=false;
    if (queued) {
     const next = queued;
     queued = null;
     visit(next.url,next.back);
    }
   }
  }
 }
 window.addEventListener('click',event=>{
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const link = event.target.closest?.('a[href]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const mediaLink = link.matches('.row-title') && link.closest('.report-row')?.querySelector('.sample-play');
  const url = new URL(link.href);
  if (!eligible(url,mediaLink)) return;
  event.preventDefault();
  visit(url);
 });
 window.addEventListener('popstate',event=>{
  if (!pending && (!swapped || location.pathname===path)) return;
  event.stopImmediatePropagation();
  if (cairnPage.dirty?.()) location.reload();
  else visit(new URL(location.href),true);
 },true);
 return href=>{
  const url = new URL(href,location.href);
  if (eligible(url)) visit(url);
  else location.assign(url);
 };
})();
