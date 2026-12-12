// @ts-nocheck: a small WebGL drawing, ported from the design build.
// The seal as a lathe-turned disc with the real hash engraved in its rim. Returns its cleanup.
export function initCoin(): () => void {
  const cv = document.getElementById('coin'); if (!cv) return () => {};
  const ac = new AbortController(), signal = ac.signal;
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension('OES_standard_derivatives')) { cv.parentElement.classList.add('no-gl'); return () => {}; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // Height map: black is cut into the metal.
  const S = 2048, map = document.createElement('canvas'); map.width = map.height = S;
  const engrave = (hash) => {
    const x = map.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.translate(S / 2, S / 2); x.fillStyle = x.strokeStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '500 430px Mukta, sans-serif'; x.fillText('गवाह', 0, -20);
    x.font = '500 84px "Instrument Sans", sans-serif'; x.fillText('SHA-256', 0, 300);
    x.font = '400 74px "JetBrains Mono", monospace';
    [...hash].forEach((c, i) => { x.save(); x.rotate((i / 64) * Math.PI * 2); x.translate(0, -S * 0.395); x.fillText(c, 0, 0); x.restore(); });
    x.lineWidth = 7; [0.345, 0.445].forEach((r) => { x.beginPath(); x.arc(0, 0, S * r, 0, 7); x.stroke(); });
    x.setTransform(1, 0, 0, 1, 0, 0);
    // soften so the cut has walls to catch the light
    const b = document.createElement('canvas'); b.width = b.height = S; const y = b.getContext('2d'); y.filter = 'blur(3px)'; y.drawImage(map, 0, 0); return b;
  };
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 q; void main(){ q=a; gl_Position=vec4(a,0.,1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `
    precision highp float; varying vec2 q; uniform mat3 R; uniform sampler2D tex; uniform float sweep; uniform vec3 teal;
    const float T=.085;
    float env(vec3 r){ // a softbox overhead, a strip to the left, warm floor
      float top=smoothstep(.15,.95,r.y), strip=exp(-pow((r.x+.55)*4.,2.))*smoothstep(-.4,.3,r.z), sw=exp(-pow((r.x-sweep)*5.,2.));
      return .30+top*.62+strip*.42+sw*.55+.12*max(0.,-r.y);
    }
    vec4 shade(vec2 uv){
      vec3 ro=vec3(0.,0.,4.2), rd=normalize(vec3(uv*.30,-1.)); ro=ro*R; rd=rd*R; // into disc space
      vec3 n; vec3 pos; float t=1e9; bool face=false; float rim=0.;
      if(abs(rd.z)>1e-4){ float s=sign(ro.z); float k=(s*T-ro.z)/rd.z; vec3 h=ro+rd*k; if(k>0. && length(h.xy)<.975){ t=k; pos=h; n=vec3(0.,0.,s); face=true; } }
      float A=dot(rd.xy,rd.xy), B=dot(ro.xy,rd.xy), C=dot(ro.xy,ro.xy)-1.; float D=B*B-A*C;
      if(D>0.){ float k=(-B-sqrt(D))/A; vec3 h=ro+rd*k; if(k>0. && k<t && abs(h.z)<T-.02){ t=k; pos=h; n=vec3(h.xy,0.); face=false; rim=1.; } }
      // chamfer
      if(abs(rd.z)>1e-4 && t>1e8 || (rim<.5 && !face)){ float s=sign(ro.z); float k=(s*(T-.01)-ro.z)/rd.z; vec3 h=ro+rd*k; float l=length(h.xy); if(l<.998&&l>=.95){ t=k; pos=h; n=normalize(vec3(h.xy/l,s)); } }
      if(t>1e8) return vec4(0.);
      float rad=length(pos.xy); vec2 rdl=pos.xy/max(rad,.001); float alb=1.; float an=0.;
      if(face){
        vec2 st=pos.xy*vec2(sign(n.z),-1.)*.5+.5; float e=1.2/2048.;
        float h0=texture2D(tex,st).r; vec2 g=vec2(texture2D(tex,st+vec2(e,0.)).r-texture2D(tex,st-vec2(e,0.)).r, texture2D(tex,st+vec2(0.,e)).r-texture2D(tex,st-vec2(0.,e)).r);
        if(n.z<0.) { g=vec2(0.); h0=1.; }
        float groove=sin(rad*620.)*.035+sin(rad*211.)*.02; n=normalize(n+vec3(-g.x*2.2,g.y*2.2,0.)+vec3(rdl*groove,0.));
        alb=mix(.30,1.,h0); an=h0; float lip=smoothstep(.925,.94,rad)-smoothstep(.95,.97,rad); n=normalize(n+vec3(rdl*lip*.35,0.));
      } else if(rim>.5){ float a=atan(pos.y,pos.x); n=normalize(n+vec3(-rdl.y,rdl.x,0.)*sin(a*180.)*.55); alb=.82; }
      vec3 wn=R*n, wr=reflect(R*rd,wn), wt=R*vec3(-rdl.y,rdl.x,0.);
      // turned metal: highlights fan out from the centre
      vec3 H=normalize(normalize(vec3(-.25,1.,.75))-R*rd); float th=dot(wt,H); float aniso=pow(max(0.,1.-th*th),26.)*an;
      vec3 H2=normalize(normalize(vec3(.8,-.35,.8))-R*rd); float th2=dot(wt,H2); aniso+=.35*pow(max(0.,1.-th2*th2),60.)*an;
      float l=env(wr)*.62+aniso*.42+max(0.,dot(wn,normalize(vec3(-.2,.9,.6))))*.16;
      vec3 c=mix(vec3(.78,.765,.735),vec3(1.,.992,.972),l)*l*1.06*alb; c=mix(c,teal*(.55+l*.6),(1.-smoothstep(.3,.75,alb))*.85);
      return vec4(min(c,1.),1.);
    }
    void main(){
      vec4 c=vec4(0.); for(int i=0;i<4;i++){ vec2 o=vec2(mod(float(i),2.)-.5,floor(float(i)/2.)-.5)*.0016; c+=shade(q*1.0+o); } c*=.25;
      vec2 sp=(q-vec2(.02,-.86))/vec2(.72,.11); float sd=exp(-dot(sp,sp)*2.4)*.36*smoothstep(-.995,-.9,q.y)*(1.-smoothstep(.75,.97,abs(q.x))); // contact shadow
      vec4 sh4=vec4(vec3(.13,.11,.09)*sd,sd); gl_FragColor=c+sh4*(1.-c.a);
    }`));
  gl.linkProgram(p); gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(p, n);
  const c1 = document.createElement('canvas').getContext('2d'); c1.fillStyle = css('--color-accent'); c1.fillRect(0, 0, 1, 1); const teal = [...c1.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
  const tex = gl.createTexture();
  const upload = (h) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, engrave(h)); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); draw(); };
  const REST = [-0.5, 0.3]; let yaw = REST[0], pitch = REST[1], sweep = 3, raf = 0;
  function draw() {
    const px = Math.min(2, devicePixelRatio || 1), n = Math.round(cv.clientWidth * px); if (!n) return;
    if (cv.width !== n) { cv.width = cv.height = n; } gl.viewport(0, 0, n, n); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    gl.uniformMatrix3fv(u('R'), false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]); gl.uniform1f(u('sweep'), sweep); gl.uniform3fv(u('teal'), teal); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const to = (y1, p1, ms, sw) => { cancelAnimationFrame(raf); if (still) { yaw = y1 % (Math.PI * 2); pitch = p1; draw(); return; } const y0 = yaw, p0 = pitch, t0 = performance.now(); const f = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); yaw = y0 + (y1 - y0) * e; pitch = p0 + (p1 - p0) * e; sweep = sw ? -2 + 5 * k : 3; draw(); if (k < 1) raf = requestAnimationFrame(f); else yaw = ((yaw + Math.PI) % (Math.PI * 2)) - Math.PI; }; raf = requestAnimationFrame(f); };
  let d = null;
  cv.addEventListener('pointerdown', (e) => { cancelAnimationFrame(raf); d = [e.clientX, e.clientY, yaw, pitch]; cv.setPointerCapture(e.pointerId); }, { signal });
  cv.addEventListener('pointermove', (e) => { if (!d) return; yaw = d[2] + (e.clientX - d[0]) * 0.008; pitch = Math.max(-0.9, Math.min(0.9, d[3] + (e.clientY - d[1]) * 0.006)); draw(); }, { signal });
  ['pointerup', 'pointercancel'].forEach((n) => cv.addEventListener(n, () => { if (!d) return; d = null; to(Math.round(yaw / (Math.PI * 2)) * Math.PI * 2 + REST[0], REST[1], 900); }, { signal }));
  cv.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key]; if (!k) return; e.preventDefault(); yaw += k[0]; pitch = Math.max(-0.9, Math.min(0.9, pitch + k[1])); draw(); }, { signal });
  addEventListener('gawah:verify', () => to(yaw + Math.PI * 2, REST[1], 1500, true), { signal });
  const go = () => upload(window.gawahSeal || '0'.repeat(64));
  addEventListener('gawah:seal', () => document.fonts.ready.then(go), { signal });
  Promise.all(['500 430px Mukta', '400 74px "JetBrains Mono"', '500 84px "Instrument Sans"'].map((f) => document.fonts.load(f, f.includes('Mukta') ? 'गवाह' : 'a1'))).catch(() => {}).then(go);
  const ro = new ResizeObserver(draw); ro.observe(cv);
  return () => { ac.abort(); ro.disconnect(); cancelAnimationFrame(raf); };
}
