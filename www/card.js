// Results card: a 1080 x 1350 image (Instagram portrait) of a session's results, drawn on a canvas.
// Court blue with chalk lines, optic-yellow ball for the winner. No external images or fonts.

const W = 1080, H = 1350;
const ROUND = 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif';
const TEXT = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function fit(ctx, text, max, size, weight, family) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; if (ctx.measureText(text).width <= max) break; s -= 2; } while (s > 18);
  if (ctx.measureText(text).width > max) { let t = text; while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }
  return text;
}
function ball(ctx, cx, cy, r) {
  ctx.fillStyle = '#d8f23e'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(14,26,43,.22)';
  for (const [dx, dy] of [[-.4, -.3], [.2, -.45], [-.05, .15], [.45, .1], [-.45, .35], [.15, .55]]) { ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, r * .11, 0, Math.PI * 2); ctx.fill(); }
}
function avatar(ctx, cx, cy, r, color, initials, ring) {
  if (ring) { ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(cx, cy, r + 8, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(r * .78)}px ${ROUND}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(initials, cx, cy + 2);
}

/**
 * data: { title, subtitle, podium:[{name, initials, color, record}], lines:[[label, value]], footer }
 */
export function drawCard(data) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // court
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2c6fd6'); g.addColorStop(1, '#1d4fb8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 6;
  ctx.strokeRect(60, 60, W - 120, H - 120);
  ctx.beginPath(); ctx.moveTo(60, H / 2); ctx.lineTo(W - 60, H / 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(60, H / 2 - 190); ctx.lineTo(W - 60, H / 2 - 190); ctx.moveTo(60, H / 2 + 190); ctx.lineTo(W - 60, H / 2 + 190); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2, 60); ctx.lineTo(W / 2, H / 2 - 190); ctx.moveTo(W / 2, H / 2 + 190); ctx.lineTo(W / 2, H - 60); ctx.stroke();
  ball(ctx, W - 96, 120, 120);

  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,.78)'; ctx.font = `700 30px ${TEXT}`;
  ctx.fillText((data.subtitle || '').toUpperCase(), 100, 150);
  ctx.fillStyle = '#fff';
  const title = fit(ctx, data.title || 'Open play', W - 320, 92, 800, ROUND);
  ctx.fillText(title, 96, 250);

  // podium
  const P = data.podium || [];
  const spots = [[W / 2, 470, 120, '#d8f23e', '1st'], [250, 560, 92, 'rgba(255,255,255,.9)', '2nd'], [W - 250, 560, 92, 'rgba(255,255,255,.55)', '3rd']];
  P.slice(0, 3).forEach((p, i) => {
    const [x, y, r, ring, place] = spots[i];
    avatar(ctx, x, y, r, p.color, p.initials, ring);
    ctx.textAlign = 'center';
    ctx.fillStyle = i === 0 ? '#d8f23e' : '#fff';
    ctx.font = `800 26px ${TEXT}`; ctx.fillText(place.toUpperCase(), x, y - r - 26);
    ctx.fillStyle = '#fff';
    const nm = fit(ctx, p.name, i === 0 ? 420 : 300, i === 0 ? 52 : 40, 800, ROUND);
    ctx.fillText(nm, x, y + r + (i === 0 ? 70 : 60));
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = `700 ${i === 0 ? 34 : 28}px ${ROUND}`;
    ctx.fillText(p.record, x, y + r + (i === 0 ? 116 : 100));
  });

  // stat lines
  const lines = (data.lines || []).slice(0, 4);
  let y = 900;
  for (const [label, value] of lines) {
    rr(ctx, 100, y, W - 200, 76, 24); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = `700 28px ${TEXT}`;
    ctx.fillText(label, 132, y + 48);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    const v = fit(ctx, value, W - 200 - 360, 34, 800, ROUND);
    ctx.fillText(v, W - 132, y + 49);
    y += 90;
  }

  // footer
  ctx.textAlign = 'center'; ctx.fillStyle = '#0e1a2b';
  rr(ctx, W / 2 - 230, H - 150, 460, 64, 32); ctx.fillStyle = '#d8f23e'; ctx.fill();
  ctx.fillStyle = '#0e1a2b'; ctx.font = `800 30px ${ROUND}`; ctx.fillText(data.footer || 'Open Play Pal', W / 2, H - 107);
  return c;
}

export function canvasToBase64(c) { return c.toDataURL('image/png').split(',')[1]; }
export function canvasToBlob(c) { return new Promise(res => c.toBlob(res, 'image/png')); }
