// @ts-nocheck: a small WebGL drawing, ported from the design build.
// One day as a ribbon of light: lit 9 am to 6 pm, the hours RBI allows recovery calls. Returns its cleanup.
export function initHour(): () => void {
  const root = document.documentElement, hero = document.querySelector<HTMLElement>('.sx-hero');
  const cv = document.getElementById('hour'), cap = document.getElementById('hour-cap');
  if (!hero || !cv) return () => {};
  const ac = new AbortController(), signal = ac.signal;
  let raf = 0, observer: IntersectionObserver | undefined;
  const out = { time: document.getElementById('hour-time'), hi: document.getElementById('hour-hi'), en: document.getElementById('hour-en') };
  const marks = [...hero.querySelectorAll('[data-hour]')], sky = hero.querySelector('.sx-day'), pause = document.getElementById('hour-pause');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  try { // grain tile for the night surfaces
    const g = document.createElement('canvas'); g.width = g.height = 160;
    const x = g.getContext('2d'), im = x.createImageData(160, 160);
    for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = 90 + Math.random() * 90; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); root.style.setProperty('--grain', `url(${g.toDataURL()})`);
  } catch { /* optional */ }

  // Token colour to linear-ish rgb for the shader.
  const rgb = (name) => {
    const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d');
    x.fillStyle = getComputedStyle(root).getPropertyValue(name).trim(); x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
  };

  let W = 1, H = 1, P = [], hour = 22;
  const U = (h) => ((h - 6) / 18) * 0.9;
  const bez = (u) => { const v = 1 - u, b = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u]; return [0, 1].map((i) => b.reduce((a, k, j) => a + k * P[j][i], 0)); };
  const layout = () => {
    const r = hero.getBoundingClientRect(); W = r.width; H = r.height;
    const n = W < 961 ? [[-0.08, 0.95], [0.5, 1.0], [0.55, 0.8], [1.12, 0.6]] : [[-0.04, 0.82], [0.38, 1.04], [0.62, 0.64], [1.06, 0.08]];
    P = n.map(([x, y]) => [x * W, y * H]);
  };
  const half = (u) => Math.min(170, Math.max(64, W * 0.115)) * (0.1 + 0.9 * u ** 1.35);
  const angle = (u) => { const a = bez(u - 0.004), b = bez(u + 0.004); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const line = document.getElementById('hour-line'), box = document.getElementById('hour-out');
  const place = () => {
    marks.forEach((m) => { // a tick across the ribbon, its label on the upper end
      const u = U(+m.dataset.hour), p = bez(u), k = angle(u), w = half(u) * 1.5 + 14;
      const [i, b] = m.children;
      i.style.transform = `translate(${p[0]}px, ${p[1]}px) rotate(${k}rad) translateY(-50%) scaleY(${(2 * w) / 100})`;
      b.style.transform = `translate(${p[0] + Math.sin(k) * (w + 16)}px, ${p[1] - Math.cos(k) * (w + 16)}px) translate(-50%, -50%)`;
    });
    if (!cap) return;
    const u = U(hour), p = bez(u), k = angle(u);
    cap.style.transform = `translate(${p[0]}px, ${p[1]}px) translate(-50%, -50%) rotate(${k}rad)`;
    const bw = box.offsetWidth, bh = box.offsetHeight;
    let x, y;
    if (W < 961) { x = 24; y = H - 330; } else {
      x = Math.max(W * 0.54, Math.min(p[0] - half(u) * 0.7 - bw - 60, W - bw - 40));
      y = Math.max(36, Math.min(p[1] - half(u) * 0.8 - bh - 30, H * 0.36));
    }
    box.style.transform = `translate(${x}px, ${y}px)`;
    const sx = x + (W < 961 ? bw * 0.7 : 0), sy = y + bh + 12, ex = p[0] + Math.sin(k) * 50, ey = p[1] - Math.cos(k) * 50;
    const ax = W < 961 ? sx : Math.max(sx, Math.min(x + bw, ex - 40)), dx = ex - ax, dy = ey - sy;
    line.style.transform = `translate(${ax}px, ${sy}px) rotate(${Math.atan2(dy, dx)}rad) scaleX(${Math.hypot(dx, dy) / 100})`;
  };
  const clock = (h) => { const m = Math.round((h % 1) * 60), k = Math.floor(h); return `${((k + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${k < 12 || k === 24 ? 'am' : 'pm'}`; };
  const read = () => {
    const ok = hour >= 9 && hour <= 18, t = clock(hour);
    out.time.textContent = t;
    out.hi.textContent = ok ? 'इस समय फ़ोन ठीक है' : hour < 9 ? 'सुबह 9 बजे से पहले फ़ोन' : 'शाम 6 बजे के बाद फ़ोन';
    out.en.textContent = ok ? 'Within RBI’s hours' : 'Breaks RBI’s call-hours rule';
    cap.setAttribute('aria-valuenow', hour); cap.setAttribute('aria-valuetext', `${t}. ${out.en.textContent}`);
    hero.classList.toggle('is-day', ok);
    sky.style.opacity = Math.max(0, Math.min(1, 1 - Math.abs(hour - 13) / 6.5)).toFixed(3);
  };
  const set = (h) => { hour = Math.max(6, Math.min(24, Math.round(h * 4) / 4)); read(); place(); frame(); };

  // ---- WebGL
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  let frame = () => {};
  if (gl && gl.getExtension('OES_standard_derivatives')) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; };
    const SILK = prog(`
      attribute vec2 a; uniform vec2 res, p0, p1, p2, p3; uniform float time, phase, wide; varying vec3 v; varying float dens;
      vec2 B(float u){ float w=1.-u; return w*w*w*p0+3.*w*w*u*p1+3.*w*u*u*p2+u*u*u*p3; }
      float off(float u,float s){
        float th = 1.15*sin(u*5.4+phase*2.1+time*.11);
        return s*cos(th) + .30*sin(s*2.6+u*7.5+phase*3.+time*.17)*(.35+u) + .10*sin(s*6.+u*13.-time*.13+phase);
      }
      void main(){
        float u=a.x, s=a.y; vec2 c=B(u), d=normalize(B(u+.004)-B(u-.004)); vec2 n=vec2(-d.y,d.x);
        float w=wide*mix(.10,1.,pow(u,1.35)); vec2 q=c+n*off(u,s)*w;
        dens = 1./(.16+abs(off(u,s+.01)-off(u,s-.01))*50.);
        v=vec3(u,s,w); gl_Position=vec4(q.x/res.x*2.-1., 1.-q.y/res.y*2., 0., 1.);
      }`, `
      #extension GL_OES_standard_derivatives : enable
      precision highp float; varying vec3 v; varying float dens; uniform vec3 day, night, lit; uniform float at, gain;
      void main(){
        float h=6.+v.x/.9*18.; float inH=smoothstep(8.75,9.25,h)*(1.-smoothstep(17.8,18.35,h));
        float f=v.y*30., fw=fwidth(f); float line=abs(fract(f)-.5); float th=1.-smoothstep(fw*.4,fw*1.5,line);
        th=mix(th,.35,smoothstep(.35,.9,fw));
        float edge=smoothstep(1.,.72,abs(v.y)); float ends=smoothstep(0.,.06,v.x)*(1.-smoothstep(.94,1.02,v.x));
        float body=dens*dens*.16+dens*.05;
        vec3 c=mix(night,day,inH); float near=exp(-pow((h-at)*2.4,2.));
        float a=(body*(.5+th*1.1)+th*.07)*edge*ends*mix(.46,1.15,inH);
        float over=(1.-inH)*max(step(18.,h)*(1.-smoothstep(at-.1,at+.5,h)), step(h,9.)*smoothstep(at-.5,at+.1,h)); c=mix(c,lit,max(over*.85,near*(1.-inH))); a*=1.+over*1.7+near*.9*(1.-inH*.6);
        a=clamp(a*gain,0.,.96); gl_FragColor=vec4(c*a,a);
      }`);
    const LAMP = prog(`attribute vec3 a; uniform vec2 res; uniform float px; varying float b; void main(){ b=a.z; gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,0.,1.); gl_PointSize=(9.+a.z*5.)*px; }`,
      `precision mediump float; varying float b; uniform vec3 day; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=(1.-smoothstep(.16,.3,d))*(.55+b*.45)+pow(max(0.,1.-d),2.)*.3; gl_FragColor=vec4(day*a,a); }`);
    const LAND = prog('attribute vec2 a; varying vec2 q; void main(){ q=vec2(a.x/1.02,a.y*.5+.5); gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.); }',
      `precision highp float; varying vec2 q; uniform vec3 land, glow; uniform vec2 res; void main(){
        float y=.905-.022*sin(q.x*5.1+.7)-.011*sin(q.x*11.7+2.)-.004*sin(q.x*31.); float y2=y-.018-.012*sin(q.x*7.3+3.);
        float px=1.2/res.y; float g=exp(-max(0.,y2-q.y)*26.)*.34*(.35+.65*exp(-pow((q.x-.56)*3.,2.)));
        float back=smoothstep(y2-px,y2+px,q.y), front=smoothstep(y-px,y+px,q.y);
        vec3 c=glow*g*(1.-back)+mix(land,glow,.16)*back*(1.-front)+land*front; float a=mix(g,1.,max(back,front)); gl_FragColor=vec4(c,a); }`);
    const NU = 260, NS = 44, verts = [], idx = [];
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NS; j++) verts.push(i / NU * 1.02, j / NS * 2 - 1);
    for (let i = 0; i < NU; i++) for (let j = 0; j < NS; j++) { const k = i * (NS + 1) + j; idx.push(k, k + 1, k + NS + 1, k + 1, k + NS + 2, k + NS + 1); }
    const vb = gl.createBuffer(), ib = gl.createBuffer(), lb = gl.createBuffer(), lamps = []; let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); rnd();
    const ground = (x) => 0.905 - 0.022 * Math.sin(x * 5.1 + 0.7) - 0.011 * Math.sin(x * 11.7 + 2);
    [[0.53, 17, 0.0052], [0.645, 8, 0.0065], [0.36, 5, 0.008], [0.88, 6, 0.007]].forEach(([x0, n, gap]) => { for (let i = 0; i < n; i++) { const x = x0 + i * gap + (rnd() - 0.5) * gap * 0.5; lamps.push(x, ground(x) + 0.006 + rnd() * 0.007, rnd()); } });
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lamps), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const day = rgb('--color-thread-day'), night = rgb('--color-thread-night'), land = rgb('--color-land'), glow = rgb('--color-sky-day'), lit = rgb('--color-accent-lit');
    let clockT = 0, last = 0, seen = true, held = still.matches, queued = false;
    const paint = () => {
      const px = Math.min(2, devicePixelRatio || 1), cw = Math.round(W * px), ch = Math.round(H * px);
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
      gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const loc = (p, n) => gl.getUniformLocation(p, n);
      gl.useProgram(LAND); gl.bindBuffer(gl.ARRAY_BUFFER, vb); const da = gl.getAttribLocation(LAND, 'a'); gl.enableVertexAttribArray(da); gl.vertexAttribPointer(da, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(loc(LAND, 'land'), land); gl.uniform3fv(loc(LAND, 'glow'), glow); gl.uniform2f(loc(LAND, 'res'), W, H); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      gl.useProgram(LAMP); gl.bindBuffer(gl.ARRAY_BUFFER, lb);
      const la = gl.getAttribLocation(LAMP, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(loc(LAMP, 'px'), px); gl.uniform3fv(loc(LAMP, 'day'), day); gl.drawArrays(gl.POINTS, 0, lamps.length / 3);
      gl.useProgram(SILK); gl.bindBuffer(gl.ARRAY_BUFFER, vb); const sa = gl.getAttribLocation(SILK, 'a'); gl.enableVertexAttribArray(sa); gl.vertexAttribPointer(sa, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(loc(SILK, 'res'), W, H); P.forEach((p, i) => gl.uniform2f(loc(SILK, 'p' + i), p[0], p[1]));
      gl.uniform3fv(loc(SILK, 'day'), day); gl.uniform3fv(loc(SILK, 'night'), night); gl.uniform3fv(loc(SILK, 'lit'), lit);
      gl.uniform1f(loc(SILK, 'time'), clockT); gl.uniform1f(loc(SILK, 'at'), hour);
      const wide = Math.min(170, Math.max(64, W * 0.115));
      [[0.2, 1, 0.8], [1.1, 0.8, 0.6], [2.3, 1.15, 0.45]].forEach(([ph, wd, gn]) => {
        gl.uniform1f(loc(SILK, 'phase'), ph); gl.uniform1f(loc(SILK, 'wide'), wide * wd); gl.uniform1f(loc(SILK, 'gain'), gn);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      });
    };
    const tick = (t) => { queued = false; const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; const run = seen && !held && !document.hidden; if (run) clockT += dt; paint(); if (run) { queued = true; (raf = requestAnimationFrame(tick)); } };
    frame = () => { if (!queued) { queued = true; (raf = requestAnimationFrame(tick)); } };
    observer = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) frame(); }); observer.observe(hero);
    document.addEventListener('visibilitychange', () => frame(), { signal });
    pause.addEventListener('click', () => { held = !held; pause.textContent = held ? 'Let the light move' : 'Hold the light still'; frame(); }, { signal });
    hero.classList.add('has-gl');
  }

  // ---- the cap: drag along the ribbon, or arrow keys
  const nearest = (x, y) => { let best = 22, d = 1e9; for (let h = 6; h <= 24; h += 0.25) { const p = bez(U(h)), q = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (q < d) { d = q; best = h; } } return best; };
  let drag = false;
  cap.addEventListener('pointerdown', (e) => { drag = true; cap.setPointerCapture(e.pointerId); hero.classList.add('was-dragged'); e.preventDefault(); cap.focus({ preventScroll: true }); }, { signal });
  cap.addEventListener('pointermove', (e) => { if (!drag) return; const r = hero.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; set(nearest(x, y));
    // Rubber band: past either end of the day the cap still gives a little, then springs back.
    if (hour === 6 || hour === 24) { const p = bez(U(hour)), give = (d: number) => Math.sign(d) * Math.min(34, Math.abs(d) ** 0.7); cap.style.transform = `translate(${p[0] + give(x - p[0])}px, ${p[1] + give(y - p[1])}px) translate(-50%, -50%) rotate(${angle(U(hour))}rad)`; } }, { signal });
  ['pointerup', 'pointercancel'].forEach((n) => cap.addEventListener(n, () => { drag = false; cap.style.transition = 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)'; place(); setTimeout(() => (cap.style.transition = ''), 340); }, { signal }));
  cap.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 1, PageDown: -1 }[e.key];
    if (step) set(hour + step); else if (e.key === 'Home') set(6); else if (e.key === 'End') set(24); else return;
    e.preventDefault();
  }, { signal });
  layout(); set(22);
  const ro = new ResizeObserver(() => { layout(); place(); frame(); }); ro.observe(hero);
  return () => { ac.abort(); ro.disconnect(); observer?.disconnect(); cancelAnimationFrame(raf); };
}
