import { FilesetResolver, ObjectDetector } from '../vendor/mediapipe/vision_bundle.mjs';

const PAUSE_MS = 70; // breathing room between looks, so the screen stays smooth
let detector = null;

export async function loadDetector() {
  if (detector) return;
  const base = new URL('../vendor/mediapipe/', import.meta.url).href;
  const files = await FilesetResolver.forVisionTasks(base.replace(/\/$/, ''));
  detector = await ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'person.tflite', delegate: 'CPU' },
    runningMode: 'VIDEO',
    categoryAllowlist: ['person'],
    scoreThreshold: 0.4,
    maxResults: 5,
  });
}

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera-unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = stream;
  await video.play();
}

export const cameraIsLive = (video) =>
  video.srcObject?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;

export function stopCamera(video) {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

// Keeps looking for people until the returned function is called.
export function watchForPeople(video, onBoxes, isPaused) {
  let running = true;
  let lastStamp = 0;
  const look = () => {
    if (!running) return;
    if (!document.hidden && !isPaused() && video.readyState >= 2 && video.videoWidth) {
      const at = performance.now();
      lastStamp = Math.max(lastStamp + 1, at); // the detector needs rising times
      try {
        const { detections } = detector.detectForVideo(video, lastStamp);
        onBoxes(detections.map(({ boundingBox: b }) => ({
          x: b.originX / video.videoWidth,
          y: b.originY / video.videoHeight,
          w: b.width / video.videoWidth,
          h: b.height / video.videoHeight,
          at,
        })));
      } catch (e) {
        console.error('Could not check this frame', e);
      }
    }
    setTimeout(look, PAUSE_MS);
  };
  look();
  return () => { running = false; };
}
