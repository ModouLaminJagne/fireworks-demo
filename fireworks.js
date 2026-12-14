// Get the drawing surface and create a 2D context for rendering the scene.
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// Track pointer position and keep separate lists for rockets and burst particles.
const mouse = { x: 0, y: 0 };
let particles = [];
let rockets = [];
let audioContext;
let explosionNoiseBuffer;

// Launcher dimensions and position; the barrel points toward the most recent target.
const launcher = {
  width: 82,
  height: 28,
  barrelLength: 62,
  barrelWidth: 14,
  angle: -Math.PI / 2
};

// Keep the canvas sized to the current browser viewport.
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

// Create the audio context in response to user input to satisfy browser autoplay rules.
function enableAudio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;

  if (!audioContext) {
    audioContext = new AudioContext();
    explosionNoiseBuffer = audioContext.createBuffer(
      1,
      Math.floor(audioContext.sampleRate * 2),
      audioContext.sampleRate
    );

    const noise = explosionNoiseBuffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) {
      noise[i] = Math.random() * 2 - 1;
    }
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
}

// Layer a fading noise burst and low tone for a brief firework-like boom.
function playExplosionSound() {
  if (!audioContext || audioContext.state !== "running") return;

  const now = audioContext.currentTime;
  const noise = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const noiseGain = audioContext.createGain();
  noise.buffer = explosionNoiseBuffer;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1400, now);
  filter.frequency.exponentialRampToValueAtTime(120, now + 0.55);
  noiseGain.gain.setValueAtTime(0.45, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(audioContext.destination);
  noise.start(now);
  noise.stop(now + 0.6);

  const boom = audioContext.createOscillator();
  const boomGain = audioContext.createGain();
  boom.type = "sine";
  boom.frequency.setValueAtTime(95, now);
  boom.frequency.exponentialRampToValueAtTime(38, now + 0.35);
  boomGain.gain.setValueAtTime(0.55, now);
  boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  boom.connect(boomGain);
  boomGain.connect(audioContext.destination);
  boom.start(now);
  boom.stop(now + 0.4);
}

// Start a quiet whoosh that can be panned to follow a rocket across the screen.
function startFlightSound(x) {
  if (!audioContext || !explosionNoiseBuffer) return null;

  const now = audioContext.currentTime;
  const noise = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  const panner = audioContext.createStereoPanner();

  noise.buffer = explosionNoiseBuffer;
  noise.loop = true;
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(700, now);
  filter.Q.setValueAtTime(0.6, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 0.08);
  panner.pan.setValueAtTime((x / canvas.width) * 2 - 1, now);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(panner);
  panner.connect(audioContext.destination);
  noise.start(now);
  return { noise, filter, gain, panner };
}

function updateFlightSound(sound, x) {
  if (!sound || !audioContext) return;

  const now = audioContext.currentTime;
  sound.panner.pan.setTargetAtTime(
    Math.max(-1, Math.min(1, (x / canvas.width) * 2 - 1)),
    now,
    0.05
  );
}

function stopFlightSound(sound) {
  if (!sound || !audioContext) return;

  const now = audioContext.currentTime;
  sound.gain.gain.cancelScheduledValues(now);
  sound.gain.gain.setTargetAtTime(0.001, now, 0.025);
  sound.noise.stop(now + 0.12);
}

// A firework rocket travels from a launch point toward a target height.
class Firework {
  constructor(source, targetX, targetY) {
    this.source = source;
    this.x = source.x;
    this.y = source.y;
    this.targetX = targetX;
    this.targetY = targetY;
    // Calculate one fixed velocity vector aimed at the target.
    this.angle = Math.atan2(targetY - source.y, targetX - source.x);
    this.speed = 8;
    this.dx = Math.cos(this.angle) * this.speed;
    this.dy = Math.sin(this.angle) * this.speed;
    // Store recent positions so the rocket can be drawn with a fading trail.
    this.trail = [];
    this.color = `hsl(${Math.floor(Math.random() * 360)}, 100%, 65%)`;
    // this.flightSound = startFlightSound(this.x);
  }

  update() {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 8) this.trail.shift();

    this.x += this.dx;
    this.y += this.dy;
    updateFlightSound(this.flightSound, this.x);

    // Once close to the target, create an explosion and remove this rocket.
    if (Math.hypot(this.targetX - this.x, this.targetY - this.y) < 10) {
      stopFlightSound(this.flightSound);
      burst(this.x, this.y, this.color);
      return false;
    }
    return true;
  }

  draw() {
    // Connect the recorded trail points with a two-pixel colored line.
    ctx.beginPath();
    ctx.moveTo(this.trail[0]?.x ?? this.x, this.trail[0]?.y ?? this.y);
    for (const point of this.trail) ctx.lineTo(point.x, point.y);
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// Each particle represents a small glowing fragment from a burst.
class Particle {
  constructor(x, y, angle, color) {
    this.source = { angle, width: 1 };
    this.x = x;
    this.y = y;
    this.color = color;
    this.init();
    this.alpha = 1;
  }

  init() {
    // Give each fragment an initial velocity; burst() replaces it with a radial velocity.
    this.dy = Math.sin(this.source.angle) * 8;
    this.dx = Math.cos(this.source.angle) * 8;
  }

  update() {
    // Move the particle, apply gravity and drag, then fade it out.
    this.x += this.dx;
    this.y += this.dy;
    this.dy += 0.055;
    this.dx *= 0.99;
    this.alpha -= 0.012;
    return this.alpha > 0;
  }

  draw() {
    // Alpha makes older particles become transparent before they are removed.
    ctx.globalAlpha = this.alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// Burst spreads 80 particles evenly around a circle, with slight randomness.
function burst(x, y, color) {
  playExplosionSound();

  for (let i = 0; i < 80; i++) {
    const angle = (Math.PI * 2 * i) / 80 + Math.random() * 0.08;
    const particle = new Particle(x, y, angle, color);
    const speed = 2 + Math.random() * 5;
    particle.dx = Math.cos(angle) * speed;
    particle.dy = Math.sin(angle) * speed;
    particles.push(particle);
  }
}

function getLauncherPosition() {
  return {
    x: canvas.width / 2,
    y: canvas.height - launcher.height - 16
  };
}

// Draw the launcher base and rotate its barrel toward the pointer or auto-launch target.
function drawLauncher() {
  const base = getLauncherPosition();

  ctx.save();
  ctx.translate(base.x, base.y);

  // Base/body of the launcher.
  ctx.fillStyle = "#252a40";
  ctx.beginPath();
  ctx.roundRect(-launcher.width / 2, -launcher.height / 2, launcher.width, launcher.height, 8);
  ctx.fill();

  ctx.fillStyle = "#7f8cae";
  ctx.fillRect(-launcher.width * 0.36, launcher.height / 2 - 4, launcher.width * 0.72, 18);

  // Rotate the barrel so it aims at the current target position.
  ctx.rotate(launcher.angle);
  ctx.fillStyle = "#394159";
  ctx.fillRect(0, -launcher.barrelWidth / 2, launcher.barrelLength, launcher.barrelWidth);
  ctx.fillStyle = "#b0bad2";
  ctx.fillRect(launcher.barrelLength - 8, -launcher.barrelWidth / 2 - 3, 12, launcher.barrelWidth + 6);
  ctx.restore();
}

// Launches a rocket from the barrel tip toward a target position.
function launch(x = Math.random() * canvas.width * 0.8 + canvas.width * 0.1,
                y = Math.random() * canvas.height * 0.45 + 40) {
  const base = getLauncherPosition();

  // Aim the barrel toward the target and use the barrel tip as the rocket origin.
  launcher.angle = Math.atan2(y - base.y, x - base.x);
  launcher.angle = Math.max(-Math.PI + 0.2, Math.min(-0.2, launcher.angle));

  const source = {
    x: base.x + Math.cos(launcher.angle) * launcher.barrelLength,
    y: base.y + Math.sin(launcher.angle) * launcher.barrelLength
  };

  rockets.push(new Firework(source, x, y));
}

// Main animation loop: redraw the dark sky and update every active object.
function animate() {
  // The translucent fill leaves a brief trail instead of fully clearing old frames.
  ctx.fillStyle = "rgba(5, 7, 19, 0.18)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Filter-in-place: rockets and particles stay while returning true, then disappear.
  rockets = rockets.filter((rocket) => {
    rocket.draw();
    return rocket.update();
  });

  particles = particles.filter((particle) => {
    particle.draw();
    return particle.update();
  });

  // Draw the launcher above the sky trail and keep it visible every frame.
  drawLauncher();

  requestAnimationFrame(animate);
}

// Window and pointer listeners provide responsive sizing and user-controlled launches.
window.addEventListener("resize", resize);
canvas.addEventListener("pointermove", (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;

  // Preview barrel aim while the pointer moves, without launching a rocket yet.
  const base = getLauncherPosition();
  if (event.clientY < base.y) {
    launcher.angle = Math.atan2(event.clientY - base.y, event.clientX - base.x);
    launcher.angle = Math.max(-Math.PI + 0.2, Math.min(-0.2, launcher.angle));
  }
});
// Clicking anywhere in the sky launches a rocket toward that position.
canvas.addEventListener("pointerdown", (event) => {
  enableAudio();
  launch(event.clientX, event.clientY);
});
// Pressing Space creates a randomly targeted rocket.
window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    enableAudio();
    launch();
  }
});

// Initialize the viewport, start a small opening show, and schedule periodic launches.
resize();
for (let i = 0; i < 3; i++) {
  setTimeout(() => launch(), i * 350);
}
// Limit ongoing activity to 300 objects to avoid overloading the animation loop.
setInterval(() => {
  if (rockets.length + particles.length < 300) launch();
}, 900);
animate();
