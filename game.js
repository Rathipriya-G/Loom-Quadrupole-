(() => {
  const WORLD_W = 960;
  const WORLD_H = 560;
  const SHUTTLE_RADIUS = 11;
  const GOAL_RADIUS = 26;
  const BOBBIN_RADIUS = 13;
  const PIN_RADIUS = 12;
  const QUAD_RADIUS = 38;
  const MAX_SPEED = 460;
  const SUBSTEPS = 6;
  const DT_FIXED = 1 / 60;

  const canvas = document.getElementById("loom-canvas");
  const ctx = canvas.getContext("2d");

  const levelSubtitleEl = document.getElementById("level-subtitle");
  const bobbinCountEl = document.getElementById("bobbin-count");
  const turnCountEl = document.getElementById("turn-count");
  const soundBtn = document.getElementById("sound-btn");
  const soundIcon = document.getElementById("sound-icon");
  const launchBtn = document.getElementById("launch-btn");
  const resetBtn = document.getElementById("reset-btn");
  const hintTextEl = document.getElementById("hint-text");
  const levelStripEl = document.getElementById("level-strip");
  const winOverlay = document.getElementById("win-overlay");
  const winTitleEl = document.getElementById("win-title");
  const winBobbinsEl = document.getElementById("win-bobbins");
  const winMetaEl = document.getElementById("win-meta");
  const replayBtn = document.getElementById("replay-btn");
  const nextBtn = document.getElementById("next-btn");

  // Procedural Web Audio API sound engine
  class LoomAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    tone(freq, dur, type = "triangle", gainVal = 0.08, slideTo = null) {
      const ac = this.ensure();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    clickRotate() {
      this.tone(240, 0.07, "triangle", 0.09, 170);
    }

    clickFlip() {
      this.tone(330, 0.09, "sine", 0.08, 440);
    }

    launch() {
      this.tone(190, 0.14, "triangle", 0.1, 310);
    }

    bobbin(count) {
      const notes = [523.25, 659.25, 783.99];
      this.tone(notes[Math.min(count - 1, notes.length - 1)], 0.28, "sine", 0.11);
    }

    bounce() {
      this.tone(135, 0.08, "triangle", 0.08, 95);
    }

    snag() {
      this.tone(160, 0.22, "sawtooth", 0.06, 78);
    }

    win() {
      const chord = [392.0, 493.88, 587.33, 783.99];
      chord.forEach((n, i) => {
        setTimeout(() => this.tone(n, 0.45, "sine", 0.09), i * 80);
      });
    }
  }

  const audio = new LoomAudio();

  // Hand-crafted puzzle levels
  const LEVELS = [
    {
      name: "First Warp",
      hint: "Click the brass quadrupole to rotate its saddle 45°, then press Space.",
      emitter: { x: 96, y: 280, vx: 215, vy: 0 },
      goal: { x: 856, y: 280 },
      quads: [
        { x: 480, y: 280, angle: Math.PI / 4, polarity: 1, strength: 1.05 }
      ],
      bobbins: [
        { x: 300, y: 280 },
        { x: 480, y: 215 },
        { x: 660, y: 280 }
      ],
      battens: [],
      pins: [
        { x: 480, y: 390 }
      ]
    },
    {
      name: "Cross-Stitch",
      hint: "Steer the silk shuttle over the walnut batten to thread the eyelet.",
      emitter: { x: 96, y: 380, vx: 225, vy: -30 },
      goal: { x: 856, y: 185 },
      quads: [
        { x: 340, y: 280, angle: Math.PI / 4, polarity: 1, strength: 1.2 },
        { x: 630, y: 250, angle: 0, polarity: -1, strength: 1.15 }
      ],
      bobbins: [
        { x: 330, y: 190 },
        { x: 510, y: 165 },
        { x: 720, y: 185 }
      ],
      battens: [
        { x: 465, y: 295, w: 30, h: 190 }
      ],
      pins: [
        { x: 480, y: 110 }
      ]
    },
    {
      name: "Indigo Saddle",
      hint: "Right-click a quadrupole (or press F while hovering) to flip its polarity.",
      emitter: { x: 100, y: 165, vx: 230, vy: 15 },
      goal: { x: 854, y: 395 },
      quads: [
        { x: 380, y: 250, angle: 0, polarity: 1, strength: 1.25 },
        { x: 615, y: 330, angle: Math.PI / 4, polarity: 1, strength: 1.2 }
      ],
      bobbins: [
        { x: 265, y: 195 },
        { x: 495, y: 290 },
        { x: 725, y: 375 }
      ],
      battens: [
        { x: 290, y: 340, w: 120, h: 26 },
        { x: 660, y: 180, w: 120, h: 26 }
      ],
      pins: [
        { x: 520, y: 160 }
      ]
    },
    {
      name: "Twin Bobbins",
      hint: "Use opposing quadrupole axes to weave an S-curve between the hazard pins.",
      emitter: { x: 95, y: 280, vx: 225, vy: 0 },
      goal: { x: 860, y: 280 },
      quads: [
        { x: 315, y: 210, angle: 0, polarity: 1, strength: 1.25 },
        { x: 635, y: 350, angle: 0, polarity: -1, strength: 1.25 }
      ],
      bobbins: [
        { x: 315, y: 145 },
        { x: 480, y: 280 },
        { x: 635, y: 415 }
      ],
      battens: [
        { x: 468, y: 110, w: 24, h: 110 },
        { x: 468, y: 340, w: 24, h: 110 }
      ],
      pins: [
        { x: 315, y: 355 },
        { x: 635, y: 205 }
      ]
    },
    {
      name: "The Atelier",
      hint: "Three alternating quadrupoles form a focusing channel across the loom.",
      emitter: { x: 90, y: 420, vx: 235, vy: -70 },
      goal: { x: 862, y: 150 },
      quads: [
        { x: 295, y: 340, angle: Math.PI / 4, polarity: 1, strength: 1.2 },
        { x: 490, y: 270, angle: 0, polarity: -1, strength: 1.3 },
        { x: 695, y: 200, angle: Math.PI / 4, polarity: 1, strength: 1.2 }
      ],
      bobbins: [
        { x: 295, y: 255 },
        { x: 490, y: 195 },
        { x: 740, y: 165 }
      ],
      battens: [
        { x: 375, y: 390, w: 180, h: 26 },
        { x: 415, y: 95, w: 180, h: 24 }
      ],
      pins: [
        { x: 215, y: 210 },
        { x: 625, y: 355 }
      ]
    },
    {
      name: "Grand Tapestry",
      hint: "Balance rotation and polarity across all four nodes to finish the loom.",
      emitter: { x: 90, y: 160, vx: 240, vy: 20 },
      goal: { x: 865, y: 415 },
      quads: [
        { x: 290, y: 190, angle: 0, polarity: 1, strength: 1.25 },
        { x: 490, y: 150, angle: Math.PI / 4, polarity: -1, strength: 1.2 },
        { x: 490, y: 395, angle: 0, polarity: 1, strength: 1.25 },
        { x: 695, y: 345, angle: Math.PI / 4, polarity: -1, strength: 1.25 }
      ],
      bobbins: [
        { x: 390, y: 145 },
        { x: 490, y: 272 },
        { x: 755, y: 405 }
      ],
      battens: [
        { x: 265, y: 310, w: 135, h: 24 },
        { x: 590, y: 210, w: 150, h: 24 }
      ],
      pins: [
        { x: 365, y: 425 },
        { x: 625, y: 135 },
        { x: 760, y: 280 }
      ]
    }
  ];

  // State
  let levelIndex = 0;
  let solvedLevels = new Set();
  let quads = [];
  let bobbins = [];
  let battens = [];
  let pins = [];
  let emitter = null;
  let goal = null;

  let shuttle = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    active: false,
    won: false,
    trail: []
  };

  let particles = [];
  let previewPoints = [];
  let hoverQuadIndex = -1;
  let turns = 0;
  let collected = 0;
  let time = 0;

  // Ambient dust motes in the sunlit loft
  const dustMotes = Array.from({ length: 28 }, (_, i) => ({
    x: (i * 137.5) % WORLD_W,
    y: (i * 89.3) % WORLD_H,
    r: 1.2 + (i % 3) * 0.8,
    speed: 6 + (i % 5) * 3,
    phase: i * 1.1
  }));

  function loadLevel(idx) {
    levelIndex = (idx + LEVELS.length) % LEVELS.length;
    const lvl = LEVELS[levelIndex];
    emitter = { ...lvl.emitter };
    goal = { ...lvl.goal };
    quads = lvl.quads.map(q => ({ ...q, visualAngle: q.angle, pulse: 0 }));
    bobbins = lvl.bobbins.map(b => ({ ...b, taken: false, bob: Math.random() * Math.PI * 2 }));
    battens = lvl.battens.map(r => ({ ...r }));
    pins = lvl.pins.map(p => ({ ...p }));
    turns = 0;
    collected = 0;
    particles = [];
    winOverlay.classList.add("hidden");
    resetShuttle();
    computePreview();
    updateUI();
    renderLevelButtons();
  }

  function resetShuttle() {
    shuttle = {
      x: emitter.x,
      y: emitter.y,
      vx: emitter.vx,
      vy: emitter.vy,
      active: false,
      won: false,
      trail: []
    };
    bobbins.forEach(b => { b.taken = false; });
    collected = 0;
    winOverlay.classList.add("hidden");
    updateUI();
  }

  function launchShuttle() {
    if (shuttle.won) {
      loadLevel(levelIndex + 1);
      return;
    }
    resetShuttle();
    shuttle.active = true;
    audio.launch();
    spawnBurst(emitter.x, emitter.y, "#e6be6c", 10);
  }

  function updateUI() {
    const lvl = LEVELS[levelIndex];
    levelSubtitleEl.textContent = `Level ${levelIndex + 1} · ${lvl.name}`;
    bobbinCountEl.textContent = `${collected} / ${bobbins.length}`;
    turnCountEl.textContent = `${turns}`;
    hintTextEl.textContent = lvl.hint;
    soundBtn.classList.toggle("muted", audio.muted);
    soundIcon.textContent = audio.muted ? "♪" : "♫";
  }

  function renderLevelButtons() {
    levelStripEl.innerHTML = "";
    LEVELS.forEach((lvl, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lvl-btn";
      if (i === levelIndex) btn.classList.add("active");
      if (solvedLevels.has(i)) btn.classList.add("solved");
      btn.textContent = String(i + 1);
      btn.title = `${i + 1}: ${lvl.name}`;
      btn.addEventListener("click", () => loadLevel(i));
      levelStripEl.appendChild(btn);
    });
  }

  // Quadrupole physics:
  // In local coordinates rotated by q.angle, potential is phi = 0.5 * k * (dx^2 - dy^2)
  // Acceleration = -grad(phi) = k * (-dx, +dy) * falloff
  function quadrupoleAccel(x, y, quadList) {
    let ax = 0;
    let ay = 0;
    for (let i = 0; i < quadList.length; i++) {
      const q = quadList[i];
      const rx = x - q.x;
      const ry = y - q.y;
      const d2 = rx * rx + ry * ry;
      if (d2 > 280 * 280) continue;

      const c = Math.cos(-q.angle);
      const s = Math.sin(-q.angle);
      const lx = rx * c - ry * s;
      const ly = rx * s + ry * c;

      // Smooth saddle strength with gentle inverse falloff so orbits feel tactile
      const k = q.polarity * q.strength * 2.6;
      const falloff = 1 / (1 + d2 / (115 * 115));
      const lax = -k * lx * falloff;
      const lay = k * ly * falloff;

      // Rotate acceleration back to world coordinates
      const c2 = Math.cos(q.angle);
      const s2 = Math.sin(q.angle);
      ax += lax * c2 - lay * s2;
      ay += lax * s2 + lay * c2;
    }
    return { ax, ay };
  }

  function stepParticle(p, dt) {
    const { ax, ay } = quadrupoleAccel(p.x, p.y, quads);
    p.vx += ax * dt;
    p.vy += ay * dt;

    // Gentle speed clamp so trajectories stay readable
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > MAX_SPEED) {
      const scale = MAX_SPEED / spd;
      p.vx *= scale;
      p.vy *= scale;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Timber frame boundary bounce
    const pad = 20 + SHUTTLE_RADIUS;
    let bounced = false;
    if (p.x < pad) {
      p.x = pad;
      p.vx = Math.abs(p.vx) * 0.84;
      bounced = true;
    } else if (p.x > WORLD_W - pad) {
      p.x = WORLD_W - pad;
      p.vx = -Math.abs(p.vx) * 0.84;
      bounced = true;
    }
    if (p.y < pad) {
      p.y = pad;
      p.vy = Math.abs(p.vy) * 0.84;
      bounced = true;
    } else if (p.y > WORLD_H - pad) {
      p.y = WORLD_H - pad;
      p.vy = -Math.abs(p.vy) * 0.84;
      bounced = true;
    }

    // Wooden battens collision (circle vs AABB)
    for (let i = 0; i < battens.length; i++) {
      const r = battens[i];
      const cx = Math.max(r.x, Math.min(p.x, r.x + r.w));
      const cy = Math.max(r.y, Math.min(p.y, r.y + r.h));
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < SHUTTLE_RADIUS) {
        const nx = dist > 0.0001 ? dx / dist : 0;
        const ny = dist > 0.0001 ? dy / dist : -1;
        const overlap = SHUTTLE_RADIUS - dist;
        p.x += nx * overlap;
        p.y += ny * overlap;
        const dot = p.vx * nx + p.vy * ny;
        if (dot < 0) {
          p.vx = (p.vx - 2 * dot * nx) * 0.86;
          p.vy = (p.vy - 2 * dot * ny) * 0.86;
          bounced = true;
        }
      }
    }

    return bounced;
  }

  function computePreview() {
    previewPoints = [];
    const ghost = {
      x: emitter.x,
      y: emitter.y,
      vx: emitter.vx,
      vy: emitter.vy
    };
    const steps = 115;
    const h = 1 / 60;
    for (let i = 0; i < steps; i++) {
      for (let s = 0; s < 3; s++) {
        stepParticle(ghost, h / 3);
      }
      if (i % 2 === 0) previewPoints.push({ x: ghost.x, y: ghost.y });
      if (Math.hypot(ghost.x - goal.x, ghost.y - goal.y) < GOAL_RADIUS) break;
      let hitPin = false;
      for (const pin of pins) {
        if (Math.hypot(ghost.x - pin.x, ghost.y - pin.y) < PIN_RADIUS + SHUTTLE_RADIUS - 2) {
          hitPin = true;
          break;
        }
      }
      if (hitPin) break;
    }
  }

  function spawnBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const spd = 40 + Math.random() * 110;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color,
        r: 2 + Math.random() * 2.5
      });
    }
  }

  function update(dt) {
    time += dt;

    // Smooth visual rotation for quadrupoles
    quads.forEach(q => {
      let diff = q.angle - q.visualAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      q.visualAngle += diff * Math.min(1, dt * 14);
      if (q.pulse > 0) q.pulse = Math.max(0, q.pulse - dt * 3);
    });

    // Ambient loft dust
    dustMotes.forEach(m => {
      m.y -= m.speed * dt;
      m.x += Math.sin(time * 0.4 + m.phase) * 5 * dt;
      if (m.y < -10) {
        m.y = WORLD_H + 10;
        m.x = Math.random() * WORLD_W;
      }
    });

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (!shuttle.active || shuttle.won) return;

    let bouncedThisFrame = false;
    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      if (stepParticle(shuttle, subDt)) bouncedThisFrame = true;

      // Bobbin pickup
      for (const b of bobbins) {
        if (!b.taken && Math.hypot(shuttle.x - b.x, shuttle.y - b.y) < BOBBIN_RADIUS + SHUTTLE_RADIUS + 2) {
          b.taken = true;
          collected++;
          audio.bobbin(collected);
          spawnBurst(b.x, b.y, "#e6be6c", 14);
          updateUI();
        }
      }

      // Hazard pin collision
      for (const pin of pins) {
        if (Math.hypot(shuttle.x - pin.x, shuttle.y - pin.y) < PIN_RADIUS + SHUTTLE_RADIUS - 2) {
          audio.snag();
          spawnBurst(shuttle.x, shuttle.y, "#b84a39", 18);
          resetShuttle();
          return;
        }
      }

      // Goal check
      if (Math.hypot(shuttle.x - goal.x, shuttle.y - goal.y) < GOAL_RADIUS) {
        shuttle.won = true;
        shuttle.active = false;
        solvedLevels.add(levelIndex);
        audio.win();
        spawnBurst(goal.x, goal.y, "#e6be6c", 26);
        spawnBurst(goal.x, goal.y, "#b84a39", 12);
        spawnBurst(goal.x, goal.y, "#2d5a7b", 12);
        showWinOverlay();
        renderLevelButtons();
        return;
      }
    }

    if (bouncedThisFrame) audio.bounce();

    shuttle.trail.push({ x: shuttle.x, y: shuttle.y });
    if (shuttle.trail.length > 90) shuttle.trail.shift();
  }

  function showWinOverlay() {
    const lvl = LEVELS[levelIndex];
    winTitleEl.textContent = lvl.name;
    winMetaEl.textContent = `Woven in ${turns} adjustment${turns === 1 ? "" : "s"} · ${collected}/${bobbins.length} bobbins`;
    winBobbinsEl.innerHTML = "";
    for (let i = 0; i < bobbins.length; i++) {
      const span = document.createElement("span");
      span.className = "overlay-bobbin-dot" + (i < collected ? " earned" : "");
      span.textContent = "✦";
      winBobbinsEl.appendChild(span);
    }
    nextBtn.textContent = levelIndex === LEVELS.length - 1 ? "Play Again" : "Next Pattern";
    winOverlay.classList.remove("hidden");
  }

  // Rendering
  function drawBackground() {
    // Warm sunlit linen base
    const grad = ctx.createRadialGradient(WORLD_W * 0.2, WORLD_H * 0.12, 40, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.8);
    grad.addColorStop(0, "#fcf8f0");
    grad.addColorStop(0.55, "#f4ecde");
    grad.addColorStop(1, "#e8dcc7");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Woven warp & weft grid
    ctx.save();
    ctx.strokeStyle = "rgba(112, 85, 62, 0.10)";
    ctx.lineWidth = 1;
    for (let x = 20; x < WORLD_W - 10; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, WORLD_H - 20);
      ctx.stroke();
    }
    for (let y = 20; y < WORLD_H - 10; y += 28) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(WORLD_W - 20, y);
      ctx.stroke();
    }

    // Stitched inner border
    ctx.strokeStyle = "rgba(138, 98, 32, 0.42)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(20, 20, WORLD_W - 40, WORLD_H - 40);
    ctx.setLineDash([]);
    ctx.restore();

    // Soft field streamlines
    ctx.save();
    const step = 48;
    for (let x = 64; x < WORLD_W - 40; x += step) {
      for (let y = 56; y < WORLD_H - 40; y += step) {
        const { ax, ay } = quadrupoleAccel(x, y, quads);
        const mag = Math.hypot(ax, ay);
        if (mag < 12) continue;
        const len = Math.min(18, 6 + mag * 0.032);
        const nx = ax / mag;
        const ny = ay / mag;
        const alpha = Math.min(0.45, 0.08 + mag * 0.0008);
        ctx.strokeStyle = `rgba(45, 90, 123, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - nx * len * 0.4, y - ny * len * 0.4);
        ctx.lineTo(x + nx * len * 0.6, y + ny * len * 0.6);
        ctx.stroke();

        // Tiny arrowhead dot
        ctx.fillStyle = `rgba(184, 74, 57, ${(alpha * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x + nx * len * 0.6, y + ny * len * 0.6, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Ambient loft dust motes
    ctx.save();
    dustMotes.forEach(m => {
      ctx.fillStyle = "rgba(255, 248, 224, 0.55)";
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawPreview() {
    if (previewPoints.length < 2 || shuttle.active) return;
    ctx.save();
    ctx.strokeStyle = "rgba(184, 74, 57, 0.42)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    previewPoints.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawBattens() {
    battens.forEach(r => {
      ctx.save();
      ctx.shadowColor = "rgba(43, 33, 26, 0.28)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;

      const grad = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
      grad.addColorStop(0, "#6e4f3a");
      grad.addColorStop(1, "#3e2c22");
      ctx.fillStyle = grad;
      roundRect(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fill();

      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#8a6220";
      ctx.lineWidth = 1.5;
      roundRect(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 6);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawPins() {
    pins.forEach(p => {
      ctx.save();
      const pulse = 1 + Math.sin(time * 4 + p.x) * 0.06;
      ctx.fillStyle = "rgba(184, 74, 57, 0.16)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, PIN_RADIUS * 1.65 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#b84a39";
      ctx.strokeStyle = "#f7f1e6";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PIN_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Stitched X hazard mark
      ctx.strokeStyle = "#fff5eb";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y - 4);
      ctx.lineTo(p.x + 4, p.y + 4);
      ctx.moveTo(p.x + 4, p.y - 4);
      ctx.lineTo(p.x - 4, p.y + 4);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawBobbins() {
    bobbins.forEach(b => {
      if (b.taken) return;
      const y = b.y + Math.sin(time * 3 + b.bob) * 3;
      ctx.save();
      ctx.fillStyle = "rgba(230, 190, 108, 0.24)";
      ctx.beginPath();
      ctx.arc(b.x, y, BOBBIN_RADIUS * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#d9a441";
      ctx.strokeStyle = "#6e4b14";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, y, BOBBIN_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fff7e0";
      ctx.beginPath();
      ctx.arc(b.x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawGoal() {
    ctx.save();
    const glow = 1 + Math.sin(time * 2.8) * 0.08;
    ctx.strokeStyle = "rgba(200, 150, 62, 0.35)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, GOAL_RADIUS * 1.25 * glow, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(230, 190, 108, 0.2)";
    ctx.strokeStyle = "#8a6220";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, GOAL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#b84a39";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, GOAL_RADIUS - 8, time * 0.6, time * 0.6 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#3e2c22";
    ctx.font = "bold 11px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("EYE", goal.x, goal.y + GOAL_RADIUS + 18);
    ctx.restore();
  }

  function drawEmitter() {
    ctx.save();
    const ang = Math.atan2(emitter.vy, emitter.vx);
    ctx.translate(emitter.x, emitter.y);
    ctx.rotate(ang);

    ctx.fillStyle = "#3e2c22";
    ctx.strokeStyle = "#c8963e";
    ctx.lineWidth = 2.5;
    roundRect(ctx, -20, -14, 34, 28, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e6be6c";
    ctx.beginPath();
    ctx.moveTo(16, -7);
    ctx.lineTo(28, 0);
    ctx.lineTo(16, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawQuadrupoles() {
    quads.forEach((q, idx) => {
      const hovered = idx === hoverQuadIndex;
      ctx.save();
      ctx.translate(q.x, q.y);

      // Halo when hovered or pulsed
      if (hovered || q.pulse > 0) {
        ctx.strokeStyle = hovered ? "rgba(200, 150, 62, 0.72)" : `rgba(200, 150, 62, ${q.pulse * 0.6})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, QUAD_RADIUS + 8 + q.pulse * 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(q.visualAngle);

      // Brass backing plate
      ctx.shadowColor = "rgba(43, 33, 26, 0.25)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = "#f7f1e6";
      ctx.strokeStyle = "#8a6220";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, QUAD_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowColor = "transparent";

      // Crosshair threads showing focusing vs defocusing axes
      ctx.strokeStyle = "rgba(184, 74, 57, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-QUAD_RADIUS + 6, 0);
      ctx.lineTo(QUAD_RADIUS - 6, 0);
      ctx.stroke();

      ctx.strokeStyle = "rgba(45, 90, 123, 0.45)";
      ctx.beginPath();
      ctx.moveTo(0, -QUAD_RADIUS + 6);
      ctx.lineTo(0, QUAD_RADIUS - 6);
      ctx.stroke();

      // 4 alternating poles
      const poleDist = 23;
      const poles = [
        { x: poleDist, y: 0, sign: q.polarity },
        { x: -poleDist, y: 0, sign: q.polarity },
        { x: 0, y: poleDist, sign: -q.polarity },
        { x: 0, y: -poleDist, sign: -q.polarity }
      ];

      poles.forEach(p => {
        const isPos = p.sign > 0;
        ctx.fillStyle = isPos ? "#b84a39" : "#2d5a7b";
        ctx.strokeStyle = "#f7f1e6";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#fff8ee";
        ctx.font = "bold 12px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isPos ? "+" : "−", p.x, p.y + 0.5);
      });

      // Center brass rivet
      ctx.fillStyle = "#c8963e";
      ctx.strokeStyle = "#5c4334";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    });
  }

  function drawShuttle() {
    // Silk trail
    if (shuttle.trail.length > 1) {
      ctx.save();
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      for (let i = 1; i < shuttle.trail.length; i++) {
        const a = shuttle.trail[i - 1];
        const b = shuttle.trail[i];
        const t = i / shuttle.trail.length;
        ctx.strokeStyle = `rgba(184, 74, 57, ${(t * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Shuttle orb
    ctx.save();
    ctx.shadowColor = "rgba(43, 33, 26, 0.3)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    const grad = ctx.createRadialGradient(
      shuttle.x - 3, shuttle.y - 3, 2,
      shuttle.x, shuttle.y, SHUTTLE_RADIUS
    );
    grad.addColorStop(0, "#fff2c6");
    grad.addColorStop(0.55, "#d9a441");
    grad.addColorStop(1, "#8a6220");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#3e2c22";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(shuttle.x, shuttle.y, SHUTTLE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    particles.forEach(p => {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function render() {
    drawBackground();
    drawPreview();
    drawBattens();
    drawPins();
    drawBobbins();
    drawGoal();
    drawEmitter();
    drawQuadrupoles();
    drawShuttle();
    drawParticles();
  }

  function getCanvasCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * WORLD_W,
      y: ((evt.clientY - rect.top) / rect.height) * WORLD_H
    };
  }

  function findQuadAt(x, y) {
    for (let i = quads.length - 1; i >= 0; i--) {
      if (Math.hypot(x - quads[i].x, y - quads[i].y) <= QUAD_RADIUS + 8) {
        return i;
      }
    }
    return -1;
  }

  function rotateQuad(idx) {
    const q = quads[idx];
    if (!q) return;
    q.angle += Math.PI / 4;
    q.pulse = 1;
    turns++;
    audio.clickRotate();
    computePreview();
    updateUI();
  }

  function flipQuad(idx) {
    const q = quads[idx];
    if (!q) return;
    q.polarity *= -1;
    q.pulse = 1;
    turns++;
    audio.clickFlip();
    computePreview();
    updateUI();
  }

  // Events
  canvas.addEventListener("pointermove", evt => {
    const pt = getCanvasCoords(evt);
    hoverQuadIndex = findQuadAt(pt.x, pt.y);
    canvas.style.cursor = hoverQuadIndex >= 0 ? "pointer" : "default";
  });

  canvas.addEventListener("pointerleave", () => {
    hoverQuadIndex = -1;
  });

  canvas.addEventListener("click", evt => {
    if (shuttle.won) return;
    const pt = getCanvasCoords(evt);
    const idx = findQuadAt(pt.x, pt.y);
    if (idx >= 0) {
      if (evt.shiftKey) flipQuad(idx);
      else rotateQuad(idx);
    }
  });

  canvas.addEventListener("contextmenu", evt => {
    evt.preventDefault();
    if (shuttle.won) return;
    const pt = getCanvasCoords(evt);
    const idx = findQuadAt(pt.x, pt.y);
    if (idx >= 0) flipQuad(idx);
  });

  launchBtn.addEventListener("click", launchShuttle);
  resetBtn.addEventListener("click", resetShuttle);
  replayBtn.addEventListener("click", () => loadLevel(levelIndex));
  nextBtn.addEventListener("click", () => loadLevel(levelIndex + 1));

  soundBtn.addEventListener("click", () => {
    audio.muted = !audio.muted;
    updateUI();
  });

  window.addEventListener("keydown", evt => {
    if (evt.code === "Space") {
      evt.preventDefault();
      launchShuttle();
    } else if (evt.key === "r" || evt.key === "R") {
      resetShuttle();
    } else if (evt.key === "m" || evt.key === "M") {
      audio.muted = !audio.muted;
      updateUI();
    } else if ((evt.key === "f" || evt.key === "F") && hoverQuadIndex >= 0) {
      flipQuad(hoverQuadIndex);
    }
  });

  // Main fixed-timestep loop
  let last = performance.now();
  let acc = 0;

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= DT_FIXED) {
      update(DT_FIXED);
      acc -= DT_FIXED;
    }
    render();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame(loop);
})();
