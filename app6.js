function brandColor(name){ return 'var(--chip)'; }
function mono(name){ const w = name.replace(/-/g,' ').split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0,2)).toUpperCase(); }
function brandByVin(vin){ if (!vin || vin.length < 3) return null; const w = vin.slice(0,3).toUpperCase(); return BRANDS.find(b => b.wmi.includes(w)) || null; }

state.vehicle = load('vehicle', null);
state.region = 'POP';
function renderBrands(){
  const tabs = [['POP','Popular in India'], ['ALL','All brands'], ...Object.entries(R)];
  $('#regionTabs').innerHTML = tabs.map(([k, n]) => `<button data-r="${k}" class="${state.region===k?'on':''}">${n}</button>`).join('');
  $$('#regionTabs button').forEach(b => b.onclick = () => { state.region = b.dataset.r; renderBrands(); });
  const q = $('#brandSearch').value.trim().toLowerCase();
  let list = BRANDS.filter(b => q ? b.name.toLowerCase().includes(q) : (state.region==='ALL' || (state.region==='POP' ? b.india : b.region===state.region)));
  if (state.region === 'ALL' || q) list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
  $('#brandGrid').innerHTML = (q ? '' : `<button class="brand" id="bGeneric"><span class="mono" >${ic('obd', 24)}</span><b>Generic OBD-II</b><small>Any car · engine only</small></button>`) + list.map(b => `<button class="brand" data-b="${esc(b.name)}"><span class="mono" style="background:${brandColor(b.name)}">${esc(mono(b.name))}</span><b>${esc(b.name)}</b><small>${R[b.region]} · ${b.models.length} models</small></button>`).join('') || '<div class="empty">No brand found.</div>';
  $$('#brandGrid .brand[data-b]').forEach(el => el.onclick = () => pickBrand(el.dataset.b));
  const gb = $('#bGeneric'); if (gb) gb.onclick = () => launch('generic');
}
let pickModel = '', pickYear = '';
function pickBrand(name){
  const b = BRANDS.find(x => x.name === name);
  state.pickBrand = b; pickModel = ''; pickYear = '';
  $('#modelTitle').textContent = b.name + ' – select model';
  $('#modelSearch').value = '';
  renderModels(); go('models');
}
function renderModels(){
  const b = state.pickBrand; if (!b) return;
  const q = $('#modelSearch').value.trim().toLowerCase();
  const models = [...b.models.filter(m => !q || m.toLowerCase().includes(q)), 'Other / not listed'];
  $('#modelGrid').innerHTML = models.map(m => `<button class="pick ${pickModel===m?'on':''}" data-m="${esc(m)}">${esc(m)}</button>`).join('');
  $$('#modelGrid .pick').forEach(el => el.onclick = () => { pickModel = el.dataset.m; renderModels(); });
  const now = new Date().getFullYear(), years = [];
  for (let y = now; y >= 2000; y--) years.push(y);
  $('#yearGrid').innerHTML = years.map(y => `<button class="pick ${pickYear==y?'on':''}" data-y="${y}">${y}</button>`).join('');
  $$('#yearGrid .pick').forEach(el => el.onclick = () => { pickYear = +el.dataset.y; renderModels(); });
  $('#btnModelOk').disabled = !(pickModel && pickYear);
  $('#modelPick').textContent = pickModel && pickYear ? b.name + ' ' + pickModel + ' ' + pickYear : '';
  $('#modelPick').textContent += pickYear && pickYear < 2010 ? '  ·  Note: many pre-2010 Indian petrol cars have no standard OBD-II' : '';
}
function setVehicle(v){ state.vehicle = v; store('vehicle', v); renderVehCards(); renderHero(); }
function vehLabel(v){ return v ? [v.brand, v.model, v.year].filter(Boolean).join(' ') : ''; }
function renderHero(){ if (state.view === 'home') renderHome(); }
function renderVehCards(){
  const v = state.vehicle;
  const html = v ? `<span class="mono" style="background:${brandColor(v.brand)}">${esc(mono(v.brand))}</span>
    <div style="flex:1;min-width:0"><div class="vt">${esc(vehLabel(v))}</div><div class="muted">${v.vin ? 'VIN ' + esc(v.vin) : 'VIN not read'}${v.auto ? ' · auto-detected' : ''}${v.model ? '' : ' · model not selected'}</div></div>
    <button class="btn small" data-chg="1">Change</button>`
    : `<div style="flex:1"><div class="vt">Generic OBD-II vehicle</div><div class="muted">No brand selected</div></div><button class="btn small" data-chg="1">Select car</button>`;
  ['#vehCardV'].forEach(id => { $(id).innerHTML = html; const b = $(id + ' [data-chg]'); if (b) b.onclick = () => { renderBrands(); go('brands'); }; });
}
const SYSTEMS = [
  ['⚙','Engine · OBD-II', true, 'Codes, live data, freeze frame, readiness', 'engine'],
  ['⌘','All Systems Scan (UDS)', true, 'Find ABS, airbag, body, cluster… read and clear their codes', 'modules'],
  ['∑','Monitor tests (Mode 06)', true, 'Misfire count per cylinder, catalyst, O2, EVAP tests', 'mode6'],
  ['⛽','Injector codes', true, 'Save per car; read / write where the ECU allows', 'injector'],
  ['⚡','Battery / charging', true, 'Battery voltage and alternator check', 'battery'],
  ['🔧','Coding & special functions', false, 'Service reset, DPF regen, relearns – need licensed brand data (planned)', ''],
  ['⚿','Key / immobiliser programming', false, 'Not supported in REVIX', '']
];
function renderSystems(){
  $('#sysGrid').innerHTML = SYSTEMS.map(([ic, n, on, note], i) => `<button class="sys ${on?'on':'off'}" data-s="${i}"><span class="si">${ic}</span><div><b>${esc(n)}</b><small>${esc(note)}</small></div>${on ? '<span class="tag ok" style="margin-left:auto">Ready</span>' : '<span class="tag" style="margin-left:auto">Locked</span>'}</button>`).join('');
  $$('#sysGrid .sys').forEach(el => el.onclick = () => {
    const sys = SYSTEMS[+el.dataset.s];
    if (!sys[2]) return toast(sys[1] + ': ' + sys[3], true);
    if (sys[4] === 'battery') return batteryCheck();
    launch(sys[4]);
  });
}
async function batteryCheck(){
  if (!needConn(batteryCheck)) return;
  try{
    await withBusy(readVoltage);
    const rpm = sup('0C') ? await withBusy(() => readPid('0C')).catch(()=>null) : null;
    const v = state.values.volt;
    let verdict;
    if (rpm && rpm > 400) verdict = v >= 13.5 && v <= 14.8 ? 'Charging normally (alternator OK)' : v < 13.5 ? 'Low charging voltage – check alternator / belt' : 'Over-charging – check regulator';
    else verdict = v >= 12.5 ? 'Battery healthy (engine off)' : v >= 12.2 ? 'Battery partly discharged' : 'Battery weak – charge or test it';
    await confirmBox('Battery / charging', `${v ? v.toFixed(2) + ' V' : 'No reading'} · Engine ${rpm && rpm > 400 ? 'running (' + Math.round(rpm) + ' rpm)' : 'off'} — ${verdict}. Adapter voltage can read 0.1–0.3 V lower than at the battery.`, 'OK');
  }catch(e){ toast('Battery check failed: ' + e.message, true); }
}
async function autoDetect(){
  if (!needConn(autoDetect)) return;
  procOpen('Identifying the car', 'Reading the VIN from the engine computer', 'vin', PROC_ID);
  identifyVehicle(null);
}
function launch(target, isTab){
  const nav = v => isTab ? showView(v) : go(v);
  switch(target){
    case 'home': return goHome();
    case 'smart': return autoDetect();
    case 'local': renderBrands(); return go('brands');
    case 'reports': return go('reports');
    case 'syslist': return nav('syslist');
    case 'battery': return batteryCheck();
    case 'generic': setVehicle({ brand:'Generic OBD-II', model:'', year:'', vin:(state.vehicle && state.vehicle.vin) || '', auto:false }); state.stack = ['home']; return go('vehicle');
    case 'auto': return autoDetect();
    case 'garage': $('#gSearch').value = ''; renderGarage(); return go('garage');
    case 'recs': renderRecs(); return go('recs');
    case 'guide': if (!$('#guideOut').innerHTML) $('#guideOut').innerHTML = guideListHTML(); return go('guide');
    case 'health': if (state.vehicle && !$('#hReg').value && $('#repReg').value) $('#hReg').value = $('#repReg').value; go('health'); if (!$('#hSteps').children.length) $('#hSteps').innerHTML = '<div class="card empty">Tap <b>Start health scan</b>. It takes about 30–60 seconds.</div>'; return;
    case 'brands': renderBrands(); return go('brands');
    case 'quickcodes': go('codes'); return doReadCodes();
    case 'clearcodes': go('codes'); return doClearCodes();
    case 'codes': go('codes'); if (state.connected) doReadCodes(); return;
    case 'ready': go('ready'); if (state.connected) doReady(); return;
    case 'info': go('info'); if (state.connected) doInfo(); return;
    case 'modules': state.modules = state.modules || load(modStoreKey(), null) || null; return go('syslist');
    case 'injector': if (!$('#injRows').children.length) injRows(); if (!$('#injVeh').value && state.vehicle && state.vehicle.vin) $('#injVeh').value = state.vehicle.vin; return go('injector');
    default: return go(target);
  }
}
function initSettings(){
  const s = state.settings;
  $('#setProto').value = s.protocol; $('#setBaud').value = String(s.baud); $('#setFast').checked = !!s.fast;
  $('#setDelay').value = s.delay; $('#setWake').checked = !!s.wake; $('#setGarage').value = s.garage || ''; $('#setUuid').value = s.uuid || '';
  const save = () => {
    s.protocol = $('#setProto').value; s.baud = +$('#setBaud').value; s.fast = $('#setFast').checked;
    s.delay = Math.max(0, +$('#setDelay').value || 0); s.wake = $('#setWake').checked; s.garage = $('#setGarage').value; s.uuid = $('#setUuid').value.trim();
    store('settings', s);
  };
  ['#setProto','#setBaud','#setFast','#setDelay','#setWake','#setGarage','#setUuid'].forEach(id => $(id).addEventListener('change', save));
}
function init(){
  buildDash(); buildGraphSel(); initSettings(); renderHistory();
  $$('[data-go]').forEach(b => b.onclick = () => launch(b.dataset.go));
  hydrateIcons();
  applyTheme(load('theme', 'dark'));
  $('#hLogo').onclick = () => { if (state.view !== 'home') goHome(); };
  $('#chipMil').onclick = () => { if (state.connected) launch('codes'); };
  $('#chipBat').onclick = () => { if (state.connected) openBTest('rest'); };
  $('#pfStart').onclick = runPerf; $('#pfStop').onclick = () => { state.perfRun = false; };
  $('#btStart').onclick = runBTest; $('#btStop').onclick = () => { state.btRun = false; };
  $('#itStart').onclick = runInjTest; $('#itStop').onclick = () => { state.itRun = false; };
  $('#btnTheme').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; store('theme', t); applyTheme(t); };
  setTimeout(startFullForms, 0);
  $('#btnBack').onclick = goBack;
  $$('[data-lock]').forEach(b => b.onclick = () => toast(b.dataset.lock, true));
  $$('.seg [data-rt]').forEach(b => b.onclick = () => { if (b.dataset.rt === 'recs') launch('recs'); });
  $('#brandSearch').addEventListener('input', renderBrands);
  $('#modelSearch').addEventListener('input', renderModels);
  $('#btnModelOk').onclick = () => {
    const b = state.pickBrand;
    const keepVin = state.pendingVin || (state.vehicle && state.vehicle.brand === b.name ? state.vehicle.vin : '');
    state.pendingVin = '';
    setVehicle({ brand:b.name, model: pickModel === 'Other / not listed' ? '' : pickModel, year:pickYear, vin:keepVin || '', auto:false });
    state.stack = ['home']; go('vehicle');
  };
  renderHome(); renderBrands();
  $('#btnQuickScan').onclick = () => scanModules(false); $('#btnFullScanMods').onclick = () => scanModules(true);
  $('#btnReadAllMods').onclick = readAllModules;
  $('#btnModCodes').onclick = () => modAction('codes'); $('#btnModClear').onclick = () => modAction('clear'); $('#btnModInfo').onclick = () => modAction('info');
  $('#btnModRename').onclick = () => { const m = state.curMod; if (!m) return; const el = $('#modHead .vt'); el.contentEditable = 'true'; el.focus();
    el.onblur = () => { el.contentEditable = 'false'; const names = load(modStoreKey() + '.names', {}); names[m.tx] = el.textContent.trim(); store(modStoreKey() + '.names', names); renderModules(); toast('Module renamed'); }; };
  $('#btnMode6').onclick = runMode6;
  initBranding(); refreshRegList(); renderDue();
  $('#btnHealthShare').onclick = shareHealth; $('#btnRepShare').onclick = shareScan;
  $('#hReg').addEventListener('change', () => fillFromGarage('#hReg', '#hCust', '#hKm'));
  $('#repReg').addEventListener('change', () => fillFromGarage('#repReg', '#repCust', '#repKm'));
  $('#gSearch').addEventListener('input', renderGarage);
  $('#btnGAdd').onclick = () => openVehicle(null);
  $('#btnGvSave').onclick = () => { if (saveVehicle()) renderGvHist(gAll().find(v => v.id === state.curGv)); };
  $('#btnGsAdd').onclick = addServiceEntry;
  $('#btnGvDel').onclick = async () => { if (!state.curGv) return; if (!await confirmBox('Delete this vehicle?', 'Its full history will be deleted too.', 'Delete')) return; gSave(gAll().filter(v => v.id !== state.curGv)); goBack(); renderGarage(); };
  $('#btnGvScan').onclick = () => { const v = saveVehicle(true); if (!v) return; $('#hReg').value = v.reg; $('#hCust').value = v.owner || ''; $('#hKm').value = v.km || ''; if (v.brand) setVehicle({ brand:v.brand, model:v.model || '', year:v.year || '', vin:v.vin || '', auto:false }); launch('health'); };
  $('#btnGvWa').onclick = () => { const v = saveVehicle(true); if (!v) return; if (!v.phone){ toast('Add the owner phone number first', true); return; }
    const when = v.nextDate ? ' on ' + new Date(v.nextDate).toLocaleDateString() : ''; const km = v.nextKm ? ' (or at ' + v.nextKm + ' km)' : '';
    openWhatsApp(v.phone, `Hello ${v.owner || ''}, this is ${state.settings.garage || 'your garage'}. Your vehicle ${v.reg} ${[v.brand, v.model].filter(Boolean).join(' ')} is due for service${when}${km}. Reply to book a slot.${state.settings.gphone ? ' Call: ' + state.settings.gphone : ''}`); };
  $('#btnGvCall').onclick = () => { const ph = $('#gvPhone').value.replace(/[^\d+]/g,''); if (ph) location.href = 'tel:' + ph; else toast('No phone number', true); };
  $('#btnRecDash').onclick = () => { if (!needConn()) return; toggleRec(); };
  $('#recPlay').onclick = togglePlay;
  $('#recSlider').oninput = () => { if (!P.rec) return; const T = P.rec.rows[P.rec.rows.length-1][0]; P.t = T * $('#recSlider').value / 1000; drawRec(); };
  $('#btnGuideGo').onclick = () => openGuide($('#guideCode').value);
  $('#guideCode').addEventListener('keydown', e => { if (e.key === 'Enter') openGuide($('#guideCode').value); });
  $('#btnHealthRun').onclick = runHealth; $('#btnHealthPrint').onclick = printHealth; $('#btnHealthSave').onclick = saveHealth;
  $('#injCyl').onchange = injRows; $('#btnInjSave').onclick = injSave; $('#btnInjLoad').onclick = injLoad;
  $('#btnInjRead').onclick = injRead; $('#btnInjWrite').onclick = injWrite;
  $('#btnConnect').onclick = async () => { if (!state.connected) return $('#connModal').classList.add('show'); if (await confirmBox('Disconnect adapter?', 'Connected to ' + (state.t ? state.t.name : 'adapter') + (state.protocol ? ' · ' + state.protocol : '') + '.', 'Disconnect')) disconnect().then(() => toast('Disconnected')); };
  $('#connCancel').onclick = () => { state.afterConnect = null; $('#connModal').classList.remove('show'); };
  if (!BleTransport.supported()){ $('#optBle').disabled = true; $('#bleNote').textContent = 'Not available in this browser. Use Chrome on Android.'; }
  if (!SerialTransport.supported() && !UsbTransport.supported()){ $('#optSerial').disabled = true; $('#serNote').textContent = 'Not available in this browser. Update Chrome on Android.'; }
  $('#optBle').onclick = () => connect('ble');
  $('#optSerial').onclick = () => connect('serial');
  $('#optDemo').onclick = () => connect('demo');
  $('#btnReadCodes').onclick = doReadCodes; $('#btnClearCodes').onclick = doClearCodes;
  $('#btnReady').onclick = doReady; $('#btnFreeze').onclick = doFreeze; $('#btnInfo').onclick = doInfo;
  $('#btnFullScan').onclick = doFullScan; $('#btnPrint').onclick = printReport; $('#btnSaveRep').onclick = saveReport;
  $('#btnRec').onclick = () => { if (!needConn()) return; toggleRec(); };
  $('#btnCsv').onclick = exportCsv;
  $('#liveAll').onclick = () => { [...state.supported].filter(p => PIDS[p]).forEach(p => state.liveSel.add(p)); store('liveSel', [...state.liveSel]); buildLive(); };
  $('#liveNone').onclick = () => { state.liveSel.clear(); store('liveSel', []); buildLive(); };
  $('#termSend').onclick = () => termSend(); $('#termIn').addEventListener('keydown', e => { if (e.key === 'Enter') termSend(); });
  $$('.qcmd').forEach(b => b.onclick = () => termSend(b.textContent));
  $('#termClear').onclick = () => $('#term').innerHTML = '';
  window.addEventListener('resize', () => state.view === 'graph' && renderGraph());
}
init();
if ('serviceWorker' in navigator && location.protocol === 'https:'){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
