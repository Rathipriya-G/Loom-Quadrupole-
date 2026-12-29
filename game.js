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

  const canvasWrap = document.getElementById("canvas-wrap");
  const canvas = document.getElementById("loom-canvas");
  const ctx = canvas.getContext("2d");

  const levelSubtitleEl = document.getElementById("level-subtitle");
  const livesCountEl = document.getElementById("lives-count");
  const bobbinCountEl = document.getElementById("bobbin-count");
  const turnCountEl = document.getElementById("turn-count");
  const instructionsBtn = document.getElementById("instructions-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const soundBtn = document.getElementById("sound-btn");
  const soundIcon = document.getElementById("sound-icon");
  const launchBtn = document.getElementById("launch-btn");
  const restartBtn = document.getElementById("restart-btn");
  const levelsOpenBtn = document.getElementById("levels-open-btn");
  const hintTextEl = document.getElementById("hint-text");
  const levelStripEl = document.getElementById("level-strip");

  // Overlays
  const startOverlay = document.getElementById("start-overlay");
  const startPlayBtn = document.getElementById("start-play-btn");
  const startLevelsBtn = document.getElementById("start-levels-btn");
  const startInstructionsBtn = document.getElementById("start-instructions-btn");

  const levelOverlay = document.getElementById("level-overlay");
  const levelGridEl = document.getElementById("level-grid");
  const levelBackBtn = document.getElementById("level-back-btn");

  const instructionsOverlay = document.getElementById("instructions-overlay");
  const instructionsCloseBtn = document.getElementById("instructions-close-btn");

  const pauseOverlay = document.getElementById("pause-overlay");
  const resumeBtn = document.getElementById("resume-btn");
  const pauseRestartBtn = document.getElementById("pause-restart-btn");
  const pauseLevelsBtn = document.getElementById("pause-levels-btn");
  const pauseMenuBtn = document.getElementById("pause-menu-btn");

  const winOverlay = document.getElementById("win-overlay");
  const winTitleEl = document.getElementById("win-title");
  const winBobbinsEl = document.getElementById("win-bobbins");
  const winMetaEl = document.getElementById("win-meta");
  const replayBtn = document.getElementById("replay-btn");
  const nextBtn = document.getElementById("next-btn");

  const victoryOverlay = document.getElementById("victory-overlay");
  const victoryBobbinsEl = document.getElementById("victory-bobbins");
  const victoryMetaEl = document.getElementById("victory-meta");
  const victoryLevelsBtn = document.getElementById("victory-levels-btn");
  const victoryMenuBtn = document.getElementById("victory-menu-btn");

  const gameoverOverlay = document.getElementById("gameover-overlay");
  const gameoverMetaEl = document.getElementById("gameover-meta");
  const gameoverMenuBtn = document.getElementById("gameover-menu-btn");
  const gameoverRetryBtn = document.getElementById("gameover-retry-btn");

  // Canvas responsive scaling state (maintains consistent WORLD_W x WORLD_H coords)
  let viewScale = 1;
  let viewDpr = 1;

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    viewDpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * viewDpr);
    canvas.height = Math.round(height * viewDpr);
    viewScale = Math.min(width / WORLD_W, height / WORLD_H);
  }

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvasWrap);
  }
  window.addEventListener("resize", resizeCanvas);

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

  // Centralized game states
  const GAME_STATE = Object.freeze({
    MENU: "menu",
    INSTRUCTIONS: "instructions",
    LEVEL_SELECT: "level_select",
    PLAYING: "playing",
    PAUSED: "paused",
    LEVEL_COMPLETE: "level_complete",
    VICTORY: "victory",
    GAME_OVER: "game_over"
  });

  const INITIAL_LIVES = 3;

  // Game & UI state
  let gameState = GAME_STATE.MENU;
  let returnState = GAME_STATE.MENU;
  let levelIndex = 0;
  let solvedLevels = new Set();
  let bestBobbins = new Map();
  let lives = INITIAL_LIVES;
  let isTransitioning = false;
  let rafId = null;
  let loopRunning = false;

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

  function transitionTo(nextState) {
    if (!Object.values(GAME_STATE).includes(nextState)) return;
    gameState = nextState;

    startOverlay.classList.toggle("hidden", nextState !== GAME_STATE.MENU);
    levelOverlay.classList.toggle("hidden", nextState !== GAME_STATE.LEVEL_SELECT);
    instructionsOverlay.classList.toggle("hidden", nextState !== GAME_STATE.INSTRUCTIONS);
    pauseOverlay.classList.toggle("hidden", nextState !== GAME_STATE.PAUSED);
    winOverlay.classList.toggle("hidden", nextState !== GAME_STATE.LEVEL_COMPLETE);
    victoryOverlay.classList.toggle("hidden", nextState !== GAME_STATE.VICTORY);
    gameoverOverlay.classList.toggle("hidden", nextState !== GAME_STATE.GAME_OVER);

    const isPaused = nextState === GAME_STATE.PAUSED;
    pauseBtn.classList.toggle("active-state", isPaused);
    pauseBtn.textContent = isPaused ? "▶" : "❚❚";

    if (nextState !== GAME_STATE.PLAYING) {
      hoverQuadIndex = -1;
      canvas.style.cursor = "default";
    }
    if (nextState === GAME_STATE.LEVEL_SELECT) {
      renderLevelGrid();
    }
  }

  // Backward-compatible alias for overlay helpers
  function setScreen(next) {
    transitionTo(next);
  }

  function initLevel(idx, targetState = GAME_STATE.PLAYING) {
    if (isTransitioning || LEVELS.length === 0) return;
    isTransitioning = true;
    try {
      const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, Number.isFinite(idx) ? Math.floor(idx) : 0));
      levelIndex = safeIndex;
      const lvl = LEVELS[levelIndex];
      emitter = { ...lvl.emitter };
      goal = { ...lvl.goal };
      quads = lvl.quads.map(q => ({ ...q, visualAngle: q.angle, pulse: 0 }));
      bobbins = lvl.bobbins.map(b => ({ ...b, taken: false, bob: Math.random() * Math.PI * 2 }));
      battens = lvl.battens.map(r => ({ ...r }));
      pins = lvl.pins.map(p => ({ ...p }));
      turns = 0;
      collected = 0;
      lives = INITIAL_LIVES;
      particles = [];
      resetShuttle();
      computePreview();
      updateUI();
      renderLevelButtons();
      transitionTo(targetState);
    } finally {
      isTransitioning = false;
    }
  }

  function loadLevel(idx, showPlaying = true) {
    initLevel(idx, showPlaying ? GAME_STATE.PLAYING : GAME_STATE.MENU);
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
    updateUI();
  }

  function launchShuttle() {
    if (gameState === GAME_STATE.MENU) {
      transitionTo(GAME_STATE.PLAYING);
      return;
    }
    if (gameState === GAME_STATE.LEVEL_COMPLETE) {
      if (levelIndex < LEVELS.length - 1) initLevel(levelIndex + 1, GAME_STATE.PLAYING);
      else showVictoryOverlay();
      return;
    }
    if (gameState === GAME_STATE.GAME_OVER) {
      initLevel(levelIndex, GAME_STATE.PLAYING);
      return;
    }
    if (gameState !== GAME_STATE.PLAYING) return;
    resetShuttle();
    shuttle.active = true;
    audio.launch();
    spawnBurst(emitter.x, emitter.y, "#e6be6c", 10);
  }

  function togglePause() {
    if (gameState === GAME_STATE.PLAYING) {
      transitionTo(GAME_STATE.PAUSED);
    } else if (gameState === GAME_STATE.PAUSED) {
      transitionTo(GAME_STATE.PLAYING);
    }
  }

  function openOverlay(target) {
    if (gameState !== GAME_STATE.LEVEL_SELECT && gameState !== GAME_STATE.INSTRUCTIONS) {
      returnState = gameState;
    }
    transitionTo(target);
  }

  function updateUI() {
    const lvl = LEVELS[levelIndex];
    levelSubtitleEl.textContent = `Level ${levelIndex + 1} · ${lvl.name}`;
    livesCountEl.textContent = `${lives}`;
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
      btn.addEventListener("click", () => loadLevel(i, true));
      levelStripEl.appendChild(btn);
    });
  }

  function renderLevelGrid() {
    levelGridEl.innerHTML = "";
    LEVELS.forEach((lvl, i) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      if (i === levelIndex) card.classList.add("active");
      if (solvedLevels.has(i)) card.classList.add("solved");

      const num = document.createElement("span");
      num.className = "level-card-num";
      num.textContent = String(i + 1);

      const name = document.createElement("span");
      name.className = "level-card-name";
      name.textContent = lvl.name;

      const badge = document.createElement("span");
      badge.className = "level-card-badge";
      if (solvedLevels.has(i)) {
        const stars = bestBobbins.get(i) || 0;
        badge.textContent = `✓ ${"✦".repeat(stars)}`;
      } else {
        badge.textContent = "";
      }

      card.append(num, name, badge);
      card.addEventListener("click", () => loadLevel(i, true));
      levelGridEl.appendChild(card);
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

      const k = q.polarity * q.strength * 2.6;
      const falloff = 1 / (1 + d2 / (115 * 115));
      const lax = -k * lx * falloff;
      const lay = k * ly * falloff;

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

    const spd = Math.hypot(p.vx, p.vy);
    if (spd > MAX_SPEED) {
      const scale = MAX_SPEED / spd;
      p.vx *= scale;
      p.vy *= scale;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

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
    if (gameState === GAME_STATE.PAUSED) return;
    time += dt;

    quads.forEach(q => {
      let diff = q.angle - q.visualAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      q.visualAngle += diff * Math.min(1, dt * 14);
      if (q.pulse > 0) q.pulse = Math.max(0, q.pulse - dt * 3);
    });

    dustMotes.forEach(m => {
      m.y -= m.speed * dt;
      m.x += Math.sin(time * 0.4 + m.phase) * 5 * dt;
      if (m.y < -10) {
        m.y = WORLD_H + 10;
        m.x = Math.random() * WORLD_W;
      }
    });

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (gameState !== GAME_STATE.PLAYING || !shuttle.active || shuttle.won) return;

    let bouncedThisFrame = false;
    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      if (stepParticle(shuttle, subDt)) bouncedThisFrame = true;

      for (const b of bobbins) {
        if (!b.taken && Math.hypot(shuttle.x - b.x, shuttle.y - b.y) < BOBBIN_RADIUS + SHUTTLE_RADIUS + 2) {
          b.taken = true;
          collected++;
          audio.bobbin(collected);
          spawnBurst(b.x, b.y, "#e6be6c", 14);
          updateUI();
        }
      }

      for (const pin of pins) {
        if (Math.hypot(shuttle.x - pin.x, shuttle.y - pin.y) < PIN_RADIUS + SHUTTLE_RADIUS - 2) {
          audio.snag();
          spawnBurst(shuttle.x, shuttle.y, "#b84a39", 18);
          lives = Math.max(0, lives - 1);
          if (lives === 0) {
            shuttle.active = false;
            showGameOverOverlay();
          } else {
            resetShuttle();
          }
          return;
        }
      }

      if (Math.hypot(shuttle.x - goal.x, shuttle.y - goal.y) < GOAL_RADIUS) {
        shuttle.won = true;
        shuttle.active = false;
        solvedLevels.add(levelIndex);
        bestBobbins.set(levelIndex, Math.max(bestBobbins.get(levelIndex) || 0, collected));
        audio.win();
        spawnBurst(goal.x, goal.y, "#e6be6c", 26);
        spawnBurst(goal.x, goal.y, "#b84a39", 12);
        spawnBurst(goal.x, goal.y, "#2d5a7b", 12);
        if (levelIndex === LEVELS.length - 1) {
          showVictoryOverlay();
        } else {
          showWinOverlay();
        }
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
    nextBtn.textContent = "Next Pattern";
    transitionTo(GAME_STATE.LEVEL_COMPLETE);
  }

  function showVictoryOverlay() {
    let total = 0;
    bestBobbins.forEach(v => { total += v; });
    const maxTotal = LEVELS.reduce((acc, lvl) => acc + lvl.bobbins.length, 0);
    victoryMetaEl.textContent = `Completed all ${LEVELS.length} patterns · ${total}/${maxTotal} golden bobbins earned.`;
    victoryBobbinsEl.innerHTML = "";
    for (let i = 0; i < Math.min(6, solvedLevels.size); i++) {
      const span = document.createElement("span");
      span.className = "overlay-bobbin-dot earned";
      span.textContent = "✦";
      victoryBobbinsEl.appendChild(span);
    }
    transitionTo(GAME_STATE.VICTORY);
  }

  function showGameOverOverlay() {
    gameoverMetaEl.textContent = `Out of shuttles on Level ${levelIndex + 1} (${LEVELS[levelIndex].name}).`;
    transitionTo(GAME_STATE.GAME_OVER);
  }

  // Rendering
  function drawBackground() {
    const grad = ctx.createRadialGradient(WORLD_W * 0.2, WORLD_H * 0.12, 40, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.8);
    grad.addColorStop(0, "#fcf8f0");
    grad.addColorStop(0.55, "#f4ecde");
    grad.addColorStop(1, "#e8dcc7");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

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

    ctx.strokeStyle = "rgba(138, 98, 32, 0.42)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(20, 20, WORLD_W - 40, WORLD_H - 40);
    ctx.setLineDash([]);
    ctx.restore();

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

        ctx.fillStyle = `rgba(184, 74, 57, ${(alpha * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x + nx * len * 0.6, y + ny * len * 0.6, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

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
      const hovered = gameState === GAME_STATE.PLAYING && idx === hoverQuadIndex;
      ctx.save();
      ctx.translate(q.x, q.y);

      if (hovered || q.pulse > 0) {
        ctx.strokeStyle = hovered ? "rgba(200, 150, 62, 0.72)" : `rgba(200, 150, 62, ${q.pulse * 0.6})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, QUAD_RADIUS + 8 + q.pulse * 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(q.visualAngle);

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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Center & scale logical 960x560 world cleanly inside the backing buffer
    const drawW = WORLD_W * viewScale * viewDpr;
    const drawH = WORLD_H * viewScale * viewDpr;
    const offsetX = (canvas.width - drawW) * 0.5;
    const offsetY = (canvas.height - drawH) * 0.5;
    ctx.setTransform(viewScale * viewDpr, 0, 0, viewScale * viewDpr, offsetX, offsetY);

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
    const cssScale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H);
    const offsetX = (rect.width - WORLD_W * cssScale) * 0.5;
    const offsetY = (rect.height - WORLD_H * cssScale) * 0.5;
    return {
      x: (evt.clientX - rect.left - offsetX) / cssScale,
      y: (evt.clientY - rect.top - offsetY) / cssScale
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

  // Canvas events
  canvas.addEventListener("pointermove", evt => {
    if (gameState !== GAME_STATE.PLAYING) {
      hoverQuadIndex = -1;
      canvas.style.cursor = "default";
      return;
    }
    const pt = getCanvasCoords(evt);
    hoverQuadIndex = findQuadAt(pt.x, pt.y);
    canvas.style.cursor = hoverQuadIndex >= 0 ? "pointer" : "default";
  });

  canvas.addEventListener("pointerleave", () => {
    hoverQuadIndex = -1;
  });

  canvas.addEventListener("click", evt => {
    if (gameState !== GAME_STATE.PLAYING) return;
    const pt = getCanvasCoords(evt);
    const idx = findQuadAt(pt.x, pt.y);
    if (idx >= 0) {
      if (evt.shiftKey) flipQuad(idx);
      else rotateQuad(idx);
    }
  });

  canvas.addEventListener("contextmenu", evt => {
    evt.preventDefault();
    if (gameState !== GAME_STATE.PLAYING) return;
    const pt = getCanvasCoords(evt);
    const idx = findQuadAt(pt.x, pt.y);
    if (idx >= 0) flipQuad(idx);
  });

  // Button wiring
  startPlayBtn.addEventListener("click", () => transitionTo(GAME_STATE.PLAYING));
  startLevelsBtn.addEventListener("click", () => openOverlay(GAME_STATE.LEVEL_SELECT));
  startInstructionsBtn.addEventListener("click", () => openOverlay(GAME_STATE.INSTRUCTIONS));

  levelBackBtn.addEventListener("click", () => transitionTo(returnState));
  instructionsBtn.addEventListener("click", () => openOverlay(GAME_STATE.INSTRUCTIONS));
  instructionsCloseBtn.addEventListener("click", () => transitionTo(returnState));

  pauseBtn.addEventListener("click", togglePause);
  resumeBtn.addEventListener("click", () => transitionTo(GAME_STATE.PLAYING));
  pauseRestartBtn.addEventListener("click", () => initLevel(levelIndex, GAME_STATE.PLAYING));
  pauseLevelsBtn.addEventListener("click", () => openOverlay(GAME_STATE.LEVEL_SELECT));
  pauseMenuBtn.addEventListener("click", () => transitionTo(GAME_STATE.MENU));

  launchBtn.addEventListener("click", launchShuttle);
  restartBtn.addEventListener("click", () => initLevel(levelIndex, GAME_STATE.PLAYING));
  levelsOpenBtn.addEventListener("click", () => openOverlay(GAME_STATE.LEVEL_SELECT));

  replayBtn.addEventListener("click", () => initLevel(levelIndex, GAME_STATE.PLAYING));
  nextBtn.addEventListener("click", () => initLevel(levelIndex + 1, GAME_STATE.PLAYING));

  victoryLevelsBtn.addEventListener("click", () => openOverlay(GAME_STATE.LEVEL_SELECT));
  victoryMenuBtn.addEventListener("click", () => transitionTo(GAME_STATE.MENU));

  gameoverMenuBtn.addEventListener("click", () => transitionTo(GAME_STATE.MENU));
  gameoverRetryBtn.addEventListener("click", () => initLevel(levelIndex, GAME_STATE.PLAYING));

  soundBtn.addEventListener("click", () => {
    audio.muted = !audio.muted;
    updateUI();
  });

  window.addEventListener("keydown", evt => {
    if (evt.code === "Space") {
      evt.preventDefault();
      launchShuttle();
    } else if (evt.key === "r" || evt.key === "R") {
      if (
        gameState === GAME_STATE.PLAYING ||
        gameState === GAME_STATE.PAUSED ||
        gameState === GAME_STATE.LEVEL_COMPLETE ||
        gameState === GAME_STATE.GAME_OVER
      ) {
        initLevel(levelIndex, GAME_STATE.PLAYING);
      }
    } else if (evt.key === "p" || evt.key === "P" || evt.key === "Escape") {
      if (gameState === GAME_STATE.INSTRUCTIONS || gameState === GAME_STATE.LEVEL_SELECT) {
        transitionTo(returnState);
      } else {
        togglePause();
      }
    } else if (evt.key === "m" || evt.key === "M") {
      audio.muted = !audio.muted;
      updateUI();
    } else if (evt.key === "?") {
      openOverlay(GAME_STATE.INSTRUCTIONS);
    } else if ((evt.key === "f" || evt.key === "F") && gameState === GAME_STATE.PLAYING && hoverQuadIndex >= 0) {
      flipQuad(hoverQuadIndex);
    }
  });

  // Main fixed-timestep loop with duplicate-loop prevention
  let last = 0;
  let acc = 0;

  function loop(now) {
    if (!loopRunning) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    acc += dt;
    while (acc >= DT_FIXED) {
      update(DT_FIXED);
      acc -= DT_FIXED;
    }
    render();
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (loopRunning) return;
    loopRunning = true;
    last = performance.now();
    acc = 0;
    rafId = requestAnimationFrame(loop);
  }

  resizeCanvas();
  initLevel(0, GAME_STATE.MENU);
  startLoop();
})();
