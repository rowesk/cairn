// Enhance only Cairn file previews. Embedded documents control their own media.
// Leave native controls intact until the transport is ready.
function cairnPlayer(media) {
 if (!media || media.error || media.closest('.media-player')) return;
 const video = media.tagName === 'VIDEO';
 const speeds = [1, 1.25, 1.5, 2];
 const icons = {
  play: '<path fill="currentColor" stroke="none" d="M6 4.8a1.25 1.25 0 0 1 1.9-1.1l12 7.2a1.3 1.3 0 0 1 0 2.2l-12 7.2a1.25 1.25 0 0 1-1.9-1.1Z"/>',
  pause: '<rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none"/>',
  back: '<path d="M3.5 3.5v5h5M4 8a9.5 9.5 0 1 1-1.2 7"/>',
  ahead: '<path d="M20.5 3.5v5h-5M20 8a9.5 9.5 0 1 0 1.2 7"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  silent: '<path d="M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  route: '<path d="M5 17H3V4h18v13h-2M6 21l6-7 6 7Z"/>',
  pip: '<path d="M8 19H3V5h18v4"/><rect x="11" y="12" width="10" height="7" rx="1"/>'
 };
 function make(tag, cls) {
  const node = document.createElement(tag);
  node.className = cls;
  return node;
 }
 function draw(button, icon, label) {
  button.setAttribute('aria-label', label);
  button.title = label;
  const ten = icon === 'back' || icon === 'ahead';
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[icon]+
   (ten ? '<text x="12" y="16" text-anchor="middle" stroke="none" fill="currentColor" font-size="9" font-weight="700">10</text>' : '')+'</svg>';
 }
 function action(icon, label, fn) {
  const button = make('button','media-action');
  button.type = 'button';
  draw(button,icon,label);
  button.onclick = fn;
  return button;
 }
 function time(seconds) {
  if (!Number.isFinite(seconds)) return '–:––';
  const s = Math.floor(Math.max(0,seconds)), minutes = Math.floor(s/60);
  const two = n => String(n).padStart(2,'0');
  return (minutes >= 60 ? Math.floor(minutes/60)+':'+two(minutes%60) : minutes)+':'+two(s%60);
 }
 const player = make('div','media-player');
 const controls = make('div','media-controls');
 controls.setAttribute('role','group');
 controls.setAttribute('aria-label','Playback controls');
 const timeline = make('div','media-timeline');
 const elapsed = make('span','media-time'), duration = make('span','media-time');
 const seek = make('input','media-seek');
 seek.type = 'range';
 seek.min = '0';
 seek.step = '0.01';
 seek.setAttribute('aria-label','Playback position');
 timeline.append(elapsed,seek,duration);
 const transport = make('div','media-transport');
 const rates = make('div','media-rates');
 rates.setAttribute('role','group');
 rates.setAttribute('aria-label','Playback speed');
 const volume = make('div','media-volume');
 const output = make('div','media-output');
 const note = make('span','media-message');
 note.setAttribute('role','status');
 function toggle() {
  if (!media.paused) return media.pause();
  note.textContent = '';
  media.play().catch(error => {
   if (error.name !== 'AbortError') note.textContent = 'Playback unavailable. Try opening the original file.';
  });
 }
 const play = action('play','Play',toggle);
 play.classList.add('media-main');
 function move(to) {
  if (Number.isFinite(media.duration)) media.currentTime = Math.max(0, Math.min(to,media.duration));
 }
 const back = action('back','Back 10 seconds',()=>move(media.currentTime-10));
 const ahead = action('ahead','Forward 10 seconds',()=>move(media.currentTime+10));
 transport.append(back, play, ahead);
 function updateTime() {
  const ready = Number.isFinite(media.duration) && media.duration > 0;
  seek.disabled = back.disabled = ahead.disabled = !ready;
  seek.max = ready ? media.duration : 1;
  seek.value = media.currentTime;
  const percent = ready ? media.currentTime / media.duration * 100 : 0;
  player.style.setProperty('--played',percent+'%');
  elapsed.textContent = time(media.currentTime);
  duration.textContent = time(media.duration);
  seek.setAttribute('aria-valuetext',elapsed.textContent+' of '+duration.textContent);
 }
 seek.oninput = () => { move(seek.valueAsNumber); updateTime(); };
 seek.onkeydown = event => {
  if (!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  move(media.currentTime + (['ArrowRight','ArrowUp'].includes(event.key) ? 5 : -5));
 };
 for (const event of ['durationchange','loadedmetadata','timeupdate','seeked','ended']) media.addEventListener(event,updateTime);
 function state() {
  const paused = media.paused || media.ended;
  draw(play,paused?'play':'pause',paused?'Play':'Pause');
 }
 media.addEventListener('play',()=>{
  for (const other of document.querySelectorAll('.media-player :is(audio,video)')) {
   if (other!==media && !other.paused) other.pause();
  }
  state();
 });
 media.addEventListener('pause',state);
 media.addEventListener('ended',state);
 function markSpeed() {
  for (const b of rates.children) b.setAttribute('aria-pressed',String(Number(b.value)===media.playbackRate));
 }
 for (const speed of speeds) {
  const b = make('button','media-rate');
  b.type = 'button';
  b.value = speed;
  b.textContent = speed+'×';
  b.onclick = () => {
   media.defaultPlaybackRate = media.playbackRate = speed;
   markSpeed();
   try { sessionStorage.setItem('cairn.playbackRate', String(speed)); } catch {}
  };
  rates.append(b);
 }
 media.addEventListener('ratechange',markSpeed);
 const sound = action('sound','Mute',()=>{
  if (!media.volume) media.volume = 1;
  media.muted = !media.muted;
 });
 const level = make('input','media-level');
 level.type = 'range';
 level.min = 0;
 level.max = 1;
 level.step = 0.01;
 level.setAttribute('aria-label','Volume');
 level.oninput = () => {
  media.volume = level.valueAsNumber;
  media.muted = media.volume === 0;
 };
 function updateVolume() {
  level.value = media.muted ? 0 : media.volume;
  draw(sound,media.muted?'silent':'sound',media.muted?'Unmute':'Mute');
 }
 media.addEventListener('volumechange',updateVolume);
 updateVolume();
 volume.append(sound,level);
 if (typeof media.webkitShowPlaybackTargetPicker === 'function') {
  output.append(action('route','AirPlay',()=>media.webkitShowPlaybackTargetPicker()));
  output.lastElementChild.classList.add('media-route');
 }
 if (video) {
  media.addEventListener('click',()=>{ if (!media.controls) toggle(); });
  if ((document.pictureInPictureEnabled && media.requestPictureInPicture) || media.webkitSetPresentationMode) {
   output.append(action('pip','Picture in picture',async()=>{
    try {
     if (document.pictureInPictureElement===media) await document.exitPictureInPicture();
     else if (document.pictureInPictureEnabled && media.requestPictureInPicture) await media.requestPictureInPicture();
     else media.webkitSetPresentationMode(media.webkitPresentationMode==='picture-in-picture'?'inline':'picture-in-picture');
    } catch { note.textContent='Picture in picture is unavailable.'; }
   }));
   output.lastElementChild.classList.add('media-pip');
  }
  if (document.fullscreenEnabled || media.webkitEnterFullscreen) {
   output.append(action('expand','Full screen',async()=>{
    try {
     if (document.fullscreenEnabled) await media.requestFullscreen();
     else media.webkitEnterFullscreen();
    } catch { note.textContent='Full screen is unavailable.'; }
   }));
   media.addEventListener('fullscreenchange',()=>{ media.controls=document.fullscreenElement===media; });
  }
 }
 controls.append(timeline,transport,rates,volume,output,note);
 media.before(player);
 player.append(media,controls);
 media.controls = false;
 try {
  const saved = Number(sessionStorage.getItem('cairn.playbackRate'));
  if (speeds.includes(saved)) media.playbackRate = media.defaultPlaybackRate = saved;
 } catch {}
 updateTime();
 markSpeed();
 media.addEventListener('error',()=>{
  if (player.closest('#sample-player')) {
   cairnDock.fold(false);
   note.textContent='This file cannot play in this browser.';
  }
  else player.hidden = true;
 });
}
