function waNumber(phone){ let d = String(phone || '').replace(/\D/g,''); if (d.length === 10) d = '91' + d; if (d.length === 11 && d[0] === '0') d = '91' + d.slice(1); return d; }
function openWhatsApp(phone, text){ const n = waNumber(phone); window.open('https://wa.me/' + (n || '') + '?text=' + encodeURIComponent(text), '_blank'); }
async function shareFile(html, name, text, phone){
  try{
    const file = new File([html], name, { type:'text/html' });
    if (navigator.canShare && navigator.canShare({ files:[file] })){ await navigator.share({ files:[file], title:name, text }); return; }
  }catch(e){ if (e && e.name === 'AbortError') return; }
  openWhatsApp(phone, text);
}
function healthText(R){
  const H = R.health, bad = H.sys.filter(s => s.status === 'bad'), warn = H.sys.filter(s => s.status === 'warn');
  let t = `*${state.settings.garage || 'REVIX'} – Vehicle Health Report*\n${R.veh || ''}${R.reg ? ' · ' + R.reg : ''}\n${new Date(R.date).toLocaleString()}\n\n*Health score: ${H.score}/100 – ${H.grade}*\n`;
  if (bad.length) t += '\n❌ Problems:\n' + bad.map(s => '• ' + s.name + ': ' + s.issues.filter(i => i.lvl === 'bad').map(i => i.t).slice(0,3).join('; ')).join('\n');
  if (warn.length) t += '\n\n⚠️ To check:\n' + warn.map(s => '• ' + s.name).join('\n');
  if (!bad.length && !warn.length) t += '\n✅ No problems found.';
  if (state.settings.gphone) t += '\n\nCall us: ' + state.settings.gphone;
  return t;
}
function scanText(s){
  const c = s.codes;
  let t = `*${state.settings.garage || 'REVIX'} – Scan Report*\n${s.veh || ''}${s.reg ? ' · ' + s.reg : ''}\n${new Date(s.date).toLocaleString()}\n\nCheck engine light: ${c.status ? (c.status.mil ? 'ON' : 'OFF') : '—'}\n`;
  t += c.stored.length ? '\nFault codes:\n' + c.stored.map(x => '• ' + x + ' – ' + describeDTC(x).text).join('\n') : '\nNo stored fault codes.';
  if (c.pending.length) t += '\n\nPending:\n' + c.pending.map(x => '• ' + x).join('\n');
  if (state.settings.gphone) t += '\n\nCall us: ' + state.settings.gphone;
  return t;
}
function shareHealth(){
  const R = state.lastHealth; if (!R) return;
  const v = garageFind(R.reg);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Health report</title><style>body{font:14px/1.5 Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#f2f2f2}</style></head><body>${xpHTML(healthHTML(R, false))}</body></html>`;
  shareFile(html, 'Health-report-' + (R.reg || 'car') + '.html', xpString(healthText(R), new Set()), v && v.phone);
}
function shareScan(){
  const s = state.lastScan; if (!s) return;
  const v = garageFind(s.reg);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Scan report</title><style>body{font:14px/1.5 Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#f2f2f2}</style></head><body>${xpHTML(reportHTML(s))}</body></html>`;
  shareFile(html, 'Scan-report-' + (s.reg || 'car') + '.html', xpString(scanText(s), new Set()), v && v.phone);
}

/* =========================================================
   Customers & vehicles database, service reminders
   ========================================================= */
const gAll = () => load('garage', []);
const gSave = list => { store('garage', list); refreshRegList(); renderDue(); };
const normReg = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function garageFind(reg){ const n = normReg(reg); return n ? gAll().find(v => normReg(v.reg) === n) : null; }
function refreshRegList(){
  $('#regList').innerHTML = gAll().map(v => `<option value="${esc(v.reg)}">${esc([v.owner, v.brand, v.model].filter(Boolean).join(' · '))}</option>`).join('');
  $('#brandList').innerHTML = BRANDS.map(b => `<option value="${esc(b.name)}">`).join('');
}
function dueInfo(v){
  if (!v.nextDate && !v.nextKm) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  let days = null; if (v.nextDate){ days = Math.round((new Date(v.nextDate) - today) / 86400000); }
  const kmLeft = v.nextKm && v.km ? v.nextKm - v.km : null;
  const due = (days != null && days <= 7) || (kmLeft != null && kmLeft <= 500);
  if (!due) return null;
  const parts = [];
  if (days != null) parts.push(days < 0 ? `${-days} day${days === -1 ? '' : 's'} overdue` : days === 0 ? 'due today' : `due in ${days} day${days === 1 ? '' : 's'}`);
  if (kmLeft != null) parts.push(kmLeft <= 0 ? `${-kmLeft} km over` : `${kmLeft} km left`);
  return { overdue: (days != null && days < 0) || (kmLeft != null && kmLeft <= 0), text: parts.join(' · ') };
}
function renderDue(){
  const due = gAll().map(v => ({ v, d: dueInfo(v) })).filter(x => x.d);
  const html = due.length ? `<div class="duebar" data-go2="garage"><span style="color:var(--warn)">${ic('bell', 26)}</span><div><b>${due.length} vehicle${due.length>1?'s':''} due for service</b><div class="muted" style="font-size:13px">${due.slice(0,3).map(x => esc(x.v.reg) + ' (' + esc(x.d.text) + ')').join(' · ')}${due.length > 3 ? ' …' : ''}</div></div></div>` : '';
  if ($('#homeDue')) $('#homeDue').innerHTML = html;
  if ($('#gDue')) $('#gDue').innerHTML = due.length ? `<h3 style="margin:14px 0 8px">Due for service</h3><div class="codes">${due.map(x => gCard(x.v, x.d)).join('')}</div><h3 style="margin:18px 0 0">All vehicles</h3>` : '';
  $$('[data-go2="garage"]').forEach(b => b.onclick = () => launch('garage'));
  $$('#gDue [data-gv]').forEach(b => b.onclick = () => openVehicle(b.dataset.gv));
}
function gCard(v, d){
  const last = (v.history || [])[0];
  return `<button class="sys on" data-gv="${v.id}" style="width:100%;${d && d.overdue ? 'border-color:var(--bad)' : ''}"><span class="mono" style="width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;background:${brandColor(v.brand || v.reg || 'x')}">${esc(mono(v.brand || v.reg || '?'))}</span>
    <div style="flex:1"><b>${esc(v.reg || 'No number')}</b> · ${esc([v.brand, v.model, v.year].filter(Boolean).join(' ') || 'Vehicle')}<small>${esc(v.owner || 'No owner')}${v.phone ? ' · ' + esc(v.phone) : ''}${last ? ' · Last: ' + new Date(last.date).toLocaleDateString() + ' – ' + esc(String(last.text).slice(0,40)) : ''}</small></div>
    ${d ? `<span class="tag ${d.overdue ? 'bad' : 'warn'}">${esc(d.text)}</span>` : ''}</button>`;
}
function renderGarage(){
  const q = ($('#gSearch').value || '').trim().toLowerCase();
  const list = gAll().filter(v => !q || [v.reg, v.owner, v.phone, v.brand, v.model, v.vin].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  renderDue();
  $('#gList').innerHTML = list.length ? list.map(v => gCard(v, dueInfo(v))).join('') : '<div class="card empty">No vehicles yet. Tap "+ Add vehicle", or run a Health Check with a vehicle number – it is saved here automatically.</div>';
  $$('#gList [data-gv]').forEach(b => b.onclick = () => openVehicle(b.dataset.gv));
}
const gvFields = { reg:'#gvReg', owner:'#gvOwner', phone:'#gvPhone', brand:'#gvBrand', model:'#gvModel', year:'#gvYear', vin:'#gvVin', km:'#gvKm', nextDate:'#gvNextDate', nextKm:'#gvNextKm', notes:'#gvNotes' };
function openVehicle(id){
  const v = id ? gAll().find(x => x.id === id) : null;
  state.curGv = v ? v.id : null;
  for (const [k, sel] of Object.entries(gvFields)) $(sel).value = v && v[k] != null ? v[k] : '';
  $('#gsDate').value = new Date().toISOString().slice(0,10); ['#gsKm','#gsAmt','#gsNextDate','#gsNextKm','#gsWork'].forEach(s => $(s).value = '');
  $('#btnGvDel').style.display = v ? '' : 'none';
  renderGvHist(v);
  go('gvehicle');
}
function readGvForm(){
  const o = {}; for (const [k, sel] of Object.entries(gvFields)) o[k] = $(sel).value.trim();
  o.reg = o.reg.toUpperCase(); o.vin = o.vin.toUpperCase();
  ['year','km','nextKm'].forEach(k => o[k] = o[k] ? +o[k] : '');
  return o;
}
function saveVehicle(silent){
  const o = readGvForm();
  if (!o.reg && !o.owner){ toast('Enter at least the vehicle number or owner name', true); return null; }
  const list = gAll();
  const dup = list.find(v => normReg(v.reg) === normReg(o.reg) && v.id !== state.curGv && o.reg);
  if (dup){ toast('This vehicle number is already saved – opening it', true); openVehicle(dup.id); return null; }
  let v = state.curGv ? list.find(x => x.id === state.curGv) : null;
  if (!v){ v = { id: 'v' + Date.now().toString(36), history: [] }; list.push(v); state.curGv = v.id; }
  Object.assign(v, o, { updated: new Date().toISOString() });
  gSave(list); $('#btnGvDel').style.display = '';
  if (!silent) toast('Saved');
  return v;
}
function renderGvHist(v){
  const h = (v && v.history) || [];
  $('#gvHist').innerHTML = h.length ? h.map((e, i) => `<div class="code" style="border-left-color:${e.type === 'health' ? (e.score >= 85 ? 'var(--ok)' : e.score >= 60 ? 'var(--warn)' : 'var(--bad)') : e.type === 'scan' ? 'var(--accent)' : 'var(--accent2)'}">
    <div class="cd"><b>${new Date(e.date).toLocaleDateString()}</b> · ${e.type === 'health' ? '✚ Health check' : e.type === 'scan' ? '▤ Scan' : '🔧 Service / work'}${e.km ? ' · ' + e.km + ' km' : ''}${e.amt ? ' · ₹' + e.amt : ''}
    <div style="margin-top:4px">${esc(e.text)}</div>${e.codes && e.codes.length ? '<div style="margin-top:6px">' + e.codes.map(c => `<span class="tag bad">${c}</span>`).join('') + '</div>' : ''}</div>
    <button class="btn small" data-hdel="${i}">Delete</button></div>`).join('') : '<div class="card empty">No history yet.</div>';
  $$('#gvHist [data-hdel]').forEach(b => b.onclick = () => { const list = gAll(); const x = list.find(y => y.id === state.curGv); if (!x) return; x.history.splice(+b.dataset.hdel, 1); gSave(list); renderGvHist(x); });
}
function addServiceEntry(){
  const v = saveVehicle(true); if (!v) return;
  const work = $('#gsWork').value.trim(); if (!work){ toast('Write what work was done', true); return; }
  const list = gAll(), x = list.find(y => y.id === v.id);
  const e = { type:'service', date: $('#gsDate').value || new Date().toISOString().slice(0,10), km: +$('#gsKm').value || '', amt: +$('#gsAmt').value || '', text: work };
  x.history.unshift(e); x.history.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (e.km && (!x.km || e.km > x.km)) x.km = e.km;
  if ($('#gsNextDate').value) x.nextDate = $('#gsNextDate').value;
  if ($('#gsNextKm').value) x.nextKm = +$('#gsNextKm').value;
  x.updated = new Date().toISOString();
  gSave(list); openVehicle(x.id); toast('Added to history');
}
function garageLogScan(reg, entry, extra){
  if (!reg) return;
  const list = gAll(); let v = list.find(x => normReg(x.reg) === normReg(reg));
  if (!v){ v = { id:'v' + Date.now().toString(36), reg: reg.toUpperCase(), history: [] }; list.push(v); }
  Object.entries(extra || {}).forEach(([k, val]) => { if (val && !v[k]) v[k] = val; });
  if (extra && extra.km && (!v.km || +extra.km > v.km)) v.km = +extra.km;
  v.history.unshift(entry); v.updated = new Date().toISOString();
  gSave(list);
}
function fillFromGarage(regSel, custSel, kmSel){
  const v = garageFind($(regSel).value); if (!v) return;
  if (custSel && !$(custSel).value) $(custSel).value = v.owner || '';
  if (kmSel && !$(kmSel).value && v.km) $(kmSel).value = v.km;
  if (v.brand){ setVehicle({ brand:v.brand, model:v.model || '', year:v.year || '', vin:v.vin || (state.vehicle && state.vehicle.vin) || '', auto:false, ...keepFuel(v.fuel) }); }
  toast('Loaded ' + (v.owner || v.reg));
}

/* =========================================================
   Drive recordings + playback
   ========================================================= */
const recsAll = () => load('recs', []);
function saveRecording(){
  if (!state.log || state.log.length < 3) return;
  let rows = state.log; const MAX = 4000;
  if (rows.length > MAX){ const step = rows.length / MAX; rows = Array.from({length:MAX}, (_, i) => rows[Math.floor(i*step)]); }
  const pids = [...new Set(rows.flatMap(r => Object.keys(r)).filter(k => PIDS[k]))].sort();
  const rec = { id:'r' + Date.now().toString(36), date:new Date().toISOString(), veh: vehLabel(state.vehicle), reg: ($('#hReg').value || $('#repReg').value || '').toUpperCase(),
    pids, rows: rows.map(r => [+r.t, ...pids.map(p => r[p] == null ? null : +(+r[p]).toFixed(3))]) };
  const list = recsAll(); list.unshift(rec);
  for (let keep = Math.min(list.length, 12); keep > 0; keep--){
    try{ localStorage.setItem('dkdiag.recs', JSON.stringify(list.slice(0, keep))); toast('Drive saved to Recordings (' + rows.length + ' samples)'); return; }catch(e){}
  }
  toast('Not enough space to save this recording – export CSV instead', true);
}
function fmtTime(s){ s = Math.max(0, Math.round(s)); return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0'); }
function renderRecs(){
  const list = recsAll();
  $('#recList').innerHTML = list.length ? list.map((r, i) => `<div class="code" style="border-left-color:var(--accent);align-items:center"><div class="cd"><b>${new Date(r.date).toLocaleString()}</b>${r.reg ? ' · ' + esc(r.reg) : ''}${r.veh ? ' · ' + esc(r.veh) : ''}
    <div class="muted" style="font-size:13px">${fmtTime(r.rows.length ? r.rows[r.rows.length-1][0] : 0)} long · ${r.rows.length} samples · ${r.pids.length} sensors</div></div>
    <button class="btn small primary" data-rplay="${i}">▶ Play</button><button class="btn small" data-rcsv="${i}">CSV</button><button class="btn small" data-rdel="${i}">Delete</button></div>`).join('')
    : '<div class="card empty">No recordings yet. Connect, open the Dashboard and tap "● Record drive".</div>';
  $$('#recList [data-rplay]').forEach(b => b.onclick = () => openRec(+b.dataset.rplay));
  $$('#recList [data-rcsv]').forEach(b => b.onclick = () => { const r = recsAll()[+b.dataset.rcsv];
    const csv = [['Time (s)', ...r.pids.map(p => `${PIDS[p].n} (${PIDS[p].u})`)], ...r.rows].map(x => x.map(c => c == null ? '' : `"${String(c)}"`).join(',')).join('\n');
    download(csv, 'drive-' + (r.reg || 'car') + '-' + r.date.slice(0,16).replace(/[:T]/g,'-') + '.csv', 'text/csv'); });
  $$('#recList [data-rdel]').forEach(b => b.onclick = async () => { if (!await confirmBox('Delete recording?', 'This cannot be undone.', 'Delete')) return; const l = recsAll(); l.splice(+b.dataset.rdel, 1); store('recs', l); stopPlay(); $('#recPlayer').style.display = 'none'; renderRecs(); });
}
const P = { rec:null, t:0, timer:null, sel:[] };
function openRec(i){
  stopPlay();
  const r = recsAll()[i]; P.rec = r; P.t = 0;
  const pref = ['0C','0D','05','11','07'];
  P.sel = pref.filter(p => r.pids.includes(p)).slice(0,4); while (P.sel.length < 4 && P.sel.length < r.pids.length) P.sel.push(r.pids.find(p => !P.sel.includes(p)));
  $('#recPlayer').style.display = ''; $('#recTitle').textContent = 'Playback – ' + new Date(r.date).toLocaleString() + (r.reg ? ' · ' + r.reg : '');
  $('#recSel').innerHTML = [0,1,2,3].map(k => `<select data-k="${k}" style="border-left:4px solid ${COLORS[k]}"><option value="">— none —</option>${r.pids.map(p => `<option value="${p}" ${P.sel[k]===p?'selected':''}>${esc(PIDS[p].n)}</option>`).join('')}</select>`).join('');
  $$('#recSel select').forEach(s => s.onchange = () => { P.sel[+s.dataset.k] = s.value; drawRec(); });
  drawRec();
  setTimeout(() => $('#recPlayer').scrollIntoView({ behavior:'smooth' }), 50);
}
function recIdx(){ const rows = P.rec.rows; let lo = 0, hi = rows.length - 1; while (lo < hi){ const m = (lo + hi + 1) >> 1; if (rows[m][0] <= P.t) lo = m; else hi = m - 1; } return lo; }
function drawRec(){
  const r = P.rec; if (!r) return;
  const cv = $('#recChart'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W) return;
  cv.width = W*dpr; cv.height = H*dpr; const ctx = cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0);
  const T = r.rows.length ? r.rows[r.rows.length-1][0] || 1 : 1, pl = 10, pr = 10, pt = 14, pb = 22;
  ctx.strokeStyle = cssVar('--line'); ctx.fillStyle = cssVar('--muted'); ctx.font = '11px system-ui';
  for (let i=0;i<=4;i++){ const y = pt + (H-pt-pb)*i/4; ctx.beginPath(); ctx.moveTo(pl,y); ctx.lineTo(W-pr,y); ctx.stroke(); }
  for (let i=0;i<=5;i++){ const tt = T*i/5; ctx.fillText(fmtTime(tt), Math.min(pl + (W-pl-pr)*i/5, W-34), H-6); }
  P.sel.forEach((p, k) => {
    if (!p) return; const col = r.pids.indexOf(p) + 1; if (col < 1) return;
    let mn = Infinity, mx = -Infinity; for (const row of r.rows){ const v = row[col]; if (v == null) continue; if (v < mn) mn = v; if (v > mx) mx = v; }
    if (!isFinite(mn)) return; if (mx - mn < 1e-6){ mx += 1; mn -= 1; }
    ctx.strokeStyle = COLORS[k]; ctx.lineWidth = 2; ctx.beginPath(); let started = false;
    for (const row of r.rows){ const v = row[col]; if (v == null) continue; const x = pl + (W-pl-pr)*row[0]/T, y = pt + (H-pt-pb)*(1-(v-mn)/(mx-mn)); started ? ctx.lineTo(x,y) : ctx.moveTo(x,y); started = true; }
    ctx.stroke();
  });
  const cx = pl + (W-pl-pr)*P.t/T; ctx.strokeStyle = cssVar('--text'); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, pt); ctx.lineTo(cx, H-pb); ctx.stroke();
  $('#recSlider').value = Math.round(1000*P.t/T); $('#recTime').textContent = fmtTime(P.t) + ' / ' + fmtTime(T);
  const row = r.rows[recIdx()];
  $('#recVals').innerHTML = r.pids.map((p, i) => `<tr><td>${P.sel.includes(p) ? `<i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${COLORS[P.sel.indexOf(p)]};margin-right:6px"></i>` : ''}${esc(PIDS[p].n)}</td><td class="num">${row[i+1] == null ? '—' : esc(fmt(p, row[i+1]))}</td><td class="muted">${esc(PIDS[p].u)}</td></tr>`).join('');
}
function stopPlay(){ if (P.timer){ clearInterval(P.timer); P.timer = null; } if ($('#recPlay')) $('#recPlay').textContent = '▶ Play'; }
function togglePlay(){
  if (!P.rec) return;
  if (P.timer) return stopPlay();
  const T = P.rec.rows[P.rec.rows.length-1][0]; if (P.t >= T) P.t = 0;
  $('#recPlay').textContent = '❚❚ Pause';
  P.timer = setInterval(() => { P.t += 0.1 * +$('#recSpeed').value; if (P.t >= T){ P.t = T; stopPlay(); } drawRec(); }, 100);
}

/* =========================================================
   Fix guides
   ========================================================= */
const G = {
  lean:{ t:'Engine running lean – too much air or too little fuel', causes:['Vacuum / intake air leak after the MAF sensor (hoses, intake gasket, PCV, brake booster hose)','Dirty or faulty MAF sensor','Low fuel pressure – weak pump, clogged fuel filter, faulty regulator','Clogged or weak injectors','Exhaust leak before the front O2 sensor'],
    steps:['In REVIX Live Data, note short + long term fuel trims at idle and at 2,500 rpm. Lean mostly at idle = air leak. Lean at all speeds = fuel supply or MAF.','Inspect all intake hoses, PCV hose and brake booster hose for cracks and loose clamps. A smoke test finds small leaks fastest.','Clean the MAF sensor with MAF cleaner spray only (never touch the wire). Check the air filter.','Measure fuel pressure with a gauge and compare with the specification for this engine.','Check for exhaust leaks before the front O2 sensor.','Clear codes, drive 15–20 minutes and re-check: total fuel trim should settle within about ±10%.'],
    safety:'Do not spray cleaner near a hot exhaust. Relieve fuel pressure before opening any fuel line.' },
  rich:{ t:'Engine running rich – too much fuel', causes:['Leaking or dripping injector','Fuel pressure too high (faulty regulator / return line)','MAF sensor reading too high','Coolant temperature sensor reading too cold','Purge valve stuck open (EVAP)','Very dirty air filter','Contaminated O2 sensor'],
    steps:['Check fuel trims in Live Data – a negative total trim confirms rich running.','Check the coolant temperature reading after warm-up: it should reach about 85–95 °C. A low reading makes the ECU add fuel.','Inspect the air filter and clean the MAF sensor.','Pinch or block the purge line briefly at idle – if trims improve, the purge valve is stuck open.','Check fuel pressure against specification; check the regulator.','Check spark plugs for black sooty deposits and look for a leaking injector.'],
    safety:'Long rich running can overheat and damage the catalytic converter – fix it soon.' },
  misfire:{ t:'Random / multiple cylinder misfire', causes:['Worn spark plugs','Weak ignition coil(s)','Vacuum leak','Low fuel pressure or dirty injectors','EGR valve stuck open','Low compression (valves, rings, head gasket)'],
    steps:['Open REVIX → Monitor Tests to see the misfire count for each cylinder – find out if one cylinder is worse.','Check and replace spark plugs if worn or fouled (use the correct gap and type).','Check for vacuum leaks and fuel trims (see lean guide).','Test fuel pressure and check injectors.','If misfires continue, do a compression test on all cylinders.'],
    safety:'A flashing check engine light means a heavy misfire – avoid driving; unburned fuel can destroy the catalytic converter.' },
  cat:{ t:'Catalytic converter efficiency below threshold', causes:['Catalytic converter worn out','Rear O2 sensor faulty','Exhaust leak near the O2 sensors','Earlier misfire or rich running that damaged the converter','Engine burning oil'],
    steps:['Fix any misfire, fuel trim or O2 sensor codes first – they cause this code.','Check for exhaust leaks around the converter and both O2 sensors.','In Live Data, compare O2 sensors with the engine warm at 2,500 rpm: the front one should switch fast between about 0.1 and 0.9 V, the rear one should stay fairly steady (about 0.5–0.8 V).','If the rear sensor copies the front one, the converter is not storing oxygen – it is weak.','Check Monitor Tests → Catalyst result.','Replace the converter only after the cause is fixed, otherwise the new one fails too.'],
    safety:'The exhaust and converter get extremely hot – let them cool before working.' },
  o2heat:{ t:'O2 sensor heater circuit fault', causes:['O2 sensor heater burnt out (most common)','Blown heater fuse','Damaged wiring or connector near the exhaust'],
    steps:['Find the correct sensor: B1S1 = before the converter, B1S2 = after it.','Check the O2 heater fuse.','Unplug the sensor and inspect the connector for corrosion or melted pins.','Measure heater resistance across the heater pins and compare with the specification (usually a few ohms).','Check the 12 V supply to the heater with ignition on.','Replace the sensor if the heater is open.'],
    safety:'Work on a cold exhaust only.' },
  o2sig:{ t:'O2 sensor signal fault', causes:['Old or contaminated O2 sensor','Wiring chafed against the exhaust','Exhaust leak near the sensor','Actual lean or rich running causing the reading'],
    steps:['Check Live Data: a good front sensor switches quickly between about 0.1 and 0.9 V when the engine is warm.','Check fuel trims – a real lean/rich problem can set this code.','Inspect the wiring and connector along the exhaust.','Check for exhaust leaks upstream of the sensor.','Replace the sensor if it is slow, stuck or flat.'],
    safety:'Work on a cold exhaust only.' },
  maf:{ t:'Mass air flow (MAF) sensor fault', causes:['Dirty sensor element','Air leak between MAF and throttle body','Loose or corroded connector','Damaged wiring / missing 5 V or ground','Failed sensor'],
    steps:['Inspect the connector and wiring.','Clean the sensor with MAF cleaner spray.','Check the intake duct between the MAF and throttle body for cracks or loose clamps.','In Live Data, MAF should rise smoothly with rpm. Compare idle value with the engine specification.','Check supply voltage and ground at the connector.','Replace the sensor if readings stay wrong.'], safety:'' },
  map:{ t:'MAP (manifold pressure) sensor fault', causes:['Cracked or disconnected vacuum hose to the sensor','Connector or wiring fault','Failed sensor'],
    steps:['With ignition ON, engine OFF, MAP in Live Data should be close to barometric pressure (about 90–100 kPa).','At warm idle it should drop a lot (roughly 25–40 kPa on a healthy petrol engine).','Check the vacuum hose and connector.','Check 5 V reference and ground.','Replace the sensor if readings do not match.'], safety:'' },
  iat:{ t:'Intake air temperature sensor fault', causes:['Sensor unplugged or connector loose (common for "signal high")','Wiring short (signal low)','Failed sensor'],
    steps:['On a cold engine that has stood for hours, intake air temperature and coolant temperature in Live Data should be close to the outside temperature.','Check the connector – many cars have the sensor inside the MAF.','Check wiring for breaks or shorts.','Replace the sensor if the reading is impossible (for example −40 °C).'], safety:'' },
  ect:{ t:'Engine coolant temperature sensor fault', causes:['Sensor or connector fault','Wiring open or short','Low coolant level (air around the sensor)'],
    steps:['Check coolant level when the engine is cold.','On a cold engine, coolant temperature should match the outside temperature; it should rise smoothly when running.','Check the connector and wiring.','Replace the sensor if it reads wrong.'], safety:'Never open the radiator or reservoir cap on a hot engine – hot coolant can burn badly.' },
  thermo:{ t:'Engine not warming up properly (thermostat)', causes:['Thermostat stuck open (most common)','Coolant temperature sensor reading low','Very low coolant'],
    steps:['Drive 15 minutes and watch coolant temperature in Live Data – it should reach about 85–95 °C and stay there.','If it stays low (for example 60–75 °C), replace the thermostat.','If the upper radiator hose is hot but the reading is low, suspect the sensor instead.','Top up and bleed the cooling system after any repair.'], safety:'Never open the radiator cap on a hot engine.' },
  tps:{ t:'Throttle / pedal position sensor or throttle body fault', causes:['Dirty or carbon-coated throttle body','Connector or wiring fault','Failed throttle position or pedal sensor','Throttle body motor fault (electronic throttle)'],
    steps:['Check the connectors on the throttle body and accelerator pedal.','Clean the throttle body with throttle cleaner (ignition OFF).','Watch throttle position in Live Data while pressing the pedal slowly – it should rise smoothly with no jumps.','On electronic throttles, a relearn may be needed after cleaning – use the brand procedure.','Replace the throttle body or pedal sensor if the signal is erratic.'], safety:'Keep fingers away from the throttle plate with ignition ON – it can snap shut.' },
  crank:{ t:'Crankshaft position sensor fault', causes:['Failed sensor','Damaged wiring near hot or moving parts','Metal debris on the sensor tip','Damaged reluctor ring'],
    steps:['If the engine cranks but will not start, check for an rpm reading in Live Data while cranking – no rpm points to this sensor.','Inspect the connector and wiring.','Remove the sensor, clean the tip and check for damage.','Check sensor resistance / signal against specification.','Replace the sensor.'], safety:'Disconnect the battery before working near the crankshaft pulley.' },
  cam:{ t:'Camshaft position / timing fault', causes:['Low or dirty engine oil (variable valve timing depends on oil)','Faulty VVT solenoid','Faulty cam sensor or wiring','Timing chain stretched or belt jumped a tooth'],
    steps:['Check engine oil level and condition first – change oil if old.','Inspect the cam sensor connector and wiring.','Check the VVT (oil control) solenoid and its screen filter.','For crank/cam correlation codes, check timing marks – a stretched chain or jumped belt is common on high-km engines.','Clear codes and test drive.'], safety:'Wrong timing can damage valves – do not run the engine if timing is suspected to have jumped.' },
  egr:{ t:'EGR system fault', causes:['Carbon-clogged EGR valve or passages','Stuck EGR valve','Faulty EGR solenoid / vacuum hose','Wiring or position sensor fault'],
    steps:['Inspect vacuum hoses and the electrical connector.','Remove and clean the EGR valve and passages (very common on diesels).','Check the EGR position in Live Data if available.','Replace the valve if it sticks after cleaning.'], safety:'Let the engine cool – EGR parts get very hot.' },
  evap:{ t:'Evaporative emission (EVAP) system leak or fault', causes:['Fuel cap loose, missing or worn seal (most common for large leaks)','Cracked EVAP hose','Faulty purge valve','Faulty vent valve or charcoal canister'],
    steps:['Check the fuel cap – tighten it until it clicks, inspect the seal, replace if worn.','Inspect EVAP hoses from the tank to the engine for cracks.','Check the purge valve: it should be closed with power off.','A smoke test of the EVAP system finds small leaks.','Clear codes; the system re-tests itself over the next few drives.'], safety:'No smoking or sparks near fuel vapour.' },
  vss:{ t:'Vehicle speed sensor fault', causes:['Faulty speed sensor','Wiring or connector fault','ABS wheel speed sensor fault (many cars take speed from ABS)'],
    steps:['Check if the speedometer works.','Run All Systems Scan – check the ABS module for wheel speed sensor codes.','Inspect the sensor and connector.','Replace the faulty sensor.'], safety:'' },
  idle:{ t:'Idle speed control problem', causes:['Dirty throttle body or idle air control valve','Vacuum leak','Idle relearn needed after battery disconnection'],
    steps:['Clean the throttle body / idle control valve.','Check for vacuum leaks.','Do the idle relearn for this car (usually: start, idle without load for a few minutes – check the brand procedure).','Check fuel trims for hidden air leaks.'], safety:'' },
  volt:{ t:'System voltage problem', causes:['Weak battery','Alternator not charging or over-charging','Loose or corroded battery terminals','Bad ground strap'],
    steps:['Use REVIX → Battery / charging check.','Engine off: battery should be about 12.4–12.7 V. Engine running: about 13.5–14.7 V.','Clean and tighten battery terminals and check ground straps.','Load-test the battery; test the alternator output.'], safety:'Remove jewellery and avoid shorting the battery terminals.' },
  inj:{ t:'Fuel injector circuit fault', causes:['Unplugged or corroded injector connector','Broken wiring','Failed injector coil','Injector fuse or relay'],
    steps:['Check the connector of the injector named in the code.','Measure injector resistance and compare with the other cylinders.','Check the 12 V supply and the wiring back to the ECU.','Swap the injector with another cylinder – if the code moves, replace the injector.'], safety:'Relieve fuel pressure before removing injectors.' },
  coil:{ t:'Ignition coil circuit fault', causes:['Failed coil','Connector or wiring fault','ECU driver fault (rare)'],
    steps:['Check the coil connector.','Swap the coil with another cylinder, clear codes and test – if the fault moves, replace the coil.','Check the wiring if the fault stays with the cylinder.'], safety:'Ignition systems carry high voltage – keep clear with the engine running.' },
  knock:{ t:'Knock sensor fault', causes:['Connector or wiring fault','Sensor loose (wrong tightening torque)','Failed sensor','Poor fuel quality causing real knock'],
    steps:['Check the connector and wiring.','Check the sensor is tightened to the correct torque.','Measure the sensor against the specification and replace if faulty.','Use good quality fuel and check for carbon build-up.'], safety:'' },
  fuelp:{ t:'Fuel rail / fuel pressure fault', causes:['Clogged fuel filter (diesel: water in fuel)','Weak low-pressure fuel pump','Faulty rail pressure sensor or regulator','Leaking injector return (diesel)','Air in the fuel line'],
    steps:['Drain water from the diesel filter and replace the filter if due.','Check for fuel leaks and air in the lines.','Compare desired vs actual rail pressure in Live Data if available.','Check the rail pressure sensor connector and wiring.','Do an injector back-leak test on diesels.'], safety:'High-pressure diesel rails can exceed 1,500 bar – never open lines with the engine running; wait for pressure to drop.' },
  turbo:{ t:'Turbo boost problem', causes:['Leaking or cracked boost hose / intercooler pipe','Wastegate or VGT actuator stuck','Cracked vacuum line to the actuator','Boost pressure sensor fault','Worn turbo'],
    steps:['Inspect all boost hoses and intercooler pipes for oil, cracks and loose clamps.','Check vacuum lines to the turbo actuator.','Check the actuator moves freely.','Compare boost pressure in Live Data with expected values under load.','Check turbo shaft play with the engine cold.'], safety:'The turbo gets extremely hot – work on a cold engine only.' },
  dpf:{ t:'Diesel particulate filter (DPF) problem', causes:['Too many short trips – the filter never cleans itself','DPF pressure sensor or its hoses faulty','Filter full of ash (high km)'],
    steps:['Check the DPF pressure sensor hoses for cracks or blockage.','A 20–30 minute drive at steady highway speed often lets the DPF clean itself.','If it stays blocked, a forced regeneration with a brand tool is needed (not available in REVIX yet).','A filter full of ash must be cleaned or replaced.'], safety:'Regeneration makes the exhaust very hot – park away from dry grass.' },
  dmisfire:{ t:'Diesel misfire / rough running', causes:['Faulty or leaking injector (worn nozzle, high back-leak)','Air in the fuel or water in the diesel filter','Glow plug failed on that cylinder (rough cold start, white smoke)','Low compression (valves, rings, head gasket)','Low rail pressure – weak high-pressure pump or clogged filter','Wrong injector correction codes after injector replacement'],
    steps:['Open REVIX → Monitor Tests to see which cylinder is worse.','Drain water from the diesel filter; replace the filter if due and bleed air from the system.','Do an injector back-leak test – the cylinder with much more return fuel has a bad injector.','Test the glow plug of that cylinder (resistance/continuity).','Check rail pressure in Live Data at idle – it should be steady.','If injectors were replaced, make sure the correct injector codes are written to the ECU (Injector → Injector coding).','Compression test if fuel and glow plugs are good.'], safety:'Never open high-pressure diesel lines with the engine running – pressure can exceed 1,500 bar and pierce skin.' },
  doc:{ t:'Diesel oxidation catalyst (DOC) efficiency low', causes:['Oxidation catalyst ageing or blocked by soot/oil','Exhaust temperature sensor fault','Exhaust leak before the sensors','Injector dribbling or engine burning oil','Too many short trips – catalyst never gets hot'],
    steps:['Check exhaust temperature sensor readings in Live Data.','Look for exhaust leaks before the catalyst.','Check injectors and oil consumption (blue/black smoke).','Drive at steady highway speed 20–30 minutes, then clear codes and re-check.','Replace the DOC only after the causes above are ruled out.'] },
  dlean:{ t:'Diesel: fuel / air correction out of range', causes:['Boost or intake air leak (intercooler hoses)','Dirty or faulty MAF sensor','EGR valve stuck open','Clogged fuel filter or weak supply pump','Injector delivery low (worn injectors)'],
    steps:['Check intercooler and boost hoses for oil leaks or splits.','Compare MAF reading with the specification at idle.','Inspect and clean the EGR valve.','Replace the fuel filter and drain water.','Do an injector back-leak / balance test.'] },
  drich:{ t:'Diesel: over-fuelling / black smoke', causes:['Injector dribbling or stuck open','Turbo not giving boost (underboost)','Dirty air filter or restricted intake','EGR stuck open','Rail pressure sensor reading wrong'],
    steps:['Check the air filter and intake for blockage.','Check boost pressure in Live Data under load.','Inspect EGR valve for being stuck open.','Do an injector back-leak test.','Check the rail pressure sensor and wiring.'] },
  glow:{ t:'Glow plug system fault', causes:['Failed glow plug(s)','Faulty glow plug relay or control module','Wiring fault'],
    steps:['Test each glow plug for continuity / resistance.','Check the glow plug relay or module and its fuse.','Inspect the wiring and connectors.','Replace failed plugs (often all together on high-km engines).'], safety:'Glow plugs can be fragile and seized – use the correct tool and torque.' },
  trans:{ t:'Transmission control system fault', causes:['A fault stored in the transmission module'],
    steps:['Run All Systems Scan and read the transmission (TCM) module codes – they give the actual fault.','Check transmission fluid level and condition.','Check the TCM connectors and wiring.'], safety:'' },
  comm:{ t:'Lost communication with a module (network fault)', causes:['Weak battery or low voltage','Blown fuse for that module','Loose connector or damaged CAN wiring','Water ingress in a connector','Aftermarket accessory tapped into CAN wiring','Failed module'],
    steps:['Check battery voltage first (low voltage causes many U-codes).','Check the fuse for the module named in the code.','Run All Systems Scan – see if that module answers at all.','Inspect connectors and wiring to the module; look for water damage and aftermarket wiring.','Clear codes and see if they return.'], safety:'' }
};
const G_RULES = [
  [/^P0(380|381|382|383|384|670|671|672|673|674|675|676|677|678|679|680|681|682|683|684)$/, 'glow'], [/^P0(544|545|546|547|548|549)$|^P20(32|33|80|84|85)$/, 'dpf'], [/^P0(471|472|473|474|475|476|477|478)$/, 'dpf'],
  [/^P0(171|174)$|^P2187$/, 'lean'], [/^P0(172|175)$|^P2188$/, 'rich'], [/^P030[0-9]$|^P0316$/, 'misfire'], [/^P04(20|21|30)$/, 'cat'],
  [/^P003[06]$|^P01(35|41|55|61)$/, 'o2heat'], [/^P01(3[0-9]|4[0-0]|5[0-9]|60)$|^P2(195|196|270|271|096|097)$/, 'o2sig'],
  [/^P010[0-4]$/, 'maf'], [/^P010[5-8]$/, 'map'], [/^P011[0-3]$/, 'iat'], [/^P011[5-8]$|^P0217$/, 'ect'], [/^P012[58]$/, 'thermo'],
  [/^P012[0-3]$|^P022[0-3]$|^P21(0[0-9]|1[0-9]|2[2-9]|35|38)$/, 'tps'], [/^P033[5-9]$/, 'crank'], [/^P034[0-4]$|^P001[0-7]$/, 'cam'],
  [/^P040[0-6]$/, 'egr'], [/^P04[45][0-9]$/, 'evap'], [/^P050[0-3]$/, 'vss'], [/^P050[5-7]$/, 'idle'], [/^P056[0-3]$/, 'volt'],
  [/^P020[0-8]$/, 'inj'], [/^P035[1-8]$/, 'coil'], [/^P032[5-8]$/, 'knock'], [/^P00(87|88|89|93)$|^P019[0-3]$|^P0251$/, 'fuelp'],
  [/^P0(234|235|236|237|238|243|299)$|^P2263$/, 'turbo'], [/^P2(002|463|452|453)$|^P242F$/, 'dpf'], [/^P0(380|381|670)$/, 'glow'],
  [/^P07[0-9][0-9]$|^P08[0-9][0-9]$/, 'trans'], [/^U0[0-3][0-9A-F]{2}$/, 'comm']
];
const DIESEL_SWAP = { misfire:'dmisfire', ign:'dmisfire', coil:'dmisfire', cat:'doc', lean:'dlean', rich:'drich', knock:null, evap:null };
function guideFor(code){
  if (!code) return null; code = String(code).toUpperCase().slice(0,5);
  for (const [re, k0] of G_RULES) if (re.test(code)){
    let k = k0;
    if (isDiesel() && k0 in DIESEL_SWAP){ k = DIESEL_SWAP[k0]; if (!k) break; }
    return { key:k, ...G[k] };
  }
  return null;
}
/* ---------- Assist for every fault code ---------- */
const CAT = {
  air:{ t:'Fuel & air metering fault', causes:['Faulty sensor in the air or fuel metering system (MAF, MAP, temperature, pressure, O2)','Loose, corroded or water-damaged connector','Damaged wiring – chafed against the engine or exhaust','Air leak in the intake or vacuum hoses','Fuel pressure out of range'],
    steps:['Read the freeze frame to see when the fault happened (temperature, rpm, load).','Fix any related codes first – one root cause often sets several codes.','Find the sensor named in the code description and inspect its connector and wiring.','Compare that sensor in Read data stream with a known-good value or the specification.','Check 5 V reference and ground at the sensor connector with a multimeter.','Replace the sensor only after wiring and connector are confirmed good, then clear codes and road test.'] },
  inj:{ t:'Injector / fuel circuit fault', causes:['Injector connector loose or corroded','Open or shorted injector wiring','Faulty injector coil','Blown fuel injection fuse or relay'],
    steps:['Inspect the connector of the injector named in the code.','Measure injector resistance and compare with the other cylinders.','Check 12 V supply and wiring back to the ECU.','Swap the injector with another cylinder – if the fault follows, replace it.','Clear codes and test.'], safety:'Relieve fuel pressure before disconnecting fuel parts.' },
  ign:{ t:'Ignition / misfire system fault', causes:['Worn spark plug','Weak ignition coil','Coil connector or wiring fault','Injector problem on that cylinder','Low compression'],
    steps:['Check Monitor tests for misfire counts per cylinder.','Swap the coil with another cylinder – if the fault moves, replace the coil.','Inspect and replace the spark plug if worn or fouled.','Check the injector of that cylinder.','Compression test if ignition and fuel are good.'], safety:'High voltage – keep clear of coils with the engine running.' },
  emis:{ t:'Emission control system fault', causes:['EVAP leak or fuel cap problem','EGR valve clogged or stuck','Catalyst or O2 sensor fault','Secondary air or purge valve fault','Vacuum hose cracked or disconnected'],
    steps:['Identify the system from the code description (EVAP, EGR, catalyst, secondary air).','Check the fuel cap and visible vacuum/EVAP hoses.','Inspect and clean the EGR valve if the code is EGR-related.','Check O2 sensor readings in Read data stream.','Clear codes and let the car complete a drive cycle; check Readiness.'] },
  idle:{ t:'Speed, idle or input circuit fault', causes:['Dirty throttle body or idle control','Vacuum leak','Speed sensor or switch fault','Wiring or connector fault'],
    steps:['Clean the throttle body.','Check for vacuum leaks.','Inspect the sensor or switch named in the code and its wiring.','Do the idle relearn for this car if the battery was disconnected.','Clear codes and test.'] },
  ecu:{ t:'Engine computer / output circuit fault', causes:['Low or unstable battery voltage','Poor ECU ground or blown fuse','Fault in a component the ECU controls (relay, solenoid, fan)','Software issue – an update may exist','Rarely, the ECU itself'],
    steps:['Check battery voltage and charging first (Battery & charging).','Check ECU fuses, main relay and ground straps.','Inspect the ECU connectors for corrosion or water.','Check the component named in the description and its wiring.','Search for a software update (TSB) for this car before replacing the ECU.'] },
  trans:{ t:'Transmission fault', causes:['Low or burnt transmission fluid','Faulty speed sensor or solenoid','Wiring or connector fault at the gearbox','Internal mechanical wear'],
    steps:['Check transmission fluid level and condition.','Read codes in the transmission module (System Selection).','Inspect gearbox connectors and wiring.','Test the solenoid or sensor named in the code.','Do a transmission adaptation reset after repair (brand procedure).'] },
  hyb:{ t:'Hybrid / EV system fault', causes:['High-voltage battery or cell imbalance','Inverter or cooling fault','Isolation fault in high-voltage wiring','12 V battery weak'],
    steps:['Check the 12 V battery first.','Read all module codes with System Selection.','Do not work on orange high-voltage parts without training and insulated tools.','Refer to the brand service procedure or an authorised hybrid technician.'], safety:'High voltage can kill. Only trained technicians should touch orange cables or the HV battery.' },
  maker:{ t:'Manufacturer-specific engine / powertrain code', causes:['A sensor or actuator in the engine or gearbox system defined by this car maker','Loose or corroded connector','Damaged wiring','Low battery voltage causing false faults','A known issue with a service bulletin (TSB) for this model'],
    steps:['Tap Search Google below – the brand and model are added automatically – to find the exact meaning for this car.','Read the freeze frame to see when it happened.','Fix related generic codes first.','Inspect the component named in the brand information, its connector, wiring, fuse and ground.','Clear codes and road test; if it returns, follow the brand service procedure.'] },
  chassis:{ t:'Chassis system fault (ABS, ESP, steering, suspension)', causes:['Wheel speed sensor dirty, damaged or loose','Damaged tone ring','Wiring near the wheels chafed or corroded','Low brake fluid or brake switch fault','Steering angle sensor needs calibration'],
    steps:['Check the wheel speed values in a scan tool while driving slowly – one wheel reading zero or erratic points to its sensor.','Inspect sensor wiring and connectors behind each wheel.','Clean the sensor tip and check the tone ring.','Check brake fluid level and brake light switch.','After repairs, clear codes; steering angle may need calibration with a brand tool.'] },
  body:{ t:'Body system fault', causes:['Switch, motor or lamp fault','Connector or wiring fault (often in doors or under seats)','Blown fuse','Low battery voltage'],
    steps:['Check fuses for the system named in the description.','Inspect connectors – door hinges and under-seat connectors are common problem points.','Check battery voltage.','Test the switch or component, then clear codes.'] },
  airbag:{ t:'Airbag (SRS) fault', causes:['Under-seat connector loose (seat belt pretensioner, side airbag, seat sensor)','Clock spring worn (steering wheel airbag, horn)','Crash sensor or wiring fault','Low battery voltage during start-up'],
    steps:['Switch ignition OFF, disconnect the battery and wait at least 3 minutes before touching any airbag connector.','Check and reseat connectors under both front seats.','Check the clock spring if the code points to the driver airbag or horn also fails.','Reconnect, ignition ON, clear codes and re-read.','Replace the faulty part named in the description.'], safety:'Airbags can fire accidentally. Disconnect the battery and wait before working; never measure airbag resistance with a multimeter.' },
  net:{ t:'Network / communication fault', causes:['Weak battery or low voltage','Blown fuse to a module','Loose connector or damaged CAN wiring','Water in a connector','Aftermarket accessory wiring'],
    steps:['Check battery voltage first.','Check the fuse for the module named in the code.','Use System Selection to see which modules answer.','Inspect CAN wiring and connectors of that module.','Clear codes and see if they return.'] }
};
const CAT_DIESEL = {
  air:{ t:'Diesel fuel & air system fault', causes:['Faulty sensor: MAF, boost (MAP), rail pressure, temperature or exhaust pressure','Boost / intercooler hose leaking or split','EGR valve sticking','Water or air in the fuel, or clogged fuel filter','Loose, corroded or oily connector'],
    steps:['Read the freeze frame to see when it happened (rpm, load, temperature).','Fix related codes first.','Check intercooler and boost hoses for oil leaks or splits.','Compare the named sensor in Live Data with a good value.','Drain water from the fuel filter and bleed air.','Clear codes and road test under load.'] },
  ign:{ t:'Diesel combustion / misfire fault', causes:['Injector worn or leaking','Glow plug of that cylinder failed','Air or water in the fuel','Low compression','Low rail pressure'],
    steps:['Check Monitor tests for misfire counts per cylinder.','Do an injector back-leak test.','Test the glow plugs.','Drain water from the fuel filter and bleed the system.','Check rail pressure at idle in Live Data.','Compression test if all of the above are good.'], safety:'Never open high-pressure diesel lines with the engine running.' },
  emis:{ t:'Diesel emission system fault (EGR, DPF, DOC, NOx)', causes:['EGR valve clogged with soot or stuck','DPF full of soot – too many short trips','DPF pressure or exhaust temperature sensor fault','Oxidation catalyst ageing','NOx sensor or AdBlue (DEF) system fault on BS6 diesels'],
    steps:['Identify the part from the code description (EGR, DPF, temperature, NOx).','Clean or replace the EGR valve if the code is EGR-related.','Check DPF pressure sensor hoses for cracks.','Drive 20–30 minutes at steady highway speed to help the DPF clean itself.','On BS6 diesels, check AdBlue level and quality.','Clear codes and re-check.'] }
};
const FTB_HINT = {0x11:'Short to ground – look for a wire rubbing on metal or a pinched harness.',0x12:'Short to battery voltage – look for a wire touching a 12 V supply.',0x13:'Open circuit – check continuity of the wiring and the connector pins.',0x14:'Short to ground or open – check the wiring end to end.',0x15:'Short to battery or open – check the wiring end to end.',0x16:'Voltage too low – check supply voltage and ground.',0x17:'Voltage too high – check for a short to supply and the sensor itself.',0x1C:'Voltage out of range – check supply, ground and the sensor.',0x29:'Signal invalid – compare the sensor reading with live data and the specification.',0x2F:'Signal erratic – look for loose connector pins or intermittent wiring.',0x31:'No signal – check the sensor connector, wiring and sensor.',0x54:'Missing calibration – the module needs calibration with the brand tool.',0x55:'Not configured – the module needs coding/configuration with the brand tool.',0x62:'Signal compare failure – two signals disagree; check both sensors.',0x64:'Plausibility failure – reading does not make sense; check the sensor and wiring.',0x71:'Actuator stuck – check the moving part for dirt or damage.',0x87:'Missing message – another module is not sending data; check the network and the other module.',0x08:'Bus signal / message failure – check network wiring and other modules.',0x92:'Performance – the part works but not correctly; test it under real conditions.',0x96:'Component internal failure – after checking power and ground, the part likely needs replacing.',0x04:'Internal failure – check power and ground; the module may need replacing.',0x49:'Internal electronic failure – check power and ground first.',0x4B:'Over temperature – check cooling and load on that component.',0x98:'Over temperature – check cooling and load on that component.'};
function catKey(code){
  const c = code[0], d = code[1], s3 = code[2];
  if (c === 'U') return 'net';
  if (c === 'B') return /^B00/.test(code) ? 'airbag' : 'body';
  if (c === 'C') return 'chassis';
  if (d === '1' || d === '3') return 'maker';
  if (/[ABC]/.test(s3)) return 'hyb';
  return { '0':'air','1':'air','2':'inj','3':'ign','4':'emis','5':'idle','6':'ecu','7':'trans','8':'trans','9':'trans' }[s3] || 'maker';
}
function assistFor(full){
  const [code, ftbHex] = String(full).toUpperCase().trim().split('-');
  const ftb = ftbHex ? parseInt(ftbHex, 16) : null;
  const g = guideFor(code);
  const ck = catKey(code);
  const base = g ? { ...g, specific:true } : { ...((isDiesel() && CAT_DIESEL[ck]) || CAT[ck]), specific:false };
  base.fuelNote = isDiesel() ? 'Advice for a diesel engine' : fuelOf() === 'petrol' ? 'Advice for a petrol engine' : '';
  base.maker = !describeDTC(code).generic;
  return { code, ftb, ...base, hint: ftb != null ? FTB_HINT[ftb] : null };
}
function searchLinks(code){
  const v = state.vehicle && state.vehicle.brand && state.vehicle.brand !== 'Generic OBD-II' ? vehLabel(state.vehicle) + ' ' : '';
  const q = encodeURIComponent(`${code} ${v}${describeDTC(code).generic ? describeDTC(code).text + ' ' : ''}causes and fix`);
  const qy = encodeURIComponent(`${code} ${v}fix`);
  return `<div class="row" style="margin:14px 0 0"><a class="btn small" href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">${ic('scan', 16)} Search Google</a><a class="btn small" href="https://www.youtube.com/results?search_query=${qy}" target="_blank" rel="noopener">${ic('rec', 16)} Repair videos</a></div>`;
}
