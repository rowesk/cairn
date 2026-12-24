'use strict';
const $=selector=>document.querySelector(selector);
const field=$('.field'),play=$('.play'),sky=$('.sky'),statusText=$('#status');
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const random=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
const rng=random(8),table=Float32Array.from({length:65536},()=>rng()-.5);
const hash=(x,y)=>table[(x+257*y)&65535];
const mix=(a,b,t)=>a+(b-a)*t;
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y);
 x-=i;y-=j;x*=x*(3-2*x);y*=y*(3-2*y);
 return mix(mix(hash(i,j),hash(i+1,j),x),mix(hash(i,j+1),hash(i+1,j+1),x),y);
}
function ellipse(ctx,x,y,w,h,color,angle=0){
 ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,w,h,angle,0,2*Math.PI);ctx.fill();
}
function shade(ctx,x,y,w,h,color){
 ctx.save();ctx.translate(x,y);ctx.scale(w,h);
 const g=ctx.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,'transparent');
 ellipse(ctx,0,0,1,1,g);ctx.restore()
}
// A succession of ridgelines, each washed out towards the lake.
function landscape(){
 const W=sky.clientWidth,H=sky.clientHeight,mobile=W<=640;
 const scale=Math.min(1.6,1750/W);
 sky.width=Math.round(W*scale);sky.height=Math.round(H*scale);
 const c=sky.getContext('2d',{willReadFrequently:true}),r=random(19);
 c.scale(scale,scale);
 const box=field.getBoundingClientRect();
 const horizon=box.top-sky.getBoundingClientRect().top+box.height*.848;
 const amplitude=mobile?132:Math.min(H*.315,W*.245);
 const ridges=[
 [ .26,.31,.18,.22,.12,.21,.35,.25,.43,.36,.57,.84,.68,.88,1.03],
 [ .18,.13,.19,.11,.14,.15,.23,.24,.2,.32,.48,.42,.65,.58,.91],
 [ .04,.09,.11,.08,.13,.06,.08,.18,.14,.28,.25,.38,.45,.62,.54],
 [ .08,.06,.025,.014,.02,.02,.03,.06,.12,.10,.2,.16,.32,.38,.44]
 ];
 if(mobile)ridges.forEach(line=>{for(let i=0;i<6;i++)line[i]+=(6-i)*.063});
 const colors=['#aec5d2','#89aabb','#668b9f','#52788b'];
 ridges.forEach((line,k)=>{
  const path=new Path2D();path.moveTo(-1,horizon);
  for(let i=0;i<=sky.width+1;i++){
   const x=i/scale,u=x/W*13.999,j=Math.min(13,u|0);
   const t=x*1200/W;
   let height=mix(line[j],line[j+1],u-j);
   for(let m=0;m<6;m++)height+=(.14/Math.pow(1.8,m))*noise(t*Math.pow(2,m)/65,k*43+m);
   path.lineTo(x,horizon-amplitude*Math.max(0,height))
  }
  path.lineTo(W+2,horizon+1);path.closePath();
  c.save();c.clip(path);const wash=c.createLinearGradient(0,horizon-amplitude,0,horizon);
  wash.addColorStop(0,colors[k]);wash.addColorStop(.95-k*.07,colors[k]+'a0');wash.addColorStop(1,colors[k]+'05');
  c.globalAlpha=.40+k*.043;c.fillStyle=wash;c.fillRect(0,0,W,H);
  for(let j=0;j<3600;j++){
   const x=r()*W,y=horizon-r()*amplitude;
   ellipse(c,x,y,r()*28+1,r()*2+.3,r()>.5?'#ffffff10':'#2f4f6108',-.3)
  }
  c.restore();
 });
 const water=c.createLinearGradient(0,horizon,0,H);water.addColorStop(0,'#98bcca40');water.addColorStop(1,'#e3edf1ad');
 c.fillStyle=water;c.fillRect(0,horizon,W,H-horizon);
 for(let i=0;i<1090;i++){
  const y=r();ellipse(c,r()*W,horizon+y*y*(H-horizon),r()*W*.036,.1+r()*.7,r()>.25?'#ffffff44':'#54788d15')
 }
 if(!mobile){
  // A few swifts above the far ridge.
  c.save();c.translate(W*.91,horizon-amplitude*.97);c.scale(W/1200,W/1200);
  for(const [x,y,z] of [[-18,4,.8],[13,-15,.55],[23,12,.41]]){
   c.save();c.translate(x,y);c.rotate(-.22);c.scale(z,z);c.fillStyle='#536f82a0';
   c.fill(new Path2D('M-14 -5Q-4 -4 0 1Q5 -4 14 -3Q4 -2 0 5Q-4 -1 -14 -5'));c.restore()
  }
  c.restore();
  const mist=c.createLinearGradient(0,0,W*.72,0);
  mist.addColorStop(0,'#f2f6f857');mist.addColorStop(.39,'#f4f7f8b0');mist.addColorStop(1,'#f1f6f800');
  c.fillStyle=mist;c.fillRect(0,0,W,H);
 }
 const img=c.getImageData(0,0,sky.width,sky.height),data=img.data;
 for(let i=0;i<data.length;i+=4){
  const grain=(r()+r()-1)*9;
  if(data[i+3]>0){for(let k=0;k<3;k++)data[i+k]+=grain}
  else{data[i]=data[i+1]=data[i+2]=grain>0?255:20;data[i+3]=Math.abs(grain)*.85}
 }
 c.putImageData(img,0,0)
}

// Hand-drawn profiles, bottom first. Starting centres and angles come from a settled stack.
const stones=[
 {name:'Blue granite',w:318,h:102,start:285.81821,cy:363.6139,tilt:-0.00197,tint:[88,111,126],path:'M1 66 C3 43 36 33 73 20 Q124 -1 165 2 C214 0 270 14 297 38 Q327 64 309 82 C286 100 226 102 164 100 Q58 103 20 88 Q-1 80 1 66Z'},
 {name:'Sandstone',w:242,h:72,start:299.44141,cy:278.16563,tilt:0.01447,tint:[201,177,145],path:'M1 34 Q4 13 43 10 C89 6 140 -1 177 2 Q221 4 237 25 C249 44 222 58 180 65 Q126 76 62 68 C26 66 -1 53 1 34Z'},
 {name:'Slate',w:204,h:81,start:283.35666,cy:206.65438,tilt:-0.0911,tint:[57,75,87],path:'M1 47 C7 20 49 6 83 3 C126 -3 167 14 185 27 C209 42 210 59 187 68 Q160 82 119 79 C68 79 41 77 21 69 Q-1 61 1 47Z'},
 {name:'Sea green pebble',w:145,h:57,start:287.43825,cy:139.12848,tilt:-0.00334,tint:[139,159,154],path:'M2 32 C8 15 54 2 87 1 Q124 0 140 18 C153 34 127 51 93 55 C67 58 32 55 12 48 Q-1 42 2 32Z'},
 {name:'Golden pebble',w:87,h:49,start:286.40335,cy:88.01883,tilt:-0.1463,tint:[202,150,94],path:'M1 28 C6 9 29 -2 48 2 Q80 7 86 28 C88 44 62 48 42 48 C13 48 -1 41 1 28Z'}
];
// Positions here are in the illustration's 580 by 468 coordinate system.
// Planck integrates in metres and seconds. A time step is independent of paint rate.
const floor=414, unit=420, dt=1/180;
const {Vec2,World,Polygon,Box,MouseJoint,Settings}=planck;
const metres=(x,y)=>new Vec2(x/unit,y/unit);
Settings.maxPolygonVertices=32;
Settings.linearSlop=.0007;
Settings.velocityThreshold=.45;
Settings.timeToSleep=.8;
Settings.linearSleepTolerance=.004;
Settings.angularSleepTolerance=.018;

// Sample the same Bezier outline used to paint the stone. Planck takes its
// convex hull and calculates the centre of mass and inertia from the polygon.
function outline(s){
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');
 path.setAttribute('d',s.path);
 const length=path.getTotalLength();
 return Array.from({length:32},(_,i)=>{
  const p=path.getPointAtLength(i*length/32);
  return metres(p.x-s.w/2,p.y-s.h/2)
 })
}
let world,terrain;
function setup(){
 world=new World(new Vec2(0,9.81));
 terrain=world.createBody();
 // Let a stone land on the shore, or lean against the edge of the play area.
 for(const [x,y,w,h] of [[290,floor+16,660,32],[-16,200,32,500],[596,200,32,500],[290,-16,660,32]]){
  terrain.createFixture(new Box(w/2/unit,h/2/unit,metres(x,y),0),{friction:y>floor ? .84 : 0,restitution:.06});
 }
 for(const s of stones){
  s.body=world.createDynamicBody({
   position:metres(s.start,s.cy),angle:s.tilt||0,
   angularDamping:.12, linearDamping:.015, bullet:true, userData:s
  });
  s.fixture=s.body.createFixture(new Polygon(s.points),{
   // Approximate the unseen depth as 1.35 times the short axis.
   // Mean thickness through an ellipsoid is 2/3 of its full depth.
   // kg/m³ × metres gives Planck the mass per square metre of silhouette.
   density:2650*(2/3)*1.35*s.h/unit, friction:.64, restitution:.12
  })
 }
}
function advance(){world.step(dt,18,8)}

function mineral(s,index){
 const canvas=document.createElement('canvas'),d=3,r=random(556+index),{w,h}=s;
 canvas.width=w*d;canvas.height=h*d;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.scale(d,d);
 const path=new Path2D(s.path);ctx.fill(path);
 const image=ctx.getImageData(0,0,w*d,h*d),pixels=image.data;
 const top=[],bottom=[];
 for(let ix=0;ix<w*d;ix++)for(let iy=0;iy<h*d;iy++){
  if(pixels[(iy*w*d+ix)*4+3]>64){top[ix]??=iy;bottom[ix]=iy}
 }
 for(let ix=0;ix<w*d;ix++)for(let iy=top[ix];iy<=bottom[ix];iy++){
  const offset=(iy*w*d+ix)*4,x=ix/d,y=iy/d,u=x/w,v=(iy-top[ix])/(bottom[ix]-top[ix]+1);
  const a=x+100*index,b=y+.06*x;
  const broad=noise(a/37,b/25),warp=noise(a/11,b/12),grain=noise(a/1.7,b/1.5);
  const layer=y+u*(index===1?15:-14)+broad*9+warp*2+grain*.42;
  const bands=noise(a/58,layer/2.1)*9+noise(a/14,layer/.83)*6;
  const flecks=29*grain+19*noise(a/.6,b/.6)+(r()+r()+r()-1.5)*24;
  const dark=clamp((v-.51+u*.16+broad*.135+warp*.088)*2.4,0,1);
  let light=29-48*u+14*Math.cos(3.1*v)-42*dark-11*Math.pow(v,4)
      +15*Math.exp(-18*v)+broad*32+warp*19+bands+flecks;
  light+=11*Math.sin(Math.PI*u)-22*Math.pow(Math.abs(u-.5)*2,5);
  if(index===2||index===0){
   const fault=layer-h*(index===2?.24:.36)-x*(index===2?.02:.19)+Math.sin(x/28)*4;
   light+=Math.max(0,1-Math.abs(fault)/(1.4+2*warp))*(index===2?121:49);
   light+=Math.max(0,1-Math.abs(fault-3-3*broad)/.63)*36;
  }
  if(index===3)light+=Math.max(0,1-Math.abs(x-y*.72-74+warp*5)/2.5)*53;
  if(index===1)light+=noise(a/49,layer/1.3)*13;
  for(let k=0;k<3;k++)pixels[offset+k]=s.tint[k]+light*(k===0?1.05:k===1?.97:.88)+dark*k*3;
 }
 ctx.putImageData(image,0,0);
 ctx.clip(path);
 for(let i=0;i<w*h*.14;i++){
  const x=r()*w,y=r()*h,size=.12+Math.pow(r(),6)*1.23;
  ellipse(ctx,x,y,size,size*(.36+r()*.6),r()<.54?'rgba(253,249,229,'+r()*.63+')':'rgba(15,27,28,'+r()*.55+')',r()*3)
 }
 s.ctx=ctx;s.texture=document.createElement('canvas');
 s.texture.width=canvas.width;s.texture.height=canvas.height;
 s.texture.getContext('2d').drawImage(canvas,0,0);
 return canvas
}
const ground=$('#ground').getContext('2d');
ground.scale(2,2);
function drawGround(){
 const c=ground,r=random(221);
 c.clearRect(0,0,580,468);
 shade(c,288,418,274,31,'#47677d4d');
 for(let i=0;i<1200;i++){
  const x=(r()+r()-1)*277;
  const y=(r()+r()-1)*(30-Math.abs(x)*.05);
  ellipse(c,290+x,419+y,r()*3,.2+r()*.85,r()>.55?'#f9faf6ab':'#29425330',-.1)
 }
 for(const [x,y,w,h] of [[105,416,13,6],[92,422,6,3],[460,425,9,4],[482,417,4,2],[151,435,6,2.5],[421,436,4,2]]){
  shade(c,x,y+1,1.7*w,h,'#192d3f60');
  const g=c.createLinearGradient(x,y-h*2,x,y+1);g.addColorStop(0,'#adbbc0');g.addColorStop(1,'#475661');
  ellipse(c,x,y-h*.67,w,h,g,-.08)
 }
}
// Keep the texture static. Shade the actual points of contact in each stone's
// rotating local coordinate system, and cache the shore between frames.
const shore=document.createElement('canvas');
shore.width=1160;shore.height=936;
drawGround();
shore.getContext('2d').drawImage(ground.canvas,0,0);
function render(){
 ground.clearRect(0,0,580,468);
 ground.drawImage(shore,0,0,580,468);
 for(const s of stones){
  const b=s.body, p=b.getPosition(), angle=b.getAngle();
  const x=p.x*unit, y=p.y*unit;
  s.el.style.transform='translate('+(100*x/s.w-50)+'%,'+(100*y/s.h-50)+'%) rotate('+angle+'rad)';
  const sin=Math.sin(angle),cos=Math.cos(angle);
  let bottom=-Infinity,lo=Infinity,hi=-Infinity;
  for(const v of s.points){
   bottom=Math.max(bottom,y+(sin*v.x+cos*v.y)*unit);
   const u=x+(cos*v.x-sin*v.y)*unit;
   lo=Math.min(lo,u);hi=Math.max(hi,u)
  }
  const strength=clamp(1-(floor-bottom)/125,0,1);
  if(strength){
   shade(ground,(lo+hi)/2,floor,(hi-lo)*.55,14,'rgba(16,31,41,'+strength*.46+')');
   // The darkest part of the shadow follows the foot of a tilted stone.
   let left=hi,right=lo;
   for(const v of s.points){
    if(y+(sin*v.x+cos*v.y)*unit<bottom-9)continue;
    const u=x+(cos*v.x-sin*v.y)*unit;
    left=Math.min(left,u);right=Math.max(right,u)
   }
   shade(ground,(left+right)/2,floor,(right-left)*.69+18,7,'rgba(13,26,38,'+strength*strength*.76+')')
  }
  const shadows=[];
  for(let edge=b.getContactList();edge;edge=edge.next){
   if(edge.other===terrain||!edge.contact.isTouching()||edge.other.getWorldCenter().y>b.getWorldCenter().y)continue;
   const m=edge.contact.getWorldManifold(null);
   if(!m||!m.pointCount)continue;
   const a=b.getLocalPoint(m.points[0]),z=b.getLocalPoint(m.points[m.pointCount-1]);
   shadows.push([Math.round((a.x+z.x)*unit/2+s.w/2),Math.round((a.y+z.y)*unit/2+s.h/2),
    Math.min(edge.other.getUserData().w*.54,s.w*.48)])
  }
  const key=shadows.join('|');
  if(key!==s.shadow){
   s.shadow=key;s.ctx.drawImage(s.texture,0,0,s.w,s.h);
   for(const [cx,cy,w] of shadows)shade(s.ctx,cx+3,cy,w,s.h*.32,'#0a1923b0')
  }
 }
}

let grip=null,frame=0,previous=0,elapsed=0;
function pick(s,point,pointer,kind){
 if(grip)release();
 const b=s.body,m=b.getMass();
 b.setAwake(true);
 // The grip transmits force at the selected point. A heavy stone takes
 // more effort to accelerate. Keep collisions enabled even while lifting.
 const joint=world.createJoint(new MouseJoint({
  bodyA:terrain,bodyB:b,collideConnected:true,target:point,
  frequencyHz:11/(1+m/150),dampingRatio:.93,maxForce:9.81*(4*m+42)
 }));
 grip={s,joint,point,pointer,angle:b.getAngle()};
 $('.turn').textContent=pointer==null?'Q and E to turn':kind==='touch'?'Twist with two fingers':'Scroll to turn';
 field.classList.add('holding');play.classList.add('used');s.el.classList.add('lift');s.el.setAttribute('aria-pressed','true');
 statusText.textContent=s.name+' picked up.';start()
}
function tick(){
 if(grip){
  const {s,joint,point,angle}=grip,b=s.body;
  // Limit spring extension so a blocked stone cannot store a huge launch impulse.
  const anchor=joint.getAnchorB(),dx=point.x-anchor.x,dy=point.y-anchor.y;
  const fraction=Math.min(1,.095/Math.max(1e-6,Math.hypot(dx,dy)));
  joint.setTarget(new Vec2(anchor.x+dx*fraction,anchor.y+dy*fraction));
  // An imperfect pinch resists twisting while held. Let go and there is
  // no preferred angle, only contacts, gravity and the stone's momentum.
  const error=Math.atan2(Math.sin(angle-b.getAngle()),Math.cos(angle-b.getAngle()));
  const torque=b.getInertia()*(225*error-26*b.getAngularVelocity());
  const limit=b.getMass()*9.81*s.w/unit*.55;
  b.applyTorque(clamp(torque,-limit,limit))
 }
 // A little rolling resistance at contacts dissipates rocking without
 // damping a flying stone or pulling a resting one towards any angle.
 for(const s of stones){
  const b=s.body;
  if(!b.isAwake()||s===grip?.s)continue;
  for(let edge=b.getContactList();edge;edge=edge.next){
   if(!edge.contact.isTouching())continue;
   const w=b.getAngularVelocity();
   b.applyTorque(-b.getInertia()*clamp(1.45*w,-1.8,1.8),false);
   break
  }
 }
 advance()
}
function simulate(){
 const now=performance.now();
 elapsed+=clamp((now-previous)/1000,0,.06);previous=now;
 while(elapsed>=dt){tick();elapsed-=dt}
}
function animate(){
 frame=0;
 simulate();render();
 if(grip||stones.some(s=>s.body.isAwake()))frame=requestAnimationFrame(animate)
}
function start(){
 if(!frame){previous=performance.now();elapsed=0;frame=requestAnimationFrame(animate)}
}
function release(){
 if(!grip)return;
 simulate();
 const {s,joint,pointer,twist}=grip;
 grip=null;
 world.destroyJoint(joint);
 for(const id of [pointer,twist?.id]){
  if(id!=null&&s.el.hasPointerCapture(id))s.el.releasePointerCapture(id)
 }
 field.classList.remove('holding');
 s.el.classList.remove('lift');s.el.setAttribute('aria-pressed','false');
 statusText.textContent=s.name+' released.';start()
}
function reset(){
 release();cancelAnimationFrame(frame);frame=0;
 setup();
 // The starting poses are a settled result of the same simulation. No
 // welds or fixed stones. Establish the contacts before the first paint.
 for(let i=0;i<4;i++)advance();
 play.classList.remove('used');render();start();
 statusText.textContent='The five stones are back in place.'
}
function pointerPoint(e){
 const r=field.getBoundingClientRect();
 return metres(clamp((e.clientX-r.left)*580/r.width,0,580),clamp((e.clientY-r.top)*468/r.height,0,floor))
}
for(const [i,s] of stones.entries()){
 const el=document.createElement('button');s.el=el;
 el.type='button';el.className='stone';el.setAttribute('aria-label',s.name);
 el.setAttribute('aria-describedby','instructions');el.setAttribute('aria-pressed','false');
 el.style.width=s.w/580*100+'%';el.style.height=s.h/468*100+'%';
 el.append(mineral(s,i));field.append(el);
 s.points=outline(s);
 el.addEventListener('pointerdown',e=>{
  if(e.button!==0||grip?.pointer!=null)return;
  e.preventDefault();el.setPointerCapture(e.pointerId);
  pick(s,pointerPoint(e),e.pointerId,e.pointerType)
 });
 el.addEventListener('pointermove',e=>{
  if(!grip||grip.s!==s)return;
  if(grip.pointer===e.pointerId){
   simulate();grip.point=pointerPoint(e)
  }else if(grip.twist?.id===e.pointerId)grip.twist.point=pointerPoint(e);
  else return;
  if(grip.twist){
   const t=grip.twist;
   grip.angle=t.start+Math.atan2(t.point.y-grip.point.y,t.point.x-grip.point.x)
  }
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
  el.addEventListener(event,e=>{
   if(grip?.pointer===e.pointerId)release();
   else if(grip?.twist?.id===e.pointerId)grip.twist=null
  })
 }
 el.addEventListener('click',e=>{
  if(e.detail!==0||grip?.pointer!=null)return;
  if(grip?.s===s)release();
  else pick(s,s.body.getWorldCenter().clone(),null)
 });
 el.addEventListener('keydown',e=>{
  if(grip?.pointer!=null||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','q','e'].includes(e.key))return;
  e.preventDefault();if(grip?.s!==s)pick(s,s.body.getWorldCenter().clone(),null);
  const n=(e.shiftKey?28:9)/unit;
  grip.point.x=clamp(grip.point.x+n*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),0,580/unit);
  grip.point.y=clamp(grip.point.y+n*((e.key==='ArrowDown')-(e.key==='ArrowUp')),0,floor/unit);
  grip.angle+=.09*((e.key==='e')-(e.key==='q'))
 });
 el.addEventListener('blur',()=>{if(grip?.s===s&&grip.pointer==null)release()})
}
// Turn a stone with a second fingertip or a mouse wheel while holding it.
field.addEventListener('pointerdown',e=>{
 if(!grip||grip.pointer==null||grip.pointer===e.pointerId||grip.twist||e.pointerType!=='touch')return;
 e.preventDefault();grip.s.el.setPointerCapture(e.pointerId);
 const point=pointerPoint(e);
 grip.twist={point,id:e.pointerId,start:grip.angle-Math.atan2(point.y-grip.point.y,point.x-grip.point.x)}
});
field.addEventListener('wheel',e=>{
 if(!grip||e.ctrlKey)return;
 e.preventDefault();grip.angle+=clamp(e.deltaY*(e.deltaMode ? .05 : .0025),-.28,.28)
},{passive:false});
document.addEventListener('keydown',e=>{if(e.key==='Escape')reset()});
window.addEventListener('blur',release);
document.addEventListener('visibilitychange',()=>{if(document.hidden)release()});
$('.restore').addEventListener('click',reset);
reset();landscape();
let lastSize=sky.clientWidth+'x'+sky.clientHeight;
new ResizeObserver(()=>{
 const size=sky.clientWidth+'x'+sky.clientHeight;
 if(size!==lastSize){lastSize=size;landscape()}
}).observe($('.home'));
