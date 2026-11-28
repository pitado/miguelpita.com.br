(() => {
  "use strict";

  if (!window.MPAdaptiveArt) {
    console.error("V11.1 precisa carregar antes de grammar-v12.js.");
    return;
  }

  const VERSION = "mp-art-v12";
  const GRAMMARS = [
    "organic",
    "geological",
    "technical",
    "fragmented",
    "radial",
    "interference"
  ];

  // indices de GRAMMARS
  const GRAMMAR_WEIGHTS = [
    [0, 4], // organic
    [1, 3], // geological
    [2, 1], // technical
    [3, 1], // fragmented
    [4, 2], // radial
    [5, 2]  // interference
  ];

  const baseApi = window.MPAdaptiveArt;
  const baseCreateProfile = baseApi.createProfile.bind(baseApi);
  const baseTuneQuality = baseApi.tuneQualityFromRuntime.bind(baseApi);
  const baseResetIdentity = baseApi.resetIdentity.bind(baseApi);

  const clamp = (value, min, max) =>
    Math.min(max, Math.max(min, value));

  const lerp = (a, b, amount) =>
    a + (b - a) * amount;

  function mix32(value) {
    let hash = value >>> 0;
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x7feb352d);
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x846ca68b);
    hash ^= hash >>> 16;
    return hash >>> 0;
  }

  // Fallback local do gerador V13. Em produção a camada consome
  // profile.random (o mesmo xoshiro128** que atravessa a pilha);
  // isto só existe para quando a camada roda isolada, sem base.
  function localRandom(words) {
    let s0 = words[0] >>> 0;
    let s1 = words[1] >>> 0;
    let s2 = words[2] >>> 0;
    let s3 = words[3] >>> 0;

    if (!(s0 | s1 | s2 | s3)) {
      s0 = 0x9e3779b9;
      s1 = 0x243f6a88;
      s2 = 0xb7e15162;
      s3 = 0x85a308d3;
    }

    const step = () => {
      const mixed = Math.imul(s1, 5);
      const rotated = ((mixed << 7) | (mixed >>> 25)) >>> 0;
      const result = Math.imul(rotated, 9) >>> 0;
      const shifted = (s1 << 9) >>> 0;

      s2 = (s2 ^ s0) >>> 0;
      s3 = (s3 ^ s1) >>> 0;
      s1 = (s1 ^ s2) >>> 0;
      s0 = (s0 ^ s3) >>> 0;
      s2 = (s2 ^ shifted) >>> 0;
      s3 = ((s3 << 11) | (s3 >>> 21)) >>> 0;

      return result;
    };

    // mesmo aquecimento do gerador base.
    for (let i = 0; i < 12; i++) step();

    const uint32 = step;

    const unit = () => uint32() / 4294967296;

    const api = {
      uint32,
      unit,
      between: (min, max) => lerp(min, max, unit()),
      int(bound) {
        const size = Math.floor(bound);
        if (!(size > 1)) return 0;
        const limit = 4294967296 - (4294967296 % size);
        let value = uint32();
        while (value >= limit) value = uint32();
        return value % size;
      },
      pick: list => list[api.int(list.length)],
      weighted(entries) {
        let total = 0;
        for (let i = 0; i < entries.length; i++) total += entries[i][1];
        let ticket = unit() * total;
        for (let i = 0; i < entries.length; i++) {
          ticket -= entries[i][1];
          if (ticket <= 0) return entries[i][0];
        }
        return entries[entries.length - 1][0];
      },
      chance: probability => unit() < probability,
      sign: () => (unit() < 0.5 ? -1 : 1)
    };

    return api;
  }

  function randomFor(profile) {
    if (profile?.random?.between) {
      return profile.random;
    }

    const root = (
      profile?.identity?.hash ??
      profile?.identity?.detailHash ??
      0x9e3779b9
    ) >>> 0;

    return localRandom(
      profile?.identity?.state || [
        mix32(root ^ 0x243f6a88),
        mix32(root ^ 0x85a308d3),
        mix32(root ^ 0x13198a2e),
        mix32(root ^ 0x03707344)
      ]
    );
  }

  function readGrammarOverride() {
    try {
      const raw = new URLSearchParams(window.location.search)
        .get("artGrammar")
        ?.trim()
        .toLowerCase();

      if (!raw) return null;

      if (/^\d+$/.test(raw)) {
        const index = Number.parseInt(raw, 10);
        return Number.isInteger(index) && index >= 0 && index < GRAMMARS.length
          ? index
          : null;
      }

      const index = GRAMMARS.indexOf(raw);
      return index >= 0 ? index : null;
    }
    catch {
      return null;
    }
  }

  function chooseGrammar(random) {
    const override = readGrammarOverride();
    if (override !== null) return override;

    // V14: pesos puxam para as gramaticas de leitura organica.
    // technical (cristal) e fragmented (filamento) continuam
    // existindo, mas viraram raridade em vez de 1 em cada 3.
    return random.weighted(GRAMMAR_WEIGHTS);
  }

  // Gerador reproduzível, derivado do estado: tuneQualityFromRuntime
  // roda a cada medição de FPS e não pode consumir o gerador vivo,
  // senão a qualidade derivaria a cada quadro medido.
  function derivedRandom(profile, salt) {
    const state = profile?.identity?.state;
    const root = (
      profile?.identity?.hash ??
      profile?.identity?.detailHash ??
      1
    ) >>> 0;

    const words = state
      ? [
          mix32(state[0] ^ salt),
          mix32(state[1] ^ Math.imul(salt, 0x9e3779b1)),
          mix32(state[2] ^ Math.imul(salt, 0x85ebca6b)),
          mix32(state[3] ^ Math.imul(salt, 0xc2b2ae35))
        ]
      : [
          mix32(root ^ salt),
          mix32(root ^ Math.imul(salt, 0x9e3779b1)),
          mix32(root ^ Math.imul(salt, 0x85ebca6b)),
          mix32(root ^ Math.imul(salt, 0xc2b2ae35))
        ];

    return localRandom(words);
  }

  function cloneGeometry(geometry) {
    return {
      ...geometry,
      masses: [...geometry.masses],
      massMeta: [...geometry.massMeta],
      cavities: [...geometry.cavities],
      cavityMeta: [...geometry.cavityMeta],
      backgroundColor: [...geometry.backgroundColor],
      lineColor: [...geometry.lineColor],
      accentColor: [...geometry.accentColor]
    };
  }

  function channelLuminance(channel) {
    const value = clamp(channel, 0, 1);
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(color) {
    return (
      0.2126 * channelLuminance(color[0]) +
      0.7152 * channelLuminance(color[1]) +
      0.0722 * channelLuminance(color[2])
    );
  }

  function rgbToHsl(color) {
    const [r, g, b] = color;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;

    if (d === 0) return { h: 0, s: 0, l };

    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;

    return {
      h: h * 360,
      s: l > 0.5 ? d / (2 - max - min) : d / (max + min),
      l
    };
  }

  function hslToRgb(hue, saturation, lightness) {
    const h = (((hue % 360) + 360) % 360) / 60;
    const sat = clamp(saturation, 0, 1);
    const li = clamp(lightness, 0, 1);
    const c = (1 - Math.abs(2 * li - 1)) * sat;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = li - c / 2;

    let r = 0, g = 0, b = 0;
    if (h < 1) { r = c; g = x; }
    else if (h < 2) { r = x; g = c; }
    else if (h < 3) { g = c; b = x; }
    else if (h < 4) { g = x; b = c; }
    else if (h < 5) { r = x; b = c; }
    else { r = c; b = x; }

    return [r + m, g + m, b + m];
  }

  /* Antes: transformColor empurrava os canais para longe de 0.5 com
     vies sempre negativo, ou seja, escurecia — e num fundo escuro
     jogava a linha PARA DENTRO do fundo.

     Depois: deepen mexia nos canais RGB crus. Funcionava para o
     contraste, mas empurrar canal para 0 ou para 1 DESSATURA por
     construcao, que e o oposto da direcao "cores fortes".

     Agora mexe so na luminosidade, em HSL. Matiz e saturacao
     atravessam a gramatica intactos. */
  function deepen(color, background, amount) {
    const overDark = relativeLuminance(background) < 0.22;
    const tone = rgbToHsl(color);
    const lightness = overDark
      ? tone.l + amount * (1 - tone.l)
      : tone.l - amount * tone.l;

    return hslToRgb(tone.h, tone.s, lightness);
  }

  // Piso de saturacao da paleta, re-aplicado depois das
  // transformacoes desta camada. Vem da base; o literal e so para
  // quando a camada roda isolada nos testes.
  const SATURATION_FLOOR = baseApi.SATURATION_FLOOR || {
    background: 0.08,
    line: 0.12,
    accent: 0.30
  };

  function keepVivid(color, floor) {
    const tone = rgbToHsl(color);

    return tone.s >= floor
      ? color
      : hslToRgb(tone.h, floor, tone.l);
  }

  function desaturate(color, amount) {
    const gray = color[0] * 0.299 + color[1] * 0.587 + color[2] * 0.114;
    return color.map(channel => lerp(channel, gray, amount));
  }

  const LIMITS = baseApi.LIMITS || { maxMasses: 14, maxCavities: 6 };

  function forEachMass(geometry, callback) {
    const count = clamp(geometry.activeMasses || 6, 0, LIMITS.maxMasses);
    for (let index = 0; index < count; index++) {
      callback(index, index * 4);
    }
  }

  function forEachCavity(geometry, callback) {
    const count = clamp(geometry.activeCavities || 3, 0, LIMITS.maxCavities);
    for (let index = 0; index < count; index++) {
      callback(index, index * 4);
    }
  }

  /* =========================================================
     GRAMÁTICA DENTRO DO ARQUÉTIPO (V13)

     Cada gramática fixava faixas absolutas: organic punha
     flowStrength entre 0,13 e 0,23, technical entre 0,018 e 0,050,
     e assim por diante. Isso sobrescrevia por completo o arquétipo
     de energia decidido acima e devolvia toda peça daquela
     gramática para a mesma região.

     Agora a gramática guarda só o seu caráter RELATIVO: uma posição
     dentro da faixa do arquétipo. `organic` continua sendo das mais
     fluidas e `technical` das mais contidas, mas uma organic calma
     e uma organic violenta deixam de ser a mesma peça.
  ========================================================= */

  const ENERGY_FALLBACK = {
    flow: [0.02, 0.24], warp: [0.012, 0.16], fault: [0, 0.22],
    fold: [0.006, 0.12], speed: [0.4, 1.7], breathing: [0.004, 0.05]
  };

  function within(geometry, key, rng, lo, hi) {
    const range =
      geometry.archetypeRanges?.energy?.[key] || ENERGY_FALLBACK[key];

    return range[0] + (range[1] - range[0]) * rng.between(lo, hi);
  }

  function applyOrganic(geometry, rng) {
    geometry.renderMode = 0;
    geometry.flowStrength = within(geometry, "flow", rng, 0.62, 1.0);
    geometry.flowX = rng.between(0.7, 2.8);
    geometry.flowY = rng.between(0.7, 3.2);
    geometry.warpA = within(geometry, "warp", rng, 0.66, 1.0);
    geometry.warpB = within(geometry, "warp", rng, 0.50, 0.88);
    geometry.warpScaleA = rng.between(0.65, 1.8);
    geometry.warpScaleB = rng.between(1.2, 3.0);
    geometry.faultStrength = within(geometry, "fault", rng, 0.0, 0.22);
    geometry.foldFrequencyA = rng.between(0.8, 2.5);
    geometry.foldFrequencyB = rng.between(1.2, 3.4);
    geometry.foldStrengthA = within(geometry, "fold", rng, 0.64, 1.0);
    geometry.foldStrengthB = within(geometry, "fold", rng, 0.38, 0.76);
    geometry.asymmetry = rng.between(0.58, 0.92);

    forEachMass(geometry, (_index, offset) => {
      geometry.masses[offset] += rng.between(-0.08, 0.08);
      geometry.masses[offset + 1] += rng.between(-0.07, 0.07);
      geometry.masses[offset + 2] *= rng.between(1.05, 1.34);
      geometry.masses[offset + 3] *= rng.between(0.95, 1.28);
      geometry.massMeta[offset] += rng.between(-0.34, 0.34);
      geometry.massMeta[offset + 1] += rng.between(-0.28, 0.28);
    });

    geometry.lineColor = deepen(geometry.lineColor, geometry.backgroundColor, 0.04);
    geometry.accentColor = deepen(geometry.accentColor, geometry.backgroundColor, 0.06);
  }

  function applyGeological(geometry, rng) {
    geometry.renderMode = 5;
    geometry.faultStrength = within(geometry, "fault", rng, 0.70, 1.0);
    geometry.faultAngle = rng.between(-1.5, 1.5);
    geometry.faultOffset = rng.between(-0.30, 0.30);
    geometry.foldFrequencyA = rng.between(3.5, 7.0);
    geometry.foldFrequencyB = rng.between(4.5, 9.5);
    geometry.foldStrengthA = within(geometry, "fold", rng, 0.70, 1.0);
    geometry.foldStrengthB = within(geometry, "fold", rng, 0.44, 0.78);
    geometry.flowStrength = within(geometry, "flow", rng, 0.18, 0.48);
    geometry.warpA = within(geometry, "warp", rng, 0.20, 0.52);
    geometry.warpB = within(geometry, "warp", rng, 0.14, 0.42);
    geometry.asymmetry = rng.between(0.35, 0.74);

    forEachCavity(geometry, (_index, offset) => {
      geometry.cavities[offset + 2] *= rng.between(1.15, 1.65);
      geometry.cavities[offset + 3] *= rng.between(1.10, 1.55);
      geometry.cavityMeta[offset + 1] = clamp(
        geometry.cavityMeta[offset + 1] * rng.between(1.25, 1.70),
        0,
        0.62
      );
      geometry.cavityMeta[offset + 3] = clamp(
        geometry.cavityMeta[offset + 3] * rng.between(1.10, 1.45),
        0,
        0.94
      );
    });

    geometry.lineColor = deepen(geometry.lineColor, geometry.backgroundColor, 0.10);
    geometry.accentColor = deepen(geometry.accentColor, geometry.backgroundColor, 0.13);
  }

  function applyTechnical(geometry, rng) {
    geometry.renderMode = 1;
    geometry.flowStrength = within(geometry, "flow", rng, 0.0, 0.20);
    geometry.warpA = within(geometry, "warp", rng, 0.0, 0.18);
    geometry.warpB = within(geometry, "warp", rng, 0.0, 0.14);
    geometry.faultStrength = within(geometry, "fault", rng, 0.0, 0.16);
    geometry.foldStrengthA = within(geometry, "fold", rng, 0.0, 0.18);
    geometry.foldStrengthB = within(geometry, "fold", rng, 0.0, 0.12);
    geometry.asymmetry = rng.between(0.08, 0.30);

    forEachMass(geometry, (index, offset) => {
      const snap = geometry.archetypeRanges?.order?.snap || Math.PI / 4;
      geometry.massMeta[offset] =
        Math.round(geometry.massMeta[offset] / snap) * snap;
      geometry.massMeta[offset + 1] *= rng.between(0.25, 0.55);
      geometry.masses[offset + 2] *= index % 2 === 0 ? 1.15 : 0.88;
      geometry.masses[offset + 3] *= index % 2 === 0 ? 0.88 : 1.15;
    });

    /* A dessaturacao saiu de vez. Ela foi de 0,20/0,12 para
       0,06/0,03 e agora para zero: com "cores fortes em todas as
       variacoes", a gramatica technical expressa sobriedade pela
       geometria (angulos travados, pouco fluxo, pouca dobra), nao
       tirando cor. */
    geometry.lineColor = deepen(
      geometry.lineColor,
      geometry.backgroundColor,
      0.12
    );
    geometry.accentColor = deepen(
      geometry.accentColor,
      geometry.backgroundColor,
      0.14
    );
  }

  function applyFragmented(geometry, rng) {
    geometry.renderMode = 3;
    geometry.flowStrength = within(geometry, "flow", rng, 0.46, 0.82);
    geometry.warpA = within(geometry, "warp", rng, 0.34, 0.72);
    geometry.warpB = within(geometry, "warp", rng, 0.24, 0.62);
    geometry.faultStrength = within(geometry, "fault", rng, 0.56, 0.94);
    geometry.foldFrequencyA = rng.between(5.0, 9.0);
    geometry.foldFrequencyB = rng.between(6.0, 11.0);
    geometry.foldStrengthA = within(geometry, "fold", rng, 0.40, 0.76);
    geometry.foldStrengthB = within(geometry, "fold", rng, 0.22, 0.58);
    geometry.asymmetry = rng.between(0.64, 0.96);

    forEachMass(geometry, (index, offset) => {
      const x = geometry.masses[offset];
      const y = geometry.masses[offset + 1];
      const push = rng.between(1.12, 1.42);
      geometry.masses[offset] = x * push + rng.between(-0.12, 0.12);
      geometry.masses[offset + 1] = y * push + rng.between(-0.10, 0.10);
      geometry.masses[offset + 2] *= rng.between(0.70, 1.02);
      geometry.masses[offset + 3] *= rng.between(0.66, 0.98);
      geometry.massMeta[offset] += (index % 2 ? 1 : -1) * rng.between(0.24, 0.70);
      geometry.massMeta[offset + 1] += rng.between(-0.52, 0.52);
    });

    geometry.lineColor = deepen(geometry.lineColor, geometry.backgroundColor, 0.11);
    geometry.accentColor = deepen(geometry.accentColor, geometry.backgroundColor, 0.15);
  }

  function applyRadial(geometry, rng) {
    geometry.renderMode = 2;
    const centerX = rng.between(-0.14, 0.14);
    const centerY = rng.between(-0.10, 0.10);
    const radiusX = rng.between(0.42, 0.70);
    const radiusY = rng.between(0.30, 0.54);
    const phaseOffset = rng.between(-Math.PI, Math.PI);

    forEachMass(geometry, (index, offset) => {
      const angle = phaseOffset + (index / Math.max(1, geometry.activeMasses)) * Math.PI * 2;
      geometry.masses[offset] = centerX + Math.cos(angle) * radiusX * rng.between(0.72, 1.0);
      geometry.masses[offset + 1] = centerY + Math.sin(angle) * radiusY * rng.between(0.72, 1.0);
      geometry.masses[offset + 2] *= rng.between(0.78, 1.16);
      geometry.masses[offset + 3] *= rng.between(0.78, 1.16);
      geometry.massMeta[offset] = angle + Math.PI / 2;
      geometry.massMeta[offset + 1] *= 0.35;
    });

    if ((geometry.activeCavities || 0) > 0) {
      geometry.cavities[0] = centerX;
      geometry.cavities[1] = centerY;
      geometry.cavities[2] = rng.between(0.11, 0.24);
      geometry.cavities[3] = rng.between(0.09, 0.20);
      geometry.cavityMeta[1] = rng.between(0.34, 0.58);
      geometry.cavityMeta[3] = rng.between(0.54, 0.88);
    }

    geometry.flowStrength = within(geometry, "flow", rng, 0.26, 0.58);
    geometry.warpA = within(geometry, "warp", rng, 0.12, 0.44);
    geometry.warpB = within(geometry, "warp", rng, 0.12, 0.44);
    geometry.faultStrength = within(geometry, "fault", rng, 0.0, 0.14);
    geometry.asymmetry = rng.between(0.16, 0.42);
  }

  function applyInterference(geometry, rng) {
    geometry.renderMode = 4;
    geometry.flowStrength = within(geometry, "flow", rng, 0.72, 1.0);
    geometry.flowX = rng.between(4.5, 8.0);
    geometry.flowY = rng.between(4.5, 8.5);
    geometry.warpA = within(geometry, "warp", rng, 0.52, 0.90);
    geometry.warpB = within(geometry, "warp", rng, 0.42, 0.84);
    geometry.warpScaleA = rng.between(2.8, 5.5);
    geometry.warpScaleB = rng.between(4.0, 8.0);
    geometry.faultStrength = within(geometry, "fault", rng, 0.22, 0.60);
    geometry.foldFrequencyA = rng.between(7.0, 13.0);
    geometry.foldFrequencyB = rng.between(8.0, 15.0);
    geometry.foldStrengthA = within(geometry, "fold", rng, 0.16, 0.50);
    geometry.foldStrengthB = within(geometry, "fold", rng, 0.14, 0.46);
    geometry.asymmetry = rng.between(0.44, 0.86);

    forEachMass(geometry, (index, offset) => {
      const band = (index - 2.5) * rng.between(0.10, 0.18);
      geometry.masses[offset] += band;
      geometry.masses[offset + 1] += Math.sin(index * 1.7) * rng.between(0.08, 0.18);
      geometry.massMeta[offset] += rng.between(-0.18, 0.18);
      geometry.massMeta[offset + 1] += rng.between(-0.38, 0.38);
    });

    geometry.lineColor = deepen(geometry.lineColor, geometry.backgroundColor, 0.12);
    geometry.accentColor = deepen(geometry.accentColor, geometry.backgroundColor, 0.16);
  }

  const geometryTransforms = [
    applyOrganic,
    applyGeological,
    applyTechnical,
    applyFragmented,
    applyRadial,
    applyInterference
  ];

  function applyQualityGrammar(quality, grammarIndex, rng) {
    const next = { ...quality };

    if (grammarIndex === 0) {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(0.72, 0.92), 20, 62));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(0.72, 0.92), 14, 44);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(0.78, 1.0), 4, 17);
      next.noiseWeight = clamp(next.noiseWeight * rng.between(1.08, 1.28), 0.45, 1.28);
      next.arcOpacity = clamp(next.arcOpacity * 0.50, 0.012, 0.050);
    }
    else if (grammarIndex === 1) {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(0.92, 1.12), 24, 68));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(0.88, 1.10), 18, 48);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(1.10, 1.34), 7, 20);
      next.microDetail = clamp(next.microDetail * rng.between(1.10, 1.36), 0.018, 0.080);
      next.arcOpacity = clamp(next.arcOpacity * 0.45, 0.010, 0.045);
    }
    else if (grammarIndex === 2) {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(0.62, 0.82), 18, 52));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(0.58, 0.78), 12, 34);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(0.70, 0.92), 4, 14);
      next.noiseWeight = clamp(next.noiseWeight * 0.62, 0.32, 0.85);
      next.arcOpacity = clamp(next.arcOpacity * rng.between(1.75, 2.35), 0.075, 0.18);
    }
    else if (grammarIndex === 3) {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(0.72, 0.94), 20, 58));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(0.70, 0.95), 14, 40);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(1.20, 1.50), 8, 22);
      next.noiseWeight = clamp(next.noiseWeight * rng.between(1.18, 1.45), 0.62, 1.38);
      next.arcOpacity = clamp(next.arcOpacity * 0.34, 0.008, 0.036);
    }
    else if (grammarIndex === 4) {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(0.55, 0.75), 16, 46));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(0.55, 0.76), 12, 32);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(0.62, 0.84), 4, 13);
      next.arcOpacity = clamp(next.arcOpacity * rng.between(2.0, 2.8), 0.09, 0.20);
      next.noiseWeight = clamp(next.noiseWeight * 0.72, 0.34, 0.92);
    }
    else {
      next.fineLineDensity = Math.round(clamp(next.fineLineDensity * rng.between(1.15, 1.45), 30, 78));
      next.secondaryLineDensity = clamp(next.secondaryLineDensity * rng.between(1.18, 1.50), 24, 58);
      next.structuralDensity = clamp(next.structuralDensity * rng.between(0.60, 0.82), 4, 13);
      next.noiseWeight = clamp(next.noiseWeight * rng.between(1.28, 1.58), 0.70, 1.48);
      next.microDetail = clamp(next.microDetail * rng.between(1.25, 1.55), 0.022, 0.085);
      next.arcOpacity = clamp(next.arcOpacity * 0.28, 0.006, 0.032);
    }

    return next;
  }

  /* =========================================================
     SUPERFICIE (V14)

     Ate a V13 toda peca era desenhada do mesmo jeito: tres
     camadas de linha fina com a mesma densidade relativa e
     opacidade fixa por cima do fundo chapado. Gramatica,
     topologia e paleta mudavam, mas o olho lia sempre "textura de
     curva de nivel fina", e por isso as pecas pareciam iguais.

     Agora cada peca sorteia tambem COMO e desenhada:
       contorno  linhas limpas, pouco preenchimento
       relevo    massas tonais suaves + poucas linhas largas
       terraco   faixas tonais em degrau, como mapa hipsometrico
       gravura   linha fina abundante, quase sem preenchimento
       aquarela  manchas tonais sem degrau, linha leve
     lineScale muda o espacamento das curvas por um fator de ate
     4x entre pecas: umas tem poucas curvas largas, outras muitas.
  ========================================================= */

  const SURFACES = {
    contorno: { weight: 4, lineScale: [0.70, 1.10], fill: [0.06, 0.16], terrace: [0.0, 0.2], fine: [0.85, 1.0], struct: [0.85, 1.0] },
    relevo: { weight: 3, lineScale: [0.38, 0.62], fill: [0.30, 0.48], terrace: [0.0, 0.25], fine: [0.30, 0.55], struct: [0.80, 1.0] },
    terraco: { weight: 2, lineScale: [0.30, 0.52], fill: [0.26, 0.42], terrace: [0.75, 1.0], fine: [0.15, 0.35], struct: [0.70, 0.95] },
    gravura: { weight: 2, lineScale: [1.05, 1.45], fill: [0.04, 0.14], terrace: [0.0, 0.1], fine: [1.0, 1.15], struct: [0.45, 0.70] },
    aquarela: { weight: 2, lineScale: [0.50, 0.85], fill: [0.34, 0.52], terrace: [0.0, 0.1], fine: [0.35, 0.60], struct: [0.35, 0.60] }
  };

  const SURFACE_NAMES = Object.keys(SURFACES);

  function readSurfaceOverride() {
    try {
      const raw = new URLSearchParams(window.location.search)
        .get("artSurface")
        ?.trim()
        .toLowerCase();

      return raw && SURFACES[raw] ? raw : null;
    }
    catch {
      return null;
    }
  }

  /* LINGUAGEM (V15). Superficie decide o tempero; linguagem decide
     o desenho. Com 5 linguagens x 5 superficies x 6 gramaticas,
     duas pecas raramente se parecem a primeira vista.
     styleCell: tamanho da celula em px (pontilhado) ou densidade
     dos tracos (hachura, fluxo). */
  const STYLES = {
    contorno: { index: 0, weight: 3, cell: [8, 8] },
    pontilhado: { index: 1, weight: 2, cell: [5.5, 11] },
    hachura: { index: 2, weight: 2, cell: [6, 13] },
    mancha: { index: 3, weight: 2, cell: [8, 8] },
    fluxo: { index: 4, weight: 2, cell: [6, 14] },
    // Fora do sorteio ponderado de proposito: entra por um dado
    // derivado (ver applyStyle) para nao mudar as pecas ja existentes.
    celulas: { index: 5, weight: 0, cell: [3.5, 7.5] }
  };

  const CELL_CHANCE = 0.16;

  const STYLE_NAMES = Object.keys(STYLES);

  function readStyleOverride() {
    try {
      const raw = new URLSearchParams(window.location.search)
        .get("artStyle")
        ?.trim()
        .toLowerCase();

      return raw && STYLES[raw] ? raw : null;
    }
    catch {
      return null;
    }
  }

  function applyStyle(geometry, rng) {
    let name = readStyleOverride() ||
      rng.weighted(STYLE_NAMES.filter(key => STYLES[key].weight > 0).map(key => [key, STYLES[key].weight]));

    // Estilhaco com faixas chapadas ou fios ficava "jogado": cortes
    // duros sem leitura. Ali a peca troca para uma linguagem de
    // traco. Troca, nao re-sorteio, para as outras pecas nao mudarem.
    if (geometry.topology === "shards" && !readStyleOverride()) {
      if (name === "mancha") name = "hachura";
      else if (name === "fluxo") name = "pontilhado";
    }

    // Cratera tem o miolo plano: em mancha virava um borrao chapado.
    if (geometry.topology === "crater" && name === "mancha" && !readStyleOverride()) {
      name = "hachura";
    }

    // Papel claro so ficou bom em pontilhado e fluxo; com curva fina
    // ou hachura lia como rascunho apagado.
    if (geometry.paletteRegime === "papel" && !readStyleOverride()) {
      if (name === "contorno" || name === "hachura") {
        name = geometry.topology === "shards" ? "pontilhado" : "fluxo";
      }
    }
    const spec = STYLES[name];

    geometry.styleName = name;
    geometry.style = spec.index;
    geometry.styleAngle = rng.between(0, Math.PI);
    geometry.styleCell = rng.between(spec.cell[0], spec.cell[1]);

    // Celulas (V15.1): dado tirado dos valores ja sorteados, sem
    // consumir o gerador.
    const roll = (geometry.styleAngle * 1000.37) % 1;
    const forced = readStyleOverride();
    if (forced === "celulas" || (!forced && roll < CELL_CHANCE && geometry.topology !== "shards")) {
      const cells = STYLES.celulas;
      const unit = (geometry.styleAngle / Math.PI * 7.31) % 1;
      geometry.styleName = "celulas";
      geometry.style = cells.index;
      geometry.styleCell = cells.cell[0] + (cells.cell[1] - cells.cell[0]) * unit;
      return;
    }

    // Mancha le melhor com faixas largas, mas nao tao poucas que
    // sobrem areas chapadas enormes.
    if (name === "mancha") {
      geometry.lineScale = rng.between(0.46, 0.72);
    }
  }

  function applySurface(geometry, rng) {
    const name = readSurfaceOverride() ||
      rng.weighted(SURFACE_NAMES.map(key => [key, SURFACES[key].weight]));
    const spec = SURFACES[name];

    geometry.surface = name;
    geometry.lineScale = rng.between(spec.lineScale[0], spec.lineScale[1]);
    geometry.fillAmount = rng.between(spec.fill[0], spec.fill[1]);
    geometry.terrace = rng.between(spec.terrace[0], spec.terrace[1]);
    geometry.fineAmount = rng.between(spec.fine[0], spec.fine[1]);
    geometry.structAmount = rng.between(spec.struct[0], spec.struct[1]);
  }

  /* Rede organica (V14). O que deixava a peca "zoada" era ruido de
     alta frequencia com amplitude alta: warpScale ~7 com warp ~0,2
     vira minhoca/chuvisco, nao fluxo. O limite e no PRODUTO
     frequencia x amplitude, entao uma peca pode ser bem turbulenta
     ou bem granulada, so nao as duas coisas ao mesmo tempo. */
  const WARP_SCALE_MAX = 4.8;
  const WARP_PRODUCT_MAX = 0.42;
  const FOLD_PRODUCT_MAX = 0.62;

  const FAULT_MAX = 0.11;

  function keepOrganic(geometry) {
    // Falha forte vira costura reta atravessando a peca (V15.1).
    if (Number.isFinite(geometry.faultStrength)) {
      geometry.faultStrength = Math.min(geometry.faultStrength, FAULT_MAX);
    }

    /* Papel claro com preenchimento forte virava borrao cinza com
       rastro branco, e linha fina demais sumia no branco. No papel,
       o tom vem das linhas, nao da mancha. */
    if (geometry.paletteRegime === "papel") {
      if (Number.isFinite(geometry.fillAmount)) geometry.fillAmount *= 0.45;
      if (Number.isFinite(geometry.fineAmount)) geometry.fineAmount = Math.max(geometry.fineAmount, 0.9);
      if (Number.isFinite(geometry.structAmount)) geometry.structAmount = Math.max(geometry.structAmount, 0.95);
      if (Number.isFinite(geometry.lineScale)) geometry.lineScale = Math.min(geometry.lineScale, 1.0);
    }

    for (const [amp, scale] of [["warpA", "warpScaleA"], ["warpB", "warpScaleB"]]) {
      if (!Number.isFinite(geometry[scale]) || !Number.isFinite(geometry[amp])) continue;
      geometry[scale] = Math.min(geometry[scale], WARP_SCALE_MAX);
      const product = geometry[amp] * geometry[scale];
      if (product > WARP_PRODUCT_MAX) geometry[amp] = WARP_PRODUCT_MAX / geometry[scale];
    }

    for (const [amp, freq] of [["foldStrengthA", "foldFrequencyA"], ["foldStrengthB", "foldFrequencyB"]]) {
      if (!Number.isFinite(geometry[freq]) || !Number.isFinite(geometry[amp])) continue;
      const product = geometry[amp] * geometry[freq];
      if (product > FOLD_PRODUCT_MAX) geometry[amp] = FOLD_PRODUCT_MAX / geometry[freq];
    }
  }

  function applyGrammar(profile) {
    if (!profile?.identity || !profile?.geometry || !profile?.quality) {
      return profile;
    }

    const geometryRng = randomFor(profile);
    const grammarIndex = chooseGrammar(geometryRng);
    const grammar = GRAMMARS[grammarIndex];
    const qualityRng = derivedRandom(
      profile,
      0xbb67ae85 ^ Math.imul(grammarIndex + 1, 0x85ebca6b)
    );
    const geometry = cloneGeometry(profile.geometry);
    const baseSpecies = geometry.species;

    geometryTransforms[grammarIndex](geometry, geometryRng);
    applySurface(geometry, geometryRng);
    applyStyle(geometry, geometryRng);
    keepOrganic(geometry);

    // Rede de seguranca: nenhuma gramatica entrega cor abaixo do
    // piso, mesmo que uma transformacao futura esqueca disso.
    geometry.backgroundColor = keepVivid(geometry.backgroundColor, SATURATION_FLOOR.background);
    geometry.lineColor = keepVivid(geometry.lineColor, SATURATION_FLOOR.line);
    geometry.accentColor = keepVivid(geometry.accentColor, SATURATION_FLOOR.accent);

    geometry.baseSpecies = baseSpecies;
    geometry.grammar = grammar;
    geometry.grammarIndex = grammarIndex;
    geometry.species = grammar;
    // Os pisos de enquadramento saíram na V13 (ver presence).

    return {
      ...profile,
      version: VERSION,
      geometry,
      quality: applyQualityGrammar(profile.quality, grammarIndex, qualityRng)
    };
  }

  function createProfile() {
    return applyGrammar(baseCreateProfile());
  }

  function tuneQualityFromRuntime(profile, fps) {
    const tuned = baseTuneQuality(profile, fps);
    if (!tuned?.geometry?.grammar) {
      return applyGrammar(tuned);
    }

    const grammarIndex = tuned.geometry.grammarIndex;
    const qualityRng = derivedRandom(
      tuned,
      0xbb67ae85 ^ Math.imul(grammarIndex + 1, 0x85ebca6b)
    );

    return {
      ...tuned,
      version: VERSION,
      quality: applyQualityGrammar(tuned.quality, grammarIndex, qualityRng)
    };
  }

  window.MPAdaptiveArt = {
    ...baseApi,
    version: VERSION,
    grammars: [...GRAMMARS],
    surfaces: [...SURFACE_NAMES],
    styles: [...STYLE_NAMES],
    createProfile,
    tuneQualityFromRuntime,
    resetIdentity: baseResetIdentity
  };
})();