const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const particleCount = 520;
const particles = [];
const pointer = { x: 0, y: 0 };
let width = 0;
let height = 0;
let pixelRatio = 1;
let rotation = 0;

// Distribute particles evenly across the surface of a sphere.
for (let i = 0; i < particleCount; i++) {
  const y = 1 - (2 * (i + 0.5)) / particleCount;
  const ringRadius = Math.sqrt(1 - y * y);
  const angle = i * Math.PI * (3 - Math.sqrt(5));

  particles.push({
    x: Math.cos(angle) * ringRadius,
    y,
    z: Math.sin(angle) * ringRadius,
    hue: 185 + (i / particleCount) * 115,
    size: Math.random() * 1.8 + 1
  });
}

function resize() {
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  pointer.x = width / 2;
  pointer.y = height / 2;
}

function rotatePoint(point, angleY, angleX) {
  const cosY = Math.cos(angleY);
  const sinY = Math.sin(angleY);
  const cosX = Math.cos(angleX);
  const sinX = Math.sin(angleX);

  const x = point.x * cosY - point.z * sinY;
  const z = point.x * sinY + point.z * cosY;

  return {
    x,
    y: point.y * cosX - z * sinX,
    z: point.y * sinX + z * cosX
  };
}

function animate() {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#050713";
  ctx.fillRect(0, 0, width, height);

  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) * 0.31;
  const pointerTilt = ((pointer.y - centerY) / Math.max(height, 1)) * 0.45;
  const pointerTurn = ((pointer.x - centerX) / Math.max(width, 1)) * 0.7;
  const angleY = rotation + pointerTurn;
  const angleX = -0.18 + pointerTilt;

  // Soft colored halo behind the globe.
  const glow = ctx.createRadialGradient(centerX, centerY, radius * 0.1, centerX, centerY, radius * 1.35);
  glow.addColorStop(0, "rgba(29, 160, 255, 0.12)");
  glow.addColorStop(0.55, "rgba(117, 55, 255, 0.07)");
  glow.addColorStop(1, "rgba(5, 7, 19, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Draw farther particles first so the front of the globe appears brighter.
  const projected = particles
    .map((particle) => ({ particle, point: rotatePoint(particle, angleY, angleX) }))
    .sort((a, b) => a.point.z - b.point.z);

  for (const { particle, point } of projected) {
    const depth = (point.z + 1) / 2;
    const x = centerX + point.x * radius;
    const y = centerY + point.y * radius;
    const size = particle.size * (0.55 + depth * 0.75);
    const alpha = 0.16 + depth * 0.78;

    ctx.fillStyle = `hsla(${particle.hue}, 100%, 68%, ${alpha})`;
    ctx.shadowColor = `hsla(${particle.hue}, 100%, 65%, ${alpha})`;
    ctx.shadowBlur = 3 + depth * 8;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  rotation += 0.0025;
  requestAnimationFrame(animate);
}

window.addEventListener("resize", resize);
canvas.addEventListener("pointermove", (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});

resize();
animate();
