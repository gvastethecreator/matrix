// Shared Matrix rain engine. The editor imports it; the standalone export embeds this file's text,
// so it stays self-contained: no imports, Three.js arrives as THREE and lookup data as tables.
export function runMatrixAnimation(THREE, canvas, initialConfig, tables) {
  const {
    directionVectors,
    colorModes,
    mouseEffects,
    streamMovements,
    palettes,
    GLYPH_SET_TABLE,
    MAX_GLYPHS,
    MAX_STREAMS,
    STRUCTURAL_REBUILD_MS,
  } = tables;
  const STREAM_TEXTURE_WIDTH = 1024;
  const STREAM_STRIDE = 8;
  // Each glyph instance stores stream * SLOT_STRIDE + index, so trails are capped at SLOT_STRIDE glyphs.
  const SLOT_STRIDE = 1024;
  const BLOOM_LEVELS = 6;
  const MAX_SPLASHES = 4;
  const ATLAS_FONT_PX = 64;
  // WebGPU guarantees 8192; WebGL2 desktop GPUs report at least that.
  const MAX_ATLAS_SIZE = 8192;
  const T = THREE.TSL;
  const float = T.float,
    vec2 = T.vec2,
    vec3 = T.vec3,
    vec4 = T.vec4,
    ivec2 = T.ivec2;
  const uniform = T.uniform,
    texture = T.texture,
    textureLoad = T.textureLoad,
    uv = T.uv;
  const mix = T.mix,
    step = T.step,
    fract = T.fract,
    floor = T.floor,
    abs = T.abs,
    max = T.max;
  const clamp = T.clamp,
    exp = T.exp,
    log2 = T.log2,
    pow = T.pow,
    sin = T.sin,
    cos = T.cos,
    sign = T.sign,
    mod = T.mod;
  const length = T.length,
    dot = T.dot,
    select = T.select,
    smoothstep = T.smoothstep;

  let config = Object.assign({}, initialConfig);
  let width = Math.max(canvas.clientWidth || window.innerWidth, 100);
  let height = Math.max(canvas.clientHeight || window.innerHeight, 100);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const forceWebGL = typeof location !== 'undefined' && /[?&]webgl\b/.test(location.search);
  let time = 0;
  let lastFrame = null;
  let animationFrameId;
  let debounceTimer;
  let atlasDirty = false;
  let ready = false;
  let destroyed = false;
  let mouseInside = false;
  let nextSplash = 0;
  // Brightness envelope: a new preset or formation fades in instead of popping.
  let veil = 1;
  let pathsDirty = true;
  // Adaptive quality lowers only the internal render size, never the canvas size.
  let renderScale = 1;
  let scaleLocked = false;
  let slowBaseline = 0;
  let sampledTime = 0;
  let sampledFrames = 0;
  // Microphone analysis for the audio-reactive mode.
  let audio = null;
  let audioToken = 0;
  let audioLevel = 0;
  let audioAverage = 0;
  let beatCooldown = 0;
  let beatGlitch = 0;
  let bloomBase = 0;
  let bloomLevel = 0;
  let streamCount = 0;
  let atlas = null;
  let messageTexture = null;
  let maskToken = 0;
  let maskSurface = null;
  let maskImage = null;
  let cameraStream = null;
  let cameraVideo = null;
  let messageLevel = 0;
  const dir = new THREE.Vector2(0, -1);
  const pointer = new THREE.Vector2();
  const drift = new THREE.Vector2();

  const scene = new THREE.Scene();
  const calculateFov = function () {
    return 2 * Math.atan(height / (2 * config.perspective)) * (180 / Math.PI);
  };
  const camera = new THREE.PerspectiveCamera(calculateFov(), width / height, 1, 4000);
  camera.position.z = config.perspective;
  const renderer = new THREE.WebGPURenderer({
    canvas: canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: forceWebGL,
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  renderer.autoClear = false;

  const createTarget = function () {
    return new THREE.RenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
  };
  const rainTarget = createTarget();
  const bloomTargets = Array.from({ length: BLOOM_LEVELS }, createTarget);
  const emptyTexture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  emptyTexture.needsUpdate = true;
  const streamData = new Float32Array(STREAM_TEXTURE_WIDTH * Math.ceil((MAX_STREAMS * 2) / STREAM_TEXTURE_WIDTH) * 4);
  // The texture covers only the rows in use, so a frame uploads kilobytes instead of the full stream budget.
  const createStreamTexture = function (rows) {
    const next = new THREE.DataTexture(
      streamData.subarray(0, rows * STREAM_TEXTURE_WIDTH * 4),
      STREAM_TEXTURE_WIDTH,
      rows,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    next.needsUpdate = true;
    return next;
  };
  let streamTexture = createStreamTexture(1);
  // Every instance is a live glyph: trail lengths are fixed per stream slot, so no instance is drawn only to be hidden.
  const slotAttribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GLYPHS), 1);

  const U = {
    time: uniform(0),
    fontSize: uniform(config.fontSize),
    spacing: uniform(config.characterSpacing),
    cellScale: uniform(1),
    atlasGrid: uniform(new THREE.Vector2(1, 1)),
    glyphCount: uniform(1),
    atlasCell: uniform(1),
    atlasColor: uniform(0),
    texelScale: uniform(pixelRatio),
    view: uniform(new THREE.Vector2(width, height)),
    perspective: uniform(config.perspective),
    useZ: uniform(0),
    zRange: uniform(new THREE.Vector2()),
    depthLayers: uniform(0),
    dir: uniform(dir),
    cellSnap: uniform(1),
    movement: uniform(0),
    amplitude: uniform(0),
    frequency: uniform(0),
    rotation: uniform(0),
    spin: uniform(0),
    swapRate: uniform(0),
    glitchChance: uniform(0),
    colorMode: uniform(0),
    glyphColor: uniform(new THREE.Color()),
    leaderColor: uniform(new THREE.Color()),
    paletteA: uniform(new THREE.Color()),
    paletteB: uniform(new THREE.Color()),
    paletteC: uniform(new THREE.Color()),
    speedSpan: uniform(0),
    depthBlur: uniform(0),
    focus: uniform(0),
    sweep: uniform(0),
    veil: uniform(1),
    shapeBase: uniform(1),
    shapeFit: uniform(1),
    twist: uniform(0),
    turn: uniform(0),
    flow: uniform(0),
    mouse: uniform(new THREE.Vector2()),
    mouseStrength: uniform(0),
    mouseEffect: uniform(0),
    mouseRadius: uniform(1),
    mouseForce: uniform(0),
    splashes: T.uniformArray(
      Array.from({ length: MAX_SPLASHES }, function () {
        return new THREE.Vector4(0, 0, 0, 0);
      }),
    ),
    splashing: uniform(0),
    splashRadius: uniform(1),
    splashForce: uniform(0),
    messageOn: uniform(0),
    maskInvert: uniform(0),
    messageGrid: uniform(new THREE.Vector2(1, 1)),
    fade: uniform(0),
    bloomOn: uniform(1),
    bloomStrength: uniform(1),
    bloomWeight: uniform(1),
    tint: uniform(new THREE.Color()),
    tintMix: uniform(0),
    background: uniform(new THREE.Color()),
    resolution: uniform(new THREE.Vector2(1, 1)),
    pixelRatio: uniform(pixelRatio),
    aberration: uniform(0),
    scanlines: uniform(0),
    vignette: uniform(0),
    grain: uniform(0),
    pulse: uniform(0),
    crt: uniform(0),
  };

  const LUMA = vec3(0.299, 0.587, 0.114);
  const hash11 = function (p) {
    let q = fract(float(p).mul(0.1031));
    q = q.mul(q.add(33.33));
    q = q.mul(q.add(q));
    return fract(q);
  };
  const hash12 = function (p) {
    let p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031));
    p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
  };
  const hsl = function (h, s, l) {
    const rgb = clamp(
      abs(
        mod(
          float(h)
            .mul(6)
            .add(vec3(0, 4, 2)),
          6,
        ).sub(3),
      ).sub(1),
      0,
      1,
    );
    return rgb
      .sub(0.5)
      .mul(float(1).sub(abs(float(l).mul(2).sub(1))))
      .mul(s)
      .add(l);
  };
  const is = function (node, value) {
    return node.equal(value);
  };
  // Text masks are white on black; image and camera masks use their luminance, optionally inverted.
  const maskLevel = function (sample) {
    const level = dot(sample.rgb, LUMA);
    return mix(level, level.oneMinus(), U.maskInvert).mul(U.messageOn);
  };
  const glyphUv = function (glyph) {
    const atlasCell = vec2(mod(glyph, U.atlasGrid.x), floor(glyph.div(U.atlasGrid.x)));
    return vec2(
      atlasCell.x.add(uv().x).div(U.atlasGrid.x),
      float(1).sub(atlasCell.y.add(1).sub(uv().y).div(U.atlasGrid.y)),
    );
  };
  const glyphFor = function (glyphSeed, cellId, rateScale) {
    const rate = U.swapRate
      .mul(60)
      .mul(hash12(vec2(glyphSeed, cellId.mul(1.7))).add(0.35))
      .mul(rateScale);
    const tick = floor(U.time.mul(rate).add(hash12(vec2(glyphSeed.mul(3.3), cellId)).mul(7)));
    return floor(hash12(vec2(glyphSeed.add(cellId.mul(0.618)), tick)).mul(U.glyphCount));
  };
  const colorsFor = function (hue, altitude, speed) {
    const paletteColor = mix(
      mix(vec3(U.paletteA), vec3(U.paletteB), smoothstep(0, 0.5, hue)),
      vec3(U.paletteC),
      smoothstep(0.5, 1, hue),
    );
    const pick = function (stream, screen, fast, palette, mono) {
      return select(
        is(U.colorMode, 1),
        stream,
        select(is(U.colorMode, 2), screen, select(is(U.colorMode, 3), fast, select(is(U.colorMode, 4), palette, mono))),
      );
    };
    const gradient = altitude.mul(0.7);
    const heat = float(0.35).sub(speed.mul(0.35));
    return {
      base: pick(
        hsl(hue, 0.85, 0.48),
        hsl(gradient, 0.8, 0.45),
        hsl(heat, 0.9, speed.mul(0.2).add(0.4)),
        paletteColor,
        vec3(U.glyphColor),
      ),
      lead: pick(
        hsl(hue, 0.85, 0.75),
        hsl(gradient, 0.8, 0.72),
        hsl(heat, 0.9, 0.75),
        mix(paletteColor, vec3(1), 0.55),
        vec3(U.leaderColor),
      ),
    };
  };
  const atlasNodes = [];
  const messageNodes = [];
  const streamNodes = [];
  // vShape packs the mip level that matches the glyph's size on screen and its extra defocus.
  const glyphMaterial = function (glyph, color, size, blur) {
    const quadTexels = max(size.mul(U.texelScale), 0.5);
    const sharpLevel = max(log2(U.atlasCell.div(quadTexels)).sub(0.2), 0);
    const level = T.min(sharpLevel.add(blur), max(sharpLevel, log2(U.atlasCell.div(9))));
    const vUv = glyphUv(glyph).toVarying();
    const vColor = color.toVarying();
    const vShape = vec2(level, blur).toVarying();
    const tap = function (x, y) {
      const spread = vShape.y.mul(0.028);
      const node = texture(atlas || emptyTexture, vUv.add(vec2(x, y).mul(spread).div(U.atlasGrid))).level(vShape.x);
      atlasNodes.push(node);
      return node;
    };
    const sample = T.Fn(function () {
      const result = tap(0, 0).toVar();
      // A mip level alone turns defocused glyphs into blocks; four more taps round them off.
      T.If(vShape.y.greaterThan(0.05), function () {
        result.assign(result.add(tap(1, 0.4)).add(tap(-0.4, 1)).add(tap(-1, -0.4)).add(tap(0.4, -1)).div(5));
      });
      return result;
    })();
    const material = new THREE.NodeMaterial();
    // Emoji keep their own colors: the atlas is premultiplied, so only the brightness applies.
    const ownColor = sample.rgb.mul(clamp(dot(vColor.rgb, LUMA).mul(2), 0.8, 1.1));
    material.fragmentNode = vec4(mix(vColor.rgb.mul(sample.a), ownColor, U.atlasColor), vColor.a.mul(sample.a));
    material.transparent = true;
    material.depthTest = false;
    material.depthWrite = false;
    // Premultiplied over: three r185's WebGL2 backend has no Min/Max blend equations.
    material.blending = THREE.CustomBlending;
    material.blendSrc = material.blendSrcAlpha = THREE.OneFactor;
    material.blendDst = material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    // The globe and the vortex turn some glyphs away from the camera.
    material.side = THREE.DoubleSide;
    return material;
  };

  // Views a formation from above (elevation) and leans it sideways (roll).
  const orient = function (v, elevation, roll) {
    const y = v.y.mul(cos(elevation)).sub(v.z.mul(sin(elevation)));
    const z = v.y.mul(sin(elevation)).add(v.z.mul(cos(elevation)));
    return vec3(v.x.mul(cos(roll)).sub(y.mul(sin(roll))), v.x.mul(sin(roll)).add(y.mul(cos(roll))), z);
  };
  const billboard = function (up) {
    return { up: vec3(up, 0), right: vec3(up.y, up.x.negate(), 0) };
  };
  // Every formation maps u, the 0 to 1 position along a stream's path, to a place in space. pathLength() below
  // must return the matching length in glyph units so letters stay evenly spaced.
  const shapes = {
    // Streams line a winding tube. Exponential depth keeps the spacing between letters constant on screen.
    tunnel: function (s) {
      const far = s.u.oneMinus();
      const twist = U.twist.mul(2.7);
      const reach = exp(far.mul(2.5)).mul(0.31);
      const angle = s.lane.mul(Math.PI).add(U.turn).add(far.mul(twist));
      const radial = vec2(cos(angle), sin(angle));
      const bend = vec2(sin(U.time.mul(0.31).add(far.mul(2.2))), cos(U.time.mul(0.23).add(far.mul(1.7))))
        .mul(U.shapeBase.mul(0.07))
        .add(U.mouse.mul(U.mouseStrength.mul(0.3)));
      const outward = radial.mul(2.5).sub(vec2(radial.y.negate(), radial.x).mul(twist)).normalize();
      const axes = billboard(outward.negate());
      return {
        position: vec3(
          radial.mul(U.shapeBase).mul(s.layer.mul(0.26).add(0.34)).add(bend.mul(far).mul(reach)),
          reach.oneMinus().mul(U.perspective),
        ),
        up: axes.up,
        right: axes.right,
        scale: float(1),
        light: exp(s.u.mul(-4.5)).mul(2.4).add(0.45),
        depth: far,
      };
    },
    // A tilted accretion disc: streams spiral into the center, shrinking and brightening as they fall.
    vortex: function (s) {
      const swirl = U.twist.mul(4.5);
      const radius = exp(s.u.mul(-2.4));
      const angle = s.lane.mul(Math.PI).add(U.turn).add(s.u.mul(swirl));
      const radial = vec3(cos(angle), 0, sin(angle));
      const around = vec3(sin(angle).negate(), 0, cos(angle));
      const path = radial.mul(-2.4).add(around.mul(swirl)).normalize();
      const elevation = float(0.62).sub(U.mouse.y.div(U.view.y).mul(U.mouseStrength).mul(0.7));
      const reach = U.shapeBase.mul(0.95).mul(radius);
      const place = orient(
        radial.mul(reach).add(vec3(0, s.layer.sub(0.5).mul(reach).mul(0.2), 0)),
        elevation,
        float(-0.28),
      );
      return {
        position: vec3(place.xy, place.z.mul(U.shapeFit)),
        up: orient(path.negate(), elevation, float(-0.28)),
        right: orient(vec3(path.z, 0, path.x.negate()), elevation, float(-0.28)),
        scale: radius.mul(1.25),
        light: exp(s.u.oneMinus().mul(-3.2)).mul(2.2).add(0.45).mul(cos(angle).mul(-0.4).add(1)),
        depth: clamp(float(0.5).sub(place.z.div(U.shapeBase).mul(0.5)), 0, 1),
      };
    },
    // Streams run down the meridians of a turning planet; a cheap noise field lights its continents.
    globe: function (s) {
      const polar = s.u.mul(Math.PI);
      const fixedAngle = s.lane.mul(Math.PI).add(s.u.sub(0.5).mul(U.twist).mul(3));
      const angle = fixedAngle.add(U.turn);
      const onSphere = function (azimuth) {
        return vec3(sin(polar).mul(cos(azimuth)), cos(polar), sin(polar).mul(sin(azimuth)));
      };
      const elevation = float(0.32).sub(U.mouse.y.div(U.view.y).mul(U.mouseStrength).mul(0.7));
      const roll = float(0.32);
      const normal = orient(onSphere(angle), elevation, roll);
      const land = onSphere(fixedAngle);
      const field = sin(land.x.mul(3.3).add(sin(land.y.mul(2.6)).mul(1.8)))
        .add(sin(land.y.mul(3.9).add(land.z.mul(3.1))))
        .add(sin(land.z.mul(5.2).sub(land.x.mul(2.4))).mul(0.6));
      const place = normal.mul(U.shapeBase.mul(0.42).mul(s.layer.sub(0.5).mul(0.05).add(1)));
      const rim = pow(abs(normal.z).oneMinus(), 4);
      return {
        position: vec3(place.xy, place.z.mul(U.shapeFit)),
        up: orient(
          vec3(cos(polar).mul(cos(angle)).negate(), sin(polar), cos(polar).mul(sin(angle)).negate()),
          elevation,
          roll,
        ),
        right: orient(vec3(sin(angle), 0, cos(angle).negate()), elevation, roll),
        scale: float(1),
        light: mix(0.1, 1.15, smoothstep(-0.25, 0.45, normal.z))
          .mul(mix(0.32, 1.35, smoothstep(0.1, 0.7, field)))
          .add(rim.mul(0.5)),
        depth: normal.z.mul(-0.5).add(0.5),
      };
    },
    // Two strands wind around an axis; about a quarter of the streams cross between them as rungs.
    helix: function (s) {
      const rung = step(s.depthSeed, 0.28);
      const lift = mix(float(0.5).sub(s.u), floor(s.lane.mul(0.5).add(0.5).mul(26)).add(0.5).div(26).sub(0.5), rung);
      const strand = step(0.5, s.seed).mul(Math.PI);
      const angle = lift
        .mul(U.twist.mul(14))
        .add(U.turn)
        .add(mix(strand.add(s.lane.mul(0.24)), 0, rung));
      const spread = mix(s.hue.sub(0.5).mul(0.16).add(1), s.u.mul(-2).add(1), rung);
      const radius = U.shapeBase.mul(0.24);
      const place = orient(
        vec3(cos(angle).mul(spread).mul(radius), lift.mul(U.view.y).mul(1.45), sin(angle).mul(spread).mul(radius)),
        float(0),
        float(-0.38),
      );
      const front = place.z.div(radius).mul(0.5).add(0.5);
      const axes = billboard(vec2(Math.sin(0.38), Math.cos(0.38)));
      return {
        position: vec3(place.xy, place.z.mul(U.shapeFit)),
        up: axes.up,
        right: axes.right,
        scale: float(1),
        light: mix(0.22, 1.35, front).mul(mix(1, 0.75, rung)),
        depth: clamp(front.oneMinus(), 0, 1),
      };
    },
    // A whirling funnel: wide at the top, tight and bright where it touches down.
    funnel: function (s) {
      const open = pow(s.u.oneMinus(), 1.7);
      const girth = open.mul(0.55).add(0.05).mul(s.layer.mul(0.45).add(0.75));
      const angle = s.lane.mul(Math.PI).add(U.turn).add(s.u.mul(U.twist).mul(6));
      const sway = sin(U.time.mul(0.6).add(s.u.mul(3.2)))
        .mul(U.shapeBase)
        .mul(0.07)
        .mul(s.u.add(0.3));
      const radius = U.shapeBase.mul(girth);
      const depth = sin(angle);
      const axes = billboard(vec2(0, 1));
      return {
        position: vec3(
          cos(angle).mul(radius).add(sway),
          // Looking slightly up at the cloud base gives the rings their ellipse.
          float(0.5).sub(s.u).mul(U.view.y).mul(1.1).sub(depth.mul(radius).mul(0.22)),
          depth.mul(radius).mul(U.shapeFit),
        ),
        up: axes.up,
        right: axes.right,
        scale: open.mul(0.5).add(0.7),
        light: mix(0.3, 1.2, depth.mul(0.5).add(0.5)).mul(s.u.mul(0.9).add(0.6)),
        depth: depth.mul(-0.5).add(0.5),
      };
    },
    // A swell of glyphs rolls toward the viewer while part of the rain falls on the horizon.
    ocean: function (s) {
      const falling = step(s.depthSeed, 0.3);
      const sea = U.shapeBase.mul(-0.34);
      const waves = function (x, z) {
        const k = float(7).div(U.shapeBase);
        return sin(x.mul(k).add(U.time.mul(0.7)))
          .add(sin(z.mul(k).mul(0.8).sub(U.time.mul(1.1)).add(x.mul(k).mul(0.45))))
          .add(sin(x.mul(k).mul(1.9).sub(z.mul(k).mul(0.5)).add(U.time.mul(0.9))).mul(0.45));
      };
      const surfaceZ = mix(-3.2, 0.85, s.u).mul(U.perspective);
      const surfaceX = s.lane.mul(U.view.x).mul(1.7);
      const swell = waves(surfaceX, surfaceZ);
      const distance = s.hue.mul(2.4).add(1.6);
      const top = U.view.y.mul(0.41).mul(distance);
      const place = mix(
        vec3(surfaceX, sea.add(swell.mul(U.shapeBase).mul(U.twist.mul(0.055).add(0.02))), surfaceZ),
        vec3(s.lane.mul(U.view.x).mul(0.55).mul(distance), mix(top, sea, s.u), distance.oneMinus().mul(U.perspective)),
        falling,
      );
      const spread = U.perspective.sub(place.z).div(U.perspective);
      return {
        position: vec3(place.x, place.y.add(U.view.y.mul(0.14).mul(spread)), place.z),
        up: mix(vec3(0, 0.62, -0.78), vec3(0, 1, 0), falling),
        right: vec3(1, 0, 0),
        scale: float(1),
        light: mix(smoothstep(0.1, 2, swell).mul(1.9).add(0.35), 0.4, falling),
        depth: mix(s.u.oneMinus(), 0.8, falling),
      };
    },
  };

  const buildRainMaterial = function (formation) {
    const shape = shapes[formation];
    const slot = T.instancedBufferAttribute(slotAttribute);
    const stream = floor(slot.add(0.5).div(SLOT_STRIDE));
    const index = slot.sub(stream.mul(SLOT_STRIDE));
    const texel = stream.mul(2);
    const row = floor(texel.add(0.5).div(STREAM_TEXTURE_WIDTH));
    const column = texel.sub(row.mul(STREAM_TEXTURE_WIDTH));
    const a = textureLoad(streamTexture, ivec2(column, row));
    const b = textureLoad(streamTexture, ivec2(column.add(1), row));
    streamNodes.push(a, b);
    const len = b.z;
    // Depth layers snap streams to a few parallax planes; 0 keeps continuous depth.
    const layered = select(
      U.depthLayers.greaterThan(0.5),
      floor(b.y.mul(U.depthLayers)).div(max(U.depthLayers.sub(1), 1)),
      b.y,
    );
    const z = max(U.perspective.oneMinus(), mix(U.zRange.x, U.zRange.y, layered)).mul(U.useZ);
    const depth = U.perspective.add(z).div(U.perspective);
    const halfView = U.view.mul(depth.mul(0.5));
    const perp = vec2(U.dir.y.negate(), U.dir.x);
    const alongHalf = abs(U.dir.x).mul(halfView.x).add(abs(U.dir.y).mul(halfView.y));
    const acrossHalf = abs(perp.x).mul(halfView.x).add(abs(perp.y).mul(halfView.y));
    const cell = U.fontSize.mul(U.spacing);
    const head = shape ? a.y : a.y.sub(alongHalf).sub(cell);
    const headCell = floor(head.div(cell));
    const snap = U.cellSnap.greaterThan(0.5);
    const laneFree = a.x.mul(acrossHalf.mul(1.08).add(U.fontSize));
    const lane = select(snap, floor(laneFree.div(U.fontSize)).add(0.5).mul(U.fontSize), laneFree);
    const along = select(snap, headCell.sub(index).mul(cell), head.sub(index.mul(cell)));
    const cellId = select(snap, headCell.sub(index), index);
    const frac = select(snap, head.div(cell).sub(headCell), float(0));
    const seed = a.z.mul(1000);
    const glyphSeed = select(
      shape ? T.bool(false) : snap,
      floor(lane.div(U.fontSize))
        .mul(1.37)
        .add(floor(b.y.mul(64)).mul(97).mul(U.useZ)),
      seed,
    );

    const phase = U.time.mul(U.frequency).mul(6).add(seed);
    const offset = select(
      is(U.movement, 1),
      perp.mul(sin(phase).mul(U.amplitude)),
      select(
        is(U.movement, 2),
        perp.mul(sign(sin(phase)).mul(U.amplitude)),
        select(
          is(U.movement, 3),
          perp
            .mul(cos(phase))
            .add(U.dir.mul(sin(phase)))
            .mul(U.amplitude),
          // Wave: one shared phase across lanes, so the whole curtain ripples together.
          select(
            is(U.movement, 4),
            U.dir.mul(sin(U.time.mul(U.frequency).mul(6).sub(lane.mul(0.015))).mul(U.amplitude.mul(3))),
            vec2(0),
          ),
        ),
      ),
    );
    const progress = along.div(max(b.w, 1));
    const placed = shape
      ? shape({
          u: mix(progress, progress.oneMinus(), U.flow).clamp(0, 1),
          lane: a.x,
          seed: a.z,
          hue: a.w,
          depthSeed: b.y,
          layer: layered,
        })
      : {
          position: vec3(U.dir.mul(along).add(perp.mul(lane)), z.negate()),
          up: vec3(0, 1, 0),
          right: vec3(1, 0, 0),
          scale: float(1),
          light: float(1),
          depth: clamp(z.sub(U.zRange.x).div(max(U.zRange.y.sub(U.zRange.x), 1)), 0, 1).mul(U.useZ),
        };
    const home = placed.position.xy.add(offset);
    const depthN = placed.depth;
    // Pointer effects work in screen space, so near and far glyphs react under the cursor alike.
    const spread = max(U.perspective.sub(placed.position.z).div(U.perspective), 0.05);
    const screen0 = home.div(spread);
    const normalizedY = clamp(screen0.y.div(U.view.y).add(0.5), 0, 1);

    const delta = screen0.sub(U.mouse);
    const distance = max(length(delta), 0.001);
    const force = max(float(0), float(1).sub(distance.div(U.mouseRadius)))
      .mul(U.mouseForce)
      .mul(U.mouseStrength);
    const push = delta.div(distance).mul(force.mul(9));
    const scale = float(1).add(select(is(U.mouseEffect, 0), force.mul(0.45), float(0)));
    const screen1 = screen0.add(
      select(
        is(U.mouseEffect, 1),
        push.negate(),
        select(
          is(U.mouseEffect, 2),
          push,
          select(is(U.mouseEffect, 3), vec2(delta.y.negate(), delta.x).div(distance).mul(force.mul(9)), vec2(0)),
        ),
      ),
    );
    // Flashlight: the rain dims except around the pointer.
    const beam = distance.div(U.mouseRadius);
    const lamp = mix(
      float(1),
      exp(beam.mul(beam).mul(-1.4)).mul(U.mouseForce).mul(0.16).add(0.07),
      select(is(U.mouseEffect, 4), U.mouseStrength, float(0)),
    );
    // Each splash is a vec4: position, remaining strength, unused. Several ripples can overlap.
    // Returns the summed push and the ring light, and costs nothing while no splash is alive.
    const ripples = T.Fn(function () {
      const total = vec3(0).toVar();
      T.If(U.splashing.greaterThan(0.5), function () {
        for (let i = 0; i < MAX_SPLASHES; i++) {
          const splash = U.splashes.element(i);
          const away = screen1.sub(splash.xy);
          const reach = max(length(away), 0.001);
          const ringOffset = reach.sub(splash.z.oneMinus().mul(U.splashRadius).mul(2.5)).div(U.fontSize.mul(2.5));
          const shove = max(float(0), float(1).sub(reach.div(U.splashRadius)))
            .mul(U.splashForce)
            .mul(splash.z)
            .mul(9);
          total.addAssign(vec3(away.div(reach).mul(shove), exp(ringOffset.mul(ringOffset).negate()).mul(splash.z)));
        }
      });
      return total;
    })().toVar();
    const ring = ripples.z;
    const screen2 = screen1.add(ripples.xy);

    const leader = step(index, 0.5);
    const glyph = glyphFor(glyphSeed, cellId, mix(1, 4, leader));
    const glitch = step(U.glitchChance.oneMinus(), hash12(vec2(seed, floor(U.time.mul(12)))));
    const jitter = glitch.mul(hash11(seed.add(index)).sub(0.5)).mul(U.fontSize);
    const world = vec3(screen2.mul(spread).add(vec2(jitter, 0)), placed.position.z);

    const speed = select(U.speedSpan.equal(0), float(0.5), b.x);
    const tones = colorsFor(a.w, normalizedY, speed);
    const clip = T.cameraProjectionMatrix.mul(T.cameraViewMatrix).mul(vec4(world, 1));
    const messageSample = texture(messageTexture || emptyTexture, clip.xy.div(clip.w).mul(0.5).add(0.5)).level(0);
    messageNodes.push(messageSample);
    const message = maskLevel(messageSample);

    const fade = clamp(float(1).sub(index.add(frac).div(len)), 0, 1);
    const headHeat = exp(index.mul(-0.9));
    const shimmer = select(
      leader.greaterThan(0.5),
      hash12(vec2(seed, floor(U.time.mul(24))))
        .mul(0.4)
        .add(0.8),
      hash12(vec2(glyphSeed, cellId.mul(9.1)))
        .mul(0.55)
        .add(0.6),
    );
    // Streams differ in strength, so a dense curtain keeps bright and quiet columns.
    const presence = hash11(seed.mul(1.77)).mul(0.75).add(0.4);
    // A band of light that travels through depth and across the lanes.
    const band = pow(
      max(
        cos(
          U.time.mul(0.76).sub(depthN.mul(5)).add(screen0.x.div(U.view.x).mul(4)).sub(screen0.y.div(U.view.y).mul(1.6)),
        ),
        0,
      ),
      8,
    );
    const defocus = abs(depthN.sub(U.focus));
    const inFocus = exp(defocus.mul(defocus).mul(-19)).mul(0.87).add(0.37);
    const ends = shape ? smoothstep(0, 0.05, progress).mul(smoothstep(0.93, 1, progress).oneMinus()) : float(1);
    const brightness = pow(fade, 1.4)
      .mul(shimmer)
      .mul(presence)
      .mul(headHeat.mul(2.1).add(1.3))
      .mul(shape ? placed.light : mix(1, 0.4, depthN))
      .mul(mix(float(1), inFocus, smoothstep(0, 0.12, U.focus)))
      .mul(mix(float(1), band.mul(2.1).add(0.3), U.sweep))
      .mul(mix(float(1), mix(0.2, 1.9, message), U.messageOn))
      .mul(
        float(1)
          .add(select(is(U.mouseEffect, 4), float(0), force.mul(0.06)))
          .add(glitch.mul(1.5)),
      )
      .mul(float(1).add(U.pulse.mul(headHeat.add(0.4))))
      .mul(lamp)
      .add(ring.mul(1.6).mul(fade));
    const trail = mix(tones.base.mul(tones.base), tones.base, fade);
    const color = mix(trail, tones.lead, clamp(headHeat.add(ring.mul(0.6)).add(message.mul(0.35)), 0, 1));

    const angle = U.rotation.add(U.time.mul(U.spin)).mul(Math.PI / 180);
    const p = T.positionLocal.xy;
    const local = vec2(cos(angle).mul(p.x).sub(sin(angle).mul(p.y)), sin(angle).mul(p.x).add(cos(angle).mul(p.y)));
    const size = U.fontSize.mul(U.cellScale).mul(scale).mul(placed.scale);
    const strength = ends.mul(U.veil);
    const material = glyphMaterial(
      glyph,
      vec4(color.mul(brightness).mul(strength), clamp(fade.mul(1.6), 0, 1).mul(strength)),
      size.div(spread),
      U.depthBlur.mul(defocus).mul(3.5),
    );
    material.positionNode = world.add(placed.right.mul(local.x.mul(size))).add(placed.up.mul(local.y.mul(size)));
    return material;
  };
  // Only the formation on screen is compiled; each one is cached after its first use.
  const rainMaterials = {};
  const rainMaterialFor = function (formation) {
    const key = shapes[formation] ? formation : 'curtain';
    if (!rainMaterials[key]) rainMaterials[key] = buildRainMaterial(key);
    return rainMaterials[key];
  };

  const messageMaterial = (function () {
    const id = float(T.instanceIndex);
    const row = floor(id.add(0.5).div(U.messageGrid.x));
    const column = id.sub(row.mul(U.messageGrid.x));
    const cell = U.fontSize.mul(U.spacing);
    const world = vec2(
      column
        .sub(floor(U.messageGrid.x.mul(0.5)))
        .add(0.5)
        .mul(U.fontSize),
      floor(U.messageGrid.y.mul(0.5)).sub(row).mul(cell),
    );
    const maskSample = texture(emptyTexture, world.div(U.view).add(0.5)).level(0);
    messageNodes.push(maskSample);
    const mask = maskLevel(maskSample);
    const alive = step(0.05, mask);
    const glyphSeed = floor(world.x.div(U.fontSize)).mul(1.37);
    const cellId = world.y.negate().div(cell);
    const columnSeed = hash11(column.mul(1.37).add(0.5));
    const wave = fract(U.time.mul(columnSeed.mul(0.3).add(0.18)).sub(row.mul(0.035)).add(columnSeed.mul(7)));
    const drop = pow(wave, 10);
    const brightness = hash12(vec2(glyphSeed, cellId.mul(9.1)))
      .mul(0.2)
      .add(0.5)
      .add(drop.mul(2))
      .add(0.6)
      .mul(mask)
      .mul(U.veil);
    const tones = colorsFor(
      hash11(column.mul(0.73).add(2.1)),
      clamp(world.y.div(U.view.y).add(0.5), 0, 1),
      hash11(column.mul(0.41)),
    );
    // A slow gleam crosses the revealed shape.
    const gleam = pow(max(cos(world.x.div(U.view.x).mul(5).sub(U.time.mul(1.3)).add(columnSeed.mul(0.8))), 0), 8);
    const color = mix(tones.base, tones.lead, clamp(drop.mul(1.5).add(gleam.mul(0.6)).add(0.25), 0, 1));
    const material = glyphMaterial(
      glyphFor(glyphSeed, cellId, float(1)),
      vec4(color.mul(brightness.add(gleam.mul(0.7).mul(mask))).mul(alive), mask.mul(alive)),
      U.fontSize.mul(U.cellScale),
      float(0),
    );
    material.positionNode = vec3(world.add(T.positionLocal.xy.mul(U.fontSize.mul(U.cellScale).mul(alive))), 0);
    return material;
  })();

  const createGlyphMesh = function (material) {
    const geometry = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geometry.setIndex(plane.index);
    geometry.setAttribute('position', plane.attributes.position);
    geometry.setAttribute('uv', plane.attributes.uv);
    plane.dispose();
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const mesh = createGlyphMesh(rainMaterialFor(config.formation));
  const messageMesh = createGlyphMesh(messageMaterial);
  messageMesh.renderOrder = -1;

  const passMaterial = function (node, blending) {
    const material = new THREE.NodeMaterial();
    material.fragmentNode = node;
    material.depthTest = false;
    material.depthWrite = false;
    if (blending) Object.assign(material, { transparent: true, blending: THREE.CustomBlending }, blending);
    return material;
  };
  const sampleAt = function (source, offset) {
    return texture(source, uv().add(offset));
  };
  const fadeQuad = new THREE.QuadMesh(
    passMaterial(vec4(0, 0, 0, U.fade), {
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  const downPasses = bloomTargets.map(function (target, i) {
    const source = i === 0 ? rainTarget : bloomTargets[i - 1];
    const half = uniform(new THREE.Vector2());
    const blurred = sampleAt(source.texture, vec2(0))
      .mul(4)
      .add(sampleAt(source.texture, half.negate()))
      .add(sampleAt(source.texture, half))
      .add(sampleAt(source.texture, vec2(half.x, half.y.negate())))
      .add(sampleAt(source.texture, vec2(half.x.negate(), half.y)))
      .div(8);
    // The first pass favors bright glyphs so dim trails stay crisp instead of adding haze.
    const peak = max(blurred.r, max(blurred.g, blurred.b));
    const node = i === 0 ? blurred.mul(smoothstep(0.08, 0.75, peak).mul(0.82).add(0.18)) : blurred;
    return { source: source, target: target, half: half, quad: new THREE.QuadMesh(passMaterial(node)) };
  });
  const upPasses = bloomTargets
    .slice(1)
    .map(function (source, i) {
      const half = uniform(new THREE.Vector2());
      const h = function (x, y) {
        return sampleAt(source.texture, vec2(half.x.mul(x), half.y.mul(y)));
      };
      const node = h(-2, 0)
        .add(h(-1, 1).mul(2))
        .add(h(0, 2))
        .add(h(1, 1).mul(2))
        .add(h(2, 0))
        .add(h(1, -1).mul(2))
        .add(h(0, -2))
        .add(h(-1, -1).mul(2))
        .div(12)
        .mul(U.bloomWeight);
      const material = passMaterial(node, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
      return { source: source, target: bloomTargets[i], half: half, quad: new THREE.QuadMesh(material) };
    })
    .reverse();
  const compositeQuad = new THREE.QuadMesh(
    passMaterial(
      (function () {
        const flat = uv().sub(0.5);
        // CRT glass: bulge the picture and darken what falls outside the tube.
        const coord = flat.mul(float(1).add(dot(flat, flat).mul(U.crt).mul(0.32))).add(0.5);
        const edge = T.min(coord, coord.oneMinus());
        const tube = mix(float(1), smoothstep(0, 0.012, edge.x).mul(smoothstep(0, 0.016, edge.y)), step(0.001, U.crt));
        const glitchTick = floor(U.time.mul(18));
        const band = hash11(glitchTick.mul(3.1));
        const bandSize = hash11(glitchTick.mul(5.3)).mul(0.07).add(0.01);
        const glitching = hash11(glitchTick.mul(1.7))
          .lessThan(U.glitchChance.mul(0.5))
          .and(abs(coord.y.sub(band)).lessThan(bandSize));
        const tear = select(glitching, hash11(glitchTick.mul(7.9)).sub(0.5).mul(0.06), float(0));
        const shifted = vec2(coord.x.add(tear), coord.y);
        const centered = shifted.sub(0.5);
        const shift = centered
          .mul(dot(centered, centered))
          .mul(U.aberration.mul(0.06))
          .add(vec2(tear.mul(0.16), 0));
        const rain = texture(rainTarget.texture, shifted);
        const light = vec3(
          texture(rainTarget.texture, shifted.add(shift)).r,
          rain.g,
          texture(rainTarget.texture, shifted.sub(shift)).b,
        );
        const bloom = texture(bloomTargets[0].texture, shifted).rgb;
        const tinted = mix(bloom, vec3(U.tint).mul(dot(bloom, LUMA)), U.tintMix);
        const lit = light.add(tinted.mul(U.bloomStrength).mul(U.bloomOn));
        // Compress the brightest channel and scale the others with it: highlights keep their hue
        // and only the hottest cores drift to white. The background stays outside the curve.
        const peak = max(lit.r, max(lit.g, lit.b));
        const over = max(peak.sub(0.6), 0);
        const mapped = peak.sub(over).add(exp(over.mul(-1.15)).oneMinus().mul(0.4));
        const toned = lit.mul(mapped.div(max(peak, 0.0001)));
        let color = vec3(U.background)
          .mul(clamp(rain.a, 0, 1).oneMinus())
          .add(mix(toned, vec3(mapped), smoothstep(0.9, 3.6, peak).mul(0.65)));
        const fragment = T.screenCoordinate;
        color = color.mul(
          float(1).sub(
            U.scanlines.mul(0.4).mul(
              sin(fragment.y.mul(Math.PI).div(U.pixelRatio.mul(1.5)))
                .mul(0.5)
                .add(0.5),
            ),
          ),
        );
        // Shadow mask: neighboring columns favor red, green or blue phosphor.
        const triad = floor(fragment.x.div(U.pixelRatio)).mod(3);
        const phosphor = vec3(
          is(triad, 0).select(1.25, 0.86),
          is(triad, 1).select(1.25, 0.86),
          is(triad, 2).select(1.25, 0.86),
        );
        color = color.mul(mix(vec3(1), phosphor, U.crt.mul(0.7))).mul(tube);
        const aspect = centered.mul(vec2(U.resolution.x.div(U.resolution.y), 1));
        color = color.mul(mix(float(1), smoothstep(0.2, 1.15, length(aspect)).oneMinus(), U.vignette));
        color = color.add(
          hash12(fragment.xy.add(fract(U.time.mul(7.31)).mul(911)))
            .sub(0.5)
            .mul(U.grain.mul(0.18)),
        );
        color = color.add(hash12(fragment.xy.mul(1.37)).sub(0.5).div(255));
        return vec4(color, 1);
      })(),
    ),
  );

  const setDisplayColor = function (color, hex) {
    color.set(hex).convertLinearToSRGB();
  };
  // Look uniforms glide to their new value, so changing preset or dragging a control reads as a transition.
  const goals = {};
  [
    'glyphColor',
    'leaderColor',
    'paletteA',
    'paletteB',
    'paletteC',
    'tint',
    'background',
    'tintMix',
    'depthBlur',
    'focus',
    'sweep',
    'twist',
    'aberration',
    'scanlines',
    'vignette',
    'grain',
    'crt',
  ].forEach(function (name) {
    goals[name] = U[name].value.isColor ? new THREE.Color() : 0;
  });
  const glide = function (amount) {
    Object.keys(goals).forEach(function (name) {
      const goal = goals[name];
      if (goal.isColor) U[name].value.lerp(goal, amount);
      else U[name].value += (goal - U[name].value) * amount;
    });
    bloomLevel += (bloomBase - bloomLevel) * amount;
  };

  const syncUniforms = function () {
    U.fontSize.value = config.fontSize;
    U.spacing.value = config.characterSpacing;
    U.perspective.value = config.perspective;
    U.useZ.value = config.useZAxis ? 1 : 0;
    U.zRange.value.set(Math.min(config.minZ, config.maxZ), Math.max(config.minZ, config.maxZ));
    U.depthLayers.value = Math.max(0, Math.round(config.depthLayers || 0));
    U.cellSnap.value = config.cellSnap ? 1 : 0;
    U.movement.value = streamMovements.indexOf(config.streamMovement);
    U.amplitude.value = config.movementAmplitude;
    U.frequency.value = config.movementFrequency;
    U.rotation.value = config.baseRotation;
    U.spin.value = config.rotationSpeed;
    U.swapRate.value = config.characterSwapRate;
    U.glitchChance.value = config.glitchChance;
    U.colorMode.value = colorModes.indexOf(config.colorMode);
    setDisplayColor(goals.glyphColor, config.glyphColor);
    setDisplayColor(goals.leaderColor, config.leaderColor);
    const palette = palettes[config.palette] || palettes[Object.keys(palettes)[0]];
    setDisplayColor(goals.paletteA, palette[0]);
    setDisplayColor(goals.paletteB, palette[1]);
    setDisplayColor(goals.paletteC, palette[2]);
    U.maskInvert.value = config.revealInvert && config.revealSource !== 'text' ? 1 : 0;
    pathsDirty = true;
    U.speedSpan.value = config.maxSpeed - config.minSpeed;
    goals.depthBlur = config.depthOfField;
    U.mouseEffect.value = mouseEffects.indexOf(config.mouseEffect);
    U.mouseRadius.value = Math.max(1, config.mouseRadius);
    U.mouseForce.value = config.mouseEffect === 'none' ? 0 : config.mouseForce;
    U.splashRadius.value = Math.max(1, config.splashRadius);
    U.splashForce.value = config.splashForce;
    U.bloomOn.value = config.useGlow ? 1 : 0;
    let bloomWeight = 0;
    for (let i = 0; i < BLOOM_LEVELS; i++) bloomWeight += Math.pow(config.bloomRadius, i);
    bloomBase = (config.glowIntensity * 0.9) / bloomWeight;
    U.bloomWeight.value = config.bloomRadius;
    setDisplayColor(goals.tint, config.glowColor);
    goals.tintMix = goals.tint.getHex() === 0 ? 0 : 0.55;
    setDisplayColor(goals.background, config.backgroundColor);
    goals.aberration = config.chromaticAberration;
    goals.scanlines = config.scanlines;
    goals.vignette = config.vignette;
    goals.grain = config.grain;
    goals.focus = config.focusDepth;
    goals.sweep = config.lightSweep;
    goals.twist = config.shapeTwist;
    goals.crt = config.crtCurve;
    U.shapeBase.value = Math.min(width, height) * config.shapeSize;
    // Keeps wide formations in front of the lens when the perspective is short.
    U.shapeFit.value = Math.min(1, (0.55 * config.perspective) / U.shapeBase.value);
    U.flow.value = /^(up|left)/.test(config.streamDirection) ? 1 : 0;
    camera.position.z = config.perspective;
    camera.fov = calculateFov();
    camera.updateProjectionMatrix();
  };

  // Canvas text falls back silently while a web font loads, so request it and redraw once it arrives.
  const requestedFonts = {};
  const requestFont = function (font) {
    if (!document.fonts || requestedFonts[font]) return;
    requestedFonts[font] = true;
    document.fonts.load(font).then(
      function (faces) {
        if (!faces.length || destroyed || !ready) return;
        createTextureAtlas();
        if (config.revealSource === 'text') createMask();
      },
      function (error) {
        console.warn('Font unavailable:', error);
      },
    );
  };
  const createTextureAtlas = function () {
    requestFont(config.fontWeight + ' ' + ATLAS_FONT_PX + 'px "' + config.fontFamily + '"');
    const custom = typeof config.customGlyphSet === 'string' ? config.customGlyphSet : '';
    const glyphs =
      config.glyphSet === 'custom'
        ? custom.trim()
          ? custom
          : '?'
        : GLYPH_SET_TABLE[config.glyphSet] || GLYPH_SET_TABLE.katakana;
    const chars = Array.from(
      new Set(
        Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(glyphs), function (entry) {
          return entry.segment;
        }),
      ),
    );
    const atlasCanvas = document.createElement('canvas');
    const ctx = atlasCanvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear el atlas de caracteres.');
    const fontAt = function (px) {
      return config.fontWeight + ' ' + px + 'px ' + config.fontFamily + ', monospace';
    };
    ctx.font = fontAt(ATLAS_FONT_PX);
    let tallest = 0;
    let widest = 0;
    chars.forEach(function (char) {
      const m = ctx.measureText(char);
      tallest = Math.max(tallest, (m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0));
      widest = Math.max(widest, m.width);
    });
    // Narrow sets such as half-width katakana are scaled up so every set fills the cell.
    const glyphScale = tallest > 0 ? Math.min(3, Math.max(1, (ATLAS_FONT_PX * 0.8) / tallest)) : 1;
    const font = fontAt(Math.round(ATLAS_FONT_PX * glyphScale));
    const cellSize = Math.ceil(Math.max(ATLAS_FONT_PX, widest * glyphScale) + 24);
    const maxCells = Math.floor(MAX_ATLAS_SIZE / cellSize);
    const columns = Math.min(maxCells, Math.ceil(Math.sqrt(chars.length)));
    const rows = Math.ceil(chars.length / columns);
    if (rows > maxCells) throw new Error('El conjunto de caracteres supera el tamaño de textura de esta GPU.');
    atlasCanvas.width = columns * cellSize;
    atlasCanvas.height = rows * cellSize;
    ctx.font = font;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mirrorFilm = config.glyphSet === 'film';
    chars.forEach(function (char, i) {
      const x = ((i % columns) + 0.5) * cellSize;
      const y = (Math.floor(i / columns) + 0.5) * cellSize;
      if (mirrorFilm && /[\uFF66-\uFF9D]/.test(char)) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(-1, 1);
        ctx.fillText(char, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(char, x, y);
      }
    });
    const next = new THREE.CanvasTexture(atlasCanvas);
    next.minFilter = THREE.LinearMipmapLinearFilter;
    next.magFilter = THREE.LinearFilter;
    next.generateMipmaps = true;
    next.premultiplyAlpha = true;
    if (atlas) atlas.dispose();
    atlas = next;
    atlasNodes.forEach(function (node) {
      node.value = atlas;
    });
    U.atlasGrid.value.set(columns, rows);
    U.glyphCount.value = chars.length;
    U.cellScale.value = cellSize / ATLAS_FONT_PX;
    U.atlasCell.value = cellSize;
    U.atlasColor.value = chars.every(function (char) {
      return /\p{Extended_Pictographic}/u.test(char);
    })
      ? 1
      : 0;
  };

  // Reveal mask: the rain brightens and glyphs settle where the mask is light.
  // Text is drawn at the viewport aspect; image and camera frames are cover-fitted onto a fixed square surface.
  const setMask = function (source) {
    if (messageTexture) messageTexture.dispose();
    messageTexture = source ? new THREE.CanvasTexture(source) : null;
    messageNodes.forEach(function (node) {
      node.value = messageTexture || emptyTexture;
    });
    messageLevel = 0;
  };
  const stopCamera = function () {
    if (cameraStream)
      cameraStream.getTracks().forEach(function (track) {
        track.stop();
      });
    cameraStream = null;
    cameraVideo = null;
  };
  const drawMaskSource = function () {
    const source = cameraVideo || maskImage;
    if (!maskSurface || !source || (cameraVideo && cameraVideo.readyState < 2)) return;
    const ctx = maskSurface.getContext('2d');
    const sourceWidth = cameraVideo ? cameraVideo.videoWidth : source.naturalWidth;
    const sourceHeight = cameraVideo ? cameraVideo.videoHeight : source.naturalHeight;
    const viewWidth = maskSurface.width;
    const viewHeight = (maskSurface.width * height) / width;
    const scale = Math.max(viewWidth / sourceWidth, viewHeight / sourceHeight);
    ctx.setTransform(cameraVideo ? -1 : 1, 0, 0, maskSurface.height / viewHeight, cameraVideo ? viewWidth : 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, viewWidth, viewHeight);
    ctx.drawImage(
      source,
      (viewWidth - sourceWidth * scale) / 2,
      (viewHeight - sourceHeight * scale) / 2,
      sourceWidth * scale,
      sourceHeight * scale,
    );
    if (messageTexture) messageTexture.needsUpdate = true;
  };
  const createMask = function () {
    const token = ++maskToken;
    stopCamera();
    maskImage = null;
    maskSurface = null;
    setMask(null);
    const fresh = function () {
      return token === maskToken && !destroyed;
    };
    if (config.revealSource === 'image' || config.revealSource === 'camera') {
      const surface = document.createElement('canvas');
      surface.width = surface.height = 512;
      // Paint once so the GPU never uploads a canvas without a backing context.
      surface.getContext('2d').fillRect(0, 0, 512, 512);
      if (config.revealSource === 'image') {
        if (!config.revealImage) return;
        const image = new Image();
        image.addEventListener('load', function () {
          if (!fresh()) return;
          maskImage = image;
          maskSurface = surface;
          setMask(surface);
          drawMaskSource();
        });
        image.src = config.revealImage;
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'user' }, audio: false })
        .then(function (stream) {
          if (!fresh()) {
            stream.getTracks().forEach(function (track) {
              track.stop();
            });
            return;
          }
          cameraStream = stream;
          cameraVideo = document.createElement('video');
          cameraVideo.muted = true;
          cameraVideo.playsInline = true;
          cameraVideo.srcObject = stream;
          void cameraVideo.play();
          maskSurface = surface;
          setMask(surface);
        })
        .catch(function (error) {
          console.warn('Camera reveal unavailable:', error);
        });
      return;
    }
    const text = typeof config.message === 'string' ? config.message.trim() : '';
    if (!text) return;
    const maskCanvas = document.createElement('canvas');
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;
    maskCanvas.width = 1024;
    maskCanvas.height = Math.max(1, Math.round((1024 * height) / width));
    ctx.font = 'bold 100px ' + config.fontFamily + ', monospace';
    const words = text.split(/\s+/);
    let lines = [];
    let px = 0;
    for (let count = 1; count <= Math.min(3, words.length); count++) {
      const perLine = Math.ceil(words.length / count);
      const candidate = [];
      for (let i = 0; i < words.length; i += perLine) candidate.push(words.slice(i, i + perLine).join(' '));
      const widest = candidate.reduce(function (size, line) {
        return Math.max(size, ctx.measureText(line).width);
      }, 1);
      const size = Math.min(
        ((maskCanvas.width * 0.88) / widest) * 100,
        (maskCanvas.height * 0.72) / (candidate.length * 1.1),
      );
      if (size > px) {
        px = size;
        lines = candidate;
      }
    }
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
    ctx.font = 'bold ' + px + 'px ' + config.fontFamily + ', monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach(function (line, i) {
      ctx.fillText(line, maskCanvas.width / 2, maskCanvas.height / 2 + (i - (lines.length - 1) / 2) * px * 1.1);
    });
    setMask(maskCanvas);
  };
  const sizeMessageGrid = function () {
    const columns = Math.ceil(width / config.fontSize) + 2;
    const rows = Math.ceil(height / (config.fontSize * config.characterSpacing)) + 2;
    U.messageGrid.value.set(columns, rows);
    messageMesh.geometry.instanceCount = messageTexture ? columns * rows : 0;
  };

  const streamLayer = function (o) {
    const layers = Math.max(0, Math.round(config.depthLayers || 0));
    return layers ? Math.floor(streamData[o + 5] * layers) / Math.max(layers - 1, 1) : streamData[o + 5];
  };
  // Length of a formation's path, in the same units as glyph spacing. Mirrors the shapes table.
  const pathLength = function (o) {
    const base = U.shapeBase.value;
    const twist = U.twist.value;
    if (config.formation === 'tunnel') return base * (0.34 + 0.26 * streamLayer(o)) * Math.hypot(2.5, twist * 2.7);
    if (config.formation === 'vortex') return (base * 0.95 * Math.hypot(2.4, twist * 4.5)) / 1.25;
    if (config.formation === 'globe') return base * 0.42 * Math.PI;
    if (config.formation === 'helix')
      return streamData[o + 5] <= 0.28 ? base * 0.48 : Math.hypot(height * 1.45, base * 0.24 * twist * 14);
    if (config.formation === 'funnel') return Math.hypot(height * 1.1, base * 0.3 * twist * 6);
    if (config.formation === 'ocean')
      return streamData[o + 5] <= 0.3
        ? height * 0.41 * (1.6 + 2.4 * streamData[o + 3]) + base * 0.34
        : config.perspective * 4.05;
    let depth = 1;
    if (config.useZAxis) {
      const minZ = Math.min(config.minZ, config.maxZ);
      const maxZ = Math.max(config.minZ, config.maxZ);
      const z = Math.max(1 - config.perspective, minZ + (maxZ - minZ) * streamLayer(o));
      depth = (config.perspective + z) / config.perspective;
    }
    return (Math.abs(dir.x) * width + Math.abs(dir.y) * height) * depth + 2 * config.movementAmplitude;
  };
  // Paths sit beside each stream, where the shader reads them; they change only with the look or a turning flow.
  const gustLanes = new Float32Array(65);
  let pathFlow = 0;
  let pathTwist = 0;
  const streamTravel = function (o) {
    return streamData[o + 7] + (streamData[o + 6] + 2) * config.fontSize * config.characterSpacing;
  };
  const spawnStream = function (i, progress) {
    const o = i * STREAM_STRIDE;
    streamData[o] = Math.random() * 2 - 1;
    streamData[o + 2] = Math.random();
    streamData[o + 3] = Math.random();
    streamData[o + 4] = Math.random();
    streamData[o + 5] = Math.random();
    streamData[o + 7] = pathLength(o);
    streamData[o + 1] = progress * streamTravel(o);
  };

  const initStreams = function (firstLoad) {
    // Flat rain falls into an empty screen. A formation starts full: its slow paths would leave it dark for seconds.
    const intro = firstLoad && config.formation === 'curtain';
    const trail = Math.min(SLOT_STRIDE, MAX_GLYPHS, Math.max(1, Math.floor(config.maxTrailLength)));
    const shortest = Math.min(trail, Math.max(1, Math.floor(config.minTrailLength)));
    streamCount = Math.min(Math.max(1, Math.floor(config.numColumns)), Math.floor(MAX_GLYPHS / trail), MAX_STREAMS);
    const rows = Math.ceil((streamCount * 2) / STREAM_TEXTURE_WIDTH);
    if (rows !== streamTexture.image.height) {
      streamTexture.dispose();
      streamTexture = createStreamTexture(rows);
      streamNodes.forEach(function (node) {
        node.value = streamTexture;
      });
    }
    const slots = slotAttribute.array;
    let count = 0;
    for (let i = 0; i < streamCount; i++) {
      const trailLength = Math.min(trail, Math.floor(shortest + (trail + 1 - shortest) * Math.random()));
      streamData[i * STREAM_STRIDE + 6] = trailLength;
      for (let index = 0; index < trailLength; index++) slots[count++] = i * SLOT_STRIDE + index;
      spawnStream(i, intro ? -Math.random() * 0.45 : Math.random());
    }
    slotAttribute.clearUpdateRanges();
    slotAttribute.addUpdateRange(0, count);
    slotAttribute.needsUpdate = true;
    mesh.geometry.instanceCount = count;
  };

  const sizeTargets = function () {
    const w = Math.max(1, Math.round(width * pixelRatio * renderScale));
    const h = Math.max(1, Math.round(height * pixelRatio * renderScale));
    U.texelScale.value = pixelRatio * renderScale;
    rainTarget.setSize(w, h);
    bloomTargets.forEach(function (target, i) {
      target.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    });
    downPasses.forEach(function (pass) {
      pass.half.value.set(0.5 / pass.source.width, 0.5 / pass.source.height);
    });
    upPasses.forEach(function (pass) {
      pass.half.value.set(0.5 / pass.source.width, 0.5 / pass.source.height);
    });
    U.resolution.value.set(w, h);
    if (!ready) return;
    renderer.setRenderTarget(rainTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
  };

  const resize = function (w, h) {
    if (w === width && h === height) return;
    width = Math.max(w, 100);
    height = Math.max(h, 100);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    U.view.value.set(width, height);
    syncUniforms();
    sizeTargets();
    if (maskSurface) drawMaskSource();
    else createMask();
    initStreams(time === 0);
  };
  const resizeObserver = new ResizeObserver(function (entries) {
    const rect = entries[0].contentRect;
    if (rect.width > 0 && rect.height > 0) resize(rect.width, rect.height);
  });
  resizeObserver.observe(canvas);
  const onMove = function (event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) * width) / rect.width - width / 2,
      height / 2 - ((event.clientY - rect.top) * height) / rect.height,
    );
    // Entering snaps to the cursor; after that the effect trails it with a little weight.
    if (!mouseInside) U.mouse.value.copy(pointer);
    mouseInside = true;
  };
  const splashAt = function (x, y) {
    if (!config.useSplashEffect) return;
    U.splashes.array[nextSplash].set(x, y, 1, 0);
    nextSplash = (nextSplash + 1) % MAX_SPLASHES;
  };
  const onDown = function (event) {
    if (audio) void audio.context.resume();
    onMove(event);
    splashAt(pointer.x, pointer.y);
  };
  const onLeave = function () {
    if (mouseInside) splashAt(pointer.x, pointer.y);
    mouseInside = false;
  };
  // Touch drags steer the rain instead of being claimed by the browser as a scroll.
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerleave', onLeave);

  const renderPass = function (quad, target) {
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  const stopAudio = function () {
    audioToken++;
    if (audio) {
      audio.stream.getTracks().forEach(function (track) {
        track.stop();
      });
      void audio.context.close();
    }
    audio = null;
  };
  const startAudio = function () {
    stopAudio();
    const token = audioToken;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .then(function (stream) {
        if (token !== audioToken || destroyed) {
          stream.getTracks().forEach(function (track) {
            track.stop();
          });
          return;
        }
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.5;
        context.createMediaStreamSource(stream).connect(analyser);
        audio = {
          context: context,
          analyser: analyser,
          stream: stream,
          bins: new Uint8Array(analyser.frequencyBinCount),
        };
      })
      .catch(function (error) {
        console.warn('Audio reactive mode unavailable:', error);
      });
  };
  // Loudness speeds up and brightens the rain; sudden jumps in low and mid energy count as beats.
  const readAudio = function (dt) {
    let energy = 0;
    if (audio) {
      audio.analyser.getByteFrequencyData(audio.bins);
      for (let i = 1; i <= 48; i++) energy += audio.bins[i];
      energy = Math.min(1, (energy / (48 * 255)) * config.audioSensitivity);
    }
    audioLevel += (energy - audioLevel) * (1 - Math.pow(0.8, dt * 60));
    beatCooldown -= dt;
    beatGlitch = Math.max(0, beatGlitch - dt * 4);
    if (audio && beatCooldown <= 0 && energy > audioAverage * 1.3 + 0.06) {
      beatCooldown = 0.2;
      beatGlitch = 1;
      splashAt((Math.random() - 0.5) * width * 0.8, (Math.random() - 0.5) * height * 0.8);
    }
    audioAverage += (energy - audioAverage) * (1 - Math.pow(0.95, dt * 60));
    U.pulse.value = audioLevel * 0.6 + beatGlitch * 0.5;
    U.bloomStrength.value = bloomLevel * (1 + audioLevel * 0.4 + beatGlitch * 0.3);
    U.glitchChance.value = Math.min(1, config.glitchChance + beatGlitch * 0.12);
  };

  const setRenderScale = function (scale) {
    if (scale === renderScale) return;
    renderScale = scale;
    sizeTargets();
  };
  const resetQuality = function () {
    scaleLocked = false;
    slowBaseline = 0;
    sampledTime = 0;
    sampledFrames = 0;
    setRenderScale(1);
  };
  // Below about 45 fps, render fewer pixels. If a step brings no real gain the GPU is not the limit: undo and stop.
  const adaptQuality = function (interval) {
    if (!config.adaptiveQuality || scaleLocked || interval <= 0 || interval > 250) return;
    sampledTime += interval;
    if (++sampledFrames < 60) return;
    const average = sampledTime / sampledFrames;
    sampledTime = 0;
    sampledFrames = 0;
    if (slowBaseline && average > slowBaseline * 0.93) {
      scaleLocked = true;
      setRenderScale(Math.min(1, renderScale / 0.8));
    } else if (average > 22 && renderScale > 0.52) {
      slowBaseline = average;
      setRenderScale(renderScale * 0.8);
    } else slowBaseline = 0;
  };

  const animate = function (timestamp) {
    if (document.hidden) {
      lastFrame = null;
      return;
    }
    const dt = lastFrame === null ? 0 : Math.min(Math.max(0, (timestamp - lastFrame) / 1000), 0.05);
    if (lastFrame !== null) adaptQuality(timestamp - lastFrame);
    lastFrame = timestamp;
    time += dt;
    U.time.value = time;
    const smoothing = 1 - Math.pow(0.9, dt * 60);
    U.mouseStrength.value += ((mouseInside ? 1 : 0) - U.mouseStrength.value) * smoothing;
    U.mouse.value.lerp(pointer, 1 - Math.pow(0.7, dt * 60));
    glide(1 - Math.pow(0.88, dt * 60));
    veil = Math.min(1, veil + dt * 2.2);
    U.veil.value = veil * veil * (3 - 2 * veil);
    U.turn.value = (U.turn.value + dt * config.shapeSpin) % (Math.PI * 2);
    readAudio(dt);
    U.splashing.value = 0;
    U.splashes.array.forEach(function (splash) {
      splash.z = config.useSplashEffect ? Math.max(0, splash.z - dt) : 0;
      if (splash.z > 0) U.splashing.value = 1;
    });
    messageLevel = messageTexture ? Math.min(1, messageLevel + dt * 0.4) : 0;
    U.messageOn.value = messageLevel * messageLevel * (3 - 2 * messageLevel);
    if (cameraVideo) drawMaskSource();
    sizeMessageGrid();
    // The lens shifts against the camera, so depth layers slide past each other while the screen plane stays square.
    const mouse = U.mouse.value;
    const reach = config.cameraDrift * Math.min(config.perspective, 400) * 0.12;
    const follow = U.mouseStrength.value;
    const ease = smoothing * 0.25;
    drift.x += (reach * (Math.sin(time * 0.11) + (mouse.x / width) * follow) - drift.x) * ease;
    drift.y += (reach * (Math.sin(time * 0.07 + 1.3) * 0.6 + (mouse.y / height) * follow) - drift.y) * ease;
    camera.position.x = drift.x;
    camera.position.y = drift.y;
    camera.setViewOffset(width, height, -drift.x, drift.y, width, height);
    const target = directionVectors[config.streamDirection];
    dir.set(dir.x + (target[0] - dir.x) * smoothing, dir.y + (target[1] - dir.y) * smoothing).normalize();

    const flow = dir.x * 2 + dir.y;
    if (Math.abs(flow - pathFlow) + Math.abs(U.twist.value - pathTwist) > 0.0001) pathsDirty = true;
    if (pathsDirty) {
      pathFlow = flow;
      pathTwist = U.twist.value;
      pathsDirty = false;
      for (let o = 0; o < streamCount * STREAM_STRIDE; o += STREAM_STRIDE) streamData[o + 7] = pathLength(o);
    }
    // Gusts speed up and slow down neighboring lanes together, so a small table covers every stream.
    const pace = dt * 60 * (1 + audioLevel * 1.5);
    for (let i = 0; i < gustLanes.length; i++) {
      const lane = i / 32 - 1;
      const wind = Math.sin(time * 0.8 + lane * 2.4) * Math.sin(time * 0.29 - lane * 4.1);
      gustLanes[i] = pace * Math.max(0.12, 1 + config.gust * 1.5 * wind);
    }
    const span = config.maxSpeed - config.minSpeed;
    for (let o = 0; o < streamCount * STREAM_STRIDE; o += STREAM_STRIDE) {
      const wind = gustLanes[Math.floor((streamData[o] + 1) * 32)];
      streamData[o + 1] += (config.minSpeed + span * streamData[o + 4]) * wind;
      if (streamData[o + 1] > streamTravel(o)) spawnStream(o / STREAM_STRIDE, 0);
    }
    streamTexture.needsUpdate = true;

    const fade = config.useGhosting ? config.fadeOutSpeed * (1 - config.ghostingIntensity) : config.fadeOutSpeed;
    // While a new look fades in, wipe what the previous one left on screen.
    U.fade.value = 1 - Math.pow(1 - Math.max(fade, 0.3 * (1 - veil)), dt * 60);
    renderPass(fadeQuad, rainTarget);
    renderer.render(scene, camera);
    if (config.useGlow) {
      downPasses.forEach(function (pass) {
        renderPass(pass.quad, pass.target);
      });
      upPasses.forEach(function (pass) {
        renderPass(pass.quad, pass.target);
      });
    }
    renderPass(compositeQuad, null);
    animationFrameId = requestAnimationFrame(animate);
  };
  const onVisibility = function () {
    cancelAnimationFrame(animationFrameId);
    lastFrame = null;
    if (ready && !document.hidden) animationFrameId = requestAnimationFrame(animate);
  };
  document.addEventListener('visibilitychange', onVisibility);

  const rebuild = function () {
    if (atlasDirty) {
      createTextureAtlas();
      atlasDirty = false;
    }
    mesh.material = rainMaterialFor(config.formation);
    resetQuality();
    initStreams(false);
  };
  const update = function (newConfig) {
    const prev = config;
    config = Object.assign({}, newConfig);
    syncUniforms();
    const textMask = config.revealSource !== 'image' && config.revealSource !== 'camera';
    const maskKeys = textMask ? ['revealSource', 'message', 'fontFamily'] : ['revealSource', 'revealImage'];
    if (
      maskKeys.some(function (key) {
        return prev[key] !== config[key];
      })
    )
      createMask();
    atlasDirty =
      atlasDirty ||
      ['glyphSet', 'customGlyphSet', 'fontFamily', 'fontWeight'].some(function (key) {
        return prev[key] !== config[key];
      });
    const structureChanged = ['numColumns', 'minTrailLength', 'maxTrailLength', 'formation'].some(function (key) {
      return prev[key] !== config[key];
    });
    if (prev.audioReactive !== config.audioReactive) {
      if (config.audioReactive) startAudio();
      else stopAudio();
    }
    if (prev.adaptiveQuality !== config.adaptiveQuality) resetQuality();
    if (prev.formation !== config.formation || (config.preset && prev.preset !== config.preset)) veil = 0;
    if (atlasDirty || structureChanged) {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(rebuild, STRUCTURAL_REBUILD_MS);
    }
  };
  const destroy = function () {
    destroyed = true;
    cancelAnimationFrame(animationFrameId);
    clearTimeout(debounceTimer);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerleave', onLeave);
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    if (atlas) atlas.dispose();
    maskToken++;
    stopCamera();
    stopAudio();
    if (messageTexture) messageTexture.dispose();
    emptyTexture.dispose();
    streamTexture.dispose();
    mesh.geometry.dispose();
    messageMesh.geometry.dispose();
    messageMaterial.dispose();
    Object.keys(rainMaterials).forEach(function (key) {
      rainMaterials[key].dispose();
    });
    [fadeQuad, compositeQuad]
      .concat(
        downPasses.map(function (p) {
          return p.quad;
        }),
        upPasses.map(function (p) {
          return p.quad;
        }),
      )
      .forEach(function (quad) {
        quad.material.dispose();
      });
    rainTarget.dispose();
    bloomTargets.forEach(function (t) {
      t.dispose();
    });
    renderer.dispose();
  };
  syncUniforms();
  glide(1);
  sizeTargets();
  createMask();
  if (config.audioReactive) startAudio();
  const whenReady = renderer.init().then(function () {
    if (destroyed) return null;
    ready = true;
    createTextureAtlas();
    initStreams(true);
    sizeTargets();
    animationFrameId = requestAnimationFrame(animate);
    return renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  });
  return { update: update, destroy: destroy, ready: whenReady };
}
