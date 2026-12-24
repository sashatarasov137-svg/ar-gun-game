// Draws the drones over the camera picture.
import * as THREE from '../vendor/three/three.module.js';
import { alive, direction, DRONES } from './drones.js';

// iPhone main cameras see about this much along the long side of a video.
const LONG_SIDE_DEGREES = 64;

const dark = new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.5, roughness: 0.45 });
const grey = new THREE.MeshStandardMaterial({ color: 0x73787f, metalness: 0.7, roughness: 0.35 });
const blur = new THREE.MeshBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
const shapes = {
  body: new THREE.CapsuleGeometry(0.09, 0.2, 6, 14).rotateX(Math.PI / 2).scale(1, 0.7, 1),
  arm: new THREE.BoxGeometry(0.62, 0.025, 0.045),
  motor: new THREE.CylinderGeometry(0.035, 0.04, 0.07, 14),
  blades: new THREE.CircleGeometry(0.15, 24).rotateX(-Math.PI / 2),
  barrel: new THREE.CylinderGeometry(0.018, 0.018, 0.2, 10).rotateX(Math.PI / 2),
  leg: new THREE.BoxGeometry(0.015, 0.1, 0.24),
  eye: new THREE.SphereGeometry(0.035, 14, 10),
  glow: new THREE.PlaneGeometry(1, 1),
};

function buildDrone() {
  const g = new THREE.Group();
  const add = (shape, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(shapes[shape], material);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  add('body', dark);
  for (const turn of [Math.PI / 4, -Math.PI / 4]) add('arm', grey).rotation.y = turn;
  for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) { add('motor', dark, x, 0.03, z); add('blades', blur, x, 0.075, z); }
  add('barrel', grey, 0, -0.08, 0.12);
  add('leg', grey, -0.1, -0.1); add('leg', grey, 0.1, -0.1);
  // Front (+z) faces you.
  const eye = add('eye', new THREE.MeshBasicMaterial({ color: 0xff2a12 }), 0, 0.005, 0.18);
  const glow = add('glow', new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main(){ p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 p; void main(){ float b=pow(max(0.,1.-length(p)),2.); gl_FragColor=vec4(vec3(1.,.18,.06)*b,b); }',
  }), 0, 0.005, 0.24);
  g.userData = { eye, glow };
  return g;
}

export function createDroneView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x77736c, 3));
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(2, 5, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
  const models = new Map();
  const shots = [];
  const point = new THREE.Vector3();
  const place = (d) => point.fromArray(direction(d)).multiplyScalar(d.dist);

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const long = Math.tan((LONG_SIDE_DEGREES * Math.PI) / 360);
    camera.fov = (Math.atan(w >= h ? long * (h / w) : long) * 360) / Math.PI;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  return {
    draw(drones, rotation, zoom, ms) {
      camera.quaternion.copy(rotation);
      if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
      for (const [id, model] of models) {
        if (!drones.some((d) => d.id === id)) {
          scene.remove(model);
          model.userData.eye.material.dispose();
          model.userData.glow.material.dispose();
          models.delete(id);
        }
      }
      for (const d of drones) {
        let model = models.get(d.id);
        if (!model) { model = buildDrone(); models.set(d.id, model); scene.add(model); }
        const { eye, glow } = model.userData;
        model.position.copy(place(d));
        model.lookAt(0, 0, 0);
        if (!alive(d)) {
          const t = d.fallen / 1000;
          model.position.y -= 5 * t * t;
          model.rotateX(t * 7);
          model.rotateZ(t * 9);
        } else if (d.stun > 0) model.rotateZ(Math.sin(d.stun / 130) * 0.35);
        else model.rotateZ(Math.cos((d.age / 1000) * d.pace) * -0.15);
        eye.visible = alive(d) && d.stun <= 0;
        glow.visible = eye.visible;
        // The red light swells smoothly while it gets ready to fire.
        glow.scale.setScalar(0.18 + (d.charge > 0 ? 1 - d.charge / DRONES.chargeMs : 0) * 0.75);
      }
      for (const shot of [...shots]) {
        shot.life -= ms;
        shot.line.material.opacity = Math.max(0, shot.life / 160);
        if (shot.life <= 0) {
          scene.remove(shot.line);
          shot.line.geometry.dispose();
          shot.line.material.dispose();
          shots.splice(shots.indexOf(shot), 1);
        }
      }
      renderer.render(scene, camera);
    },
    // A streak from the drone to just below you.
    shotFrom(d) {
      const from = place(d).clone();
      const to = new THREE.Vector3(0, -0.25, 0);
      const length = from.distanceTo(to);
      const line = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, length, 6).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xffb070, transparent: true }),
      );
      line.position.copy(from).add(to).multiplyScalar(0.5);
      line.lookAt(from);
      scene.add(line);
      shots.push({ line, life: 160 });
    },
    // -1..1 across the screen, or null if it is out of view.
    spot(d) {
      camera.updateMatrixWorld();
      const p = place(d).clone().project(camera);
      return p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 ? { x: p.x, y: p.y } : null;
    },
  };
}
