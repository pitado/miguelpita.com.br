(() => {
  "use strict";

  // Bolinha gelatinosa: três círculos que se separam e se fundem num
  // personagem (metaballs). Cada círculo é uma função de distância (SDF)
  // e um "smooth min" junta as três, criando a ponte entre elas.
  const box = document.getElementById("blobBox");
  const canvas = document.getElementById("blobCanvas");
  const tip = document.getElementById("blobTip");
  if (!box || !canvas) return;

  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: true });
  if (!gl) {
    box.classList.add("is-off");
    return;
  }

  const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FS = `precision highp float;
uniform float T;uniform vec3 B[3];uniform vec3 Tf[3];uniform vec4 E;uniform float BL;uniform float K;
const vec3 C0=vec3(.98,.77,.07);const vec3 C1=vec3(.29,.88,.04);const vec3 C2=vec3(.05,.66,.78);
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float eye(vec2 q,float r,float th){q.y/=max(.12,1.-BL);if(q.y>0.)return abs(length(q)-r)-th;return length(vec2(abs(q.x)-r,q.y))-th;}
float wt(vec2 p,vec3 b){return 1./pow(max(length(p-b.xy)/b.z,.05),1.7);}
void main(){
 vec2 p=gl_FragCoord.xy;
 float d=smin(smin(length(p-B[0].xy)-B[0].z,length(p-B[1].xy)-B[1].z,K),length(p-B[2].xy)-B[2].z,K);
 for(int i=0;i<3;i++){d=smin(d,length(p-Tf[i].xy)-Tf[i].z,K*.3);}
 float n=hash(p+floor(T*20.));
 float w0=wt(p,B[0]),w1=wt(p,B[1]),w2=wt(p,B[2]);
 vec3 col=(C0*w0+C1*w1+C2*w2)/(w0+w1+w2)+(n-.5)*.08;
 float s=E.z;
 float de=min(eye(p-E.xy-vec2(-11.*s,0.),6.5*s,2.*s),eye(p-E.xy-vec2(11.*s,0.),6.5*s,2.*s));
 col=mix(col,vec3(.05),E.w*smoothstep(1.,-1.,de));
 float a=smoothstep(1.2,-1.2,d+(n-.5));
 gl_FragColor=vec4(col*a,1.);
}`;

  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    box.classList.add("is-off");
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const name of ["T", "B", "Tf", "E", "BL", "K"]) u[name] = gl.getUniformLocation(program, name);

  // Pose de personagem: deslocamento [x, y, raio] de cada bola em relação ao centro.
  const MERGED = [[-12, -14, 36], [11, 6, 44], [-9, 24, 27]];
  const SPLIT_R = [29, 41, 20];
  const balls = MERGED.map(([x, y, r]) => ({ x, y, r, vx: 0, vy: 0, vr: 0, tx: x, ty: y, tr: r }));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, dpr = 1, S = 1;
  let mode = "merged", until = performance.now() + 2500;
  let listening = false, dragged = null, press = null;
  let blink = 0, nextBlink = 1500, visible = true, raf = 0, last = performance.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.clientWidth;
    H = box.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    S = Math.min(1, H / 340, W / 360);
  }

  function setMerged() {
    balls.forEach((b, i) => { [b.tx, b.ty, b.tr] = MERGED[i]; });
  }
  function setSplit() {
    const angle = rnd(0, Math.PI * 2);
    balls.forEach((b, i) => {
      const a = angle + i * 2.1 + rnd(-0.5, 0.5);
      const d = rnd(45, 100);
      b.tx = Math.cos(a) * d;
      b.ty = Math.sin(a) * d * 0.7;
      b.tr = SPLIT_R[i];
    });
  }
  function choreo(now) {
    if (listening || dragged || reduce || now < until) return;
    if (mode === "merged") { mode = "split"; setSplit(); until = now + rnd(900, 1500); }
    else if (Math.random() < 0.4) { setSplit(); until = now + rnd(700, 1100); }
    else { mode = "merged"; setMerged(); until = now + rnd(2200, 3800); }
  }

  // Coordenadas do ponteiro no espaço do personagem (centro da caixa).
  function local(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left - W / 2) / S, (event.clientY - rect.top - H / 2) / S];
  }
  function setTip(text) { if (tip) tip.textContent = text; }

  canvas.addEventListener("pointerdown", event => {
    const [x, y] = local(event);
    let hit = null, best = Infinity;
    balls.forEach(b => {
      const dist = Math.hypot(x - b.x, y - b.y) - b.r;
      if (dist < 14 && dist < best) { best = dist; hit = b; }
    });
    if (!hit) return;
    canvas.setPointerCapture(event.pointerId);
    press = { ball: hit, x, y };
    mode = "merged";
    setMerged();
    // Segurar sem mexer: modo "ouvindo".
    listening = true;
    setTip("Ouvindo…");
  });

  canvas.addEventListener("pointermove", event => {
    if (!press) return;
    const [x, y] = local(event);
    if (!dragged && Math.hypot(x - press.x, y - press.y) > 6) {
      // Arrastou: puxa um pedaço da bolinha.
      dragged = press.ball;
      listening = false;
      setTip("Solta que ela volta");
    }
    if (dragged) {
      dragged.tx = Math.max(-W / 2 / S + 20, Math.min(W / 2 / S - 20, x));
      dragged.ty = Math.max(-H / 2 / S + 20, Math.min(H / 2 / S - 20, y));
    }
  });

  function release() {
    if (!press) return;
    press = null;
    dragged = null;
    listening = false;
    mode = "merged";
    setMerged();
    until = performance.now() + 1800;
    setTip("Me segure para falar");
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    choreo(now);

    // Molas pouco amortecidas: passam do ponto e voltam, como gelatina.
    balls.forEach((b, i) => {
      let { tx, ty, tr } = b;
      if (listening) {
        const a = t * 5 + i * 2.1;
        tx += Math.cos(a) * 6; ty += Math.sin(a) * 6; tr *= 1 + 0.07 * Math.sin(t * 9 + i);
      }
      else if (mode === "merged" && !reduce && b !== dragged) {
        tx += Math.sin(t * 1.7 + i) * 2.5; ty += Math.cos(t * 1.3 + i * 2) * 2.5;
      }
      const k = 70, c = 7.5;
      b.vx += (k * (tx - b.x) - c * b.vx) * dt;
      b.vy += (k * (ty - b.y) - c * b.vy) * dt;
      b.vr += (k * (tr - b.r) - c * b.vr) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    });

    // Quão perto da pose de personagem (0..1): liga olhos e topete.
    let dist = 0;
    balls.forEach((b, i) => { dist += Math.hypot(b.x - MERGED[i][0], b.y - MERGED[i][1]); });
    const m = Math.max(0, Math.min(1, 1 - dist / 66));
    let mx = 0, my = 0, mw = 0;
    balls.forEach(b => { const w = b.r * b.r; mx += b.x * w; my += b.y * w; mw += w; });
    mx /= mw; my /= mw;

    nextBlink -= dt * 1000;
    if (nextBlink < 0) { blink = 1; nextBlink = rnd(2000, 4500); }
    blink = Math.max(0, blink - dt * 7);

    const px = s => s * S * dpr;
    const P = (x, y) => [(W / 2 + x * S) * dpr, (H - (H / 2 + y * S)) * dpr];
    const B = [], Tf = [];
    balls.forEach(b => { B.push(...P(b.x, b.y), px(b.r)); });
    [[-11, -1], [1, 1], [12, -2]].forEach(([ox, oy], i) => {
      Tf.push(...P(mx + ox, my - 44 + oy * 2 + Math.sin(t * 3 + i) * 1.5), px(9 + (i % 2) * 3) * m - (1 - m) * px(12));
    });
    const eye = P(mx + 2, my - 4);
    const blinkAmount = listening ? 0 : (blink > 0.5 ? 1 - (blink - 0.5) * 2 : blink * 2) * 0.9;

    gl.uniform1f(u.T, reduce ? 0 : t);
    gl.uniform3fv(u.B, B);
    gl.uniform3fv(u.Tf, Tf);
    gl.uniform4f(u.E, eye[0], eye[1], S * dpr, Math.max(0, (m - 0.55) / 0.45));
    gl.uniform1f(u.BL, blinkAmount);
    gl.uniform1f(u.K, px(24));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (visible) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  // Só anima quando a caixa está na tela.
  const observer = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (visible) start();
  });
  observer.observe(box);
  const sizer = new ResizeObserver(() => { resize(); start(); });
  sizer.observe(box);
  resize();
  start();
})();
