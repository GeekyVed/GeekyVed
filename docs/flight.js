const height = 240;
const radius = 42;
const spacing = 260;
const speed = 130;
const birdX = 108;

function drawBird(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.1);
  ctx.fillStyle = "#ffc378";
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-24, -6);
  ctx.lineTo(-19, 3);
  ctx.lineTo(-24, 8);
  ctx.lineTo(-6, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff2d0";
  ctx.beginPath();
  ctx.ellipse(7, 3, 8, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#241b2b";
  ctx.beginPath();
  ctx.arc(9, -3, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f6884c";
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(22, 3);
  ctx.lineTo(14, 6);
  ctx.fill();
  ctx.rotate(Math.sin(time * Math.PI * 6) * 0.65);
  ctx.fillStyle = "#fff5cb";
  ctx.beginPath();
  ctx.moveTo(2, 1);
  ctx.quadraticCurveTo(-5, -14, -20, -13);
  ctx.quadraticCurveTo(-15, 7, 2, 1);
  ctx.fill();
  ctx.restore();
}

function drawScene(ctx, landscape, time, y, rings, light) {
  const width = ctx.canvas.width;
  const crop = landscape.width * width / 720;
  ctx.drawImage(landscape, landscape.width - crop, 0, crop, landscape.height, 0, 0, width, height);
  ctx.save();
  ctx.strokeStyle = light ? "#87401e" : "#ffda8c";
  ctx.lineWidth = 3;
  ctx.shadowColor = light ? "#fff7e4" : "#ffb557";
  ctx.shadowBlur = 7;
  for (const ring of rings) {
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, 13, radius, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = light ? "#a04d26" : "#ffe6a7";
  for (let i = 0; i < 10; i++) {
    const x = birdX - 24 - i * 6;
    const offset = Math.sin(time * Math.PI * 2 - i) * 5;
    ctx.beginPath();
    ctx.arc(x, y + offset, 2 - i * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawBird(ctx, birdX, y, time);
}

function startGame() {
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const score = document.querySelector("output");
  const action = document.querySelector("button");
  const theme = matchMedia("(prefers-color-scheme: light)");
  const landscape = new Image();
  let running = false;
  let time = 0;
  let y = height / 2;
  let velocity = 0;
  let points = 0;
  let rings = [];
  let lastFrame;

  function draw() {
    drawScene(ctx, landscape, time, y, rings, theme.matches);
  }

  function reset() {
    time = 0;
    y = height / 2;
    points = 0;
    score.value = "0";
    rings = [{ x: Math.min(canvas.width - 40, 355), y: 120 }];
    draw();
  }

  function flap() {
    if (!running) {
      reset();
      running = true;
      lastFrame = performance.now();
      action.textContent = "Flap";
      requestAnimationFrame(tick);
    }
    velocity = -210;
  }

  function tick(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.04);
    lastFrame = now;
    time += dt;
    velocity += 650 * dt;
    y += velocity * dt;
    for (const ring of rings) ring.x -= speed * dt;
    if (rings[0].x < -20) rings.shift();
    const last = rings[rings.length - 1];
    if (last.x < canvas.width - spacing) {
      rings.push({ x: last.x + spacing, y: 65 + Math.random() * 110 });
    }
    const ring = rings[0];
    if (y < 10 || y > height - 10 || (Math.abs(ring.x - birdX) < 13 && Math.abs(y - ring.y) > radius - 10)) {
      running = false;
      action.textContent = "Try again";
      draw();
      return;
    }
    if (!ring.passed && ring.x < birdX - 13) {
      ring.passed = true;
      score.value = String(++points);
    }
    draw();
    requestAnimationFrame(tick);
  }

  function resize() {
    canvas.width = Math.min(720, Math.max(360, Math.round(canvas.clientWidth)));
    if (!landscape.naturalWidth) return;
    if (!time) reset();
    else draw();
  }

  function setTheme() {
    landscape.src = theme.matches ? "valley-morning.webp" : "valley-dusk.webp";
  }

  landscape.onload = () => {
    if (!rings.length) reset();
    else draw();
    action.disabled = false;
  };
  setTheme();
  theme.addEventListener("change", setTheme);
  new ResizeObserver(resize).observe(canvas);
  action.addEventListener("click", flap);
  canvas.addEventListener("pointerdown", (event) => {
    if (action.disabled) return;
    event.preventDefault();
    flap();
  });
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || action.disabled) return;
    event.preventDefault();
    if (!event.repeat) flap();
  });
}

if (typeof document !== "undefined") startGame();
