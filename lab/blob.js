(() => {
  "use strict";

  // Bolinha gelatinosa: seis bolhas que orbitam, se afastam e se juntam
  // (metaballs). Cada bolha é uma função de distância (SDF) e um
  // "smooth min" cola uma na outra. As cores se misturam em espaço linear
  // e uma luz suave, tirada do próprio campo, dá volume.
  const box = document.getElementById("blobBox");
  const canvas = document.getElementById("blobCanvas");
  if (!box || !canvas) return;

  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false });
  if (!gl) {
    box.classList.add("is-off");
    return;
  }

  const N = 6;
  const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FS = `precision highp float;
uniform float T;uniform float K;uniform float PX;uniform vec3 B[${N}];uniform vec3 C[${N}];
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float field(vec2 p){float d=length(p-B[0].xy)-B[0].z;for(int i=1;i<${N};i++){d=smin(d,length(p-B[i].xy)-B[i].z,K);}return d;}
void main(){
 vec2 p=gl_FragCoord.xy;
 float d=field(p);
 if(d>2.*PX){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 // cor: cada bolha pesa por uma gaussiana da distância ao centro dela
 vec3 col=vec3(0.);float ws=0.;
 for(int i=0;i<${N};i++){float q=length(p-B[i].xy)/B[i].z;float w=exp(-q*q*2.4);col+=C[i]*w;ws+=w;}
 col/=max(ws,1e-5);
 // mistura de várias cores puxa pro cinza: devolve um pouco da saturação
 float lum=dot(col,vec3(.2126,.7152,.0722));
 col=max(mix(vec3(lum),col,1.25),0.);
 // volume: normal de cúpula a partir do gradiente do campo
 float e=1.5*PX;
 vec2 g=vec2(field(p+vec2(e,0.))-field(p-vec2(e,0.)),field(p+vec2(0.,e))-field(p-vec2(0.,e)));
 float h=clamp(-d/(34.*PX),0.,1.);h=sqrt(h*(2.-h));
 vec3 n=normalize(vec3(normalize(g+1e-6)*(1.-h),h+.08));
 vec3 L=normalize(vec3(-.45,.6,.75));
 float dif=max(dot(n,L),0.);
 float spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),28.);
 col*=.62+.5*dif;
 col+=spec*.22;
 col=pow(col,vec3(1./2.2));
 col+=(hash(p+floor(T*18.))-.5)*.035;
 float a=smoothstep(PX,-PX,d);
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
  for (const name of ["T", "K", "PX", "B", "C"]) u[name] = gl.getUniformLocation(program, name);

  // Paleta quente → fria. Convertida para linear antes de ir pro shader,
  // assim a mistura entre duas cores não fica "suja" no meio.
  const PALETTE = ["#ffc53d", "#ff7a2f", "#ff3d7f", "#a259ff", "#3d8bff", "#2fd8b5"];
  const toLinear = hex => [1, 3, 5].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
  gl.uniform3fv(u.C, PALETTE.flatMap(toLinear));

  // Cada bolha tem raio, fase e velocidade próprias; metade gira ao contrário,
  // então elas se cruzam em vez de andar em fila.
  const balls = PALETTE.map((_, i) => ({
    base: [34, 28, 31, 26, 30, 22][i],
    phase: i * (Math.PI * 2 / N) + 0.4 * Math.sin(i * 7.1),
    spin: (i % 2 ? -1 : 1) * (0.32 + 0.07 * i),
    wob: 0.6 + 0.17 * i,
    x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, dx: 0, dy: 0
  }));
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, dpr = 1, S = 1;
  let spread = 0.5, held = false, dragged = null, press = null;
  let visible = true, raf = 0, last = performance.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.clientWidth;
    H = box.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    S = Math.min(1, H / 340, W / 360);
  }

  // Alvo de cada bolha no instante t: órbita elíptica + ondulação lenta.
  function target(b, t, s) {
    const radius = (28 + 74 * s) * (0.78 + 0.22 * Math.sin(t * b.wob + b.phase * 2));
    const angle = b.phase + t * b.spin;
    const breathe = held ? 1 + 0.06 * Math.sin(t * 7 + b.phase) : 1 + 0.07 * Math.sin(t * b.wob * 1.6 + b.phase);
    return [
      Math.cos(angle) * radius * 1.2,
      Math.sin(angle) * radius * 0.78 + Math.sin(t * 0.7 + b.phase) * 5,
      b.base * (0.78 + 0.22 * s) * breathe
    ];
  }

  // Abertura geral (0 = tudo junto, 1 = espalhado), suave e sem saltos:
  // soma de senos lentos com frequências que não se repetem cedo.
  function autoSpread(t) {
    const w = 0.5 + 0.32 * Math.sin(t * 0.31) + 0.18 * Math.sin(t * 0.83 + 1.7);
    return Math.max(0, Math.min(1, w));
  }

  const now0 = performance.now() / 1000;
  balls.forEach(b => { [b.x, b.y, b.r] = target(b, now0, spread); });

  function local(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left - W / 2) / S, (event.clientY - rect.top - H / 2) / S];
  }

  canvas.addEventListener("pointerdown", event => {
    const [x, y] = local(event);
    let hit = null, best = Infinity;
    balls.forEach(b => {
      const dist = Math.hypot(x - b.x, y - b.y) - b.r;
      if (dist < 16 && dist < best) { best = dist; hit = b; }
    });
    if (!hit) return;
    canvas.setPointerCapture(event.pointerId);
    press = { ball: hit, x, y };
    held = true;
    start();
  });

  canvas.addEventListener("pointermove", event => {
    if (!press) return;
    const [x, y] = local(event);
    if (!dragged && Math.hypot(x - press.x, y - press.y) > 6) {
      dragged = press.ball;
      held = false;
    }
    if (dragged) {
      dragged.dx = Math.max(-W / 2 / S + 16, Math.min(W / 2 / S - 16, x));
      dragged.dy = Math.max(-H / 2 / S + 16, Math.min(H / 2 / S - 16, y));
    }
  });

  function release() {
    press = null;
    dragged = null;
    held = false;
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function frame(nowMs) {
    raf = 0;
    const dt = Math.min(0.033, (nowMs - last) / 1000);
    last = nowMs;
    const t = reduce ? now0 : nowMs / 1000;

    // Segurar junta tudo; soltar devolve ao ritmo automático, sem tranco.
    const goal = held ? 0 : autoSpread(t);
    spread += (goal - spread) * Math.min(1, dt * (held ? 4 : 1.6));

    balls.forEach(b => {
      let [tx, ty, tr] = target(b, t, spread);
      let k = 26;
      if (b === dragged) { tx = b.dx; ty = b.dy; k = 90; }
      const c = 2 * Math.sqrt(k) * 0.62; // abaixo do crítico: macio, com leve balanço
      b.vx += (k * (tx - b.x) - c * b.vx) * dt;
      b.vy += (k * (ty - b.y) - c * b.vy) * dt;
      b.vr += (40 * (tr - b.r) - 8 * b.vr) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    });

    const B = [];
    balls.forEach(b => {
      B.push((W / 2 + b.x * S) * dpr, (H - (H / 2 + b.y * S)) * dpr, b.r * S * dpr);
    });
    gl.uniform1f(u.T, t);
    gl.uniform1f(u.K, (22 + 8 * (1 - spread)) * S * dpr);
    gl.uniform1f(u.PX, dpr);
    gl.uniform3fv(u.B, B);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Com movimento reduzido, só redesenha enquanto alguém mexe nela.
    const settling = Math.abs(goal - spread) > 0.002 || balls.some(b => Math.hypot(b.vx, b.vy) > 0.5);
    if (visible && (!reduce || press || settling)) raf = requestAnimationFrame(frame);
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
