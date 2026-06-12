// ─── Pixel Cat Companion — renderer logic ────────────────────────────────────

// Polyfill roundRect for Canvas 2D (Electron 29 has it, but guard anyway)
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    const R = Math.min(r, w/2, h/2);
    this.moveTo(x+R, y);
    this.lineTo(x+w-R, y); this.arcTo(x+w, y, x+w, y+R, R);
    this.lineTo(x+w, y+h-R); this.arcTo(x+w, y+h, x+w-R, y+h, R);
    this.lineTo(x+R, y+h); this.arcTo(x, y+h, x, y+h-R, R);
    this.lineTo(x, y+R); this.arcTo(x, y, x+R, y, R);
    this.closePath();
  };
}

const canvas = document.getElementById('catCanvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ─── Settings ────────────────────────────────────────────────────────────────
let settings = {
  catColor: '#f4a261',
  patternColor: '#e76f51',
  patternType: 'stripes',
  eyeColor: '#2ecc71',
  catName: '',
  userName: '',
  bodyType: 'normal',
  personality: 'playful',
  pomodoroWork: 25,
  pomodoroBreak: 5,
  stretchInterval: 45,
  stretchEnabled: true,
  pinnedMessage: '',
  sensitivity: 1.0,
  soundEnabled: true,
};

// ─── State machine ────────────────────────────────────────────────────────────
const STATE = {
  IDLE: 'idle',
  WALK: 'walk',
  WALK_TO: 'walk_to',   // walking toward a desktop icon
  KNEAD: 'knead',
  OVERHEAT: 'overheat',
  HAPPY: 'happy',
  HUNT: 'hunt',
  STRETCH: 'stretch',
  SLEEP: 'sleep',
  THINK: 'think',
  DRAG: 'drag',
  PAPER: 'paper',
};

let state = STATE.IDLE;
let prevState = STATE.IDLE;
let stateTimer = 0;

// ─── Animation ────────────────────────────────────────────────────────────────
let frame = 0;
let tick = 0;
let blinkTimer = 0;
let isBlinking = false;

// ─── Mouse & drag ─────────────────────────────────────────────────────────────
let mouseX = 160, mouseY = 160;
let mouseSpeed = 0;
let isDragging = false;
let dragStartX = 0, dragStartY = 0;
let dragOffsetX = 0, dragOffsetY = 0;
let dragVelX = 0, dragVelY = 0;
let wobble = 0;
let wobbleVel = 0;
let stretchX = 1, stretchY = 1;

// ─── Cat position (center of cat in canvas coords) ───────────────────────────
let catX = 175, catY = 225;
const CAT_RADIUS = 100; // hit-test radius for scale-6 cat

// ─── Particles ────────────────────────────────────────────────────────────────
let particles = [];

// ─── Keyboard state ───────────────────────────────────────────────────────────
let keyCount = 0;
let keyRate = 0; // keys/sec
let keyRateTimer = null;
let lastKeyTime = 0;

// ─── Pomodoro ─────────────────────────────────────────────────────────────────
let pomodoroActive = false;
let pomodoroSeconds = 0;
let pomodoroIsWork = true;
let pomodoroInterval = null;
const timerDisplay = document.getElementById('timerDisplay');

// ─── Speech bubble ────────────────────────────────────────────────────────────
const speechBubble = document.getElementById('speechBubble');
let speechTimer = null;

// ─── Pinned message ───────────────────────────────────────────────────────────
const pinnedMsg = document.getElementById('pinnedMsg');

// ─── Stretch reminder ─────────────────────────────────────────────────────────
let stretchReminderTimer = null;

// ─── Paper roll ───────────────────────────────────────────────────────────────
let paperRoll = 0;
let paperRollTimer = null;

// ─── Desktop icon walking ─────────────────────────────────────────────────────
let desktopIcons = [];          // [{name, x, y, kind}] in screen coords
let walkTarget = null;          // {screenX, screenY, name, kind}
let windowScreenX = 0;          // current window screen position
let windowScreenY = 0;
let facingRight = true;         // which direction cat faces while walking
let walkStepTimer = 0;          // frames since last step sound / dust puff
let sniffTimer = 0;             // frames spent sniffing at destination
let lastIconFetch = 0;          // timestamp of last AppleScript call

const WALK_SPEED = 3;           // px per frame the window moves
const WALK_ARRIVAL_DIST = 30;   // px from icon centre to stop
const SNIFF_DURATION = 120;     // frames to sniff before moving on (2 sec @ 60fps)
const ICON_FETCH_INTERVAL = 15000; // re-fetch icons every 15 s

async function fetchDesktopIcons() {
  try {
    const icons = await window.catAPI.getDesktopIcons();
    if (icons && icons.length) desktopIcons = icons;
  } catch (e) { /* AppleScript unavailable */ }
  lastIconFetch = Date.now();
}

async function pickNextIcon() {
  if (Date.now() - lastIconFetch > ICON_FETCH_INTERVAL) await fetchDesktopIcons();
  if (!desktopIcons.length) return;

  // Pick a random icon, prefer folders/apps but also wander to files
  const candidates = desktopIcons.filter(ic => {
    if (!walkTarget) return true;
    return ic.name !== walkTarget.name; // don't revisit same icon twice in a row
  });
  const pool = candidates.length ? candidates : desktopIcons;
  const ic = pool[Math.floor(Math.random() * pool.length)];

  const [wx, wy] = await window.catAPI.getWindowScreenPos();
  windowScreenX = wx;
  windowScreenY = wy;

  walkTarget = {
    screenX: ic.x,
    screenY: ic.y,
    name: ic.name,
    kind: ic.kind || '',
  };

  setState(STATE.WALK_TO, 0); // 0 = manual exit when arrived
  const isFolder = walkTarget.kind.toLowerCase().includes('folder');
  const isApp    = walkTarget.kind.toLowerCase().includes('application') || walkTarget.name.endsWith('.app');
  const verb = isFolder ? 'explores' : isApp ? 'launches' : 'inspects';
  showSpeech(`Going to ${walkTarget.name}… 🐾`, 2500);
}

// Called every render frame while in WALK_TO state
function stepTowardTarget() {
  if (!walkTarget) { setState(STATE.IDLE); return; }

  // Distance from window centre to icon
  const catScreenX = windowScreenX + catX;
  const catScreenY = windowScreenY + catY;
  const dx = walkTarget.screenX - catScreenX;
  const dy = walkTarget.screenY - catScreenY;
  const dist = Math.sqrt(dx * dx + dy * dy);

  facingRight = dx > 0;

  if (dist <= WALK_ARRIVAL_DIST) {
    // Arrived — sniff for a bit then move on
    sniffTimer++;
    if (sniffTimer === 1) {
      // First frame of arrival
      const isFolder = walkTarget.kind.toLowerCase().includes('folder');
      const isApp    = walkTarget.name.endsWith('.app') || walkTarget.kind.toLowerCase().includes('application');
      const reactions = isFolder
        ? [`📁 Ooh a folder!`, `What's in here? 👀`, `*sniff sniff* 📁`]
        : isApp
        ? [`Ooh an app! 🖥️`, `*paws at ${walkTarget.name}* 🐾`]
        : [`*sniff* What is this? 🐱`, `Interesting file… 👃`, `📄 ${walkTarget.name}`];
      showSpeech(reactions[Math.floor(Math.random() * reactions.length)], 3000);
      for (let i = 0; i < 3; i++) {
        setTimeout(() => spawnParticle(catX + (Math.random()-0.5)*20, catY - 30, 'star'), i * 200);
      }
    }
    if (sniffTimer >= SNIFF_DURATION) {
      sniffTimer = 0;
      walkTarget = null;
      setState(STATE.IDLE);
      // Schedule another walk after a random idle pause
      setTimeout(pickNextIcon, 4000 + Math.random() * 8000);
    }
    return;
  }

  sniffTimer = 0;

  // Move window toward target
  const speed = Math.min(WALK_SPEED, dist);
  const nx = windowScreenX + (dx / dist) * speed;
  const ny = windowScreenY + (dy / dist) * speed;
  windowScreenX = nx;
  windowScreenY = ny;
  window.catAPI.setWindowScreenPos(Math.round(nx), Math.round(ny));

  // Dust puff every 40 frames
  walkStepTimer++;
  if (walkStepTimer % 40 === 0) {
    spawnParticle(catX + (facingRight ? -20 : 20), catY + 30, 'dust');
  }
}

// ─── Audio — synthetic meow via Web Audio API ─────────────────────────────────
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playMeow(style = 'normal') {
  if (!settings.soundEnabled) return;
  try {
    const ac = getAudioCtx();
    const now = ac.currentTime;

    // Main oscillator — cat vocal formant (~600–1100 Hz sweep)
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const filter = ac.createBiquadFilter();

    osc.type = 'sawtooth';
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 4;

    // Frequency envelope: meow pitch curve
    const pitchStart = style === 'long' ? 500 : style === 'chirp' ? 900 : 620;
    const pitchPeak  = style === 'long' ? 1100 : style === 'chirp' ? 1400 : 950;
    const pitchEnd   = style === 'long' ? 400 : style === 'chirp' ? 700 : 550;
    const dur        = style === 'long' ? 0.9 : style === 'chirp' ? 0.18 : 0.45;

    osc.frequency.setValueAtTime(pitchStart, now);
    osc.frequency.linearRampToValueAtTime(pitchPeak, now + dur * 0.4);
    osc.frequency.linearRampToValueAtTime(pitchEnd, now + dur);

    // Volume envelope
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    gain.gain.linearRampToValueAtTime(0.15, now + dur * 0.6);
    gain.gain.linearRampToValueAtTime(0, now + dur);

    // Second harmonic for richness
    const osc2 = ac.createOscillator();
    const gain2 = ac.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(pitchStart * 2, now);
    osc2.frequency.linearRampToValueAtTime(pitchPeak * 2, now + dur * 0.4);
    osc2.frequency.linearRampToValueAtTime(pitchEnd * 2, now + dur);
    gain2.gain.setValueAtTime(0, now);
    gain2.gain.linearRampToValueAtTime(0.06, now + 0.04);
    gain2.gain.linearRampToValueAtTime(0, now + dur);

    osc.connect(filter); filter.connect(gain); gain.connect(ac.destination);
    osc2.connect(gain2); gain2.connect(ac.destination);

    osc.start(now); osc.stop(now + dur + 0.05);
    osc2.start(now); osc2.stop(now + dur + 0.05);
  } catch (e) { /* audio blocked is fine */ }
}

// ─── Idle meow timers ─────────────────────────────────────────────────────────
let lastInteractionTime = Date.now();
const MEOW_IDLE_MS   = 2 * 60 * 1000;  // every 2 min when idle → "Meowwww~"
const MEOW_LONELY_MS = 10 * 60 * 1000; // after 10 min no interaction → special lonely meow

let periodicMeowTimer = null;
let lonelyMeowFired   = false;

function resetInteraction() {
  lastInteractionTime = Date.now();
  lonelyMeowFired = false;
  schedulePeriodicMeow();
}

function schedulePeriodicMeow() {
  if (periodicMeowTimer) clearTimeout(periodicMeowTimer);
  periodicMeowTimer = setTimeout(() => {
    const idle = Date.now() - lastInteractionTime;
    if (idle >= MEOW_LONELY_MS && !lonelyMeowFired) {
      lonelyMeowFired = true;
      playMeow('long');
      const name = settings.userName ? ` ${settings.userName}` : '';
      showSpeech(`Meowwww…${name} are you still there? 🐾`, 5000);
      setState(STATE.HAPPY, 60);
    } else if (idle >= MEOW_IDLE_MS) {
      playMeow('normal');
      const msgs = ['Meowwww~ 🐱', 'Purrrr… 😸', 'Mrrrow! 🐾', '*chirp* 🐱', 'Nyaa~ ♪'];
      showSpeech(msgs[Math.floor(Math.random() * msgs.length)], 3000);
      setState(STATE.HAPPY, 40);
      spawnParticle(catX + (Math.random()-0.5)*30, catY - 50, 'note');
    }
    schedulePeriodicMeow();
  }, MEOW_IDLE_MS);
}

// start the periodic timer on load
schedulePeriodicMeow();

// ─── Colors derived from settings ────────────────────────────────────────────
function getColors() {
  return {
    body: settings.catColor,
    pattern: settings.patternColor,
    belly: lightenColor(settings.catColor, 40),
    shadow: darkenColor(settings.catColor, 25),
    eye: settings.eyeColor,
    pupil: '#1a1a2e',
    nose: '#ff6b8a',
    innerEar: '#ffb3c6',
    outline: '#2d2d2d',
    whisker: '#555',
    eyeWhite: '#ffffff',
  };
}

function lightenColor(hex, amt) {
  const r = Math.min(255, parseInt(hex.slice(1,3),16)+amt);
  const g = Math.min(255, parseInt(hex.slice(3,5),16)+amt);
  const b = Math.min(255, parseInt(hex.slice(5,7),16)+amt);
  return `rgb(${r},${g},${b})`;
}
function darkenColor(hex, amt) {
  const r = Math.max(0, parseInt(hex.slice(1,3),16)-amt);
  const g = Math.max(0, parseInt(hex.slice(3,5),16)-amt);
  const b = Math.max(0, parseInt(hex.slice(5,7),16)-amt);
  return `rgb(${r},${g},${b})`;
}

// ─── Retro pixel-art cat (reference-matched: orange tabby, square eyes, open O mouth) ──
function drawCat(cx, cy, scaleX, scaleY, colors, extraRot) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (state === STATE.WALK_TO && !facingRight) ctx.scale(-1, 1);
  ctx.scale(scaleX * stretchX, scaleY * stretchY);
  ctx.rotate((extraRot || 0) + wobble * 0.15);
  ctx.imageSmoothingEnabled = false;

  // ── Pixel art constants ────────────────────────────────────────────────────
  const P = 3; // canvas pixels per 1 pixel-art pixel (~90px cat)

  const bsx = settings.bodyType==='slim' ? 0.88 : settings.bodyType==='fluffy' ? 1.18 : 1;
  const bsy = settings.bodyType==='slim' ? 1.05 : settings.bodyType==='fluffy' ? 1.12 : 1;
  ctx.scale(bsx, bsy);

  const t = tick;
  // Integer breathing so pixel-art pixels never sub-pixel smear
  const breathe = Math.round(Math.sin(t * 0.03) * 0.7);
  const tailWag = Math.round(Math.sin(t * 0.05) * 1.2);

  // ── Pixel-art palette derived from user's chosen colour ───────────────────
  const hexR = parseInt(colors.body.slice(1,3), 16);
  const hexG = parseInt(colors.body.slice(3,5), 16);
  const hexB = parseInt(colors.body.slice(5,7), 16);
  function shade(f, add) {
    add = add||0;
    return `rgb(${Math.min(255,Math.max(0,Math.round(hexR*f+add)))},${Math.min(255,Math.max(0,Math.round(hexG*f+add)))},${Math.min(255,Math.max(0,Math.round(hexB*f+add)))})`;
  }
  const CA = shade(0.30);     // darkest shadow
  const CB = shade(0.50);     // dark
  const CC = shade(0.70);     // mid-dark stripe
  const CD = shade(0.88);     // medium
  const CE = colors.body;     // main colour
  const CF = shade(1, 30);    // light highlight
  const CW = '#FFFFFF';       // white border + eye dot
  const CK = '#0C0C0C';       // black — eyes, mouth, whiskers
  const CN = '#CC3355';       // nose pink
  const CP = '#E87888';       // inner-ear pink

  // ── State flags ───────────────────────────────────────────────────────────
  const isWalking  = state === STATE.WALK_TO;
  const isKneading = state === STATE.KNEAD || state === STATE.OVERHEAT;
  const isHappy    = state === STATE.HAPPY;
  const isSleep    = state === STATE.SLEEP;
  const isHunt     = state === STATE.HUNT;
  const wc = Math.round(Math.sin(t * 0.25));

  // ── Eye-tracking: highlight jumps by ±1 whole pixel ───────────────────────
  const eToCursorX = mouseX - cx;
  const eToCursorY = mouseY - cy;
  const eAng = Math.atan2(eToCursorY, eToCursorX);
  const eDist = Math.sqrt(eToCursorX**2 + eToCursorY**2);
  const eyeOX = eDist > 50 ? Math.sign(Math.round(Math.cos(eAng))) : 0;
  const eyeOY = eDist > 50 ? (Math.sin(eAng) > 0.4 ? 1 : Math.sin(eAng) < -0.4 ? -1 : 0) : 0;

  // ── Paw animation offsets ─────────────────────────────────────────────────
  const lpKO = isKneading ? (tick%20<10 ? 1 : 0) : 0;
  const rpKO = isKneading ? (tick%20<10 ? 0 : 1) : 0;
  const lpY  = 14 + breathe + lpKO + (isWalking ? wc : 0);
  const rpY  = 14 + breathe + rpKO - (isWalking ? wc : 0);
  const lpX  = -6 + (isWalking ? wc : 0);
  const rpX  =  2 - (isWalking ? wc : 0);

  // ── Pixel-grid rendering ──────────────────────────────────────────────────
  // p(gx, gy, w, h, col): fill a pixel-art block
  //   gy > 5  → gets full breathing bob (body)
  //   gy ≤ 5  → subtle bob (head stays relatively still)
  function p(gx, gy, w, h, col) {
    const bOff = gy > 5 ? breathe : Math.round(breathe * 0.2);
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(gx*P), Math.round((gy+bOff)*P), Math.round(w*P), Math.round(h*P));
  }
  // s(x1, x2, gy, h, col): horizontal span
  function s(x1, x2, gy, h, col) { p(x1, gy, x2-x1+1, h, col); }

  // Queued rendering: borders (white expanded) pass first, then colors
  const BQ = [], CQ = [];
  function q(x1, x2, gy, h, col) {
    BQ.push([x1, x2, gy, h]);
    CQ.push([x1, x2, gy, h, col]);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  PIXEL SPAN DEFINITIONS
  //  (0,0) = visual centre of cat.  −y = up.  Each unit = P canvas pixels.
  // ═══════════════════════════════════════════════════════════════════════

  // ── TAIL (right side, L-shaped pixel curl) ────────────────────────────────
  q(10,12,  4+tailWag, 1, CD);
  q(13,14,  4+tailWag, 1, CB);
  q(14,14,  5+tailWag, 1, CB);
  q(14,14,  6+tailWag, 1, CD);
  q(14,14,  7+tailWag, 1, CD);
  q(12,14,  8+tailWag, 1, CB);
  q(10,12,  9+tailWag, 1, CD);

  // ── BODY (pixel oval, 19 wide × 12 tall) ─────────────────────────────────
  q(-7,  7,  3, 1, CE);
  q(-8,  8,  4, 1, CE);
  q(-9,  9,  5, 1, CE);
  q(-9,  9,  6, 1, CE);
  q(-9,  9,  7, 1, CE);
  q(-9,  9,  8, 1, CE);
  q(-9,  9,  9, 1, CE);
  q(-9,  9, 10, 1, CE);
  q(-8,  8, 11, 1, CE);
  q(-7,  7, 12, 1, CE);
  q(-5,  5, 13, 1, CE); // paw-gap row

  // Tabby stripes (2 darker horizontal bands on body)
  q(-8,-4, 6, 1, CC);  q(3,7, 6, 1, CC);
  q(-8,-4, 9, 1, CC);  q(3,7, 9, 1, CC);

  // ── PAWS (short rectangles) ───────────────────────────────────────────────
  q(lpX, lpX+3, lpY,   1, CE);
  q(lpX+1,lpX+2,lpY+1, 1, CD);
  q(rpX, rpX+3, rpY,   1, CE);
  q(rpX+1,rpX+2,rpY+1, 1, CD);

  // ── HEAD (pixel oval, 15 wide × 13 tall, centre at (0, −4)) ──────────────
  q(-3, 3,-10, 1, CE);  //  7px — very top
  q(-5, 5, -9, 1, CE);  // 11px
  q(-6, 6, -8, 1, CE);  // 13px ← ears connect here
  q(-7, 7, -7, 1, CE);  // 15px
  q(-7, 7, -6, 1, CE);  // 15px ← eye rows begin
  q(-7, 7, -5, 1, CE);
  q(-7, 7, -4, 1, CE);
  q(-7, 7, -3, 1, CE);
  q(-7, 7, -2, 1, CE);  //      ← eye rows end
  q(-7, 7, -1, 1, CE);  // nose row
  q(-7, 7,  0, 1, CE);  // mouth row
  q(-6, 6,  1, 1, CE);  // chin
  q(-5, 5,  2, 1, CE);

  // Tabby forehead stripes (classic M mark)
  q(-1,1,-9,1,CC);
  q(-1,1,-7,1,CC);

  // ── EARS (4 px wide, 3 tall) ──────────────────────────────────────────────
  q(-9,-7,-12,3,CE); q(-8,-7,-12,2,CP); // left ear + pink inner
  q( 7, 9,-12,3,CE); q( 7, 8,-12,2,CP); // right ear + pink inner

  // ── EYES (white fill, yellow eyelid, black pupil) ────────────────────────
  const CY = '#FFD700';           // yellow eyelid
  const blinkEye  = isBlinking || isSleep;
  const happyEye  = isHappy || isKneading;

  if (!blinkEye && !happyEye) {
    // White eye fill (5×5)
    q(-6,-2,-6,5,CW); // left eye — white
    q( 2, 6,-6,5,CW); // right eye — white
    // Yellow eyelid — top 1 row of each eye
    q(-6,-2,-6,1,CY); // left eyelid
    q( 2, 6,-6,1,CY); // right eyelid
    // Black pupil — 2×2 centred, tracks mouse
    const lhx = Math.max(-6, Math.min(-3, -4 + eyeOX));
    const lhy = Math.max(-5, Math.min(-3, -4 + eyeOY));
    const rhx = Math.max( 2, Math.min( 5,  3 + eyeOX));
    const rhy = Math.max(-5, Math.min(-3, -4 + eyeOY));
    q(lhx,lhx+1,lhy,2,CK); // left pupil (2×2)
    q(rhx,rhx+1,rhy,2,CK); // right pupil
  } else if (blinkEye) {
    q(-6,-2,-4,1,CY); // closed left — yellow line
    q( 2, 6,-4,1,CY); // closed right — yellow line
  } else {
    // Happy ^^ eyes — two pixel-art arcs
    q(-6,-4,-6,1,CK); q(-5,-3,-7,1,CK); q(-4,-2,-6,1,CK);
    q( 2, 4,-6,1,CK); q( 3, 5,-7,1,CK); q( 4, 6,-6,1,CK);
  }

  // ── NOSE (single pixel) ───────────────────────────────────────────────────
  q(0,0,-1,1,CN);

  // ── MOUTH ("small three-pixel dark line") ─────────────────────────────────
  q(-1,1,0,1,CK);

  // ── WHISKERS ("three simple horizontal dark pixel lines each side") ────────
  const wt = isHunt ? Math.round(Math.sin(t*0.3)) : 0;
  // Left — 3 rows, 6px long, starting just outside face boundary
  q(-13+wt,-8+wt,-1,1,CK);
  q(-13+wt,-8+wt, 0,1,CK);
  q(-13+wt,-8+wt, 1,1,CK);
  // Right
  q(8-wt,13-wt,-1,1,CK);
  q(8-wt,13-wt, 0,1,CK);
  q(8-wt,13-wt, 1,1,CK);

  // ═══════════════════════════════════════════════════════════════════════
  //  RENDER — borders first (white), then pixel colours on top
  // ═══════════════════════════════════════════════════════════════════════
  for (const [x1, x2, gy, h] of BQ) {
    const bOff = gy > 5 ? breathe : Math.round(breathe * 0.2);
    ctx.fillStyle = CW;
    ctx.fillRect(
      Math.round((x1-1)*P),
      Math.round((gy-1+bOff)*P),
      Math.round((x2-x1+3)*P),
      Math.round((h+2)*P)
    );
  }
  for (const [x1, x2, gy, h, col] of CQ) {
    const bOff = gy > 5 ? breathe : Math.round(breathe * 0.2);
    ctx.fillStyle = col;
    ctx.fillRect(
      Math.round(x1*P),
      Math.round((gy+bOff)*P),
      Math.round((x2-x1+1)*P),
      Math.round(h*P)
    );
  }

  // ── State overlays (non-pixelated, drawn on top) ──────────────────────────
  if (state === STATE.OVERHEAT) {
    ctx.fillStyle = 'rgba(255,60,60,0.16)';
    ctx.fillRect(-9*P,-11*P,19*P,24*P);
  }
  if (state === STATE.THINK) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = CA; ctx.lineWidth = 1;
    [[11,-4,5],[14,-8,7],[17,-13,9]].forEach(([bx,by,br])=>{
      ctx.beginPath(); ctx.arc(bx*P,by*P,br,0,Math.PI*2); ctx.fill(); ctx.stroke();
    });
  }
  if (state === STATE.PAPER && paperRoll > 0) {
    const rl = Math.min(Math.round(paperRoll*0.4), 16);
    ctx.fillStyle = CW;
    ctx.fillRect(14*P,-4*P, rl*P, 2*P);
    ctx.fillStyle = CD;
    ctx.fillRect(14*P,-5*P, 3*P, 4*P);
  }

  ctx.restore();
}

// ─── Particles ────────────────────────────────────────────────────────────────
function spawnParticle(x, y, type) {
  particles.push({ x, y, vx: (Math.random()-0.5)*2, vy: -Math.random()*2-1, life: 1, type });
}
function updateParticles() {
  particles = particles.filter(p => p.life > 0);
  particles.forEach(p => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.05;
    p.life -= 0.02;
    ctx.globalAlpha = p.life;
    if (p.type === 'steam') {
      ctx.font = `${12 + (1-p.life)*6}px sans-serif`;
      ctx.fillStyle = '#aaa';
      ctx.fillText('💨', p.x, p.y);
    } else if (p.type === 'heart') {
      ctx.font = '14px sans-serif';
      ctx.fillText('❤️', p.x-7, p.y);
    } else if (p.type === 'star') {
      ctx.font = '12px sans-serif';
      ctx.fillText('✨', p.x-6, p.y);
    } else if (p.type === 'note') {
      ctx.font = '12px sans-serif';
      ctx.fillText('♪', p.x, p.y);
    } else if (p.type === 'zzz') {
      ctx.font = `${10 + (1-p.life)*4}px monospace`;
      ctx.fillStyle = `rgba(100,100,180,${p.life})`;
      ctx.fillText('z', p.x, p.y);
    } else if (p.type === 'dust') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, (1 - p.life) * 6 + 1, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(180,160,120,${p.life * 0.6})`;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

// ─── State transitions ────────────────────────────────────────────────────────
function setState(newState, duration) {
  if (newState === state) return;
  prevState = state;
  state = newState;
  stateTimer = duration || 0;
  frame = 0;
}

function updateState() {
  // WALK_TO is managed by stepTowardTarget, not a timer
  if (state === STATE.WALK_TO) {
    // User interaction interrupts the walk
    if (isDragging || keyRate > 3 || mouseSpeed > 600) {
      walkTarget = null;
      setState(STATE.IDLE);
      return;
    }
    stepTowardTarget();
    return;
  }

  if (stateTimer > 0) {
    stateTimer--;
    if (stateTimer === 0) setState(STATE.IDLE);
    return;
  }

  // Priority order
  if (isDragging) { setState(STATE.DRAG); return; }
  if (keyRate > 12 * settings.sensitivity) { setState(STATE.OVERHEAT, 120); return; }
  if (keyRate > 3 * settings.sensitivity) { setState(STATE.KNEAD); return; }
  if (mouseSpeed > 600 * settings.sensitivity) { setState(STATE.HUNT, 60); return; }

  // Idle random behavior
  if (state === STATE.IDLE) {
    const r = Math.random();
    if (tick % 300 === 0) {
      if (r < 0.15) setState(STATE.SLEEP, 200);
      else if (r < 0.25) setState(STATE.THINK, 150);
      else if (r < 0.35) setState(STATE.HAPPY, 80);
    }
  }

  // Revert knead/hunt to idle when inputs stop
  if ((state === STATE.KNEAD) && keyRate < 1) setState(STATE.IDLE);
}

// ─── Main render loop ─────────────────────────────────────────────────────────
function render() {
  ctx.clearRect(0, 0, 350, 350);

  tick++;
  frame = Math.floor(tick / 8);

  // Blink logic
  blinkTimer--;
  if (blinkTimer <= 0) {
    isBlinking = !isBlinking;
    blinkTimer = isBlinking ? 4 : (100 + Math.random() * 200);
  }

  // Wobble decay
  wobble *= 0.85;
  wobbleVel *= 0.85;
  wobble += wobbleVel;
  if (Math.abs(wobble) < 0.001) wobble = 0;

  // Stretch return
  stretchX += (1 - stretchX) * 0.15;
  stretchY += (1 - stretchY) * 0.15;

  updateState();

  // Determine scale per state
  let catScaleX = 1, catScaleY = 1;
  if (state === STATE.STRETCH) {
    const t2 = (stateTimer > 75) ? (150 - stateTimer) / 75 : stateTimer / 75;
    catScaleX = 1 + Math.sin(t2 * Math.PI) * 0.5;
    catScaleY = 1 - Math.sin(t2 * Math.PI) * 0.2;
  }
  if (state === STATE.HAPPY) {
    catScaleY = 1 + Math.sin(tick * 0.25) * 0.08;
  }
  if (state === STATE.SLEEP) {
    catScaleX = 0.95;
    catScaleY = 0.9;
    if (tick % 80 === 0) spawnParticle(catX + 20, catY - 30, 'zzz');
  }
  if (state === STATE.OVERHEAT) {
    if (tick % 12 === 0) spawnParticle(catX + (Math.random()-0.5)*20, catY - 35, 'steam');
  }
  if (state === STATE.HAPPY && tick % 20 === 0) {
    spawnParticle(catX + (Math.random()-0.5)*30, catY - 40, 'heart');
  }
  if (state === STATE.WALK_TO) {
    catScaleY = 1 + Math.abs(Math.sin(tick * 0.25)) * 0.05; // gentle bob
  }

  // Draw cat
  const colors = getColors();
  // Overheat tints the body color red
  if (state === STATE.OVERHEAT) {
    colors.body = blendColors(settings.catColor, '#ff4444', 0.4);
  }

  drawCat(catX, catY, catScaleX, catScaleY, colors, 0);
  updateParticles();

  // Update timer display position
  timerDisplay.style.top = `${catY - 80}px`;
  timerDisplay.style.left = `${catX}px`;
  timerDisplay.style.transform = 'translateX(-50%)';

  // Speech bubble position
  speechBubble.style.left = `${catX - 80}px`;
  speechBubble.style.top = `${catY - 100 - speechBubble.offsetHeight}px`;

  requestAnimationFrame(render);
}

// ─── Color blend helper ───────────────────────────────────────────────────────
function blendColors(hex1, hex2, t) {
  const r1=parseInt(hex1.slice(1,3),16), g1=parseInt(hex1.slice(3,5),16), b1=parseInt(hex1.slice(5,7),16);
  const r2=parseInt(hex2.slice(1,3),16), g2=parseInt(hex2.slice(3,5),16), b2=parseInt(hex2.slice(5,7),16);
  return `rgb(${Math.round(r1+(r2-r1)*t)},${Math.round(g1+(g2-g1)*t)},${Math.round(b1+(b2-b1)*t)})`;
}

// ─── Speech bubble helper ─────────────────────────────────────────────────────
function showSpeech(text, duration) {
  speechBubble.textContent = text;
  speechBubble.classList.add('visible');
  if (speechTimer) clearTimeout(speechTimer);
  speechTimer = setTimeout(() => speechBubble.classList.remove('visible'), duration || 4000);
}

// ─── Mouse interaction ────────────────────────────────────────────────────────
const appDiv = document.getElementById('app');

canvas.addEventListener('mousemove', (e) => {
  const dx = e.clientX - catX;
  const dy = e.clientY - catY;
  const dist = Math.sqrt(dx*dx + dy*dy);
  // Never go click-through while the colour popup is open
  if (!colorPopup.classList.contains('visible')) {
    window.catAPI.setIgnoreMouse(dist > CAT_RADIUS);
  }

  // Pet detection: cursor near head
  if (dist < CAT_RADIUS * 0.7 && !isDragging) {
    if (Math.random() < 0.01) {
      setState(STATE.HAPPY, 60);
      spawnParticle(catX + (Math.random()-0.5)*20, catY - 40, 'heart');
      playMeow('chirp');
      resetInteraction();
    }
  }
});

canvas.addEventListener('mouseleave', () => {
  if (!colorPopup.classList.contains('visible')) {
    window.catAPI.setIgnoreMouse(true);
  }
});

// Drag
let pointerDown = false;
let pointerDownX = 0, pointerDownY = 0;
let lastDragX = 0, lastDragY = 0;
let shakeHistory = [];

canvas.addEventListener('mousedown', (e) => {
  const dx = e.clientX - catX;
  const dy = e.clientY - catY;
  if (Math.sqrt(dx*dx+dy*dy) > CAT_RADIUS) return;

  resetInteraction();
  pointerDown = true;
  pointerDownX = e.clientX;
  pointerDownY = e.clientY;
  lastDragX = catX;
  lastDragY = catY;
  dragOffsetX = e.clientX - catX;
  dragOffsetY = e.clientY - catY;
  shakeHistory = [];
  canvas.classList.add('dragging');
  e.preventDefault();
});

window.addEventListener('mousemove', (e) => {
  if (!pointerDown) return;
  const nx = e.clientX - dragOffsetX;
  const ny = e.clientY - dragOffsetY;

  dragVelX = nx - catX;
  dragVelY = ny - catY;
  shakeHistory.push({ x: nx, y: ny, t: Date.now() });
  if (shakeHistory.length > 10) shakeHistory.shift();

  // Mochi stretch: scale based on drag vector magnitude
  const dist = Math.sqrt(dragVelX**2 + dragVelY**2);
  const stretch = Math.min(dist / 30, 0.6);
  const angle = Math.atan2(dragVelY, dragVelX);
  stretchX = 1 + Math.abs(Math.cos(angle)) * stretch;
  stretchY = 1 + Math.abs(Math.sin(angle)) * stretch * 0.7;

  catX = nx;
  catY = ny;
  isDragging = true;

  // Move the actual Electron window
  window.catAPI.moveWindow(dragVelX, dragVelY);
  catX = 160; // snap back to canvas center after window move
  catY = 200;
});

window.addEventListener('mouseup', () => {
  if (!pointerDown) return;
  pointerDown = false;
  isDragging = false;
  canvas.classList.remove('dragging');

  // Shake detection
  if (shakeHistory.length >= 4) {
    let dirChanges = 0;
    for (let i = 2; i < shakeHistory.length; i++) {
      const d1 = shakeHistory[i-1].x - shakeHistory[i-2].x;
      const d2 = shakeHistory[i].x - shakeHistory[i-1].x;
      if (d1 * d2 < 0) dirChanges++;
    }
    if (dirChanges >= 2) {
      wobble = 8;
      wobbleVel = -4;
      setState(STATE.HAPPY, 40);
      showSpeech('Mreow~! 😸');
    }
  }

  setState(STATE.IDLE);
});

// ─── Double-click → quick colour popup ───────────────────────────────────────
const colorPopup = document.getElementById('colorPopup');
const cpFur      = document.getElementById('cpFur');
const cpPattern  = document.getElementById('cpPattern');
const cpEyes     = document.getElementById('cpEyes');

function openColorPopup(ex, ey) {
  // Sync pickers to current settings
  cpFur.value     = settings.catColor;
  cpPattern.value = settings.patternColor;
  cpEyes.value    = settings.eyeColor;

  // Position popup above the cat, clamped inside the 320px canvas
  const pw = 200, ph = 140;
  let px = ex - pw / 2;
  let py = ey - ph - 10;
  px = Math.max(4, Math.min(350 - pw - 4, px));
  py = Math.max(4, py);

  colorPopup.style.left = `${px}px`;
  colorPopup.style.top  = `${py}px`;
  colorPopup.classList.add('visible');
  window.catAPI.setIgnoreMouse(false); // keep mouse events active while popup open
}

canvas.addEventListener('dblclick', (e) => {
  const dx = e.clientX - catX;
  const dy = e.clientY - catY;
  if (Math.sqrt(dx*dx + dy*dy) > CAT_RADIUS) return;
  e.preventDefault();
  openColorPopup(e.clientX, e.clientY);
  playMeow('chirp');
  setState(STATE.HAPPY, 30);
});

function closeColorPopup() {
  colorPopup.classList.remove('visible');
  window.catAPI.setIgnoreMouse(true); // restore click-through after closing
}

document.getElementById('cpClose').addEventListener('click', closeColorPopup);

document.getElementById('cpSave').addEventListener('click', () => {
  const updated = {
    catColor:     cpFur.value,
    patternColor: cpPattern.value,
    eyeColor:     cpEyes.value,
  };
  settings = { ...settings, ...updated };
  window.catAPI.saveSettings(updated);
  closeColorPopup();
  setState(STATE.HAPPY, 50);
  playMeow('chirp');
  showSpeech('Ooh, new look! 😻', 2500);
});

// Live preview while picking (update settings in real-time)
[cpFur, cpPattern, cpEyes].forEach(el => {
  el.addEventListener('input', () => {
    settings.catColor     = cpFur.value;
    settings.patternColor = cpPattern.value;
    settings.eyeColor     = cpEyes.value;
  });
});

// Close popup when clicking elsewhere (but not on the popup itself)
window.addEventListener('mousedown', (e) => {
  if (colorPopup.classList.contains('visible') && !colorPopup.contains(e.target)) {
    closeColorPopup();
  }
});

// Right-click context menu
const ctxMenu = document.getElementById('ctxMenu');
canvas.addEventListener('contextmenu', (e) => {
  const dx = e.clientX - catX;
  const dy = e.clientY - catY;
  if (Math.sqrt(dx*dx+dy*dy) > CAT_RADIUS) return;
  e.preventDefault();
  ctxMenu.style.left = `${e.clientX}px`;
  ctxMenu.style.top = `${e.clientY - ctxMenu.offsetHeight}px`;
  ctxMenu.classList.add('visible');
});
window.addEventListener('mousedown', (e) => {
  if (!ctxMenu.contains(e.target)) ctxMenu.classList.remove('visible');
});

document.getElementById('ctxWander').addEventListener('click', () => {
  ctxMenu.classList.remove('visible');
  pickNextIcon();
});

document.getElementById('ctxStayHere').addEventListener('click', () => {
  ctxMenu.classList.remove('visible');
  walkTarget = null;
  setState(STATE.IDLE);
  showSpeech('Okay, staying put! 😸', 2000);
});

document.getElementById('ctxPomodoro').addEventListener('click', () => {
  ctxMenu.classList.remove('visible');
  togglePomodoro();
});
document.getElementById('ctxStretch').addEventListener('click', () => {
  ctxMenu.classList.remove('visible');
  triggerStretch();
});
document.getElementById('ctxSettings').addEventListener('click', () => {
  ctxMenu.classList.remove('visible');
  window.catAPI.openSettings();
});
document.getElementById('ctxQuit').addEventListener('click', () => {
  window.catAPI.quit();
});

// ─── Global mouse update from main process ─────────────────────────────────
window.catAPI.onMouseUpdate((data) => {
  mouseX = data.x;
  mouseY = data.y;
  mouseSpeed = data.speed;
});

// ─── Keyboard from main process ───────────────────────────────────────────────
window.catAPI.onKeyPress((data) => {
  resetInteraction();
  const now = Date.now();
  const dt = now - lastKeyTime;
  lastKeyTime = now;
  keyCount++;
  // Exponential moving average of key rate (keys/sec)
  keyRate = keyRate * 0.85 + (dt > 0 ? 1000 / dt : 0) * 0.15;
  if (keyRateTimer) clearTimeout(keyRateTimer);
  keyRateTimer = setTimeout(() => { keyRate = 0; }, 2000);
});

// ─── Pomodoro ─────────────────────────────────────────────────────────────────
function togglePomodoro() {
  if (pomodoroActive) {
    clearInterval(pomodoroInterval);
    pomodoroActive = false;
    timerDisplay.classList.remove('visible');
    showSpeech('Pomodoro stopped. Good work! 🐾');
    return;
  }
  pomodoroActive = true;
  pomodoroIsWork = true;
  pomodoroSeconds = settings.pomodoroWork * 60;
  timerDisplay.classList.add('visible');
  updateTimerDisplay();

  pomodoroInterval = setInterval(() => {
    pomodoroSeconds--;
    if (pomodoroSeconds <= 0) {
      if (pomodoroIsWork) {
        pomodoroIsWork = false;
        pomodoroSeconds = settings.pomodoroBreak * 60;
        const name = settings.userName ? `, ${settings.userName}` : '';
        showSpeech(`Break time${name}! Time to rest! 🌸`, 6000);
        setState(STATE.HAPPY, 80);
        for (let i = 0; i < 5; i++) {
          setTimeout(() => spawnParticle(catX + (Math.random()-0.5)*40, catY - 40, 'star'), i * 200);
        }
      } else {
        pomodoroIsWork = true;
        pomodoroSeconds = settings.pomodoroWork * 60;
        showSpeech("Let's get back to work! 🍅", 4000);
      }
    }
    updateTimerDisplay();
  }, 1000);
}

function updateTimerDisplay() {
  const m = Math.floor(pomodoroSeconds / 60);
  const s = pomodoroSeconds % 60;
  const label = pomodoroIsWork ? '🍅' : '☕';
  timerDisplay.textContent = `${label} ${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

// ─── Stretch reminder ─────────────────────────────────────────────────────────
function scheduleStretch() {
  if (stretchReminderTimer) clearTimeout(stretchReminderTimer);
  if (!settings.stretchEnabled) return;
  stretchReminderTimer = setTimeout(() => {
    triggerStretch();
    scheduleStretch();
  }, settings.stretchInterval * 60 * 1000);
}

function triggerStretch() {
  setState(STATE.STRETCH, 150);
  const name = settings.userName ? `, ${settings.userName}` : '';
  showSpeech(`Stretch time${name}! 🐾 Stand up & stretch!`, 6000);
  for (let i = 0; i < 3; i++) {
    setTimeout(() => spawnParticle(catX + (Math.random()-0.5)*30, catY - 50, 'star'), i * 300);
  }
}

// ─── Settings update ──────────────────────────────────────────────────────────
window.catAPI.onSettingsUpdate((s) => {
  settings = { ...settings, ...s };

  // Pinned message
  if (settings.pinnedMessage) {
    pinnedMsg.textContent = settings.pinnedMessage;
    pinnedMsg.classList.add('visible');
  } else {
    pinnedMsg.classList.remove('visible');
  }

  scheduleStretch();
});

// ─── Scroll detection via wheel event (for paper unroll) ──────────────────────
window.addEventListener('wheel', (e) => {
  paperRoll = Math.min(paperRoll + Math.abs(e.deltaY) * 0.3, 80);
  setState(STATE.PAPER);
  if (paperRollTimer) clearTimeout(paperRollTimer);
  paperRollTimer = setTimeout(() => {
    paperRoll = 0;
    setState(STATE.IDLE);
  }, 800);
}, { passive: true });

// ─── Boot ─────────────────────────────────────────────────────────────────────
// Welcome message
setTimeout(() => {
  const name = settings.userName ? ` ${settings.userName}!` : '!';
  showSpeech(`Nyaa~ Hello${name} 🐱`);
  setState(STATE.HAPPY, 100);
  playMeow('normal');
}, 1200);

// Fetch icons immediately then start wandering after 6 seconds
fetchDesktopIcons().then(() => {
  setTimeout(pickNextIcon, 6000);
});

requestAnimationFrame(render);
