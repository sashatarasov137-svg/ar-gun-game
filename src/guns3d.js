// Our own simple 3D guns. Each is built from side-view outlines, with x pointing forward.
import * as THREE from '../vendor/three/three.module.js';

const COLORS = {
  metal: [0x2b2e33, 0.75, 0.38], dark: [0x17181b, 0.3, 0.62], steel: [0x8b9096, 0.9, 0.3],
  wood: [0x6b3f22, 0, 0.55], glass: [0x24465c, 0.6, 0.1],
};
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// flat: [outline, thickness, color, sideways offset]; round: [x0, x1, y, radius, color]
const MODELS = {
  pistol: {
    muzzle: [1.02, 0.17],
    flat: [
      [[[-0.1, 0.06], [0.95, 0.06], [0.95, 0.25], [0.9, 0.28], [-0.07, 0.28], [-0.1, 0.24]], 0.17, 'metal'],
      [[[-0.06, 0.06], [0.88, 0.06], [0.88, -0.03], [0.4, -0.05], [0.34, -0.07], [0.3, -0.12], [0.2, -0.56], [-0.13, -0.53], [-0.03, -0.05], [-0.14, 0.03]], 0.14, 'dark'],
      [[[0.31, -0.18], [0.52, -0.18], [0.56, -0.05], [0.53, -0.05], [0.49, -0.15], [0.32, -0.15]], 0.04, 'dark'],
      [box(0.86, 0.28, 0.9, 0.33), 0.025, 'steel'], [box(-0.06, 0.28, 0, 0.33), 0.025, 'dark', 0.045], [box(-0.06, 0.28, 0, 0.33), 0.025, 'dark', -0.045],
      ...[0, 1, 2, 3, 4].map((i) => [box(-0.05 + i * 0.035, 0.1, -0.035 + i * 0.035, 0.25), 0.176, 'dark']),
      [box(0.38, 0.17, 0.6, 0.26), 0.174, 'steel'],
    ],
    round: [[0.93, 1.01, 0.17, 0.04, 'steel']],
  },
  rifle: {
    muzzle: [2.12, 0.14],
    flat: [
      [[[-0.1, 0], [0.85, 0], [0.85, 0.25], [-0.1, 0.25]], 0.14, 'metal'],
      [[[0.85, 0.02], [1.55, 0.04], [1.55, 0.24], [0.85, 0.25]], 0.16, 'dark'],
      [[[-0.95, -0.2], [-0.82, -0.2], [-0.45, 0.02], [-0.1, 0.06], [-0.1, 0.2], [-0.95, 0.2]], 0.12, 'dark'],
      [[[-0.05, 0], [0.13, 0], [0.04, -0.42], [-0.16, -0.38]], 0.11, 'dark'],
      [[[0.4, 0], [0.62, 0], [0.68, -0.28], [0.78, -0.52], [0.56, -0.58], [0.45, -0.3]], 0.09, 'metal'],
      [[[0.13, -0.12], [0.36, -0.12], [0.36, 0], [0.33, 0], [0.33, -0.09], [0.13, -0.09]], 0.04, 'dark'],
      [box(-0.05, 0.25, 1.5, 0.28), 0.07, 'metal'],
      [box(0.15, 0.28, 0.45, 0.33), 0.1, 'dark'], [box(0.15, 0.33, 0.45, 0.36), 0.03, 'dark', 0.065], [box(0.15, 0.33, 0.45, 0.36), 0.03, 'dark', -0.065],
      ...[0, 1, 2, 3].map((i) => [box(0.95 + i * 0.15, 0.1, 1.04 + i * 0.15, 0.17), 0.165, 'metal']),
      [box(1.44, 0.28, 1.48, 0.42), 0.03, 'dark'],
    ],
    round: [[1.5, 2, 0.14, 0.032, 'metal'], [1.97, 2.11, 0.14, 0.05, 'dark']],
  },
  shotgun: {
    muzzle: [2.2, 0.16],
    flat: [
      [[[-0.1, -0.04], [0.55, -0.04], [0.55, 0.23], [-0.04, 0.23], [-0.12, 0.14]], 0.14, 'metal'],
      [[[-1, -0.3], [-0.92, -0.32], [-0.35, -0.14], [-0.1, -0.05], [-0.1, 0.14], [-0.35, 0.06], [-1, 0.03]], 0.12, 'wood'],
      [[[0.05, -0.15], [0.3, -0.15], [0.32, -0.04], [0.29, -0.04], [0.27, -0.12], [0.05, -0.12]], 0.04, 'dark'],
      [[[0.85, -0.06], [1.45, -0.06], [1.45, 0.07], [0.85, 0.09]], 0.17, 'wood'],
      [box(0.2, 0.08, 0.42, 0.18), 0.145, 'steel'], [box(2.12, 0.22, 2.15, 0.26), 0.02, 'steel'],
    ],
    round: [[0.55, 2.2, 0.16, 0.055, 'metal'], [0.55, 1.75, 0.035, 0.048, 'metal']],
  },
  sniper: {
    muzzle: [2.75, 0.13],
    flat: [
      [[[-1, -0.25], [-0.9, -0.27], [-0.42, -0.1], [-0.15, -0.3], [0, -0.28], [0.05, -0.03], [1.25, -0.02], [1.3, 0.1], [-0.15, 0.13], [-0.4, 0.08], [-1, 0.13]], 0.14, 'wood'],
      [box(-0.1, 0.08, 0.75, 0.2), 0.12, 'metal'], [box(0.25, -0.16, 0.52, -0.02), 0.09, 'metal'],
      [box(0.08, 0.2, 0.14, 0.32), 0.05, 'dark'], [box(0.55, 0.2, 0.61, 0.32), 0.05, 'dark'],
      [box(0, 0.12, 0.05, 0.16), 0.34, 'steel'],
    ],
    round: [[0.7, 2.55, 0.13, 0.036, 'metal'], [2.55, 2.75, 0.13, 0.055, 'dark'], [-0.1, 0.75, 0.38, 0.05, 'dark'], [-0.24, -0.08, 0.38, 0.07, 'dark'], [0.72, 0.98, 0.38, 0.085, 'dark'], [0.975, 0.985, 0.38, 0.07, 'glass']],
  },
};

// Where each gun sits in view: right, up, and away from you.
const HOLD = {
  pistol: [0.24, -0.16, -1.15], rifle: [0.27, -0.2, -1.15], shotgun: [0.27, -0.17, -1.1], sniper: [0.27, -0.28, -1.25],
};

function build(id) {
  const gun = new THREE.Group();
  const mats = {};
  const mat = (name) => (mats[name] ??= (([color, metalness, roughness]) => new THREE.MeshStandardMaterial({ color, metalness, roughness }))(COLORS[name]));
  for (const [points, width, color, z = 0] of MODELS[id].flat) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const bevel = Math.min(0.012, width / 4);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelSize: bevel * 0.7, bevelThickness: bevel, bevelSegments: 2 });
    geo.translate(0, 0, z - width / 2 + bevel);
    gun.add(new THREE.Mesh(geo, mat(color)));
  }
  for (const [x0, x1, y, r, color] of MODELS[id].round) {
    const geo = new THREE.CylinderGeometry(r, r, x1 - x0, 20);
    geo.rotateZ(Math.PI / 2);
    geo.translate((x0 + x1) / 2, y, 0);
    gun.add(new THREE.Mesh(geo, mat(color)));
  }
  return gun;
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a655e, 3.4));
  const key = new THREE.DirectionalLight(0xfff1dd, 5);
  key.position.set(-2, 4, 3);
  const rim = new THREE.DirectionalLight(0xbfd8ff, 2.5);
  rim.position.set(3, 2, -2);
  scene.add(key, rim);
}

// Side-on pictures for the gun picker.
export function gunPictures() {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(480, 180, false);
  const camera = new THREE.OrthographicCamera(-2, 2, 0.75, -0.75, 0.1, 10);
  camera.position.z = 5;
  const pictures = {};
  for (const id of Object.keys(MODELS)) {
    const scene = new THREE.Scene();
    addLights(scene);
    const gun = build(id);
    const size = new THREE.Box3().setFromObject(gun);
    const middle = size.getCenter(new THREE.Vector3());
    const scale = Math.min(3.7 / (size.max.x - size.min.x), 1.3 / (size.max.y - size.min.y));
    gun.scale.setScalar(scale);
    gun.position.copy(middle).multiplyScalar(-scale);
    scene.add(gun);
    renderer.render(scene, camera);
    pictures[id] = canvas.toDataURL();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}

// The gun in your hands. Only draws while something moves, to save battery.
export function createGunView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  addLights(scene);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 20);
  const holder = new THREE.Group();
  scene.add(holder);

  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { spin: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform float spin;
        void main(){ float r=length(p), a=atan(p.y,p.x)+spin;
        float edge=.45+.3*pow(abs(cos(a*2.5)),3.); float b=smoothstep(edge,0.,r);
        gl_FragColor=vec4(mix(vec3(1.,.45,.1),vec3(1.,.95,.75),b)*b, b); }`,
    }),
  );
  flash.visible = false;
  scene.add(flash);

  let id = null, kick = 0, reloading = 0, reloadLength = 1, flashFor = 0, last = 0, running = false;
  const models = {};

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }

  function draw() {
    // 0..1..0 dip while reloading
    const dip = reloading > 0 ? Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - reloading / reloadLength))) ** 0.6 : 0;
    const [x, y, z] = HOLD[id] ?? HOLD.rifle;
    holder.position.set(x, y - dip * 0.4, z + kick * 0.14);
    holder.rotation.set(dip * 0.5 + kick * 0.1, Math.PI / 2 + 0.17, kick * 0.09, 'YXZ');
    holder.updateMatrixWorld(true);
    renderer.render(scene, camera);
  }

  function tick(now) {
    const dt = Math.min(50, now - last);
    last = now;
    kick = Math.max(0, kick - (dt / 160) * (0.3 + kick));
    reloading = Math.max(0, reloading - dt);
    flashFor = Math.max(0, flashFor - dt);
    flash.visible = flashFor > 0;
    draw();
    if (kick || reloading || flashFor) requestAnimationFrame(tick);
    else running = false;
  }
  const wake = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); } };

  new ResizeObserver(resize).observe(canvas);

  return {
    setGun(next) {
      if (next === id) return;
      id = next;
      kick = reloading = 0;
      models[id] ??= build(id);
      holder.clear();
      holder.add(models[id]);
      resize();
    },
    shoot(withFlash) {
      kick = 1;
      if (withFlash) {
        const [x, y] = MODELS[id].muzzle;
        flash.position.copy(holder.localToWorld(new THREE.Vector3(x, y, 0)));
        flash.scale.setScalar(id === 'shotgun' || id === 'sniper' ? 0.75 : 0.5);
        flash.material.uniforms.spin.value = Math.random() * 6;
        flashFor = 60;
      }
      wake();
    },
    reload(ms) { reloading = reloadLength = ms; wake(); },
  };
}
