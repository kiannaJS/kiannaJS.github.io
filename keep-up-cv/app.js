import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const video = document.getElementById("webcam");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const smoothToggle = document.getElementById("smoothToggle");
const debugToggle = document.getElementById("debugToggle");
const soundToggle = document.getElementById("soundToggle");
const scoreDisplay = document.getElementById("scoreDisplay");
const bestDisplay = document.getElementById("bestDisplay");
const startBtn = document.getElementById("startBtn");

let handLandmarker = null;
let lastVideoTime = -1;
let lastFrameTime = performance.now();
let audioCtx = null;

// --- 1. Persistent Score State ---
let score = 0;
let bestScore = Number(localStorage.getItem("keepUpCvBest") || 0);
bestDisplay.textContent = `Best: ${bestScore}`;

// --- 2. Two-Hand Fingertip State (Independent Filters) ---
function createHandState() {
  return {
    rawX: 0.5, rawY: 0.5,
    x: 0.5, y: 0.5,
    vx: 0, vy: 0,
    isTracked: false,
    lastSeenTime: 0,
    hitCooldown: 0
  };
}
const hands = [createHandState(), createHandState()];

// --- 3. Ball State with Squash & Stretch ---
const ball = {
  x: 480, y: 120,
  vx: 0, vy: 0,
  radius: 28,
  scaleX: 1, scaleY: 1
};

// --- 4. Arcade Juice VFX Pools ---
const particles = [];
const ripples = [];
const popups = [];
const PALETTE = ["#E86F51", "#E9B44C", "#F6EFE2", "#4A7C7E"];

// --- 5. Web Audio Synth (Pitch-Scaling Pentatonic Scale) ---
const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function playBounceSound(streak) {
  if (!soundToggle.checked || !audioCtx) return;
  if (audioCtx.state === "suspended") audioCtx.resume();

  const now = audioCtx.currentTime;
  const idx = Math.min(streak - 1, PENTATONIC_SEMITONES.length - 1);
  const semitone = PENTATONIC_SEMITONES[Math.max(0, idx)];
  const baseFreq = 261.63 * Math.pow(2, semitone / 12); // C4 ascending

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(baseFreq * 0.92, now);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.06, now + 0.045);
  osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.14);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.23);
}

function playDropSound() {
  if (!soundToggle.checked || !audioCtx) return;
  if (audioCtx.state === "suspended") audioCtx.resume();

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(65, now + 0.22);

  gain.gain.setValueAtTime(0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.25);
}

function spawnHitJuice(x, y, currentScore) {
  // Squash & stretch impulse
  ball.scaleX = 1.38;
  ball.scaleY = 0.68;

  // Hit-ring flash
  ripples.push({ x, y, radius: 24, maxRadius: 92, alpha: 0.95 });

  // Particle burst
  for (let i = 0; i < 14; i++) {
    const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
    const speed = 120 + Math.random() * 240;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      size: 3 + Math.random() * 4.5,
      color: PALETTE[i % PALETTE.length],
      life: 1.0
    });
  }

  // Floating score popup
  popups.push({
    x,
    y: y - 24,
    text: `+1`,
    subtext: currentScore > 0 && currentScore % 5 === 0 ? `${currentScore} STREAK!` : "",
    vy: -95,
    life: 1.0
  });
}

// --- 6. Initialize MediaPipe (2 Hands) ---
async function initVision() {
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
}

startBtn.addEventListener("click", async () => {
  startBtn.disabled = true;
  startBtn.textContent = "Loading CV...";
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") await audioCtx.resume();

  await initVision();
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 540 } });
  video.srcObject = stream;
  video.addEventListener("loadeddata", () => {
    startBtn.textContent = "Webcam Active";
    requestAnimationFrame(loop);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "d") debugToggle.checked = !debugToggle.checked;
});

// --- 7. Main Loop ---
function loop(now) {
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  updateVision(now, dt);
  updatePhysics(dt);
  updateJuice(dt);
  render();

  // HOOK FOR UNITY LATER:
  // sendToUnity(hands[0]);

  requestAnimationFrame(loop);
}

function updateVision(now, dt) {
  if (!handLandmarker || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;

  const result = handLandmarker.detectForVideo(video, now);
  const detections = (result.landmarks || []).map((lm) => ({
    x: 1.0 - lm[8].x, // Index fingertip, mirrored horizontally
    y: lm[8].y
  }));

  // Nearest-neighbor matching so Hand 0 and Hand 1 don't swap IDs mid-air
  const usedDetections = new Set();
  for (let i = 0; i < hands.length; i++) {
    const h = hands[i];
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let j = 0; j < detections.length; j++) {
      if (usedDetections.has(j)) continue;
      const d = Math.hypot(detections[j].x - h.x, detections[j].y - h.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }

    if (bestIdx !== -1) {
      usedDetections.add(bestIdx);
      const det = detections[bestIdx];
      if (!h.isTracked) {
        // Snap immediately on fresh entry so cursor doesn't fly in from old spot
        h.x = det.x;
        h.y = det.y;
      }
      h.rawX = det.x;
      h.rawY = det.y;
      h.isTracked = true;
      h.lastSeenTime = now;
    } else if (now - h.lastSeenTime > 150) {
      h.isTracked = false;
    }

    if (!h.isTracked) continue;

    const prevX = h.x;
    const prevY = h.y;

    if (smoothToggle.checked) {
      const dist = Math.hypot(h.rawX - h.x, h.rawY - h.y);
      const speed = dist / Math.max(dt, 0.001);
      const alpha = Math.min(0.85, Math.max(0.14, speed * 0.35));

      h.x += (h.rawX - h.x) * alpha;
      h.y += (h.rawY - h.y) * alpha;
    } else {
      h.x = h.rawX;
      h.y = h.rawY;
    }

    h.vx = (h.x - prevX) / Math.max(dt, 0.001);
    h.vy = (h.y - prevY) / Math.max(dt, 0.001);
  }
}

function updatePhysics(dt) {
  const gravity = 1100;
  ball.vy += gravity * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Wall bounces with subtle squash
  if (ball.x - ball.radius < 0) {
    ball.x = ball.radius;
    ball.vx *= -0.82;
    ball.scaleX = 0.8;
    ball.scaleY = 1.2;
  }
  if (ball.x + ball.radius > canvas.width) {
    ball.x = canvas.width - ball.radius;
    ball.vx *= -0.82;
    ball.scaleX = 0.8;
    ball.scaleY = 1.2;
  }

  // Floor reset
  if (ball.y - ball.radius > canvas.height) {
    if (score > 0) playDropSound();
    score = 0;
    scoreDisplay.textContent = `Score: ${score}`;
    ball.x = canvas.width / 2;
    ball.y = 100;
    ball.vx = 0;
    ball.vy = 0;
    ball.scaleX = 1;
    ball.scaleY = 1;
  }

  // Check collision against both tracked fingertips
  for (const h of hands) {
    h.hitCooldown = Math.max(0, h.hitCooldown - dt);
    if (!h.isTracked || h.hitCooldown > 0) continue;

    const hx = h.x * canvas.width;
    const hy = h.y * canvas.height;
    const hitRadius = 52; // Forgiving inflated hitbox around fingertip

    const dist = Math.hypot(ball.x - hx, ball.y - hy);
    if (dist < ball.radius + hitRadius && ball.vy > -100) {
      const swatBoost = Math.max(0, -h.vy) * 260;
      ball.vy = -Math.min(960, 580 + swatBoost);
      ball.vx = (ball.x - hx) * 4.5 + h.vx * 180;

      h.hitCooldown = 0.16;
      score++;
      scoreDisplay.textContent = `Score: ${score}`;

      if (score > bestScore) {
        bestScore = score;
        bestDisplay.textContent = `Best: ${bestScore}`;
        localStorage.setItem("keepUpCvBest", String(bestScore));
      }

      playBounceSound(score);
      spawnHitJuice((ball.x + hx) / 2, (ball.y + hy) / 2, score);
    }
  }
}

function updateJuice(dt) {
  // Smoothly spring ball scale back toward (1, 1)
  const spring = Math.min(1, dt * 14);
  ball.scaleX += (1 - ball.scaleX) * spring;
  ball.scaleY += (1 - ball.scaleY) * spring;

  // Update ripples
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 12);
    r.alpha -= dt * 3.2;
    if (r.alpha <= 0) ripples.splice(i, 1);
  }

  // Update particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.vy += 450 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 2.2;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Update floating score popups
  for (let i = popups.length - 1; i >= 0; i--) {
    const pop = popups[i];
    pop.y += pop.vy * dt;
    pop.life -= dt * 1.6;
    if (pop.life <= 0) popups.splice(i, 1);
  }
}

function render() {
  // Mirrored webcam feed
  ctx.save();
  ctx.scale(-1, 1);
  ctx.globalAlpha = 0.35;
  ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.globalAlpha = 1.0;

  // Hit-ring ripples
  for (const r of ripples) {
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(233, 180, 76, ${r.alpha})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  // Ball with squash-and-stretch
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.scale(ball.scaleX, ball.scaleY);
  ctx.beginPath();
  ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = "#E86F51";
  ctx.fill();
  // Subtle highlight for 3D arcade pop
  ctx.beginPath();
  ctx.arc(-ball.radius * 0.3, -ball.radius * 0.3, ball.radius * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(246, 239, 226, 0.45)";
  ctx.fill();
  ctx.restore();

  // Tracked fingertips
  for (const h of hands) {
    if (!h.isTracked) continue;
    const hx = h.x * canvas.width;
    const hy = h.y * canvas.height;

    ctx.beginPath();
    ctx.arc(hx, hy, 24, 0, Math.PI * 2);
    ctx.strokeStyle = "#E9B44C";
    ctx.lineWidth = 4;
    ctx.stroke();

    if (debugToggle.checked) {
      // Raw unsmoothed fingertip (red)
      ctx.beginPath();
      ctx.arc(h.rawX * canvas.width, h.rawY * canvas.height, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ff4d4d";
      ctx.fill();

      // Inflated forgiving hitbox (dashed teal)
      ctx.beginPath();
      ctx.arc(hx, hy, 52, 0, Math.PI * 2);
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "#4A7C7E";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);

      // Velocity vector (white)
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + h.vx * 80, hy + h.vy * 80);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Floating score popups
  for (const pop of popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pop.life);
    ctx.fillStyle = "#F6EFE2";
    ctx.font = "800 24px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(pop.text, pop.x, pop.y);
    if (pop.subtext) {
      ctx.fillStyle = "#E9B44C";
      ctx.font = "800 16px system-ui, sans-serif";
      ctx.fillText(pop.subtext, pop.x, pop.y - 24);
    }
    ctx.restore();
  }
}
