// ─── Settings panel logic ─────────────────────────────────────────────────────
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

const previewCanvas = document.getElementById('previewCanvas');
const pCtx = previewCanvas.getContext('2d');
pCtx.imageSmoothingEnabled = false;

let currentSettings = {};
let previewTick = 0;
let previewPattern = 'stripes';

// ─── Load settings ────────────────────────────────────────────────────────────
window.catAPI.onSettingsUpdate((s) => {
  currentSettings = s;
  applyToForm(s);
  previewPattern = s.patternType || 'stripes';
  updatePatternUI(previewPattern);
});

window.catAPI.getSettings().then((s) => {
  currentSettings = s;
  applyToForm(s);
  previewPattern = s.patternType || 'stripes';
  updatePatternUI(previewPattern);
});

function applyToForm(s) {
  setVal('userName', s.userName || '');
  setVal('catName', s.catName || '');
  setVal('pinnedMessage', s.pinnedMessage || '');
  setVal('catColor', s.catColor || '#f4a261');
  setVal('patternColor', s.patternColor || '#e76f51');
  setVal('eyeColor', s.eyeColor || '#2ecc71');
  setVal('scale', s.scale || 2);
  setVal('pomodoroWork', s.pomodoroWork || 25);
  setVal('pomodoroBreak', s.pomodoroBreak || 5);
  document.getElementById('stretchEnabled').checked = s.stretchEnabled !== false;
  setVal('stretchInterval', s.stretchInterval || 45);
  setVal('sensitivity', s.sensitivity || 1);
  document.getElementById('soundEnabled').checked = s.soundEnabled !== false;
  document.getElementById('scaleVal').textContent = `${s.scale || 2}×`;
  document.getElementById('sensitivityVal').textContent = parseFloat(s.sensitivity || 1).toFixed(1);
}
function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

// ─── Pattern selector ─────────────────────────────────────────────────────────
document.getElementById('patternGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.pattern-btn');
  if (!btn) return;
  previewPattern = btn.dataset.value;
  updatePatternUI(previewPattern);
});
function updatePatternUI(val) {
  document.querySelectorAll('.pattern-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.value === val);
  });
}

// ─── Live range labels ────────────────────────────────────────────────────────
document.getElementById('scale').addEventListener('input', (e) => {
  document.getElementById('scaleVal').textContent = `${e.target.value}×`;
});
document.getElementById('sensitivity').addEventListener('input', (e) => {
  document.getElementById('sensitivityVal').textContent = parseFloat(e.target.value).toFixed(1);
});

// ─── Save ─────────────────────────────────────────────────────────────────────
document.getElementById('saveBtn').addEventListener('click', () => {
  const newSettings = {
    userName: document.getElementById('userName').value.trim(),
    catName: document.getElementById('catName').value.trim(),
    pinnedMessage: document.getElementById('pinnedMessage').value.trim(),
    catColor: document.getElementById('catColor').value,
    patternColor: document.getElementById('patternColor').value,
    eyeColor: document.getElementById('eyeColor').value,
    patternType: previewPattern,
    scale: parseFloat(document.getElementById('scale').value),
    pomodoroWork: parseInt(document.getElementById('pomodoroWork').value) || 25,
    pomodoroBreak: parseInt(document.getElementById('pomodoroBreak').value) || 5,
    stretchEnabled: document.getElementById('stretchEnabled').checked,
    stretchInterval: parseInt(document.getElementById('stretchInterval').value) || 45,
    sensitivity: parseFloat(document.getElementById('sensitivity').value),
    soundEnabled: document.getElementById('soundEnabled').checked,
  };
  window.catAPI.saveSettings(newSettings);
  currentSettings = { ...currentSettings, ...newSettings };

  const btn = document.getElementById('saveBtn');
  btn.textContent = 'Saved! ✓';
  setTimeout(() => { btn.textContent = 'Save & Apply ✓'; }, 1500);
});

// ─── Live preview cat drawing ──────────────────────────────────────────────────
function getLiveColors() {
  const catColor = document.getElementById('catColor')?.value || '#f4a261';
  const patternColor = document.getElementById('patternColor')?.value || '#e76f51';
  const eyeColor = document.getElementById('eyeColor')?.value || '#2ecc71';
  return {
    body: catColor,
    pattern: patternColor,
    belly: lighten(catColor, 40),
    shadow: darken(catColor, 25),
    eye: eyeColor,
    pupil: '#1a1a2e',
    nose: '#ff6b8a',
    innerEar: '#ffb3c6',
    outline: '#2d2d2d',
    whisker: '#555',
    eyeWhite: '#ffffff',
  };
}

function lighten(hex, amt) {
  try {
    const r=Math.min(255,parseInt(hex.slice(1,3),16)+amt);
    const g=Math.min(255,parseInt(hex.slice(3,5),16)+amt);
    const b=Math.min(255,parseInt(hex.slice(5,7),16)+amt);
    return `rgb(${r},${g},${b})`;
  } catch { return '#fff'; }
}
function darken(hex, amt) {
  try {
    const r=Math.max(0,parseInt(hex.slice(1,3),16)-amt);
    const g=Math.max(0,parseInt(hex.slice(3,5),16)-amt);
    const b=Math.max(0,parseInt(hex.slice(5,7),16)-amt);
    return `rgb(${r},${g},${b})`;
  } catch { return '#aaa'; }
}

function drawPreviewCat() {
  pCtx.clearRect(0, 0, 160, 160);
  pCtx.fillStyle = '#f0ece8';
  pCtx.fillRect(0, 0, 160, 160);

  const colors = getLiveColors();
  const s = 1.8; // preview scale
  const cx = 80, cy = 100;
  const t = previewTick;

  pCtx.save();
  pCtx.translate(cx, cy);

  const tailSway = Math.sin(t * 0.04) * 3;
  const breathe = Math.sin(t * 0.025) * 0.5;

  function px(x, y, w, h, col) {
    pCtx.fillStyle = col;
    pCtx.fillRect(Math.round(x*s), Math.round(y*s), Math.round(w*s), Math.round(h*s));
  }
  function circ(x, y, r, col) {
    pCtx.beginPath();
    pCtx.arc(x*s, y*s, r*s, 0, Math.PI*2);
    pCtx.fillStyle = col; pCtx.fill();
  }
  function ocirc(x, y, r, fill, stroke, lw) {
    pCtx.beginPath();
    pCtx.arc(x*s, y*s, r*s, 0, Math.PI*2);
    pCtx.fillStyle = fill; pCtx.fill();
    pCtx.strokeStyle = stroke; pCtx.lineWidth = lw*s; pCtx.stroke();
  }

  // Tail
  pCtx.beginPath();
  pCtx.moveTo(2*s, (3+breathe)*s);
  pCtx.quadraticCurveTo((8+tailSway)*s, 8*s, (6+tailSway*1.5)*s, 1*s);
  pCtx.strokeStyle = colors.body; pCtx.lineWidth = 2.8*s; pCtx.lineCap='round'; pCtx.stroke();
  circ(6+tailSway*1.5, 1, 1.5, colors.belly);

  // Body
  pCtx.beginPath();
  pCtx.roundRect(-7*s, (-1+breathe*0.3)*s, 14*s, 11*s, 3*s);
  pCtx.fillStyle = colors.body; pCtx.fill();
  pCtx.strokeStyle = colors.outline; pCtx.lineWidth = 0.8*s; pCtx.stroke();

  // Belly
  pCtx.beginPath();
  pCtx.ellipse(0, (5+breathe*0.3)*s, 3.5*s, 3*s, 0, 0, Math.PI*2);
  pCtx.fillStyle = colors.belly; pCtx.fill();

  // Pattern
  const pat = previewPattern;
  if (pat === 'stripes') {
    for (let i=0;i<3;i++) {
      pCtx.fillStyle = colors.pattern+'88';
      pCtx.fillRect((-5+i*3.5)*s, (-0+breathe*0.3)*s, 1.5*s, 9*s);
    }
  } else if (pat === 'spots') {
    [[-3,1],[2,0],[-1,4],[3,4]].forEach(([ox,oy]) => {
      pCtx.beginPath();
      pCtx.ellipse(ox*s,((-1+breathe*0.3)+3+oy)*s,1.8*s,1.5*s,0.5,0,Math.PI*2);
      pCtx.fillStyle=colors.pattern+'aa'; pCtx.fill();
    });
  } else if (pat === 'tuxedo') {
    pCtx.beginPath();
    pCtx.ellipse(0, 4*s, 4*s, 5*s, 0, 0, Math.PI*2);
    pCtx.fillStyle='#fff'; pCtx.fill();
  } else if (pat === 'calico') {
    [[-4,0,3,4],[2,2,3,4],[-2,5,4,3]].forEach(([ox,oy,pw,ph]) => {
      pCtx.beginPath();
      pCtx.roundRect((-6+ox)*s,(-1+oy)*s,pw*s,ph*s,1.5*s);
      pCtx.fillStyle=colors.pattern+'cc'; pCtx.fill();
    });
  }

  // Paws
  ocirc(-4, 9, 2, colors.belly, colors.outline, 0.6);
  ocirc(4, 9, 2, colors.belly, colors.outline, 0.6);

  // Head
  const headY = -8 + breathe*0.2;
  ocirc(0, headY, 7.5, colors.body, colors.outline, 0.8);

  // Ears
  pCtx.save();
  pCtx.translate(-5*s, (headY-6)*s);
  pCtx.beginPath(); pCtx.moveTo(0,0); pCtx.lineTo(-3.5*s,-5*s); pCtx.lineTo(3*s,-1*s); pCtx.closePath();
  pCtx.fillStyle=colors.body; pCtx.fill(); pCtx.strokeStyle=colors.outline; pCtx.lineWidth=0.8*s; pCtx.stroke();
  pCtx.beginPath(); pCtx.moveTo(0,-0.5*s); pCtx.lineTo(-2*s,-3.5*s); pCtx.lineTo(1.5*s,-0.8*s); pCtx.closePath();
  pCtx.fillStyle=colors.innerEar; pCtx.fill();
  pCtx.restore();

  pCtx.save();
  pCtx.translate(5*s, (headY-6)*s);
  pCtx.beginPath(); pCtx.moveTo(0,0); pCtx.lineTo(3.5*s,-5*s); pCtx.lineTo(-3*s,-1*s); pCtx.closePath();
  pCtx.fillStyle=colors.body; pCtx.fill(); pCtx.strokeStyle=colors.outline; pCtx.lineWidth=0.8*s; pCtx.stroke();
  pCtx.beginPath(); pCtx.moveTo(0,-0.5*s); pCtx.lineTo(2*s,-3.5*s); pCtx.lineTo(-1.5*s,-0.8*s); pCtx.closePath();
  pCtx.fillStyle=colors.innerEar; pCtx.fill();
  pCtx.restore();

  // Eyes — happy idle animation
  const blink = (previewTick % 180 < 4);
  const eyeY = headY - 1;
  for (const ex of [-3, 3]) {
    if (blink) {
      pCtx.beginPath();
      pCtx.arc(ex*s, eyeY*s, 2*s, 0, Math.PI, false);
      pCtx.strokeStyle=colors.outline; pCtx.lineWidth=1.5*s; pCtx.stroke();
    } else {
      circ(ex, eyeY, 2.2, colors.eyeWhite);
      circ(ex, eyeY, 1.5, colors.eye);
      circ(ex, eyeY, 0.8, colors.pupil);
      circ(ex+0.5, eyeY-0.5, 0.35, '#fff');
    }
  }

  // Nose
  pCtx.beginPath();
  pCtx.moveTo(-1*s,(headY+3)*s); pCtx.lineTo(0,(headY+4.5)*s); pCtx.lineTo(1*s,(headY+3)*s);
  pCtx.closePath(); pCtx.fillStyle=colors.nose; pCtx.fill();

  // Mouth
  pCtx.beginPath();
  pCtx.moveTo(0,(headY+4.5)*s);
  pCtx.quadraticCurveTo(-1.5*s,(headY+6.5)*s,-2.5*s,(headY+5.5)*s);
  pCtx.moveTo(0,(headY+4.5)*s);
  pCtx.quadraticCurveTo(1.5*s,(headY+6.5)*s,2.5*s,(headY+5.5)*s);
  pCtx.strokeStyle=colors.outline; pCtx.lineWidth=0.8*s; pCtx.stroke();

  // Whiskers
  pCtx.strokeStyle=colors.whisker; pCtx.lineWidth=0.6*s;
  [[-2,-1],[-4,0],[-2,1]].forEach(([wx,wy]) => {
    pCtx.beginPath(); pCtx.moveTo(-1.5*s,(headY+2+wy*0.5)*s);
    pCtx.lineTo((wx*2.5-2)*s,(headY+2+wy)*s); pCtx.stroke();
  });
  [[2,-1],[4,0],[2,1]].forEach(([wx,wy]) => {
    pCtx.beginPath(); pCtx.moveTo(1.5*s,(headY+2+wy*0.5)*s);
    pCtx.lineTo((wx*2.5+2)*s,(headY+2+wy)*s); pCtx.stroke();
  });

  // Cat name label
  const catName = document.getElementById('catName')?.value || '';
  if (catName) {
    pCtx.fillStyle = '#555';
    pCtx.font = `bold ${10*s}px 'Courier New'`;
    pCtx.textAlign = 'center';
    pCtx.fillText(catName, 0, (headY - 16)*s);
  }

  pCtx.restore();
  previewTick++;
  requestAnimationFrame(drawPreviewCat);
}

// Live color/pattern update triggers re-render automatically via rAF loop
['catColor','patternColor','eyeColor'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', () => {});
});

drawPreviewCat();
