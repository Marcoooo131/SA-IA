// Le cerveau de Veanio en trois dimensions (WebGL, Three.js). Ce fichier ne connaît que des nombres : il dessine l'état qu'on lui donne.
// Un lien n'est lumineux que si le module est vraiment utilisable, et n'est parcouru que par un vrai échange (`flow`).
import * as THREE from "three";

export type State = "idle" | "listen" | "think" | "act" | "wait" | "done" | "trouble";
export type Node = { x: number; y: number; on: boolean };   // position en pixels depuis le centre, vers le haut
export type Scene = { state: (s: State) => void; nodes: (n: Node[]) => void; flow: (i: number, back?: boolean) => void; size: (w: number, h: number, r: number) => void; look: (x: number, y: number) => void; stop: () => void };

// Les couleurs sont mélangées telles qu'on les voit : pas de conversion par la bibliothèque.
const shade = (hex: string) => new THREE.Color(hex).convertLinearToSRGB(), CYAN = shade("#55d6ff"), BLUE = shade("#2f6bff"), ORANGE = shade("#ff9a3c"), RED = shade("#ff5a4e");
type Look = { amp: number; spin: number; net: number; light: number; rings: number; warm: number; ill: number; size: number };
const LOOKS: Record<State, Look> = {
  idle: { amp: .02, spin: .1, net: .3, light: .72, rings: .25, warm: 0, ill: 0, size: 1 }, listen: { amp: .06, spin: .16, net: .5, light: 1, rings: .4, warm: .1, ill: 0, size: 1.03 },
  think: { amp: .03, spin: .55, net: 1.5, light: 1, rings: .8, warm: 0, ill: 0, size: .97 }, act: { amp: .025, spin: .4, net: 1, light: 1.12, rings: 1.8, warm: .25, ill: 0, size: 1 },
  wait: { amp: .018, spin: .07, net: .25, light: .9, rings: .12, warm: 1, ill: 0, size: 1 }, done: { amp: .02, spin: .2, net: .6, light: 1.25, rings: .5, warm: 0, ill: 0, size: 1.05 },
  trouble: { amp: .09, spin: .03, net: .08, light: .6, rings: .05, warm: 0, ill: 1, size: .97 },
};
const NOISE = `float wob(vec3 p, float t){ return sin(p.x*3.1+t)*sin(p.y*2.7-t*.8)*.55 + sin(p.y*5.3+t*1.3)*sin(p.z*4.7+t*.6)*.3 + sin(p.z*7.1-t*1.7+p.x*2.)*.15; }`;

export function build(canvas: HTMLCanvasElement, still: boolean): Scene {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });   // lève une erreur sans WebGL : l'appelant garde l'orbe dessinée
  gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  gl.setClearColor(0, 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .1, 60), ball = new THREE.Group();
  scene.add(ball);
  const u = { t: { value: 0 }, amp: { value: .02 }, light: { value: .7 }, net: { value: .3 }, warm: { value: 0 }, ill: { value: 0 }, cyan: { value: CYAN }, blue: { value: BLUE }, orange: { value: ORANGE }, red: { value: RED } };
  const glow = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, ...o, uniforms: { ...u, ...o.uniforms } });
  const TINT = `vec3 tint(vec3 c){ c = mix(c, orange, warm*.82); return mix(c, red, ill*.75); } vec4 add(vec3 c){ float a = clamp(max(c.r, max(c.g, c.b)), 0., 1.); return vec4(c/max(a,1e-3), a); }`, HEAD = `uniform float t, light, net, warm, ill; uniform vec3 cyan, blue, orange, red; ${TINT}`;

  // Coque de verre : transparente de face, lumineuse sur le bord, avec un reflet qui se déplace.
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 24), glow({
    vertexShader: `uniform float t, amp; varying vec3 n, v, p; ${NOISE} void main(){ p = position; vec3 q = position*(1.+amp*wob(position, t*1.4)); vec4 m = modelViewMatrix*vec4(q,1.); n = normalize(normalMatrix*normal); v = normalize(-m.xyz); gl_Position = projectionMatrix*m; }`,
    fragmentShader: `${HEAD} varying vec3 n, v, p; void main(){ float f = 1.-abs(dot(n,v)); float edge = pow(f,2.6); float line = smoothstep(.93,1.,sin(p.y*46.+t*.9)*.5+.5)*.16*(1.-f); float spec = pow(max(dot(reflect(-v,n), normalize(vec3(-.5,.75,.6))),0.),26.); vec3 c = tint(mix(blue, cyan, edge)); gl_FragColor = add((c*(edge*1.05+line+.05)+vec3(1.)*spec*.55)*light); }`,
  }));
  ball.add(shell);

  // Réseau intérieur : des points reliés à leurs voisins, parcourus d'impulsions plus vives quand il réfléchit.
  const pts: THREE.Vector3[] = Array.from({ length: 96 }, (_, i) => { const y = 1 - (2 * (i + .5)) / 96, a = i * 2.39996, w = Math.sqrt(1 - y * y), r = .34 + .56 * (((i * 37) % 96) / 96) ** .6; return new THREE.Vector3(Math.cos(a) * w * r, y * r, Math.sin(a) * w * r); });
  const seg: number[] = [], run: number[] = [], seed: number[] = [];
  pts.forEach((a, i) => pts.map((b, k) => ({ k, d: a.distanceTo(b) })).filter((x) => x.k > i && x.d < .46).sort((x, y) => x.d - y.d).slice(0, 4).forEach(({ k }) => { const b = pts[k], s = ((i * 13 + k * 7) % 100) / 100; seg.push(a.x, a.y, a.z, b.x, b.y, b.z); run.push(0, 1); seed.push(s, s); }));
  const net = new THREE.BufferGeometry();
  net.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3)); net.setAttribute("run", new THREE.Float32BufferAttribute(run, 1)); net.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
  ball.add(new THREE.LineSegments(net, glow({
    vertexShader: `attribute float run, seed; varying float r, s, z; void main(){ r = run; s = seed; vec4 m = modelViewMatrix*vec4(position,1.); z = clamp((position.z+1.)*.5,0.,1.); gl_Position = projectionMatrix*m; }`,
    fragmentShader: `${HEAD} varying float r, s, z; void main(){ float head = fract(t*(.12+net*.42)+s*3.7), d = abs(r-head); float spark = smoothstep(.22,0.,d)*step(s, .25+net*.6); gl_FragColor = add((tint(mix(blue,cyan,.35+spark*.65))*(.2+.16*net+spark*1.5))*light); }`,
  })));
  const dots = new THREE.BufferGeometry().setFromPoints(pts);
  ball.add(new THREE.Points(dots, glow({
    uniforms: { px: { value: gl.getPixelRatio() } }, vertexShader: `uniform float px; varying float z; void main(){ vec4 m = modelViewMatrix*vec4(position,1.); z = position.z; gl_PointSize = px*(2.2+1.4*position.z)*(6./-m.z)*1.6; gl_Position = projectionMatrix*m; }`,
    fragmentShader: `${HEAD} varying float z; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = add((tint(mix(cyan, vec3(1.), .3))*smoothstep(.5,.1,d)*.9)*light); }`,
  })));

  // Noyau : le point orange du logo, avec son halo. Il respire, et bat plus fort quand il attend un accord.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), glow({
    vertexShader: `varying vec2 q; void main(){ q = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `${HEAD} varying vec2 q; void main(){ float d = length(q)*2.6; float beat = .86+.14*sin(t*1.25)+warm*.22*sin(t*3.2); float core = exp(-d*d*34.)*1.9*beat, warmth = exp(-d*d*5.)*.42*beat, air = exp(-d*1.55)*.3*smoothstep(2.6,1.2,d); vec3 c = orange*core*.9+vec3(1.,.93,.82)*exp(-d*d*120.)*1.2+orange*warmth+mix(blue,cyan,.25)*air; gl_FragColor = add((mix(c, red*dot(c,vec3(.4)), ill*.6))*light); }`,
  }));
  scene.add(halo);

  // Anneaux orbitaux.
  const rings = [[1.34, .0085, 1.25, .2, 0], [1.52, .006, -1.05, .5, 1], [1.72, .0045, .42, -.95, 2]].map(([r, w, x, y, k]) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 6, 220), glow({ uniforms: { k: { value: k }, a: { value: 0 } },
      vertexShader: `varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `${HEAD} uniform float k, a; varying vec2 q; void main(){ float s = fract(q.x-a), tail = pow(s, 5.), dash = smoothstep(.35,.5,abs(fract(q.x*(24.+k*12.))-.5)*2.); vec3 c = tint(k==1. ? mix(orange,cyan,.15) : mix(blue,cyan,.6)); gl_FragColor = add((c*(.2+.16*dash+tail*1.5))*light); }` }));
    m.rotation.set(x, y, 0);
    scene.add(m);
    return m;
  });

  // Poussière lumineuse, animée par la carte graphique.
  const N = 700, dust = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + .5)) / N, a = i * 2.39996, w = Math.sqrt(1 - y * y), r = 1.15 + 1.9 * (((i * 61) % N) / N); dust.set([Math.cos(a) * w * r, y * r * .8, Math.sin(a) * w * r], i * 3); rnd[i] = ((i * 29) % 100) / 100; }
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute("position", new THREE.BufferAttribute(dust, 3)); cloud.setAttribute("rnd", new THREE.BufferAttribute(rnd, 1));
  const haze = new THREE.Points(cloud, glow({ uniforms: { px: { value: gl.getPixelRatio() } },
    vertexShader: `uniform float px, t; attribute float rnd; varying float b, w; void main(){ vec3 p = position*(1.+.035*sin(t*.5+rnd*6.28)); vec4 m = modelViewMatrix*vec4(p,1.); b = .35+.65*abs(sin(t*(.3+rnd*.5)+rnd*20.)); w = step(.9,rnd); gl_PointSize = px*(1.1+rnd*1.5)*(5.5/-m.z)*1.25; gl_Position = projectionMatrix*m; }`,
    fragmentShader: `${HEAD} varying float b, w; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = add((mix(tint(mix(blue,cyan,.7)), orange, w)*smoothstep(.5,.05,d)*b*.75)*light); }` }));
  scene.add(haze);

  // L'onde d'une action réussie : une seule, quand le serveur a confirmé.
  const wave = new THREE.Mesh(new THREE.RingGeometry(.985, 1, 128), glow({ uniforms: { a: { value: 0 } }, vertexShader: `void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `${HEAD} uniform float a; void main(){ gl_FragColor = add(mix(cyan,vec3(1.),.5)*a); }` }));
  scene.add(wave);

  type Link = { mesh: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>; on: number; want: number; flow: number; back: number };
  let links: Link[] = [], unit = 1, now: State = "idle", raf = 0, last = 0, ripple = 1, seen = true, tx = 0, ty = 0;
  const look: Look = { ...LOOKS.idle };
  const drop = () => { links.forEach((l) => { scene.remove(l.mesh); l.mesh.geometry.dispose(); l.mesh.material.dispose(); }); links = []; };

  const nodes = (list: Node[]) => {
    const was = links.map((l) => l.on);
    drop();
    links = list.map((n, i) => {
      const end = new THREE.Vector3(n.x * unit, n.y * unit, 0), dir = end.clone().normalize(), from = dir.clone().multiplyScalar(1.02), side = new THREE.Vector3(-dir.y, dir.x, 0).multiplyScalar((i % 2 ? 1 : -1) * end.length() * .09);
      const curve = new THREE.QuadraticBezierCurve3(from, from.clone().lerp(end, .5).add(side).setZ(.45), end);
      const mat = glow({ uniforms: { on: { value: was[i] ?? 0 }, flow: { value: -1 }, back: { value: 0 }, w: { value: i } },
        vertexShader: `varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `${HEAD} uniform float on, flow, back, w; varying vec2 q; void main(){ float dash = step(.5, fract(q.x*16.)); float at = mix(flow, 1.-flow, back), hit = flow<0. ? 0. : smoothstep(.16,0.,abs(q.x-at)); float quiet = .5+.5*sin(t*.9-q.x*5.+w); vec3 lit = tint(mix(blue,cyan,.45)); gl_FragColor = add(mix(vec3(.16,.2,.32)*dash, lit*(.42+.2*quiet), on)+(mix(cyan,vec3(1.),.55)*2.2)*hit); }` });
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 1.05 * unit, 5), mat);
      scene.add(mesh);
      return { mesh, on: was[i] ?? 0, want: n.on ? 1 : 0, flow: -1, back: 0 };
    });
    if (still) paint(0, true);
  };

  const paint = (dt: number, snap = false) => {
    const to = LOOKS[now], k = snap ? 1 : 1 - Math.exp(-dt * 3.6);
    for (const key of Object.keys(look) as (keyof Look)[]) look[key] += (to[key] - look[key]) * k;
    u.t.value += dt; const t = u.t.value;
    u.amp.value = look.amp; u.light.value = look.light * (.94 + .06 * Math.sin(t * 1.25)); u.net.value = look.net; u.warm.value = look.warm; u.ill.value = look.ill;
    ball.rotation.y += dt * look.spin; ball.rotation.x = .28 + Math.sin(t * .21) * .1; ball.scale.setScalar(look.size * (1 + .012 * Math.sin(t * 1.25)));
    rings.forEach((r, i) => { r.material.uniforms.a.value += dt * look.rings * (.16 + i * .05); r.rotation.z += dt * .05 * (i % 2 ? -1 : 1); });
    haze.rotation.y += dt * .025;
    cam.position.x += (tx * .5 - cam.position.x) * (snap ? 1 : 1 - Math.exp(-dt * 2.5)); cam.position.y += (ty * .35 - cam.position.y) * (snap ? 1 : 1 - Math.exp(-dt * 2.5));
    cam.lookAt(0, 0, 0);
    ripple = Math.min(1, ripple + dt * .75);
    wave.scale.setScalar(1 + ripple * 1.5); wave.material.uniforms.a.value = still ? 0 : (1 - ripple) ** 2 * .9;
    for (const l of links) {
      l.on += (l.want - l.on) * (snap ? 1 : 1 - Math.exp(-dt * 4)); l.mesh.material.uniforms.on.value = l.on;
      if (l.flow >= 0) { l.flow += dt * 1.15; if (l.flow > 1.15) l.flow = -1; }
      l.mesh.material.uniforms.flow.value = l.flow; l.mesh.material.uniforms.back.value = l.back;
    }
    gl.render(scene, cam);
  };
  const loop = (ms: number) => {
    raf = 0;
    if (!seen || document.hidden) { last = 0; return; }   // hors de vue : aucun calcul
    const gap = ms - last;
    if (last && now === "idle" && gap < 30 && links.every((l) => l.flow < 0)) { raf = requestAnimationFrame(loop); return; }   // au repos, 30 images par seconde suffisent
    paint(Math.min(.05, last ? gap / 1000 : 0)); last = ms;
    raf = requestAnimationFrame(loop);
  };
  const go = () => { if (!still && !raf) raf = requestAnimationFrame(loop); };
  const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) go(); });
  eye.observe(canvas);
  document.addEventListener("visibilitychange", go);
  go();

  return {
    state: (s) => { if (s === "done" && now !== "done") ripple = 0; now = s; if (still) paint(0, true); go(); },
    nodes, flow: (i, back) => { const l = links[i]; if (l && !still) { l.flow = 0; l.back = back ? 1 : 0; } },
    // `r` : rayon de la sphère en pixels. Un pixel de l'écran vaut `unit` dans la scène : les liens tombent juste sous les boutons.
    size: (w, h, r) => { unit = 1 / r; const half = (h / 2) * unit; cam.aspect = w / h; cam.position.z = half / Math.tan((cam.fov * Math.PI) / 360); cam.updateProjectionMatrix(); gl.setSize(w, h, false); if (still) paint(0, true); },
    look: (x, y) => { tx = x; ty = y; },
    stop: () => {
      cancelAnimationFrame(raf); eye.disconnect(); document.removeEventListener("visibilitychange", go); drop();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
      gl.dispose(); gl.forceContextLoss();
    },
  };
}
