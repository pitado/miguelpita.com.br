(() => {
  "use strict";

  // Bolinha gelatinosa (metaballs): um corpo central de três bolhas que se
  // deforma o tempo todo e três satélites que saem voando, fazem curva,
  // param um instante e voltam para se fundir. Cada bolha é uma função de
  // distância (SDF) esticada na direção em que anda; um "smooth min" cola
  // tudo. Cores misturadas em espaço linear, luz tirada do próprio campo.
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
uniform float T;uniform float K;uniform float PX;
uniform vec3 B[${N}];uniform vec3 V[${N}];uniform vec3 C[${N}];
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
// distância normalizada a uma elipse: estica ao longo de V.xy por (1+V.z)
float rho(vec2 p,vec3 b,vec3 v){
 vec2 q=p-b.xy;float a=1.+v.z;float al=dot(q,v.xy);float pe=length(q-al*v.xy);
 return length(vec2(al/a,pe*sqrt(a)))/b.z;
}
float sd(vec2 p,vec3 b,vec3 v){return (rho(p,b,v)-1.)*b.z/sqrt(1.+v.z);}
float field(vec2 p){float d=sd(p,B[0],V[0]);for(int i=1;i<${N};i++){d=smin(d,sd(p,B[i],V[i]),K);}return d;}
void main(){
 vec2 p=gl_FragCoord.xy;
 float d=field(p);
 if(d>2.*PX){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec3 col=vec3(0.);float ws=0.;
 for(int i=0;i<${N};i++){float q=rho(p,B[i],V[i]);float w=exp(-q*q*2.2);col+=C[i]*w;ws+=w;}
 col/=max(ws,1e-5);
 float lum=dot(col,vec3(.2126,.7152,.0722));
 col=max(mix(vec3(lum),col,1.25),0.);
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
 col+=(hash(p+floor(T*24.))-.5)*.03;
 gl_FragColor=vec4(col*smoothstep(PX,-PX,d),1.);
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
  for (const name of ["T", "K", "PX", "B", "V", "C"]) u[name] = gl.getUniformLocation(program, name);

  // Corpo: rosa, violeta, laranja. Satélites: amarelo, azul, verde-água.
  // Tudo em linear para a mistura não ficar suja.
  const PALETTE = ["#ff3d7f", "#a259ff", "#ff7a2f", "#ffc53d", "#3d8bff", "#2fd8b5"];
  const toLinear = hex => [1, 3, 5].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
  gl.uniform3fv(u.C, PALETTE.flatMap(toLinear));

  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // role "core": gira devagar em volta do centro do corpo, sempre colado.
  // role "sat": escolhe pontos pela caixa e vai até eles com uma mola
  // quase crítica; como o próximo ponto chega antes de parar, faz curva.
  const balls = [
    { role: "core", base: 40, ang: 0.0, orbit: 13, spin: 0.9 },
    { role: "core", base: 34, ang: 2.1, orbit: 15, spin: 0.9 },
    { role: "core", base: 30, ang: 4.2, orbit: 12, spin: 0.9 },
    { role: "sat", base: 30 },
    { role: "sat", base: 19 },
    { role: "sat", base: 15 }
  ].map((b, i) => Object.assign(b, {
    x: 0, y: 0, r: b.base, vx: 0, vy: 0, vr: 0, tx: 0, ty: 0,
    next: 400 + i * 350, home: true, phase: i * 1.7
  }));

  let W = 0, H = 0, dpr = 1, S = 1;
  const core = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, next: 0 };
  let held = false, dragged = null, press = null;
  let visible = true, raf = 0, last = performance.now(), clock = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.clientWidth;
    H = box.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    S = Math.min(1, H / 340, W / 360);
  }
  const halfW = () => W / 2 / S, halfH = () => H / 2 / S;

  function pickSat(b, now) {
    const goOut = held ? false : (b.home ? Math.random() < 0.8 : Math.random() < 0.45);
    b.home = !goOut;
    if (goOut) {
      // Longe do corpo, mas dentro da caixa.
      const a = rnd(0, Math.PI * 2), dist = rnd(80, 150);
      b.tx = Math.max(-halfW() + b.base + 8, Math.min(halfW() - b.base - 8, core.x + Math.cos(a) * dist * 1.25));
      b.ty = Math.max(-halfH() + b.base + 8, Math.min(halfH() - b.base - 8, core.y + Math.sin(a) * dist * 0.8));
      b.next = now + rnd(700, 1500);
    }
    else {
      b.next = now + rnd(900, 1900);
    }
  }

  // Integra uma mola com frequência w e amortecimento z.
  function spring(o, tx, ty, w, z, dt) {
    o.vx += (w * w * (tx - o.x) - 2 * z * w * o.vx) * dt;
    o.vy += (w * w * (ty - o.y) - 2 * z * w * o.vy) * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
  }

  function step(dt, now) {
    clock += dt;
    const t = clock;

    // O corpo passeia devagar perto do centro.
    if (now > core.next) {
      core.tx = held ? 0 : rnd(-40, 40);
      core.ty = held ? 0 : rnd(-22, 22);
      core.next = now + rnd(1400, 2600);
    }
    spring(core, core.tx, core.ty, 2.2, 0.9, dt);

    balls.forEach((b, i) => {
      let tx, ty, w, z, tr = b.base;
      if (b === dragged) {
        tx = b.dx; ty = b.dy; w = 14; z = 0.75;
      }
      else if (b.role === "core") {
        const a = b.ang + t * b.spin * (held ? 3 : 1);
        const orbit = b.orbit * (1 + 0.35 * Math.sin(t * 1.3 + b.phase));
        tx = core.x + Math.cos(a) * orbit * 1.2;
        ty = core.y + Math.sin(a) * orbit;
        tr = b.base * (1 + 0.06 * Math.sin(t * 2.1 + b.phase)) * (held ? 1 + 0.07 * Math.sin(t * 9 + i) : 1);
        w = 6; z = 0.85;
      }
      else {
        if (now > b.next) pickSat(b, now);
        if (b.home) {
          // Volta e se enfia num lado do corpo, não exatamente no centro.
          tx = core.x + Math.cos(b.phase + t * 0.6) * 18;
          ty = core.y + Math.sin(b.phase + t * 0.6) * 14;
          tr = b.base * 0.85;
        }
        else {
          tx = b.tx; ty = b.ty;
          tr = b.base * (1 + 0.05 * Math.sin(t * 2.4 + b.phase));
        }
        w = 5.2; z = 0.82;
      }
      spring(b, tx, ty, w, z, dt);
      b.vr += (60 * (tr - b.r) - 12 * b.vr) * dt;
      b.r += b.vr * dt;
    });
  }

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
    const now = performance.now();
    balls.forEach(b => { if (b.role === "sat") { b.home = true; b.next = now + 99999; } });
    core.next = 0;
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
      dragged.dx = Math.max(-halfW() + 16, Math.min(halfW() - 16, x));
      dragged.dy = Math.max(-halfH() + 16, Math.min(halfH() - 16, y));
    }
  });

  function release() {
    if (!press) return;
    press = null;
    dragged = null;
    held = false;
    const now = performance.now();
    balls.forEach((b, i) => { if (b.role === "sat") b.next = now + 500 + i * 250; });
    core.next = 0;
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function draw() {
    const B = [], V = [];
    balls.forEach(b => {
      B.push((W / 2 + b.x * S) * dpr, (H - (H / 2 + b.y * S)) * dpr, b.r * S * dpr);
      // Estica na direção do movimento (y invertido no WebGL).
      const speed = Math.hypot(b.vx, b.vy);
      const stretch = Math.min(0.42, speed / 700);
      V.push(speed > 1 ? b.vx / speed : 1, speed > 1 ? -b.vy / speed : 0, stretch);
    });
    gl.uniform1f(u.T, clock);
    gl.uniform1f(u.K, 26 * S * dpr);
    gl.uniform1f(u.PX, dpr);
    gl.uniform3fv(u.B, B);
    gl.uniform3fv(u.V, V);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(nowMs) {
    raf = 0;
    const elapsed = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    if (!reduce || press) {
      // Passos fixos e pequenos: a física fica igual em 60 Hz ou 120 Hz.
      const sub = Math.max(1, Math.ceil(elapsed / (1 / 240)));
      for (let i = 0; i < sub; i++) step(elapsed / sub, nowMs);
    }
    draw();
    if (visible && (!reduce || press)) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  // Começa com tudo junto no centro.
  balls.forEach(b => { b.x = 0; b.y = 0; });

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
