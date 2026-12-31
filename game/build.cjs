// Generate a finite flight map. GitHub renders each move as a Markdown link.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const gates = [3, 5, 3, 4];
const turnsPerGate = 3;
const start = { turn: 0, altitude: 4, velocity: 0 };
const id = ({ turn, altitude, velocity }) => `${turn}-${altitude}-${velocity + 2}`;
const button = (label, color) => {
  const canvas = createCanvas(240, 80);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(0, 0, 240, 80, 40);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 120, 51);
  return canvas.toBuffer('image/png');
};

function move(state, flap) {
  const velocity = flap ? -2 : Math.min(2, state.velocity + 1);
  const altitude = state.altitude + velocity;
  const turn = state.turn + 1;
  const gate = gates[turn / turnsPerGate - 1];
  let result;
  if (altitude < 0) result = 'You flew above the valley.';
  else if (altitude > 8) result = 'Splash! You hit the river.';
  else if (gate !== undefined && Math.abs(altitude - gate) > 1) result = 'You missed the ring.';
  else if (turn === gates.length * turnsPerGate) result = 'You cleared every ring!';
  return { turn, altitude, velocity, result };
}

function drawBird(ctx, x, y, velocity, wing) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(velocity * 0.16);
  ctx.fillStyle = '#ffc378';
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
  ctx.fillStyle = '#fff2d0';
  ctx.beginPath();
  ctx.ellipse(7, 3, 8, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241b2b';
  ctx.beginPath();
  ctx.arc(9, -3, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6884c';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(22, 3);
  ctx.lineTo(14, 6);
  ctx.fill();
  ctx.rotate(wing);
  ctx.fillStyle = '#fff5cb';
  ctx.beginPath();
  ctx.moveTo(2, 1);
  ctx.quadraticCurveTo(-5, -14, -20, -13);
  ctx.quadraticCurveTo(-15, 7, 2, 1);
  ctx.fill();
  ctx.restore();
}

function board(landscape, state, frame = 0) {
  const canvas = createCanvas(600, 200);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(landscape, 0, 0, 600, 200);
  const { turn, altitude, velocity, result } = state;
  const birdX = 92;
  const height = row => 24 + 19 * row;
  const progress = Math.min(1, frame / 9);
  const approach = turn ? 1 - progress : 0;
  const row = Math.max(0, Math.min(8, altitude - velocity * approach));
  const y = height(row) + (result ? 0 : Math.sin(frame * Math.PI / 8) * 3);
  const wing = Math.sin(frame * Math.PI / 4) * 0.72;
  const missed = result && result !== 'You cleared every ring!';
  ctx.strokeStyle = '#ffda8c';
  ctx.shadowColor = '#ffb557';
  ctx.shadowBlur = 6;
  ctx.lineWidth = 3;
  for (const [index, gate] of gates.entries()) {
    const distance = (index + 1) * turnsPerGate - turn + approach;
    if (distance < 0 || distance > 5) continue;
    ctx.beginPath();
    ctx.ellipse(birdX + distance * 88, height(gate), 13, 37, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffe6a7';
  for (let i = 1; i <= 8; i++) {
    ctx.beginPath();
    ctx.arc(birdX - 20 - i * 6, y - velocity * i * 2 + Math.sin(frame * 0.6 - i) * 3, 2.2 - i * 0.19, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  drawBird(ctx, birdX, y, velocity, wing);
  if (result && progress === 1) {
    const splash = altitude > 8;
    ctx.fillStyle = splash ? '#a8e5ff' : missed ? '#ff8066' : '#ffe6a7';
    for (let i = 0; i < 24; i++) {
      const angle = i * 2.4;
      const distance = (frame - 9) * (2 + i % 4);
      const x = birdX + Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance;
      ctx.beginPath();
      ctx.arc(x, y + (splash ? -Math.abs(dy) : dy), 1 + i % 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const score = Math.floor(turn / turnsPerGate) - (missed && turn % turnsPerGate === 0 ? 1 : 0);
  const currentScore = approach ? Math.floor((turn - 1) / turnsPerGate) : score;
  const caption = `${currentScore} / ${gates.length} rings`;
  ctx.fillStyle = '#152635';
  ctx.beginPath();
  ctx.roundRect(462, 12, 125, 32, 16);
  ctx.fill();
  ctx.fillStyle = '#fff6db';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(caption, 524, 34);
  const next = gates[Math.floor(turn / turnsPerGate)];
  const motion = velocity < 0 ? "Rising" : velocity > 0 ? "Falling" : "Level";
  const altitudeHint = next === altitude ? 'level with the bird' : next < altitude ? 'above the bird' : 'below the bird';
  const alt = result || `The next ring is ${altitudeHint}.`;
  return { canvas, alt: `${caption}. ${alt}`, motion };
}

async function animate(background, state) {
  const frames = [];
  const count = state.turn === 0 ? 16 : 24;
  for (let frame = 0; frame < count; frame++) {
    const { canvas } = board(background, state, frame);
    frames.push(canvas.data());
  }
  // The opening board loops. A move plays once and ends on the new position.
  const encoder = spawn('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '600x200',
    '-r', '16', '-i', 'pipe:0',
    '-filter_complex', 'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
    '-loop', state.turn ? '-1' : '0', '-y', join(__dirname, 'boards', id(state) + '.gif'),
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  encoder.stdin.end(Buffer.concat(frames));
  const [status] = await once(encoder, 'close');
  if (status !== 0) throw new Error('GIF encoding failed.');
}

async function build() {
  const background = await loadImage(join(__dirname, 'valley.webp'));
  writeFileSync(join(__dirname, 'flap.png'), button('Flap ↑', '#a94a22'));
  writeFileSync(join(__dirname, 'glide.png'), button('Glide ↓', '#255c6d'));
  const queue = [start];
  const seen = new Set();
  for (const folder of ['boards', 'turns']) mkdirSync(join(__dirname, folder), { recursive: true });
  for (const state of queue) {
    const name = id(state);
    if (seen.has(name)) continue;
    seen.add(name);
    const { canvas, alt, motion } = board(background, state, 16);
    writeFileSync(join(__dirname, 'boards', name + '.webp'), canvas.toBuffer('image/webp', 80));
    await animate(background, state);
    const actions = [];
    if (!state.result) {
      for (const [label, flap] of [['Flap ↑', true], ['Glide ↓', false]]) {
        const next = move(state, flap);
        queue.push(next);
        actions.push(`[<img src="../${flap ? 'flap' : 'glide'}.png" width="120" alt="${label}">](${id(next)}.md)`);
      }
    }
    const turn = [
      '# Moonflight',
      `<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../boards/${name}.webp">
  <img src="../boards/${name}.gif" alt="${alt}">
</picture>`,
      state.result || `${motion} · ${turnsPerGate - state.turn % turnsPerGate} ${state.turn % turnsPerGate === 2 ? 'move' : 'moves'} to the next ring`,
      actions.join(' &nbsp; '),
      `[Restart](${id(start)}.md) · [Back to profile](../../README.md)`,
    ];
    writeFileSync(join(__dirname, 'turns', name + '.md'), turn.filter(Boolean).join('\n\n') + '\n');
  }
  console.log(`Built ${seen.size} game states.`);
}

build();
