/* System: live CPU / memory / storage meters with history charts. */

import { api } from '../api.js';
import { h, fmtBytes, fmtDuration, toast } from '../ui.js';
import { openWindow } from '../wm.js';

const HISTORY = 60;

function makeChart(canvas, color) {
  const ctx = canvas.getContext('2d');
  const data = [];
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = canvas.clientWidth; const hgt = canvas.clientHeight;
    if (!w || !hgt) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    const style = getComputedStyle(document.documentElement);
    const line = style.getPropertyValue('--line').trim() || '#e4d8c3';
    // baseline grid
    ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.globalAlpha = .5;
    for (let i = 1; i < 4; i++) {
      const y = (hgt / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (data.length < 2) return;
    const step = w / (HISTORY - 1);
    const x0 = w - (data.length - 1) * step;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = x0 + i * step; const y = hgt - (v / 100) * (hgt - 3) - 1.5;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.lineTo(w, hgt); ctx.lineTo(x0, hgt); ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, hgt);
    grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
    ctx.fillStyle = grad; ctx.fill();
  }
  return {
    push(v) { data.push(Math.max(0, Math.min(100, v))); if (data.length > HISTORY) data.shift(); draw(); },
    redraw: draw,
  };
}

function meterClass(pct) { return pct > 90 ? 'hot' : pct > 70 ? 'warn' : ''; }

export function openSystem() {
  const win = openWindow({
    appId: 'system', title: 'System', icon: 'system',
    width: 880, height: 640, minWidth: 520, minHeight: 360, singleton: true,
  });

  const root = h('div', { class: 'system-app' });

  /* CPU card */
  const cpuVal = h('span', { class: 'sys-card-val' }, '--');
  const cpuMeter = h('i');
  const cpuChartCanvas = h('canvas', { class: 'sys-chart' });
  const coreBars = h('div', { class: 'core-bars' });
  const cpuSub = h('div', { class: 'sys-card-sub' }, 'Reading…');
  const cpuCard = h('div', { class: 'sys-card' },
    h('div', { class: 'sys-card-head' }, h('span', { class: 'sys-card-title' }, 'CPU'), cpuVal),
    h('div', { class: 'meter' }, cpuMeter),
    cpuChartCanvas, coreBars, cpuSub,
  );

  /* Memory card */
  const memVal = h('span', { class: 'sys-card-val' }, '--');
  const memMeter = h('i');
  const memChartCanvas = h('canvas', { class: 'sys-chart' });
  const memSub = h('div', { class: 'sys-card-sub' }, 'Reading…');
  const swapRow = h('div', { class: 'sys-card-sub' }, '');
  const memCard = h('div', { class: 'sys-card' },
    h('div', { class: 'sys-card-head' }, h('span', { class: 'sys-card-title' }, 'Memory'), memVal),
    h('div', { class: 'meter' }, memMeter),
    memChartCanvas, memSub, swapRow,
  );

  /* Storage card */
  const diskVal = h('span', { class: 'sys-card-val' }, '--');
  const diskMeter = h('i');
  const diskKv = h('div', { class: 'sys-kv' });
  const diskSub = h('div', { class: 'sys-card-sub' }, '');
  const diskCard = h('div', { class: 'sys-card' },
    h('div', { class: 'sys-card-head' }, h('span', { class: 'sys-card-title' }, 'Storage'), diskVal),
    h('div', { class: 'meter' }, diskMeter),
    diskKv, diskSub,
  );

  /* Uptime / host card */
  const upVal = h('span', { class: 'sys-card-val' }, '--');
  const hostKv = h('div', { class: 'sys-kv' });
  const upCard = h('div', { class: 'sys-card' },
    h('div', { class: 'sys-card-head' }, h('span', { class: 'sys-card-title' }, 'Machine'), upVal),
    hostKv,
  );

  root.append(h('div', { class: 'sys-grid' }, cpuCard, memCard, diskCard, upCard));
  win.body.append(root);

  const cpuChart = makeChart(cpuChartCanvas, '#006BFF');
  const memChart = makeChart(memChartCanvas, '#F2A25C');
  let coreEls = [];

  let timer = 0;
  async function tick() {
    if (document.hidden || !win.el.isConnected) return;
    try {
      const s = await api.system();
      const cpuInfo = s.cpu || { usage: 0, perCore: [], count: 0, model: '' };
      const memInfo = s.mem || { total: s.mem_total || 0, available: s.mem_available || 0, used: Math.max(0, (s.mem_total || 0) - (s.mem_available || 0)), swapTotal: 0, swapFree: 0 };
      const diskInfo = s.disk || null;
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#006BFF';

      // CPU
      cpuVal.textContent = `${cpuInfo.usage}%`;
      cpuMeter.style.width = `${cpuInfo.usage}%`;
      cpuMeter.className = meterClass(cpuInfo.usage);
      cpuChart.push(cpuInfo.usage);
      if (coreEls.length !== cpuInfo.perCore.length) {
        coreBars.innerHTML = ''; coreEls = [];
        cpuInfo.perCore.forEach(() => { const bar = h('div', { class: 'core-bar' }); const fill = h('i'); bar.append(fill); coreBars.append(bar); coreEls.push(fill); });
      }
      cpuInfo.perCore.forEach((v, i) => { coreEls[i].style.height = `${Math.max(4, v)}%`; });
      cpuSub.textContent = `${cpuInfo.count} cores · ${cpuInfo.model || 'unknown model'}`;

      // Memory
      const memPct = memInfo.total ? (memInfo.used / memInfo.total) * 100 : 0;
      memVal.textContent = `${Math.round(memPct)}%`;
      memMeter.style.width = `${memPct}%`;
      memMeter.className = meterClass(memPct);
      memChart.push(memPct);
      memSub.textContent = `${fmtBytes(memInfo.used)} used of ${fmtBytes(memInfo.total)} · ${fmtBytes(memInfo.available)} available`;
      swapRow.textContent = `Swap: ${fmtBytes((memInfo.swapTotal || 0) - (memInfo.swapFree || 0))} / ${fmtBytes(memInfo.swapTotal || 0)}`;

      // Storage
      diskKv.innerHTML = '';
      if (diskInfo) {
        const diskPct = diskInfo.total ? (diskInfo.used / diskInfo.total) * 100 : 0;
        diskVal.textContent = `${Math.round(diskPct)}%`;
        diskMeter.style.width = `${diskPct}%`;
        diskMeter.className = meterClass(diskPct);
        diskKv.append(
          h('span', { class: 'k' }, 'Used'), h('span', { class: 'v' }, fmtBytes(diskInfo.used)),
          h('span', { class: 'k' }, 'Free'), h('span', { class: 'v' }, fmtBytes(diskInfo.free)),
          h('span', { class: 'k' }, 'Total'), h('span', { class: 'v' }, fmtBytes(diskInfo.total)),
        );
        diskSub.textContent = `Workspace root filesystem · captured ${new Date(s.now || Date.now()).toLocaleTimeString()}`;
      } else {
        diskVal.textContent = '--';
        diskMeter.style.width = '0%';
        diskKv.append(h('span', { class: 'k' }, 'Disk'), h('span', { class: 'v' }, 'Not available in this runtime'));
        diskSub.textContent = 'The Blood server does not expose disk figures yet.';
      }

      // Machine
      upVal.textContent = fmtDuration(s.uptime ?? s.uptime_s ?? 0);
      hostKv.innerHTML = '';
      hostKv.append(
        h('span', { class: 'k' }, 'Host'), h('span', { class: 'v' }, s.host),
        h('span', { class: 'k' }, 'Platform'), h('span', { class: 'v' }, s.platform),
        h('span', { class: 'k' }, 'Node'), h('span', { class: 'v' }, s.node || '--'),
        h('span', { class: 'k' }, 'Load'), h('span', { class: 'v' }, (s.load || [s.load1, s.load5, s.load15].filter(v => v != null)).map(v => Number(v).toFixed(2)).join(' · ')),
      );
    } catch (err) {
      toast(`System status: ${err.message}`, { error: true });
    }
  }

  timer = setInterval(tick, 2000);
  const onVis = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', onVis);
  const redraw = () => { cpuChart.redraw(); memChart.redraw(); };
  addEventListener('resize', redraw);
  win.onClose = () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); removeEventListener('resize', redraw); return true; };
  tick();
  return win;
}
