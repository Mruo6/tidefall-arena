/* Tidefall | procedural hard-surface models, THREE r160, classic script */
(function (T) {
  'use strict';
  const { sin, cos, acos, atan2, PI } = Math;
  const V = T.Vector3, Z = new V(0, 0, 1);
  const dark = 0x101926, rubber = 0x202b39, navy = 0x263d56, slate = 0x496179;
  const trim = 0x829aaa, pearl = 0xe2ebee, gold = 0xffb619, yellow = 0xffdc54;
  const cyan = 0x3feaff, ice = 0xb1ffff, ember = 0xe63613, flare = 0xff641d;
  const lights = new Set([cyan, ice, yellow]);
  const turns = (x, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z));

  // Stamp flat-shaded faces straight into a single indexed mesh. A rigid part
  // has one bone per vertex, so plates keep sharp seams throughout the gait.
  function batch(skin = false) {
    const pos = [], normal = [], color = [], glow = [], idx = [], bones = [], weights = [];
    let joint = 0;
    function face(points, paint, shade = 1) {
      const offset = pos.length / 3;
      const n = new V().subVectors(points[1], points[0]).cross(new V().subVectors(points[2], points[0])).normalize();
      const c = new T.Color(paint).multiplyScalar(shade);
      for (const v of points) {
        pos.push(v.x, v.y, v.z);
        normal.push(n.x, n.y, n.z);
        color.push(c.r, c.g, c.b);
        glow.push(lights.has(paint) ? 1 : 0);
        if (skin) { bones.push(joint, 0, 0, 0); weights.push(1, 0, 0, 0); }
      }
      for (let i = 2; i < points.length; i++) idx.push(offset, offset + i - 1, offset + i);
    }
    // CCW, clipped corners. Separate chamfers along Z catch the key light.
    function oct(w, h, c, z) {
      const a = w / 2, b = h / 2;
      c = Math.min(c, a * .95, b * .95);
      return [[c-a,-b],[a-c,-b],[a,c-b],[a,b-c],[a-c,b],[c-a,b],[-a,b-c],[-a,c-b]].map(([x,y]) => new V(x,y,z));
    }
    function join(a, b, paint, shade = 1) {
      for (let i = 0; i < a.length; i++) {
        const j = (i+1) % a.length;
        face([a[i], a[j], b[j], b[i]], paint, shade);
      }
    }
    function box(paint, x, y, z, w, h, d, cut = 0, q, bevel = 0) {
      const ring = (depth, inset = 0) => {
        const a = w/2 - inset, b = h/2 - inset;
        const pts = cut ? oct(2*a, 2*b, cut, depth) : [new V(-a,-b,depth), new V(a,-b,depth), new V(a,b,depth), new V(-a,b,depth)];
        for (const p of pts) { if (q) p.applyQuaternion(q); p.x += x; p.y += y; p.z += z; }
        return pts;
      };
      const back = ring(-d/2, bevel), front = ring(d/2, bevel);
      if (bevel) {
        const a = ring(-d/2 + bevel), b = ring(d/2 - bevel);
        join(back, a, paint, 1.45); join(a, b, paint); join(b, front, paint, 1.45);
      } else join(back, front, paint);
      face(back.reverse(), paint); face(front, paint);
    }
    function span(paint, a, b, w, h, cut = 0, bevel = 0) {
      const start = new V(...a), end = new V(...b), v = end.clone().sub(start);
      const m = start.lerp(end, .5), d = v.length();
      box(paint, m.x, m.y, m.z, w, h, d, cut, new T.Quaternion().setFromUnitVectors(Z, v.normalize()), bevel);
    }
    function rim(paint, w, h, cut, z, depth, t, edge = paint) {
      const a = oct(w,h,cut,z), b = oct(w,h,cut,z+depth);
      const c = oct(w-2*t,h-2*t,cut*.78,z), d = oct(w-2*t,h-2*t,cut*.78,z+depth);
      join(a,b,paint); join(b,d,edge); join(d,c,dark); join(c,a,paint);
    }
    function geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
      g.setAttribute('glow', new T.Float32BufferAttribute(glow, 1));
      if (skin) {
        g.setAttribute('skinIndex', new T.Uint16BufferAttribute(bones, 4));
        g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
      }
      g.setIndex(idx);
      return g;
    }
    return { box, span, rim, face, oct, geometry, part(id) { joint = id; } };
  }

  function enamel(overlay) {
    const mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 29, specular: 0x414953, fog: !overlay });
    // Keep the luminous inlays in the same draw as the matte surfaces.
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float glow; varying float vGlow;\n' + shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvGlow = glow;');
      shader.fragmentShader = 'varying float vGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (0.14 + 1.7 * vGlow);');
    };
    return mat;
  }

  // A procedural, soft-edged pulse with a white core and asymmetric rays.
  let burstMap;
  function burst(cool) {
    if (!burstMap) {
      const n = 96, data = new Uint8Array(n*n*4);
      for (let i = 0; i < n*n; i++) {
        const x = ((i%n)+.5)/n*2-1, y = ((i/n|0)+.5)/n*2-1;
        const r = Math.hypot(x,y), a = atan2(y,x);
        const rays = Math.pow(Math.abs(cos(a*3)), 34)*.65 + Math.pow(Math.abs(sin(a*5)), 38)*.22;
        const alpha = Math.max(0, 1-r/(.16+rays)) + .58*Math.pow(Math.max(0,1-r), 3);
        data.set([255,255,255,255*Math.min(1,alpha)], 4*i);
      }
      burstMap = new T.DataTexture(data,n,n);
      burstMap.magFilter = T.LinearFilter;
      burstMap.needsUpdate = true;
    }
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: burstMap, depthWrite: false, blending: T.AdditiveBlending, fog: false, toneMapped: false }));
    sprite.visible = false;
    sprite.userData.pulse = (k,t) => {
      sprite.visible = k > .25;
      if (!sprite.visible) return;
      const size = (.18 + .35*k) * (cool ? 1 : 1.4);
      sprite.scale.set(size,size,1);
      sprite.material.opacity = Math.min(1, (k-.25)*1.8);
      sprite.material.rotation = 7*t;
      sprite.material.color.set(cool ? 0x26eaff : 0xff8c20).lerp(new T.Color(0xffffff), .56*k);
    };
    return sprite;
  }

  // Local origin is the holographic aperture. All ornament is modelled,
  // including the enamel chevrons, locking tabs and inset status bars.
  function projector() {
    const p = batch(), b = p.box;
    b(dark,0,-.122,-.129,.108,.109,.738,.023,null,.009);
    b(navy,0,-.115,.024,.132,.108,.366,.023,null,.011);
    b(slate,0,-.099,.105,.14,.081,.164,.021,null,.009);
    b(navy,0,-.096,.113,.143,.078,.124,.02,null,.008);
    b(gold,0,-.096,.081,.144,.079,.028,.02);
    b(yellow,0,-.096,.059,.144,.079,.005,.02);
    b(rubber,0,-.115,.201,.122,.105,.048,.023,null,.006);
    b(dark,0,-.118,.238,.113,.11,.07,.021,null,.008);
    b(navy,0,-.13,-.328,.122,.108,.283,.027,null,.009);
    b(gold,0,-.123,-.451,.125,.105,.071,.023,null,.007);
    b(rubber,0,-.119,-.504,.105,.091,.071,.019,null,.005);
    b(cyan,0,-.119,-.535,.108,.094,.008,.019);
    b(navy,0,-.119,-.563,.114,.099,.048,.024,null,.006);
    for (const s of [-1,1]) {
      // Split vanes around a bright energy channel.
      b(slate,s*.038,-.08,-.317,.036,.043,.225,.009,null,.006);
      b(dark,s*.038,-.055,-.327,.021,.008,.199,.003);
      b(cyan,s*.038,-.05,-.333,.008,.003,.152);
      b(navy,s*.049,-.114,-.576,.026,.072,.109,.007,null,.005);
      b(gold,s*.05,-.111,-.585,.027,.071,.014,.008);
      b(dark,s*.059,-.12,-.33,.013,.052,.18,.004);
      for (let i=0; i<5; i++) b(slate,s*.066,-.12,-.39+i*.032,.008,.041,.013,.002,turns(-.32));
      b(gold,s*.062,-.101,-.162,.02,.093,.048,.008,turns(.3),.004);
      b(rubber,s*.067,-.12,-.046,.016,.065,.147,.005,null,.004);
      b(slate,s*.076,-.114,-.05,.006,.05,.126,.002,null,.002);
      b(navy,s*.08,-.113,-.05,.005,.04,.112,.002);
      for (let i = 0; i < 3; i++) b(i===2 ? pearl : gold,s*.084,-.111,-.07+i*.021,.003,.033,.009,0,turns(-.39));
      b(dark,s*.07,-.097,.111,.012,.038,.083,.005);
      b(slate,s*.076,-.097,.111,.008,.033,.078,.003);
      for (const z of [.083,.14,-.095,-.005]) {
        b(dark,s*.083,-.104,z,.012,.012,.005,.004,turns(0,PI/2));
        b(trim,s*.086,-.104,z,.006,.006,.002,.002,turns(0,PI/2));
      }
    }
    b(rubber,0,-.066,-.133,.084,.029,.161,.009,null,.004);
    for (let i=0;i<6;i++) b(i===0 ? gold : slate,0,-.05,-.2+.023*i,.08,.011,.015,.003);
    // Rear dorsal panel, floating dividers and gold pilot marks.
    b(dark,0,-.059,.108,.081,.013,.119,.005,null,.003);
    b(navy,0,-.052,.102,.074,.008,.098,.003);
    b(rubber,0,-.047,.104,.059,.006,.073,.002);
    for (let i=0; i<5; i++) b(i===4 ? ice : cyan,0,-.043,.082+.011*i,.043-i*.004,.002,.006);
    for (const s of [-1,1]) b(gold,.014*s,-.052,.15,.033,.003,.007,0,turns(0,s*.48));
    b(rubber,0,-.185,.011,.082,.14,.093,.02,turns(-.17));
    b(slate,0,-.181,-.305,.094,.034,.204,.011);
    // The sight is hollow even at oblique angles. Colored inserts sit flush
    // with the rear frame and double as alignment marks.
    b(dark,0,-.057,0,.123,.036,.102,.009,null,.004);
    b(slate,0,-.051,0,.119,.027,.095,.006,null,.003);
    p.rim(dark,.119,.105,.025,-.055,.076,.014,slate);
    p.rim(navy,.124,.108,.026,-.043,.053,.014);
    p.rim(trim,.12,.105,.025,.012,.007,.012);
    p.rim(rubber,.119,.105,.025,.02,.009,.013,navy);
    p.rim(dark,.096,.082,.02,.022,.008,.003,trim);
    for (const s of [-1,1]) {
      b(gold,s*.054,.004,-.005,.014,.038,.072,.003,null,.002);
      b(dark,s*.061,-.019,-.007,.016,.026,.037,.005,null,.003);
      b(trim,s*.07,-.019,-.007,.019,.019,.006,.006,turns(0,PI/2));
      b(cyan,s*.052,0,.032,.006,.004,.002);
      b(dark,s*.046,-.049,.049,.016,.016,.005,.005);
      b(trim,s*.046,-.049,.052,.008,.008,.002,.002);
      b(gold,s*.032,.044,.031,.017,.005,.003,0,turns(0,0,-s*.54));
    }
    b(dark,0,-.051,.049,.062,.017,.005,.005);
    for (let i=-1; i<=1; i++) b(i ? cyan : ice,.014*i,-.051,.052,.01,.004,.002);
    return p.geometry();
  }

  function arm(left) {
    const p = batch(), b = p.box, bar = p.span;
    const from = new V(...(left ? [-.535,-.347,-.022] : [.303,-.326,.265]));
    const to = new V(...(left ? [-.116,-.188,-.309] : [.063,-.213,.024]));
    function cuff(col, f, t, w, h = w*.92, edge = .002) {
      bar(col, from.clone().lerp(to,f).toArray(), from.clone().lerp(to,t).toArray(), w,h,w*.28,edge);
    }
    cuff(rubber,0,1,.114);
    cuff(navy,-.08,.51,.16,.151,.009);
    cuff(slate,.48,.54,.157);
    cuff(navy,.54,.72,.146,.134,.006);
    cuff(gold,.65,.71,.148);
    cuff(dark,.73,.82,.135);
    cuff(trim,.78,.8,.137);
    cuff(cyan,.815,.837,.128);
    cuff(rubber,.84,.97,.123);
    cuff(dark,.87,.92,.125);
    if (left) {
      // Knuckle guards and a thumb resting on the near rim.
      b(rubber,-.07,-.167,-.333,.087,.113,.139,.027,turns(-.16,0,-.2),.015);
      b(dark,-.022,-.201,-.34,.117,.048,.116,.017,null,.008);
      for (let i=0; i<4; i++) {
        const z = -.389 + .03*i;
        b(rubber,-.075,-.125+i*.004,z,.058,.063,.029,.012,turns(0,0,-.27),.005);
        b(navy,-.09,-.115+i*.004,z,.037,.036,.027,.007,turns(0,0,-.27),.004);
        b(slate,-.096,-.107+i*.004,z,.017,.023,.019,.005,turns(0,0,-.27));
        b(dark,.035,-.181,z,.037,.06,.026,.007);
      }
      bar(rubber,[-.097,-.163,-.293],[-.071,-.11,-.241],.046,.053,.014,.007);
      bar(slate,[-.111,-.147,-.298],[-.092,-.111,-.26],.02,.032,.007,.004);
      bar(gold,[-.104,-.129,-.281],[-.1,-.122,-.274],.021,.033,.007);
    } else {
      b(rubber,.044,-.195,.008,.098,.105,.13,.025,turns(.15),.011);
      b(navy,.076,-.17,.015,.061,.067,.102,.02,turns(.15),.008);
      for (let i=0;i<4;i++) b(rubber,-.014,-.166-i*.024,-.033,.102,.023,.052,.008,turns(.17),.004);
      bar(dark,[.057,-.167,-.011],[.046,-.147,-.124],.046,.04,.012,.006);
    }
    return p.geometry();
  }

  function optics(rig) {
    const lens = batch();
    lens.face(lens.oct(.094,.08,.02,.004),cyan);
    const pane = new T.Mesh(lens.geometry(), new T.MeshBasicMaterial({ color: 0x1fd5ff, transparent: true, opacity: .075, depthWrite: false, fog: false }));
    rig.add(pane);
    const mark = batch();
    mark.face(mark.oct(.00225,.00225,.0007,.025),ice);
    for (let i = 0; i < 4; i++) {
      const a = i*PI/2;
      if (i!==1) mark.box(cyan,.016*cos(a),.016*sin(a),.025,.01,.0008,.0001,0,turns(0,0,a));
      for (let j = 0; j < 6; j++) {
        const t = a+.36+.17*j;
        mark.box(cyan,.0085*cos(t),.0085*sin(t),.025,.00083,.0016,.0001,0,turns(0,0,t));
      }
    }
    const m = new T.Mesh(mark.geometry(), new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 5;
    rig.add(m);
    return m;
  }

  window.makeViewModel = function () {
    const root = new T.Group(), rig = new T.Group(), mat = enamel(true);
    const glove = new T.Mesh(arm(true),mat), pulse = burst(true);
    pulse.position.set(0,-.118,-.68);
    rig.add(new T.Mesh(projector(),mat), glove, new T.Mesh(arm(false),mat), pulse);
    root.add(rig);
    const dot = optics(rig);
    let gait = 0;
    function update({time=0,dt=0,move=0,aim=0,kick=0,reload=0,aspect=16/9} = {}) {
      gait += Math.min(.08,dt) * (7+move*4);
      const shake = move * sin(gait), bounce = move*cos(gait*2);
      const hip = 1-aim, compact = Math.min(1,Math.max(.32,aspect/.99));
      const turn = sin(PI*reload), reach = turn*turn, snap = sin(2*PI*reload)*turn;
      // Aim translates the aperture onto the camera axis. Rocking and kick
      // translate only in depth at full aim, keeping the central dot true.
      rig.position.set(hip*compact*(.19 + .012*shake + .002*sin(1.7*time)) - .068*turn,
        hip*(-.092 + .007*bounce + .003*sin(2.3*time) + .011*kick) - .066*turn,
        -.445 + .125*aim - (1-compact)*.145 + kick*.042 - .045*turn);
      rig.rotation.set(hip*(.059+.041*kick+.009*bounce)+.18*snap,
        hip*compact*(.228+.009*shake) - .22*turn,
        hip*(-.052+.025*shake-.019*kick)+.82*turn, 'YXZ');
      glove.position.set(-.112*reach, -.23*reach, .21*reach);
      glove.rotation.x = -.27*reach;
      dot.visible = aim>.2;
      dot.material.opacity = Math.max(0, (aim-.2)/.8);
      pulse.userData.pulse(kick,time);
    }
    update();
    return { root, update };
  };

  // Bind coordinates are in model space. The only per-unit resources are
  // the skeleton, the hit tint and a small sprite for the energy pulse.
  let suit;
  function buildSuit() {
    const p = batch(true), b = p.box, bar = p.span;
    const red = 0xad251a, visor = 0x1d5679;
    p.part(0);
    b(rubber,0,.91,0,.40,.24,.29,.056);
    b(dark,0,1.004,0,.455,.095,.32,.026);
    b(trim,0,1.004,.162,.109,.065,.025,.008);
    for (const s of [-1,1]) {
      b(navy,s*.205,.951,.09,.121,.129,.186,.016);
      b(red,s*.208,.985,.19,.128,.06,.025,.011);
    }
    p.part(1);
    b(navy,0,1.255,0,.423,.491,.307,.07);
    b(ember,0,1.357,.004,.526,.31,.352,.066,null,.036);
    b(red,0,1.15,.026,.418,.152,.325,.04);
    b(dark,0,1.302,-.192,.399,.444,.172,.035);
    b(ember,0,1.341,-.273,.357,.325,.075,.053);
    b(rubber,0,1.353,-.314,.25,.224,.024,.024);
    b(yellow,0,1.403,-.33,.17,.023,.01);
    b(rubber,0,1.278,.183,.339,.148,.051,.02);
    b(ice,0,1.295,.211,.073,.021,.012);
    for (const s of [-1,1]) {
      b(flare,s*.129,1.41,.177,.204,.1,.056,.022,turns(0,0,s*.21));
      b(gold,s*.129,1.405,.206,.116,.016,.008,0,turns(0,0,s*.21));
      b(dark,s*.135,1.148,.193,.107,.131,.065,.013);
      b(slate,s*.135,1.17,.228,.109,.045,.011);
    }
    b(dark,0,1.535,0,.305,.163,.274,.041);
    p.part(2);
    b(rubber,0,1.686,.029,.331,.334,.333,.082,null,.043);
    b(navy,0,1.793,.011,.384,.214,.381,.072,null,.047);
    b(ember,0,1.847,.012,.28,.098,.34,.04,null,.025);
    b(dark,0,1.731,.186,.365,.15,.103,.053,null,.019);
    b(visor,0,1.73,.236,.328,.107,.034,.034);
    b(cyan,0,1.741,.255,.29,.038,.008,.014);
    b(ice,-.046,1.754,.26,.169,.008,.003);
    b(flare,0,1.808,.203,.371,.036,.095,.013);
    b(dark,0,1.604,.188,.199,.098,.067,.027);
    for (const s of [-1,1]) {
      b(ember,s*.184,1.704,.01,.054,.153,.155,.02);
      b(dark,s*.207,1.703,.013,.024,.092,.091,.008);
      b(gold,s*.188,1.812,-.02,.014,.028,.17);
      b(slate,s*.042,1.605,.225,.016,.057,.01,0,turns(0,0,-s*.3));
    }
    p.part(3);
    for (const s of [-1,1]) {
      const elbow = [s*.363,1.18,.139];
      const hand = s < 0 ? [-.105,1.299,.337] : [-.025,1.325,.565];
      bar(navy,[s*.27,1.426,0],elbow,.178,.166,.04);
      b(ember,s*.294,1.403,.015,.224,.215,.282,.053,turns(0,0,s*.18),.026);
      b(gold,s*.318,1.343,.023,.205,.039,.274,.012,turns(0,0,s*.18));
      bar(rubber,elbow,hand,.134,.149,.031);
      bar(red,elbow,elbow.map((v,i)=>v*.33+hand[i]*.67),.159,.166,.031);
      b(dark,...hand,.146,.144,.169,.035);
    }
    b(navy,-.096,1.408,.464,.15,.143,.62,.033);
    b(trim,-.096,1.472,.524,.137,.041,.356,.012);
    b(flare,-.096,1.412,.678,.159,.151,.127,.038);
    b(dark,-.096,1.406,.803,.111,.116,.153,.026);
    b(yellow,-.096,1.406,.867,.121,.126,.025,.032);
    for (let i=0;i<2;i++) {
      const x = i ? .133 : -.133;
      p.part(4+i*2);
      b(navy,x,.679,0,.194,.405,.229,.045);
      b(rubber,x,.699,.005,.207,.076,.235,.019);
      b(red,x*1.53,.677,.004,.086,.185,.218,.024);
      p.part(5+i*2);
      b(rubber,x,.282,0,.166,.395,.198,.031);
      b(ember,x,.44,.082,.181,.186,.129,.049,null,.019);
      b(slate,x,.295,.09,.143,.168,.041,.022);
      b(dark,x,.104,.044,.193,.194,.305,.038);
      b(navy,x,.073,.173,.202,.12,.129,.031);
      b(rubber,x,.026,.05,.209,.052,.385,.013);
    }
    return p.geometry();
  }

  window.makeBot = function (index = 0) {
    suit = suit || buildSuit();
    const root = new T.Group(), mat = enamel(false), body = new T.SkinnedMesh(suit,mat);
    const bones = [];
    function joint(parent,x,y,z) {
      const bone = new T.Bone();
      bone.position.set(x,y,z);
      parent.add(bone);
      bones.push(bone);
      return bone;
    }
    const hips = joint(body,0,.89,0), chest = joint(hips,0,.135,0);
    const head = joint(chest,0,.518,0), arms = joint(chest,0,.376,0);
    for (const x of [-.133,.133]) joint(joint(hips,x,0,0),0,-.435,0);
    body.bind(new T.Skeleton(bones));
    body.boundingSphere = new T.Sphere(new V(0,.98,.1),1.32);
    root.add(body);
    const flash = burst(false);
    flash.position.set(-.096,.005,.933);
    arms.add(flash);
    let phase = index*2.39996;
    function update({time=0,dt=0,move=0,kick=0,hit=0}={}) {
      phase += Math.min(.08,dt)*(7+move*4);
      const swing = sin(phase)*move, bob = cos(phase*2)*move;
      hips.position.y = .89 - .036*move + .027*bob;
      hips.rotation.y = .122*swing;
      chest.rotation.set(.065*move - .208*hit - .027*kick, -.18*swing, .035*swing);
      head.rotation.set(-.036*move-.095*hit, .07*swing+.036*sin(time*1.7+index),0);
      arms.rotation.x = -.093*kick + .024*move*cos(phase*2) + .011*sin(2.6*time+index);
      arms.position.z = -.057*kick;
      for(let i=0;i<2;i++) {
        const s = i ? -1 : 1;
        const bend = Math.max(0,s*cos(phase))*move;
        bones[4+2*i].rotation.x = -.63*s*swing-.27*bend;
        bones[5+2*i].rotation.x = .79*bend;
      }
      mat.emissive.setRGB(hit*1.75,hit*.52,hit*.33);
      flash.userData.pulse(kick,time);
    }
    update();
    return {root,update};
  };
})(THREE);
