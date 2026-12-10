(() => {
  "use strict";

  // Bolinha gelatinosa (metaballs): parada, é uma massa só com as cores
  // girando por dentro. O toque é que separa: tocar arranca as cores para
  // fora, arrastar puxa uma, segurar e soltar explode. Os pedaços voam,
  // freiam, ficam um instante soltos e voltam para se fundir.
  // Cada bolha é uma SDF esticada na direção em que anda; um "smooth min"
  // cola tudo. Cores misturadas em espaço linear, luz tirada do campo.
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
 for(int i=0;i<${N};i++){float q=rho(p,B[i],V[i]);float w=exp(-q*q*3.4);col+=C[i]*w;ws+=w;}
 col/=max(ws,1e-5);
 float lum=dot(col,vec3(.2126,.7152,.0722));
 col=max(mix(vec3(lum),col,1.35),0.);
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

  const PALETTE = ["#ff3d7f", "#a259ff", "#ff7a2f", "#ffc53d", "#3d8bff", "#2fd8b5"];
  const toLinear = hex => [1, 3, 5].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
  gl.uniform3fv(u.C, PALETTE.flatMap(toLinear));

  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Cada cor tem um lugar dentro da massa (órbita pequena) que gira devagar,
  // então mesmo parada a bolinha muda de forma e as cores escorrem.
  const balls = PALETTE.map((_, i) => ({
    base: [30, 27, 26, 25, 22, 20][i],
    ang: i * (Math.PI * 2 / 6),
    orbit: [15, 20, 17, 22, 19, 16][i],
    spin: (i % 2 ? -1 : 1) * (0.5 + 0.08 * i),
    phase: i * 1.7,
    x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0,
    free: 0,      // segundos solta (sem puxar de volta) depois de arrancada
    gx: 0, gy: 0  // alvo enquanto o dedo segura
  }));

  let W = 0, H = 0, dpr = 1, S = 1;
  let visible = true, raf = 0, last = performance.now(), clock = 0;
  // Gesto atual: tocou em cima (press), está arrastando uma cor (grab),
  // ou passando o dedo pela caixa (brush).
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

  function home(b, t) {
    const a = b.ang + t * b.spin;
    const o = b.orbit * (1 + 0.3 * Math.sin(t * 1.1 + b.phase));
    return [Math.cos(a) * o * 1.15 + Math.sin(t * 0.4) * 6, Math.sin(a) * o + Math.cos(t * 0.33) * 4];
  }

  // Empurra uma cor para longe do ponto (x, y).
  function fling(b, x, y, power) {
    let dx = b.x - x, dy = b.y - y;
    let len = Math.hypot(dx, dy);
    if (len < 4) { const a = rnd(0, Math.PI * 2); dx = Math.cos(a); dy = Math.sin(a); len = 1; }
    const speed = power * rnd(0.75, 1.25);
    // Um leve desvio lateral faz cada pedaço sair numa curva diferente.
    const side = rnd(-0.35, 0.35);
    const ux = dx / len, uy = dy / len;
    b.vx += (ux - uy * side) * speed;
    b.vy += (uy + ux * side) * speed;
    b.free = Math.max(b.free, rnd(0.28, 0.6) * Math.min(1.4, power / 700));
  }

  function burst(x, y, charge) {
    const power = 520 + 780 * charge;
    balls.forEach(b => {
      const near = Math.max(0.35, 1 - Math.hypot(b.x - x, b.y - y) / 140);
      fling(b, x, y, power * near);
    });
  }

  function step(dt) {
    clock += dt;
    const t = clock;
    const charging = gesture && gesture.kind === "press" ? Math.min(1, (t - gesture.t0) / 1.2) : 0;

    balls.forEach((b, i) => {
      const [hx, hy] = home(b, t);
      if (gesture && gesture.kind === "grab" && gesture.ball === b) {
        // Segue o dedo com uma mola firme.
        const w = 16, z = 0.8;
        b.vx += (w * w * (b.gx - b.x) - 2 * z * w * b.vx) * dt;
        b.vy += (w * w * (b.gy - b.y) - 2 * z * w * b.vy) * dt;
      }
      else if (b.free > 0) {
        // Solta: só atrito, então ela freia e fica um instante parada no ar.
        b.free -= dt;
        const drag = Math.exp(-4.2 * dt);
        b.vx *= drag; b.vy *= drag;
      }
      else {
        // Volta pra casa; a mola endurece aos poucos para a volta começar macia.
        b.pull = Math.min(1, (b.pull || 0) + dt * 2.5);
        const w = 4.6 * (0.45 + 0.55 * b.pull) * (1 + charging * 0.6), z = 0.78;
        const sx = hx * (1 - charging * 0.55), sy = hy * (1 - charging * 0.55);
        b.vx += (w * w * (sx - b.x) - 2 * z * w * b.vx) * dt;
        b.vy += (w * w * (sy - b.y) - 2 * z * w * b.vy) * dt;
      }
      if (b.free > 0) b.pull = 0;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Paredes da caixa: quica de leve em vez de sumir.
      const lx = halfW() - b.r * 0.6, ly = halfH() - b.r * 0.6;
      if (b.x > lx) { b.x = lx; b.vx = -Math.abs(b.vx) * 0.45; }
      if (b.x < -lx) { b.x = -lx; b.vx = Math.abs(b.vx) * 0.45; }
      if (b.y > ly) { b.y = ly; b.vy = -Math.abs(b.vy) * 0.45; }
      if (b.y < -ly) { b.y = -ly; b.vy = Math.abs(b.vy) * 0.45; }

      // Segurando: a massa se comprime e treme, carregando a explosão.
      const tr = b.base * (1 + 0.05 * Math.sin(t * 2 + b.phase)) * (1 - charging * 0.12)
        * (1 + charging * 0.05 * Math.sin(t * 28 + i * 2));
      b.vr += (70 * (tr - b.r) - 12 * b.vr) * dt;
      b.r += b.vr * dt;
    });
  }

  function local(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left - W / 2) / S, (event.clientY - rect.top - H / 2) / S];
  }
  function hitTest(x, y) {
    let hit = null, best = Infinity;
    balls.forEach(b => {
      const dist = Math.hypot(x - b.x, y - b.y) - b.r;
      if (dist < 14 && dist < best) { best = dist; hit = b; }
    });
    return hit;
  }

  canvas.addEventListener("pointerdown", event => {
    const [x, y] = local(event);
    canvas.setPointerCapture(event.pointerId);
    const hit = hitTest(x, y);
    const now = performance.now();
    gesture = { kind: hit ? "press" : "brush", ball: hit, x0: x, y0: y, px: x, py: y, pt: now, fvx: 0, fvy: 0, t0: clock };
    start();
  });

  canvas.addEventListener("pointermove", event => {
    if (!gesture) return;
    const [x, y] = local(event);
    const now = performance.now();
    const dtm = Math.max(1, now - gesture.pt) / 1000;
    // Velocidade do dedo, suavizada.
    gesture.fvx = gesture.fvx * 0.6 + ((x - gesture.px) / dtm) * 0.4;
    gesture.fvy = gesture.fvy * 0.6 + ((y - gesture.py) / dtm) * 0.4;
    gesture.px = x; gesture.py = y; gesture.pt = now;

    if (gesture.kind === "press" && Math.hypot(x - gesture.x0, y - gesture.y0) > 7) {
      gesture.kind = "grab";
    }
    if (gesture.kind === "grab") {
      const b = gesture.ball;
      b.gx = Math.max(-halfW() + 16, Math.min(halfW() - 16, x));
      b.gy = Math.max(-halfH() + 16, Math.min(halfH() - 16, y));
    }
    else if (gesture.kind === "brush") {
      // Passar o dedo pela massa empurra as cores que ele atravessa.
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
      // Toque rápido separa; quanto mais tempo segurou, mais forte explode.
      burst(g.x0, g.y0, Math.min(1, (clock - g.t0) / 1.2));
    }
    else if (g.kind === "grab") {
      // Solta com a velocidade do dedo: dá pra arremessar.
      const b = g.ball;
      b.vx = g.fvx * 0.9; b.vy = g.fvy * 0.9;
      b.free = Math.min(0.6, 0.15 + Math.hypot(b.vx, b.vy) / 2500);
    }
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function draw() {
    const B = [], V = [];
    balls.forEach(b => {
      B.push((W / 2 + b.x * S) * dpr, (H - (H / 2 + b.y * S)) * dpr, b.r * S * dpr);
      // Estica na direção do movimento (y invertido no WebGL).
      const speed = Math.hypot(b.vx, b.vy);
      const stretch = Math.min(0.45, speed / 800);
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
    const moving = !reduce || gesture || balls.some(b => b.free > 0 || Math.hypot(b.vx, b.vy) > 2);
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

  balls.forEach(b => { [b.x, b.y] = home(b, 0); b.r = b.base; });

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
