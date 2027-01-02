import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const canvas = document.getElementById("threeCanvas");
const video = document.getElementById("webcamPip");
const controlsBar = document.getElementById("controls");
const startBtn = document.getElementById("startBtn");
const menuBtn = document.getElementById("menuBtn");
const smoothToggle = document.getElementById("smoothToggle");
const debugToggle = document.getElementById("debugToggle");
const soundToggle = document.getElementById("soundToggle");
const scoreDisplay = document.getElementById("scoreDisplay");
const bestDisplay = document.getElementById("bestDisplay");
const twistBanner = document.getElementById("twistBanner");
const hudOverlay = document.getElementById("hudOverlay");

const menuOverlay = document.getElementById("menuOverlay");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const playWebcamBtn = document.getElementById("playWebcamBtn");
const playMouseBtn = document.getElementById("playMouseBtn");
const playAgainBtn = document.getElementById("playAgainBtn");
const backToMenuBtn = document.getElementById("backToMenuBtn");
const finalScoreVal = document.getElementById("finalScoreVal");
const finalBestVal = document.getElementById("finalBestVal");
const initialsInput = document.getElementById("initialsInput");
const saveScoreBtn = document.getElementById("saveScoreBtn");
const saveScoreRow = document.getElementById("saveScoreRow");
const menuLeaderboard = document.getElementById("menuLeaderboard");
const overLeaderboard = document.getElementById("overLeaderboard");

let gameState = "MENU";
let score = 0;
let bestScore = Number(localStorage.getItem("subconKeepyBest") || 0);
bestDisplay.textContent = `BEST: ${bestScore}`;

const LB_KEY = "subconKeepyLeaderboard";
function loadLeaderboard() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY));
    if (Array.isArray(raw) && raw.length > 0) return raw;
  } catch {}
  return [
    { name: "SUB", score: 20 },
    { name: "PCH", score: 14 },
    { name: "TNP", score: 9 }
  ];
}

function saveToLeaderboard(name, pts) {
  const clean = (name || "KJS").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "KJS";
  const list = loadLeaderboard();
  list.push({ name: clean, score: pts });
  list.sort((a, b) => b.score - a.score);
  const top5 = list.slice(0, 5);
  localStorage.setItem(LB_KEY, JSON.stringify(top5));
  renderLeaderboards();
}

function renderLeaderboards() {
  const list = loadLeaderboard();
  const html = list
    .map((e, i) => `<li><span><span class="rank">#${i + 1}</span>${e.name}</span><span class="pts">${e.score}</span></li>`)
    .join("");
  menuLeaderboard.innerHTML = html;
  overLeaderboard.innerHTML = html;
}
renderLeaderboards();

let audioCtx = null;
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playBounceSound(streak) {
  if (!soundToggle.checked || !audioCtx) return;
  const now = audioCtx.currentTime;
  const semi = PENTATONIC[Math.min(Math.max(0, streak - 1), PENTATONIC.length - 1)];
  const freq = 261.63 * Math.pow(2, semi / 12);
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq * 0.92, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.08, now + 0.04);
  osc.frequency.exponentialRampToValueAtTime(freq, now + 0.14);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.23);
}

function playBonusChime() {
  if (!soundToggle.checked || !audioCtx) return;
  const now = audioCtx.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f, now + i * 0.045);
    gain.gain.setValueAtTime(0.14, now + i * 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + i * 0.045);
    osc.stop(now + i * 0.045 + 0.2);
  });
}

function playDropSound() {
  if (!soundToggle.checked || !audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(60, now + 0.26);
  gain.gain.setValueAtTime(0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.29);
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 12);

const HALF_H = Math.tan(THREE.MathUtils.degToRad(25)) * 12;
let HALF_W = HALF_H * (window.innerWidth / window.innerHeight);

function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  HALF_W = HALF_H * camera.aspect;
}
handleResize();
window.addEventListener("resize", handleResize);

scene.add(new THREE.AmbientLight(0xffffff, 0.85));
const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.4);
sunLight.position.set(6, 10, 8);
scene.add(sunLight);

const skyGeo = new THREE.PlaneGeometry(80, 40);
const skyMat = new THREE.ShaderMaterial({
  depthWrite: false,
  uniforms: {
    uTop: { value: new THREE.Color("#2b6cb0") },
    uHorizon: { value: new THREE.Color("#f6d5a8") },
    uSunPos: { value: new THREE.Vector2(0.75, 0.78) }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec2 uSunPos;
    varying vec2 vUv;
    void main() {
      vec3 col = mix(uHorizon, uTop, smoothstep(0.05, 0.95, vUv.y));
      float sun = smoothstep(0.28, 0.0, distance(vUv, uSunPos));
      col += vec3(1.0, 0.92, 0.7) * sun * 0.45;
      gl_FragColor = vec4(col, 1.0);
    }
  `
});
const skyMesh = new THREE.Mesh(skyGeo, skyMat);
skyMesh.position.z = -10;
scene.add(skyMesh);

const clouds = [];
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: 0.95, flatShading: true });
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group();
  const puffs = [[0, 0, 1.1], [0.9, -0.15, 0.85], [-0.9, -0.2, 0.8], [0.35, 0.4, 0.75]];
  puffs.forEach(([px, py, r]) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
    m.position.set(px, py, 0);
    g.add(m);
  });
  g.position.set(-14 + i * 5.5, 1.8 + (i % 3) * 1.4, -4.5 - (i % 2) * 2);
  g.userData.speed = 0.25 + (i % 3) * 0.12;
  scene.add(g);
  clouds.push(g);
}

const birds = [];
const birdColors = [0xf6efe2, 0xE9B44C, 0xE86F51, 0xcbd5e0];
const beakMat = new THREE.MeshStandardMaterial({ color: 0xed8936, flatShading: true });

function createLowPolyBird(i) {
  const bird = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: birdColors[i % birdColors.length],
    roughness: 0.6,
    flatShading: true
  });

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), bodyMat);
  body.scale.set(1.6, 0.75, 0.85);
  bird.add(body);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), beakMat);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.42, 0.02, 0);
  bird.add(beak);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 4), bodyMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-0.42, 0.04, 0);
  bird.add(tail);

  const wingGeo = new THREE.BoxGeometry(0.26, 0.04, 0.55);
  const leftPivot = new THREE.Group();
  const leftWing = new THREE.Mesh(wingGeo, bodyMat);
  leftWing.position.set(0, 0, -0.26);
  leftPivot.add(leftWing);
  leftPivot.position.set(0.04, 0.06, -0.06);
  bird.add(leftPivot);

  const rightPivot = new THREE.Group();
  const rightWing = new THREE.Mesh(wingGeo, bodyMat);
  rightWing.position.set(0, 0, 0.26);
  rightPivot.add(rightWing);
  rightPivot.position.set(0.04, 0.06, 0.06);
  bird.add(rightPivot);

  const dir = i % 2 === 0 ? 1 : -1;
  if (dir === -1) bird.rotation.y = Math.PI;
  bird.scale.setScalar(0.7 + (i % 3) * 0.22);

  const baseY = 0.8 + Math.random() * 3.8;
  bird.position.set((Math.random() - 0.5) * 24, baseY, -2.5 - (i % 4) * 1.4);
  scene.add(bird);

  birds.push({
    group: bird, leftPivot, rightPivot, dir,
    speed: 1.6 + Math.random() * 1.4,
    flapSpeed: 8 + Math.random() * 4,
    phase: Math.random() * Math.PI * 2,
    baseY
  });
}
for (let i = 0; i < 6; i++) createLowPolyBird(i);

const balloons = [];
function createBalloon(colorHex, startX = 0, startY = 2.5) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 28, 24),
    new THREE.MeshPhysicalMaterial({
      color: colorHex, roughness: 0.18, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.1
    })
  );
  body.scale.set(1, 1.12, 1);
  group.add(body);

  const knot = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.22, 10),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 })
  );
  knot.position.y = -0.84;
  group.add(knot);

  group.position.set(startX, startY, 0);
  scene.add(group);

  const b = { mesh: group, vx: 0, vy: 0, radius: 0.78, scaleX: 1, scaleY: 1, color: colorHex };
  balloons.push(b);
  return b;
}

const turnipGroup = new THREE.Group();
const turnipBody = new THREE.Mesh(
  new THREE.SphereGeometry(0.48, 20, 16),
  new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: 0.3 })
);
turnipBody.scale.set(1, 1.15, 1);
turnipGroup.add(turnipBody);
const leafMat = new THREE.MeshStandardMaterial({ color: 0x38a169, roughness: 0.5 });
[-0.22, 0, 0.22].forEach((ox) => {
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 8), leafMat);
  leaf.position.set(ox, 0.68, 0);
  leaf.rotation.z = -ox * 1.4;
  turnipGroup.add(leaf);
});
turnipGroup.visible = false;
scene.add(turnipGroup);

const turnip = { active: false, timer: 5.5, life: 0, baseY: 0 };
let gustTimer = 0;

const particles = [];
const ripples = [];
const particleGeo = new THREE.SphereGeometry(0.09, 8, 8);

function spawnBurst(x, y, colorHex, count = 12) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true });
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(particleGeo, mat.clone());
    m.position.set(x, y, 0.2);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const spd = 2.5 + Math.random() * 4.5;
    scene.add(m);
    particles.push({ mesh: m, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 1.0 });
  }
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.58, 28),
    new THREE.MeshBasicMaterial({ color: 0xE9B44C, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  ring.position.set(x, y, 0.1);
  scene.add(ring);
  ripples.push({ mesh: ring, life: 1.0 });
}

function createHand(colorHex) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.06, 12, 28),
    new THREE.MeshBasicMaterial({ color: colorHex })
  );
  ring.visible = false;
  scene.add(ring);

  const debugHitbox = new THREE.Mesh(
    new THREE.RingGeometry(1.18, 1.24, 32),
    new THREE.MeshBasicMaterial({ color: 0x4A7C7E, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  debugHitbox.visible = false;
  scene.add(debugHitbox);

  const rawDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff4d4d })
  );
  rawDot.visible = false;
  scene.add(rawDot);

  return {
    rawX: 0.5, rawY: 0.5, x: 0.5, y: 0.5, wx: 0, wy: 0, vx: 0, vy: 0,
    isTracked: false, lastSeen: 0, hitCooldown: 0, ring, debugHitbox, rawDot
  };
}

const hands = [createHand(0xE9B44C), createHand(0x63b3ed)];
let webcamActive = false;
let handLandmarker = null;
let lastVideoTime = -1;

// Window-level pointer tracking (no dead zones over HUD bar, snaps cleanly on first entry)
function updatePointer(e) {
  if (webcamActive) return;
  const nx = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
  const ny = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
  const h = hands[0];
  if (!h.isTracked) {
    h.x = nx;
    h.y = ny;
    h.vx = 0;
    h.vy = 0;
  }
  h.rawX = nx;
  h.rawY = ny;
  h.isTracked = true;
  h.lastSeen = performance.now();
}

window.addEventListener("pointermove", updatePointer);
window.addEventListener("pointerdown", (e) => {
  ensureAudio();
  updatePointer(e);
});
window.addEventListener("pointerleave", () => {
  if (!webcamActive) hands[0].isTracked = false;
});

window.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "d" && document.activeElement !== initialsInput) {
    debugToggle.checked = !debugToggle.checked;
  }
});

async function enableWebcam() {
  if (webcamActive) return true;
  ensureAudio();
  startBtn.disabled = true;
  startBtn.textContent = "Loading CV...";
  try {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numHands: 2
    });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } });
    video.srcObject = stream;
    video.style.display = "block";
    await new Promise((resolve) => video.addEventListener("loadeddata", resolve, { once: true }));
    webcamActive = true;
    startBtn.textContent = "Webcam Active";
    hudOverlay.textContent = "2-HAND INDEX FINGERTIP CV ACTIVE";
    return true;
  } catch {
    startBtn.disabled = false;
    startBtn.textContent = "Retry Webcam";
    hudOverlay.textContent = "CAMERA BLOCKED — USING MOUSE FALLBACK";
    return false;
  }
}

function clearBalloons() {
  while (balloons.length > 0) scene.remove(balloons.pop().mesh);
}

function startGame() {
  ensureAudio();
  clearBalloons();
  createBalloon("#E86F51", 0, 2.6);
  score = 0;
  gustTimer = 0;
  turnip.active = false;
  turnip.timer = 5.5;
  turnipGroup.visible = false;

  for (const h of hands) {
    h.hitCooldown = 0;
    h.vx = 0;
    h.vy = 0;
  }

  scoreDisplay.textContent = "SCORE: 0";
  twistBanner.textContent = "MODE: ACTIVE";
  twistBanner.style.color = "#4A7C7E";

  menuOverlay.classList.add("hidden");
  gameOverOverlay.classList.add("hidden");
  controlsBar.style.display = "flex";
  hudOverlay.style.display = "block";
  gameState = "PLAYING";
}

function triggerGameOver() {
  playDropSound();
  gameState = "GAMEOVER";
  clearBalloons();
  turnip.active = false;
  turnipGroup.visible = false;

  finalScoreVal.textContent = String(score);
  finalBestVal.textContent = String(bestScore);
  saveScoreRow.style.display = score > 0 ? "flex" : "none";
  saveScoreBtn.disabled = false;
  saveScoreBtn.textContent = "Save";

  controlsBar.style.display = "none";
  hudOverlay.style.display = "none";
  gameOverOverlay.classList.remove("hidden");
  renderLeaderboards();
}

function showMainMenu() {
  gameState = "MENU";
  clearBalloons();
  turnip.active = false;
  turnipGroup.visible = false;
  controlsBar.style.display = "none";
  hudOverlay.style.display = "none";
  gameOverOverlay.classList.add("hidden");
  menuOverlay.classList.remove("hidden");
  renderLeaderboards();
}

playWebcamBtn.addEventListener("click", async () => {
  playWebcamBtn.disabled = true;
  playWebcamBtn.textContent = "Starting CV...";
  await enableWebcam();
  playWebcamBtn.disabled = false;
  playWebcamBtn.textContent = "Play (Webcam CV)";
  startGame();
});
playMouseBtn.addEventListener("click", (e) => {
  updatePointer(e);
  startGame();
});
playAgainBtn.addEventListener("click", (e) => {
  updatePointer(e);
  startGame();
});
backToMenuBtn.addEventListener("click", () => showMainMenu());
menuBtn.addEventListener("click", () => showMainMenu());
startBtn.addEventListener("click", () => enableWebcam());

saveScoreBtn.addEventListener("click", () => {
  saveToLeaderboard(initialsInput.value, score);
  saveScoreBtn.disabled = true;
  saveScoreBtn.textContent = "Saved";
});

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function updateVision(now, dt) {
  if (webcamActive && handLandmarker && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const res = handLandmarker.detectForVideo(video, now);
    const dets = (res.landmarks || []).map((lm) => ({ x: 1.0 - lm[8].x, y: lm[8].y }));

    const used = new Set();
    for (let i = 0; i < hands.length; i++) {
      const h = hands[i];
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let j = 0; j < dets.length; j++) {
        if (used.has(j)) continue;
        const d = Math.hypot(dets[j].x - h.x, dets[j].y - h.y);
        if (d < bestDist) { bestDist = d; bestIdx = j; }
      }
      if (bestIdx !== -1) {
        used.add(bestIdx);
        if (!h.isTracked) { h.x = dets[bestIdx].x; h.y = dets[bestIdx].y; }
        h.rawX = dets[bestIdx].x;
        h.rawY = dets[bestIdx].y;
        h.isTracked = true;
        h.lastSeen = now;
      } else if (now - h.lastSeen > 150) {
        h.isTracked = false;
      }
    }
  }

  for (const h of hands) {
    if (gameState !== "PLAYING" || !h.isTracked) {
      h.ring.visible = false;
      h.debugHitbox.visible = false;
      h.rawDot.visible = false;
      continue;
    }

    const prevX = h.x, prevY = h.y;
    if (smoothToggle.checked && webcamActive) {
      const speed = Math.hypot(h.rawX - h.x, h.rawY - h.y) / Math.max(dt, 0.001);
      const alpha = Math.min(0.85, Math.max(0.14, speed * 0.35));
      h.x += (h.rawX - h.x) * alpha;
      h.y += (h.rawY - h.y) * alpha;
    } else {
      h.x = h.rawX;
      h.y = h.rawY;
    }

    // Smooth and clamp velocity so fast mouse flicks never launch the balloon out of bounds
    const instVx = clamp((h.x - prevX) / Math.max(dt, 0.008), -2.5, 2.5);
    const instVy = clamp((h.y - prevY) / Math.max(dt, 0.008), -2.5, 2.5);
    h.vx = h.vx * 0.45 + instVx * 0.55;
    h.vy = h.vy * 0.45 + instVy * 0.55;

    h.wx = (h.x - 0.5) * 2 * HALF_W;
    h.wy = (0.5 - h.y) * 2 * HALF_H;

    h.ring.visible = true;
    h.ring.position.set(h.wx, h.wy, 0.15);

    const showDebug = debugToggle.checked;
    h.debugHitbox.visible = showDebug;
    h.debugHitbox.position.set(h.wx, h.wy, 0.1);
    h.rawDot.visible = showDebug && webcamActive;
    h.rawDot.position.set((h.rawX - 0.5) * 2 * HALF_W, (0.5 - h.rawY) * 2 * HALF_H, 0.2);
  }
}

function addScore(points, hitX) {
  score += points;
  scoreDisplay.textContent = `SCORE: ${score}`;
  if (score > bestScore) {
    bestScore = score;
    bestDisplay.textContent = `BEST: ${bestScore}`;
    localStorage.setItem("subconKeepyBest", String(bestScore));
  }
  if (score > 0 && score % 8 === 0) {
    gustTimer = 3.5;
    twistBanner.textContent = "TWIST: PEACH GUST!";
    twistBanner.style.color = "#f6ad55";
  }
  if (score >= 12 && balloons.length < 2) {
    createBalloon("#63b3ed", -hitX * 0.4, 3.2);
    twistBanner.textContent = "TWIST: EXTRA BALLOON!";
    twistBanner.style.color = "#63b3ed";
    playBonusChime();
  }
}

function updateWorld(dt, now) {
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > HALF_W + 6) c.position.x = -HALF_W - 6;
  }

  const t = now * 0.001;
  for (const b of birds) {
    b.group.position.x += b.dir * b.speed * dt;
    b.group.position.y = b.baseY + Math.sin(t * 2.0 + b.phase) * 0.28;
    const flap = Math.sin(t * b.flapSpeed + b.phase) * 0.72;
    b.leftPivot.rotation.x = flap;
    b.rightPivot.rotation.x = -flap;

    const bound = HALF_W + 6;
    if (b.dir === 1 && b.group.position.x > bound) b.group.position.x = -bound;
    if (b.dir === -1 && b.group.position.x < -bound) b.group.position.x = bound;
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.vy -= 8.0 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.life -= dt * 2.2;
    p.mesh.scale.setScalar(Math.max(0.01, p.life));
    p.mesh.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.life -= dt * 3.0;
    r.mesh.scale.setScalar(1 + (1 - r.life) * 2.2);
    r.mesh.material.opacity = Math.max(0, r.life);
    if (r.life <= 0) { scene.remove(r.mesh); ripples.splice(i, 1); }
  }

  if (gameState !== "PLAYING") return;

  if (gustTimer > 0) {
    gustTimer = Math.max(0, gustTimer - dt);
    if (gustTimer === 0 && balloons.length === 1) {
      twistBanner.textContent = "MODE: ACTIVE";
      twistBanner.style.color = "#4A7C7E";
    }
  }

  if (!turnip.active) {
    turnip.timer -= dt;
    if (turnip.timer <= 0 && score >= 2) {
      turnip.active = true;
      turnip.life = 7.5;
      turnip.baseY = 0.5 + Math.random() * 2.5;
      turnipGroup.position.set((Math.random() - 0.5) * (HALF_W * 1.3), turnip.baseY, 0);
      turnipGroup.visible = true;
    }
  } else {
    turnip.life -= dt;
    turnipGroup.position.y = turnip.baseY + Math.sin(now * 0.005) * 0.35;
    turnipGroup.rotation.y += dt * 2.2;
    if (turnip.life <= 0) {
      turnip.active = false;
      turnipGroup.visible = false;
      turnip.timer = 6.0;
    }
  }

  const gravity = gustTimer > 0 ? 2.4 : 6.2;
  const drag = 0.992;

  for (const b of balloons) {
    b.vy -= gravity * dt;
    if (gustTimer > 0) b.vy += 1.4 * dt;
    b.vx *= Math.pow(drag, dt * 60);
    b.vy *= Math.pow(drag, dt * 60);
    b.mesh.position.x += b.vx * dt;
    b.mesh.position.y += b.vy * dt;

    if (b.mesh.position.x - b.radius < -HALF_W) {
      b.mesh.position.x = -HALF_W + b.radius;
      b.vx = Math.abs(b.vx) * 0.8;
      b.scaleX = 0.82; b.scaleY = 1.2;
    }
    if (b.mesh.position.x + b.radius > HALF_W) {
      b.mesh.position.x = HALF_W - b.radius;
      b.vx = -Math.abs(b.vx) * 0.8;
      b.scaleX = 0.82; b.scaleY = 1.2;
    }
    if (b.mesh.position.y + b.radius > HALF_H) {
      b.mesh.position.y = HALF_H - b.radius;
      b.vy = -Math.abs(b.vy) * 0.5;
    }
    if (b.mesh.position.y + b.radius < -HALF_H) {
      triggerGameOver();
      return;
    }

    if (turnip.active && b.mesh.position.distanceTo(turnipGroup.position) < 1.25) {
      turnip.active = false;
      turnipGroup.visible = false;
      turnip.timer = 7.5;
      addScore(5, turnipGroup.position.x);
      twistBanner.textContent = "TURNIP BONUS +5!";
      twistBanner.style.color = "#68d391";
      playBonusChime();
      spawnBurst(turnipGroup.position.x, turnipGroup.position.y, "#68d391", 16);
    }

    const spring = Math.min(1, dt * 14);
    b.scaleX += (1 - b.scaleX) * spring;
    b.scaleY += (1 - b.scaleY) * spring;
    b.mesh.scale.set(b.scaleX, b.scaleY, b.scaleX);
  }

  for (const h of hands) {
    h.hitCooldown = Math.max(0, h.hitCooldown - dt);
    if (!h.isTracked) continue;

    if (turnip.active && Math.hypot(h.wx - turnipGroup.position.x, h.wy - turnipGroup.position.y) < 1.15) {
      turnip.active = false;
      turnipGroup.visible = false;
      turnip.timer = 7.5;
      addScore(5, turnipGroup.position.x);
      twistBanner.textContent = "TURNIP PLUCKED +5!";
      twistBanner.style.color = "#68d391";
      playBonusChime();
      spawnBurst(turnipGroup.position.x, turnipGroup.position.y, "#68d391", 16);
    }

    if (h.hitCooldown > 0) continue;

    for (const b of balloons) {
      const dist = Math.hypot(b.mesh.position.x - h.wx, b.mesh.position.y - h.wy);
      if (dist < b.radius + 1.2 && b.vy < 1.8) {
        const swatBoost = Math.max(0, -h.vy) * 3.8;
        b.vy = Math.min(10.5, 6.2 + swatBoost);
        b.vx = clamp((b.mesh.position.x - h.wx) * 2.8 + h.vx * 3.2, -9.5, 9.5);
        b.scaleX = 1.38;
        b.scaleY = 0.68;
        h.hitCooldown = 0.16;

        addScore(1, b.mesh.position.x);
        playBounceSound(score);
        spawnBurst((b.mesh.position.x + h.wx) * 0.5, (b.mesh.position.y + h.wy) * 0.5, b.color, 12);
        break;
      }
    }
  }
}

let lastTime = performance.now();
function animate(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  updateVision(now, dt);
  updateWorld(dt, now);
  renderer.render(scene, camera);

  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
