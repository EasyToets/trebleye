// Het dartbord in echt 3D (WebGL2), helemaal zelf getekend: sisal, draad, schaduw en darts van metaal.
// Bord3D.paint(canvas, scene) geeft false als het toestel geen 3D kan; dan tekent de app het platte bord.
(function (root) {
  const R = Board.R, ORDER = Board.ORDER, F = n => n.toFixed(4), SUN = [-.40, .52, .755];
  let gl = null, cv = null, dead = false, P = {}, M = {}, shade = null, marks = null, font = '';

  // ---------- rekenen ----------
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function camera({ yaw = 0, pitch = 0, roll = 0, dist = 900, at = [0, 0, 0], shift = [0, 0] }, ratio) {
    const eye = [at[0] + dist * Math.sin(yaw) * Math.cos(pitch), at[1] + dist * Math.sin(pitch), at[2] + dist * Math.cos(yaw) * Math.cos(pitch)];
    const z = unit([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = unit(cross([Math.sin(roll), Math.cos(roll), 0], z)), y = cross(z, x);
    const view = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    const f = 1 / Math.tan(.27), n = 40, r = 4000, w = f * Math.min(1, 1 / ratio), h = f * Math.min(1, ratio);
    return { eye, x, y, z, m: mul(new Float32Array([w, 0, 0, 0, 0, h, 0, 0, -shift[0], -shift[1], -(r + n) / (r - n), -1, 0, 0, -2 * r * n / (r - n), 0]), view) };
  }
  // Dart: punt in de oorsprong, staart langs dir, spin om zijn eigen as.
  function place(p, dir, spin, s) {
    const z = unit(dir), x0 = unit(cross([0, 1, 0], z)), y0 = cross(z, x0), c = Math.cos(spin), q = Math.sin(spin), x = x0.map((v, i) => v * c + y0[i] * q), y = y0.map((v, i) => v * c - x0[i] * q);
    return new Float32Array([...x.map(v => v * s), 0, ...y.map(v => v * s), 0, ...z.map(v => v * s), 0, ...p, 1]);
  }

  // ---------- vormen: plek, richting, kleur, metaal ----------
  function lathe(out, pts, seg = 20) { // pts: [z, straal, kleur, metaal]
    for (let i = 0; i + 1 < pts.length; i++) {
      const [z0, r0] = pts[i], [z1, r1, col, metal] = pts[i + 1], nz = r0 - r1, nr = z1 - z0, l = Math.hypot(nz, nr) || 1;
      const v = (z, r, a) => out.push(r * Math.cos(a), r * Math.sin(a), z, nr / l * Math.cos(a), nr / l * Math.sin(a), nz / l, ...col, metal);
      for (let k = 0; k < seg; k++) { const a = k / seg * 6.28319, b = (k + 1) / seg * 6.28319; v(z0, r0, a); v(z0, r0, b); v(z1, r1, b); v(z0, r0, a); v(z1, r1, b); v(z1, r1, a); }
    }
  }
  function tube(out, path, r, col, metal, closed) {
    const n = path.length, S = 6, rows = path.map((p, i) => {
      const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = unit([b[0] - a[0], b[1] - a[1], 0]), s = [-t[1], t[0], 0];
      return Array.from({ length: S + 1 }, (_, k) => { const w = k / S * 6.28319, no = [s[0] * Math.cos(w), s[1] * Math.cos(w), Math.sin(w)]; return [p[0] + no[0] * r, p[1] + no[1] * r, p[2] + no[2] * r, ...no, ...col, metal]; });
    });
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < S; k++) { const a = rows[i], b = rows[(i + 1) % n]; out.push(...a[k], ...b[k], ...b[k + 1], ...a[k], ...b[k + 1], ...a[k + 1]); }
  }
  function shapes() {
    const board = [], dart = [], steel = [.80, .79, .77], dark = [.075, .078, .085];
    // Zijkant van het bord en de stalen band.
    lathe(board, [[-34, 221, dark, 0], [-34, 226, dark, .1], [-3, 227, dark, .15], [1.2, 226, [.16, .165, .175], .4], [1.6, 223, [.2, .2, .21], .4], [0, 221, dark, .1]], 96);
    const ring = (r, z, t, col) => tube(board, Array.from({ length: 120 }, (_, i) => [r * Math.cos(i / 120 * 6.28319), r * Math.sin(i / 120 * 6.28319), z]), t, col, 1, true);
    for (const r of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) ring(r, .5, .62, steel);
    for (let i = 0; i < 20; i++) { const a = (i * 18 - 9) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); tube(board, [[R.outerBull * s, R.outerBull * c, .8], [R.doubleOut * s, R.doubleOut * c, .8], [176 * s, 176 * c, .4]], .62, steel, 1); }
    ring(216, 1.2, 1.1, steel);
    // Dart van 122 mm: punt, barrel met groeven, shaft en vier flights.
    const s = [.82, .81, .79], g = [.30, .30, .32], b = [.63, .61, .57], black = [.05, .05, .055], pts = [[0, .12, s, 1], [5, .75, s, 1], [25, 1.05, s, 1], [26, 2.6, b, 1], [30, 3.5, b, 1]];
    for (let z = 33; z < 60; z += 3) pts.push([z, 3.6, b, 1], [z + .5, 3.1, g, .7], [z + 1.3, 3.1, g, .7], [z + 1.8, 3.6, b, 1]);
    pts.push([64, 3.5, b, 1], [68, 2.6, b, 1], [68.5, 2, black, .3], [92, 1.7, black, .3], [118, 1.2, black, .3], [119, 0, black, .3]); lathe(dart, pts, 18);
    const f = [[84, .6], [91, 15], [97, 19.5], [116, 20.5], [122, 16], [122, .6]];
    for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + .785, c = Math.cos(a), v = Math.sin(a); for (let i = 1; i + 1 < f.length; i++) for (const [z, r] of [f[0], f[i], f[i + 1]]) dart.push(r * c, r * v, z, -v, c, 0, -1, r / 20.5, 0, .12); }
    return { board, dart };
  }

  // ---------- kaartjes voor de grafische chip ----------
  const HEAD = '#version 300 es\nprecision highp float;\n';
  const LIGHT = `const vec3 sun = vec3(${SUN.map(F)});
  vec3 lit(vec3 col, vec3 n, vec3 e, float metal, float sh) {
    float d = max(dot(n, sun), 0.) * (1. - sh), fill = .5 + .5 * n.y; vec3 h = normalize(sun + e), r = reflect(-e, n);
    float spec = pow(max(dot(n, h), 0.), mix(18., 70., metal)) * (1. - sh);
    float room = smoothstep(-.2, .9, r.y) * .75 + smoothstep(.55, .9, r.z) * .5 + .12;
    vec3 base = col * (.30 + .16 * fill + .86 * d), chrome = col * (room * (1. - .45 * sh)) + vec3(1., .96, .88) * spec * 1.3;
    return mix(base + spec * .16, chrome, metal);
  }`;
  const VS = HEAD + `in vec3 a; in vec3 n; in vec3 c; in float k; uniform mat4 uM, uV; uniform vec3 uF, uF2; out vec3 vp, vn, vc; out float vk, fl, al;
  void main() { vec4 w = uM * vec4(a, 1.); vp = w.xyz; vn = mat3(uM) * n; fl = c.x < 0. ? c.y : -1.; al = c.z; vc = c.x < 0. ? uF : c; vk = k; gl_Position = uV * w; }`;
  const FS = HEAD + `in vec3 vp, vn, vc; in float vk, fl, al; uniform vec3 uE, uF2; uniform float uA, uP; out vec4 o; ${LIGHT}
  void main() { vec3 e = normalize(uE - vp), n = normalize(vn); if (dot(n, e) < 0.) n = -n; vec3 c = vc;
    if (fl >= 0.) { float w = fwidth(fl) + .004, t = 0.; // opdruk op de flight
      if (uP < .5) t = max(1. - smoothstep(.3, .36, fl), step(.9, fl)); else if (uP < 1.5) t = 0.; else if (uP < 2.5) t = smoothstep(-w, w, abs(fract((fl + al * 1.7) * 2.6) - .5) - .25);
      else if (uP < 3.5) t = smoothstep(.5 - w, .5 + w, al); else { vec2 q = fract(vec2(fl * 1.05 + al, fl * 1.05 - al) * 3.) - .5; t = step(0., q.x * q.y); } c = mix(vc, uF2, t); }
     vec3 q = lit(c, n, e, vk, 0.); if (fl >= 0.) q = max(q, c * .82); o = vec4(q, 1.) * uA; }`;
  // Schaduw: alles plat op het bord, gezien vanuit de lamp.
  const VD = HEAD + `in vec3 a; uniform mat4 uM; void main() { vec3 w = (uM * vec4(a, 1.)).xyz; w.xy -= vec2(${F(SUN[0] / SUN[2])}, ${F(SUN[1] / SUN[2])}) * max(w.z, 0.) * .8; gl_Position = vec4(w.xy / 250., 0., 1.); }`;
  const FD = HEAD + 'uniform float uA; out vec4 o; void main() { o = vec4(uA); }';
  const VB = HEAD + 'in vec2 q; uniform mat4 uV; uniform float uZ, uS; out vec2 p; void main() { p = q * uS; gl_Position = uV * vec4(p, uZ, 1.); }';
  const FW = HEAD + 'in vec2 p; out vec4 o; void main() { float d = length(p - vec2(18., -28.)); o = vec4(0., 0., 0., .5 * smoothstep(262., 200., d)); }';
  const FB = HEAD + `in vec2 p; uniform vec3 uE; uniform sampler2D uS2, uN; uniform vec4 uL[6]; uniform vec4 uC[6]; out vec4 o; ${LIGHT}
  float h1(vec2 v) { v = fract(v * vec2(123.34, 456.21)); v += dot(v, v + 45.32); return fract(v.x * v.y); }
  float no(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
  float band(float r, float a, float b, float w) { return smoothstep(a - w, a + w, r) * (1. - smoothstep(b - w, b + w, r)); }
  float wire(vec2 v) { float r = length(v), a = atan(v.x, v.y) + ${F(Math.PI / 20)}; float d = min(min(min(abs(r - ${F(R.bull)}), abs(r - ${F(R.outerBull)})), min(abs(r - ${F(R.trebleIn)}), abs(r - ${F(R.trebleOut)}))), min(abs(r - ${F(R.doubleIn)}), abs(r - ${F(R.doubleOut)})));
    float g = abs(fract(a / ${F(Math.PI / 10)} + .5) - .5) * ${F(Math.PI / 10)} * r; if (r > ${F(R.outerBull)} && r < 176.) d = min(d, g); return min(d, abs(r - 216.) * .6); }
  void main() {
    float r = length(p), a = atan(p.x, p.y), w = max(fwidth(r) * .7, .05); if (r > 223.) discard;
    float s = floor((a + ${F(Math.PI / 20)}) / ${F(Math.PI / 10)}); float odd = mod(s + 20., 2.);
    vec3 red = vec3(.74, .085, .09), green = vec3(.02, .39, .22), sis = vec3(.86, .74, .51), blk = vec3(.062, .06, .058);
    vec3 col = mix(blk, sis, odd), ring = mix(red, green, odd);
    col = mix(col, ring, band(r, ${F(R.trebleIn)}, ${F(R.trebleOut)}, w)); col = mix(col, ring, band(r, ${F(R.doubleIn)}, ${F(R.doubleOut)}, w));
    col = mix(col, green, 1. - smoothstep(${F(R.outerBull)} - w, ${F(R.outerBull)} + w, r)); col = mix(col, red, 1. - smoothstep(${F(R.bull)} - w, ${F(R.bull)} + w, r));
    float out_ = smoothstep(${F(R.doubleOut)} - w, ${F(R.doubleOut)} + w, r), far = clamp(1.4 - w * 1.5, .25, 1.);
    // Sisal: duizenden vezels die recht op je af staan.
    float f1 = no(p * 1.7), f2 = h1(floor(p * 2.4)), f3 = no(p * .11 + 7.); float grain = ((f1 - .5) * .34 + (f2 - .5) * .22) * far * (1. - out_) + (f3 - .5) * .13;
    col *= 1. + grain; col += (f2 - .5) * .035 * far * (1. - out_);
    vec3 n = normalize(vec3((no(p * 1.7 + vec2(.6, 0)) - f1) * .5 * far * (1. - out_), (no(p * 1.7 + vec2(0, .6)) - f1) * .5 * far * (1. - out_), 1.));
    vec2 uv = p / 500. + .5; col = mix(col, vec3(.055, .057, .063), out_);
    float num = texture(uN, uv).r, ns = texture(uN, uv + vec2(-.0028, .0036)).r; col *= 1. - .6 * ns * out_; col = mix(col, vec3(.93, .90, .82), num);
    // Schaduw van de draad en van de darts.
    float ws = 1. - smoothstep(.35, 1.15, wire(p + vec2(${F(SUN[0])}, ${F(SUN[1])}) * 1.7)); float sh = 0.; for (int i = 0; i < 12; i++) { float t = float(i) * 2.399, q = sqrt(float(i) / 12.) * .0075; sh += texture(uS2, uv + vec2(cos(t), sin(t)) * q).r; } sh = max(sh / 12. * .92, ws * .6);
    vec3 e = normalize(uE - vec3(p, 0.)); vec3 q = lit(col, n, e, 0., sh); q *= 1.06 - .22 * smoothstep(60., 235., r);
    // Geraakte vakken gloeien.
    for (int i = 0; i < 6; i++) { if (uC[i].a <= 0.) continue; float dr = max(uL[i].y - r, r - uL[i].z), da = -99.; if (uL[i].x >= 0.) { float t = a - uL[i].x * ${F(Math.PI / 10)}; t = mod(t + 3.14159, 6.28319) - 3.14159; da = (abs(t) - ${F(Math.PI / 20)}) * r; }
      float d = max(dr, da), in_ = 1. - smoothstep(-w, w, d); q = mix(q, uC[i].rgb * (1.05 + .3 * (1. - sh)) * (1. + grain * .6), in_ * min(1., uC[i].a)); q += uC[i].rgb * uC[i].a * (1. - in_) * (exp(-max(d, 0.) / 5.) * .6 + exp(-max(d, 0.) / 26.) * .24); }
    o = vec4(q, 1.);
  }`;
  const VP = HEAD + 'in vec4 b; in vec4 c; uniform mat4 uV; uniform float uH; out vec4 vc; void main() { gl_Position = uV * vec4(b.xyz, 1.); gl_PointSize = b.w * uH / gl_Position.w; vc = c; }';
  const FP = HEAD + 'in vec4 vc; out vec4 o; void main() { vec2 q = gl_PointCoord - .5; if (abs(q.x) + abs(q.y) * .7 > .42) discard; o = vec4(vc.rgb * vc.a, vc.a); }';

  function program(vs, fs) {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u };
  }
  function mesh(data, parts, prog) {
    const v = gl.createVertexArray(), b = gl.createBuffer(), step = parts.reduce((n, q) => n + q[1], 0); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    let at = 0; for (const [n, size] of parts) { const l = gl.getAttribLocation(prog.p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, step * 4, at * 4); } at += size; } return { v, b, n: data.length / step };
  }
  function numbers() { // cijferring als plaatje
    const c = document.createElement('canvas'), S = 1024, g = c.getContext('2d'), k = S / 500; c.width = c.height = S; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 extra-condensed ${36 * k}px Archivo, "Arial Narrow", sans-serif`;
    ORDER.forEach((n, i) => { const a = i * Math.PI / 10; g.fillText(n, S / 2 + 195 * k * Math.sin(a), S / 2 - 195 * k * Math.cos(a) + k * 1.5); });
    marks = marks || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, marks); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); font = root.Bord3D.font;
  }
  function start() {
    cv = document.createElement('canvas'); gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true }); if (!gl) throw new Error('geen webgl2');
    cv.addEventListener('webglcontextlost', () => { gl = null; marks = null; shade = null; kits.clear(); }); // de volgende keer opnieuw opbouwen
    P = { solid: program(VS, FS), flat: program(VD, FD), wall: program(VB, FW), face: program(VB, FB), dust: program(VP, FP) };
    const s = shapes(), full = [['a', 3], ['n', 3], ['c', 3], ['k', 1]], quad = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    M = { board: mesh(s.board, full, P.solid), dart: mesh(s.dart, full, P.solid), flat: mesh(s.dart, full, P.flat), wall: mesh(quad, [['q', 2]], P.wall), face: mesh(quad, [['q', 2]], P.face), dust: mesh([0, 0, 0, 0, 0, 0, 0, 0], [['b', 4], ['c', 4]], P.dust) };
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); shade = { t, f };
  }
  const ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  // Een vak als [nummer in de ring, van, tot]; een enkel zonder plek is allebei de delen.
  function cells(n, m, at) {
    if (!m) return []; if (n === 25) return [m === 2 ? [-1, -1, R.bull] : [-1, R.bull, R.outerBull]]; const i = ORDER.indexOf(n);
    if (m === 3) return [[i, R.trebleIn, R.trebleOut]]; if (m === 2) return [[i, R.doubleIn, R.doubleOut]];
    return [[i, R.outerBull, R.trebleIn], [i, R.trebleOut, R.doubleIn]].filter((_, k) => at == null || (at < 103) === !k);
  }
  // Elke dartset krijgt één keer een vorm; daarna is tekenen gratis.
  const kits = new Map();
  function shape(kit, fine) {
    const key = JSON.stringify([kit, !!fine]); let m = kits.get(key); if (m) return m;
    if (kits.size > 12) { const [old, o] = kits.entries().next().value; gl.deleteVertexArray(o.v); gl.deleteBuffer(o.b); kits.delete(old); }
    m = mesh(Pijl.build(kit, fine), [['a', 3], ['n', 3], ['c', 3], ['k', 1]], P.solid); kits.set(key, m); return m;
  }
  function one(m, { kit, col, col2 }, fine) { // programma 'solid' staat al klaar
    const s = P.solid, q = kit ? shape(kit, fine) : M.dart; gl.useProgram(s.p); gl.bindVertexArray(q.v); gl.uniformMatrix4fv(s.u.uM, false, m); gl.uniform1f(s.u.uP, kit ? Pijl.prints.indexOf(kit.fp) : 0);
    gl.uniform3fv(s.u.uF, kit ? Pijl.INK[kit.fc][1] : col || [.82, .1, .09]); gl.uniform3fv(s.u.uF2, kit ? Pijl.INK[kit.fd][1] : col2 || [.97, .94, .86]); gl.drawArrays(gl.TRIANGLES, 0, q.n);
  }
  // Vitrine: alleen de dart, liggend, op een doorzichtige achtergrond. view: { yaw, pitch, spin, dist, at (mm vanaf de punt) }
  function dart(target, kit, view) {
    if (dead) return false;
    try {
      if (!gl) start(); const W = target.width, H = target.height; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const c = camera({ yaw: view.yaw, pitch: view.pitch, dist: view.dist, at: [0, 0, 0] }, W / H), s = P.solid;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      gl.useProgram(s.p); gl.uniformMatrix4fv(s.u.uV, false, c.m); gl.uniform3fv(s.u.uE, c.eye); gl.uniform1f(s.u.uA, 1); one(place([-view.at, 0, 0], [1, 0, 0], view.spin, 1), { kit }, true);
      const g = target.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(cv, 0, 0); return true;
    } catch (e) { console.warn('3D uit:', e.message); dead = true; return false; }
  }
  // scene: cam, darts [{x, y (omlaag, mm), away 0..1, dir, spin, col, col2}], lit [{cell, col, k}], dust [[x, y, z, maat, r, g, b, a]]
  function paint(target, { cam, darts = [], lit = [], dust = [] }) {
    if (dead) return false;
    try {
      if (!gl) start(); if (font !== root.Bord3D.font) numbers();
      const W = target.width, H = target.height; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const c = camera(cam, W / H), at = darts.map(d => { const dir = unit(d.dir), far = (d.away || 0) * 620; return { m: place([d.x + dir[0] * far, -d.y + dir[1] * far - (d.away || 0) * 60, dir[2] * far - 5 * (1 - (d.away || 0))], dir, d.spin || 0, d.size || 1), d }; });
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shade.f); gl.viewport(0, 0, 1024, 1024); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(P.flat.p); gl.bindVertexArray(M.flat.v);
      for (const q of at) { gl.uniform1f(P.flat.u.uA, 1); gl.uniformMatrix4fv(P.flat.u.uM, false, q.m); gl.drawArrays(gl.TRIANGLES, 0, M.flat.n); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const flat = (q, m, z, s) => { gl.useProgram(q.p); gl.bindVertexArray(m.v); gl.uniformMatrix4fv(q.u.uV, false, c.m); gl.uniform1f(q.u.uZ, z); gl.uniform1f(q.u.uS, s); };
      flat(P.wall, M.wall, -36, 420); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.DEPTH_TEST); flat(P.face, M.face, 0, 224); gl.uniform3fv(P.face.u.uE, c.eye); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shade.t); gl.uniform1i(P.face.u.uS2, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, marks); gl.uniform1i(P.face.u.uN, 1); gl.activeTexture(gl.TEXTURE0);
      const L = new Float32Array(24), C = new Float32Array(24); lit.slice(0, 6).forEach((l, i) => { L.set(l.cell, i * 4); C.set([...l.col, l.k], i * 4); }); gl.uniform4fv(P.face.u.uL, L); gl.uniform4fv(P.face.u.uC, C); gl.drawArrays(gl.TRIANGLES, 0, 6);
      const s = P.solid; gl.useProgram(s.p); gl.uniformMatrix4fv(s.u.uV, false, c.m); gl.uniform3fv(s.u.uE, c.eye); gl.uniform1f(s.u.uA, 1); gl.uniformMatrix4fv(s.u.uM, false, ONE); gl.bindVertexArray(M.board.v); gl.drawArrays(gl.TRIANGLES, 0, M.board.n);
      for (const q of at) one(q.m, q.d);
      if (dust.length) { const q = P.dust; gl.useProgram(q.p); gl.depthMask(false); gl.uniformMatrix4fv(q.u.uV, false, c.m); gl.uniform1f(q.u.uH, H * 3.6); gl.bindVertexArray(M.dust.v); gl.bindBuffer(gl.ARRAY_BUFFER, M.dust.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dust.flat()), gl.DYNAMIC_DRAW); gl.drawArrays(gl.POINTS, 0, dust.length); gl.depthMask(true); }
      const g = target.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.drawImage(cv, 0, 0); return true;
    } catch (e) { console.warn('3D uit:', e.message); dead = true; return false; }
  }
  // Waar een tik op het scherm het bord raakt, in mm (y omhoog).
  function hit(cam, ratio, nx, ny) {
    const { eye, z, x, y } = camera(cam, ratio), h = Math.tan(.27) * Math.max(1, 1 / ratio), w = Math.tan(.27) * Math.max(1, ratio), sx = (nx - (cam.shift || [0, 0])[0]) * w, sy = (ny - (cam.shift || [0, 0])[1]) * h;
    const d = [0, 1, 2].map(i => x[i] * sx + y[i] * sy - z[i]), t = -eye[2] / d[2]; return t > 0 ? [eye[0] + d[0] * t, eye[1] + d[1] * t] : null;
  }
  root.Bord3D = { paint, dart, cells, hit, font: 1 }; // font ophogen = cijfers opnieuw tekenen
})(this);
