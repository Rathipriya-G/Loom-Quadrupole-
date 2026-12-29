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
  const suppliedCountEl = document.getElementById("supplied-count");
  const chuteACountEl = document.getElementById("chute-a-count");
  const chuteBCountEl = document.getElementById("chute-b-count");
  const balanceStatusEl = document.getElementById("balance-status");
  const collisionCountEl = document.getElementById("collision-count");
  const objectiveProgressEl = document.getElementById("objective-progress");
  const turnCountEl = document.getElementById("turn-count");
  const instructionsBtn = document.getElementById("instructions-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const soundBtn = document.getElementById("sound-btn");
  const soundIcon = document.getElementById("sound-icon");
  const launchBtn = document.getElementById("launch-btn");
  const prevNodeBtn = document.getElementById("prev-node-btn");
  const rotateNodeBtn = document.getElementById("rotate-node-btn");
  const flipNodeBtn = document.getElementById("flip-node-btn");
  const nextNodeBtn = document.getElementById("next-node-btn");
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
      hint: "Beginner tip: Try flipping Node 1 or Node 2 (right-click, F, or ⇄ Flip) to balance OUT A and OUT B, then press Space!",
      emitter: { x: 96, y: 280, vx: 215, vy: 0 },
      goal: { x: 856, y: 280 },
      quads: [
        { x: 340, y: 265, angle: 0, polarity: 1, strength: 1.0 },
        { x: 610, y: 295, angle: Math.PI / 4, polarity: -1, strength: 1.0 }
      ],
      bobbins: [
        { x: 245, y: 280 },
        { x: 475, y: 270 },
        { x: 730, y: 280 }
      ],
      battens: [],
      pins: []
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
  let ions = [];
  let ionSpawnTimer = 0;
  const MAX_IONS = 14;
  const ION_SPAWN_INTERVAL = 0.85;
  const TUBE_INNER_RADIUS = 26;
  const CHUTE_TARGET_MIN = 3;
  const CHUTE_TARGET_MAX = 8;
  const MAX_IMBALANCE = 4;
  let chuteACount = 0;
  let chuteBCount = 0;
  let ionsSupplied = 0;
  let collisionCount = 0;
  let lastImbalanceAlert = 0;
  let routingFeedback = "";
  let routingFeedbackTimer = 0;
  let tubeTrunkPoints = [];
  let tubeBranchA = [];
  let tubeBranchB = [];
  let previewPoints = [];
  let hoverQuadIndex = -1;
  let selectedQuadIndex = 0;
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
      chuteACount = 0;
      chuteBCount = 0;
      ionsSupplied = 0;
      collisionCount = 0;
      lastImbalanceAlert = 0;
      routingFeedback = "";
      routingFeedbackTimer = 0;
      lives = INITIAL_LIVES;
      selectedQuadIndex = quads.length > 0 ? 0 : -1;
      particles = [];
      initIons();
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
    if (suppliedCountEl) suppliedCountEl.textContent = `${ionsSupplied}`;
    if (chuteACountEl) chuteACountEl.textContent = `${chuteACount} (${CHUTE_TARGET_MIN}-${CHUTE_TARGET_MAX})`;
    if (chuteBCountEl) chuteBCountEl.textContent = `${chuteBCount} (${CHUTE_TARGET_MIN}-${CHUTE_TARGET_MAX})`;
    if (collisionCountEl) collisionCountEl.textContent = `${collisionCount}`;
    if (objectiveProgressEl) {
      const routed = Math.min(CHUTE_TARGET_MIN * 2, chuteACount + chuteBCount);
      const pct = Math.min(100, Math.round(((routed / (CHUTE_TARGET_MIN * 2)) * 0.6 + (collected / Math.max(1, bobbins.length)) * 0.4) * 100));
      objectiveProgressEl.textContent = `${pct}%`;
    }
    if (balanceStatusEl) {
      const diff = Math.abs(chuteACount - chuteBCount);
      if (diff >= MAX_IMBALANCE) {
        balanceStatusEl.textContent = "Imbalanced!";
        balanceStatusEl.style.color = "#b84a39";
      } else if (diff >= 2) {
        balanceStatusEl.textContent = "Tilting";
        balanceStatusEl.style.color = "#8a6220";
      } else {
        balanceStatusEl.textContent = "Balanced";
        balanceStatusEl.style.color = "#4b6b4d";
      }
    }
    turnCountEl.textContent = `${turns}`;
    hintTextEl.textContent = routingFeedbackTimer > 0 && routingFeedback ? routingFeedback : lvl.hint;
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
      let lax = -k * lx * falloff;
      let lay = k * ly * falloff;

      // Bound per-node acceleration to prevent uncontrolled spikes
      const maxNodeAccel = 260;
      const nodeMag = Math.hypot(lax, lay);
      if (nodeMag > maxNodeAccel) {
        const clamp = maxNodeAccel / nodeMag;
        lax *= clamp;
        lay *= clamp;
      }

      const c2 = Math.cos(q.angle);
      const s2 = Math.sin(q.angle);
      ax += lax * c2 - lay * s2;
      ay += lax * s2 + lay * c2;
    }

    // Bound total combined acceleration from all quadrupole nodes
    const maxTotalAccel = 360;
    const totalMag = Math.hypot(ax, ay);
    if (totalMag > maxTotalAccel) {
      const clamp = maxTotalAccel / totalMag;
      ax *= clamp;
      ay *= clamp;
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

  function getSupplyEntrance() {
    if (!emitter) return { x: 42, y: WORLD_H * 0.5 };
    return {
      x: 34,
      y: Math.max(76, Math.min(WORLD_H - 76, emitter.y - 34))
    };
  }

  function createIon(indexSeed = 0) {
    const entrance = getSupplyEntrance();
    const isPositive = Math.random() < 0.5;
    const spreadY = (Math.random() - 0.5) * 14;
    const vx = 78 + Math.random() * 44;
    const vy = (Math.random() - 0.5) * 26;
    return {
      id: indexSeed,
      x: entrance.x + 8,
      y: entrance.y + spreadY,
      vx,
      vy,
      radius: 5.5 + Math.random() * 2,
      charge: isPositive ? 1 : -1,
      type: isPositive ? "positive" : "negative",
      active: true,
      alpha: 0,
      age: 0
    };
  }

  function sampleCubic(p0, p1, p2, p3, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
        y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
      });
    }
    return pts;
  }

  function buildTubeRoute() {
    if (!emitter || !goal) return;
    const ent = getSupplyEntrance();
    const junctionX = WORLD_W * 0.68;
    const junctionY = WORLD_H * 0.5;
    const altY = goal.y > WORLD_H * 0.5 ? 120 : WORLD_H - 120;

    // Connected winding trunk from supply entrance to the Y-junction
    tubeTrunkPoints = [
      ...sampleCubic(
        { x: ent.x, y: ent.y },
        { x: ent.x + 120, y: ent.y - 36 },
        { x: WORLD_W * 0.28, y: WORLD_H * 0.64 },
        { x: WORLD_W * 0.42, y: WORLD_H * 0.44 },
        18
      ),
      ...sampleCubic(
        { x: WORLD_W * 0.42, y: WORLD_H * 0.44 },
        { x: WORLD_W * 0.52, y: WORLD_H * 0.30 },
        { x: WORLD_W * 0.58, y: WORLD_H * 0.56 },
        { x: junctionX, y: junctionY },
        16
      ).slice(1)
    ];

    // Upper/Primary branch into OUT A (goal)
    tubeBranchA = sampleCubic(
      { x: junctionX, y: junctionY },
      { x: junctionX + 75, y: junctionY },
      { x: goal.x - 85, y: goal.y },
      { x: WORLD_W - 24, y: goal.y },
      18
    );

    // Secondary branch into OUT B
    tubeBranchB = sampleCubic(
      { x: junctionX, y: junctionY },
      { x: junctionX + 75, y: junctionY },
      { x: WORLD_W - 150, y: altY },
      { x: WORLD_W - 24, y: altY },
      18
    );
  }

  function nearestOnPolyline(pts, x, y) {
    let bestD2 = Infinity;
    let best = { x: pts[0].x, y: pts[0].y, tx: 1, ty: 0, dist: 0 };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abLen2 = abx * abx + aby * aby || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / abLen2));
      const cx = a.x + abx * t;
      const cy = a.y + aby * t;
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        const len = Math.sqrt(abLen2);
        best = { x: cx, y: cy, tx: abx / len, ty: aby / len, dist: Math.sqrt(d2) };
      }
    }
    return best;
  }

  function initIons() {
    buildTubeRoute();
    ions = [];
    ionSpawnTimer = 0.2;
    // Pre-seed a few drifting ions safely inside the winding tube
    for (let i = 0; i < 4; i++) {
      const ion = createIon(i);
      const pt = tubeTrunkPoints[Math.min(tubeTrunkPoints.length - 1, 2 + i * 7)];
      if (pt) {
        ion.x = pt.x;
        ion.y = pt.y + (Math.random() - 0.5) * 14;
      }
      ion.alpha = 1;
      ions.push(ion);
    }
  }

  function updateIons(dt) {
    if (gameState !== GAME_STATE.PLAYING || tubeTrunkPoints.length < 2) return;

    ionSpawnTimer -= dt;
    if (ionSpawnTimer <= 0) {
      ionSpawnTimer = ION_SPAWN_INTERVAL;
      const activeCount = ions.filter(ion => ion.active).length;
      if (activeCount < MAX_IONS) {
        const reusable = ions.find(ion => !ion.active);
        const fresh = createIon(ions.length);
        if (reusable) Object.assign(reusable, fresh);
        else ions.push(fresh);
        ionsSupplied++;
        updateUI();
      }
    }

    const junctionX = WORLD_W * 0.68;
    const ION_SUBSTEPS = 2;
    const subDt = dt / ION_SUBSTEPS;

    for (let step = 0; step < ION_SUBSTEPS; step++) {
      for (let i = 0; i < ions.length; i++) {
        const ion = ions[i];
        if (!ion.active) continue;

        ion.age += subDt;
        if (ion.age > 16) {
          ion.active = false;
          continue;
        }

        // Pick active tube section (trunk vs branches past junction)
        let nearest;
        if (ion.x < junctionX - 6) {
          nearest = nearestOnPolyline(tubeTrunkPoints, ion.x, ion.y);
        } else {
          const nA = nearestOnPolyline(tubeBranchA, ion.x, ion.y);
          const nB = nearestOnPolyline(tubeBranchB, ion.x, ion.y);
          nearest = nA.dist <= nB.dist ? nA : nB;
        }

        // Gentle forward flow guiding ions along the winding route
        ion.vx += nearest.tx * 75 * subDt;
        ion.vy += nearest.ty * 75 * subDt;

        // Quadrupole zone influence (bounded, opposite by charge)
        const { ax, ay } = quadrupoleAccel(ion.x, ion.y, quads);
        ion.vx += ax * ion.charge * 0.32 * subDt;
        ion.vy += ay * ion.charge * 0.32 * subDt;

        // Mild drag for smooth drift
        ion.vx *= 0.996;
        ion.vy *= 0.996;

        const spd = Math.hypot(ion.vx, ion.vy);
        const maxIonSpeed = 165;
        if (spd > maxIonSpeed) {
          ion.vx = (ion.vx / spd) * maxIonSpeed;
          ion.vy = (ion.vy / spd) * maxIonSpeed;
        }

        ion.x += ion.vx * subDt;
        ion.y += ion.vy * subDt;
        ion.alpha = Math.min(1, ion.alpha + subDt * 3);

        // Collision: solid wooden battens (circle vs AABB)
        for (let b = 0; b < battens.length; b++) {
          const r = battens[b];
          const cx = Math.max(r.x, Math.min(ion.x, r.x + r.w));
          const cy = Math.max(r.y, Math.min(ion.y, r.y + r.h));
          const dx = ion.x - cx;
          const dy = ion.y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist < ion.radius) {
            collisionCount++;
            const nx = dist > 0.0001 ? dx / dist : 0;
            const ny = dist > 0.0001 ? dy / dist : -1;
            const overlap = ion.radius - dist;
            ion.x += nx * overlap;
            ion.y += ny * overlap;
            const dot = ion.vx * nx + ion.vy * ny;
            if (dot < 0) {
              ion.vx -= 1.6 * dot * nx;
              ion.vy -= 1.6 * dot * ny;
            }
          }
        }

        // Collision: tangled warp threads / hazard pins
        let snagged = false;
        for (let p = 0; p < pins.length; p++) {
          const pin = pins[p];
          if (Math.hypot(ion.x - pin.x, ion.y - pin.y) < PIN_RADIUS + ion.radius) {
            collisionCount++;
            spawnBurst(ion.x, ion.y, "#b84a39", 6);
            ion.active = false;
            snagged = true;
            updateUI();
            break;
          }
        }
        if (snagged) continue;

        // Collision: winding tube boundary walls (hard containment)
        if (ion.x < junctionX - 6) {
          nearest = nearestOnPolyline(tubeTrunkPoints, ion.x, ion.y);
        } else {
          const nA = nearestOnPolyline(tubeBranchA, ion.x, ion.y);
          const nB = nearestOnPolyline(tubeBranchB, ion.x, ion.y);
          nearest = nA.dist <= nB.dist ? nA : nB;
        }

        const maxR = Math.max(4, TUBE_INNER_RADIUS - ion.radius);
        if (nearest.dist > maxR) {
          const dx = ion.x - nearest.x;
          const dy = ion.y - nearest.y;
          const nx = dx / nearest.dist;
          const ny = dy / nearest.dist;
          ion.x = nearest.x + nx * maxR;
          ion.y = nearest.y + ny * maxR;
          const dot = ion.vx * nx + ion.vy * ny;
          if (dot > 0) {
            ion.vx -= 1.55 * dot * nx;
            ion.vy -= 1.55 * dot * ny;
          }
        }

        // Cleanly exit and tally when reaching either output chute
        if (ion.x >= WORLD_W - 30) {
          const altY = goal.y > WORLD_H * 0.5 ? 120 : WORLD_H - 120;
          const distA = Math.abs(ion.y - goal.y);
          const distB = Math.abs(ion.y - altY);
          if (distA <= distB) {
            chuteACount++;
            spawnBurst(WORLD_W - 32, goal.y, "#e6be6c", 8);
          } else {
            chuteBCount++;
            spawnBurst(WORLD_W - 32, altY, "#356a91", 8);
          }

          const diff = Math.abs(chuteACount - chuteBCount);
          if (diff >= MAX_IMBALANCE && time - lastImbalanceAlert > 2.5) {
            lastImbalanceAlert = time;
            audio.snag();
            if (collected > 0) collected--;
          }
          ion.active = false;
          updateUI();
        }
      }

      // Soft ion-vs-ion separation so particles never stack or lock together
      for (let i = 0; i < ions.length; i++) {
        const a = ions[i];
        if (!a.active) continue;
        for (let j = i + 1; j < ions.length; j++) {
          const b = ions[j];
          if (!b.active) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius + 1;
          if (dist > 0.0001 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const push = (minDist - dist) * 0.5;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }
    }
  }

  function drawIons() {
    ctx.save();
    for (let i = 0; i < ions.length; i++) {
      const ion = ions[i];
      if (!ion.active) continue;
      const isPos = ion.charge > 0;
      ctx.globalAlpha = ion.alpha * 0.88;

      // Soft aura
      ctx.fillStyle = isPos ? "rgba(184, 74, 57, 0.20)" : "rgba(45, 90, 123, 0.20)";
      ctx.beginPath();
      ctx.arc(ion.x, ion.y, ion.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Ion core
      ctx.fillStyle = isPos ? "#c75542" : "#356a91";
      ctx.strokeStyle = "#fdf9f0";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(ion.x, ion.y, ion.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Polarity glyph
      ctx.fillStyle = "#fff8ee";
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isPos ? "+" : "−", ion.x, ion.y + 0.5);
    }
    ctx.restore();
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

    if (routingFeedbackTimer > 0) {
      routingFeedbackTimer = Math.max(0, routingFeedbackTimer - dt);
      if (routingFeedbackTimer === 0) updateUI();
    }

    updateIons(dt);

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
    // Sunlit tapestry-loft wall & skylight glow
    const grad = ctx.createRadialGradient(WORLD_W * 0.22, WORLD_H * 0.08, 40, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.85);
    grad.addColorStop(0, "#fdf9f0");
    grad.addColorStop(0.5, "#f2e7d5");
    grad.addColorStop(1, "#e2d1b6");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle loft ceiling timber beams
    ctx.save();
    ctx.fillStyle = "rgba(62, 44, 34, 0.07)";
    ctx.fillRect(0, 0, WORLD_W, 18);
    ctx.fillStyle = "rgba(62, 44, 34, 0.04)";
    for (let bx = 90; bx < WORLD_W; bx += 260) {
      ctx.fillRect(bx, 0, 18, 26);
    }
    ctx.restore();

    // Inner loom bed linen panel
    ctx.save();
    const bedGrad = ctx.createLinearGradient(20, 20, 20, WORLD_H - 20);
    bedGrad.addColorStop(0, "#faf4e8");
    bedGrad.addColorStop(0.5, "#f3eadb");
    bedGrad.addColorStop(1, "#ece0cc");
    ctx.fillStyle = bedGrad;
    roundRect(ctx, 20, 20, WORLD_W - 40, WORLD_H - 40, 10);
    ctx.fill();

    // Side walnut loom uprights
    const woodGrad = ctx.createLinearGradient(0, 0, 22, 0);
    woodGrad.addColorStop(0, "#5c4334");
    woodGrad.addColorStop(0.5, "#463125");
    woodGrad.addColorStop(1, "#2f2017");
    ctx.fillStyle = woodGrad;
    ctx.fillRect(10, 16, 12, WORLD_H - 32);
    ctx.fillRect(WORLD_W - 22, 16, 12, WORLD_H - 32);

    // Top & bottom horizontal loom rollers
    const rollerGradTop = ctx.createLinearGradient(0, 10, 0, 26);
    rollerGradTop.addColorStop(0, "#6e4f3a");
    rollerGradTop.addColorStop(0.5, "#4d3628");
    rollerGradTop.addColorStop(1, "#2f2017");
    ctx.fillStyle = rollerGradTop;
    roundRect(ctx, 10, 10, WORLD_W - 20, 16, 7);
    ctx.fill();
    roundRect(ctx, 10, WORLD_H - 26, WORLD_W - 20, 16, 7);
    ctx.fill();

    // Brass roller end-caps
    ctx.fillStyle = "#c8963e";
    [14, WORLD_W - 26].forEach(cx => {
      roundRect(ctx, cx, 9, 12, 18, 4);
      ctx.fill();
      roundRect(ctx, cx, WORLD_H - 27, 12, 18, 4);
      ctx.fill();
    });

    // Subtle woven weft lines
    ctx.strokeStyle = "rgba(112, 85, 62, 0.08)";
    ctx.lineWidth = 1;
    for (let y = 40; y < WORLD_H - 30; y += 28) {
      ctx.beginPath();
      ctx.moveTo(22, y);
      ctx.lineTo(WORLD_W - 22, y);
      ctx.stroke();
    }

    // Stitched brass inner border
    ctx.strokeStyle = "rgba(138, 98, 32, 0.36)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 6]);
    ctx.strokeRect(24, 28, WORLD_W - 48, WORLD_H - 56);
    ctx.setLineDash([]);
    ctx.restore();

    drawWarpThreads();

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

  function drawWarpThreads() {
    ctx.save();
    const spacing = 36;
    for (let x = 44; x < WORLD_W - 36; x += spacing) {
      const idx = Math.floor(x / spacing);
      if (idx % 6 === 0) ctx.strokeStyle = "rgba(184, 74, 57, 0.14)";
      else if (idx % 6 === 3) ctx.strokeStyle = "rgba(45, 90, 123, 0.13)";
      else ctx.strokeStyle = "rgba(112, 85, 62, 0.10)";
      ctx.lineWidth = idx % 3 === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x, WORLD_H - 26);
      ctx.stroke();
    }
    ctx.restore();
  }

  function tracePolyline(pts) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
  }

  function drawWindingTube() {
    if (tubeTrunkPoints.length < 2) return;
    const allPaths = [tubeTrunkPoints, tubeBranchA, tubeBranchB];

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft drop shadow beneath the entire winding tube
    ctx.lineWidth = TUBE_INNER_RADIUS * 2 + 18;
    ctx.strokeStyle = "rgba(43, 33, 26, 0.14)";
    allPaths.forEach(pts => {
      ctx.save();
      ctx.translate(0, 4);
      tracePolyline(pts);
      ctx.stroke();
      ctx.restore();
    });

    // Outer walnut-and-brass tube casing
    ctx.lineWidth = TUBE_INNER_RADIUS * 2 + 12;
    ctx.strokeStyle = "#8a6220";
    allPaths.forEach(pts => {
      tracePolyline(pts);
      ctx.stroke();
    });

    // Inner glass/linen bore (no gaps!)
    ctx.lineWidth = TUBE_INNER_RADIUS * 2;
    ctx.strokeStyle = "rgba(253, 249, 240, 0.68)";
    allPaths.forEach(pts => {
      tracePolyline(pts);
      ctx.stroke();
    });

    // Subtle centerline stitch
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = "rgba(138, 98, 32, 0.35)";
    allPaths.forEach(pts => {
      tracePolyline(pts);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Supply entrance brass collar
    const ent = getSupplyEntrance();
    ctx.fillStyle = "#5c4334";
    ctx.strokeStyle = "#e6be6c";
    ctx.lineWidth = 2;
    roundRect(ctx, ent.x - 10, ent.y - TUBE_INNER_RADIUS - 6, 14, (TUBE_INNER_RADIUS + 6) * 2, 5);
    ctx.fill();
    ctx.stroke();

    // Y-junction brass splitter ring
    const jPt = tubeTrunkPoints[tubeTrunkPoints.length - 1];
    if (jPt) {
      ctx.fillStyle = "rgba(230, 190, 108, 0.32)";
      ctx.strokeStyle = "#8a6220";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(jPt.x, jPt.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawOutputChutes() {
    if (!goal) return;
    const altY = goal.y > WORLD_H * 0.5 ? 120 : WORLD_H - 120;
    const chuteX = WORLD_W - 76;

    // Secondary (Return / Overflow) Chute — muted indigo-slate
    ctx.save();
    const secGrad = ctx.createLinearGradient(chuteX, altY - 22, WORLD_W - 22, altY + 22);
    secGrad.addColorStop(0, "#3b5f7a");
    secGrad.addColorStop(1, "#243b4d");
    ctx.fillStyle = secGrad;
    ctx.strokeStyle = "#c8963e";
    ctx.lineWidth = 2;
    roundRect(ctx, chuteX + 6, altY - 20, 50, 40, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f2e6d3";
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`OUT B · ${chuteBCount}`, chuteX + 31, altY + 3);

    // Primary Target Chute frame feeding into the golden EYE goal
    const priGrad = ctx.createLinearGradient(goal.x, goal.y - 26, WORLD_W - 22, goal.y + 26);
    priGrad.addColorStop(0, "#d9a441");
    priGrad.addColorStop(1, "#7d5518");
    ctx.fillStyle = priGrad;
    ctx.strokeStyle = "#3e2c22";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(goal.x + 8, goal.y - 22);
    ctx.lineTo(WORLD_W - 22, goal.y - 30);
    ctx.lineTo(WORLD_W - 22, goal.y + 30);
    ctx.lineTo(goal.x + 8, goal.y + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#2b1d0c";
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "right";
    ctx.fillText(`OUT A · ${chuteACount}`, WORLD_W - 28, goal.y + 3);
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
      const selected = gameState === GAME_STATE.PLAYING && idx === selectedQuadIndex;
      ctx.save();
      ctx.translate(q.x, q.y);

      if (selected) {
        const pulse = 1 + Math.sin(time * 4.2) * 0.04;
        ctx.strokeStyle = "#e6be6c";
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, (QUAD_RADIUS + 12) * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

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

      // Center brass rivet showing active alternating configuration (A / B)
      ctx.fillStyle = q.polarity > 0 ? "#c8963e" : "#2d5a7b";
      ctx.strokeStyle = "#5c4334";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fff8ee";
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(q.polarity > 0 ? "A" : "B", 0, 0.5);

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

    // Pointed wooden weaver's boat shuttle oriented along velocity
    ctx.save();
    const angle = Math.hypot(shuttle.vx, shuttle.vy) > 5 ? Math.atan2(shuttle.vy, shuttle.vx) : 0;
    ctx.translate(shuttle.x, shuttle.y);
    ctx.rotate(angle);
    ctx.shadowColor = "rgba(43, 33, 26, 0.34)";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;

    const bodyGrad = ctx.createLinearGradient(0, -10, 0, 10);
    bodyGrad.addColorStop(0, "#7c563a");
    bodyGrad.addColorStop(0.5, "#4b3222");
    bodyGrad.addColorStop(1, "#2f1e14");
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = "#e6be6c";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.quadraticCurveTo(6, -11, -18, 0);
    ctx.quadraticCurveTo(6, 11, 18, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass tips
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#e6be6c";
    ctx.beginPath();
    ctx.arc(15, 0, 2.2, 0, Math.PI * 2);
    ctx.arc(-15, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Coiled silk bobbin inside shuttle cavity
    ctx.fillStyle = "#b84a39";
    ctx.strokeStyle = "#fff2c6";
    ctx.lineWidth = 1.2;
    roundRect(ctx, -6, -4, 12, 8, 3);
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
    drawWindingTube();
    drawOutputChutes();
    drawIons();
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

  function previewGoalDist() {
    if (!previewPoints.length || !goal) return Infinity;
    let minD = Infinity;
    for (let i = 0; i < previewPoints.length; i++) {
      const d = Math.hypot(previewPoints[i].x - goal.x, previewPoints[i].y - goal.y);
      if (d < minD) minD = d;
    }
    return minD;
  }

  function showRoutingDeltaFeedback(beforeDist, afterDist) {
    if (!Number.isFinite(beforeDist) || !Number.isFinite(afterDist)) return;
    const delta = beforeDist - afterDist;
    if (delta > 6) {
      routingFeedback = "↑ Routing improved — shuttle aims closer to the Eye";
    } else if (delta < -6) {
      routingFeedback = "↓ Routing shifted away — try rotating or flipping back";
    } else {
      routingFeedback = "Field adjusted — preview updated";
    }
    routingFeedbackTimer = 2.6;
  }

  function rotateQuad(idx) {
    const q = quads[idx];
    if (!q) return;
    const before = previewGoalDist();
    q.angle += Math.PI / 4;
    q.pulse = 1;
    turns++;
    audio.clickRotate();
    computePreview();
    showRoutingDeltaFeedback(before, previewGoalDist());
    updateUI();
  }

  function flipQuad(idx) {
    const q = quads[idx];
    if (!q) return;
    const before = previewGoalDist();
    q.polarity *= -1;
    q.pulse = 1;
    turns++;
    audio.clickFlip();
    computePreview();
    showRoutingDeltaFeedback(before, previewGoalDist());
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
      selectedQuadIndex = idx;
      if (evt.shiftKey) flipQuad(idx);
      else rotateQuad(idx);
    }
  });

  canvas.addEventListener("contextmenu", evt => {
    evt.preventDefault();
    if (gameState !== GAME_STATE.PLAYING) return;
    const pt = getCanvasCoords(evt);
    const idx = findQuadAt(pt.x, pt.y);
    if (idx >= 0) {
      selectedQuadIndex = idx;
      flipQuad(idx);
    }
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

  function selectQuadDelta(delta) {
    if (quads.length === 0) return;
    selectedQuadIndex = (selectedQuadIndex + delta + quads.length) % quads.length;
    quads[selectedQuadIndex].pulse = 0.7;
  }

  launchBtn.addEventListener("click", launchShuttle);
  prevNodeBtn.addEventListener("click", () => {
    if (gameState === GAME_STATE.PLAYING) selectQuadDelta(-1);
  });
  nextNodeBtn.addEventListener("click", () => {
    if (gameState === GAME_STATE.PLAYING) selectQuadDelta(1);
  });
  rotateNodeBtn.addEventListener("click", () => {
    if (gameState === GAME_STATE.PLAYING && selectedQuadIndex >= 0) rotateQuad(selectedQuadIndex);
  });
  flipNodeBtn.addEventListener("click", () => {
    if (gameState === GAME_STATE.PLAYING && selectedQuadIndex >= 0) flipQuad(selectedQuadIndex);
  });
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
    const k = evt.key;
    if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(evt.code)) {
      evt.preventDefault();
    }
    if (evt.code === "Tab" && gameState === GAME_STATE.PLAYING) {
      evt.preventDefault();
      selectQuadDelta(evt.shiftKey ? -1 : 1);
      return;
    }

    if (evt.code === "Space") {
      launchShuttle();
    } else if (k === "r" || k === "R") {
      if (
        gameState === GAME_STATE.PLAYING ||
        gameState === GAME_STATE.PAUSED ||
        gameState === GAME_STATE.LEVEL_COMPLETE ||
        gameState === GAME_STATE.GAME_OVER
      ) {
        initLevel(levelIndex, GAME_STATE.PLAYING);
      }
    } else if (k === "p" || k === "P" || k === "Escape") {
      if (gameState === GAME_STATE.INSTRUCTIONS || gameState === GAME_STATE.LEVEL_SELECT) {
        transitionTo(returnState);
      } else {
        togglePause();
      }
    } else if (k === "m" || k === "M") {
      audio.muted = !audio.muted;
      updateUI();
    } else if (k === "?") {
      openOverlay(GAME_STATE.INSTRUCTIONS);
    } else if (gameState === GAME_STATE.PLAYING) {
      if (evt.code === "ArrowLeft") selectQuadDelta(-1);
      else if (evt.code === "ArrowRight") selectQuadDelta(1);
      else if (evt.code === "ArrowUp" || evt.code === "ArrowDown" || k === "q" || k === "Q") {
        const target = hoverQuadIndex >= 0 ? hoverQuadIndex : selectedQuadIndex;
        if (target >= 0) rotateQuad(target);
      } else if (k === "f" || k === "F" || k === "e" || k === "E") {
        const target = hoverQuadIndex >= 0 ? hoverQuadIndex : selectedQuadIndex;
        if (target >= 0) flipQuad(target);
      } else if (k >= "1" && k <= "9") {
        const idx = parseInt(k, 10) - 1;
        if (idx >= 0 && idx < quads.length) {
          selectedQuadIndex = idx;
          quads[idx].pulse = 0.8;
        }
      }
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
