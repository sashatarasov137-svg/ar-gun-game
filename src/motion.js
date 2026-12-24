// Which way the phone is pointing, from its motion sensors.
import * as THREE from '../vendor/three/three.module.js';

const RAD = Math.PI / 180;
const CAMERA_FIX = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // look out of the back of the phone
const FORWARD_AXIS = new THREE.Vector3(0, 0, 1);

export function toQuaternion(alpha, beta, gamma, screenAngle) {
  return new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(beta * RAD, alpha * RAD, -gamma * RAD, 'YXZ'))
    .multiply(CAMERA_FIX)
    .multiply(new THREE.Quaternion().setFromAxisAngle(FORWARD_AXIS, -screenAngle * RAD));
}

// Where a camera with this rotation looks, in degrees.
export function aimOf(quaternion) {
  const v = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
  return { az: Math.atan2(v.x, -v.z) / RAD, el: Math.asin(Math.min(1, Math.max(-1, v.y))) / RAD };
}

let latest = null;
let listening = false;
const start = new THREE.Quaternion();

function listen() {
  if (listening) return;
  listening = true;
  addEventListener('deviceorientation', (e) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    latest = toQuaternion(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
  });
}

// iPhones ask the player first, and only from a tap.
export async function askForMotion() {
  try {
    const ask = window.DeviceOrientationEvent?.requestPermission;
    if (ask && (await ask.call(DeviceOrientationEvent)) !== 'granted') return;
    listen();
  } catch { /* said no, or not supported: drones fly past the crosshair instead */ }
}

export const hasMotion = () => latest !== null;

// Makes "straight ahead" wherever the phone points right now.
export function centerMotion() {
  if (latest) start.setFromAxisAngle(new THREE.Vector3(0, 1, 0), aimOf(latest).az * RAD);
}

export const phoneRotation = () => (latest ? start.clone().multiply(latest) : new THREE.Quaternion());
