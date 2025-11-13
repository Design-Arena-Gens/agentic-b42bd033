import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'https://unpkg.com/three@0.160.0/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'https://unpkg.com/three@0.160.0/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'https://unpkg.com/three@0.160.0/examples/jsm/postprocessing/UnrealBloomPass.js';

const DURATION = 20.0; // seconds

const canvas = document.getElementById('scene');
const replayButton = document.getElementById('replay');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x02040a, 0.015);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 5000);
scene.add(camera);

// Subtle blue space grade
scene.background = new THREE.Color(0x03050c);

// Lights
const keyLight = new THREE.DirectionalLight(0x99c6ff, 2.4);
keyLight.position.set(20, 30, 10);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x88ffd8, 1.6);
rimLight.position.set(-25, 5, -15);
scene.add(rimLight);

const ambient = new THREE.AmbientLight(0x223344, 0.6);
scene.add(ambient);

// Stars background
function createStars(count = 3000, radius = 800) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = radius * (0.8 + Math.random() * 0.4);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = r * Math.sin(phi) * Math.sin(theta);
    const z = r * Math.cos(phi);
    positions[i*3+0] = x;
    positions[i*3+1] = y;
    positions[i*3+2] = z;
    // cold star colors
    color.setHSL(0.6 + Math.random() * 0.1, 0.5, 0.6 + Math.random() * 0.2);
    colors[i*3+0] = color.r;
    colors[i*3+1] = color.g;
    colors[i*3+2] = color.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.9 });
  const stars = new THREE.Points(geo, mat);
  stars.matrixAutoUpdate = false;
  stars.updateMatrix();
  return stars;
}
scene.add(createStars());

// Simple procedural spacecraft builders
function buildSpaceship({ color = 0x8fd3ff, emissive = 0x66ccff }) {
  const ship = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.8, emissive: 0x0, envMapIntensity: 1.0 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xcad8ff, roughness: 0.2, metalness: 0.9 });
  const glowMat = new THREE.MeshBasicMaterial({ color: emissive, transparent: true, opacity: 0.9 });

  // fuselage
  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 7.0, 6, 12), bodyMat);
  fuselage.rotation.z = Math.PI / 2;
  ship.add(fuselage);

  // nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 16), noseMat);
  nose.position.x = 5.5;
  nose.rotation.z = Math.PI / 2;
  ship.add(nose);

  // wings
  const wingGeo = new THREE.BoxGeometry(0.3, 5.0, 1.0);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.position.set(-0.5, 0, 2);
  const wingR = wingL.clone();
  wingR.position.z = -2;
  ship.add(wingL, wingR);

  // vertical stabilizers
  const tailGeo = new THREE.BoxGeometry(0.25, 2.2, 0.7);
  const tailTop = new THREE.Mesh(tailGeo, bodyMat);
  tailTop.position.set(-4.5, 1.2, 0.8);
  const tailBottom = tailTop.clone();
  tailBottom.position.z = -0.8;
  ship.add(tailTop, tailBottom);

  // engine glow
  const engine = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 16), glowMat);
  engine.position.x = -5.6;
  engine.scale.set(1.6, 1.0, 1.6);
  ship.add(engine);

  // thruster light
  const thrusterLight = new THREE.PointLight(emissive, 1.6, 40, 2.0);
  thrusterLight.position.copy(engine.position);
  ship.add(thrusterLight);

  return ship;
}

const targetShip = buildSpaceship({ color: 0xffa3a3, emissive: 0xff6b6b });
const chaserShip = buildSpaceship({ color: 0x9fd8ff, emissive: 0x6bc7ff });
scene.add(targetShip, chaserShip);

// Motion paths
const targetPath = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-150, 30, 120),
  new THREE.Vector3(-60, 18, 20),
  new THREE.Vector3(0, 10, -20),
  new THREE.Vector3(40, 0, -15),
  new THREE.Vector3(90, -6, 10),
  new THREE.Vector3(160, 8, -30),
], false, 'catmullrom', 0.2);

// Camera rig that we can steer for shots
const cameraRig = new THREE.Group();
cameraRig.position.set(0, 2.5, -8);
camera.position.set(0, 0, 0);
camera.lookAt(0, 0, -1);
cameraRig.add(camera);
scene.add(cameraRig);

// Postprocessing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.9, 0.8, 0.1);
bloom.threshold = 0.1;
bloom.strength = 0.9;
bloom.radius = 0.6;
composer.addPass(bloom);

// Controls (optional for pausing and inspecting after scene ends)
const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;

// Utilities
function lookAtSmooth(object, target, lerp = 0.12) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3().copy(object.position);
  m.lookAt(v, target, new THREE.Vector3(0, 1, 0));
  q.setFromRotationMatrix(m);
  object.quaternion.slerp(q, lerp);
}

function clamp01(x){ return Math.min(1, Math.max(0, x)); }
function easeInOutCubic(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2; }
function lerp(a,b,t){ return a + (b-a)*t; }

// Scene state
const clock = new THREE.Clock(false);
let finished = false;

function resetScene() {
  clock.stop();
  clock.start();
  finished = false;
  // place ships at path start
  targetShip.position.copy(targetPath.getPoint(0));
  targetShip.quaternion.identity();

  chaserShip.position.copy(targetShip.position).add(new THREE.Vector3(-6, 2, 0));
  chaserShip.quaternion.identity();

  cameraRig.position.copy(chaserShip.position).add(new THREE.Vector3(-8, 2.5, 3));
  cameraRig.quaternion.identity();

  controls.enabled = false;
}

resetScene();

replayButton.addEventListener('click', () => {
  resetScene();
});

// Shot planner: sequence over 20 seconds
// 0-5s  : Behind chaser, locked on target
// 5-10s  : Wide orbit around chase
// 10-15s : Side-by-side tracking pass
// 15-20s : Head-on flyby then pull-away

function updateShotRig(tNorm, dt) {
  const t = tNorm * DURATION;

  // Target progression along path with slight acceleration then decel
  const pathT = easeInOutCubic(clamp01(t / DURATION));
  const targetPos = targetPath.getPoint(pathT);
  const targetNext = targetPath.getPoint(clamp01(pathT + 0.002));
  const targetDir = new THREE.Vector3().subVectors(targetNext, targetPos).normalize();

  // Animate subtle evasive maneuvers for target
  const wiggle = Math.sin(t * 2.1) * 0.6;
  const wiggleY = Math.sin(t * 1.3) * 0.4;
  const lateral = new THREE.Vector3().crossVectors(targetDir, new THREE.Vector3(0,1,0)).normalize();
  targetPos.addScaledVector(lateral, wiggle);
  targetPos.y += wiggleY;
  targetShip.position.copy(targetPos);
  lookAtSmooth(targetShip, targetPos.clone().add(targetDir), 0.25);

  // Chaser uses pursuit steering towards a point ahead of target
  const aheadPoint = targetPos.clone().addScaledVector(targetDir, 6.5);
  const desired = new THREE.Vector3().subVectors(aheadPoint, chaserShip.position);
  const speed = 16.0; // units per second
  const step = desired.clone().setLength(Math.min(desired.length(), speed * dt));
  chaserShip.position.add(step);
  lookAtSmooth(chaserShip, aheadPoint, 0.18);

  // Engine flare pulsing
  const s = 1.0 + Math.sin(t * 8.0) * 0.12;
  chaserShip.children.forEach(child => { if (child.geometry && child.geometry.type === 'SphereGeometry') child.scale.set(1.6*s, 1.0*s, 1.6*s); });
  targetShip.children.forEach(child => { if (child.geometry && child.geometry.type === 'SphereGeometry') child.scale.set(1.4*s, 0.9*s, 1.4*s); });

  // Camera shots
  if (t < 5.0) {
    // Behind chaser
    const desiredPos = chaserShip.position.clone().add(new THREE.Vector3(-10, 3.5, 4));
    cameraRig.position.lerp(desiredPos, 0.08);
    lookAtSmooth(cameraRig, targetShip.position, 0.12);
  } else if (t < 10.0) {
    // Wide orbit around chase
    const orbitR = 14;
    const angle = (t - 5.0) * 0.9;
    const center = chaserShip.position.clone().add(targetShip.position).multiplyScalar(0.5);
    const offset = new THREE.Vector3(Math.cos(angle) * orbitR, 4.5, Math.sin(angle) * orbitR);
    cameraRig.position.lerp(center.clone().add(offset), 0.07);
    lookAtSmooth(cameraRig, center, 0.09);
  } else if (t < 15.0) {
    // Side-by-side tracking, slight Dutch angle
    const side = new THREE.Vector3().crossVectors(targetDir, new THREE.Vector3(0,1,0)).normalize();
    const desiredPos = targetPos.clone().addScaledVector(side, 8).add(new THREE.Vector3(0, 2.2, 0));
    cameraRig.position.lerp(desiredPos, 0.09);
    lookAtSmooth(cameraRig, targetShip.position.clone().addScaledVector(targetDir, 3), 0.1);
    cameraRig.rotateZ(THREE.MathUtils.degToRad(5) * dt);
  } else {
    // Head-on flyby then pull-away
    const flyAhead = targetPos.clone().addScaledVector(targetDir, -6);
    const desiredPos = flyAhead.add(new THREE.Vector3(0, 1.2, 0));
    cameraRig.position.lerp(desiredPos, 0.11);
    lookAtSmooth(cameraRig, targetShip.position, 0.11);
  }
}

// Animate
let lastTime = 0;
function animate(nowMs) {
  const nowSec = nowMs * 0.001;
  const dt = Math.min(0.033, nowSec - (lastTime || nowSec));
  lastTime = nowSec;

  if (!finished) {
    const elapsed = clock.getElapsedTime();
    const tNorm = clamp01(elapsed / DURATION);

    updateShotRig(tNorm, dt);

    if (elapsed >= DURATION) {
      finished = true;
      controls.enabled = true; // allow user to inspect the scene
    }
  }

  composer.render();
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

// Resize handling
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
