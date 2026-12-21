function dtcFrom(b0, b1){ return 'PCBU'[b0 >> 6] + ((b0 >> 4) & 3) + (b0 & 15).toString(16).toUpperCase() + hx(b1); }
const FTB = {0x00:'',0x01:'general electrical failure',0x02:'general signal failure',0x04:'system internal failure',0x08:'bus signal / message failure',0x11:'circuit short to ground',0x12:'circuit short to battery',0x13:'circuit open',
  0x14:'short to ground or open',0x15:'short to battery or open',0x16:'voltage below threshold',0x17:'voltage above threshold',0x1A:'resistance below threshold',0x1B:'resistance above threshold',0x1C:'voltage out of range',0x1E:'resistance out of range',
  0x29:'signal invalid',0x2F:'signal erratic',0x31:'no signal',0x49:'internal electronic failure',0x4A:'incorrect component installed',0x4B:'over temperature',0x54:'missing calibration',0x55:'not configured',
  0x62:'signal compare failure',0x64:'signal plausibility failure',0x68:'event information',0x71:'actuator stuck',0x87:'missing message',0x92:'performance or incorrect operation',0x96:'component internal failure',0x98:'component over temperature'};
function dtcStatusTags(st){
  const t = [];
  if (st & 0x08) t.push('<span class="tag bad">Confirmed</span>');
  if (st & 0x04) t.push('<span class="tag warn">Pending</span>');
  if (st & 0x01) t.push('<span class="tag bad">Active now</span>');
  if (st & 0x80) t.push('<span class="tag bad">Warning lamp</span>');
  if (!(st & 0x01) && (st & 0x08)) t.push('<span class="tag">Stored / past</span>');
  return t.join('');
}
async function modReadCodes(m){
  await udsBegin();
  let r = await udsReq(m, '19020D');
  if (!r || (r[0] === 0x7F)) r = await udsReq(m, '190208');
  if (!r) throw new Error('Module did not answer');
  if (r[0] === 0x7F) throw new Error('Module refused: ' + nrcText(r[2]));
  const codes = [];
  for (let i=3;i+4<=r.length;i+=4) codes.push({ code: dtcFrom(r[i], r[i+1]), ftb: r[i+2], st: r[i+3] });
  return codes;
}
async function modReadItems(m){
  let r = await udsReq(m, '190A', 6000);
  if (!r || r[0] === 0x7F) r = await udsReq(m, '1902FF', 6000);
  if (!r) throw new Error('Module did not answer');
  if (r[0] === 0x7F) throw new Error('Module refused: ' + nrcText(r[2]));
  const items = [];
  for (let i=3;i+4<=r.length;i+=4) items.push({ code: dtcFrom(r[i], r[i+1]), ftb: r[i+2], st: r[i+3] });
  return items;
}
async function modReadIdent(m, full){
  const DIDS = full ? [['F197','System name'],['F187','Part number'],['F189','Software version'],['F191','Hardware number'],['F18A','Supplier'],['F18C','Serial number'],['F190','VIN']] : [['F197','System name'],['F187','Part number'],['F189','Software version'],['F18A','Supplier']];
  const out = [];
  for (const [d, n] of DIDS){ const r = await udsReq(m, '22' + d, 3000).catch(()=>null); if (r && r[0] === 0x62) out.push([n, asciiOrHex(r.slice(3))]); }
  return out;
}
function shortDesc(code){
  if (DTC_DB[code]) return DTC_DB[code];
  const sys = { P:'engine / powertrain', C:'chassis', B:'body', U:'network' }[code[0]];
  return (describeDTC(code).generic ? 'Generic ' : 'Maker-specific ') + sys + ' item';
}
function itemState(st){ if (st & 0x01) return ['bad','Fault · active']; if (st & 0x08) return ['warn','Fault · stored']; if (st & 0x04) return ['warn','Pending']; if (st & 0x50) return ['','Not tested yet']; return ['ok','OK']; }
function itemCounts(items){ const c = { ok:0, fault:0, pend:0, nt:0 }; for (const x of items){ const s = itemState(x.st)[1]; if (s === 'OK') c.ok++; else if (s.startsWith('Fault')) c.fault++; else if (s === 'Pending') c.pend++; else c.nt++; } return c; }
function itemsSummaryText(items){ const c = itemCounts(items); return `${items.length} items checked · ${c.ok} OK` + (c.fault ? ` · ${c.fault} fault` + (c.fault > 1 ? 's' : '') : '') + (c.pend ? ` · ${c.pend} pending` : '') + (c.nt ? ` · ${c.nt} not tested yet` : ''); }
function itemsHTML(items, ident){
  const c = itemCounts(items);
  const order = x => { const s = itemState(x.st)[0]; return { bad:0, warn:1, '':2, ok:3 }[s]; };
  const rows = items.slice().sort((a, b) => order(a) - order(b));
  return `${ident && ident.length ? `<div class="card" style="margin-bottom:12px"><div class="kicker" style="margin-bottom:8px">Module identification</div><div class="kv">${ident.map(([k, v]) => `<div>${esc(k)}</div><div>${esc(v)}</div>`).join('')}</div></div>` : ''}
  <div class="row" style="margin:0 0 10px"><span class="pill">${items.length} items checked</span><span class="pill ok">${c.ok} OK</span>${c.fault ? `<span class="pill bad">${c.fault} fault</span>` : ''}${c.pend ? `<span class="pill warn">${c.pend} pending</span>` : ''}${c.nt ? `<span class="pill">${c.nt} not tested yet</span>` : ''}</div>
  ${items.length ? `<div class="card" style="padding:0;overflow:auto"><table><thead><tr><th>Item</th><th>What it monitors</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(x => { const [cl, t] = itemState(x.st); const full = x.code + (x.ftb ? '-' + hx(x.ftb) : '');
    return `<tr><td style="font-family:ui-monospace,monospace;font-weight:700">${esc(full)}</td><td>${esc(shortDesc(x.code))}${x.ftb && FTB[x.ftb] ? '<div class="muted" style="font-size:12px">' + esc(FTB[x.ftb]) + '</div>' : ''}</td><td><span class="pill ${cl}">${t}</span></td><td>${cl === 'bad' || cl === 'warn' ? `<button class="btn small" data-guide="${esc(full)}">Assist</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="card empty">This module reported no monitored items.</div>'}
  <p class="muted" style="font-size:12.5px;margin-top:8px">Each item is a circuit or component the module watches (for an airbag module: each airbag, pretensioner and sensor circuit). Maker-specific items show their code; use Assist → Search Google for the exact name on this car.</p>`;
}
function modCodesHTML(codes){
  if (!codes.length) return '<div class="card empty">No fault codes in this module.</div>';
  codes = codes.slice().sort((a, b) => ((b.st & 0x01) - (a.st & 0x01)) || ((b.st & 0x08) - (a.st & 0x08)));
  return '<div class="codes">' + codes.map(c => { const d = describeDTC(c.code); const f = FTB[c.ftb];
    return `<div class="code ${(c.st & 0x09) ? 'high' : ''}"><div class="cc">${c.code}<div class="muted" style="font-size:12px">-${hx(c.ftb)}</div></div><div class="cd">${esc(d.text)}${f ? '<div class="muted">Fault type: ' + esc(f) + '</div>' : ''}<div style="margin-top:6px">${dtcStatusTags(c.st)}</div>${guideBtn(c.code + '-' + hx(c.ftb))}</div></div>`; }).join('') + '</div>';
}
async function readAllModules(){
  if (!needConn(readAllModules)) return;
  prog('#modProg', 1);
  try{
    $('#modInfo').textContent = 'Reading engine codes…';
    try{ state.lastCodes = await withBusy(readCodes); }catch(e){}
    await withBusy(async () => {
      await udsBegin();
      for (const m of state.modules){
        $('#modInfo').textContent = 'Reading ' + modName(m) + '…';
        try{ m.codes = await modReadCodes(m); m.err = null; }catch(e){ m.codes = null; m.err = e.message; }
        renderModules();
      }
    });
    const total = state.modules.reduce((a, m) => a + (m.codes ? m.codes.length : 0), 0);
    $('#modInfo').textContent = `${total} fault codes across ${state.modules.length} modules`;
    state.lastModuleScan = state.modules.map(m => ({ name: modName(m), tx: m.tx, codes: m.codes, err: m.err }));
  }catch(e){ toast(e.message, true); }
  finally{ await withBusy(udsEnd).catch(()=>{}); prog('#modProg', 0); }
}
function openModule(i){
  state.curMod = state.modules[i];
  const m = state.curMod;
  $('#modHead').innerHTML = `<span class="lic" style="width:48px;height:48px;border-radius:14px;background:var(--panel2);display:flex;align-items:center;justify-content:center;color:var(--accent)">${ic('module', 26)}</span><div style="flex:1"><div class="vt">${esc(modName(m))}</div><div class="muted">Address 0x${hex3(m.tx)} → 0x${hex3(m.rx)}</div></div>`;
  $('#modOut').innerHTML = m.codes ? modCodesHTML(m.codes) : '<div class="card empty">Tap Read codes.</div>';
  go('module');
}
async function modAction(kind){
  const m = state.curMod; if (!m) return;
  if (!needConn(() => modAction(kind))) return;
  if (kind === 'clear'){
    const ok = await confirmBox('Clear codes in ' + modName(m) + '?', 'Engine off, ignition on. Fix the fault first – airbag and ABS lights come back if the problem is still there.', 'Clear codes');
    if (!ok) return;
  }
  prog('#modOneProg', 1);
  try{
    await withBusy(async () => {
      if (kind === 'codes'){ m.codes = await modReadCodes(m); $('#modOut').innerHTML = modCodesHTML(m.codes); }
      else if (kind === 'clear'){
        await udsBegin();
        const r = await udsReq(m, '14FFFFFF', 8000);
        if (!r) throw new Error('Module did not answer');
        if (r[0] === 0x7F) throw new Error('Module refused: ' + nrcText(r[2]));
        toast('Codes cleared in ' + modName(m));
        m.codes = await modReadCodes(m); $('#modOut').innerHTML = modCodesHTML(m.codes);
      }
      else if (kind === 'items'){
        await udsBegin();
        m.ident = await modReadIdent(m, false);
        m.items = await modReadItems(m); m.codes = m.items.filter(x => x.st & 0x0D);
        $('#modOut').innerHTML = itemsHTML(m.items, m.ident);
      }
      else if (kind === 'info'){
        await udsBegin();
        const DIDS = [['F190','VIN'],['F187','Part number'],['F18A','Supplier'],['F191','Hardware number'],['F189','Software version'],['F188','ECU software number'],['F18C','Serial number'],['F197','System name']];
        const rows = [];
        for (const [d, n] of DIDS){ const r = await udsReq(m, '22' + d, 3000).catch(()=>null); rows.push([n, r && r[0] === 0x62 ? asciiOrHex(r.slice(3)) : '—']); }
        $('#modOut').innerHTML = '<div class="card"><div class="kv">' + rows.map(([k, v]) => `<div>${esc(k)}</div><div>${esc(v)}</div>`).join('') + '</div></div>';
      }
    });
    renderModules();
  }catch(e){ toast(e.message, true); $('#modOut').innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
  finally{ await withBusy(udsEnd).catch(()=>{}); prog('#modOneProg', 0); }
}

/* ---------- Mode 06 on-board monitor tests ---------- */
const UAS = {0x01:[1,''],0x02:[0.1,''],0x03:[0.01,''],0x04:[0.001,''],0x05:[0.0000305,''],0x06:[0.000305,''],0x07:[0.25,'rpm'],0x08:[0.01,'km/h'],0x09:[1,'km/h'],
  0x0A:[0.122,'mV'],0x0B:[0.001,'V'],0x0C:[0.01,'V'],0x0D:[0.00390625,'mA'],0x0E:[0.001,'A'],0x0F:[0.01,'A'],0x10:[1,'ms'],0x11:[100,'ms'],0x12:[1,'s'],0x13:[1,'mΩ'],0x14:[1,'Ω'],0x15:[1,'kΩ'],
  0x16:[0.1,'°C',-40],0x17:[0.01,'kPa'],0x18:[0.0117,'kPa'],0x19:[0.079,'kPa'],0x1A:[1,'kPa'],0x1B:[10,'kPa'],0x1C:[0.01,'°'],0x1D:[0.5,'°'],0x1E:[0.0000305,'λ'],0x1F:[0.05,'AFR'],
  0x20:[0.0039062,''],0x21:[1,'mHz'],0x22:[1,'Hz'],0x23:[1,'kHz'],0x24:[1,'counts'],0x25:[1,'km'],0x26:[0.1,'mV/ms'],0x27:[0.01,'g/s'],0x28:[1,'g/s'],0x29:[0.25,'Pa/s'],0x2A:[0.001,'kg/h'],
  0x2B:[1,'switches'],0x2C:[0.01,'g/cyl'],0x2D:[0.01,'mg/stroke'],0x2F:[0.01,'%'],0x30:[0.001526,'%'],0x31:[0.001,'L'],0x34:[1,'min'],0x35:[10,'ms'],
  0x81:[1,'',0,1],0x82:[0.1,'',0,1],0x83:[0.01,'',0,1],0x84:[0.001,'',0,1],0x8A:[0.122,'mV',0,1],0x8B:[0.001,'V',0,1],0x8C:[0.01,'V',0,1],0x8E:[0.001,'A',0,1],0x90:[1,'ms',0,1],0x96:[0.1,'°C',0,1],0x9C:[0.01,'°',0,1],0x9D:[0.5,'°',0,1],0xAF:[0.01,'%',0,1]};
function m6Val(uas, raw){ const u = UAS[uas]; if (!u) return { v: raw, unit: '(raw)' }; let x = raw; if (u[3] && x > 32767) x -= 65536; return { v: x*u[0] + (u[2]||0), unit: u[1] }; }
const MID_NAMES = {0x01:'O2 sensor B1S1',0x02:'O2 sensor B1S2',0x03:'O2 sensor B1S3',0x05:'O2 sensor B2S1',0x06:'O2 sensor B2S2',0x21:'Catalyst B1',0x22:'Catalyst B2',0x31:'EGR B1',0x32:'EGR B2',0x35:'VVT B1',0x36:'VVT B2',
  0x39:'EVAP (cap off)',0x3A:'EVAP 0.090"',0x3B:'EVAP 0.040"',0x3C:'EVAP 0.020"',0x3D:'Purge flow',0x41:'O2 heater B1S1',0x42:'O2 heater B1S2',0x45:'O2 heater B2S1',0x46:'O2 heater B2S2',
  0x71:'Secondary air 1',0x81:'Fuel system B1',0x82:'Fuel system B2',0x85:'Boost pressure B1',0x90:'NOx adsorber B1',0x98:'NOx catalyst B1',0xA1:'Misfire – general',0xB0:'Particulate filter B1'};
for (let c=1;c<=12;c++) MID_NAMES[0xA1 + c] = 'Misfire – cylinder ' + c;
async function runMode6(){
  if (!needConn(runMode6)) return;
  if (!state.isCAN){ toast('Monitor tests in REVIX work on CAN cars only.', true); return; }
  prog('#m6Prog', 1); $('#m6Info').textContent = 'Finding supported tests…';
  try{
    const results = await withBusy(async () => {
      const sup6 = new Set(); let base = 0;
      for (;;){
        const r = await state.elm.send('06' + hx(base), 4000).catch(()=>[]);
        const msg = parseMessages(r).find(m => m.startsWith('46' + hx(base)));
        if (!msg) break;
        const mask = parseInt(msg.slice(4, 12), 16) >>> 0;
        for (let i=1;i<=32;i++) if ((mask >>> (32-i)) & 1) sup6.add(base + i);
        if (!sup6.has(base + 0x20) || base >= 0xE0) break;
        base += 0x20;
      }
      const tests = [];
      const mids = [...sup6].filter(m => m % 0x20 !== 0).sort((a,b) => a-b);
      let k = 0;
      for (const mid of mids){
        $('#m6Info').textContent = `Reading test ${++k} of ${mids.length}…`;
        const r = await state.elm.send('06' + hx(mid), 4000).catch(()=>[]);
        for (const msg of parseMessages(r)){
          if (!msg.startsWith('46')) continue;
          const b = hexBytes(msg.slice(2));
          for (let i=0;i+9<=b.length;i+=9){
            const [m, tid, uas] = b.slice(i, i+3);
            const raw = (b[i+3]<<8)|b[i+4], mn = (b[i+5]<<8)|b[i+6], mx = (b[i+7]<<8)|b[i+8];
            tests.push({ mid:m, tid, uas, val: m6Val(uas, raw), min: m6Val(uas, mn), max: m6Val(uas, mx), pass: raw >= mn && raw <= mx });
          }
        }
      }
      return tests;
    });
    state.lastMode6 = results;
    renderMode6(results);
    $('#m6Info').textContent = results.length ? `${results.length} test results` : 'Car reported no test results.';
  }catch(e){ toast('Monitor tests failed: ' + e.message, true); }
  finally{ prog('#m6Prog', 0); }
}
function renderMode6(tests){
  if (!tests.length){ $('#m6Out').innerHTML = '<div class="card empty">No results. Drive the car through a full warm-up and try again.</div>'; return; }
  const mis = {};
  for (const t of tests) if (t.mid >= 0xA2 && t.mid <= 0xAD){ const c = t.mid - 0xA1; mis[c] = mis[c] || {}; if (t.tid === 0x0B) mis[c].avg = t.val.v; if (t.tid === 0x0C) mis[c].last = t.val.v; }
  const cyls = Object.keys(mis).map(Number).sort((a,b) => a-b);
  let html = '';
  if (cyls.length){
    const worst = Math.max(...cyls.map(c => Math.max(mis[c].avg||0, mis[c].last||0)));
    html += '<h3>Misfire counts per cylinder</h3><div class="card" style="padding:0;margin-bottom:16px"><table><thead><tr><th>Cylinder</th><th>Last drive cycle</th><th>Average (last 10 cycles)</th><th></th></tr></thead><tbody>' +
      cyls.map(c => { const v = Math.max(mis[c].avg||0, mis[c].last||0); const bad = v > 0 && v === worst && worst >= 5;
        return `<tr><td><b>Cylinder ${c}</b></td><td class="num">${mis[c].last ?? '—'}</td><td class="num">${mis[c].avg ?? '—'}</td><td>${bad ? '<span class="tag bad">Check this cylinder</span>' : v > 0 ? '<span class="tag warn">Some misfires</span>' : '<span class="tag ok">Clean</span>'}</td></tr>`; }).join('') +
      '</tbody></table></div><p class="muted">A cylinder with far more misfires than the others points to its ' + (isDiesel() ? 'injector, glow plug or compression' : 'plug, coil, injector or compression') + '.</p>';
  }
  const other = tests.filter(t => !(t.mid >= 0xA1 && t.mid <= 0xAD));
  if (other.length){
    html += '<h3>Other self-tests</h3><div class="card" style="padding:0"><table><thead><tr><th>Monitor</th><th>Test</th><th>Value</th><th>Min</th><th>Max</th><th>Result</th></tr></thead><tbody>' +
      other.map(t => `<tr><td>${esc(MID_NAMES[t.mid] || 'Monitor 0x' + hx(t.mid))}</td><td class="muted">TID ${hx(t.tid)}</td><td class="num">${+t.val.v.toFixed(3)} ${esc(t.val.unit)}</td><td class="muted">${+t.min.v.toFixed(3)}</td><td class="muted">${+t.max.v.toFixed(3)}</td><td>${t.pass ? '<span class="tag ok">Pass</span>' : '<span class="tag bad">Fail</span>'}</td></tr>`).join('') +
      '</tbody></table></div>';
  }
  $('#m6Out').innerHTML = html;
}

/* ---------- Injector codes ---------- */
function injRows(){
  const n = +$('#injCyl').value, prev = $$('#injRows input').map(i => i.value);
  $('#injRows').innerHTML = Array.from({length:n}, (_, i) => `<div class="row" style="margin:0 0 8px"><b style="width:110px">Cylinder ${i+1}</b><input type="text" class="injc" data-c="${i}" value="${esc(prev[i] || '')}" placeholder="Code from injector label" style="flex:1;font-family:ui-monospace,monospace;text-transform:uppercase" autocapitalize="characters"><span class="muted injr" data-c="${i}" style="min-width:160px"></span></div>`).join('');
}
function injKey(){ return 'inj.' + ($('#injVeh').value.trim().toUpperCase() || (state.vehicle && state.vehicle.vin) || 'default'); }
function injSave(){ const codes = $$('#injRows .injc').map(i => i.value.trim().toUpperCase()); store(injKey(), { cyl: +$('#injCyl').value, codes, date: new Date().toISOString() }); toast('Injector codes saved for ' + injKey().slice(4)); }
function injLoad(){ const d = load(injKey(), null); if (!d){ toast('Nothing saved for ' + injKey().slice(4), true); return; } $('#injCyl').value = d.cyl; injRows(); $$('#injRows .injc').forEach((i, k) => i.value = d.codes[k] || ''); toast('Loaded codes from ' + new Date(d.date).toLocaleDateString()); }
function injModule(){ return { tx: parseInt($('#injTx').value, 16), rx: parseInt($('#injRx').value, 16) }; }
function injDids(){
  const d0 = parseInt($('#injDid').value, 16), step = parseInt($('#injStep').value, 16) || 0, n = +$('#injCyl').value;
  if (isNaN(d0)) throw new Error('Enter the DID for cylinder 1 (hex, e.g. 0130) from the service manual.');
  return Array.from({length:n}, (_, i) => (d0 + step*i).toString(16).toUpperCase().padStart(4,'0'));
}
async function injRead(){
  if (!needConn(injRead)) return;
  prog('#injProg', 1);
  try{
    const dids = injDids(), mod = injModule();
    await withBusy(async () => {
      await udsBegin();
      await udsReq(mod, '1003', 3000).catch(()=>null);
      for (let i=0;i<dids.length;i++){
        const r = await udsReq(mod, '22' + dids[i], 4000);
        const out = $(`#injRows .injr[data-c="${i}"]`);
        if (!r) out.textContent = 'ECU: no answer';
        else if (r[0] === 0x7F) out.textContent = 'ECU: ' + nrcText(r[2]);
        else out.textContent = 'ECU: ' + ($('#injFmt').value === 'hex' ? r.slice(3).map(hx).join('') : asciiOrHex(r.slice(3)));
      }
    });
    $('#injInfo').textContent = 'Read done – ECU values are shown next to each cylinder.';
  }catch(e){ toast(e.message, true); $('#injInfo').textContent = e.message; }
  finally{ await withBusy(udsEnd).catch(()=>{}); prog('#injProg', 0); }
}
async function injWrite(){
  if (!needConn(injWrite)) return;
  let dids;
  try{ dids = injDids(); }catch(e){ toast(e.message, true); return; }
  const codes = $$('#injRows .injc').map(i => i.value.trim().toUpperCase());
  if (codes.some(c => !c)){ toast('Fill in the code for every cylinder first.', true); return; }
  const fmt = $('#injFmt').value;
  if (fmt === 'hex' && codes.some(c => !/^([0-9A-F]{2})+$/.test(c))){ toast('Hex format needs an even number of 0-9 / A-F characters.', true); return; }
  await withBusy(readVoltage).catch(()=>{});
  const v = state.values.volt;
  if (v && v < 12.0){ toast('Battery is ' + v.toFixed(1) + ' V. Charge it above 12 V before writing to the ECU.', true); return; }
  const rpm = sup('0C') ? await withBusy(() => readPid('0C')).catch(()=>null) : null;
  if (rpm && rpm > 200){ toast('Switch the engine OFF (ignition ON) before writing injector codes.', true); return; }
  const ok = await confirmBox('Write injector codes to the ECU?', 'Wrong codes or wrong DIDs make the engine run badly. Only continue with codes from the injector labels and DIDs from this engine\'s service manual. Write ' + codes.length + ' codes to module 0x' + hex3(injModule().tx) + '?', 'Write now');
  if (!ok) return;
  prog('#injProg', 1);
  try{
    const mod = injModule();
    await withBusy(async () => {
      await udsBegin();
      const s = await udsReq(mod, '1003', 3000);
      if (s && s[0] === 0x7F) throw new Error('ECU would not enter extended session: ' + nrcText(s[2]));
      for (let i=0;i<dids.length;i++){
        const data = fmt === 'hex' ? codes[i] : Array.from(codes[i]).map(c => hx(c.charCodeAt(0))).join('');
        const r = await udsReq(mod, '2E' + dids[i] + data, 6000);
        const out = $(`#injRows .injr[data-c="${i}"]`);
        if (!r){ out.textContent = 'No answer'; throw new Error('ECU did not answer for cylinder ' + (i+1)); }
        if (r[0] === 0x7F){ out.textContent = 'Refused'; throw new Error('Cylinder ' + (i+1) + ': ' + nrcText(r[2]) + (r[2] === 0x33 ? '. REVIX cannot unlock brand security – this ECU needs the brand\'s licensed tool or data.' : '')); }
        out.textContent = '✓ Written';
      }
      await udsReq(mod, '1001', 3000).catch(()=>null);
    });
    $('#injInfo').textContent = 'All codes written. Switch ignition OFF for 30 s, then read them back to verify.';
    toast('Injector codes written');
  }catch(e){ toast(e.message, true); $('#injInfo').textContent = e.message; }
  finally{ await withBusy(udsEnd).catch(()=>{}); prog('#injProg', 0); }
}

/* =========================================================
   Vehicle Health Check (one-tap full scan + scored report)
   ========================================================= */
const H_STEPS = [
  ['info','Vehicle info','VIN, ECU and protocol'],
  ['battery','Battery & charging','Voltage, alternator'],
  ['engine','Engine fault codes','Stored, pending, permanent'],
  ['ready','Readiness monitors','Emission self-tests / PUC'],
  ['modules','All systems','ABS, airbag, body, cluster… (CAN cars)'],
  ['misfire','Misfire & self-tests','Mode 06 per-cylinder counts'],
  ['live','All engine sensors','Every sensor the car supports']
];
const H_ICON = { info:'info', battery:'battery', engine:'engine', ready:'check', modules:'module', misfire:'wave', live:'gauge' };
const SCAN = { idx:0, frac:0, t0:0 };
function scanPct(){ return Math.min(100, Math.round(((SCAN.idx + SCAN.frac) / H_STEPS.length) * 100)); }
function scanHeader(label){
  const pct = scanPct();
  const el = $('#scanHead'); if (!el) return;
  el.innerHTML = `<svg viewBox="0 0 120 120" width="104" height="104"><circle cx="60" cy="60" r="50" fill="none" style="stroke:var(--line)" stroke-width="9"/><circle cx="60" cy="60" r="50" fill="none" stroke="url(#sg)" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 60 60)"/><defs><linearGradient id="sg"><stop offset="0" stop-color="#a98549"/><stop offset="1" stop-color="#e3c98f"/></linearGradient></defs><text x="60" y="67" text-anchor="middle" font-size="24" font-weight="800" fill="currentColor">${pct}%</text></svg>
    <div><div class="kicker">${pct >= 100 ? 'Scan complete' : 'Scanning vehicle'}</div><div class="now">${esc(label)}</div><div class="muted" style="font-size:13px">Step ${Math.min(SCAN.idx + 1, H_STEPS.length)} of ${H_STEPS.length} · ${Math.round((Date.now() - SCAN.t0) / 1000)} s</div></div>`;
  $('#scanBar').style.width = pct + '%';
}
function hStepUI(id, cls, note, lvl){
  const el = $('#hs-' + id); if (!el) return;
  el.className = 'srow ' + (cls === 'run' ? 'run' : cls === 'wait' ? 'wait' : '');
  const pill = el.querySelector('.pill');
  if (cls === 'run'){ pill.className = 'pill run'; pill.textContent = 'Scanning…'; if (note) el.querySelector('small').textContent = note; scanHeader(el.querySelector('.sn b').textContent); }
  else if (cls === 'done'){ pill.className = 'pill ' + (lvl || ''); pill.textContent = note || 'Done'; }
  else if (cls === 'skip'){ pill.className = 'pill'; pill.textContent = 'Skipped'; if (note) el.querySelector('small').textContent = note; }
  else if (cls === 'fail'){ pill.className = 'pill bad'; pill.textContent = 'Error'; if (note) el.querySelector('small').textContent = note; }
}
function scanSubRow(id, name, sub){
  const host = $('#hs-mods'); if (!host || $('#hs-' + id)) return;
  host.insertAdjacentHTML('beforeend', `<div class="srow sub wait" id="hs-${id}"><span class="lic">${ic('module', 18)}</span><div class="sn"><b>${esc(name)}</b><small>${esc(sub)}</small></div><span class="pill">Waiting</span></div>`);
}
async function runHealth(){
  if (!needConn(runHealth)) return;
  $('#btnHealthRun').disabled = true; $('#btnHealthPrint').disabled = $('#btnHealthSave').disabled = $('#btnHealthShare').disabled = true;
  $('#hOut').innerHTML = ''; $('#hSteps').style.display = '';
  SCAN.idx = 0; SCAN.frac = 0; SCAN.t0 = Date.now();
  $('#hSteps').innerHTML = `<div class="scanbox"><div class="scanhead" id="scanHead"></div><div class="sbar"><i id="scanBar"></i></div>
    ${H_STEPS.map(([id, n, d]) => `<div class="srow wait" id="hs-${id}"><span class="lic">${ic(H_ICON[id], 18)}</span><div class="sn"><b>${n}</b><small>${d}</small></div><span class="pill">Waiting</span></div>${id === 'modules' ? '<div id="hs-mods"></div>' : ''}`).join('')}</div>`;
  scanHeader('Starting…');
  const tick = setInterval(() => scanHeader(($('.srow.run .sn b') || {}).textContent || 'Scanning'), 1000);
  const R = { date:new Date().toISOString(), veh: vehLabel(state.vehicle), cust:$('#hCust').value.trim(), reg:$('#hReg').value.trim().toUpperCase(), km:$('#hKm').value.trim() };
  const step = async (id, fn) => { SCAN.frac = 0; hStepUI(id, 'run'); try{ const r = await fn(); if (r === 'skip') hStepUI(id, 'skip', R[id + 'Skip'] || 'Not available on this car'); else if (r && typeof r === 'object') hStepUI(id, 'done', r.t, r.l); else hStepUI(id, 'done', r); }catch(e){ R[id + 'Err'] = e.message; hStepUI(id, 'fail', e.message); } SCAN.idx++; SCAN.frac = 0; scanHeader('…'); };
  try{
    await step('info', async () => { R.info = await withBusy(readInfo); return { t: R.info.vin ? 'VIN read' : 'No VIN', l: R.info.vin ? 'ok' : '' }; });
    await step('battery', async () => {
      await withBusy(readVoltage); R.volt = state.values.volt;
      R.rpm = sup('0C') ? await withBusy(() => readPid('0C')).catch(()=>null) : null;
      return R.volt ? { t: R.volt.toFixed(1) + ' V', l: (R.rpm > 400 ? R.volt >= 13.3 && R.volt <= 14.9 : R.volt >= 12.4) ? 'ok' : 'warn' } : 'No reading';
    });
    await step('engine', async () => { R.codes = await withBusy(readCodes); state.lastCodes = R.codes; const n = R.codes.stored.length + R.codes.pending.length; return n ? { t:'Fault ' + n, l: R.codes.stored.length ? 'bad' : 'warn' } : { t:'Normal', l:'ok' }; });
    await step('ready', async () => { const st = R.codes && R.codes.status; if (!st || !st.bytes){ R.readySkip = 'Car did not report readiness'; return 'skip'; } R.rd = parseReadiness(st.bytes); const inc = R.rd.mons.filter(m => m.av && !m.ok).length; return inc ? { t: inc + ' incomplete', l:'warn' } : { t:'Complete', l:'ok' }; });
    await step('modules', async () => {
      if (!/^[68]$/.test(state.protoNum || '')){ R.modulesSkip = 'Needs an 11-bit CAN car'; return 'skip'; }
      const mods = await withBusy(async () => {
        await udsBegin('19');
        await state.elm.send('ATCF700', 3000).catch(()=>{}); await state.elm.send('ATCM700', 3000).catch(()=>{});
        const found = new Map();
        for (let k=0;k<QUICK_IDS.length;k++){
          const id = QUICK_IDS[k]; SCAN.frac = 0.6 * k / QUICK_IDS.length; hStepUI('modules', 'run', `Searching addresses ${k+1}/${QUICK_IDS.length} · ${found.size} found`);
          await state.elm.send('ATSH' + hex3(id), 2000).catch(()=>{});
          const lines = await state.elm.send('3E00', 1500).catch(()=>[]);
          for (const f of parseCanFrames(lines)) if ((f.data[0] === 0x7E || (f.data[0] === 0x7F && f.data[1] === 0x3E)) && !found.has(id)){ found.set(id, { tx:id, rx:f.id }); if (id !== 0x7E0) scanSubRow('m' + id, modName({ tx:id }), 'Address 0x' + hex3(id)); }
        }
        await state.elm.send('ATST64', 2000).catch(()=>{});
        const list = [...found.values()];
        for (const [mi, m] of list.entries()){
          SCAN.frac = 0.6 + 0.4 * mi / Math.max(1, list.length);
          hStepUI('modules', 'run', 'Reading ' + modName(m) + '…'); hStepUI('m' + m.tx, 'run');
          m.ident = await modReadIdent(m, false).catch(()=>[]);
          const nm = (m.ident.find(x => x[0] === 'System name') || [])[1]; if (nm) m.sysName = nm;
          try{ m.items = await modReadItems(m); m.codes = m.items.filter(x => x.st & 0x0D); m.err = null; }
          catch(e){ try{ m.codes = await modReadCodes(m); m.err = null; }catch(e2){ m.codes = null; m.err = e2.message; } }
          const subEl = $('#hs-m' + m.tx); if (subEl && m.items) subEl.querySelector('small').textContent = itemsSummaryText(m.items);
          const sub = $('#hs-m' + m.tx); if (sub) sub.querySelector('b').textContent = modName(m);
          const [lv, txt] = modStatus(m); hStepUI('m' + m.tx, 'done', m.items ? (m.codes.length ? txt : 'All ' + itemCounts(m.items).ok + ' OK') : txt, lv);
        }
        return list;
      }).finally(() => withBusy(udsEnd).catch(()=>{}));
      state.modules = mods; store(modStoreKey(), mods);
      R.modules = mods.map(m => ({ tx:m.tx, name:modName(m), codes:m.codes, err:m.err, items:m.items || null, ident:m.ident || [] }));
      state.lastModuleScan = R.modules;
      const n = mods.reduce((a, m) => a + (m.codes ? m.codes.length : 0), 0);
      return { t: mods.length + ' found' + (n ? ' · ' + n + ' fault' + (n>1?'s':'') : ''), l: n ? 'warn' : 'ok' };
    });
    await step('misfire', async () => {
      if (!state.isCAN){ R.misfireSkip = 'CAN cars only'; return 'skip'; }
      const before = state.lastMode6;
      await runMode6();
      if (state.lastMode6 === before || !state.lastMode6 || !state.lastMode6.length){ R.misfireSkip = 'Car reported no self-test data'; return 'skip'; }
      R.mode6 = state.lastMode6; const mx = Math.max(0, ...R.mode6.filter(t => t.mid >= 0xA2 && t.mid <= 0xAD).map(t => t.val.v)); const fl = R.mode6.filter(t => !t.pass).length; return mx >= 5 || fl ? { t:'Problem found', l:'bad' } : { t:'Normal', l:'ok' };
    });
    await step('live', async () => {
      const L = {}, all = [...state.supported].filter(p => PIDS[p]).sort();
      for (const [k, p] of all.entries()){ SCAN.frac = k / Math.max(1, all.length); hStepUI('live', 'run', `Reading sensor ${k+1} of ${all.length} · ${PIDS[p].n}`); const v = await withBusy(() => readPid(p)).catch(()=>null); if (v != null) L[p] = v; }
      R.live = L; const n = Object.keys(L).length; return n ? { t: n + ' sensors', l:'ok' } : 'No live data';
    });
  } finally { $('#btnHealthRun').disabled = false; clearInterval(tick); SCAN.idx = H_STEPS.length; scanHeader('Done'); }
  const H = scoreHealth(R); R.health = H;
  state.lastHealth = R;
  showHealthResult(R);
  $('#hSteps').style.display = 'none';
  $('#hOut').insertAdjacentHTML('beforeend', '<div style="margin-top:12px"><button class="btn small" id="hShowSteps">Show scan steps</button></div>');
  $('#hOut').insertAdjacentHTML('beforeend', resBarHTML(R));
  bindResBar(R);
  $('#hShowSteps').onclick = () => { const st = $('#hSteps').style; st.display = st.display === 'none' ? '' : 'none'; };
  $('#hShowSteps').textContent = 'Show scan details';
  $('#btnHealthRun').hidden = true;
  $('main').scrollTop = 0;
  $('#btnHealthPrint').disabled = $('#btnHealthSave').disabled = $('#btnHealthShare').disabled = false;
  if (R.reg){ const allCodes = H.sys.flatMap(x => x.codes || []);
    garageLogScan(R.reg, { type:'health', date:R.date, km:+R.km || '', score:H.score, text:'Health check: ' + H.score + '/100 – ' + H.grade + (allCodes.length ? '' : ' – no fault codes'), codes:[...new Set(allCodes)].slice(0,12) },
      { owner:R.cust, km:R.km, vin:R.info && R.info.vin, brand:state.vehicle && state.vehicle.brand, model:state.vehicle && state.vehicle.model, year:state.vehicle && state.vehicle.year }); }
  const hist = load('history', []);
  hist.unshift({ type:'health', date:R.date, veh:R.veh, reg:R.reg, cust:R.cust, vin:R.info && R.info.vin, score:H.score, grade:H.grade,
    stored: R.codes ? R.codes.stored : [], pending: R.codes ? R.codes.pending : [], mil: R.codes && R.codes.status ? R.codes.status.mil : null });
  store('history', hist.slice(0, 200));
  toast('Health check complete · score ' + H.score + '/100');
}
function scoreHealth(R){
  const sys = []; let score = 100;
  const add = (o) => { sys.push(o); score -= o.pen || 0; };
  // Engine
  if (R.codes){
    const issues = [], c = R.codes; let pen = 0;
    for (const x of c.stored){ const hi = dtcSeverity(x) === 'high'; pen += hi ? 18 : 12; issues.push({ t: x + ' – ' + describeDTC(x).text, lvl:'bad' }); }
    for (const x of c.pending){ pen += 5; issues.push({ t: x + ' (pending) – ' + describeDTC(x).text, lvl:'warn' }); }
    for (const x of (c.permanent || [])) if (!c.stored.includes(x)){ pen += 4; issues.push({ t: x + ' (permanent) – clears itself after the fix is confirmed', lvl:'warn' }); }
    if (c.status && c.status.mil){ pen += 8; issues.unshift({ t:'Check engine light is ON', lvl:'bad' }); }
    add({ id:'engine', codes:[...c.stored, ...c.pending], name:'ECM', icon:'engine', pen:Math.min(pen, 45), status: c.stored.length || (c.status && c.status.mil) ? 'bad' : (c.pending.length ? 'warn' : 'ok'), issues, act:'engine' });
  } else add({ id:'engine', name:'ECM', icon:'engine', status:'na', issues:[{ t:R.engineErr || 'Not read', lvl:'' }] });
  // Modules
  if (R.modules){
    for (const m of R.modules){
      if (m.tx === 0x7E0) continue;
      const issues = [], codes = (m.codes || []).filter(c => c.st & 0x0D); let pen = 0;
      for (const c of codes){ const crit = /airbag|abs|srs|esp|brake/i.test(m.name); pen += (c.st & 0x01) ? (crit ? 12 : 8) : (crit ? 6 : 3); issues.push({ t: c.code + '-' + hx(c.ftb) + ' – ' + shortDesc(c.code) + (FTB[c.ftb] ? ' (' + FTB[c.ftb] + ')' : '') + ((c.st & 0x01) ? ' · active' : ' · stored'), lvl:(c.st & 0x01) ? 'bad' : 'warn' }); }
      if (m.err) issues.push({ t:'Could not read: ' + m.err, lvl:'' });
      if (!codes.length && !m.err) issues.push({ t: m.items ? 'All monitored items OK' + (itemCounts(m.items).nt ? ' (' + itemCounts(m.items).nt + ' not tested yet)' : '') : 'No fault codes', lvl:'' });
      add({ id:'mod' + m.tx, summary: m.items ? itemsSummaryText(m.items) : '', codes:codes.map(c => c.code), name:m.name, icon:'module', pen:Math.min(pen, 25), status: m.err && !codes.length ? 'na' : codes.some(c => c.st & 0x01) ? 'bad' : codes.length ? 'warn' : 'ok', issues, act:'module', arg:m.tx });
    }
  } else add({ id:'modules', name:'Other systems (ABS, airbag, body…)', icon:'module', status:'na', issues:[{ t:R.modulesSkip || R.modulesErr || 'Not scanned', lvl:'' }], act:'modules' });
  // Misfire
  if (R.mode6){
    const mis = {}; for (const t of R.mode6) if (t.mid >= 0xA2 && t.mid <= 0xAD){ const cyl = t.mid - 0xA1; mis[cyl] = Math.max(mis[cyl] || 0, t.val.v); }
    const fails = R.mode6.filter(t => !t.pass && !(t.mid >= 0xA1 && t.mid <= 0xAD));
    const issues = []; let pen = 0;
    const worst = Math.max(0, ...Object.values(mis));
    const mcodes = [];
    for (const [cyl, v] of Object.entries(mis)) if (v >= 5 && v === worst){ pen += 10; mcodes.push('P030' + cyl); issues.push({ t:`Cylinder ${cyl}: ${v} misfires – ` + (isDiesel() ? 'check injector, glow plug, compression' : 'check plug, coil, injector'), lvl:'bad' }); } else if (v > 0) issues.push({ t:`Cylinder ${cyl}: ${v} misfires`, lvl:'warn' });
    for (const f of fails){ pen += 5; issues.push({ t:(MID_NAMES[f.mid] || 'Monitor ' + hx(f.mid)) + ' self-test FAILED', lvl:'bad' }); }
    add({ id:'misfire', codes:mcodes, name:'Misfire & self-tests', icon:'wave', pen:Math.min(pen, 20), status: pen >= 10 ? 'bad' : issues.length ? 'warn' : 'ok', issues, act:'mode6' });
  } else add({ id:'misfire', name:'Misfire & self-tests', icon:'wave', status:'na', issues:[{ t:R.misfireSkip || 'No data', lvl:'' }] });
  // Battery
  { const v = R.volt, running = R.rpm && R.rpm > 400; const issues = []; let st = 'ok', pen = 0;
    if (!v){ st = 'na'; issues.push({ t:'No voltage reading', lvl:'' }); }
    else if (running){ if (v < 13.3){ st='bad'; pen=8; issues.push({ t:v.toFixed(1)+' V while running – alternator not charging well', lvl:'bad' }); } else if (v > 14.9){ st='bad'; pen=8; issues.push({ t:v.toFixed(1)+' V – over-charging, check regulator', lvl:'bad' }); } else issues.push({ t:v.toFixed(1)+' V while running – charging OK', lvl:'' }); }
    else { if (v < 12.2){ st='bad'; pen=8; issues.push({ t:v.toFixed(1)+' V engine off – battery weak', lvl:'bad' }); } else if (v < 12.5){ st='warn'; pen=3; issues.push({ t:v.toFixed(1)+' V engine off – partly discharged', lvl:'warn' }); } else issues.push({ t:v.toFixed(1)+' V engine off – battery healthy', lvl:'' }); }
    add({ id:'battery', name:'Battery & charging', icon:'battery', pen, status:st, issues, act:'battery' }); }
  // Readiness
  if (R.rd){ const inc = R.rd.mons.filter(m => m.av && !m.ok); add({ id:'ready', name:'Emission readiness · PUC', icon:'check', pen:Math.min(inc.length*2, 8), status: inc.length ? 'warn' : 'ok',
    issues: inc.length ? inc.map(m => ({ t:m.n + ' – incomplete', lvl:'warn' })).concat([{ t:'Drive 20–30 min mixed driving, then re-check before a PUC test', lvl:'' }]) : [{ t:'All supported monitors complete', lvl:'' }], act:'ready' }); }
  // Live engine
  if (R.live && Object.keys(R.live).length){ const L = R.live, issues = []; let pen = 0, st = 'ok';
    const run = L['0C'] && L['0C'] > 400;
    if (L['05'] != null){ if (L['05'] >= 108){ pen+=10; st='bad'; issues.push({ t:'Coolant ' + L['05'].toFixed(0) + ' °C – overheating', lvl:'bad' }); } else if (run && L['05'] < 70 && R.info) issues.push({ t:'Coolant ' + L['05'].toFixed(0) + ' °C – still warming up (re-check when warm)', lvl:'' }); else issues.push({ t:'Coolant ' + L['05'].toFixed(0) + ' °C', lvl:'' }); }
    const lt = L['07'], stt = L['06'];
    if (lt != null && run){ const tot = lt + (stt || 0); if (Math.abs(tot) > 20){ pen+=8; st='bad'; issues.push({ t:'Fuel trim ' + tot.toFixed(1) + '% – engine running very ' + (tot > 0 ? 'lean (air leak / low fuel pressure / MAF)' : 'rich (injectors / O2 / MAF)'), lvl:'bad' }); }
      else if (Math.abs(tot) > 10){ pen+=4; if (st==='ok') st='warn'; issues.push({ t:'Fuel trim ' + tot.toFixed(1) + '% – running ' + (tot > 0 ? 'lean' : 'rich'), lvl:'warn' }); }
      else issues.push({ t:'Fuel trims ' + tot.toFixed(1) + '% – normal', lvl:'' }); }
    if (L['0C'] != null) issues.push({ t:(run ? 'Engine running, ' + Math.round(L['0C']) + ' rpm' : 'Engine off – start it for a fuller check'), lvl:'' });
    add({ id:'live', summary: Object.keys(L).length + ' sensors read', name:'Live engine check', icon:'gauge', pen, status:st, issues, act:'live' }); }
  score = Math.max(0, Math.round(score));
  const grade = score >= 85 ? 'Good' : score >= 60 ? 'Needs attention' : 'Serious problems';
  return { score, grade, sys };
}
function scoreRing(score){
  const col = score >= 85 ? 'var(--ok)' : score >= 60 ? 'var(--warn)' : 'var(--bad)';
  return `<svg viewBox="0 0 120 120" width="130" height="130"><circle cx="60" cy="60" r="50" fill="none" style="stroke:var(--line)" stroke-width="12"/><circle cx="60" cy="60" r="50" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" pathLength="100" stroke-dasharray="${score} 100" transform="rotate(-90 60 60)"/><text x="60" y="66" text-anchor="middle" font-size="30" font-weight="800" fill="currentColor">${score}</text><text x="60" y="84" text-anchor="middle" font-size="10" style="fill:var(--muted)">out of 100</text></svg>`;
}
function healthHTML(R, onScreen){
  const H = R.health, d = new Date(R.date);
  const order = { bad:0, warn:1, ok:2, na:3 };
  const sys = H.sys.slice().sort((a, b) => order[a.status] - order[b.status]);
  const tag = s => ({ bad:'<span class="tag bad">Problem</span>', warn:'<span class="tag warn">Check</span>', ok:'<span class="tag ok">OK</span>', na:'<span class="tag">Not checked</span>' }[s]);
  const nBad = sys.filter(s => s.status === 'bad').length, nWarn = sys.filter(s => s.status === 'warn').length;
  const F = healthFaults(R);
  if (!onScreen){
    return `${brandHeader('Vehicle Health Report')}
    <div style="opacity:.75;margin-bottom:10px">${d.toLocaleString()}</div>
    <table><tbody><tr><th>Vehicle</th><td>${esc(R.veh || '—')}</td><th>Vehicle no.</th><td>${esc(R.reg || '—')}</td></tr>
    <tr><th>VIN</th><td>${esc((R.info && R.info.vin) || '—')}</td><th>Odometer</th><td>${esc(R.km ? R.km + ' km' : '—')}</td></tr>
    <tr><th>Customer</th><td>${esc(R.cust || '—')}</td><th>Health score</th><td><b>${H.score}/100 – ${H.grade}</b></td></tr></tbody></table>
    <h3>Faults found (${F.length})</h3>${F.length ? `<table><thead><tr><th>Code</th><th>System</th><th>Meaning</th><th>Status</th></tr></thead><tbody>${F.map(f => `<tr><td><b>${esc(f.code)}</b></td><td>${esc(f.sys)}</td><td>${esc(f.desc)}</td><td>${esc(f.status)}</td></tr>`).join('')}</tbody></table>` : '<p>No fault codes found.</p>'}
    ${sys.map(s => `<h3>${esc(s.name)} – ${({bad:'PROBLEM',warn:'CHECK',ok:'OK',na:'Not checked'})[s.status]}</h3>${s.summary ? '<p>' + esc(s.summary) + '</p>' : ''}<ul>${s.issues.map(i => `<li>${esc(i.t)}</li>`).join('') || '<li>No issues</li>'}</ul>`).join('')}`;
  }
  return `<div class="card" style="margin-top:16px"><div class="hhead">${scoreRing(H.score)}
    <div style="flex:1;min-width:220px"><div style="font-size:26px;font-weight:800">${H.grade}</div>
    <div class="muted">${esc(R.veh || 'Vehicle')}${R.reg ? ' · ' + esc(R.reg) : ''} · ${d.toLocaleString()}</div>
    <div style="margin-top:8px">${nBad ? `<span class="tag bad">${nBad} system${nBad>1?'s':''} with problems</span>` : ''}${nWarn ? `<span class="tag warn">${nWarn} to check</span>` : ''}${!nBad && !nWarn ? '<span class="tag ok">No problems found</span>' : ''}</div>
    <div class="muted" style="margin-top:8px;font-size:13px">Tap "Open system" on any card to go into that system's functions.</div></div></div></div>
  <div class="sect" style="margin-top:20px">${F.length ? 'Faults found · ' + F.length : 'Faults'}</div>
  ${F.length ? `<div class="flist">${F.map(f => `<div class="frow ${f.lvl === 'warn' ? 'warn' : ''}"><span class="fc">${esc(f.code)}</span><div class="fd"><b>${esc(f.desc)}</b><small>${esc(f.sys)} · ${esc(f.status)}</small></div><button class="btn small primary" data-guide="${esc(f.key)}">Assist · causes & fix</button>${f.act ? `<button class="btn small" data-act="${f.act}" data-arg="${f.arg || ''}">Open system ›</button>` : ''}</div>`).join('')}</div>`
    : '<div class="card" style="border-color:var(--ok)"><b style="color:var(--ok)">No fault codes found</b><div class="muted">All scanned systems report normal.</div></div>'}
  <div class="sect" style="margin-top:22px">Systems</div>
  <div class="hgrid" style="margin-top:0">${sys.map(s => `<div class="hcard ${s.status === 'ok' ? '' : s.status}"><h4><span style="display:flex;align-items:center;gap:8px"><span style="color:var(--accent);display:flex">${ic(s.icon, 18)}</span>${esc(s.name)}</span>${tag(s.status)}</h4>
    ${s.summary ? `<div class="muted" style="font-size:13px;margin-top:2px">${esc(s.summary)}</div>` : ''}
    <ul>${s.issues.map(i => `<li style="${i.lvl==='bad'?'color:var(--bad,#c0392b)':i.lvl==='warn'?'color:var(--warn,#b7791f)':''}">${esc(i.t)}</li>`).join('') || '<li class="muted">No issues</li>'}</ul>
    ${sysDetails(s, R)}
    <div class="row" style="margin:0;gap:6px">${s.act ? `<button class="btn small" data-act="${s.act}" data-arg="${s.arg || ''}">Open system ›</button>` : ''}</div></div>`).join('')}</div>`;
}
function sysDetails(s, R){
  if (s.id === 'engine' || s.id === 'live'){
    if (s.id === 'engine' && !R.live) return '';
    if (s.id === 'engine') return '';
    const rows = Object.entries(R.live || {}).sort();
    if (!rows.length) return '';
    return `<details class="hdet"><summary>Show all ${rows.length} sensors checked</summary><table><tbody>${rows.map(([p, v]) => `<tr><td>${esc(PIDS[p].n)}</td><td class="num">${esc(fmt(p, v))} <span class="muted">${esc(PIDS[p].u)}</span></td></tr>`).join('')}</tbody></table></details>`;
  }
  if (s.id === 'ready' && R.rd) return `<details class="hdet"><summary>Show all ${R.rd.mons.length} monitors</summary><table><tbody>${R.rd.mons.map(m => `<tr><td>${esc(m.n)}</td><td>${!m.av ? '<span class="pill">Not on this car</span>' : m.ok ? '<span class="pill ok">Complete</span>' : '<span class="pill warn">Incomplete</span>'}</td></tr>`).join('')}</tbody></table></details>`;
  if (s.id === 'misfire' && R.mode6) return `<details class="hdet"><summary>Show all ${R.mode6.length} self-test results</summary><table><tbody>${R.mode6.map(t => `<tr><td>${esc(MID_NAMES[t.mid] || 'Monitor 0x' + hx(t.mid))} <span class="muted">TID ${hx(t.tid)}</span></td><td class="num">${+t.val.v.toFixed(3)} ${esc(t.val.unit)}</td><td>${t.pass ? '<span class="pill ok">Pass</span>' : '<span class="pill bad">Fail</span>'}</td></tr>`).join('')}</tbody></table></details>`;
  if (s.id.startsWith('mod')){
    const m = (R.modules || []).find(x => 'mod' + x.tx === s.id);
    if (m && m.items) return `<details class="hdet"><summary>Show all ${m.items.length} items checked</summary>${itemsHTML(m.items, m.ident)}</details>`;
  }
  return '';
}
function healthFaults(R){
  const F = [], seen = new Set();
  const add = f => { if (seen.has(f.key + f.sys)) return; seen.add(f.key + f.sys); F.push(f); };
  if (R.codes){
    for (const c of R.codes.stored) add({ code:c, key:c, sys:'ECM', desc:describeDTC(c).text, status:'Stored', lvl:'bad', rank:dtcSeverity(c) === 'high' ? 0 : 1, act:'engine' });
    for (const c of R.codes.pending) add({ code:c, key:c, sys:'ECM', desc:describeDTC(c).text, status:'Pending', lvl:'warn', rank:3, act:'engine' });
  }
  for (const m of R.modules || []){
    if (m.tx === 0x7E0) continue;
    for (const c of (m.codes || []).filter(x => x.st & 0x0D)){
      const full = c.code + '-' + hx(c.ftb), active = !!(c.st & 0x01);
      add({ code:full, key:full, sys:m.name, desc:shortDesc(c.code) + (FTB[c.ftb] ? ' – ' + FTB[c.ftb] : ''), status: active ? 'Active' : (c.st & 0x08 ? 'Stored' : 'Pending'), lvl: active ? 'bad' : 'warn', rank: active ? 1 : 2, act:'module', arg:m.tx });
    }
  }
  if (R.mode6){
    const mis = {}; for (const t of R.mode6) if (t.mid >= 0xA2 && t.mid <= 0xAD) mis[t.mid - 0xA1] = Math.max(mis[t.mid - 0xA1] || 0, t.val.v);
    const worst = Math.max(0, ...Object.values(mis));
    for (const [cyl, v] of Object.entries(mis)) if (v >= 5 && v === worst && !(R.codes && R.codes.stored.includes('P030' + cyl)))
      add({ code:'P030' + cyl, key:'P030' + cyl, sys:'Misfire monitor', desc:`Cylinder ${cyl} misfiring (${v} counts) – no code stored yet`, status:'Detected', lvl:'warn', rank:2, act:'mode6' });
  }
  return F.sort((a, b) => a.rank - b.rank);
}
function healthJump(act, arg){
  if (act === 'engine') return openSys({ kind:'engine' });
  if (act === 'module'){ const i = (state.modules || []).findIndex(m => String(m.tx) === String(arg)); if (i >= 0) return openSys({ kind:'module', i }); return launch('syslist'); }
  if (act === 'modules') return launch('syslist');
  if (act === 'mode6'){ go('mode6'); if (state.lastMode6) renderMode6(state.lastMode6); return; }
  if (act === 'battery') return batteryCheck();
  if (act === 'ready') return launch('ready');
  if (act === 'live') return go('live');
}
function printHealth(){ if (!state.lastHealth) return; $('#printArea').innerHTML = healthHTML(state.lastHealth, false); window.print(); }
function saveHealth(){
  if (!state.lastHealth) return;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Health report</title><style>body{font:14px/1.5 Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%;margin:8px 0 16px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#f2f2f2}h3{margin:16px 0 4px}</style></head><body>${xpHTML(healthHTML(state.lastHealth, false))}</body></html>`;
  download(html, 'health-' + (state.lastHealth.reg || 'car') + '-' + stamp() + '.html', 'text/html');
}
function renderHistory2(){
  const h = load('history', []);
  $('#histOut').innerHTML = h.length ? h.map((r, i) => `<div class="code ${r.stored && r.stored.length ? 'high' : ''}" style="align-items:center">
    <div class="cd"><b>${r.type === 'health' ? '✚ Health check' : r.type === 'clear' ? '✕ Codes cleared' : '▤ Scan'}</b> · <b>${esc(r.reg || 'No number')}</b> ${r.veh ? '· ' + esc(r.veh) : ''} ${r.cust ? '· ' + esc(r.cust) : ''}
    <div class="muted" style="font-size:13px">${new Date(r.date).toLocaleString()} · VIN ${esc(r.vin || '—')}${r.score != null ? ' · Score ' + r.score + '/100 (' + esc(r.grade) + ')' : ''}</div>
    <div style="margin-top:4px">${(r.stored||[]).map(c => `<span class="tag bad">${c}</span>`).join('')}${(r.pending||[]).map(c => `<span class="tag warn">${c}</span>`).join('')}${!(r.stored||[]).length && !(r.pending||[]).length ? '<span class="tag ok">No engine codes</span>' : ''}</div></div>
    <button class="btn small" data-del="${i}">Delete</button></div>`).join('') : '<div class="card empty">No saved scans yet.</div>';
  $$('#histOut [data-del]').forEach(b => b.onclick = () => { const h2 = load('history', []); h2.splice(+b.dataset.del, 1); store('history', h2); renderHistory2(); });
}

/* =========================================================
   Garage branding, backup, sharing
   ========================================================= */
function brandHeader(title){
  const S = state.settings, logo = load('logo', null);
  return `<div style="display:flex;align-items:center;gap:16px;border-bottom:2px solid #222;padding-bottom:10px;margin-bottom:12px">
    ${logo ? `<img src="${logo}" style="max-height:70px;max-width:180px">` : ''}
    <div><div style="font-size:22px;font-weight:800">${esc(S.garage || 'REVIX')}</div>
    <div style="font-size:13px;opacity:.8">${esc([S.gaddr, S.gphone].filter(Boolean).join(' · '))}</div></div>
    <div style="margin-left:auto;font-size:18px;font-weight:700">${esc(title)}</div></div>`;
}
function initBranding(){
  const S = state.settings;
  $('#setGPhone').value = S.gphone || ''; $('#setGAddr').value = S.gaddr || '';
  const saveB = () => { S.gphone = $('#setGPhone').value.trim(); S.gaddr = $('#setGAddr').value.trim(); store('settings', S); };
  $('#setGPhone').addEventListener('change', saveB); $('#setGAddr').addEventListener('change', saveB);
  const showLogo = () => { const l = load('logo', null); $('#logoPrev').style.display = l ? '' : 'none'; if (l) $('#logoPrev').src = l; };
  showLogo();
  $('#setLogo').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const sc = Math.min(1, 360 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width*sc); c.height = Math.round(img.height*sc);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(img, 0, 0, c.width, c.height);
      store('logo', c.toDataURL('image/jpeg', 0.88)); URL.revokeObjectURL(url); showLogo(); toast('Logo saved – it will appear on reports');
    };
    img.src = url;
  };
  $('#btnLogoDel').onclick = () => { try{ localStorage.removeItem('dkdiag.logo'); }catch(e){} showLogo(); toast('Logo removed'); };
  $('#btnBackup').onclick = () => {
    const out = {}; try{ for (let i=0;i<localStorage.length;i++){ const k = localStorage.key(i); if (k.startsWith('dkdiag.')) out[k] = localStorage.getItem(k); } }catch(e){}
    download(JSON.stringify({ app:'REVIX', date:new Date().toISOString(), data:out }), 'REVIX-backup-' + stamp() + '.json', 'application/json');
  };
  $('#setRestore').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try{
      const j = JSON.parse(await f.text()); if (j.app !== 'REVIX' || !j.data) throw new Error('Not a REVIX backup file');
      const ok = await confirmBox('Restore backup?', 'This replaces the customers, history, recordings and settings on this tablet with the backup from ' + new Date(j.date).toLocaleString() + '.', 'Restore');
      if (!ok) return;
      for (const [k, v] of Object.entries(j.data)) localStorage.setItem(k, v);
      toast('Backup restored – reloading'); setTimeout(() => location.reload(), 800);
    }catch(err){ toast('Restore failed: ' + err.message, true); }
  };
}
