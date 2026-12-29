// One media node per listening session. Moving a playing element to another
// parent can interrupt playback in WebKit, so only its layout changes.
window.cairnDock ??= (() => {
 let current;
 const session = navigator.mediaSession;
 function systemControls(media, title) {
  const seek = time => {
   if (Number.isFinite(media.duration)) media.currentTime = Math.max(0, Math.min(time, media.duration));
  };
  const actions = {
   play: () => media.play().catch(()=>{}), pause: () => media.pause(),
   seekbackward: e => seek(media.currentTime - (e.seekOffset || 10)),
   seekforward: e => seek(media.currentTime + (e.seekOffset || 10)),
   seekto: e => seek(e.seekTime)
  };
  if (document.pictureInPictureEnabled && media.requestPictureInPicture) actions.enterpictureinpicture = () => media.requestPictureInPicture().catch(()=>{});
  let active = false;
  function activate() {
   if (current?.media !== media) return;
   active = true;
   try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
   if (!session) return;
   if (window.MediaMetadata) session.metadata = new MediaMetadata({title, artist:'Cairn'});
   for (const [name,fn] of Object.entries(actions)) {
    try { session.setActionHandler(name,fn); } catch {}
   }
  }
  function sync() {
   if (!active || current?.media !== media || !session) return;
   session.playbackState = media.paused ? 'paused' : 'playing';
   if (Number.isFinite(media.duration) && media.duration > 0) {
    session.setPositionState?.({duration:media.duration, position:Math.min(media.duration,media.currentTime), playbackRate:media.playbackRate});
   }
  }
  media.addEventListener('play',activate);
  for (const event of ['play','pause','seeked','ratechange','durationchange']) media.addEventListener(event,sync);
  return () => {
   if (!active) return;
   try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {}
   if (!session) return;
   session.metadata = null;
   session.playbackState = 'none';
   session.setPositionState?.();
   for (const name in actions) {
    try { session.setActionHandler(name,null); } catch {}
   }
  };
 }
 function reflect() {
  for (const control of document.querySelectorAll('.sample-play[data-source]')) {
   const on = current?.media.src === control.dataset.source && !current.media.paused;
   control.setAttribute('aria-pressed',String(on));
   control.setAttribute('aria-label',(on?'Pause ':'Play ')+control.closest('.report-row').dataset.title);
   control.querySelector('path').setAttribute('d',on?'M6 4h4v16H6zM14 4h4v16h-4z':'M7 4v16l13-8Z');
  }
  const opener = document.querySelector('.file-play');
  if (opener) opener.textContent = current?.media.src === opener.dataset.source ? 'Show player' : 'Play '+opener.dataset.kind;
 }
 function fold(small) {
  if (!current) return;
  const {dock,collapse} = current;
  dock.classList.toggle('mini',small);
  collapse.setAttribute('aria-label',small?'Expand player':'Minimise player');
  collapse.setAttribute('aria-expanded',String(!small));
 }
 function close() {
  if (!current) return;
  const {media,dock,release,resize} = current;
  current = null;
  resize.disconnect();
  document.documentElement.style.removeProperty('--player-space');
  media.pause();
  release();
  dock.remove();
  media.removeAttribute('src');
  media.load();
  reflect();
 }
 function open(source, autoplay) {
  if (current?.media.src === new URL(source.getAttribute('src'),location.href).href) {
   fold(false);
   if (autoplay && current.media.paused) current.dock.querySelector('.media-main').click();
   return;
  }
  close();
  const media = document.importNode(source,true);
  const title = media.getAttribute('aria-label');
  const kind = media.localName;
  const dock = document.createElement('section');
  dock.id = 'sample-player';
  dock.setAttribute('aria-label','Media player');
  dock.innerHTML = '<button class="dock-title" type="button"><span></span></button><button type="button" class="media-action fold"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><button type="button" class="media-action dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>';
  const [label,collapse,dismiss] = dock.children;
  label.firstElementChild.textContent = label.title = title;
  label.onclick = collapse.onclick = () => fold(!dock.classList.contains('mini'));
  dismiss.setAttribute('aria-label','Close '+kind+' player');
  dismiss.onclick = () => {
   close();
   document.querySelector('.file-play')?.focus({preventScroll:true});
  };
  dock.append(media);
  cairnPlayer(media);
  const resize = new ResizeObserver(()=>{
   if (current?.dock === dock) document.documentElement.style.setProperty('--player-space',dock.offsetHeight+'px');
  });
  current = {media,dock,collapse,resize,release:systemControls(media,title)};
  fold(false);
  for (const event of ['play','pause','ended']) media.addEventListener(event,reflect);
  document.body.append(dock);
  resize.observe(dock);
  reflect();
  if (autoplay) dock.querySelector('.media-main').click();
 }
 function row(button,source) {
  // Template contents live in an inert document with no URL base.
  const url = new URL(source.getAttribute('src'),location.href).href;
  button.dataset.source = url;
  button.hidden = false;
  button.onclick = () => {
   if (current?.media.src === url) current.dock.querySelector('.media-main').click();
   else open(source,true);
  };
 }
 function file(source) {
  if (!source) return;
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'button file-play';
  opener.dataset.source = source.src;
  opener.dataset.kind = source.localName;
  opener.onclick = () => {
   if (current?.media.src === source.src) {
    fold(false);
    current.dock.querySelector('.media-main').focus();
   } else open(source,true);
  };
  source.nextElementSibling.querySelector('.file-download').before(opener);
  source.remove();
  if (!current || current.media.src === source.src) open(source,false);
  reflect();
 }
 return {file,row,reflect,fold};
})();
