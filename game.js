(() => {
'use strict';
const $=id=>document.getElementById(id), body=document.body, screen=$('screen'), T=window.THREE;
const {sin,cos,hypot,atan2,min,max,abs,PI,random}=Math, clamp=(x,a,b)=>max(a,min(x,b)), dist=(a,b)=>hypot(a.x-b.x,a.z-b.z);
let renderer;
try {renderer=new T.WebGLRenderer({canvas:screen,antialias:true,alpha:false,powerPreference:'high-performance'});} catch(e){$('ready').textContent='请开启 WebGL 或更换浏览器';$('start').querySelector('span').textContent='无法加载 3D';return;}
renderer.autoClear=false;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.07,480),overlay=new T.Scene(),viewCam=new T.PerspectiveCamera(62,1,.01,8);
const world=buildWorld(scene),walls=world.obstacles,view=makeViewModel(),light=new T.DirectionalLight(0xffe2ac,2.3);
light.position.set(-3,7,2);overlay.add(light,new T.HemisphereLight(0xc8edff,0x99aabd,2.1),viewCam);viewCam.add(view.root);
let state='menu',touch=matchMedia('(pointer:coarse)').matches,quality=1,sensitivity=1,sound=true,audio,aspect,clock=0,elapsed=0,remaining=12,kills=0;
try{const options=JSON.parse(localStorage.tidefall||'{}');sound=options.sound!==false;quality=clamp(+options.quality||1,.6,1.5);sensitivity=clamp(+options.sensitivity||1,.3,2.5);}catch{}
function save(){try{localStorage.tidefall=JSON.stringify({sound,quality,sensitivity});}catch{} $('audio').classList.toggle('off',!sound);}
save();
function resize(){aspect=innerWidth/innerHeight;camera.aspect=viewCam.aspect=aspect;viewCam.updateProjectionMatrix();camera.updateProjectionMatrix();renderer.setPixelRatio(min(devicePixelRatio,quality*(touch?1.25:1.45),Math.sqrt(3000000/(innerWidth*innerHeight))));renderer.setSize(innerWidth,innerHeight,false);body.classList.toggle('touch',touch);}
addEventListener('resize',resize);resize();
function wake(){try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume();}catch{}}
function note(start,end,duration,volume=.045,type='sine',delay=0){if(!sound||!audio)return;const tone=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime+delay;tone.type=type;tone.frequency.setValueAtTime(start,t);tone.frequency.exponentialRampToValueAtTime(end,t+duration);gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);tone.connect(gain).connect(audio.destination);tone.start(t);tone.stop(t+duration);}
function chime(){note(480,650,.13);note(720,1100,.19,.06,'sine',.09);}
const keys=new Set(), fingers=new Map(),stick=$('stick'),stickDot=stick.firstElementChild;
let mx=0,mz=0,firing=false,queued=false,zoom=false,drag=false,held=false;
const player={x:0,z:52}, ring={x:0,z:0,r:85},bots=[],pickups=[],effects=[];
const disk=new T.CircleGeometry(.58,12),shade=new T.MeshBasicMaterial({color:0x071b29,transparent:true,opacity:.38,depthWrite:false});
for(let i=0;i<11;i++){
 const model=makeBot(i),shadow=new T.Mesh(disk,shade);shadow.rotation.x=-PI/2;shadow.position.y=.05;shadow.scale.y=.72;model.root.add(shadow);scene.add(model.root);model.root.visible=false;bots.push({id:i,model});
}
const actors=[player,...bots];
const boxGeo=new T.BoxGeometry(),med=new T.MeshBasicMaterial({color:0x20bf98}),white=new T.MeshBasicMaterial({color:0xffffff});
function block(parent,material,x,y,z,w,h,d){const mesh=new T.Mesh(boxGeo,material);mesh.scale.set(w,h,d);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
for(const [x,z] of [[3,40],[-3,15],[20,13],[-35,15],[1,-27],[42,-33],[-41,-32],[4,2]]){
 const root=new T.Group();block(root,med,0,0,0,1,.72,.54);block(root,white,0,0,0,.13,.51,.57);block(root,white,0,0,0,.5,.13,.57);scene.add(root);root.visible=false;pickups.push({x,z,root});
}
// The luminous tide shares its exact boundary with damage checks and the map.
const storm=new T.Mesh(new T.CylinderGeometry(1,1,48,128,1,true),new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,uniforms:{tick:{value:0}},vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 v;uniform float tick;void main(){float p=pow(max(0.,cos(50.*v.y-2.*tick+sin(v.x*151.))),28.);gl_FragColor=vec4(.10,.76,1.,(.25+.33*p+.34*exp(-v.y*60.))*(1.-v.y));}`}));storm.visible=false;scene.add(storm);
for(let i=0;i<17;i++){
 const line=new T.Mesh(boxGeo,new T.MeshBasicMaterial({transparent:true,depthWrite:false}));line.visible=false;scene.add(line);effects.push(line);
}
let effectIndex=0;
function trace(x,y,z,X,Y,Z,enemy){const line=effects[effectIndex++%effects.length];line.position.set((x+X)/2,(y+Y)/2,(z+Z)/2);line.scale.set(.035,.035,hypot(X-x,Y-y,Z-z));line.lookAt(X,Y,Z);line.visible=true;line.material.color.set(enemy?0xff9c44:0x74ffff);line.material.opacity=.88;}
for(const o of walls){o.l=o.x-o.w*.5;o.r=o.x+o.w*.5;o.t=o.z-o.d*.5;o.b=o.z+o.d*.5;}
function pass(x,z,r=.45){if(x*x+z*z>84*84)return false;for(const o of walls)if(x>o.l-r&&x<o.r+r&&z>o.t-r&&z<o.b+r)return false;return true;}
function move(a,dx,dz){const x=a.x,z=a.z;if(pass(x+dx,z))a.x+=dx;if(pass(a.x,z+dz))a.z+=dz;return hypot(x-a.x,z-a.z);}
// Slab intersection, shared by visibility tests and the player pulse.
function wallHit(x,y,z,dx,dy,dz,limit){const ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9);
 for(const o of walls){const a=(o.l-x)*ix,b=(o.r-x)*ix,c=(o.t-z)*iz,d=(o.b-z)*iz,e=-y*iy,f=(o.h-y)*iy;const near=max(0,min(a,b),min(c,d),min(e,f));if(near<limit&&near<=min(max(a,b),max(c,d),max(e,f)))limit=near;}return limit;}
function clear(a,b){return wallHit(a.x,1.46,a.z,b.x-a.x,(b.y||0)*.65,b.z-a.z,1)>=1;}
// A shared breadth-first distance field routes agents around buildings into the next circle.
const N=169, free=new Uint8Array(N*N),cost=new Int32Array(N*N),queue=new Int32Array(N*N),cell=(x,z)=>Math.round(x)+84+(Math.round(z)+84)*N;
for(let z=-84;z<=84;z++)for(let x=-84;x<=84;x++)free[cell(x,z)]=pass(x,z,.68)?1:0;
function flood(){cost.fill(99999);let head=0,tail=1;queue[0]=cell(ring.x,ring.z);cost[queue[0]]=0;while(head<tail){const n=queue[head++];for(const j of [n+1,n-1,n-N,n+N])if(free[j]&&cost[j]===99999){queue[tail++]=j;cost[j]=cost[n]+1;}}}
function route(b){let best=Infinity,tx=ring.x,tz=ring.z;for(let z=Math.round(b.z)-2;z<=Math.round(b.z)+2;z++)for(let x=Math.round(b.x)-2;x<=Math.round(b.x)+2;x++){const n=cell(x,z),v=cost[n]+.1*hypot(x-b.x,z-b.z);if(free[n]&&v<best&&pass((x+b.x)/2,(z+b.z)/2,.5)){best=v;tx=x;tz=z;}}return atan2(tx-b.x,tz-b.z);}
let info='',infoTime=0,hitTime=0,pain=0,attackAngle=0,zoneTime=0,stage=0,shrinking=false,phaseStart,phaseEnd,fromR,targetR;
function message(text,t=1.6){info=text;infoTime=t;}
function setState(s){state=s;body.dataset.state=s;}
function stopInput(){keys.clear();fingers.clear();firing=queued=drag=zoom=held=false;mx=mz=0;stickDot.style.transform='';$('zoom').classList.remove('active');$('firebtn').classList.remove('active');}
function lock(){if(touch||!screen.requestPointerLock||document.pointerLockElement)return;try{screen.requestPointerLock()?.catch(()=>{});}catch{}}
function release(){if(document.pointerLockElement)document.exitPointerLock();stopInput();}
function toLobby(){setState('menu');release();$('modal').hidden=true;for(const b of bots)b.model.root.visible=false;for(const o of pickups)o.root.visible=false;for(const l of effects)l.visible=false;storm.visible=false;}
function start(){wake();stopInput();elapsed=kills=hitTime=pain=infoTime=stage=0;remaining=12;
 Object.assign(player,{x:0,z:52,y:0,vy:0,yaw:0,pitch:-.02,hp:100,ammo:30,delay:0,reload:0,aim:0,kick:0,move:0});
 Object.assign(ring,{x:0,z:0,r:85});flood();phaseStart=0;phaseEnd=22;shrinking=false;targetR=85;storm.visible=true;
 const spawns=[[0,31],[22,42],[-28,32],[-46,7],[45,10],[23,-15],[-17,-11],[1,-42],[-36,-46],[42,-45],[17,10]];
 for(const b of bots){let [x,z]=spawns[b.id];while(!pass(x,z,1)||(!free[cell(x,z)])){x=Math.round(random()*110-55);z=Math.round(random()*110-55);}
 Object.assign(b,{x,z,hp:90,yaw:0,angle:random()*PI*2,decision:0,delay:2+random()*2,hit:0,kick:0,move:0,target:null,steer:0,strafe:b.id%2?1:-1});b.model.root.visible=true;}
 pickups.forEach(o=>o.root.visible=true);effects.forEach(l=>l.visible=false);$('modal').hidden=true;setState('play');lock();chime();message('灯塔岛   ·   生存到最后',2.5);tick(0);}
function panel(tag,title,html,actions){$('tag').textContent=tag;$('heading').textContent=title;$('content').innerHTML=html;$('options').replaceChildren();actions.forEach(([text,fn],i)=>{const b=document.createElement('button');b.textContent=text;if(i===0)b.className='primary';b.onclick=fn;$('options').append(b);});$('modal').hidden=false;}
function resume(){wake();$('modal').hidden=true;setState('play');lock();}
function pause(){if(state!=='play')return;setState('paused');release();pausePanel();}
function pausePanel(){panel('TIME OUT','战局暂停','<p>暂停期间，所有对手与安全区都会停止移动。</p>',[['继续游戏',resume],['设置',settings],['返回大厅',toLobby]]);}
function closePanel(){if(state==='paused')pausePanel();else $('modal').hidden=true;}
function settings(){panel('OPTIONS','游戏设置',`<label>视角灵敏度<input id="sens" type="range" min="0.3" max="2.5" step="0.1" value="${sensitivity}"></label><label>画面精度<select id="quality"><option value="0.6">流畅</option><option value="1">均衡</option><option value="1.5">高清</option></select></label><label>音效<input id="sfx" type="checkbox" ${sound?'checked':''}></label><label>触屏按键<input id="controls" type="checkbox" ${touch?'checked':''}></label>`,[['完成',closePanel]]);$('quality').value=quality;$('quality').onchange=e=>{quality=+e.target.value;resize();save();};$('sens').oninput=e=>{sensitivity=+e.target.value;save();};$('sfx').onchange=e=>{sound=e.target.checked;save();wake();chime();};$('controls').onchange=e=>{touch=e.target.checked;resize();};}
function help(){panel('FIELD GUIDE','操作指南',`<p>与 <b>11 名 AI</b> 同场竞技。留在小地图的白圈内，躲开蓝色潮汐。靠近绿色补给箱可恢复生命。最后存活者获胜。</p>${touch?'<div class="row">移动 / 转向 <b>左摇杆 / 右侧滑动</b></div><div class="row">连续开火 <b>长按闪电，可拖动</b></div><div class="row">瞄准 / 跳跃 / 换弹 <b>准星 / 上箭头 / 环形箭头</b></div>':'<div class="row">移动 / 冲刺 / 跳跃 <b>WASD / Shift / 空格</b></div><div class="row">开火 / 瞄准 <b>按住左键 / 右键</b></div><div class="row">换弹 / 暂停 <b>R / Esc 或 P</b></div><div class="row">鼠标未锁定时 <b>按住左键拖动转向</b></div>'}`,[['知道了',closePanel]]);}
function finish(win){setState('end');release();const place=win?1:remaining+1;panel(win?'VICTORY':'MATCH REPORT',win?'夺岛成功':'本局结束',`<div class="row">生存排名 <b>#${place} / 12</b></div><div class="row">淘汰 <b>${kills}</b></div><div class="row">生存时间 <b>${format(elapsed)}</b></div>`,[['再来一局',start],['返回大厅',toLobby]]);note(win?480:240,win?900:55,.7,.08);if(win)note(800,1200,.6,.07,'sine',.25);}
function damage(a,amount,by){if(a.hp<=0)return;a.hp=max(0,a.hp-amount);if(a===player){if(by){pain=1;attackAngle=atan2(by.x-a.x,a.z-by.z);note(126,48,.2,.09,'triangle');}}else a.hit=1;
 if(a.hp===0){remaining--;if(a!==player){a.model.root.visible=false;if(by===player){kills++;message(`淘汰  先锋 ${String(a.id+1).padStart(2,'0')}     +15 生命`);player.hp=min(100,player.hp+15);chime();}}}}
function reload(){if(!player.reload&&player.ammo<30){player.reload=1.32;note(320,160,.24,.035,'triangle');}}
function shoot(){const p=player;if(p.delay>0||p.reload>0)return;if(!p.ammo){reload();return;}p.delay=.124;p.ammo--;p.kick=1;
 note(540,62,.136,.07,'triangle');note(165,42,.2,.09);const y=1.58+p.y,dx=sin(p.yaw)*cos(p.pitch),dy=sin(p.pitch),dz=-cos(p.yaw)*cos(p.pitch);
 let range=wallHit(p.x,y,p.z,dx,dy,dz,150),target=null,high=false;
 for(const b of bots){if(!b.hp)continue;const x=b.x-p.x,z=b.z-p.z,t=(x*dx+z*dz)/(dx*dx+dz*dz);if(t<=0||t>=range)continue;const away=hypot(x-dx*t,z-dz*t),h=y+t*dy,assist=touch?min(.85,.026*t):min(.14,.004*t);
 if(away<.43+assist&&h>-.08-assist&&h<1.96+assist&&clear(p,b)){range=t;target=b;high=h>1.5&&h<1.98;}}
 if(target){damage(target,high?55:34,p);hitTime=.16;note(960,780,.08,.045);}
 trace(p.x+.25*cos(p.yaw),y-.18,p.z+.25*sin(p.yaw),p.x+range*dx,y+range*dy,p.z+range*dz,false);if(p.ammo===0)reload();}
function updatePlayer(dt){const p=player;let x=mx+keys.has('KeyD')-keys.has('KeyA'),z=mz+keys.has('KeyW')-keys.has('KeyS');const len=hypot(x,z),speed=(zoom?3.8:keys.has('ShiftLeft')||keys.has('ShiftRight')||hypot(mx,mz)>.92?8.8:5.8)*dt/max(1,len);
 p.move=len?min(1,len):0;move(p,(x*cos(p.yaw)+z*sin(p.yaw))*speed,(x*sin(p.yaw)-z*cos(p.yaw))*speed);
 p.vy-=18*dt;p.y=max(0,p.y+p.vy*dt);if(!p.y)p.vy=0;
 p.delay-=dt;p.kick=max(0,p.kick-dt*8);p.aim+=((zoom&&!p.reload?1:0)-p.aim)*min(1,dt*15);
 if(p.reload){p.reload=max(0,p.reload-dt);if(!p.reload){p.ammo=30;note(360,780,.11);}}
 if(firing||queued){shoot();queued=false;}
 for(const o of pickups)if(o.root.visible){o.root.position.set(o.x,.62+sin(elapsed*2)*.08,o.z);o.root.rotation.y=elapsed*.9;if(p.hp<100&&dist(o,p)<1.8){p.hp=min(100,p.hp+40);o.root.visible=false;chime();message('获得医疗补给');}}
 camera.position.set(p.x,1.58+p.y,p.z);camera.rotation.set(p.pitch,-p.yaw,0,'YXZ');camera.fov=(aspect<1?82:69)-p.aim*27;camera.updateProjectionMatrix();
 view.update({time:elapsed,dt,move:p.move,kick:p.kick,aim:p.aim,reload:p.reload?1-p.reload/1.32:0,aspect});}
function ai(b,dt){b.hit=max(0,b.hit-dt*5);b.kick=max(0,b.kick-dt*7);b.delay-=dt;b.decision-=dt;
 const retreat=dist(b,ring)>ring.r-4;
 if(b.decision<=0){b.decision=.18+random()*.12;let closest=37;b.target=null;
 for(const a of actors){if(a===b||!a.hp)continue;const d=dist(a,b);if(d<closest&&clear(b,a)){closest=d;b.target=a;}}
 if(retreat||!b.target){b.angle=route(b);if(!retreat&&dist(b,ring)<min(22,ring.r*.7))b.angle+=sin(elapsed*.51+b.id*7)*2.5;}
 if(random()<.11)b.strafe*=-1;}
 const a=b.target;let speed=retreat?5.3:2.45,dir=b.angle;const movingIn=elapsed>2||b.id!==0;
 if(a&&a.hp){const d=dist(a,b);b.yaw=atan2(a.x-b.x,a.z-b.z);if(!retreat){dir=b.yaw+b.strafe*(d<5?2.4:d<16?1.56:.5);speed=1.65;}
 if(b.delay<=0&&movingIn&&clear(b,a)){b.kick=1;b.delay=.68+random()*.65;const hit=random()<(a===player?.56:.64)*clamp(1.25-d*.021,.32,1)*(a===player&&player.move?.77:1);const spread=hit?0:1.8;
 trace(b.x,1.29,b.z,a.x+spread*cos(b.yaw),1.2+(a.y||0)*.65+spread*.25,a.z-spread*sin(b.yaw),true);
 if(dist(player,b)<32)note(205,69,.15,.028,'triangle');if(hit)damage(a,a===player?8:14,b);}}
 else b.yaw=dir;
 if(!movingIn)speed=0;const travel=move(b,sin(dir)*speed*dt,cos(dir)*speed*dt);if(!travel&&speed){b.strafe*=-1;b.decision=0;}
 b.move=travel>0?1:0;b.model.root.position.set(b.x,0,b.z);b.model.root.rotation.y=b.yaw;b.model.update({time:elapsed,dt,move:b.move,hit:b.hit,kick:b.kick});}
function updateZone(dt){if(elapsed>=phaseEnd){phaseStart=phaseEnd;shrinking=!shrinking;if(shrinking){fromR=ring.r;targetR=[56,31,14,5,0][stage++];phaseEnd+=[23,21,18,15,14][stage-1];note(364,182,.5);}else phaseEnd+=stage===5?1e6:[0,15,11,8,6][stage];}
 if(shrinking)ring.r=fromR+(targetR-fromR)*(elapsed-phaseStart)/(phaseEnd-phaseStart);zoneTime=phaseEnd-elapsed;
 storm.scale.set(max(.01,ring.r),1,max(.01,ring.r));storm.position.set(ring.x,23.8,ring.z);storm.material.uniforms.tick.value=elapsed;
 for(const a of actors)if(a.hp&&(!ring.r||dist(a,ring)>ring.r))damage(a,dt*(3+stage*1.5));}
function format(s){const pad=n=>String(Math.floor(n)).padStart(2,'0');return pad(s/60)+':'+pad(s%60);}
const map=$('map').getContext('2d'),comp=$('bearing').getContext('2d');
const base=document.createElement('canvas');base.width=base.height=320;const ground=base.getContext('2d');ground.translate(160,160);ground.scale(1.83,1.83);ground.fillStyle='#245565';ground.fillRect(-90,-90,180,180);ground.fillStyle='#587a62';ground.beginPath();ground.arc(0,0,85,0,2*PI);ground.fill();ground.fillStyle='#b0aa8d';for(const [x,z,w,d] of [[0,0,8,164],[0,14,155,6],[0,-41,126,6],[46,-4,6,105],[-43,5,6,97]])ground.fillRect(x-w/2,z-d/2,w,d);for(const o of walls){ground.fillStyle=o.type==='tree'?'#395242':'#273c48';ground.fillRect(o.l,o.t,max(1.6,o.w),max(1.6,o.d));}
function radar(){map.drawImage(base,0,0);map.save();map.translate(160,160);map.scale(1.83,1.83);map.fillStyle='#0088ed77';map.strokeStyle='white';map.lineWidth=1.35;map.beginPath();map.arc(ring.x,ring.z,ring.r,0,PI*2);map.stroke();map.rect(-90,-90,180,180);map.fill('evenodd');
 for(const a of bots)if(a.hp&&(dist(a,player)<28||remaining<=4||a.kick>0)){map.beginPath();map.arc(a.x,a.z,2.7,0,PI*2);map.fillStyle='#ff542a';map.fill();map.strokeStyle='#542817';map.lineWidth=.65;map.stroke();}
 for(const o of pickups)if(o.root.visible){map.fillStyle='#68ffcc';map.fillRect(o.x-2,o.z-2,4,4);}
 map.translate(player.x,player.z);map.rotate(player.yaw);map.beginPath();map.moveTo(0,-8);map.lineTo(5,5);map.lineTo(0,3);map.lineTo(-5,5);map.closePath();map.fillStyle='#ffda36';map.fill();map.strokeStyle='#0b2135';map.lineWidth=1.15;map.stroke();map.restore();
 const deg=player.yaw*180/PI;comp.clearRect(0,0,720,90);comp.fillStyle='white';comp.textAlign='center';comp.shadowBlur=5;comp.shadowColor='#102839';comp.font='bold 25px Arial';for(let i=Math.floor(deg/5)-12;i<=Math.floor(deg/5)+12;i++){const x=360+(i*5-deg)*6;comp.fillRect(x,3,2,i%3?10:19);if(!(i%3)){const n=(i%72+72)%72;comp.fillText(n%9?n*5:['N','NE','E','SE','S','SW','W','NW'][n/9],x,52);}}comp.fillStyle='#ffca46';comp.beginPath();comp.moveTo(360,58);comp.lineTo(350,77);comp.lineTo(370,77);comp.fill();}
function hud(dt){const p=player,out=dist(p,ring)>ring.r;infoTime-=dt;hitTime-=dt;pain=max(0,pain-dt*1.5);
 $('count').textContent=remaining;$('kills').textContent=kills;$('hp').textContent=Math.ceil(p.hp);$('life').style.width=p.hp+'%';$('life').style.background=p.hp>30?'#69e3bc':'#ff634b';$('ammo').textContent=p.ammo;
 $('zone').textContent=ring.r<=0?'终局潮汐':(shrinking?'缩圈中 ':'缩圈倒计时 ')+format(Math.ceil(zoneTime));$('outside').style.display=out?'block':'none';$('notice').textContent=out?'警告 · 请返回白圈内':infoTime>0?info:'';
 $('reticle').style.opacity=1-p.aim;$('marker').style.opacity=hitTime>0?1:0;$('hurt').style.opacity=pain;$('incoming').style.opacity=pain;$('incoming').style.transform=`translate(-50%,-50%) rotate(${attackAngle-p.yaw}rad) translateY(-100px)`;
 $('event').textContent=p.reload?'充能中  '+p.reload.toFixed(1)+'s':'';$('tips').textContent=elapsed<9?'WASD 移动　·　左键开火　·　右键瞄准　·　P 暂停':!touch&&!document.pointerLockElement?'按住鼠标左键拖动视角　·　P 暂停':'';radar();}
function tick(dt){elapsed+=dt;for(const l of effects)if(l.visible){l.material.opacity-=dt*7;if(l.material.opacity<=0)l.visible=false;}
 updatePlayer(dt);updateZone(dt);for(const b of bots)if(b.hp)ai(b,dt);hud(dt);if(!player.hp||remaining===1)finish(player.hp>0);}
function look(x,y,isTouch){const scale=sensitivity*(isTouch?3.7/max(530,innerWidth):.0023)*(1-.45*player.aim);player.yaw+=x*scale;player.pitch=clamp(player.pitch-y*scale,-1.44,1.44);}
function jump(){if(player.y===0){player.vy=6;note(150,270,.15,.025);}}
function shootDown(){queued=firing=true;}
function pointerDown(e){if(state!=='play'||e.target.closest('#pause'))return;
 if(e.pointerType==='mouse'&&!touch){if(e.button===0){shootDown();drag=true;lock();}if(e.button===2)zoom=true;return;}
 const id=e.target.closest('button,#stick')?.id||'look';if(e.pointerType!=='mouse'&&!touch){touch=true;resize();}
 const f={id,x:e.clientX,y:e.clientY};fingers.set(e.pointerId,f);e.target.setPointerCapture?.(e.pointerId);
 if(id==='stick')joystick(e);if(id==='firebtn'){shootDown();$('firebtn').classList.add('active');}if(id==='zoom'){zoom=!zoom;$('zoom').classList.toggle('active',zoom);}if(id==='jumpbtn')jump();if(id==='reloadbtn')reload();}
function joystick(e){const r=stick.getBoundingClientRect(),x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2,limit=r.width*.36,len=max(limit,hypot(x,y));mx=x/len;mz=-y/len;stickDot.style.transform=`translate(${mx*limit}px,${-mz*limit}px)`;}
function pointerMove(e){if(state!=='play')return;const f=fingers.get(e.pointerId);if(f){if(f.id==='stick')joystick(e);if(f.id==='look'||f.id==='firebtn')look(e.clientX-f.x,e.clientY-f.y,true);f.x=e.clientX;f.y=e.clientY;}else if(e.pointerType==='mouse'&&(document.pointerLockElement||drag))look(e.movementX,e.movementY,false);}
function pointerUp(e){const f=fingers.get(e.pointerId);if(f){if(f.id==='stick'){mx=mz=0;stickDot.style.transform='';}if(f.id==='firebtn'){firing=false;$('firebtn').classList.remove('active');}fingers.delete(e.pointerId);}else if(e.pointerType==='mouse'){if(e.button===0)firing=drag=false;if(e.button===2)zoom=false;}}
addEventListener('pointerdown',pointerDown);addEventListener('pointermove',pointerMove);addEventListener('pointerup',pointerUp);addEventListener('pointercancel',pointerUp);
addEventListener('keydown',e=>{if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){if(state==='play')pause();else if(state==='paused')resume();else if(state==='menu')closePanel();return;}if(state!=='play')return;keys.add(e.code);if(e.code==='Space'){e.preventDefault();jump();}if(e.code==='KeyR')reload();});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)held=true;else if(held){held=false;pause();}});document.addEventListener('contextmenu',e=>e.preventDefault());
$('pause').onclick=pause;$('help').onclick=help;$('start').onclick=start;$('settings').onclick=settings;$('audio').onclick=()=>{sound=!sound;save();wake();chime();};$('fullbtn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$('ready').textContent='当前浏览器不支持全屏';}};
let last=performance.now(),lastMenu=-100,ready=false;
function frame(now){requestAnimationFrame(frame);const dt=min(.08,(now-last)*.001);last=now;clock+=dt;if(document.hidden)return;
 if(state==='menu'){if(now-lastMenu<40&&ready)return;lastMenu=now;camera.fov=68;camera.position.set(46+sin(clock*.09)*2,22,53);camera.lookAt(0,13,-20);camera.updateProjectionMatrix();}
 else if(state==='play')tick(dt);
 world.update(clock,dt);renderer.clear();renderer.render(scene,camera);if(state!=='menu'){renderer.clearDepth();renderer.render(overlay,viewCam);}
 if(!ready){$('start').disabled=false;$('start').querySelector('span').textContent='开始游戏';$('ready').textContent='战场就绪';ready=true;}}
requestAnimationFrame(frame);
})();
