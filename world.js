// Tidefall • Cape Lantern. All dimensions are in world metres.
(function () {
  'use strict';

  window.buildWorld = function buildWorld(scene) {
    const T = THREE;
    const TAU = Math.PI * 2, {sin, cos, abs, hypot, max, min} = Math;
    let seed = 7325489;
    function rand(a = 0, b = 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return a + (b - a) * (seed / 4294967296);
    }
    const pick = items => items[Math.floor(rand(0, items.length))];
    const obstacles = [];
    const root = new T.Group();
    root.name = 'Cape Lantern';
    scene.add(root);
    scene.background = new T.Color(0xffd9ac);
    scene.fog = new T.FogExp2(0xb9d8de, .0062);
    const key = new T.DirectionalLight(0xffd294, 2.05);
    key.position.set(-42, 66, -89);
    root.add(key, new T.HemisphereLight(0xd1efff, 0x82959d, 1.95));

    // Sky is camera-centred, with a far-depth projection independent of map scale.
    const sky = new T.Mesh(new T.SphereGeometry(1, 32, 18), new T.ShaderMaterial({
      side:T.BackSide, depthWrite:false,
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray=position;
          vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=clip.xyww;
        }`,
      fragmentShader:`
        varying vec3 ray;
        void main(){
          vec3 v=normalize(ray);
          float h=max(0.,v.y);
          vec3 c=mix(vec3(1.,.702,.444),vec3(.315,.675,.792),smoothstep(.0,.37,h));
          c=mix(c,vec3(.037,.224,.48),smoothstep(.26,.92,h));
          float s=length(v-normalize(vec3(-.302,.175,-1.)));
          c=mix(c,vec3(1.,.63,.255),.56*exp(-3.6*s));
          c+=vec3(1.,.51,.14)*(.62*exp(-10.*s)+.72*exp(-26.*s));
          c=mix(c,vec3(1.,1.,.856),1.-smoothstep(.047,.049,s));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`
    }));
    sky.frustumCulled = false;
    sky.renderOrder = 4;
    root.add(sky);

    // A single animated water surface. The shore is concentric with the sand shelf.
    const clock = {value:0};
    const water = new T.Mesh(new T.RingGeometry(89, 296, 144), new T.ShaderMaterial({
      uniforms:{time:clock},
      vertexShader:`
        varying vec3 wp;
        void main(){
          wp=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader:`
        varying vec3 wp;
        uniform float time;
        void main(){
          vec2 p=wp.xz;
          float r=length(p), d=length(cameraPosition-wp);
          float a=sin(dot(p,vec2(.62,1.5))+time*1.1);
          float b=sin(dot(p,vec2(-.72,2.1))-time*.8);
          float w=sin((r+0.25*a)*2.4+time*1.7);
          vec3 sea=mix(vec3(.075,.67,.60),vec3(.012,.21,.35),smoothstep(92.,134.,r+.7*b));
          sea+=vec3(.022,.051,.06)*floor((a+b+w)*.85+.5);
          float gleam=max(dot(normalize(p-cameraPosition.xz),normalize(vec2(-.302,-1.))),0.);
          sea=mix(sea,vec3(1.,.775,.406),pow(gleam,52.)*(.16+.8*smoothstep(.89,1.9,a+b)));
          sea=mix(sea,vec3(.87,1.,.95),(1.-smoothstep(92.,99.,r))*smoothstep(.56,.96,w+.2*b));
          gl_FragColor=vec4(mix(sea,vec3(.96,.73,.53),smoothstep(38.,198.,d)),1.);
          #include <colorspace_fragment>
        }`
    }));
    water.rotation.x = -Math.PI/2;
    water.position.y = -.78;
    root.add(water);

    // Batch in spatial cells. Static faces carry baked linear RGB light so their
    // shading costs no per-pixel light calculations, textures or shadow maps.
    const batch = () => ({p:[], c:[]});
    const tiles = new Map(), land = batch(), horizon = batch(), clouds = batch(), shade = batch();
    let out = land;
    function tile(x,z) {
      const k = Math.floor((x+90)/45)+4*Math.floor((z+90)/45);
      if (!tiles.has(k)) tiles.set(k,batch());
      out = tiles.get(k);
    }
    const palette = new Map();
    function rgb(hex) {
      if (typeof hex !== 'number') return hex;
      if (!palette.has(hex)) palette.set(hex,new T.Color(hex).toArray());
      return palette.get(hex);
    }
    function tint(c, k) {
      const [r,g,b] = rgb(c);
      return [r*k,g*k,b*k];
    }
    function lit(c,nx,ny,nz,ao=1) {
      const [r,g,b] = rgb(c);
      const sun = max(0,-.355*nx+.557*ny-.751*nz);
      const ambient = .86+.14*ny;
      return [r*(.59*ambient+sun*1.33)*ao, g*(.78*ambient+sun*.897)*ao, b*(.99*ambient+sun*.419)*ao];
    }
    function tri(a,b,c,color) {
      out.p.push(...a,...b,...c);
      const col=rgb(color);
      out.c.push(...col,...col,...col);
    }
    function quad(a,b,c,d,color) {
      tri(a,b,c,color); tri(a,c,d,color);
    }
    const flat=(x,z,w,d,y,c)=>quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],c);
    function box(x,y,z,w,h,d,c) {
      const l=x-w/2,r=x+w/2,f=z+d/2,b=z-d/2,t=y+h/2,s=y-h/2;
      const v0=[l,s,f],v1=[r,s,f],v2=[r,s,b],v3=[l,s,b];
      const a=[l,t,f],e=[r,t,f],g=[r,t,b],j=[l,t,b];
      quad(v0,v1,e,a,lit(c,0,0,1)); quad(v1,v2,g,e,lit(c,1,0,0));
      quad(v2,v3,j,g,lit(c,0,0,-1)); quad(v3,v0,a,j,lit(c,-1,0,0));
      quad(a,e,g,j,lit(c,0,1,0));
      if(s>.04) quad(v3,v2,v1,v0,lit(c,0,-1,0,.81));
    }
    function taper(x,y,z,rb,rt,h,c,n=8,phase=0,cap=true) {
      const ny=(rb-rt)/hypot(h,rb-rt), flatN=h/hypot(h,rb-rt);
      const ring=(i,r,Y)=>[x+cos(phase+i*TAU/n)*r,Y,z+sin(phase+i*TAU/n)*r];
      for(let i=0;i<n;i++) {
        const a=ring(i,rb,y),b=ring(i+1,rb,y),d=ring(i,rt,y+h),e=ring(i+1,rt,y+h);
        const angle=phase+(i+.5)*TAU/n;
        const color=lit(c,cos(angle)*flatN,ny,sin(angle)*flatN);
        tri(b,a,d,color);
        if(rt) {
          tri(d,e,b,color);
          if(cap) tri(d,[x,y+h,z],e,lit(c,0,1,0));
        }
      }
    }
    // Soft contact shadows and projected silhouettes share a single RGBA mesh.
    function shadow(points,opacity,feather=.22) {
      const x=points.reduce((s,v)=>s+v[0],0)/points.length;
      const z=points.reduce((s,v)=>s+v[1],0)/points.length;
      function v(point,edge) {
        const dx=point[0]-x,dz=point[1]-z;
        const k=edge ? 1+feather/max(.1,hypot(dx,dz)) : 1;
        shade.p.push(x+k*dx,.033,z+k*dz);
        shade.c.push(.013,.062,.119,edge ? 0 : opacity);
      }
      points.forEach((a,i)=>{
        const b=points[(i+1)%points.length];
        v([x,z]); v(a); v(b);
        v(a);v(a,true);v(b,true); v(b,true);v(b);v(a);
      });
    }
    function solid(x,z,w,d,h,type,cast=h) {
      tile(x,z);
      obstacles.push({x,z,w,d,h,type});
      const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2;
      const u=cast*.52, v=cast*1.06;
      if(cast>0) shadow([[a,l],[b,l],[b+u,l+v],[b+u,r+v],[a+u,r+v],[a,r]],.36,.14+cast*.042);
      shadow([[a,l],[b,l],[b,r],[a,r]],.32,.54);
    }
    function clear(x,z,pad) {
      return obstacles.every(o=>abs(o.x-x)>o.w/2+pad || abs(o.z-z)>o.d/2+pad);
    }

    // Two ridgelines with low gaps framing the harbour, lit mist and cloud banks.
    out=horizon;
    function ridge(radius,count,low,high,dark,light) {
      const path=[];
      for(let i=0;i<count;i++) {
        const a=i*TAU/count;
        const r=radius+rand(-9,9), h=low+(high-low)*(.36+.24*sin(7*a)+rand(-.23,.37));
        path.push([[cos(a)*r,h,sin(a)*r],[cos(a)*(r-24),-3,sin(a)*(r-24)]]);
      }
      path.forEach(([a,b],i)=>{
        const [d,c]=path[(i+1)%count];
        tri(a,b,c,tint(dark,rand(.83,1.12)));
        tri(c,d,a,tint(a[1]>d[1]?dark:light,rand(.92,1.1)));
      });
    }
    ridge(205,83,12,51,0x91b0c2,0xdabbac);
    ridge(163,97,1,27,0x628c9e,0x8fafad);
    out=clouds;
    for(let i=0;i<31;i++) {
      const a=i*TAU/31, r=rand(121,189), y=rand(21,72);
      const x=cos(a)*r,z=sin(a)*r;
      if(z<0 && abs(x-.302*z)<37 && abs(y+.175*z)<17) continue;
      for(let j=-2;j<=2;j++) {
        const X=x-j*9*sin(a), Z=z+j*9*cos(a), Y=y+rand(-1,1);
        const h=rand(4,10)*(1-.25*abs(j));
        taper(X,Y,Z,rand(10,15),5,h,0xfff2dd,7,a);
        taper(X,Y-1.4,Z,8,12,1.45,0xf6ccb4,7,a,false);
      }
    }

    out=land;
    const rings=[[[0,0,0]]];
    for(let j=1;j<=19;j++) {
      const ring=[];
      for(let i=0;i<112;i++) {
        const a=(i+(j%2)*.5)*TAU/112;
        const r=j<17 ? 5*j+rand(-1,1) : j===17 ? 85.04 : j===18 ? 89+sin(5*a) : 96;
        const y=j<18 ? 0 : j===18 ? -.12 : -1.7;
        ring.push([r*cos(a),y,r*sin(a)]);
      }
      const prev=rings[j-1];
      ring.forEach((a,i)=>{
        const b=ring[(i+1)%ring.length],c=prev[(i+1)%prev.length],d=prev[i%prev.length];
        const base=j>17 ? 0xf3ca88 : abs(a[0])<25 && abs(a[2])<54 ? 0xb2b864 : 0x98b75e;
        const k=j>17 ? 1 : 1+.082*sin(a[0]*.32+a[2]*.12)+.056*cos(a[2]*.38);
        tri(a,b,d,tint(base,k*rand(.94,1.035)));
        if(j>1) tri(b,c,d,tint(base,k*rand(.93,1.05)));
      });
      rings.push(ring);
    }

    // The coastal highway, two junctions and the eastern freight apron.
    const roads=[[0,0,9,164],[0,14,158,7],[0,-41,126,7],[46,-4,6.5,105],[-43,5,6.5,97]];
    const paved=(x,z,p=0)=>roads.some(([X,Z,w,d])=>abs(x-X)<w/2+p && abs(z-Z)<d/2+p)
      || (abs(x-62)<15+p && abs(z+9)<20+p);
    flat(62,-9,30,40,.003,0xbcb69e);
    roads.forEach(([x,z,w,d],i)=>{
      const ns=w<d;
      flat(x,z,w+1.5,d+1.5,.004+i*.0002,0xc5ba93);
      flat(x,z,w,d,.007+i*.0003,0x63737c);
      const length=ns?d:w, width=ns?w:d;
      function mark(u,v,W,D,k,c) {
        flat(x+(ns?u:v),z+(ns?v:u),ns?W:D,ns?D:W,k,c);
      }
      for(let t=-length/2+1;t<length/2;t+=2) {
        const X=x+(ns?0:t), Z=z+(ns?t:0);
        if(roads.some(([a,b,W,D],j)=>j!==i && abs(a-X)<W/2+1 && abs(b-Z)<D/2+1)) continue;
        for(const s of [-1,1]) {
          mark(s*(width*.5-.3),t,.115,2,.016,0xeee1ba);
          if(rand()<.45) mark(s*rand(.8,width*.4),t,rand(.15,.58),rand(.3,1.8),.013,0x607079);
        }
        if((t+length/2-1)%6===0) mark(0,t,.16,2.75,.019,0xfbc366);
      }
    });
    for(const z of [8.9,19.1,-36,-46]) for(let i=-5;i<=5;i++) flat(i*.72,z,.38,1.6,.02,0xe1d9bf);

    // The light station at the north end of the main street.
    const white=0xffefd2, red=0xf15332, navy=0x233d50, steel=0x567483;
    solid(10,-25,6.6,6.6,26,'building',18);
    taper(10,0,-25,4,3.7,1.1,navy,12);
    for(let i=0;i<5;i++) {
      const r=3.48-.32*i;
      taper(10,1.1+3.6*i,-25,r,r-.32,3.6,i%2?red:white,12,0,false);
      box(10,3.3+3.6*i,-25+r-.22,.7,1.35,.15,navy);
    }
    taper(10,19.1,-25,2,3,1,red,12);
    taper(10,20.1,-25,3,3,.32,navy,12);
    taper(10,20.42,-25,1.91,1.91,2.78,0xffca4e,12);
    for(let j=0;j<12;j++) {
      const a=TAU*j/12;
      box(10+1.88*cos(a),21.8,-25+1.88*sin(a),.17,2.8,.17,navy);
      box(10+2.92*cos(a),20.9,-25+2.92*sin(a),.095,1,.095,navy);
    }
    taper(10,21.35,-25,3,3,.1,navy,12,0,false);
    taper(10,23.15,-25,2.45,2.45,.25,navy,12);
    taper(10,23.4,-25,2.46,.32,1.9,red,12);
    taper(10,25.3,-25,.15,.07,1.3,navy,6);
    box(10,1.52,-21.55,1.45,2.96,.16,navy);

    // Colour-coded coastal cottages and depots. Windows face each street.
    const facades=[0xffe9b9,0xe8d6ac,0x62bcbe,0xeb985c,0xf9f5e6,0xe4af5b];
    const roofs=[0xc55037,0x376070,0x316677,0x995145,0xde5833,0x315167];
    function house(x,z,w,d,n,k) {
      const h=n*3.35+.47, raised=d*.235, roof=roofs[k], wall=facades[k];
      solid(x,z,w,d,h+raised*.6,'building');
      box(x,h/2,z,w,h,d,wall);
      box(x,.27,z,w+.14,.54,d+.14,0x657784);
      for(let i=1;i<=n;i++) box(x,3.35*i+.18,z,w+.16,.18,d+.16,white);
      for(const s of [-1,1]) {
        for(const q of [-1,1]) box(x+s*(w/2-.16),h/2,z+q*(d/2-.16),.385,h,.385,white);
        for(let side=0;side<2;side++) {
          const span=side?w:d, count=Math.max(2,Math.floor(span/2.65));
          function panel(u,v,y,W,H,D,color) {
            if(side) box(x+u,y,z+s*(d/2+v),W,H,D,color);
            else box(x+s*(w/2+v),y,z+u,D,H,W,color);
          }
          for(let f=0;f<n;f++) for(let j=0;j<count;j++) {
            const u=span*((j+.5)/count-.5),y=f*3.35+1.92;
            if(!f && j===0 && (side||s*x<0)) {
              panel(u,.04,1.36,1.76,2.72,.12,white);
              panel(u,.11,1.28,1.45,2.56,.09,navy);
              panel(u,.165,1.92,1.08,.69,.05,0x43899b);
              panel(u,.38,2.85,2.05,.18,.92,roof);
              panel(u+.5,.21,1.18,.1,.28,.07,0xffc358);
            } else {
              panel(u,.05,y,1.54,1.61,.11,white);
              panel(u,.118,y,1.34,1.4,.052,navy);
              panel(u,.15,y+.27,1.29,.7,.02,0x478193);
              panel(u,.17,y,.065,1.45,.04,white);
              panel(u,.142,y-.82,1.72,.11,.32,0xa6a59a);
            }
          }
        }
      }
      const A=[x-w/2-.4,h+raised,z],B=[x+w/2+.4,h+raised,z];
      for(const s of [-1,1]) {
        const X=x+s*w/2,Z=z+s*(d/2+.41);
        tri([X,h,z+d/2],[X,h,z-d/2],[X,h+raised,z],lit(wall,s,0,0));
        quad(A,B,[B[0],h,Z],[A[0],h,Z],lit(roof,0,.9,.43*s));
        box(x,h-.09,Z,w+.82,.23,.14,navy);
      }
      box(x,h+raised,z,w+.97,.17,.19,roof);
      if(n>1) {
        box(x+w*.27,h+raised-.08,z-.96,.92,2,.9,0xa25843);
        box(x+w*.27,h+raised+.91,z-.96,1.11,.28,1.08,navy);
      }
    }
    [ [-13,38,10,9,2,4],[14,31,11,8,1,2],[15,50,12,9,2,3],[-15,62,11,8,1,1],
      [-27,24,11,7,1,5],[-32,45,10,12,1,2],[31,25,11,8,2,0],[33,43,9,8,1,4],
      [-13,1,10,9,1,2],[14,1,10,8,2,5],[-30,-7,12,11,2,3],[-14,-22,11,8,2,0],
      [31,-24,12,9,1,2],[31,-5,10,8,1,4],[-31,-30,9,8,1,1],[-56,1,10,9,1,3],
      [-57,26,10,9,2,2],[-53,-27,9,10,1,0],[57,28,9,9,1,5],[-22,-55,12,8,1,5],
      [12,-54,10,8,2,0],[36,-56,11,9,1,1],[-12,-71,9,7,1,2] ].forEach(a=>house(...a));

    function crate(x,z,w=1.8,d=1.8,h=1.65,c=0xcf9554) {
      solid(x,z,w,d,h,'crate');
      const rim=tint(c,.49);
      box(x,h/2,z,w,h,d,c);
      for(const s of [-1,1]) {
        box(x,h*.5+s*(h/2-.12),z,w+.1,.18,d+.1,rim);
        box(x+s*w*.32,h/2,z,.14,h+.02,d+.065,rim);
        box(x,h/2,z+s*d*.32,w+.06,h+.025,.13,rim);
      }
      if(w>4 || d>4) {
        for(let i=-w/2+.4;i<w/2;i+=.51) box(x+i,h/2,z,.085,h-.44,d+.06,tint(c,.78));
        for(let i=-d/2+.4;i<d/2;i+=.51) box(x,h/2,z+i,w+.06,h-.44,.085,tint(c,.78));
        box(x+w*.18,h*.61,z+d/2+.065,w*.19,.43,.04,white);
      }
    }
    for(const a of [[-5.9,31],[6.9,38,2,2,2.1],[8.7,39.9,1.5,1.4,1.45],[-6.5,44,2,2,1.3],
      [-24,33],[23,36],[23,22],[-17,21,2,2,2.3],[-21,2],[7,6],[8.9,7.7,1.6,1.6,1.24],
      [-6,-10],[21,-20],[28,-16],[4.3,-34],[14,-32],[-24,-26],[-37,5],[-50,19],[-36,23],
      [26,55],[-26,55],[35,-34],[-49,-14],[34,-49],[-8,-50],[6,-67],[-54,34]]) crate(...a);
    for(const a of [[56,-23,10,3,3,0xd56032],[69,-22,3,11,3,0x2e7888],[54,-11,3,9,3,0xf3ae43],
      [61,-14,3,9,3,0x4a8ba1],[70,-7,9,3,3,0xb54935],[64,1,10,3,3,0x2e7888],[54,5,3,8,3,0xd65937],
      [69,7,9,3,3,0xefaa44],[-32,54,10,3,3,0x45778a],[-33,-48,9,3,3,0xb64f33],[-56,-12,3,9,3,0x497e84]]) crate(...a);

    // Road blocks and a small number of street lamps break up the long lanes.
    for(const [x,z,ns] of [[-3.5,23,0],[3,8,0],[-2,-15,0],[2,-49,0],[-2,57,0],[-34,13,1],[23,15,1],[-43,-18,0],[46,23,0],[38,-41,1],[-17,-42,1]]) {
      const w=ns?.84:4.2,d=ns?4.2:.84;
      solid(x,z,w,d,1.12,'crate');
      box(x,.24,z,w,.48,d,0xa6a8a0);
      box(x,.74,z,w-.27,.75,d-.27,0xffb638);
      for(let i=-1.5;i<=1.5;i++) box(x+(ns?0:i),.76,z+(ns?i:0),ns?.6:.44,.69,ns?.44:.6,navy);
    }
    for(const [x,z] of [[-5.25,48],[5.25,24],[-5.25,9],[5.25,-11],[-5.25,-33],[5.25,-47],[-39,18],[-39,-36],[41,9],[41,-37]]) {
      solid(x,z,.37,.37,5.8,'pole',0);
      const s=Math.sign(x);
      box(x,.4,z,.37,.8,.37,steel);
      box(x,3.1,z,.15,5.5,.15,navy);
      box(x-s*.82,5.8,z,1.78,.14,.16,navy);
      box(x-s*1.75,5.72,z,.82,.22,.46,steel);
      box(x-s*1.75,5.59,z,.73,.06,.4,0xffedab);
    }

    // Trees keep their lowest branches above eye level to preserve sightlines.
    function pine(x,z,h) {
      const w=.078*h, k=rand(.85,1.17),leaf=pick([0x348372,0x377557,0x598e54,0x305f59]);
      solid(x,z,w,w,h,'tree',0);
      taper(x,0,z,w*.65,w*.34,h*.66,0x825032,6,0,false);
      for(let i=0;i<3;i++) {
        const y=max(2.35,h*.29)+i*h*.17;
        taper(x,y,z,h*(.248-.041*i)*k,0,i===2?h-y:h*.4,tint(leaf,.8+.16*i),7,i*1.94);
      }
      shadow([[x-w,z],[x+w,z],[x+h*.53,z+h*.49],[x+h*.5,z+h],[x+h*.02,z+h*.73]],.29,.46);
    }
    function rock(x,z,r) {
      const h=rand(.86,1.5)*r;
      solid(x,z,r*1.8,r*1.8,h,'rock');
      const c=pick([0x718594,0x758183,0x90a1a2,0x948f81]);
      taper(x,0,z,r,r*.91,h*.53,c,7,.32,false);
      taper(x,h*.53,z,r*.91,r*.58,h*.47,tint(c,1.18),7,.32);
    }
    for(const [x,z,h] of [[-8,25,8],[7,44,9],[-7,57,11],[20,43,7],[-9,-5,8],[10,22,7],[6,-18,9],[-24,-14,10],[16,-30,7]]) {
      if(clear(x,z,.95)) pine(x,z,h);
    }
    for(let i=0;i<425;i++) {
      const r=84*Math.sqrt(rand()),a=rand(0,TAU),x=r*cos(a),z=r*sin(a);
      if(paved(x,z,1.8)||r<7||!clear(x,z,2.45)|| (r<49 && rand()<.6)) continue;
      if(rand()<.29) rock(x,z,rand(1.15,2.15));
      else pine(x,z,rand(6.2,11.5));
    }
    for(let i=0;i<3000;i++) {
      const r=84*Math.sqrt(rand()),a=rand(0,TAU),x=r*cos(a),z=r*sin(a);
      if(paved(x,z,.8)||!clear(x,z,.36)) continue;
      tile(x,z);
      const c=pick([0x779341,0xe3cd67,0xaaad3d,0xd7d468,0x658840]);
      for(let j=-1;j<=1;j++) {
        const u=x+j*.15,v=z+rand(-.13,.13);
        tri([u-.09,0,v-.07],[u+.09,0,v+.07],[u+j*.19+.06,rand(.18,.52),v-.13],tint(c,rand(.87,1.18)));
      }
    }

    // Static materials are double sided to keep hand-built cliff and roof facets visible.
    const matte=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
    const darken=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false});
    darken.forceSinglePass=true;
    function attach(data,name,mat=matte) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
      g.setAttribute('color',new T.Float32BufferAttribute(data.c,mat===darken?4:3));
      g.computeBoundingSphere();
      const mesh=new T.Mesh(g,mat);
      mesh.name=name;
      root.add(mesh);
      data.p.length=0;data.c.length=0;
      return mesh;
    }
    attach(land,'Shore and roads');
    attach(horizon,'Distant mountains');
    const cloudLayer=attach(clouds,'Sky islands',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}));
    tiles.forEach((data,k)=>attach(data,'Sector '+k));
    attach(shade,'Contact shadows',darken).renderOrder=-1;
    function update(elapsedSeconds,dt) {
      clock.value=elapsedSeconds;
      cloudLayer.position.x=7*sin(elapsedSeconds*.017);
    }
    return {obstacles,update};
  };
})();
