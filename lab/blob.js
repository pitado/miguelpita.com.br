(() => {
  "use strict";

  // Bolinha de aquarela (metaballs). Parada, é uma massa só onde três cores
  // se fundem num degradê que escorre devagar. O toque arranca pedaços: cada
  // pedaço leva a sua cor pura e só volta a misturar quando encosta de novo.
  // A volta é magnética: quanto mais perto, mais forte o puxão, e a massa
  // também estica para buscar o pedaço.
  //
  // Técnica: cada bolha é uma SDF de elipse esticada na direção em que anda,
  // coladas por "smooth min". As cores se misturam em OKLab (degradê sem
  // cinza no meio), com os pesos deformados por ruído para parecer pigmento
  // escorrendo na água.
  const box = document.getElementById("blobBox");
  const canvas = document.getElementById("blobCanvas");
  const picker = document.getElementById("blobPicker");
  if (!box || !canvas) return;

  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false });
  if (!gl) {
    box.classList.add("is-off");
    if (picker) picker.hidden = true;
    return;
  }

  const N = 3;
  const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FS = `precision highp float;
uniform float T;uniform float K;uniform float PX;
uniform vec3 B[${N}];uniform vec3 V[${N}];uniform vec3 Q[${N}];
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float rho(vec2 p,vec3 b,vec3 v){
 vec2 q=p-b.xy;float a=1.+v.z;float al=dot(q,v.xy);float pe=length(q-al*v.xy);
 return length(vec2(al/a,pe*sqrt(a)))/b.z;
}
float sd(vec2 p,vec3 b,vec3 v){return (rho(p,b,v)-1.)*b.z/sqrt(1.+v.z);}
float field(vec2 p){float d=sd(p,B[0],V[0]);for(int i=1;i<${N};i++){d=smin(d,sd(p,B[i],V[i]),K);}return d;}
vec3 oklabToLinear(vec3 c){
 float l=c.x+.3963377774*c.y+.2158037573*c.z;
 float m=c.x-.1055613458*c.y-.0638541728*c.z;
 float s=c.x-.0894841775*c.y-1.2914855480*c.z;
 l=l*l*l;m=m*m*m;s=s*s*s;
 return vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,
  -1.2684380046*l+2.6097574011*m-.3413193965*s,
  -.0041960863*l-.7034186147*m+1.7076147010*s);
}
void main(){
 vec2 p=gl_FragCoord.xy;
 float d=field(p);
 if(d>2.*PX){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 // pigmento escorrendo: desloca o ponto de amostragem das cores com ruído lento
 vec2 np=p/(70.*PX);
 vec2 warp=vec2(vnoise(np+vec2(T*.12,0.)),vnoise(np+vec2(17.3,T*.1)))-.5;
 vec2 pw=p+warp*38.*PX;
 vec3 lab=vec3(0.);float ws=0.;
 for(int i=0;i<${N};i++){float q=rho(pw,B[i],V[i]);float w=exp(-q*q*.85);lab+=Q[i]*w;ws+=w;}
 lab/=max(ws,1e-5);
 // densidade irregular do pigmento e borda um pouco mais carregada
 float dens=vnoise(p/(26.*PX)+T*.05)*.6+vnoise(p/(9.*PX))*.4;
 lab.x+=(dens-.5)*.045;
 lab.x-=.05*smoothstep(-16.*PX,0.,d);
 lab.yz*=1.+.12*smoothstep(-16.*PX,0.,d);
 vec3 col=max(oklabToLinear(lab),0.);
 // volume suave a partir do gradiente do campo
 float e=1.5*PX;
 vec2 g=vec2(field(p+vec2(e,0.))-field(p-vec2(e,0.)),field(p+vec2(0.,e))-field(p-vec2(0.,e)));
 float h=clamp(-d/(36.*PX),0.,1.);h=sqrt(h*(2.-h));
 vec3 n=normalize(vec3(normalize(g+1e-6)*(1.-h),h+.1));
 vec3 L=normalize(vec3(-.45,.6,.75));
 float dif=max(dot(n,L),0.);
 float spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),30.);
 col*=.72+.38*dif;
 col+=spec*.1;
 col=pow(col,vec3(1./2.2));
 col+=(hash(p+floor(T*24.))-.5)*.025;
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
    if (picker) picker.hidden = true;
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const name of ["T", "K", "PX", "B", "V", "Q"]) u[name] = gl.getUniformLocation(program, name);

  // Atalhos: três cores vizinhas no círculo cromático, cujo degradê passa
  // por tons que existem de verdade, sem cinza no meio.
  const PALETTES = {
    "por-do-sol": ["#ff4f6d", "#ff9455", "#ffd166"],
    "oceano": ["#2ee6d6", "#2f86ff", "#7a5cff"],
    "lavanda": ["#ff8ad8", "#b07cff", "#6cc8ff"],
    "aurora": ["#c6ff6b", "#2fdcae", "#2f8cff"],
    "cereja": ["#ff3f8e", "#c03bff", "#ff8a5c"]
  };
  const DEFAULT = "por-do-sol";

  function toOklab(hex) {
    const [r, g, b] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363355178 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    ];
  }

  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Uma bolha por cor: puxar uma bolha tira aquela cor inteira do degradê.
  const COLOR_OF = [0, 1, 2];
  const balls = COLOR_OF.map((ci, i) => ({
    ci,
    base: [42, 38, 36][i],
    ang: i * (Math.PI * 2 / N),
    orbit: [17, 19, 18][i],
    phase: i * 1.7,
    x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0,
    free: 0, pull: 1, away: false,
    gx: 0, gy: 0,
    lab: [0, 0, 0], labFrom: [0, 0, 0]
  }));

  // Troca de cores com transição suave.
  let mixT = 1;
  function applyColors(hexes, instant) {
    const labs = hexes.map(toOklab);
    balls.forEach(b => {
      b.labFrom = instant ? labs[b.ci] : b.lab.slice();
      b.labTo = labs[b.ci];
      if (instant) b.lab = labs[b.ci].slice();
    });
    mixT = instant ? 1 : 0;
    start();
  }

  let W = 0, H = 0, dpr = 1, S = 1;
  let visible = true, raf = 0, last = performance.now(), clock = 0;
  let gesture = null;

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

  // Lugar de cada bolha dentro da massa: o anel inteiro gira devagar e
  // respira, então as regiões de cor escorrem uma sobre a outra.
  function home(b, t) {
    const a = b.ang + t * 0.35 + 0.25 * Math.sin(t * 0.7 + b.phase);
    const o = b.orbit * (1 + 0.25 * Math.sin(t * 0.9 + b.phase));
    return [Math.cos(a) * o * 1.1 + Math.sin(t * 0.4) * 5, Math.sin(a) * o + Math.cos(t * 0.33) * 4];
  }

  function fling(b, x, y, power) {
    let dx = b.x - x, dy = b.y - y;
    let len = Math.hypot(dx, dy);
    if (len < 4) { const a = rnd(0, Math.PI * 2); dx = Math.cos(a); dy = Math.sin(a); len = 1; }
    const speed = power * rnd(0.8, 1.2);
    const side = rnd(-0.35, 0.35);
    const ux = dx / len, uy = dy / len;
    b.vx += (ux - uy * side) * speed;
    b.vy += (uy + ux * side) * speed;
    b.free = Math.max(b.free, rnd(0.3, 0.55) * Math.min(1.4, power / 700));
  }

  function burst(x, y, charge) {
    const power = 520 + 760 * charge;
    balls.forEach(b => {
      const near = Math.max(0.35, 1 - Math.hypot(b.x - x, b.y - y) / 140);
      fling(b, x, y, power * near);
    });
  }

  // Ímã: puxão que cresce com o inverso do quadrado da distância.
  const MAGNET = 4.0e6;
  function step(dt) {
    clock += dt;
    const t = clock;
    const charging = gesture && gesture.kind === "press" ? Math.min(1, (t - gesture.t0) / 1.2) : 0;

    if (mixT < 1) {
      mixT = Math.min(1, mixT + dt * 1.6);
      const e = mixT * mixT * (3 - 2 * mixT);
      // Interpola em LCh (claridade, croma, matiz): a cor gira pelo círculo
      // cromático em vez de atravessar o cinza.
      balls.forEach(b => {
        const [L1, a1, b1] = b.labFrom, [L2, a2, b2] = b.labTo;
        const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2);
        const h1 = Math.atan2(b1, a1);
        let dh = Math.atan2(b2, a2) - h1;
        if (dh > Math.PI) dh -= Math.PI * 2;
        if (dh < -Math.PI) dh += Math.PI * 2;
        const L = L1 + (L2 - L1) * e, c = c1 + (c2 - c1) * e, h = h1 + dh * e;
        b.lab = [L, Math.cos(h) * c, Math.sin(h) * c];
      });
    }

    // Quem está longe do seu lugar na massa conta como "fora".
    const homes = balls.map(b => home(b, t));
    balls.forEach((b, i) => {
      const wasAway = b.away;
      b.away = Math.hypot(b.x - homes[i][0], b.y - homes[i][1]) > b.base * 1.5;
      // Encostou de volta: um tremor de gelatina.
      if (wasAway && !b.away) b.vr += 140;
    });

    const ax = new Array(N).fill(0), ay = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const a = balls[i], c = balls[j];
        if (!a.away && !c.away) continue;
        if (a.free > 0 || c.free > 0) continue;
        const dx = c.x - a.x, dy = c.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 240) continue;
        const near = Math.max(dist, (a.base + c.base) * 0.75);
        const f = MAGNET / (near * near);
        const ux = dx / dist, uy = dy / dist;
        // O pedaço solto é puxado com força; quem está na massa estica um pouco até ele.
        const fa = f * c.base * c.base / 900 * (a.away ? 1 : 0.4);
        const fc = f * a.base * a.base / 900 * (c.away ? 1 : 0.4);
        ax[i] += ux * fa; ay[i] += uy * fa;
        ax[j] -= ux * fc; ay[j] -= uy * fc;
      }
    }

    balls.forEach((b, i) => {
      const [hx, hy] = homes[i];
      if (gesture && gesture.kind === "grab" && gesture.ball === b) {
        const w = 16, z = 0.8;
        b.vx += (w * w * (b.gx - b.x) - 2 * z * w * b.vx) * dt;
        b.vy += (w * w * (b.gy - b.y) - 2 * z * w * b.vy) * dt;
      }
      else if (b.free > 0) {
        // Recém-arrancado: só atrito, ele freia e fica um instante no ar.
        b.free -= dt;
        b.pull = 0;
        const drag = Math.exp(-4 * dt);
        b.vx *= drag; b.vy *= drag;
      }
      else {
        b.pull = Math.min(1, b.pull + dt * 1.5);
        const w = (b.away ? 2.2 : 4.4) * (0.4 + 0.6 * b.pull) * (1 + charging * 0.6);
        const z = b.away ? 0.55 : 0.72;
        const sx = hx * (1 - charging * 0.55), sy = hy * (1 - charging * 0.55);
        b.vx += (w * w * (sx - b.x) - 2 * z * w * b.vx + ax[i] * b.pull) * dt;
        b.vy += (w * w * (sy - b.y) - 2 * z * w * b.vy + ay[i] * b.pull) * dt;
      }
      // Limite de velocidade para o ímã não "teleportar" no último quadro.
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1600) { b.vx *= 1600 / sp; b.vy *= 1600 / sp; }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      const lx = halfW() - b.r * 0.6, ly = halfH() - b.r * 0.6;
      if (b.x > lx) { b.x = lx; b.vx = -Math.abs(b.vx) * 0.45; }
      if (b.x < -lx) { b.x = -lx; b.vx = Math.abs(b.vx) * 0.45; }
      if (b.y > ly) { b.y = ly; b.vy = -Math.abs(b.vy) * 0.45; }
      if (b.y < -ly) { b.y = -ly; b.vy = Math.abs(b.vy) * 0.45; }

      const tr = b.base * (1 + 0.04 * Math.sin(t * 1.8 + b.phase)) * (1 - charging * 0.12)
        * (1 + charging * 0.05 * Math.sin(t * 28 + i * 2));
      b.vr += (90 * (tr - b.r) - 9 * b.vr) * dt;
      b.r += b.vr * dt;
    });
  }

  function local(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left - W / 2) / S, (event.clientY - rect.top - H / 2) / S];
  }
  // Pega a cor que está embaixo do dedo: a bolha com menor distância
  // relativa ao próprio raio (é a que mais pesa na cor daquele ponto).
  function hitTest(x, y) {
    let hit = null, best = Infinity;
    balls.forEach(b => {
      const q = Math.hypot(x - b.x, y - b.y) / b.r;
      if (q < best) { best = q; hit = b; }
    });
    return best < 1.45 ? hit : null;
  }

  canvas.addEventListener("pointerdown", event => {
    const [x, y] = local(event);
    canvas.setPointerCapture(event.pointerId);
    const hit = hitTest(x, y);
    gesture = { kind: hit ? "press" : "brush", ball: hit, x0: x, y0: y, px: x, py: y, pt: performance.now(), fvx: 0, fvy: 0, t0: clock };
    start();
  });

  canvas.addEventListener("pointermove", event => {
    if (!gesture) return;
    const [x, y] = local(event);
    const now = performance.now();
    const dtm = Math.max(4, now - gesture.pt) / 1000;
    gesture.fvx = gesture.fvx * 0.6 + ((x - gesture.px) / dtm) * 0.4;
    gesture.fvy = gesture.fvy * 0.6 + ((y - gesture.py) / dtm) * 0.4;
    gesture.px = x; gesture.py = y; gesture.pt = now;

    if (gesture.kind === "press" && Math.hypot(x - gesture.x0, y - gesture.y0) > 7) gesture.kind = "grab";
    if (gesture.kind === "grab") {
      const b = gesture.ball;
      b.gx = Math.max(-halfW() + 16, Math.min(halfW() - 16, x));
      b.gy = Math.max(-halfH() + 16, Math.min(halfH() - 16, y));
    }
    else if (gesture.kind === "brush") {
      const speed = Math.hypot(gesture.fvx, gesture.fvy);
      if (speed > 150) {
        balls.forEach(b => {
          if (Math.hypot(x - b.x, y - b.y) < b.r + 10 && b.free < 0.15) {
            b.vx += gesture.fvx * 0.55;
            b.vy += gesture.fvy * 0.55;
            b.free = rnd(0.25, 0.45);
          }
        });
      }
    }
  });

  function release() {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    if (g.kind === "press") {
      burst(g.x0, g.y0, Math.min(1, (clock - g.t0) / 1.2));
    }
    else if (g.kind === "grab") {
      const b = g.ball;
      b.vx = g.fvx * 0.9; b.vy = g.fvy * 0.9;
      b.free = Math.min(0.6, 0.15 + Math.hypot(b.vx, b.vy) / 2500);
    }
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function draw() {
    const B = [], V = [], Q = [];
    balls.forEach(b => {
      B.push((W / 2 + b.x * S) * dpr, (H - (H / 2 + b.y * S)) * dpr, b.r * S * dpr);
      const speed = Math.hypot(b.vx, b.vy);
      const stretch = Math.min(0.45, speed / 800);
      V.push(speed > 1 ? b.vx / speed : 1, speed > 1 ? -b.vy / speed : 0, stretch);
      Q.push(...b.lab);
    });
    gl.uniform1f(u.T, clock);
    gl.uniform1f(u.K, 32 * S * dpr);
    gl.uniform1f(u.PX, dpr);
    gl.uniform3fv(u.B, B);
    gl.uniform3fv(u.V, V);
    gl.uniform3fv(u.Q, Q);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(nowMs) {
    raf = 0;
    const elapsed = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    const moving = !reduce || gesture || mixT < 1 || balls.some(b => b.free > 0 || Math.hypot(b.vx, b.vy) > 2);
    if (moving) {
      // Passos fixos e pequenos: a física fica igual em 60 Hz ou 120 Hz.
      const sub = Math.max(1, Math.ceil(elapsed / (1 / 240)));
      for (let i = 0; i < sub; i++) step(elapsed / sub);
    }
    draw();
    if (visible && moving) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  // ---------- Círculo cromático ----------
  // Três marcadores, um por cor (matiz = ângulo, intensidade = distância do
  // centro). Com "cores vizinhas" ligado, o do meio gira o trio e as pontas
  // abrem ou fecham o leque, então o degradê continua suave.
  const wheel = document.getElementById("blobWheel");
  const harmony = document.getElementById("blobHarmony");
  const chips = picker ? picker.querySelectorAll("[data-chip]") : [];
  const HEX = /^#[0-9a-f]{6}$/i;
  let colors = PALETTES[DEFAULT].slice();
  let marks = [];

  function hsvToHex(h, s) {
    const f = n => { const k = (n + h / 60) % 6; return 1 - s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return "#" + [f(5), f(3), f(1)].map(c => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
  }
  function hexToHsv(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: max ? d / max : 0 };
  }
  const angDiff = (a, b) => ((b - a + 540) % 360) - 180;
  const spreadOf = () => (Math.abs(angDiff(marks[1].h, marks[0].h)) + Math.abs(angDiff(marks[1].h, marks[2].h))) / 2;

  function save() {
    try { localStorage.setItem("lab-bolinha-cores", JSON.stringify({ c: colors, h: !harmony || harmony.checked })); }
    catch (error) { /* sem storage, tudo bem */ }
  }

  function updateChips() {
    chips.forEach(chip => {
      const i = Number(chip.dataset.chip);
      chip.querySelector("i").style.background = colors[i];
      const code = picker.querySelector(`[data-chip-code="${i}"] code`);
      if (code) code.textContent = colors[i];
    });
  }

  // Desenhado em 90×90 e ampliado sem suavizar: fica pixelado, com as
  // cores arredondadas para a paleta "web-safe" de 216 cores dos anos 90.
  const WHEEL_PX = 90;
  let wheelImg = null;
  function drawWheel() {
    if (!wheel) return;
    const px = WHEEL_PX, R = px / 2;
    const ctx = wheel.getContext("2d");
    if (!wheelImg) {
      wheel.width = wheel.height = px;
      ctx.fillStyle = "#c0c0c0";
      ctx.fillRect(0, 0, px, px);
      wheelImg = ctx.getImageData(0, 0, px, px);
      const data = wheelImg.data;
      const safe = v => Math.round(v / 51) * 51;
      for (let y = 0; y < px; y++) {
        for (let x = 0; x < px; x++) {
          const dx = x + 0.5 - R, dy = y + 0.5 - R, dist = Math.hypot(dx, dy);
          if (dist > R - 0.5) continue;
          const hex = hsvToHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, dist / R);
          const o = (y * px + x) * 4;
          data[o] = safe(parseInt(hex.slice(1, 3), 16));
          data[o + 1] = safe(parseInt(hex.slice(3, 5), 16));
          data[o + 2] = safe(parseInt(hex.slice(5, 7), 16));
          data[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(wheelImg, 0, 0);
    const pos = m => [
      Math.round(R + Math.cos(m.h * Math.PI / 180) * m.s * (R - 3)),
      Math.round(R + Math.sin(m.h * Math.PI / 180) * m.s * (R - 3))
    ];
    // Linha pontilhada ligando o trio: o caminho do degradê.
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    marks.forEach((m, i) => { const [x, y] = pos(m); if (i) ctx.lineTo(x + 0.5, y + 0.5); else ctx.moveTo(x + 0.5, y + 0.5); });
    ctx.stroke();
    ctx.setLineDash([]);
    // Marcadores quadrados: borda preta, filete branco, a cor por dentro.
    marks.forEach((m, i) => {
      const [x, y] = pos(m);
      const r = i === 1 && (!harmony || harmony.checked) ? 4 : 3;
      ctx.fillStyle = "#000";
      ctx.fillRect(x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3);
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1);
      ctx.fillStyle = colors[i];
      ctx.fillRect(x - r + 1, y - r + 1, r * 2 - 1, r * 2 - 1);
    });
  }

  function setMarks(next, instant) {
    marks = next;
    colors = marks.map(m => hsvToHex(m.h, m.s));
    applyColors(colors, instant);
    updateChips();
    drawWheel();
  }

  function moveMark(i, h, sat) {
    if (!harmony || harmony.checked) {
      let center = marks[1].h, spread = spreadOf();
      if (i === 1) center = h;
      else spread = Math.max(12, Math.min(75, Math.abs(angDiff(center, h))));
      setMarks([
        { h: (center - spread + 360) % 360, s: sat },
        { h: center, s: sat },
        { h: (center + spread) % 360, s: sat }
      ], true);
    }
    else {
      const next = marks.map(m => ({ ...m }));
      next[i] = { h, s: sat };
      setMarks(next, true);
    }
  }

  if (wheel) {
    let dragging = -1;
    const point = event => {
      const rect = wheel.getBoundingClientRect(), R = rect.width / 2;
      const dx = event.clientX - rect.left - R, dy = event.clientY - rect.top - R;
      return { h: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(dx, dy) / R), dx, dy, R };
    };
    wheel.addEventListener("pointerdown", event => {
      const p = point(event);
      let best = Infinity;
      marks.forEach((m, i) => {
        const mx = Math.cos(m.h * Math.PI / 180) * m.s * p.R, my = Math.sin(m.h * Math.PI / 180) * m.s * p.R;
        const dist = Math.hypot(p.dx - mx, p.dy - my);
        if (dist < best) { best = dist; dragging = i; }
      });
      wheel.setPointerCapture(event.pointerId);
      moveMark(dragging, p.h, p.s);
    });
    wheel.addEventListener("pointermove", event => {
      if (dragging < 0) return;
      const p = point(event);
      moveMark(dragging, p.h, p.s);
    });
    const end = () => { if (dragging >= 0) { dragging = -1; save(); } };
    wheel.addEventListener("pointerup", end);
    wheel.addEventListener("pointercancel", end);
    // Teclado: setas giram o trio e mudam a intensidade.
    wheel.addEventListener("keydown", event => {
      const turn = { ArrowLeft: -6, ArrowRight: 6 }[event.key] || 0;
      const sat = { ArrowUp: 0.06, ArrowDown: -0.06 }[event.key] || 0;
      if (!turn && !sat) return;
      event.preventDefault();
      setMarks(marks.map(m => ({ h: (m.h + turn + 360) % 360, s: Math.max(0.1, Math.min(1, m.s + sat)) })), true);
      save();
    });
  }

  if (harmony) {
    harmony.addEventListener("change", () => {
      if (harmony.checked) {
        // Reorganiza o trio em volta da cor do meio.
        const spread = Math.max(12, Math.min(75, spreadOf()));
        const sat = (marks[0].s + marks[1].s + marks[2].s) / 3;
        const c = marks[1].h;
        setMarks([{ h: (c - spread + 360) % 360, s: sat }, { h: c, s: sat }, { h: (c + spread) % 360, s: sat }], false);
      }
      else drawWheel();
      save();
    });
  }

  if (picker) {
    picker.addEventListener("click", event => {
      const button = event.target.closest("[data-palette]");
      if (!button) return;
      colors = PALETTES[button.dataset.palette].slice();
      marks = colors.map(hexToHsv);
      applyColors(colors, false);
      updateChips();
      drawWheel();
      save();
    });
  }

  try {
    const stored = JSON.parse(localStorage.getItem("lab-bolinha-cores") || "null");
    if (stored && Array.isArray(stored.c) && stored.c.length === 3 && stored.c.every(c => HEX.test(c))) {
      colors = stored.c.map(c => c.toLowerCase());
      if (harmony && typeof stored.h === "boolean") harmony.checked = stored.h;
    }
  }
  catch (error) { /* sem storage ou valor inválido: usa o padrão */ }
  marks = colors.map(hexToHsv);
  balls.forEach(b => { [b.x, b.y] = home(b, 0); b.r = b.base; });
  applyColors(colors, true);
  updateChips();
  drawWheel();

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
