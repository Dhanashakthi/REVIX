const fuelOK = it => !it.fuel || !fuelOf() || it.fuel === (isDiesel() ? 'diesel' : 'petrol') || (it.fuel === 'petrol' && !isDiesel());
function tileHTML(it, i, grp){
  if (isDiesel() && it.sd) it = Object.assign({}, it, { s: it.sd });
  const badge = it.lock ? `<span class="badge pill">${ic('lock', 13)}</span>` : it.badge === 'codes' && state.lastCodes ? (n => `<span class="badge pill ${n ? 'bad' : 'ok'}">${n ? n + ' fault' + (n > 1 ? 's' : '') : 'OK'}</span>`)(state.lastCodes.stored.length + state.lastCodes.pending.length) : '';
  return `<button class="hubt ${it.gold ? 'gold' : ''} ${it.lock ? 'locked' : ''}" data-${grp}="${i}">${badge}<span class="hi">${ic(it.ic, 26)}</span><b>${esc(it.t)}</b><small>${esc(it.lock || it.s)}</small></button>`;
}
function runItem(it){
  if (it.lock) return toast(it.t + ': ' + it.lock, true);
  if (it.sub) return openSub(it.sub);
  if (it.fn) return it.fn();
  launch(it.go);
}
function renderHub(){
  const g = $('#hubGrid'); if (!g) return;
  g.innerHTML = HUB.map((it, i) => tileHTML(it, i, 'hub')).join('');
  $$('#hubGrid [data-hub]').forEach(b => b.onclick = () => runItem(HUB[+b.dataset.hub]));
}
function openSub(key){
  const S = SUBS[key]; state.subKey = key;
  $('#subHead').innerHTML = `<span class="hi">${ic(S.ic, 30)}</span><div><h2>${esc(S.t)}</h2><p>${esc(S.s)}${fuelOf() ? ' · ' + esc(FUEL_NAMES[fuelOf()]) + ' engine' : ''}</p></div>`;
  $('#subGrid').innerHTML = S.items.map((it, i) => fuelOK(it) ? tileHTML(it, i, 'si') : '').join('');
  $$('#subGrid [data-si]').forEach(b => b.onclick = () => runItem(S.items[+b.dataset.si]));
  $('#subNote').innerHTML = S.note ? `<div class="subnote">${esc(S.note)}</div>` : '';
  VIEW_NAMES.sub = S.t;
  go('sub');
}
function testHead(sel, icn, t, sub){ $(sel).innerHTML = `<span class="hi">${ic(icn, 30)}</span><div><h2>${esc(t)}</h2><p>${esc(sub)}</p></div>`; }
function vinKey(){ return (state.vehicle && (state.vehicle.vin || vehLabel(state.vehicle))) || 'car'; }
async function sampleVolt(){ const r = await state.elm.send('ATRV', 2000); const m = (r[0]||'').match(/([\d.]+)/); return m ? parseFloat(m[1]) : null; }
const isDemo = () => state.t instanceof DemoTransport;

/* ---------- performance tests ---------- */
const PERF = {
  acc100:{ t:'0–100 km/h', from:0, to:100, how:['Stop the car fully on a straight, empty road.','Press Start. When it says GO, accelerate fully.','The timer starts when the car moves and stops at 100 km/h.'] },
  acc60:{ t:'0–60 km/h', from:0, to:60, how:['Stop the car fully.','Press Start, then accelerate when it says GO.','The timer stops at 60 km/h.'] },
  ovt:{ t:'40–80 km/h overtaking', from:40, to:80, how:['Drive steadily below 40 km/h in 3rd or 4th gear (or D).','Press Start, then accelerate fully without changing gear.','The timer runs from 40 to 80 km/h.'] },
  brk:{ t:'Braking 60–0 km/h', from:60, to:0, how:['Press Start, then drive above 60 km/h.','When it says BRAKE, brake firmly to a full stop.','REVIX measures stopping time and distance from 60 km/h.'] }
};
function openPerf(kind){
  const P = PERF[kind]; state.perfKind = kind; VIEW_NAMES.perf = P.t;
  testHead('#perfHead', kind === 'brk' ? 'stop' : 'speed', P.t, 'Uses the car\u2019s speed signal – about 10 readings per second');
  $('#pfHow').innerHTML = `<h4>How to do it</h4><ol style="margin:0;padding-left:18px">${P.how.map(h => `<li style="margin:4px 0">${esc(h)}</li>`).join('')}</ol><div class="safety" style="margin-top:10px">Closed road only, with a helper watching the screen.</div>`;
  $('#pfSpeed').textContent = '0'; $('#pfTime').textContent = '0.00 s'; $('#pfMsg').textContent = 'Press Start'; $('#pfMsg').style.color = '';
  renderPerfRes();
  go('perf');
}
function renderPerfRes(){
  const all = load('perf', []).filter(r => r.kind === state.perfKind && r.key === vinKey()).slice(0, 6);
  $('#pfRes').innerHTML = `<h4>Results for this car</h4>` + (all.length ? `<table><tbody>${all.map((r, i) => `<tr><td>${new Date(r.date).toLocaleDateString()}</td><td class="num">${r.time.toFixed(2)} s</td><td class="muted">${r.dist != null ? Math.round(r.dist) + ' m' : ''}</td><td>${i === 0 ? '<span class="pill ok">Latest</span>' : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="muted">No results yet.</div>');
}
async function runPerf(){
  if (!needConn(runPerf)) return;
  if (state.supported.size && !sup('0D')) return toast('This car does not report vehicle speed.', true);
  const kind = state.perfKind, P = PERF[kind];
  const msg = (t, c) => { $('#pfMsg').textContent = t; $('#pfMsg').style.color = c ? 'var(--' + c + ')' : ''; };
  state.perfRun = true; state.busy = true;
  $('#pfStart').disabled = true; $('#pfStop').disabled = false;
  if (isDemo()) state.t.script = { kind: kind === 'acc100' || kind === 'acc60' ? 'acc' : kind, t0: Date.now() };
  let phase = 'wait', t0 = null, prev = null, dist = 0, done = null;
  const t_start = performance.now();
  try{
    while (state.perfRun && state.view === 'perf'){
      const v = await readPid('0D'); const now = performance.now();
      if (v == null){ await sleep(50); continue; }
      $('#pfSpeed').textContent = Math.round(v);
      if (now - t_start > 180000){ msg('Timed out', 'warn'); break; }
      if (kind === 'acc100' || kind === 'acc60'){
        if (phase === 'wait'){ if (v < 1){ phase = 'ready'; msg('GO! Accelerate now', 'ok'); } else msg('Stop the car fully', 'warn'); }
        else if (phase === 'ready' && v >= 1){ phase = 'run'; t0 = prev ? prev.t : now; msg('Timing…', 'accent'); }
        if (phase === 'run'){
          if (prev) dist += (v + prev.v) / 2 / 3.6 * (now - prev.t) / 1000;
          if (v >= P.to){ const tc = prev && v > prev.v ? prev.t + (now - prev.t) * (P.to - prev.v) / (v - prev.v) : now; done = { time:(tc - t0) / 1000, dist }; break; }
          $('#pfTime').textContent = ((now - t0) / 1000).toFixed(2) + ' s';
        }
      } else if (kind === 'ovt'){
        if (phase === 'wait'){ if (v < P.from - 2){ phase = 'ready'; msg('Now accelerate fully', 'ok'); } else msg('Slow down below 40 km/h', 'warn'); }
        else if (phase === 'ready' && v >= P.from){ phase = 'run'; t0 = prev && v > prev.v ? prev.t + (now - prev.t) * (P.from - prev.v) / (v - prev.v) : now; msg('Timing…', 'accent'); }
        if (phase === 'run'){
          if (v >= P.to){ const tc = prev && v > prev.v ? prev.t + (now - prev.t) * (P.to - prev.v) / (v - prev.v) : now; done = { time:(tc - t0) / 1000 }; break; }
          $('#pfTime').textContent = ((now - t0) / 1000).toFixed(2) + ' s';
        }
      } else if (kind === 'brk'){
        if (phase === 'wait'){ if (v > P.from + 3){ phase = 'ready'; msg('BRAKE firmly now', 'bad'); } else msg('Drive above 60 km/h', 'warn'); }
        else if (phase === 'ready' && v <= P.from){ phase = 'run'; t0 = prev && prev.v > v ? prev.t + (now - prev.t) * (prev.v - P.from) / (prev.v - v) : now; dist = 0; msg('Measuring…', 'accent'); }
        if (phase === 'run'){
          if (prev) dist += (Math.min(v, P.from) + Math.min(prev.v, P.from)) / 2 / 3.6 * (now - Math.max(prev.t, t0)) / 1000;
          if (v < 1){ done = { time:(now - t0) / 1000, dist }; break; }
          $('#pfTime').textContent = ((now - t0) / 1000).toFixed(2) + ' s';
        }
      }
      prev = { v, t: now };
      await sleep(isDemo() ? 60 : 0);
    }
    if (done){
      $('#pfTime').textContent = done.time.toFixed(2) + ' s';
      msg(kind === 'brk' ? `Stopped in ${Math.round(done.dist)} m` : 'Done!', 'ok');
      const all = load('perf', []); all.unshift({ kind, key:vinKey(), date:new Date().toISOString(), time:done.time, dist:done.dist });
      store('perf', all.slice(0, 100)); renderPerfRes();
      toast(PERF[kind].t + ': ' + done.time.toFixed(2) + ' s');
    } else if (!state.perfRun) msg('Cancelled');
  }catch(e){ msg('Stopped: ' + e.message, 'bad'); }
  finally{ state.perfRun = false; state.busy = false; if (isDemo()) state.t.script = null; $('#pfStart').disabled = false; $('#pfStop').disabled = true; }
}

/* ---------- battery tests ---------- */
const BTEST = {
  rest:{ ic:'battery', t:'Battery quick check', s:'Battery voltage with engine off, or charging voltage with engine running', how:['Engine off: switch ignition ON, lights off.','Engine running: let it idle.','Press Start – REVIX reads the voltage for 5 seconds.'] },
  crank:{ ic:'bolt', t:'Cranking test', s:'Lowest battery voltage while the starter turns the engine', how:['Engine OFF, ignition ON (all lights and fan off).','Press Start, then start the engine within 15 seconds.','REVIX records the lowest voltage during cranking.'] },
  chg:{ ic:'gauge', t:'Charging test', s:'Alternator output at idle and at about 2,000 rpm', how:['Start the engine and let it idle.','Press Start – REVIX reads idle charging voltage.','When asked, raise and hold about 2,000 rpm.','Repeat with headlights, AC and blower on for a load test.'] }
};
function openBTest(kind){
  const B = BTEST[kind]; state.btKind = kind; VIEW_NAMES.btest = B.t;
  testHead('#btHead', B.ic, B.t, B.s);
  $('#btHow').innerHTML = `<h4>How to do it</h4><ol style="margin:0;padding-left:18px">${B.how.map(h => `<li style="margin:4px 0">${esc(h)}</li>`).join('')}</ol><p class="muted" style="margin:10px 0 0;font-size:12.5px">The adapter reads 0.1–0.3 V lower than at the battery terminals.</p>`;
  $('#btVolt').textContent = '--'; $('#btRpm').textContent = ''; $('#btMsg').textContent = 'Press Start'; $('#btMsg').style.color = ''; $('#btRes').innerHTML = '';
  state.btSamples = []; drawSpark();
  go('btest');
  setTimeout(drawSpark, 50);
}
function drawSpark(){
  const c = $('#btSpark'); if (!c || !c.offsetWidth) return;
  const W = c.width = c.offsetWidth * 2, H = c.height = c.offsetHeight * 2, ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const d = state.btSamples || []; if (d.length < 2) return;
  const lo = Math.min(9, ...d), hi = Math.max(15, ...d), x = i => i / (d.length - 1) * W, y = v => H - (v - lo) / (hi - lo) * (H - 16) - 8;
  ctx.strokeStyle = cssVar('--line'); ctx.lineWidth = 2; [9.6, 12.4, 13.5].forEach(v => { ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(0, y(v)); ctx.lineTo(W, y(v)); ctx.stroke(); });
  ctx.setLineDash([]); ctx.strokeStyle = cssVar('--accent'); ctx.lineWidth = 4; ctx.beginPath();
  d.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))); ctx.stroke();
}
function verdictHTML(cls, title, text){ return `<div class="verdict ${cls}"><b>${esc(title)}</b><span class="muted">${esc(text)}</span></div>`; }
async function runBTest(){
  if (!needConn(runBTest)) return;
  const kind = state.btKind;
  const msg = (t, c) => { $('#btMsg').textContent = t; $('#btMsg').style.color = c ? 'var(--' + c + ')' : ''; };
  state.btRun = true; state.busy = true; state.btSamples = [];
  $('#btStart').disabled = true; $('#btStop').disabled = false; $('#btRes').innerHTML = '';
  const live = async () => { const v = await sampleVolt(); if (v != null){ $('#btVolt').textContent = v.toFixed(1); state.btSamples.push(v); if (state.btSamples.length > 400) state.btSamples.shift(); drawSpark(); } return v; };
  const rpmNow = async () => { if (state.supported.size && !sup('0C')) return null; const r = await readPid('0C').catch(() => null); if (r != null) $('#btRpm').textContent = Math.round(r) + ' rpm'; return r; };
  const ok = () => state.btRun && state.view === 'btest';
  try{
    if (kind === 'rest'){
      if (isDemo()) state.t.rpmHold = 0;
      msg('Reading…', 'accent'); const vs = [];
      const t0 = Date.now(); while (ok() && Date.now() - t0 < 5000){ const v = await live(); if (v != null) vs.push(v); await sleep(200); }
      const rpm = await rpmNow();
      const avg = vs.reduce((a, b) => a + b, 0) / (vs.length || 1);
      if (!vs.length) throw new Error('No voltage reading');
      let r;
      if (rpm && rpm > 400) r = avg >= 13.5 && avg <= 14.8 ? ['ok', 'Charging normally', 'Engine running and the alternator is charging.'] : avg < 13.5 ? ['bad', 'Low charging voltage', 'Check alternator, belt and battery terminals.'] : ['bad', 'Over-charging', 'Voltage too high – check the regulator.'];
      else r = avg >= 12.5 ? ['ok', 'Battery healthy', 'Fully charged with the engine off.'] : avg >= 12.2 ? ['warn', 'Battery partly discharged', 'Charge it, then test again.'] : ['bad', 'Battery weak', 'Charge and load-test the battery – it may need replacing.'];
      msg(avg.toFixed(2) + ' V average', r[0]);
      $('#btRes').innerHTML = verdictHTML(r[0], r[1], r[2]);
    } else if (kind === 'crank'){
      if (isDemo()) state.t.script = { kind:'crank', t0: Date.now() };
      const rest = await live(); msg('Start the engine now', 'ok');
      let min = 99, t0 = Date.now(), dipped = false;
      while (ok() && Date.now() - t0 < 15000){
        const v = await live(); if (v == null) continue;
        if (v < min) min = v; if (v < (rest || 12.4) - 0.8) dipped = true;
        if (dipped && v > 13.2) break;
        await sleep(isDemo() ? 60 : 0);
      }
      if (!ok()) throw new Error('Cancelled');
      if (!dipped){ msg('No cranking seen', 'warn'); $('#btRes').innerHTML = verdictHTML('warn', 'Cranking not detected', 'Start the engine within 15 seconds after pressing Start. Run the test again.'); }
      else {
        const r = min >= 9.6 ? ['ok', 'Battery and starter OK', `Lowest voltage ${min.toFixed(1)} V – above 9.6 V is good.`] : min >= 9.0 ? ['warn', 'Battery getting weak', `Lowest voltage ${min.toFixed(1)} V – charge and load-test the battery.`] : ['bad', 'Battery weak or starter drawing too much', `Lowest voltage ${min.toFixed(1)} V – below 9 V. Test the battery; if it is good, check starter and cables.`];
        msg('Lowest ' + min.toFixed(1) + ' V', r[0]);
        $('#btRes').innerHTML = verdictHTML(r[0], r[1], r[2]) + `<div class="tres" style="margin-top:12px"><table><tbody><tr><td>Before cranking</td><td class="num">${rest != null ? rest.toFixed(1) + ' V' : '—'}</td></tr><tr><td>Lowest while cranking</td><td class="num">${min.toFixed(1)} V</td></tr><tr><td>After start</td><td class="num">${state.btSamples.slice(-1)[0].toFixed(1)} V</td></tr></tbody></table></div>`;
      }
    } else if (kind === 'chg'){
      if (isDemo()) state.t.rpmHold = 800;
      let rpm = await rpmNow();
      if (rpm != null && rpm < 400) throw new Error('Start the engine first');
      msg('Reading at idle…', 'accent'); const idle = [];
      let t0 = Date.now(); while (ok() && Date.now() - t0 < 5000){ const v = await live(); await rpmNow(); if (v != null) idle.push(v); await sleep(150); }
      msg('Raise to about 2,000 rpm and hold', 'ok');
      if (isDemo()) setTimeout(() => { if (state.t && state.btRun) state.t.rpmHold = 2050; }, 1500);
      const high = []; t0 = Date.now(); let held = 0;
      while (ok() && Date.now() - t0 < 30000 && high.length < 15){
        rpm = await rpmNow(); const v = await live();
        if (rpm == null || rpm > 1700){ held++; if (held > 3 && v != null){ high.push(v); msg('Hold it… ' + high.length + '/15', 'accent'); } } else held = 0;
        await sleep(150);
      }
      if (!ok()) throw new Error('Cancelled');
      const av = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      const vi = av(idle), vh = high.length ? av(high) : null;
      const chk = v => v >= 13.5 && v <= 14.8 ? 'ok' : 'bad';
      const worst = vh == null ? chk(vi) : chk(vi) === 'bad' || chk(vh) === 'bad' ? 'bad' : 'ok';
      const r = worst === 'ok' ? ['ok', 'Alternator charging normally', 'Normal range is 13.5 – 14.8 V.'] : (vh || vi) < 13.5 ? ['bad', 'Low charging output', 'Check alternator belt, alternator and battery cables.'] : ['bad', 'Over-charging', 'Voltage above 14.8 V – check the voltage regulator.'];
      msg(vh == null ? 'Could not hold 2,000 rpm – idle result only' : 'Done', vh == null ? 'warn' : r[0]);
      $('#btRes').innerHTML = verdictHTML(r[0], r[1], r[2]) + `<div class="tres" style="margin-top:12px"><table><tbody><tr><td>Idle</td><td class="num">${vi.toFixed(2)} V</td><td>${chk(vi) === 'ok' ? '<span class="pill ok">OK</span>' : '<span class="pill bad">Check</span>'}</td></tr><tr><td>About 2,000 rpm</td><td class="num">${vh != null ? vh.toFixed(2) + ' V' : '—'}</td><td>${vh == null ? '' : chk(vh) === 'ok' ? '<span class="pill ok">OK</span>' : '<span class="pill bad">Check</span>'}</td></tr></tbody></table></div>`;
    }
  }catch(e){ msg(e.message === 'Cancelled' ? 'Cancelled' : 'Stopped: ' + e.message, e.message === 'Cancelled' ? '' : 'bad'); }
  finally{ state.btRun = false; state.busy = false; if (isDemo() && state.t){ state.t.script = null; state.t.rpmHold = null; } $('#btStart').disabled = false; $('#btStop').disabled = true; }
}

/* ---------- injector working test ---------- */
function openInjTest(mode, scrollHist){
  const D = isDiesel();
  state.itMode = mode; VIEW_NAMES.injtest = mode === 'trim' ? (D ? 'Rail Pressure Check' : 'Fuel Trim Check') : 'Injector Working Test' + (D ? ' (diesel)' : '');
  testHead('#itHead', mode === 'trim' ? 'drop' : 'wave', VIEW_NAMES.injtest, D ? (mode === 'trim' ? 'Common-rail pressure steadiness at idle and 2,500 rpm' : 'Misfire count per cylinder plus rail pressure at idle and 2,500 rpm') : mode === 'trim' ? 'Lean or rich running at idle and at 2,500 rpm' : 'Misfire count per cylinder plus fuel trims at idle and 2,500 rpm');
  const what = D ? 'Rail pressure' : 'Fuel trims';
  const steps = (mode === 'trim' ? [] : [['mis', 'Misfire count per cylinder']]).concat([['run', 'Engine running check'], ['idle', what + ' at idle (10 s)'], ['rev', what + ' at 2,500 rpm (hold 10 s)']]);
  if (mode !== 'trim') steps.unshift(steps.splice(1, 1)[0]);
  $('#itSteps').innerHTML = steps.map(([id, t]) => `<div class="pstep wait" data-ps="${id}"><span class="pd">${ic('check', 15)}</span><span class="pt">${esc(t)}<small></small></span></div>`).join('');
  $('#itOut').innerHTML = ''; $('#itInfo').textContent = 'Warm engine (fan has run once) gives the best result.';
  renderInjHist();
  go('injtest');
  if (scrollHist) setTimeout(() => $('#itHist').scrollIntoView({ behavior:'smooth' }), 200);
}
function itSet(id, cls, note){ const el = $(`#itSteps [data-ps="${id}"]`); if (!el) return; el.className = 'pstep ' + cls; el.querySelector('.pd').innerHTML = cls === 'fail' ? '×' : ic('check', 15); if (note != null) el.querySelector('small').textContent = note; }
function renderInjHist(){
  const all = load('injtests', []).filter(r => r.key === vinKey()).slice(0, 8);
  $('#itHist').innerHTML = `<div class="sect">Before / after cleaning – saved results for this car</div>` + (all.length ? `<div class="card" style="padding:0;overflow:auto"><table><thead><tr><th>Date</th><th>Idle (trim or rail)</th><th>2,500 rpm (trim or rail)</th><th>Misfires (per cylinder)</th><th>Result</th></tr></thead><tbody>${all.map(r => `<tr><td>${new Date(r.date).toLocaleString()}</td><td class="num">${r.idle != null ? (r.diesel ? r.idle.toFixed(1) + ' MPa' : fmtTrim(r.idle)) : '—'}</td><td class="num">${r.rev != null ? (r.diesel ? r.rev.toFixed(1) + ' MPa' : fmtTrim(r.rev)) : '—'}</td><td>${r.mis ? Object.entries(r.mis).map(([c, v]) => 'C' + c + ': ' + v).join(' · ') : '—'}</td><td><span class="pill ${r.cls}">${esc(r.short)}</span></td></tr>`).join('')}</tbody></table></div><p class="muted" style="font-size:13px">Run the test before cleaning, clean the injectors, drive 10–15 minutes, then run it again and compare.</p>` : '<div class="card empty">No saved tests yet. Each finished test is saved here so you can compare before and after cleaning.</div>');
}
const fmtTrim = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' %';
async function runInjTest(){
  if (!needConn(runInjTest)) return;
  const mode = state.itMode, ok = () => state.itRun && state.view === 'injtest';
  state.itRun = true; $('#itStart').disabled = true; $('#itStop').disabled = false; $('#itOut').innerHTML = '';
  const R = { mis:null };
  try{
    itSet('run', 'run');
    if (isDemo()) state.t.rpmHold = 820;
    const rpm = await withBusy(() => readPid('0C')).catch(() => null);
    if (rpm != null && rpm < 400){ itSet('run', 'fail', 'Engine is off – start it and let it idle'); throw new Error('Start the engine first'); }
    itSet('run', 'done', rpm != null ? Math.round(rpm) + ' rpm' : 'rpm not reported');
    if (mode !== 'trim'){
      itSet('mis', 'run', 'Reading the engine computer\u2019s self-tests…');
      if (!state.isCAN) itSet('mis', 'skip', 'Controller Area Network (CAN) cars only');
      else {
        await runMode6();
        const mis = {};
        for (const t of state.lastMode6 || []) if (t.mid >= 0xA2 && t.mid <= 0xAD && (t.tid === 0x0B || t.tid === 0x0C)){ const c = t.mid - 0xA1; mis[c] = Math.max(mis[c] || 0, Math.round(t.val.v)); }
        if (Object.keys(mis).length){ R.mis = mis; itSet('mis', 'done', Object.entries(mis).map(([c, v]) => 'Cyl ' + c + ': ' + v).join(' · ')); }
        else itSet('mis', 'skip', 'Car did not report per-cylinder misfire counts');
      }
    }
    if (!ok()) throw new Error('Cancelled');
    const D = isDiesel();
    const railPid = ['59','23','22'].find(p => !state.supported.size || sup(p));
    const rail = async (secs, id) => {
      if (!railPid) return { rail:null };
      const vs = []; const t0 = Date.now();
      while (ok() && Date.now() - t0 < secs * 1000){ const v = await readPid(railPid).catch(() => null); if (v != null) vs.push(v / 1000); itSet(id, 'run', 'Sampling… ' + Math.ceil(secs - (Date.now() - t0) / 1000) + ' s'); await sleep(isDemo() ? 120 : 0); }
      if (!vs.length) return { rail:null };
      const avg = vs.reduce((a, b) => a + b, 0) / vs.length;
      return { rail:avg, spread: avg ? (Math.max(...vs) - Math.min(...vs)) / avg * 100 : 0 };
    };
    const trims = async (secs, id) => {
      if (D){ const r = await rail(secs, id); return { b1:null, b2:null, rail:r.rail, spread:r.spread }; }
      const pids = ['06','07','08','09'].filter(p => !state.supported.size || sup(p)), acc = {}; const t0 = Date.now();
      while (ok() && Date.now() - t0 < secs * 1000){
        for (const p of pids){ const v = await readPid(p).catch(() => null); if (v != null) (acc[p] = acc[p] || []).push(v); }
        itSet(id, 'run', 'Sampling… ' + Math.ceil(secs - (Date.now() - t0) / 1000) + ' s');
        await sleep(isDemo() ? 120 : 0);
      }
      const av = p => acc[p] && acc[p].length ? acc[p].reduce((a, b) => a + b, 0) / acc[p].length : null;
      const b1 = av('06') != null || av('07') != null ? (av('06') || 0) + (av('07') || 0) : null;
      const b2 = av('08') != null || av('09') != null ? (av('08') || 0) + (av('09') || 0) : null;
      return { b1, b2, st:av('06'), lt:av('07') };
    };
    state.busy = true;
    itSet('idle', 'run');
    const idle = await trims(10, 'idle'); R.idle = idle.b1; R.idle2 = idle.b2; R.railI = idle.rail; R.sprI = idle.spread;
    if (!ok()) throw new Error('Cancelled');
    if (D) itSet('idle', idle.rail == null ? 'skip' : 'done', idle.rail == null ? 'This car does not report rail pressure' : idle.rail.toFixed(1) + ' MPa average · swing ' + idle.spread.toFixed(0) + ' %');
    else itSet('idle', idle.b1 == null ? 'skip' : 'done', idle.b1 == null ? 'Fuel trims not reported' : 'Bank 1 total ' + fmtTrim(idle.b1) + (idle.b2 != null ? ' · Bank 2 ' + fmtTrim(idle.b2) : ''));
    itSet('rev', 'run', 'Raise to about 2,500 rpm and hold');
    if (isDemo()) setTimeout(() => { if (state.t && state.itRun) state.t.rpmHold = 2500; }, 1200);
    let t0 = Date.now(), inband = 0;
    while (ok() && Date.now() - t0 < 30000 && inband < 4){ const r = await readPid('0C').catch(() => null); if (r == null) break; inband = r > 2000 && r < 3300 ? inband + 1 : 0; itSet('rev', 'run', 'Raise to about 2,500 rpm and hold · now ' + Math.round(r) + ' rpm'); await sleep(200); }
    if (!ok()) throw new Error('Cancelled');
    if (inband >= 4){ const rev = await trims(10, 'rev'); R.rev = rev.b1; R.rev2 = rev.b2; R.railR = rev.rail; R.sprR = rev.spread;
      if (D) itSet('rev', 'done', rev.rail == null ? 'not reported' : rev.rail.toFixed(1) + ' MPa average · swing ' + rev.spread.toFixed(0) + ' %');
      else itSet('rev', 'done', rev.b1 == null ? 'not reported' : 'Bank 1 total ' + fmtTrim(rev.b1) + (rev.b2 != null ? ' · Bank 2 ' + fmtTrim(rev.b2) : '')); }
    else itSet('rev', 'skip', 'Engine speed not held – idle result only');
    // ---- verdict ----
    const out = []; let cls = 'ok', short = 'Good';
    const lvl = (c) => { if (c === 'bad' || (c === 'warn' && cls === 'ok')) cls = c; };
    if (R.mis){
      const vals = Object.values(R.mis), worst = Math.max(...vals);
      const bad = Object.entries(R.mis).filter(([, v]) => v >= 5 && v === worst);
      if (bad.length && worst >= 5){ lvl('bad'); bad.forEach(([c, v]) => out.push(['bad', `Cylinder ${c}: ${v} misfires`, D ? `Much higher than the others. Do an injector back-leak test and check the glow plug of cylinder ${c}. If you swap injectors, write the correct injector codes afterwards.` : `Much higher than the others. Swap this cylinder\u2019s injector with a neighbour (or coil/plug first – cheaper). If the misfire moves with the injector, the injector is faulty or clogged.`])); short = 'Cylinder ' + bad.map(b => b[0]).join(', '); }
      else out.push(['ok', 'All cylinders firing evenly', 'No cylinder shows a misfire problem.']);
    }
    const judge = (i, r, bank) => {
      if (i == null) return;
      const hiI = i > 10, loI = i < -10, hiR = r != null && r > 10, loR = r != null && r < -10;
      if (hiI && r != null && !hiR){ lvl('warn'); out.push(['warn', `${bank}: lean at idle only (${fmtTrim(i)})`, 'Typical of an air (vacuum) leak – check intake hoses, PCV and brake booster hose. Injectors are probably OK.']); if (short === 'Good') short = 'Air leak?'; }
      else if (hiI || hiR){ lvl(i > 20 || (r || 0) > 20 ? 'bad' : 'warn'); out.push(['warn', `${bank}: running lean (${fmtTrim(i)}${r != null ? ' idle, ' + fmtTrim(r) + ' at 2,500' : ''})`, 'Lean at all speeds points to clogged / weak injectors, low fuel pressure or a dirty MAF sensor. Clean the injectors and check fuel pressure.']); if (short === 'Good') short = 'Lean'; }
      else if (loI || loR){ lvl(i < -20 || (r || 0) < -20 ? 'bad' : 'warn'); out.push(['warn', `${bank}: running rich (${fmtTrim(i)}${r != null ? ' idle, ' + fmtTrim(r) + ' at 2,500' : ''})`, 'Too much fuel – a leaking / dripping injector, high fuel pressure or a stuck purge valve.']); if (short === 'Good') short = 'Rich'; }
      else out.push(['ok', `${bank}: fuel mixture normal (${fmtTrim(i)}${r != null ? ' idle, ' + fmtTrim(r) + ' at 2,500' : ''})`, 'Total fuel trim within ±10 % – injectors are delivering the right amount of fuel.']);
    };
    if (D){
      if (R.railI == null) out.push(['warn', 'Rail pressure not reported', 'This diesel does not share rail pressure over standard OBD. Use the injector back-leak test to check injectors.']);
      else {
        const jr = (avg, spr, where, lo) => {
          if (avg < lo){ lvl('bad'); out.push(['bad', `Low rail pressure ${where} (${avg.toFixed(1)} MPa)`, 'Clogged fuel filter, air in fuel, weak supply / high-pressure pump, or injectors leaking back too much. Replace the filter, bleed air, then do a back-leak test.']); if (short === 'Good') short = 'Low rail'; }
          else if (spr > 15){ lvl('warn'); out.push(['warn', `Rail pressure unsteady ${where} (swings ${spr.toFixed(0)} %)`, 'Air or water in the fuel, a sticking pressure regulator, or an injector leaking back. Drain the filter and do a back-leak test.']); if (short === 'Good') short = 'Unsteady rail'; }
          else out.push(['ok', `Rail pressure good ${where} (${avg.toFixed(1)} MPa, swing ${spr.toFixed(0)} %)`, 'Pressure is steady – the pump and injectors are holding pressure.']);
        };
        jr(R.railI, R.sprI, 'at idle', 20);
        if (R.railR != null) jr(R.railR, R.sprR, 'at 2,500 rpm', 40);
      }
    } else { judge(R.idle, R.rev, 'Bank 1'); judge(R.idle2, R.rev2, 'Bank 2'); }
    if (R.idle != null && R.idle2 != null && Math.abs(R.idle - R.idle2) > 10){ lvl('warn'); out.push(['warn', 'Banks are different', 'One side of the engine is much leaner/richer – check injectors and intake gasket on that bank.']); }
    const head = cls === 'ok' ? ['ok', mode === 'trim' ? 'Fuel system looks good' : 'Injectors look good', D ? 'Diesel fuel system: no sign of a leaking or weak injector.' : 'No sign of a clogged, leaking or weak injector.'] : cls === 'warn' ? ['warn', 'Something to check', 'See the details below.'] : ['bad', 'Problem found', 'See the details below.'];
    $('#itOut').innerHTML = verdictHTML(...head) + out.map(o => verdictHTML(...o)).join('') + `<div class="row" style="margin-top:12px"><button class="btn small" data-guide="P0201">Injector guide</button><button class="btn small" data-guide="P0171">Lean guide</button><button class="btn small" data-guide="P0172">Rich guide</button></div>`;
    const all = load('injtests', []); all.unshift({ key:vinKey(), date:new Date().toISOString(), mode, idle: D ? R.railI : R.idle, rev: D ? R.railR : R.rev, diesel: D, mis:R.mis, cls, short: cls === 'ok' ? 'Good' : short });
    store('injtests', all.slice(0, 60)); renderInjHist();
  }catch(e){ $('#itInfo').textContent = e.message === 'Cancelled' ? 'Cancelled' : e.message; if (e.message !== 'Cancelled') toast(e.message, true); }
  finally{ state.itRun = false; state.busy = false; if (isDemo() && state.t) state.t.rpmHold = null; $('#itStart').disabled = false; $('#itStop').disabled = true; }
}


/* ---------- scanned-result actions: clear codes, scan again, share ---------- */
function showHealthResult(R){
  $('#hOut').innerHTML = healthHTML(R, true) + '<div id="hClearRes"></div>';
  $$('#hOut [data-act]').forEach(b => b.onclick = () => healthJump(b.dataset.act, b.dataset.arg));
}
function resBarHTML(R){
  const n = healthFaults(R).length;
  return `<div class="resbar" id="resBar">
    <button class="btn danger" id="rbClear" ${n ? '' : 'disabled'}>${ic('clear', 18)}${n ? 'Clear fault codes (' + n + ')' : 'No codes to clear'}</button>
    <button class="btn primary" id="rbAgain">${ic('scan', 18)}Scan again</button>
    <span class="grow"></span>
    <button class="btn wa" id="rbShare">${ic('share', 18)}WhatsApp</button>
    <button class="btn" id="rbSave">${ic('report', 18)}Save report</button>
    <button class="btn" id="rbPrint">Print / PDF</button></div>`;
}
function bindResBar(R){
  $('#rbClear').onclick = () => clearAllFaults(R);
  $('#rbAgain').onclick = () => { $('#btnHealthRun').hidden = false; runHealth(); };
  $('#rbShare').onclick = () => $('#btnHealthShare').click();
  $('#rbSave').onclick = saveHealth; $('#rbPrint').onclick = printHealth;
}
async function clearAllFaults(R){
  if (!needConn(() => clearAllFaults(R))) return;
  const F = healthFaults(R);
  const engine = F.some(f => /^P/.test(f.code)) || !!(R.codes && (R.codes.stored.length || R.codes.pending.length));
  const mods = (R.modules || []).filter(m => m.codes && m.codes.length && m.tx !== 0x7E0);
  const where = [engine ? 'Engine' : '', ...mods.map(m => m.name)].filter(Boolean);
  const ok = await confirmBox('Clear ' + F.length + ' fault code' + (F.length > 1 ? 's' : '') + '?',
    'From: ' + (where.join(', ') || 'Engine') + '. Engine OFF, ignition ON. Fix the faults first – a fault that is still there comes back after the next drive. Clearing also resets readiness monitors, so the car needs a drive cycle before a PUC test.', 'Clear codes');
  if (!ok) return;
  const btn = $('#rbClear'); btn.disabled = true; btn.innerHTML = ic('clear', 18) + 'Clearing…';
  const res = [];
  try{
    await withBusy(async () => {
      if (engine || !mods.length){
        const r = await state.elm.send('04', 8000).catch(e => [String(e.message)]);
        res.push(['Engine', parseMessages(r).some(m => m.startsWith('44')), 'Car refused – try with engine off, ignition on']);
      }
      if (mods.length){
        await udsBegin();
        try{
          for (const mm of mods){
            const m = (state.modules || []).find(x => x.tx === mm.tx) || mm;
            const r = await udsReq(m, '14FFFFFF', 8000).catch(() => null);
            res.push([mm.name, !!(r && r[0] === 0x54), !r ? 'Module did not answer' : r[0] === 0x7F ? 'Refused: ' + nrcText(r[2]) : 'No confirmation']);
          }
        } finally { await udsEnd().catch(() => {}); }
      }
    });
  }catch(e){ toast('Clear failed: ' + e.message, true); }
  state.lastCodes = null; readStatus().catch(() => {});
  const good = res.filter(r => r[1]).length;
  $('#hClearRes').innerHTML = `<div class="verdict ${good === res.length ? 'ok' : 'warn'} clearres"><b>${good === res.length ? 'Fault codes cleared' : 'Some codes could not be cleared'}</b>
    <table style="margin:6px 0"><tbody>${res.map(([n, okk, why]) => `<tr><td>${esc(n)}</td><td>${okk ? '<span class="pill ok">Cleared</span>' : '<span class="pill bad">' + esc(why) + '</span>'}</td></tr>`).join('')}</tbody></table>
    <span class="muted">Run the check again to confirm. Codes that come straight back mean the fault is still there.</span>
    <div class="row" style="margin:10px 0 0"><button class="btn primary" id="crAgain">${ic('scan', 18)}Scan again now</button></div></div>`;
  $('#crAgain').onclick = () => $('#rbAgain').click();
  $('#hClearRes').scrollIntoView({ behavior:'smooth', block:'center' });
  btn.innerHTML = ic('check', 18) + 'Codes cleared';
  const hist = load('history', []); hist.unshift({ type:'clear', date:new Date().toISOString(), veh:R.veh, reg:R.reg, cust:R.cust, vin:R.info && R.info.vin, stored:[], pending:[] }); store('history', hist.slice(0, 200));
  if (R.reg) garageLogScan(R.reg, { type:'clear', date:new Date().toISOString(), text:'Fault codes cleared (' + F.map(f => f.code).slice(0, 12).join(', ') + ')' }, {});
  toast(good === res.length ? 'Fault codes cleared' : 'Some codes could not be cleared', good !== res.length);
}

function updBatChip(){
  const v = state.values.volt, c = $('#chipBat'); if (!c) return;
  const running = (state.values['0C'] || 0) > 400;
  const low = v != null && v > 3 && (running ? v < 13.0 : v < 12.0);
  c.classList.toggle('show', low); c.classList.toggle('bad', low && (running ? v < 12.5 : v < 11.6));
  if (low) c.innerHTML = '<span class="lg">' + (running ? 'Not charging ' : 'Low battery ') + '</span>' + v.toFixed(1) + ' V';
}
/* ---------- home ---------- */
function timeAgo(d){
  const t = new Date(d); if (isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if (h < 24) return h + ' h ago';
  const dd = Math.round(h / 24); if (dd < 7) return dd + ' day' + (dd > 1 ? 's' : '') + ' ago';
  return t.toLocaleDateString();
}
function renderHome(){
  if (!$('#hxConn')) return;
  const hr = new Date().getHours();
  const v = state.vehicle;
  $('#homeLast').innerHTML = v && !state.connected ? `<button class="lrow" id="hlGo"><span class="lic">${ic('car')}</span><span class="lt"><b>Continue: ${esc(vehLabel(v))}</b><small>${v.vin ? 'VIN ' + esc(v.vin) : 'Back to this car\u2019s diagnosis'}</small></span><span class="chev">${ic('chev')}</span></button>` : '';
  const b = $('#hlGo'); if (b) b.onclick = () => go('vehicle');
  // connection box (replaces Smart Diagnosis)
  const volt = state.values && state.values.volt;
  const vcls = volt == null ? '' : volt < 11.8 ? 'bad' : volt < 12.3 ? 'warn' : 'ok';
  const deco = '<svg class="deco" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2"><circle cx="100" cy="100" r="92"/><circle cx="100" cy="100" r="70" stroke-dasharray="3 7"/><path d="M40 140a70 70 0 11120 0" stroke-width="8" stroke-linecap="round"/><path d="M100 100l38-30" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="100" r="8" fill="currentColor"/></svg>';
  const bleOk = BleTransport.supported(), serOk = SerialTransport.supported() || UsbTransport.supported();
  $('#hxConn').innerHTML = deco + (state.connected ? `
    <div class="cb-top"><span class="bigdot on"></span><span class="st">Connected</span></div>
    <div class="cb-sub">${state.vehicle ? esc(vehLabel(state.vehicle)) + (state.vehicle.vin ? ' · VIN ' + esc(state.vehicle.vin) : '') : 'Adapter ready – open the diagnosis to identify the car.'}</div>
    <div class="cb-live"><div><div class="kicker">Battery</div><div class="big" style="color:var(--${vcls || 'text'})">${volt != null ? volt.toFixed(1) : '--'}<small>V</small></div></div>
      <div class="meta"><span>Adapter</span><span>${esc(state.t ? state.t.name : 'Adapter')}</span><span>Protocol</span><span>${esc(state.protocol || 'Auto')}</span><span>Sensors</span><span>${state.supported.size}</span></div></div>
    <div class="cb-foot"><button class="btn primary" id="cbOpen">${ic('car', 18)} Open diagnosis</button><button class="btn" id="cbDisc">Disconnect</button></div>` : `
    <div class="cb-top"><span class="bigdot"></span><span class="st">Connect to the car</span></div>
    <div class="cb-sub">${esc(hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening')}${state.settings.garage ? ' · ' + esc(state.settings.garage) : ''}. Plug the adapter into the OBD port, switch the ignition ON and choose how it connects. REVIX reads the VIN and opens the car automatically.</div>
    <div class="cb-ways">
      <button class="cb-way gold" data-cw="ble" ${bleOk ? '' : 'disabled'}><span class="bi">${ic('bt', 24)}</span><span><b>Bluetooth</b><small>${bleOk ? 'ELM327 Bluetooth adapter' : 'Use Chrome on Android'}</small></span></button>
      <button class="cb-way" data-cw="serial" ${serOk ? '' : 'disabled'}><span class="bi">${ic('usb', 24)}</span><span><b>USB cable</b><small>${serOk ? 'ELM327 USB cable via OTG' : 'Not available in this browser'}</small></span></button>
      <button class="cb-way" data-cw="demo"><span class="bi">${ic('play', 24)}</span><span><b>Demo</b><small>Try every screen without a car</small></span></button>
    </div>
    <div class="cb-foot"><span class="muted" style="font-size:13px">Car without VIN, or no adapter with you?</span><button class="btn small" id="cbManual">${ic('grid', 16)} Choose car manually</button><span class="muted" style="margin-left:auto;font-size:12px">REVIX ${REVIX_VERSION}</span></div>`);
  $$('#hxConn [data-cw]').forEach(x => x.onclick = () => connect(x.dataset.cw));
  const mb = $('#cbManual'); if (mb) mb.onclick = () => launch('local');
  const ob = $('#cbOpen'); if (ob) ob.onclick = () => state.vehicle && state.vehicle.brand ? (state.stack = ['home'], go('vehicle')) : autoDetect();
  const db = $('#cbDisc'); if (db) db.onclick = () => $('#btnConnect').click();
  const hist = load('history', []);
  // recent
  $('#hxRecent').innerHTML = hist.length ? hist.slice(0, 5).map(r => {
    const n = (r.stored || []).length + (r.pending || []).length;
    const pill = r.type === 'health' && r.score != null
      ? `<span class="pill ${r.score >= 80 ? 'ok' : r.score >= 60 ? 'warn' : 'bad'}">${r.score}/100</span>`
      : r.type === 'clear' ? '<span class="pill">Cleared</span>' : `<span class="pill ${n ? 'bad' : 'ok'}">${n ? n + ' fault' + (n > 1 ? 's' : '') : 'No faults'}</span>`;
    return `<button class="hx-r" data-go3="reports"><span class="ri">${ic(r.type === 'health' ? 'heart' : 'list', 20)}</span><span class="rt"><b>${esc(r.reg || r.veh || 'Vehicle')}${r.reg && r.veh ? ' · ' + esc(r.veh) : ''}</b><small>${r.type === 'health' ? 'Health check' : r.type === 'clear' ? 'Codes cleared' : 'Scan'}${r.cust ? ' · ' + esc(r.cust) : ''} · ${esc(timeAgo(r.date))}</small></span>${pill}</button>`;
  }).join('') : `<div class="hx-empty"><b>No diagnoses yet</b>Your health checks and scans will appear here.</div>`;
  $$('#v-home [data-go3]').forEach(x => x.onclick = () => launch(x.dataset.go3));
}
function applyTheme(t){
  if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  const btn = $('#btnTheme'); if (btn) btn.innerHTML = ic(t === 'light' ? 'moon' : 'sun', 20);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'light' ? '#ffffff' : '#0a0e13';
  if (state.view === 'graph' && typeof renderGraph === 'function') renderGraph();
}
function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

/* ---------- system selection + functions (ThinkDiag-style flow) ---------- */
function engineStatus(){
  const c = state.lastCodes; if (!c) return ['','Not read'];
  const n = c.stored.length + c.pending.length;
  return n ? ['bad', 'Fault ' + n] : ['ok', 'Normal'];
}
function modStatus(m){
  if (m.err && !m.codes) return ['', 'No response'];
  if (!m.codes) return ['', 'Not read'];
  const n = m.codes.filter(c => c.st & 0x0D).length;
  return n ? [m.codes.some(c => c.st & 0x01) ? 'bad' : 'warn', 'Fault ' + n] : ['ok', 'Normal'];
}
function renderModules(){
  const list = (state.modules || []).filter(m => m.tx !== 0x7E0);
  $('#btnReadAllMods').disabled = !(state.modules && state.modules.length);
  const [ec, et] = engineStatus();
  const rank = c => ({ bad:0, warn:1, ok:2 }[c] ?? 3);
  list.sort((a, b) => rank(modStatus(a)[0]) - rank(modStatus(b)[0]));
  let html = `<button class="lrow" data-sys="engine" style="order:${rank(ec)}"><span class="lic">${ic('engine')}</span><span class="lt"><b>Engine · OBD-II</b><small>Codes, data stream, freeze frame, readiness, monitor tests</small></span><span class="pill ${ec}">${et}</span><span class="chev">${ic('chev')}</span></button>`;
  html += list.map(m => { const [c, t] = modStatus(m); const i = state.modules.indexOf(m);
    return `<button class="lrow" data-mi="${i}" style="order:${rank(c)}"><span class="lic">${ic('module')}</span><span class="lt"><b>${esc(modName(m))}</b><small>Address 0x${hex3(m.tx)}${m.sysName ? ' · ' + esc(m.sysName) : ''}</small></span><span class="pill ${c}">${t}</span><span class="chev">${ic('chev')}</span></button>`; }).join('');
  if (!list.length) html += `<div class="card empty" style="padding:18px;order:5">Tap <b>Search modules</b> to find ABS, airbag, body and other modules.</div>`;
  html += `<button class="lrow" data-sys="battery" style="order:9"><span class="lic">${ic('battery')}</span><span class="lt"><b>Battery & charging</b><small>Voltage and alternator check</small></span><span class="chev">${ic('chev')}</span></button>`;
  $('#modList').innerHTML = html;
  $$('#modList [data-mi]').forEach(b => b.onclick = () => openSys({ kind:'module', i:+b.dataset.mi }));
  $$('#modList [data-sys]').forEach(b => b.onclick = () => b.dataset.sys === 'battery' ? batteryCheck() : openSys({ kind:'engine' }));
}
const LOCK_MSG = 'Needs the brand\'s licensed diagnostic data – planned for a later REVIX version.';
function openSys(sys){
  state.curSys = sys;
  let name, sub, fns;
  if (sys.kind === 'engine'){
    name = 'Engine · OBD-II'; sub = state.protocol || 'Standard OBD-II';
    fns = [
      ['info','Version information','VIN, ECU name, calibration ID', () => launch('info')],
      ['code','Read fault code','Stored, pending and permanent codes', () => launch('codes')],
      ['clear','Clear fault code','Turns off the check engine light', () => launch('clearcodes')],
      ['list','Read data stream','Choose sensors and view live values', () => launch('live')],
      ['gauge','Live gauges','Dashboard view of key sensors', () => launch('dash')],
      ['chart','Graph','Up to 4 sensors on one chart', () => launch('graph')],
      ['snow','Freeze frame','Sensor snapshot when the fault was saved', () => launch('freeze')],
      ['check','Readiness · I/M','Emission monitors · PUC check', () => launch('ready')],
      ['wave','Monitor tests','Misfire count per cylinder, catalyst, O2', () => launch('mode6')],
      ['inj','Injector codes','Save, read, write where allowed', () => launch('injector')],
      ['wrench','Actuation test', LOCK_MSG, null],
      ['gear','Special functions', LOCK_MSG, null]
    ];
  } else {
    const m = state.modules[sys.i]; name = modName(m); sub = 'Address 0x' + hex3(m.tx) + ' → 0x' + hex3(m.rx);
    const open = act => () => { state.curMod = m; openModule(sys.i); modAction(act); };
    fns = [
      ['list','All monitored items','Every circuit and component it checks · OK / fault / not tested', open('items')],
      ['info','Version information','Part number, software, serial', open('info')],
      ['code','Read fault code','Codes stored in this module', open('codes')],
      ['clear','Clear fault code','Clears this module\'s codes', open('clear')],
      ['chart','Read data stream', LOCK_MSG, null],
      ['wrench','Actuation test', LOCK_MSG, null],
      ['gear','Special functions', LOCK_MSG, null]
    ];
  }
  $('#sysHead').innerHTML = `<span class="lic" style="width:48px;height:48px;border-radius:14px;background:var(--panel2);display:flex;align-items:center;justify-content:center;color:var(--accent)">${ic(sys.kind === 'engine' ? 'engine' : 'module', 26)}</span><div style="flex:1;min-width:0"><div class="vt">${esc(name)}</div><div class="muted">${esc(sub)}</div></div>`;
  $('#fnList').innerHTML = fns.map(([icn, t, d, fn], k) => `<button class="lrow ${fn ? '' : 'locked'}" data-fn="${k}"><span class="lic">${ic(icn)}</span><span class="lt"><b>${esc(t)}</b><small>${esc(d)}</small></span><span class="chev">${ic(fn ? 'chev' : 'lock')}</span></button>`).join('');
  $$('#fnList [data-fn]').forEach(b => b.onclick = () => { const f = fns[+b.dataset.fn][3]; if (f) f(); else toast(fns[+b.dataset.fn][1] + ': ' + LOCK_MSG, true); });
  go('sysmenu');
}

/* =========================================================
   REVIX Pro: UDS (ISO 14229) all-module access over ELM327 / STN
   ========================================================= */
const hex3 = n => n.toString(16).toUpperCase().padStart(3,'0');
const NRC = {0x10:'general reject',0x11:'service not supported',0x12:'sub-function not supported',0x13:'wrong message length',0x14:'response too long',
  0x22:'conditions not correct (check engine off / ignition on)',0x24:'request sequence error',0x31:'request out of range (wrong DID / address)',
  0x33:'security access denied – needs the brand\'s security key',0x35:'invalid key',0x36:'too many attempts',0x37:'time delay not expired',
  0x72:'general programming failure',0x7E:'not supported in this session',0x7F:'service not supported in this session'};
const nrcText = c => NRC[c] || ('error 0x' + hx(c));
function parseCanFrames(lines){
  const done = [], open = {};
  for (const raw of lines){
    if (ERR_RE.test(raw)) continue;
    const l = raw.replace(/\s+/g,'').toUpperCase();
    if (!/^[0-9A-F]{3}([0-9A-F]{2})+$/.test(l)) continue;
    const id = parseInt(l.slice(0,3), 16), b = hexBytes(l.slice(3)); if (!b.length) continue;
    const t = b[0] >> 4;
    if (t === 0){ const n = b[0] & 15; if (n) done.push({ id, data: b.slice(1, 1+n) }); }
    else if (t === 1){ open[id] = { len: ((b[0] & 15) << 8) | b[1], buf: b.slice(2) }; }
    else if (t === 2 && open[id]){
      open[id].buf.push(...b.slice(1));
      if (open[id].buf.length >= open[id].len){ done.push({ id, data: open[id].buf.slice(0, open[id].len) }); delete open[id]; }
    }
  }
  for (const id in open) if (open[id].buf.length) done.push({ id:+id, data: open[id].buf, partial:true });
  return done;
}
async function udsBegin(st){
  if (!/^[68]$/.test(state.protoNum || '')) throw new Error('All Systems Scan needs an 11-bit CAN car (protocol 6 or 8). This car uses: ' + (state.protocol || 'unknown'));
  for (const c of ['ATH1','ATCAF1','ATAT0','ATST' + (st || '64')]) await state.elm.send(c, 3000).catch(()=>{});
  state.udsSel = null;
}
async function udsEnd(){
  const e = state.elm; if (!e) return;
  for (const c of ['ATD','ATE0','ATL0','ATS0','ATH0','ATAT1','ATSP' + (state.protoNum || '0')]) await e.send(c, 3000).catch(()=>{});
  await e.send('0100', 8000).catch(()=>{});
  state.udsSel = null;
}
async function udsSelect(mod){
  const key = mod.tx + ':' + mod.rx; if (state.udsSel === key) return;
  const e = state.elm;
  await e.send('ATSH' + hex3(mod.tx), 3000);
  await e.send('ATCRA' + hex3(mod.rx), 3000).catch(()=>{});
  for (const c of ['ATFCSH' + hex3(mod.tx), 'ATFCSD300000', 'ATFCSM1']) await e.send(c, 3000).catch(()=>{});
  state.udsSel = key;
}
async function udsReq(mod, hex, timeout){
  await udsSelect(mod);
  hex = hex.replace(/\s+/g,'').toUpperCase();
  let lines;
  if (hex.length > 14){
    if (!state.stn) throw new Error('This request is longer than 7 bytes. Only genuine STN-chip adapters (e.g. OBDLink) can send it.');
    lines = await state.elm.send('STPX H:' + hex3(mod.tx) + ', D:' + hex + ', R:1', timeout || 5000);
  } else lines = await state.elm.send(hex, timeout || 5000);
  const msgs = parseCanFrames(lines).filter(m => m.id === mod.rx);
  for (const m of msgs){ if (m.data[0] === 0x7F && m.data[2] === 0x78) continue; return m.data; }
  return null;
}
const QUICK_IDS = [0x7E0,0x7E1,0x7E2,0x7E3,0x7E4,0x7E5,0x7E6,0x7E7,0x700,0x701,0x703,0x704,0x705,0x706,0x710,0x711,0x712,0x713,0x714,0x715,0x716,0x717,0x718,0x720,0x721,0x724,0x726,0x727,0x730,0x731,0x732,0x733,0x736,0x737,0x740,0x741,0x744,0x745,0x746,0x747,0x750,0x751,0x752,0x753,0x754,0x760,0x761,0x763,0x764,0x765,0x770,0x771,0x772,0x773,0x780,0x781,0x782,0x790,0x7A0,0x7A1,0x7A2,0x7A5,0x7A6,0x7B0,0x7B1,0x7B3,0x7B5,0x7B6,0x7C0,0x7C1,0x7C4,0x7C6,0x7D0,0x7D1,0x7D2,0x7D4,0x7D5,0x7D6];
const ADDR_GUESS = {0x7E0:'ECM',0x7E1:'TCM',0x7E2:'Hybrid / 2nd engine module',0x7E3:'Hybrid battery',0x760:'ABS / ESP (likely)',0x7B0:'ABS (likely)',0x7D1:'ABS / ESC (likely)',
  0x737:'Airbag (likely)',0x780:'Airbag (likely)',0x7D2:'Airbag (likely)',0x772:'Airbag (likely)',0x726:'Body control (likely)',0x750:'Body (likely)',0x770:'Body control (likely)',0x7A0:'Power steering (likely)',0x730:'Power steering (likely)',
  0x720:'Instrument cluster (likely)',0x7C0:'Instrument cluster (likely)',0x7C6:'Instrument cluster (likely)',0x740:'Door / body (likely)',0x7A6:'TPMS (likely)'};
function modStoreKey(){ return 'mods.' + ((state.vehicle && state.vehicle.vin) || state.vin || 'generic'); }
const MOD_TOK = { ECM:'Engine Control Module (ECM)', PCM:'Powertrain Control Module (PCM)', TCM:'Transmission Control Module (TCM)', BCM:'Body Control Module (BCM)', ABS:'Anti-lock Braking System (ABS)', ESP:'Electronic Stability Program (ESP)', ESC:'Electronic Stability Control (ESC)', SRS:'Supplementary Restraint System (SRS)', AIRBAG:'Airbag', METER:'Instrument Cluster (Meter)', IPC:'Instrument Panel Cluster (IPC)', EPS:'Electric Power Steering (EPS)', TPMS:'Tyre Pressure Monitoring System (TPMS)', HVAC:'Heating, Ventilation and Air Conditioning (HVAC)', AT:'Automatic Transmission (AT)', CVT:'Continuously Variable Transmission (CVT)', AMT:'Automated Manual Transmission (AMT)' };
function niceModName(raw){ const toks = String(raw || '').trim().split(/[-_\s]+/).filter(Boolean); if (!toks.some(t => MOD_TOK[t.toUpperCase()])) return raw; return toks.map(t => MOD_TOK[t.toUpperCase()] || t).join(' – '); }
function modName(m){ const custom = load(modStoreKey() + '.names', {})[m.tx]; return custom || (m.sysName ? niceModName(m.sysName) : '') || ADDR_GUESS[m.tx] || ('Module 0x' + hex3(m.tx)); }
function asciiOrHex(bytes){ const printable = bytes.length && bytes.every(c => c === 0 || (c >= 32 && c < 127)); return printable ? bytes.filter(c => c).map(c => String.fromCharCode(c)).join('').trim() : bytes.map(hx).join(' '); }

async function scanModules(full){
  if (!needConn(() => scanModules(full))) return;
  prog('#modProg', 1); $('#modInfo').textContent = 'Scanning…';
  $('#btnQuickScan').disabled = $('#btnFullScanMods').disabled = true;
  try{
    const found = await withBusy(async () => {
      await udsBegin('19');
      await state.elm.send('ATCF700', 3000).catch(()=>{}); await state.elm.send('ATCM700', 3000).catch(()=>{});
      let ids = full ? [] : QUICK_IDS;
      if (full) for (let i=0x700;i<=0x7F7;i++) if (i !== 0x7DF && !(i >= 0x7E8 && i <= 0x7EF)) ids.push(i);
      const mods = new Map();
      for (let k=0;k<ids.length;k++){
        const id = ids[k];
        $('#modInfo').textContent = `Checking 0x${hex3(id)} · ${k+1}/${ids.length} · found ${mods.size}`;
        await state.elm.send('ATSH' + hex3(id), 2000).catch(()=>{});
        const lines = await state.elm.send('3E00', 1500).catch(()=>[]);
        for (const f of parseCanFrames(lines)){
          if ((f.data[0] === 0x7E || (f.data[0] === 0x7F && f.data[1] === 0x3E)) && !mods.has(id)) mods.set(id, { tx:id, rx:f.id });
        }
      }
      await state.elm.send('ATST64', 2000).catch(()=>{});
      const list = [...mods.values()];
      for (const m of list){
        $('#modInfo').textContent = 'Reading name of 0x' + hex3(m.tx) + '…';
        const r = await udsReq(m, '22F197', 3000).catch(()=>null);
        if (r && r[0] === 0x62) m.sysName = asciiOrHex(r.slice(3));
      }
      return list;
    });
    state.modules = found;
    store(modStoreKey(), found);
    $('#modInfo').textContent = found.length ? `${found.length} modules found` : 'No modules answered. Try Full scan, or the adapter may not support raw CAN.';
    renderModules();
  }catch(e){ toast('Scan failed: ' + e.message, true); $('#modInfo').textContent = e.message; }
  finally{ await withBusy(udsEnd).catch(()=>{}); prog('#modProg', 0); $('#btnQuickScan').disabled = $('#btnFullScanMods').disabled = false; }
}
