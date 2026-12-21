async function readPid(pid){
  const fast = (state.settings.fast || state.fastOK) && state.isCAN ? '1' : '';
  const lines = await state.elm.send('01' + pid + fast, 3000);
  if (lines.some(l => /UNABLE TO CONNECT|CAN ERROR|BUS ERROR/i.test(l))) throw new Error(lines.join(' '));
  const msg = parseMessages(lines).find(m => m.startsWith('41' + pid));
  if (!msg) return null;
  const by = hexBytes(msg.slice(4));
  const def = PIDS[pid]; if (!def) return null;
  const v = def.f(by[0]||0, by[1]||0, by[2]||0, by[3]||0);
  return isFinite(v) ? v : null;
}
async function readVoltage(){
  const r = await state.elm.send('ATRV', 2000);
  const m = (r[0]||'').match(/([\d.]+)\s*V?/i);
  if (m){ state.values.volt = parseFloat(m[1]); $('#chipVolt').textContent = '· ' + state.values.volt.toFixed(1) + ' V'; updBatChip(); if (state.view === 'home') renderHome(); }
}
async function readStatus(){
  const lines = await state.elm.send('0101', 3000);
  const msgs = parseMessages(lines).filter(m => m.startsWith('4101'));
  if (!msgs.length) return null;
  let mil = false, count = 0, best = null;
  for (const m of msgs){ const b = hexBytes(m.slice(4)); if (b[0] & 0x80) mil = true; count += b[0] & 0x7F; if (!best || (b[0] & 0x7F)) best = b; }
  $('#chipMil').classList.toggle('show', mil);
  return { mil, count, bytes: best };
}
async function withBusy(fn){
  state.busy = true;
  try{ return await fn(); } finally{ state.busy = false; }
}
function parseDTCs(lines, mode){
  const codes = [];
  for (const m of parseMessages(lines)){
    if (!m.startsWith(mode)) continue;
    let d = m.slice(2);
    if (state.isCAN) d = d.slice(2);
    for (let i=0;i+4<=d.length;i+=4){
      const w = d.slice(i, i+4); if (w === '0000') continue;
      const b0 = parseInt(w.slice(0,2), 16);
      codes.push('PCBU'[b0 >> 6] + ((b0 >> 4) & 3) + w[1] + w.slice(2));
    }
  }
  return [...new Set(codes)];
}
async function readCodes(){
  const res = { stored:[], pending:[], permanent:[], status:null };
  res.status = await readStatus().catch(()=>null);
  res.stored = parseDTCs(await state.elm.send('03', 8000), '43');
  res.pending = parseDTCs(await state.elm.send('07', 8000).catch(()=>[]), '47');
  if (state.isCAN) res.permanent = parseDTCs(await state.elm.send('0A', 8000).catch(()=>[]), '4A');
  return res;
}
const MON_SPARK = ['Catalyst','Heated catalyst','Evaporative system (EVAP)','Secondary air system','A/C refrigerant','Oxygen sensor','Oxygen sensor heater','EGR / VVT system'];
const MON_DIESEL = ['NMHC catalyst','NOx / SCR aftertreatment',null,'Boost pressure',null,'Exhaust gas sensor','DPF','EGR / VVT system'];
function parseReadiness(b){
  const diesel = !!(b[1] & 0x08);
  const mons = [];
  const common = [['Misfire',0],['Fuel system',1],['Components',2]];
  for (const [n, bit] of common){ const av = (b[1] >> bit) & 1, inc = (b[1] >> (bit+4)) & 1; mons.push({ n, av, ok: av && !inc }); }
  const names = diesel ? MON_DIESEL : MON_SPARK;
  names.forEach((n, bit) => { if (!n) return; const av = (b[2] >> bit) & 1, inc = (b[3] >> bit) & 1; mons.push({ n, av, ok: av && !inc }); });
  return { diesel, mil: !!(b[0] & 0x80), count: b[0] & 0x7F, mons };
}
const FF_PIDS = ['04','05','06','07','0B','0C','0D','0E','0F','10','11','2F','42','46'];
async function readFreeze(){
  const l = await state.elm.send('020200', 5000);
  const msg = parseMessages(l).find(m => m.startsWith('420200'));
  if (!msg) return null;
  const w = msg.slice(6, 10);
  let trigger = '—';
  if (w && w !== '0000'){ const b0 = parseInt(w.slice(0,2),16); trigger = 'PCBU'[b0>>6] + ((b0>>4)&3) + w[1] + w.slice(2); }
  const rows = [];
  for (const pid of FF_PIDS){
    if (!sup(pid)) continue;
    const r = await state.elm.send('02' + pid + '00', 3000).catch(()=>[]);
    const m = parseMessages(r).find(x => x.startsWith('42' + pid));
    if (!m) continue;
    const by = hexBytes(m.slice(6)); const def = PIDS[pid];
    rows.push({ pid, n:def.n, v:def.f(by[0]||0, by[1]||0, by[2]||0, by[3]||0), u:def.u });
  }
  return { trigger, rows };
}
function asciiFrom(hex){ return hexBytes(hex).filter(c => c >= 32 && c < 127).map(c => String.fromCharCode(c)).join('').trim(); }
async function readInfo09(pid){
  const lines = await state.elm.send('09' + pid, 6000);
  const msgs = parseMessages(lines).filter(m => m.startsWith('49' + pid));
  if (!msgs.length) return '';
  let data = '';
  if (msgs.length === 1) data = msgs[0].slice(6);
  else data = msgs.map(m => m.slice(6)).join('');
  return asciiFrom(data);
}
const WMI = { MA3:'Maruti Suzuki (India)', MAL:'Hyundai (India)', MAT:'Tata Motors (India)', MA1:'Mahindra (India)', MAK:'Honda Cars India', MBJ:'Toyota Kirloskar (India)', MAJ:'Ford India', MZB:'Kia (India)',
  WVW:'Volkswagen', WBA:'BMW', WDD:'Mercedes-Benz', WAU:'Audi', JHM:'Honda (Japan)', JTD:'Toyota (Japan)', KMH:'Hyundai (Korea)', KNA:'Kia (Korea)', VF1:'Renault', TMB:'Skoda' };
const OBD_STD = {1:'OBD-II (CARB)',2:'OBD (EPA)',3:'OBD and OBD-II',4:'OBD-I',5:'Not OBD compliant',6:'EOBD (Europe)',7:'EOBD and OBD-II',8:'EOBD and OBD',9:'EOBD, OBD and OBD-II',10:'JOBD (Japan)',11:'JOBD and OBD-II',12:'JOBD and EOBD',13:'JOBD, EOBD and OBD-II',17:'EMD',18:'HD OBD-C',19:'HD OBD',20:'WWH OBD',22:'HD EOBD-I',23:'HD EOBD-I N',24:'HD EOBD-II',25:'HD EOBD-II N',28:'OBDBr-1',29:'OBDBr-2',30:'KOBD',31:'IOBD I (India)',32:'IOBD II (India)',33:'HD EOBD-IV'};
const FUEL = {1:'Petrol',2:'Methanol',3:'Ethanol',4:'Diesel',5:'LPG',6:'CNG',7:'Propane',8:'Electric',9:'Bi-fuel petrol',10:'Bi-fuel methanol',11:'Bi-fuel ethanol',12:'Bi-fuel LPG',13:'Bi-fuel CNG',15:'Bi-fuel electric',17:'Hybrid petrol',19:'Hybrid diesel',20:'Hybrid electric'};
async function readByte(pid){ const l = await state.elm.send('01'+pid, 3000); const m = parseMessages(l).find(x => x.startsWith('41'+pid)); return m ? parseInt(m.slice(4,6),16) : null; }
async function readInfo(){
  const info = {};
  info.vin = await readInfo09('02').catch(()=> '');
  if (info.vin.length > 17) info.vin = info.vin.slice(-17);
  info.cal = await readInfo09('04').catch(()=> '');
  info.ecu = await readInfo09('0A').catch(()=> '');
  if (sup('1C')){ const v = await readByte('1C').catch(()=>null); if (v!=null) info.std = OBD_STD[v] || ('Code ' + v); }
  if (sup('51')){ const v = await readByte('51').catch(()=>null); if (v!=null) info.fuel = FUEL[v] || ('Code ' + v); }
  await readVoltage().catch(()=>{});
  state.vin = info.vin;
  return info;
}
function vinYear(vin){
  const c = vin[9]; const codes = 'ABCDEFGHJKLMNPRSTVWXY123456789';
  const i = codes.indexOf(c); if (i < 0) return '';
  const y1 = 1980 + i, y2 = y1 + 30, now = new Date().getFullYear() + 1;
  return y2 <= now ? y2 + ' (or ' + y1 + ')' : String(y1);
}

/* =========================================================
   Polling loop
   ========================================================= */
const DASH_FAST = ['0C','0D'];
const DASH_SLOW_P = ['05','04','11','0F','10','06','07','0E','2F','0B','42','5C'];
const DASH_SLOW_D = ['05','04','0B','59','23','22','10','0F','2C','5E','42','5C','2F'];

async function pollLoop(){
  if (state.polling) return;
  state.polling = true; let cycle = 0;
  while (state.connected){
    if (state.busy || document.hidden){ await sleep(150); continue; }
    let list = [];
    if (state.view === 'dash'){
      list = DASH_FAST.filter(sup);
      const slow = (isDiesel() ? DASH_SLOW_D : DASH_SLOW_P).filter(sup);
      for (let k=0;k<3 && slow.length;k++) list.push(slow[(cycle*3 + k) % slow.length]);
    } else if (state.view === 'live') list = [...state.liveSel].filter(sup);
    else if (state.view === 'graph') list = state.graphPids.filter(p => p && sup(p));
    else { await sleep(250); continue; }
    list = [...new Set(list)];
    if (state.multiOK && list.length > 1){
      const batchable = list.filter(p => PLEN[p]), solo = list.filter(p => !PLEN[p]);
      for (let i = 0; i < batchable.length && state.connected && !state.busy; i += 6){
        const grp = batchable.slice(i, i + 6);
        try{
          const r = await readPidsBatch(grp);
          if (!Object.keys(r).length){ if (++state.batchMiss > 3){ state.multiOK = false; toast('Switched to one-by-one reading'); } }
          else state.batchMiss = 0;
          for (const [p, v] of Object.entries(r)) setValue(p, v);
          state.errStreak = 0;
        }catch(e){ state.errStreak++; await sleep(100); }
      }
      list = solo;
    }
    for (const pid of list){
      if (!state.connected || state.busy) break;
      try{
        const v = await readPid(pid);
        state.errStreak = 0;
        if (v != null) setValue(pid, v);
      }catch(e){
        state.errStreak++;
        if (state.errStreak === 8) toast('Adapter is not answering. Check the plug and ignition.', true);
        if (state.errStreak > 20){ await disconnect(); break; }
        await sleep(100);
      }
    }
    if (!state.connected) break;
    if (cycle % 20 === 5 && !state.busy) await readVoltage().catch(()=>{});
    if (cycle % 60 === 30 && !state.busy) await readStatus().catch(()=>{});
    if (state.logging) logRow();
    renderView();
    cycle++;
    if (+state.settings.delay) await sleep(+state.settings.delay);
    if (!list.length) await sleep(300);
  }
  state.polling = false;
}
function setValue(pid, v){
  state.values[pid] = v;
  const mm = state.minmax[pid] || (state.minmax[pid] = {min:v, max:v});
  if (v < mm.min) mm.min = v; if (v > mm.max) mm.max = v;
  const h = state.history[pid] || (state.history[pid] = []);
  h.push([Date.now(), v]);
  const cut = Date.now() - 120000;
  while (h.length && h[0][0] < cut) h.shift();
}

/* =========================================================
   Dashboard
   ========================================================= */
const GAUGES = [
  {pid:'0C', label:'RPM', min:0, max:8000, red:6000, div:1, dec:0},
  {pid:'0D', label:'Speed', min:0, max:200, unit:'km/h', dec:0},
  {pid:'05', label:'Coolant', min:40, max:130, red:105, unit:'°C', dec:0},
  {pid:'04', label:'Engine load', min:0, max:100, unit:'%', dec:0}
];
const TILES = ['11','42','0F','10','06','07','0E','0B','2F','5C'];
const ARC = 'M 43.43 156.57 A 80 80 0 1 1 156.57 156.57';
function buildDash(){
  $('#gauges').innerHTML = GAUGES.map(g => `
    <div class="card gauge" id="g-${g.pid}">
      <svg viewBox="0 0 200 175">
        <path d="${ARC}" fill="none" style="stroke:var(--line)" stroke-width="14" stroke-linecap="round" pathLength="100"/>
        <path class="garc" d="${ARC}" fill="none" stroke="var(--accent)" stroke-width="14" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" style="transition:stroke-dashoffset .35s ease"/>
        <text x="100" y="105" text-anchor="middle" class="gv">—</text>
        <text x="100" y="128" text-anchor="middle" class="gu">${g.unit || 'rpm'}</text>
        <text x="40" y="172" text-anchor="middle" class="gl">${g.min}</text>
        <text x="160" y="172" text-anchor="middle" class="gl">${g.max}</text>
      </svg>
      <div class="gname">${g.label}</div>
    </div>`).join('');
  $('#tiles').innerHTML = TILES.map(p => `<div class="card tile" id="t-${p}"><div class="tl">${PIDS[p].n}</div><div class="tv">—<small>${PIDS[p].u}</small></div></div>`).join('');
}
function renderDash(){
  for (const g of GAUGES){
    const el = $('#g-' + g.pid); const v = state.values[g.pid];
    if (state.connected && state.supported.size && !sup(g.pid)){ el.querySelector('.gv').textContent = 'n/a'; continue; }
    if (v == null) continue;
    const pct = Math.max(0, Math.min(1, (v - g.min) / (g.max - g.min)));
    const arc = el.querySelector('.garc');
    arc.setAttribute('stroke-dashoffset', String(100 - pct*100));
    arc.setAttribute('stroke', g.red && v >= g.red ? 'var(--bad)' : (g.pid==='05' && v >= 100 ? 'var(--warn)' : 'var(--accent)'));
    el.querySelector('.gv').textContent = v.toFixed(g.dec);
  }
  for (const p of TILES){
    const el = $('#t-' + p); if (!el) continue;
    if (state.supported.size && !sup(p)){ el.style.display = 'none'; continue; }
    el.style.display = '';
    const v = state.values[p];
    el.querySelector('.tv').innerHTML = esc(fmt(p, v)) + `<small>${PIDS[p].u}</small>`;
  }
}

/* =========================================================
   Live data
   ========================================================= */
function buildLive(){
  const pids = [...state.supported].filter(p => PIDS[p]).sort();
  if (!pids.length){ $('#liveBody').innerHTML = '<tr><td colspan="7" class="empty">Connect to a car to see its sensors.</td></tr>'; return; }
  $('#liveBody').innerHTML = pids.map(p => `<tr>
    <td><input type="checkbox" data-pid="${p}" ${state.liveSel.has(p)?'checked':''} style="width:20px;height:20px"></td>
    <td>${esc(PIDS[p].n)}</td><td class="num" id="lv-${p}">—</td><td class="muted">${esc(PIDS[p].u)}</td>
    <td class="muted" id="lmin-${p}">—</td><td class="muted" id="lmax-${p}">—</td><td class="muted">01${p}</td></tr>`).join('');
  $$('#liveBody input[type=checkbox]').forEach(cb => cb.onchange = () => {
    cb.checked ? state.liveSel.add(cb.dataset.pid) : state.liveSel.delete(cb.dataset.pid);
    store('liveSel', [...state.liveSel]);
  });
}
function renderLive(){
  for (const p of state.liveSel){
    const el = $('#lv-' + p); if (!el) continue;
    el.textContent = fmt(p, state.values[p]);
    const mm = state.minmax[p];
    if (mm){ $('#lmin-' + p).textContent = fmt(p, mm.min); $('#lmax-' + p).textContent = fmt(p, mm.max); }
  }
}

/* =========================================================
   Graphs
   ========================================================= */
const COLORS = ['#c9a96e','#5fb3ff','#b48cff','#3ecf8e'];
function buildGraphSel(){
  const avail = state.supported.size ? [...state.supported].filter(p => PIDS[p]).sort() : Object.keys(PIDS);
  $('#graphSel').innerHTML = [0,1,2,3].map(i => `<select data-i="${i}" style="border-left:4px solid ${COLORS[i]}">
    <option value="">— none —</option>${avail.map(p => `<option value="${p}" ${state.graphPids[i]===p?'selected':''}>${esc(PIDS[p].n)}</option>`).join('')}</select>`).join('');
  $$('#graphSel select').forEach(s => s.onchange = () => { state.graphPids[+s.dataset.i] = s.value; store('graphPids', state.graphPids); });
}
function renderGraph(){
  const cv = $('#chart'); const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  if (cv.width !== W*dpr){ cv.width = W*dpr; cv.height = H*dpr; }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
  const now = Date.now(), span = 120000, padL = 10, padR = 10, padT = 14, padB = 22;
  ctx.strokeStyle = cssVar('--line'); ctx.lineWidth = 1; ctx.fillStyle = cssVar('--muted'); ctx.font = '11px system-ui';
  for (let i=0;i<=4;i++){ const y = padT + (H-padT-padB)*i/4; ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(W-padR,y); ctx.stroke(); }
  for (let s=0;s<=120;s+=30){ const x = padL + (W-padL-padR)*(1 - s/120); ctx.fillText(s ? '-' + s + 's' : 'now', Math.min(x, W-30), H-6); }
  const leg = [];
  state.graphPids.forEach((p, i) => {
    if (!p) return;
    const h = state.history[p] || [];
    const def = PIDS[p];
    leg.push(`<div><i style="background:${COLORS[i]}"></i>${esc(def.n)}: ${esc(fmt(p, state.values[p]))} ${esc(def.u)}</div>`);
    if (h.length < 2) return;
    let mn = Infinity, mx = -Infinity; for (const [,v] of h){ if (v<mn) mn=v; if (v>mx) mx=v; }
    if (mx - mn < 1e-6){ mx += 1; mn -= 1; }
    const pad = (mx-mn)*0.1; mn -= pad; mx += pad;
    ctx.strokeStyle = COLORS[i]; ctx.lineWidth = 2.2; ctx.beginPath();
    h.forEach(([t, v], k) => {
      const x = padL + (W-padL-padR) * (1 - (now - t)/span);
      const y = padT + (H-padT-padB) * (1 - (v - mn)/(mx - mn));
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  });
  $('#legend').innerHTML = leg.join('');
}

/* =========================================================
   Recording / CSV
   ========================================================= */
function toggleRec(){
  state.logging = !state.logging;
  if (state.logging){ state.log = []; state.logStart = Date.now(); }
  $('#btnRec').textContent = state.logging ? '■ Stop recording' : '● Start recording';
  $('#btnRecDash').textContent = state.logging ? '■ Stop & save drive' : '● Record drive';
  if (!state.logging) saveRecording();
  $('#chipRec').style.display = state.logging ? '' : 'none';
  $('#btnCsv').disabled = state.logging || !state.log.length;
}
function logRow(){
  if (state.log.length > 50000) return;
  const row = { t: ((Date.now() - state.logStart)/1000).toFixed(2) };
  for (const p of Object.keys(state.values)) if (PIDS[p]) row[p] = state.values[p];
  state.log.push(row);
  $('#recInfo').textContent = state.log.length + ' rows';
}
function exportCsv(){
  const pids = [...new Set(state.log.flatMap(r => Object.keys(r)).filter(k => PIDS[k]))].sort();
  const head = ['Time (s)', ...pids.map(p => `${PIDS[p].n} (${PIDS[p].u})`)];
  const rows = state.log.map(r => [r.t, ...pids.map(p => r[p] == null ? '' : (+r[p]).toFixed(3))]);
  const csv = [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  download(csv, 'obd-log-' + stamp() + '.csv', 'text/csv');
}
function stamp(){ const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') + '_' + String(d.getHours()).padStart(2,'0') + String(d.getMinutes()).padStart(2,'0'); }
function download(text, name, type){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* =========================================================
   Views: codes, readiness, freeze, info, report, terminal
   ========================================================= */
function codesHTML(res){
  const group = (title, list, tag) => `<h3 style="margin:18px 0 8px">${title} <span class="tag ${list.length?tag:'ok'}">${list.length}</span></h3>` +
    (list.length ? '<div class="codes">' + list.map(c => { const d = describeDTC(c); return `<div class="code ${dtcSeverity(c)==='high'?'high':''}"><div class="cc">${c}</div><div class="cd">${esc(d.text)}<div style="margin-top:6px">${d.generic?'<span class="tag">Generic</span>':'<span class="tag warn">Maker-specific</span>'}${dtcSeverity(c)==='high'?'<span class="tag bad">Fix soon</span>':''}</div>${guideBtn(c)}</div></div>`; }).join('') + '</div>'
      : '<div class="card empty">None</div>');
  const st = res.status;
  return `<div class="card"><b>Check engine light:</b> ${st ? (st.mil ? '<span class="tag bad">ON</span>' : '<span class="tag ok">OFF</span>') : '<span class="muted">unknown</span>'}
     &nbsp; <b>Codes reported by ECU:</b> ${st ? st.count : '—'}</div>` +
    group('Stored (confirmed) codes', res.stored, 'bad') + group('Pending codes', res.pending, 'warn') +
    (state.isCAN ? group('Permanent codes', res.permanent, 'warn') + '<p class="muted">Permanent codes cannot be cleared with a scanner; they go away on their own after the car confirms the fix over a few drive cycles.</p>' : '');
}
async function doReadCodes(){
  if (!needConn(doReadCodes)) return;
  prog('#codesProg', 1); $('#codesInfo').textContent = 'Reading…';
  try{
    const res = await withBusy(readCodes);
    state.lastCodes = res;
    $('#codesOut').innerHTML = codesHTML(res);
    $('#codesInfo').textContent = 'Read at ' + new Date().toLocaleTimeString();
    $('#btnReadCodes').textContent = 'Read again';
  }catch(e){ toast('Could not read codes: ' + e.message, true); $('#codesInfo').textContent = ''; }
  finally{ prog('#codesProg', 0); }
}
async function doClearCodes(){
  if (!needConn(doClearCodes)) return;
  const ok = await confirmBox('Clear fault codes?', 'Engine should be OFF with ignition ON. This turns off the check engine light, erases freeze frame data and resets readiness monitors (the car will need a drive cycle before a PUC test).', 'Clear codes');
  if (!ok) return;
  prog('#codesProg', 1);
  try{
    const r = await withBusy(() => state.elm.send('04', 8000));
    if (parseMessages(r).some(m => m.startsWith('44'))) toast('Codes cleared');
    else toast('Car refused to clear codes. Try with engine off, ignition on.', true);
    await sleep(800); prog('#codesProg', 0); await doReadCodes();
  }catch(e){ toast('Clear failed: ' + e.message, true); }
  finally{ prog('#codesProg', 0); }
}
function readyHTML(rd){
  return `<div class="card" style="margin-bottom:12px"><b>Engine type:</b> ${rd.diesel ? 'Diesel (compression ignition)' : 'Petrol (spark ignition)'} &nbsp;·&nbsp;
    <b>Check engine light:</b> ${rd.mil ? '<span class="tag bad">ON</span>' : '<span class="tag ok">OFF</span>'} &nbsp;·&nbsp; <b>Codes:</b> ${rd.count}</div>
    <div class="card" style="padding:0"><table><thead><tr><th>Monitor</th><th>Status</th></tr></thead><tbody>` +
    rd.mons.map(m => `<tr><td>${esc(m.n)}</td><td>${!m.av ? '<span class="tag">Not supported</span>' : m.ok ? '<span class="tag ok">Complete</span>' : '<span class="tag warn">Incomplete</span>'}</td></tr>`).join('') +
    '</tbody></table></div>';
}
async function doReady(){
  if (!needConn(doReady)) return;
  try{
    const st = await withBusy(readStatus);
    if (!st || !st.bytes){ $('#readyOut').innerHTML = '<div class="card empty">Car did not report readiness data.</div>'; return; }
    const rd = parseReadiness(st.bytes); state.lastReady = rd;
    $('#readyOut').innerHTML = readyHTML(rd);
  }catch(e){ toast('Readiness failed: ' + e.message, true); }
}
function freezeHTML(ff){
  if (!ff) return '<div class="card empty">No freeze frame stored (no fault has set one, or codes were cleared).</div>';
  return `<div class="card" style="margin-bottom:12px"><b>Saved because of code:</b> <span class="cc" style="font-family:monospace;font-weight:800">${esc(ff.trigger)}</span> ${ff.trigger !== '—' ? '– ' + esc(describeDTC(ff.trigger).text) : ''}</div>
    <div class="card" style="padding:0"><table><thead><tr><th>Sensor</th><th>Value</th><th>Unit</th></tr></thead><tbody>` +
    ff.rows.map(r => `<tr><td>${esc(r.n)}</td><td class="num">${esc(fmt(r.pid, r.v))}</td><td class="muted">${esc(r.u)}</td></tr>`).join('') + '</tbody></table></div>';
}
async function doFreeze(){
  if (!needConn(doFreeze)) return;
  prog('#freezeProg', 1);
  try{ const ff = await withBusy(readFreeze); state.lastFreeze = ff; $('#freezeOut').innerHTML = freezeHTML(ff); }
  catch(e){ toast('Freeze frame failed: ' + e.message, true); }
  finally{ prog('#freezeProg', 0); }
}
function infoHTML(info){
  const make = info.vin ? (WMI[info.vin.slice(0,3)] || 'Unknown (' + info.vin.slice(0,3) + ')') : '—';
  const rows = [
    ['VIN', info.vin || 'Not reported by this car'], ['Manufacturer (from VIN)', make], ['Model year (from VIN)', info.vin && info.vin.length === 17 ? (vinYear(info.vin) || '—') : '—'],
    ['Fuel type', info.fuel || '—'], ['OBD standard', info.std || '—'], ['ECU name', info.ecu || '—'], ['Calibration ID', info.cal || '—'],
    ['Protocol', state.protocol || '—'], ['Adapter', state.adapter || '—'], ['Battery voltage', state.values.volt ? state.values.volt.toFixed(1) + ' V' : '—'],
    ['Supported sensors', state.supported.size + ' PIDs']
  ];
  return rows.map(([k, v]) => `<div>${esc(k)}</div><div>${esc(v)}</div>`).join('');
}
async function doInfo(){
  if (!needConn(doInfo)) return;
  prog('#infoProg', 1);
  try{ const info = await withBusy(readInfo); state.lastInfo = info; $('#infoOut').innerHTML = infoHTML(info); }
  catch(e){ toast('Info failed: ' + e.message, true); }
  finally{ prog('#infoProg', 0); }
}

async function doFullScan(){
  if (!needConn(doFullScan)) return;
  prog('#repProg', 1); $('#btnFullScan').disabled = true;
  try{
    const scan = await withBusy(async () => {
      const info = await readInfo();
      const codes = await readCodes();
      const rd = codes.status && codes.status.bytes ? parseReadiness(codes.status.bytes) : null;
      const ff = (codes.stored.length) ? await readFreeze().catch(()=>null) : null;
      const snap = [];
      for (const p of ['0C','05','04','0F','10','11','06','07','0E','0B','42','33','2F'].filter(sup)){
        const v = await readPid(p).catch(()=>null); if (v != null) snap.push({ pid:p, n:PIDS[p].n, v, u:PIDS[p].u });
      }
      return { date: new Date().toISOString(), info, codes, rd, ff, snap, protocol: state.protocol };
    });
    scan.modules = state.lastModuleScan || null; scan.veh = vehLabel(state.vehicle); scan.cust = $('#repCust').value.trim(); scan.reg = $('#repReg').value.trim().toUpperCase(); scan.km = $('#repKm').value.trim(); scan.notes = $('#repNotes').value.trim();
    state.lastScan = scan; state.lastCodes = scan.codes; state.lastInfo = scan.info;
    $('#codesOut').innerHTML = codesHTML(scan.codes); $('#infoOut').innerHTML = infoHTML(scan.info);
    if (scan.rd) $('#readyOut').innerHTML = readyHTML(scan.rd);
    if (scan.ff) $('#freezeOut').innerHTML = freezeHTML(scan.ff);
    $('#repOut').innerHTML = '<div class="card">' + reportHTML(scan, true) + '</div>';
    $('#btnPrint').disabled = false; $('#btnSaveRep').disabled = false; $('#btnRepShare').disabled = false;
    if (scan.reg) garageLogScan(scan.reg, { type:'scan', date:scan.date, km:+scan.km || '', text:'Full scan: ' + (scan.codes.stored.length ? scan.codes.stored.length + ' fault code(s)' : 'no stored fault codes') + (scan.notes ? ' – ' + scan.notes : ''), codes:scan.codes.stored },
      { owner:scan.cust, km:scan.km, vin:scan.info && scan.info.vin, brand:state.vehicle && state.vehicle.brand, model:state.vehicle && state.vehicle.model, year:state.vehicle && state.vehicle.year });
    const hist = load('history', []);
    hist.unshift({ date: scan.date, veh: scan.veh, reg: scan.reg, cust: scan.cust, vin: scan.info.vin, stored: scan.codes.stored, pending: scan.codes.pending, mil: scan.codes.status ? scan.codes.status.mil : null });
    store('history', hist.slice(0, 200)); renderHistory();
    toast('Full scan complete');
  }catch(e){ toast('Scan failed: ' + e.message, true); }
  finally{ prog('#repProg', 0); $('#btnFullScan').disabled = false; }
}
function reportHTML(s, onScreen){
  const d = new Date(s.date);
  const c = s.codes, st = c.status;
  const codeRows = list => list.length ? list.map(x => `<tr><td><b>${x}</b></td><td>${esc(describeDTC(x).text)}</td></tr>`).join('') : '<tr><td colspan="2">None</td></tr>';
  const sty = onScreen ? '' : '';
  return `${sty}${onScreen ? '<h2 style="margin:0 0 4px">Vehicle Scan Report</h2>' : brandHeader('Vehicle Scan Report')}
  <div style="opacity:.75;margin-bottom:12px">${d.toLocaleDateString()} ${d.toLocaleTimeString()}</div>
  <table><tbody>
    <tr><th>Customer</th><td>${esc(s.cust || '—')}</td><th>Vehicle no.</th><td>${esc(s.reg || '—')}</td></tr>
    <tr><th>Vehicle</th><td colspan="3">${esc(s.veh || '—')}</td></tr>
    <tr><th>VIN</th><td>${esc(s.info.vin || '—')}</td><th>Odometer</th><td>${esc(s.km ? s.km + ' km' : '—')}</td></tr>
    <tr><th>Make</th><td>${esc(s.info.vin ? (WMI[s.info.vin.slice(0,3)] || '—') : '—')}</td><th>Fuel</th><td>${esc(s.info.fuel || '—')}</td></tr>
    <tr><th>Protocol</th><td>${esc(s.protocol)}</td><th>Battery</th><td>${state.values.volt ? state.values.volt.toFixed(1) + ' V' : '—'}</td></tr>
  </tbody></table>
  <h3>Check engine light: ${st ? (st.mil ? 'ON' : 'OFF') : 'unknown'}</h3>
  <h3>Stored fault codes</h3><table><thead><tr><th style="width:90px">Code</th><th>Meaning</th></tr></thead><tbody>${codeRows(c.stored)}</tbody></table>
  <h3>Pending fault codes</h3><table><thead><tr><th style="width:90px">Code</th><th>Meaning</th></tr></thead><tbody>${codeRows(c.pending)}</tbody></table>
  ${c.permanent && c.permanent.length ? `<h3>Permanent fault codes</h3><table><tbody>${codeRows(c.permanent)}</tbody></table>` : ''}
  ${s.rd ? `<h3>Readiness monitors</h3><table><tbody>${s.rd.mons.filter(m => m.av).map(m => `<tr><td>${esc(m.n)}</td><td>${m.ok ? 'Complete' : 'Incomplete'}</td></tr>`).join('')}</tbody></table>` : ''}
  ${s.ff ? `<h3>Freeze frame (code ${esc(s.ff.trigger)})</h3><table><tbody>${s.ff.rows.map(r => `<tr><td>${esc(r.n)}</td><td>${esc(fmt(r.pid, r.v))} ${esc(r.u)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h3>Live readings at scan time</h3><table><tbody>${s.snap.map(r => `<tr><td>${esc(r.n)}</td><td>${esc(fmt(r.pid, r.v))} ${esc(r.u)}</td></tr>`).join('') || '<tr><td>—</td></tr>'}</tbody></table>
  ${s.modules && s.modules.length ? `<h3>All systems scan</h3><table><thead><tr><th>Module</th><th>Fault codes</th></tr></thead><tbody>${s.modules.map(m => `<tr><td>${esc(m.name)}</td><td>${m.err ? 'No reply' : (m.codes && m.codes.length ? m.codes.map(c => c.code + '-' + hx(c.ftb) + ' ' + esc(describeDTC(c.code).text)).join('<br>') : 'None')}</td></tr>`).join('')}</tbody></table>` : ''}
  ${s.notes ? `<h3>Mechanic notes</h3><p>${esc(s.notes).replace(/\n/g,'<br>')}</p>` : ''}`;
}
function printReport(){ if (!state.lastScan) return; $('#printArea').innerHTML = reportHTML(state.lastScan); window.print(); }
function saveReport(){
  if (!state.lastScan) return;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Scan report</title><style>body{font:14px/1.5 Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#f2f2f2}</style></head><body>${xpHTML(reportHTML(state.lastScan))}</body></html>`;
  download(html, 'scan-' + (state.lastScan.reg || 'car') + '-' + stamp() + '.html', 'text/html');
}
function renderHistory(){
  return renderHistory2();
}
function renderHistoryOld(){
  const h = load('history', []);
  $('#histOut').innerHTML = h.length ? h.map((r, i) => `<div class="code ${r.stored && r.stored.length ? 'high' : ''}" style="align-items:center">
    <div class="cd"><b>${esc(r.reg || 'No number')}</b> ${r.veh ? '· ' + esc(r.veh) : ''} ${r.cust ? '· ' + esc(r.cust) : ''}<div class="muted" style="font-size:13px">${new Date(r.date).toLocaleString()} · VIN ${esc(r.vin || '—')}</div>
    <div style="margin-top:4px">${(r.stored||[]).map(c => `<span class="tag bad">${c}</span>`).join('')}${(r.pending||[]).map(c => `<span class="tag warn">${c}</span>`).join('')}${!(r.stored||[]).length && !(r.pending||[]).length ? '<span class="tag ok">No codes</span>' : ''}</div></div>
    <button class="btn small" data-del="${i}">Delete</button></div>`).join('') : '<div class="card empty">No saved scans yet.</div>';
  $$('#histOut [data-del]').forEach(b => b.onclick = () => { const h2 = load('history', []); h2.splice(+b.dataset.del, 1); store('history', h2); renderHistory(); });
}

function termLog(kind, text){
  const t = $('#term'); if (!t) return;
  const d = document.createElement('div'); d.className = kind;
  d.textContent = (kind === 'tx' ? '> ' : '') + text;
  t.appendChild(d);
  while (t.childNodes.length > 400) t.removeChild(t.firstChild);
  if (state.view === 'term') t.scrollTop = t.scrollHeight;
}
async function termSend(cmd){
  cmd = (cmd || $('#termIn').value).trim().toUpperCase();
  if (!cmd) return;
  if (!needConn()) return;
  $('#termIn').value = '';
  try{ await withBusy(() => state.elm.send(cmd, 10000)); }
  catch(e){ termLog('er', e.message); }
  $('#term').scrollTop = $('#term').scrollHeight;
}

/* =========================================================
   Wake lock, navigation, settings, init
   ========================================================= */
async function keepAwake(on){
  try{
    if (on && state.settings.wake && navigator.wakeLock){ state.wakeLock = await navigator.wakeLock.request('screen'); }
    else if (!on && state.wakeLock){ await state.wakeLock.release(); state.wakeLock = null; }
  }catch(e){}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.connected) keepAwake(true); });

function renderView(){
  if (state.view === 'dash') renderDash();
  else if (state.view === 'live') renderLive();
  else if (state.view === 'graph') renderGraph();
}
const TAB_OF = { home:'home', diag:'diag', brands:'diag', models:'diag', vehicle:'diag', syslist:'diag', sysmenu:'diag', module:'diag', health:'diag',
  codes:'diag', live:'diag', dash:'diag', graph:'diag', freeze:'diag', ready:'diag', info:'diag', mode6:'diag', injector:'diag',
  reports:'reports', recs:'reports', garage:'garage', gvehicle:'garage', more:'more', guide:'more', report:'more', term:'more', settings:'more' };
const VEH_VIEWS = ['sub','perf','btest','injtest','vehicle','syslist','sysmenu','module','health','codes','live','dash','graph','freeze','ready','info','mode6','injector'];
function showView(v){
  state.view = v;
  $$('main section').forEach(s => s.classList.toggle('active', s.id === 'v-' + v));
  if (v === 'graph') renderGraph();
  if (v === 'reports') renderHistory();
  if (v === 'term') $('#term').scrollTop = $('#term').scrollHeight;
  if (v === 'home'){ renderHome(); renderDue(); }
  if (v === 'syslist') renderModules();
  if (v !== 'recs') stopPlay();
  if (v !== 'perf') state.perfRun = false; if (v !== 'btest') state.btRun = false; if (v !== 'injtest') state.itRun = false;
  if (v === 'vehicle'){ renderVehCards(); renderHub(); }
  $('#btnBack').style.visibility = 'visible'; $('#btnBack').style.display = state.stack.length > 1 ? '' : 'none';
  $('#viewSub').textContent = ''; $('#lmSub').textContent = state.settings.garage || 'Pro Diagnostics';
  document.title = (v === 'home' ? '' : (VIEW_NAMES[v] || '') + ' · ') + 'REVIX Pro';
  $('main').scrollTop = 0;
  renderView();
}

/* ---------- full forms for short forms: "Body Control Module (BCM)" ---------- */
const ABBR = [
 ['OBD-II','On-Board Diagnostics'],['OBD','On-Board Diagnostics'],['ECM','Engine Control Module'],['PCM','Powertrain Control Module'],['ECU','Electronic Control Unit'],
 ['TCM','Transmission Control Module'],['BCM','Body Control Module'],['ABS','Anti-lock Braking System'],['ESP','Electronic Stability Program'],['ESC','Electronic Stability Control'],
 ['SRS','Supplementary Restraint System'],['EPS','Electric Power Steering'],['TPMS','Tyre Pressure Monitoring System'],['HVAC','Heating, Ventilation and Air Conditioning'],['A/C','Air Conditioning'],
 ['PUC','Pollution Under Control'],['UDS','Unified Diagnostic Services'],['VIN','Vehicle Identification Number'],['MAF','Mass Air Flow'],['MAP','Manifold Absolute Pressure'],
 ['EGR','Exhaust Gas Recirculation'],['EVAP','Evaporative Emission Control'],['DPF','Diesel Particulate Filter'],['VVT','Variable Valve Timing'],['I/M','Inspection and Maintenance'],
 ['DTC','Diagnostic Trouble Code'],['CAN','Controller Area Network'],['MIL','Malfunction Indicator Lamp'],['TSB','Technical Service Bulletin'],['O2','Oxygen'],
 ['NOx','Nitrogen Oxides'],['SCR','Selective Catalytic Reduction'],['NMHC','Non-Methane Hydrocarbons'],['IMA','Injector Quantity Adjustment'],['C2I','Correction to Injector'],
 ['DID','Data Identifier'],['PID','Parameter ID'],['TID','Test ID'],['BLE','Bluetooth Low Energy'],['ELM327','ELM327 OBD adapter chip'],
 ['B1S1','Bank 1 Sensor 1'],['B1S2','Bank 1 Sensor 2'],['B1S3','Bank 1 Sensor 3'],['B2S1','Bank 2 Sensor 1'],['B2S2','Bank 2 Sensor 2'],['IAC','Idle Air Control'],['TPS','Throttle Position Sensor']
].map(([a, f]) => [a, f, new RegExp('(?<![\\w(/-])' + a.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '(?![\\w)/-])')]);
ABBR.splice(ABBR.findIndex(x => x[0] === 'ELM327'), 1);
function xpString(t, seen){
  for (const [a, f, re] of ABBR){
    if (seen.has(a)) continue;
    if (t.includes('(' + a + ')')){ seen.add(a); continue; }
    if (re.test(t)){ t = t.replace(re, f + ' (' + a + ')'); seen.add(a); }
  }
  return t;
}
const XP_TITLE = 'h1,h2,h3,h4,b,strong,.vt,.frow small,summary';
const XP_SKIP = 'script,style,textarea,select,option,#term,.pill,.tag,.chip,.cc,.fc,code,svg,[data-noxp],#btnConnect';
function xpTree(root){
  if (!root) return;
  if (root.nodeType === 3){ const p = root.parentElement; if (!p || p.closest(XP_SKIP)) return; const v = xpString(root.nodeValue, new Set()); if (v !== root.nodeValue) root.nodeValue = v; return; }
  if (root.nodeType !== 1 || root.closest(XP_SKIP)) return;
  const seen = new Set(), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())){ const p = n.parentElement; if (!p || p.closest(XP_SKIP)) continue; const v = xpString(n.nodeValue, p.closest(XP_TITLE) ? new Set() : seen); if (v !== n.nodeValue) n.nodeValue = v; }
}
function xpHTML(html){ const d = document.createElement('div'); d.innerHTML = html; xpTree(d); return d.innerHTML; }
const XP_OPTS = { childList:true, characterData:true, subtree:true };
const xpObs = new MutationObserver(ms => {
  xpObs.disconnect();
  const done = new Set();
  for (const m of ms){ const t = m.target; if (done.has(t)) continue; done.add(t); xpTree(t); }
  xpObs.observe(document.body, XP_OPTS);
});
function startFullForms(){ xpTree(document.body); xpObs.observe(document.body, XP_OPTS); }

/* ---------- icons ---------- */
const ICONS = {
 back:'<path d="M15 18l-6-6 6-6"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', moon:'<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>', bt:'<path d="M7 7l10 10-5 4V3l5 4L7 17"/>', usb:'<path d="M12 3v14M9 6l3-3 3 3M8 11v2l4 3M16 9v3l-4 3"/><circle cx="12" cy="19" r="2"/>', play:'<path d="M7 4l13 8-13 8z"/>', speed:'<path d="M3.5 17a9 9 0 1117 0"/><path d="M12 14l5-6"/><path d="M7 17h.01M17 17h.01"/>', stop:'<path d="M12 3a9 9 0 100 18 9 9 0 000-18zM8 12h8"/>', bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', drop:'<path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z"/>', leaf:'<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/>', share:'<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>', compare:'<path d="M4 7h12l-3-3M20 17H8l3 3"/>', timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>', chev:'<path d="M9 6l6 6-6 6"/>',
 home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
 scan:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
 report:'<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/>',
 users:'<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4.5a4 4 0 010 7M22 21c0-3-1.6-5-4-5.6"/>',
 more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
 heart:'<path d="M2 12h4l2.5-6 4 12 2.5-6H22"/>',
 gauge:'<path d="M4 18a9 9 0 1116 0"/><path d="M12 15l4-5"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
 chart:'<path d="M3 3v18h18"/><path d="M7 15l4-5 4 3 5-7"/>',
 code:'<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
 clear:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
 snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/>',
 check:'<path d="M4 12.5l5 5L20 6.5"/>',
 wave:'<path d="M2 12c2.5-6 5-6 7.5 0s5 6 7.5 0c1.2-3 3-3.6 5-2"/>',
 inj:'<path d="M10 2h4v4h-4z"/><path d="M8.5 6h7v7l-3.5 5-3.5-5z"/><path d="M12 18v4"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
 gear:'<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
 rec:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/>',
 book:'<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5M8 7h7"/>',
 term:'<path d="M4 17l6-5-6-5M12 19h8"/>',
 vin:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10v4M13 10v4M16 10v4"/>',
 grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
 obd:'<path d="M3 8h18l-2.2 9H5.2z"/><path d="M7.5 11h.01M10.5 11h.01M13.5 11h.01M16.5 11h.01M9 14h.01M12 14h.01M15 14h.01"/>',
 bell:'<path d="M6 9a6 6 0 0112 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9M10 21h4"/>',
 module:'<rect x="5" y="5" width="14" height="14" rx="2.5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
 battery:'<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 11v2M6.5 10v4M10.5 10v4"/>',
 engine:'<path d="M3 10h2V8h3l1.5-2h5L16 8h2v2h2v-1h1.5v6H20v-1h-2v3h-3l-1.5 2h-5L7 17H5v-2H3z"/>',
 wrench:'<path d="M14.5 6.5a4 4 0 00-5.2 5.2L3 18l3 3 6.3-6.3a4 4 0 005.2-5.2l-2.7 2.7-2.3-.6-.6-2.3z"/>',
 full:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
 car:'<path d="M3 16v-3l2.2-5.5A2 2 0 017 6h10a2 2 0 011.8 1.5L21 13v3"/><path d="M3 13h18M3 16h18v2h-3v-2M6 16v2H3"/><circle cx="7" cy="13.5" r=".6"/><circle cx="17" cy="13.5" r=".6"/>'
};
function ic(n, sz){ return `<svg class="ic" viewBox="0 0 24 24" width="${sz||22}" height="${sz||22}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`; }
function hydrateIcons(root){ (root || document).querySelectorAll('i[data-ic]').forEach(i => { i.outerHTML = ic(i.dataset.ic); }); }


/* =========================================================
   v10 – connect / VIN processing screen
   ========================================================= */
const PROC_ALL = [['link','Opening adapter'],['chip','Starting adapter chip (ELM327)'],['car','Talking to the car'],['proto','Detecting protocol and sensors'],['vin','Reading VIN'],['id','Identifying vehicle']];
const PROC_ID = [['vin','Reading VIN'],['id','Identifying vehicle']];
function procOpen(title, sub, icon, steps){
  const o = $('#procOv'); o.className = 'proc show';
  $('#procTitle').textContent = title; $('#procSub').textContent = sub || '';
  $('#procIc').innerHTML = ic(icon || 'obd', 34);
  $('#procSteps').innerHTML = steps.map(([id, t]) => `<div class="pstep wait" data-ps="${id}"><span class="pd">${ic('check', 15)}</span><span class="pt">${esc(t)}<small></small></span></div>`).join('');
  $('#procEnd').innerHTML = '';
}
function procSet(id, cls, note){
  const el = $(`#procSteps [data-ps="${id}"]`); if (!el) return;
  el.className = 'pstep ' + cls;
  el.querySelector('.pd').innerHTML = cls === 'fail' ? '×' : ic('check', 15);
  if (note != null) el.querySelector('small').textContent = note;
}
function procClose(){ $('#procOv').className = 'proc'; }
function procFail(title, sub){
  const o = $('#procOv'); o.className = 'proc show fail';
  $('#procTitle').textContent = title; $('#procSub').textContent = sub || ''; $('#procIc').innerHTML = ic('code', 34);
  $('#procEnd').innerHTML = `<div class="proc-btns"><button class="btn primary" id="pfRetry">Try again</button><button class="btn" id="pfClose">Close</button></div>`;
  $('#pfRetry').onclick = () => { procClose(); $('#connModal').classList.add('show'); };
  $('#pfClose').onclick = procClose;
}
async function identifyVehicle(after){
  procSet('vin', 'run');
  let info = null;
  try{ info = await withBusy(readInfo); }catch(e){ procSet('vin', 'fail', e.message); }
  if (info){ state.lastInfo = info; $('#infoOut').innerHTML = infoHTML(info); }
  const vin = info && info.vin || '';
  procSet('vin', vin ? 'done' : 'skip', vin || 'This car does not report its VIN');
  const fd = await withBusy(() => detectFuel(info)).catch(() => ({ fuel:'', src:'' }));
  const withFuel = o => { if (fd.fuel && !(o.fuel && !o.fuelSrc)) { o.fuel = fd.fuel; o.fuelSrc = fd.src; } return o; };
  procSet('id', 'run');
  await sleep(350);
  const cur = state.vehicle;
  // Car chosen by hand: keep the choice, only add the VIN
  if (cur && !cur.auto && cur.brand && cur.brand !== 'Generic OBD-II'){
    setVehicle(withFuel(Object.assign({}, cur, vin && !cur.vin ? { vin } : {})));
    procSet('id', 'done', 'Using the car you selected: ' + vehLabel(state.vehicle));
    return procFound(state.vehicle, after);
  }
  const b = brandByVin(vin);
  const yr = vin && vin.length === 17 ? parseInt(vinYear(vin)) || '' : '';
  if (b){
    const same = cur && cur.vin === vin && cur.brand === b.name;
    setVehicle(withFuel(same ? Object.assign({}, cur) : { brand:b.name, model:'', year:yr, vin, auto:true }));
    procSet('id', 'done', b.name + (yr ? ' · ' + yr : '') + (state.vehicle.fuel ? ' · ' + FUEL_NAMES[state.vehicle.fuel] + ' engine' : ''));
    return procFound(state.vehicle, after);
  }
  procSet('id', 'skip', vin ? 'Brand not recognised from this VIN' : 'Pick the car yourself');
  state.pendingVin = vin;
  const o = $('#procOv'); o.className = 'proc show done';
  $('#procTitle').textContent = 'Connected'; $('#procSub').textContent = vin ? 'VIN ' + vin + ' – choose the brand to continue' : 'Choose the car to continue';
  $('#procIc').innerHTML = ic('check', 34);
  $('#procEnd').innerHTML = `<div class="proc-btns"><button class="btn primary" id="pfPick">Choose car</button><button class="btn" id="pfGen">Continue · engine only</button></div>`;
  $('#pfPick').onclick = () => { procClose(); state.pendingFuel = fd; renderBrands(); state.stack = ['home']; go('brands'); };
  $('#pfGen').onclick = () => { procClose(); setVehicle(withFuel({ brand:'Generic OBD-II', model:'', year:'', vin, auto:false })); state.stack = ['home']; go('vehicle'); if (after) after(); };
}
function procFound(v, after){
  const o = $('#procOv'); o.className = 'proc show done';
  $('#procTitle').textContent = 'Vehicle found'; $('#procSub').textContent = 'Opening diagnosis…';
  $('#procIc').innerHTML = ic('check', 34);
  $('#procEnd').innerHTML = `<div class="vfound"><span class="mono">${esc(mono(v.brand))}</span><div style="flex:1;min-width:0"><b>${esc(vehLabel(v))}</b><span class="muted">${v.vin ? 'VIN ' + esc(v.vin) : 'VIN not reported'}</span></div></div>
    <div class="proc-btns"><button class="btn primary" id="pfGo">Open diagnosis</button></div>`;
  let gone = false;
  const open = () => { if (gone) return; gone = true; procClose(); if (after){ after(); return; } state.stack = ['home']; go('vehicle'); };
  $('#pfGo').onclick = open;
  setTimeout(open, 1600);
}

/* =========================================================
   v10 – vehicle hub and sub-menus
   ========================================================= */
const HUB = [
  { ic:'heart', t:'Health Check', s:'Scan every system, score out of 100', go:'health', gold:1 },
  { ic:'module', t:'System Check', s:'Engine, ABS, airbag, body – pick one system', go:'syslist' },
  { ic:'code', t:'Fault Codes', s:'Read engine codes – clear them on the same screen', go:'codes', badge:'codes' },
  { ic:'gauge', t:'Live Data', s:'Gauges, sensor list, graphs', sub:'live' },
  { ic:'inj', t:'Injector', s:'Coding, working test, fuel trims', sd:'Coding, working test, rail pressure', sub:'injector' },
  { ic:'speed', t:'Performance Test', s:'0–100 km/h, overtaking, braking', sub:'perf' },
  { ic:'battery', t:'Battery & Charging', s:'Battery, cranking and alternator tests', sub:'battery' },
  { ic:'leaf', t:'Emission / PUC', s:'Readiness, catalyst, O2 sensors', sd:'Readiness, DPF, EGR, rail pressure', sub:'emission' },
  { ic:'wrench', t:'Service Functions', s:'Resets and relearns', sub:'service' },
  { ic:'info', t:'ECU Info', s:'VIN, calibration ID, ECU name', go:'info' },
  { ic:'report', t:'Report & Share', s:'Full scan report, print, WhatsApp', go:'report' },
  { ic:'rec', t:'Drive Recording', s:'Record a test drive and replay it', go:'recs' }
];
const LOCK_BRAND = 'Needs licensed brand data – planned';
const SUBS = {
  live:{ ic:'gauge', t:'Live Data', s:'Watch what the engine is doing right now', items:[
    { ic:'gauge', t:'Dashboard gauges', s:'RPM, speed, temperature and more', go:'dash' },
    { ic:'list', t:'Sensor list', s:'Every sensor this car reports', go:'live' },
    { ic:'chart', t:'Graphs', s:'Up to 4 sensors on one chart', go:'graph' },
    { ic:'snow', t:'Freeze frame', s:'Sensor snapshot when a fault was saved', go:'freeze' },
    { ic:'rec', t:'Drive recording', s:'Record and replay a test drive', go:'recs' } ] },
  injector:{ ic:'inj', t:'Injector', s:'Code injectors and check that they work', items:[
    { ic:'inj', t:'Injector coding', s:'Enter and save the IMA / QR / C2I code of each injector', go:'injector' },
    { ic:'compare', t:'Read / write codes in ECU', s:'Read the stored codes or write new ones after replacing an injector', fn:() => { launch('injector'); setTimeout(() => { const d = $('#injDid'); if (d){ d.scrollIntoView({ behavior:'smooth', block:'center' }); d.focus(); } }, 250); } },
    { ic:'wave', t:'Injector working test', s:'Misfire per cylinder + fuel trims at idle and 2,500 rpm', sd:'Misfire per cylinder + rail pressure at idle and 2,500 rpm', fn:() => openInjTest('full'), gold:1 },
    { ic:'drop', t:'Fuel trim check', s:'Lean / rich check: clogged or leaking injectors, air leaks', fn:() => openInjTest('trim'), fuel:'petrol' },
    { ic:'drop', t:'Rail pressure check', s:'Common-rail pressure at idle and 2,500 rpm – weak pump, air in fuel, leaking injector', fn:() => openInjTest('trim'), fuel:'diesel' },
    { ic:'timer', t:'Before / after cleaning', s:'Compare test results before and after injector cleaning', fn:() => openInjTest('full', true) },
    { ic:'book', t:'Injector fault guide', s:'Causes and fixes for injector circuit codes', fn:() => openGuide('P0201') },
    { ic:'stop', t:'Injector cut-out test', s:'Switch off injectors one by one (active test)', lock:LOCK_BRAND } ],
    note:'Injector working test reads the engine computer\u2019s own misfire counters and fuel corrections. A cylinder with many misfires, or fuel trims far from 0 %, points to an injector, plug, coil or air-leak problem. The active cut-out test needs each brand\u2019s licensed data.' },
  perf:{ ic:'speed', t:'Performance Test', s:'Timed tests using the car\u2019s own speed signal', items:[
    { ic:'speed', t:'0–100 km/h', s:'Full acceleration from standstill', fn:() => openPerf('acc100'), gold:1 },
    { ic:'speed', t:'0–60 km/h', s:'City pick-up from standstill', fn:() => openPerf('acc60') },
    { ic:'bolt', t:'40–80 km/h overtaking', s:'In-gear pick-up while moving', fn:() => openPerf('ovt') },
    { ic:'stop', t:'Braking 60–0 km/h', s:'Stopping time and distance', fn:() => openPerf('brk') },
    { ic:'gauge', t:'Live gauges', s:'Watch RPM, load and boost while driving', go:'dash' } ],
    note:'Do performance tests only on a closed, empty road or test track, with a second person watching the tablet. Never look at the screen while driving.' },
  battery:{ ic:'battery', t:'Battery & Charging', s:'Battery, starter and alternator', items:[
    { ic:'battery', t:'Battery quick check', s:'Voltage with engine off or running', fn:() => openBTest('rest'), gold:1 },
    { ic:'bolt', t:'Cranking test', s:'Lowest voltage while starting – weak battery or starter', fn:() => openBTest('crank') },
    { ic:'gauge', t:'Charging test', s:'Alternator output at idle and 2,000 rpm', fn:() => openBTest('chg') },
    { ic:'wrench', t:'Battery registration', s:'Tell the car a new battery is fitted (some brands)', lock:LOCK_BRAND } ] },
  emission:{ ic:'leaf', t:'Emission / PUC', s:'Check the car is ready for the PUC test', items:[
    { ic:'check', t:'Readiness monitors', s:'Ready / not ready for PUC test', go:'ready', gold:1 },
    { ic:'wave', t:'Monitor tests', s:'Catalyst, O2 sensor, EVAP and misfire self-tests', go:'mode6' },
    { ic:'chart', t:'O2 sensor graph', s:'Front and rear O2 sensors on one chart', fn:() => { state.graphPids = ['14','15', sup('0C') ? '0C' : '', '']; go('graph'); buildGraphSel && buildGraphSel(); }, fuel:'petrol' },
    { ic:'book', t:'Catalyst guide', s:'Catalytic converter efficiency fix steps', fn:() => openGuide('P0420'), fuel:'petrol' },
    { ic:'chart', t:'Rail pressure & boost graph', s:'Rail pressure, boost (MAP) and RPM on one chart', fn:() => { state.graphPids = [['59','23','22'].find(p => sup(p)) || '', sup('0B') ? '0B' : '', sup('0C') ? '0C' : '', sup('2C') ? '2C' : '']; go('graph'); buildGraphSel && buildGraphSel(); }, fuel:'diesel' },
    { ic:'book', t:'DPF guide', s:'Diesel particulate filter: soot, regeneration, sensor', fn:() => openGuide('P2002'), fuel:'diesel' },
    { ic:'book', t:'EGR guide', s:'Clogged or sticking EGR valve – very common on diesels', fn:() => openGuide('P0401'), fuel:'diesel' } ] },
  service:{ ic:'wrench', t:'Service Functions', s:'Resets and relearns after repair', items:[
    { ic:'book', t:'Idle relearn guide', s:'Manual idle relearn steps after cleaning the throttle', fn:() => openGuide('P0505'), fuel:'petrol' },
    { ic:'bolt', t:'Glow plug guide', s:'Hard cold start, white smoke – test glow plugs and relay', fn:() => openGuide('P0380'), fuel:'diesel' },
    { ic:'wrench', t:'Oil service reset', s:'Reset the service reminder', lock:LOCK_BRAND },
    { ic:'gauge', t:'Throttle body relearn', s:'Electronic throttle adaptation', lock:LOCK_BRAND },
    { ic:'grid', t:'Steering angle reset', s:'Calibrate the steering angle sensor', lock:LOCK_BRAND },
    { ic:'leaf', t:'DPF regeneration', s:'Forced diesel filter clean', lock:LOCK_BRAND, fuel:'diesel' },
    { ic:'drop', t:'ABS bleeding', s:'Bleed the ABS pump after brake work', lock:LOCK_BRAND },
    { ic:'gauge', t:'TPMS relearn', s:'Register new tyre-pressure sensors', lock:LOCK_BRAND } ],
    note:'Locked functions write settings into the car\u2019s computers, so they need each carmaker\u2019s licensed procedure data (see the Bosch / carmaker licence plan). They unlock once that data is added.' }
};
