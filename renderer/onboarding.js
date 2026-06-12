// ─── Onboarding logic ────────────────────────────────────────────────────────

// ─── State ────────────────────────────────────────────────────────────────────
const config = {
  userName:       '',
  catName:        '',
  catColor:       '#f4a261',
  patternColor:   '#c47a3a',
  patternType:    'stripes',
  bodyType:       'normal',   // slim | normal | fluffy
  eyeColor:       '#2ecc71',
  personality:    'playful',
  stretchEnabled: true,
  stretchInterval: 45,
  pomodoroEnabled: false,
  soundEnabled:   true,
};

const TOTAL_STEPS = 10; // 0-welcome … 9-finish
let currentStep = 0;
let previewTick = 0;
let confettiParticles = [];

// ─── DOM refs ────────────────────────────────────────────────────────────────
const steps    = document.querySelectorAll('.step');
const btnNext  = document.getElementById('btnNext');
const btnBack  = document.getElementById('btnBack');
const dots     = document.getElementById('progress');
const canvas   = document.getElementById('previewCanvas');
const ctx      = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
const confCanvas = document.getElementById('confetti');
const confCtx    = confCanvas.getContext('2d');
confCanvas.width  = 480;
confCanvas.height = 640;

// ─── Build progress dots ──────────────────────────────────────────────────────
for (let i = 0; i < TOTAL_STEPS; i++) {
  const d = document.createElement('div');
  d.className = 'dot' + (i === 0 ? ' active' : '');
  dots.appendChild(d);
}
function refreshDots() {
  document.querySelectorAll('.dot').forEach((d, i) => {
    d.className = 'dot' + (i < currentStep ? ' done' : i === currentStep ? ' active' : '');
  });
}

// ─── Fur colour presets ───────────────────────────────────────────────────────
const FUR_PRESETS = [
  '#f4a261','#e76f51','#e9c46a','#a8dadc',
  '#457b9d','#2d6a4f','#6d4c41','#90a4ae',
  '#f8bbd0','#ffffff','#212121','#795548',
];
const EYE_PRESETS = [
  '#2ecc71','#3498db','#e67e22','#f1c40f',
  '#9b59b6','#e74c3c','#1abc9c','#ecf0f1',
];

function buildSwatches(containerId, presets, key, customInputId) {
  const wrap = document.getElementById(containerId);
  presets.forEach(color => {
    const s = document.createElement('div');
    s.className = 'swatch' + (config[key] === color ? ' sel' : '');
    s.style.background = color;
    s.style.border = color === '#ffffff' ? '3px solid #ccc' : '3px solid transparent';
    s.addEventListener('click', () => {
      config[key] = color;
      document.getElementById(customInputId).value = color;
      wrap.querySelectorAll('.swatch').forEach(x => x.classList.remove('sel'));
      s.classList.add('sel');
      if (key === 'catColor') config.patternColor = darken(color, 30);
    });
    wrap.appendChild(s);
  });

  document.getElementById(customInputId).addEventListener('input', e => {
    config[key] = e.target.value;
    if (key === 'catColor') config.patternColor = darken(e.target.value, 30);
    wrap.querySelectorAll('.swatch').forEach(x => x.classList.remove('sel'));
  });
}

buildSwatches('furSwatches', FUR_PRESETS, 'catColor',   'furCustom');
buildSwatches('eyeSwatches', EYE_PRESETS, 'eyeColor',   'eyeCustom');

// ─── Option card grids ────────────────────────────────────────────────────────
function wireCards(gridId, configKey) {
  document.querySelectorAll(`#${gridId} .opt-card`).forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll(`#${gridId} .opt-card`).forEach(c => c.classList.remove('sel'));
      card.classList.add('sel');
      config[configKey] = card.dataset.val;
    });
  });
}
wireCards('patternCards',     'patternType');
wireCards('bodyCards',        'bodyType');
wireCards('personalityCards', 'personality');

// ─── Toggles ──────────────────────────────────────────────────────────────────
function wireToggle(id, key) {
  const el = document.getElementById(id);
  el.addEventListener('click', () => {
    config[key] = !config[key];
    el.classList.toggle('on', config[key]);
  });
}
wireToggle('toggleStretch',  'stretchEnabled');
wireToggle('togglePomodoro', 'pomodoroEnabled');
wireToggle('toggleSound',    'soundEnabled');

document.getElementById('stretchMins').addEventListener('input', e => {
  config.stretchInterval = parseInt(e.target.value) || 45;
});

// ─── Navigation ───────────────────────────────────────────────────────────────
const STEP_IDS = [
  'stepWelcome','stepOwner','stepCatName','stepFur','stepPattern',
  'stepBody','stepEyes','stepPersonality','stepReminders','stepFinish',
];

function goTo(next) {
  if (next < 0 || next >= TOTAL_STEPS) return;

  const prev = currentStep;
  // Exit current
  const outEl = document.getElementById(STEP_IDS[prev]);
  outEl.classList.add('exit-left');
  setTimeout(() => { outEl.classList.remove('active','exit-left'); }, 350);

  currentStep = next;
  refreshDots();
  updateNav();

  // Enter next
  const inEl = document.getElementById(STEP_IDS[next]);
  inEl.style.transform = next > prev ? 'translateX(60px)' : 'translateX(-60px)';
  inEl.style.opacity   = '0';
  inEl.classList.add('active');
  // Force reflow then animate in
  requestAnimationFrame(() => {
    inEl.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
    inEl.style.transform  = 'translateX(0)';
    inEl.style.opacity    = '1';
  });

  // Focus text inputs
  if (next === 1) setTimeout(() => document.getElementById('inputOwner').focus(), 380);
  if (next === 2) setTimeout(() => document.getElementById('inputCatName').focus(), 380);
  if (next === 9) onFinishStep();
}

function updateNav() {
  btnBack.style.display = currentStep === 0 ? 'none' : '';
  if (currentStep === 9) {
    btnNext.textContent = '🐱 Start!';
  } else if (currentStep === 0) {
    btnNext.textContent = "Let's go →";
  } else {
    btnNext.textContent = 'Next →';
  }
}
updateNav();

btnNext.addEventListener('click', () => {
  if (currentStep === 1) config.userName  = document.getElementById('inputOwner').value.trim();
  if (currentStep === 2) config.catName   = document.getElementById('inputCatName').value.trim();

  if (currentStep === 9) {
    finishOnboarding();
    return;
  }
  goTo(currentStep + 1);
});

btnBack.addEventListener('click', () => goTo(currentStep - 1));

// Enter key advances
window.addEventListener('keydown', e => {
  if (e.key === 'Enter') btnNext.click();
});

// ─── Finish ───────────────────────────────────────────────────────────────────
function onFinishStep() {
  const catName  = config.catName  || 'your cat';
  const userName = config.userName ? `, ${config.userName}` : '';
  const pDesc = {
    playful:  'loves chasing cursors and hunting files.',
    curious:  'will explore every corner of your desktop.',
    lazy:     'will nap a lot — but always keeps you company.',
    dramatic: 'has big meow energy and will let you know.',
  };
  document.getElementById('finishTitle').textContent = `Meet ${catName}! 🎉`;
  document.getElementById('finishDesc').innerHTML =
    `Everything's set up${userName}!<br><br>` +
    `<b>${catName}</b> ${pDesc[config.personality] || 'is ready to keep you company.'}<br><br>` +
    `You can change anything later in Settings.`;
  launchConfetti();
}

function finishOnboarding() {
  const finalSettings = {
    userName:        config.userName,
    catName:         config.catName,
    catColor:        config.catColor,
    patternColor:    config.patternColor,
    patternType:     config.patternType,
    bodyType:        config.bodyType,
    eyeColor:        config.eyeColor,
    personality:     config.personality,
    stretchEnabled:  config.stretchEnabled,
    stretchInterval: config.stretchInterval,
    pomodoroEnabled: config.pomodoroEnabled,
    soundEnabled:    config.soundEnabled,
    onboardingComplete: true,
  };
  window.catAPI.saveSettings(finalSettings);
  window.catAPI.completeOnboarding();
}

// ─── Confetti ─────────────────────────────────────────────────────────────────
const CONF_COLORS = ['#f4a261','#e76f51','#2ecc71','#3498db','#f1c40f','#e74c3c','#9b59b6'];
function launchConfetti() {
  confettiParticles = [];
  for (let i = 0; i < 80; i++) {
    confettiParticles.push({
      x: Math.random() * 480,
      y: -10 - Math.random() * 100,
      vx: (Math.random() - 0.5) * 3,
      vy: 2 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      rotV: (Math.random() - 0.5) * 0.2,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 4,
      color: CONF_COLORS[Math.floor(Math.random() * CONF_COLORS.length)],
      life: 1,
    });
  }
}
function drawConfetti() {
  confCtx.clearRect(0, 0, 480, 640);
  confettiParticles.forEach(p => {
    p.x += p.vx; p.y += p.vy;
    p.rot += p.rotV;
    p.vy += 0.05;
    p.life -= 0.005;
    if (p.y > 660) { p.y = -10; p.x = Math.random() * 480; p.vy = 2 + Math.random() * 2; }
    confCtx.save();
    confCtx.translate(p.x, p.y);
    confCtx.rotate(p.rot);
    confCtx.globalAlpha = Math.min(p.life, 1);
    confCtx.fillStyle = p.color;
    confCtx.fillRect(-p.w/2, -p.h/2, p.w, p.h);
    confCtx.restore();
  });
}

// ─── Color helpers ────────────────────────────────────────────────────────────
function darken(hex, amt) {
  try {
    const r = Math.max(0, parseInt(hex.slice(1,3),16)-amt);
    const g = Math.max(0, parseInt(hex.slice(3,5),16)-amt);
    const b = Math.max(0, parseInt(hex.slice(5,7),16)-amt);
    return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
  } catch { return '#aaa'; }
}
function lighten(hex, amt) {
  try {
    const r = Math.min(255, parseInt(hex.slice(1,3),16)+amt);
    const g = Math.min(255, parseInt(hex.slice(3,5),16)+amt);
    const b = Math.min(255, parseInt(hex.slice(5,7),16)+amt);
    return `rgb(${r},${g},${b})`;
  } catch { return '#fff'; }
}

// ─── Polyfill roundRect ───────────────────────────────────────────────────────
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x,y,w,h,r){
    const R=Math.min(r,w/2,h/2);
    this.moveTo(x+R,y); this.lineTo(x+w-R,y); this.arcTo(x+w,y,x+w,y+R,R);
    this.lineTo(x+w,y+h-R); this.arcTo(x+w,y+h,x+w-R,y+h,R);
    this.lineTo(x+R,y+h); this.arcTo(x,y+h,x,y+h-R,R);
    this.lineTo(x,y+R); this.arcTo(x,y,x+R,y,R); this.closePath();
  };
}

// ─── Live cat preview ─────────────────────────────────────────────────────────
function drawPreview() {
  ctx.clearRect(0, 0, 200, 160);
  ctx.fillStyle = '#f5efe8';
  ctx.fillRect(0, 0, 200, 160);

  const s   = 3.4; // scale inside preview
  const cx  = 100, cy = 105;
  const t   = previewTick;

  // Body type scale modifiers
  const bScale = config.bodyType === 'slim'   ? { x: 0.82, y: 1.06 }
               : config.bodyType === 'fluffy' ? { x: 1.22, y: 1.10 }
               : { x: 1, y: 1 };

  const bodyColor   = config.catColor;
  const patColor    = config.patternColor || darken(config.catColor, 30);
  const bellyColor  = lighten(config.catColor, 40);
  const eyeColor    = config.eyeColor;
  const innerEar    = '#ffb3c6';
  const outline     = '#2d2d2d';
  const noseColor   = '#ff6b8a';

  const tailSway = Math.sin(t * 0.045) * 3.5;
  const breathe  = Math.sin(t * 0.028) * 0.5;
  // personality-driven idle: lazy blinks more, playful bounces, dramatic tilts
  const bounce   = config.personality === 'playful'  ? Math.abs(Math.sin(t*0.07))*2 : 0;
  const tilt     = config.personality === 'dramatic' ? Math.sin(t*0.035)*3 : 0;

  ctx.save();
  ctx.translate(cx, cy - bounce);
  ctx.rotate(tilt * Math.PI / 180);
  ctx.scale(bScale.x, bScale.y);

  function circ(x,y,r,col) {
    ctx.beginPath(); ctx.arc(x*s,y*s,r*s,0,Math.PI*2);
    ctx.fillStyle=col; ctx.fill();
  }
  function ocirc(x,y,r,fill,stroke,lw) {
    ctx.beginPath(); ctx.arc(x*s,y*s,r*s,0,Math.PI*2);
    ctx.fillStyle=fill; ctx.fill();
    ctx.strokeStyle=stroke; ctx.lineWidth=lw*s; ctx.stroke();
  }

  // Tail
  ctx.beginPath();
  ctx.moveTo(2*s,(3+breathe)*s);
  ctx.quadraticCurveTo((8+tailSway)*s,8*s,(6+tailSway*1.5)*s,1*s);
  ctx.strokeStyle=bodyColor; ctx.lineWidth=2.8*s; ctx.lineCap='round'; ctx.stroke();
  circ(6+tailSway*1.5,1,1.5,bellyColor);

  // Body
  ctx.beginPath();
  ctx.roundRect(-7*s,(-1+breathe*0.3)*s,14*s,11*s,3*s);
  ctx.fillStyle=bodyColor; ctx.fill();
  ctx.strokeStyle=outline; ctx.lineWidth=0.8*s; ctx.stroke();

  // Belly
  ctx.beginPath();
  ctx.ellipse(0,(5+breathe*0.3)*s,3.5*s,3*s,0,0,Math.PI*2);
  ctx.fillStyle=bellyColor; ctx.fill();

  // Pattern
  if (config.patternType==='stripes') {
    for(let i=0;i<3;i++){ctx.fillStyle=patColor+'88';ctx.fillRect((-5+i*3.5)*s,-0.3*s,1.5*s,9.5*s);}
  } else if (config.patternType==='spots') {
    [[-3,1],[2,0],[-1,4],[3,4]].forEach(([ox,oy])=>{
      ctx.beginPath();ctx.ellipse(ox*s,(2+oy)*s,1.8*s,1.5*s,0.5,0,Math.PI*2);
      ctx.fillStyle=patColor+'aa';ctx.fill();
    });
  } else if (config.patternType==='tuxedo') {
    ctx.beginPath();ctx.ellipse(0,4*s,4*s,5.5*s,0,0,Math.PI*2);
    ctx.fillStyle='#fff';ctx.fill();
  }
  // solid: no pattern overlay

  // Paws
  ocirc(-4,9,2,bellyColor,outline,0.6);
  ocirc(4,9,2,bellyColor,outline,0.6);

  // Head
  const headY = -8 + breathe*0.2;
  ocirc(0,headY,7.5,bodyColor,outline,0.8);

  // Head stripe for tabby
  if (config.patternType==='stripes') {
    ctx.fillStyle=patColor+'88';
    ctx.fillRect(-1*s,(headY-6)*s,2*s,4*s);
  }

  // Ears
  for (const side of [-1,1]) {
    ctx.save();
    ctx.translate(5*side*s,(headY-6)*s);
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(3.5*side*s,-5*s);
    ctx.lineTo(-3*side*s,-1*s);
    ctx.closePath();
    ctx.fillStyle=bodyColor; ctx.fill();
    ctx.strokeStyle=outline; ctx.lineWidth=0.8*s; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0,-0.5*s); ctx.lineTo(2*side*s,-3.5*s); ctx.lineTo(-1.5*side*s,-0.8*s);
    ctx.closePath();
    ctx.fillStyle=innerEar; ctx.fill();
    ctx.restore();
  }

  // Eyes
  const blinkRate = config.personality === 'lazy' ? 60 : 150;
  const blink = (previewTick % blinkRate < 4);
  const eyeY  = headY - 1;
  for (const ex of [-3,3]) {
    if (blink) {
      ctx.beginPath();
      ctx.arc(ex*s,eyeY*s,2*s,0,Math.PI,false);
      ctx.strokeStyle=outline; ctx.lineWidth=1.5*s; ctx.stroke();
    } else {
      circ(ex,eyeY,2.2,'#fff');
      circ(ex,eyeY,1.5,eyeColor);
      circ(ex,eyeY,0.8,'#1a1a2e');
      circ(ex+0.5,eyeY-0.5,0.35,'#fff');
    }
  }

  // Nose
  ctx.beginPath();
  ctx.moveTo(-1*s,(headY+3)*s); ctx.lineTo(0,(headY+4.5)*s); ctx.lineTo(1*s,(headY+3)*s);
  ctx.closePath(); ctx.fillStyle=noseColor; ctx.fill();

  // Mouth — playful = toothy grin, dramatic = frown
  ctx.strokeStyle=outline; ctx.lineWidth=0.8*s;
  ctx.beginPath();
  ctx.moveTo(0,(headY+4.5)*s);
  if (config.personality==='dramatic') {
    ctx.quadraticCurveTo(-1.5*s,(headY+5.5)*s,-2.5*s,(headY+5)*s);
    ctx.moveTo(0,(headY+4.5)*s);
    ctx.quadraticCurveTo(1.5*s,(headY+5.5)*s,2.5*s,(headY+5)*s);
  } else {
    ctx.quadraticCurveTo(-1.5*s,(headY+6.5)*s,-2.5*s,(headY+5.5)*s);
    ctx.moveTo(0,(headY+4.5)*s);
    ctx.quadraticCurveTo(1.5*s,(headY+6.5)*s,2.5*s,(headY+5.5)*s);
  }
  ctx.stroke();

  // Whiskers
  ctx.strokeStyle='#555'; ctx.lineWidth=0.6*s;
  [[-2,-1],[-4,0],[-2,1]].forEach(([wx,wy])=>{
    ctx.beginPath();ctx.moveTo(-1.5*s,(headY+2+wy*0.5)*s);
    ctx.lineTo((wx*2.5-2)*s,(headY+2+wy)*s);ctx.stroke();
  });
  [[2,-1],[4,0],[2,1]].forEach(([wx,wy])=>{
    ctx.beginPath();ctx.moveTo(1.5*s,(headY+2+wy*0.5)*s);
    ctx.lineTo((wx*2.5+2)*s,(headY+2+wy)*s);ctx.stroke();
  });

  // Cat name label
  if (config.catName) {
    ctx.fillStyle='#555';
    ctx.font=`bold ${9*s}px 'Courier New'`;
    ctx.textAlign='center';
    ctx.fillText(config.catName, 0, (headY-16)*s);
  }

  ctx.restore();
  previewTick++;
}

// ─── Animation loop ───────────────────────────────────────────────────────────
function loop() {
  drawPreview();
  if (confettiParticles.length) drawConfetti();
  requestAnimationFrame(loop);
}
loop();
