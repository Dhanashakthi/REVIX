function guideHTML(full){
  const A = assistFor(full); const code = A.code;
  const cyl = code.match(/^P030([1-8])$/);
  const extra = cyl && isDiesel() ? `<div class="card" style="margin-bottom:12px;border-color:var(--accent)"><b>Cylinder ${cyl[1]} only – diesel checks</b><ol><li>Do an injector back-leak test – compare cylinder ${cyl[1]} with the others.</li><li>Test the glow plug of cylinder ${cyl[1]} (resistance / continuity).</li><li>Swap the injector of cylinder ${cyl[1]} with a neighbour (then write the correct injector codes) – if the misfire moves, replace the injector.</li><li>If injector and glow plug are good → compression test of cylinder ${cyl[1]}.</li></ol></div>` : cyl ? `<div class="card" style="margin-bottom:12px;border-color:var(--accent)"><b>Cylinder ${cyl[1]} only – quick swap test</b><ol><li>Swap the ignition coil of cylinder ${cyl[1]} with a neighbouring cylinder. Clear codes and drive.</li><li>If the misfire moves → replace the coil.</li><li>If it stays → swap the spark plug the same way, then check the injector of cylinder ${cyl[1]}.</li><li>If coil, plug and injector are good → compression test of cylinder ${cyl[1]}.</li></ol></div>` : '';
  return `<div class="card" style="margin-top:14px"><div class="row" style="margin:0 0 6px"><span style="font-family:ui-monospace,monospace;font-weight:800;font-size:24px">${esc(code)}${A.ftb != null ? '<span class="muted" style="font-size:16px">-' + hx(A.ftb) + '</span>' : ''}</span><span class="muted">${esc(describeDTC(code).text)}${A.ftb != null && FTB[A.ftb] ? ' · ' + esc(FTB[A.ftb]) : ''}</span></div>
    <h3 style="margin:6px 0 4px">${esc(cyl ? 'Misfire in cylinder ' + cyl[1] : A.t)}</h3>${A.fuelNote ? `<div class="pill ok" style="display:inline-flex;margin-bottom:8px">${esc(A.fuelNote)}</div>` : fuelOf() ? '' : `<div class="muted" style="font-size:12.5px;margin-bottom:8px">Fuel type not known – set Petrol or Diesel on the vehicle card for exact advice.</div>`}
    <div class="muted" style="font-size:13px;margin-bottom:12px">${A.specific ? 'Specific guide for this code' : A.maker ? 'This is a manufacturer-specific code. Below is the general approach for this system – use Search Google for the exact meaning on this car.' : 'General guide for this type of code – use the search buttons for model-specific help'}</div>${extra}
    ${A.hint ? `<div class="card" style="margin-bottom:12px;border-color:var(--accent)"><b>What the fault type means:</b> ${esc(A.hint)}</div>` : ''}
    <b>Possible causes</b><ul>${A.causes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <b>How to solve it</b><ol>${A.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    ${A.safety ? `<div class="safety"><b>Safety:</b> ${esc(A.safety)}</div>` : ''}
    ${searchLinks(code)}
    <p class="muted" style="margin-top:12px;font-size:13px">Values and procedures differ by engine – confirm with the service manual for this car.</p></div>`;
}
function openGuide(code){ code = String(code || '').toUpperCase().trim(); if (!/^[PCBU][0-3][0-9A-F]{3}(-[0-9A-F]{2})?$/.test(code)){ toast('Enter a code like P0302 or C1035', true); return; } $('#guideCode').value = code; $('#guideOut').innerHTML = guideHTML(code) + guideListHTML(); go('guide'); $('main').scrollTop = 0; }
function guideListHTML(){
  const examples = [['P0171','Lean'],['P0172','Rich'],['P0300','Misfire'],['P0302','Cylinder 2 misfire'],['P0420','Catalyst'],['P0135','O2 heater'],['P0101','MAF'],['P0128','Thermostat'],['P0335','Crank sensor'],['P0340','Cam sensor'],['P0401','EGR'],['P0455','EVAP leak'],['P0505','Idle'],['P0562','Low voltage'],['P0087','Fuel pressure'],['P0299','Turbo'],['P2002','DPF'],['P0380','Glow plugs'],['U0100','Lost comm']];
  return `<h3 style="margin-top:18px">Common codes</h3><div class="row">${examples.map(([c, n]) => `<button class="btn small" data-guide="${c}">${c} · ${n}</button>`).join('')}</div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-guide]'); if (b){ e.preventDefault(); e.stopPropagation(); openGuide(b.dataset.guide); } }, true);
const guideBtn = c => `<button class="btn small" data-guide="${c}" style="margin-top:6px">Assist · causes & fix</button>`;

/* =========================================================
   REVIX navigation, brand catalog, vehicle selection
   ========================================================= */
const VIEW_NAMES = { home:'Home', diag:'Diagnose', vehicle:'Vehicle', syslist:'System selection', sysmenu:'Functions', reports:'Reports', more:'More', brands:'Brands', models:'Model', dash:'Dashboard', live:'Live Data', graph:'Graphs',
  codes:'Fault Codes', garage:'Customers', gvehicle:'Vehicle', recs:'Recordings', guide:'Fix Guides', health:'Health Check', modules:'All Systems', module:'Module', mode6:'Monitor Tests', injector:'Injector Codes', ready:'Readiness', freeze:'Freeze Frame', info:'ECU Info', report:'Report', history:'History', term:'Terminal', settings:'Settings' };
state.stack = ['home'];
function go(v){ if (state.stack[state.stack.length-1] !== v) state.stack.push(v); showView(v); }
function goBack(){ if (state.stack.length > 1) state.stack.pop(); showView(state.stack[state.stack.length-1]); }
function goHome(){ state.stack = ['home']; showView('home'); }
function goTab(t){ state.stack = [t]; launch(t, true); }
function renderCrumbs(){}

const R = { IN:'India', JP:'Japan', KR:'Korea', EU:'Europe', US:'USA', CN:'China' };
// [name, region, soldInIndia, WMI prefixes (best effort), models]
const BRANDS = [
 ['Maruti Suzuki','IN',1,['MA3'],'Alto 800,Alto K10,S-Presso,Celerio,Wagon R,Swift,Dzire,Baleno,Ignis,Fronx,Brezza,Vitara Brezza,Ertiga,XL6,Ciaz,S-Cross,Grand Vitara,Jimny,Invicto,Eeco,Ritz,A-Star,Estilo,Zen,Esteem,SX4,Gypsy,Omni,800'],
 ['Hyundai','KR',1,['MAL','KMH','KM8'],'Santro,Eon,i10,Grand i10,Grand i10 Nios,i20,i20 N Line,Aura,Xcent,Accent,Getz,Verna,Venue,Exter,Creta,Alcazar,Tucson,Elantra,Kona Electric,Ioniq 5'],
 ['Tata','IN',1,['MAT'],'Nano,Indica,Indigo,Bolt,Zest,Tiago,Tiago EV,Tigor,Altroz,Punch,Nexon,Nexon EV,Curvv,Harrier,Safari,Hexa,Sumo,Aria'],
 ['Mahindra','IN',1,['MA1'],'Thar,Thar Roxx,Scorpio,Scorpio Classic,Scorpio-N,Bolero,Bolero Neo,XUV300,XUV 3XO,XUV400,XUV500,XUV700,Marazzo,KUV100,TUV300,Quanto,Xylo,Verito,BE 6,XEV 9e'],
 ['Kia','KR',1,['KNA','KNB','KND'],'Sonet,Seltos,Syros,Carens,Carnival,EV6'],
 ['Toyota','JP',1,['MBJ','JTD','JTE','JTM','JTN','NMT'],'Glanza,Urban Cruiser,Urban Cruiser Hyryder,Rumion,Etios,Etios Liva,Yaris,Corolla Altis,Camry,Innova,Innova Crysta,Innova Hycross,Fortuner,Hilux,Land Cruiser,Vellfire,Qualis'],
 ['Honda','JP',1,['MAK','JHM','1HG','SHH'],'Brio,Jazz,Amaze,City,City Hybrid,Elevate,WR-V,Mobilio,BR-V,Civic,Accord,CR-V'],
 ['MG','CN',1,['LSJ'],'Hector,Hector Plus,Astor,Gloster,ZS EV,Comet EV,Windsor EV'],
 ['Renault','EU',1,['VF1','MEE'],'Kwid,Triber,Kiger,Duster,Lodgy,Captur,Pulse,Scala,Fluence,Koleos'],
 ['Nissan','JP',1,['JN1','JN8'],'Magnite,Kicks,Sunny,Micra,Terrano,X-Trail,Teana'],
 ['Skoda','EU',1,['TMB'],'Kylaq,Kushaq,Slavia,Rapid,Fabia,Octavia,Laura,Superb,Kodiaq,Yeti'],
 ['Volkswagen','EU',1,['WVW','WVG'],'Polo,Ameo,Vento,Virtus,Taigun,Jetta,Passat,Tiguan,T-Roc'],
 ['Ford','US',1,['MAJ','1FA','1FM','WF0'],'Figo,Figo Aspire,Freestyle,Fiesta,Ikon,EcoSport,Endeavour'],
 ['Jeep','US',1,['1C4','1J4'],'Compass,Meridian,Wrangler,Grand Cherokee'],
 ['Citroen','EU',1,['VF7'],'C3,eC3,C3 Aircross,Basalt,C5 Aircross'],
 ['BYD','CN',1,['LGX'],'Atto 3,Seal,Sealion 7,e6,eMAX 7'],
 ['Chevrolet','US',1,['1G1','KL1'],'Spark,Beat,Sail,Aveo,Optra,Cruze,Enjoy,Tavera,Captiva'],
 ['Fiat','EU',1,['ZFA'],'Palio,Punto,Linea,Avventura'],
 ['Datsun','JP',1,[],'redi-GO,GO,GO+'],
 ['Force','IN',1,[],'Gurkha,Trax,Traveller'],
 ['Isuzu','JP',1,[],'D-Max V-Cross,MU-X,MU-7'],
 ['Mitsubishi','JP',1,['JA3','JA4','JMB'],'Lancer,Cedia,Pajero Sport,Outlander'],
 ['Mercedes-Benz','EU',1,['WDD','WDB','WDC','W1K','W1N'],'A-Class,C-Class,E-Class,S-Class,GLA,GLB,GLC,GLE,GLS,EQS'],
 ['BMW','EU',1,['WBA','WBS','WBX'],'2 Series,3 Series,5 Series,7 Series,X1,X3,X5,X7,i4,iX'],
 ['Audi','EU',1,['WAU','WA1'],'A3,A4,A6,A8,Q3,Q5,Q7,Q8,e-tron'],
 ['Volvo','EU',1,['YV1','YV4'],'S60,S90,XC40,XC60,XC90'],
 ['Land Rover','EU',1,['SAL'],'Defender,Discovery,Discovery Sport,Range Rover,Range Rover Sport,Range Rover Velar,Range Rover Evoque'],
 ['Jaguar','EU',1,['SAJ'],'XE,XF,XJ,F-Pace,F-Type'],
 ['Porsche','EU',1,['WP0','WP1'],'911,Boxster,Cayman,Macan,Cayenne,Panamera,Taycan'],
 ['Lexus','JP',1,['JTH','JTJ'],'ES,NX,RX,LX,LM'],
 ['Mini','EU',1,['WMW'],'Cooper,Countryman,Clubman'],
 ['Suzuki','JP',0,['JS2','JS3','TSM'],'Swift,Vitara,Jimny,SX4,Grand Vitara'],
 ['Subaru','JP',0,['JF1','JF2'],'Impreza,Forester,Outback,XV,Legacy'],
 ['Mazda','JP',0,['JM1','JMZ'],'Mazda2,Mazda3,Mazda6,CX-3,CX-5,MX-5'],
 ['SsangYong','KR',0,['KPT'],'Rexton,Tivoli,Korando'],
 ['Peugeot','EU',0,['VF3'],'208,308,2008,3008,5008'],
 ['Opel','EU',0,['W0L'],'Corsa,Astra,Mokka,Insignia'],
 ['Dacia','EU',0,['UU1'],'Sandero,Logan,Duster'],
 ['Seat','EU',0,['VSS'],'Ibiza,Leon,Ateca'],
 ['Alfa Romeo','EU',0,['ZAR'],'Giulia,Stelvio,Tonale'],
 ['Lamborghini','EU',1,['ZHW'],'Huracan,Urus,Revuelto'],
 ['Ferrari','EU',1,['ZFF'],'Roma,296,SF90,Purosangue'],
 ['Maserati','EU',1,['ZAM'],'Ghibli,Levante,Grecale'],
 ['Bentley','EU',1,['SCB'],'Continental GT,Bentayga,Flying Spur'],
 ['Rolls-Royce','EU',1,['SCA'],'Ghost,Phantom,Cullinan'],
 ['Tesla','US',0,['5YJ','7SA','LRW'],'Model 3,Model Y,Model S,Model X'],
 ['Chrysler','US',0,['1C3','2C3'],'300,Pacifica'],
 ['Dodge','US',0,['1B3','2B3','1C6'],'Charger,Challenger,Durango,RAM'],
 ['Cadillac','US',0,['1G6'],'Escalade,CT5,XT5'],
 ['GMC','US',0,['1GT','1GK'],'Sierra,Yukon,Acadia'],
 ['Lincoln','US',0,['1LN','5LM'],'Navigator,Aviator,Corsair'],
 ['Geely','CN',0,[],'Coolray,Emgrand,Tugella'],
 ['Chery','CN',0,['LVV'],'Tiggo 4,Tiggo 7,Tiggo 8'],
 ['Haval','CN',0,['LGW'],'H6,Jolion']
].map(([name, region, india, wmi, models]) => ({ name, region, india:!!india, wmi, models: models.split(',') }));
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
function setVehicle(v){ state.vehicle = v; store('vehicle', v); renderVehCards(); renderHero(); if (state.view === 'vehicle') renderHub(); }
const FUEL_NAMES = { petrol:'Petrol', diesel:'Diesel', cng:'CNG', lpg:'LPG', hybrid:'Hybrid', electric:'Electric' };
function vehLabel(v){ return v ? [v.brand, v.model, v.year].filter(Boolean).join(' ') + (v.fuel && FUEL_NAMES[v.fuel] ? ' · ' + FUEL_NAMES[v.fuel] : '') : ''; }
function keepFuel(f){
  // keep the fuel type when the car is re-picked: given value > detected now > previous car with same VIN
  if (f) return { fuel:f, fuelSrc:'' };
  const pf = state.pendingFuel; if (pf && pf.fuel) return { fuel:pf.fuel, fuelSrc:pf.src };
  const v = state.vehicle; if (v && v.fuel) return { fuel:v.fuel, fuelSrc:v.fuelSrc || '' };
  if (state.fuel) return { fuel:state.fuel, fuelSrc:state.fuelSrc || '' };
  return {};
}
function fuelOf(){ return (state.vehicle && state.vehicle.fuel) || state.fuel || ''; }
function isDiesel(){ return fuelOf() === 'diesel'; }
function fuelFromText(t){ t = String(t || '').toLowerCase(); return /diesel/.test(t) ? (/hybrid/.test(t) ? 'diesel' : 'diesel') : /electric/.test(t) && !/hybrid/.test(t) ? 'electric' : /hybrid/.test(t) ? 'hybrid' : /cng/.test(t) ? 'cng' : /lpg|propane/.test(t) ? 'lpg' : t ? 'petrol' : ''; }
async function detectFuel(info){
  // 1) the car says its fuel type (PID 51)  2) the engine computer says spark or compression ignition (PID 01)  3) keep the user's choice
  let fuel = '', src = '';
  if (info && info.fuel){ fuel = fuelFromText(info.fuel); src = 'reported by the car'; }
  if (!fuel){
    try{
      const l = await state.elm.send('0101', 3000);
      const m = parseMessages(l).find(x => x.startsWith('4101'));
      if (m){ const b = hexBytes(m.slice(4)); fuel = (b[1] & 0x08) ? 'diesel' : 'petrol'; src = 'engine ignition type'; }
    }catch(e){}
  }
  state.fuel = fuel; state.fuelSrc = src;
  return { fuel, src };
}
function renderHero(){ if (state.view === 'home') renderHome(); }
function renderVehCards(){
  const v = state.vehicle;
  const html = v ? `<span class="mono" style="background:${brandColor(v.brand)}">${esc(mono(v.brand))}</span>
    <div style="flex:1;min-width:0"><div class="vt">${esc(vehLabel(v))}</div><div class="muted">${v.vin ? 'VIN ' + esc(v.vin) : 'VIN not read'}${v.auto ? ' · auto-detected' : ''}${v.model ? '' : ' · model not selected'}</div>
      <div class="fuelrow"><span class="muted">Fuel</span><select id="fuelSel" data-noxp>${['', 'petrol', 'diesel', 'cng', 'lpg', 'hybrid', 'electric'].map(f => `<option value="${f}" ${(v.fuel || '') === f ? 'selected' : ''}>${f ? FUEL_NAMES[f] : 'Not known'}</option>`).join('')}</select><span class="muted" style="font-size:12px">${v.fuelSrc ? 'auto: ' + esc(v.fuelSrc) : v.fuel ? 'set by you' : 'set it for the right results'}</span></div></div>
    <button class="btn small" data-chg="1">Change</button>`
    : `<div style="flex:1"><div class="vt">Generic OBD-II vehicle</div><div class="muted">No brand selected</div></div><button class="btn small" data-chg="1">Select car</button>`;
  ['#vehCardV'].forEach(id => { $(id).innerHTML = html; const b = $(id + ' [data-chg]'); if (b) b.onclick = () => { renderBrands(); go('brands'); }; });
  const fs = $('#fuelSel'); if (fs) fs.onchange = () => { setVehicle(Object.assign({}, state.vehicle, { fuel: fs.value, fuelSrc: '' })); toast('Fuel set to ' + (FUEL_NAMES[fs.value] || 'not known') + ' – results now match this engine'); };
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
    case 'generic': setVehicle({ brand:'Generic OBD-II', model:'', year:'', vin:(state.vehicle && state.vehicle.vin) || '', auto:false, ...keepFuel() }); state.stack = ['home']; return go('vehicle');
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
    setVehicle({ brand:b.name, model: pickModel === 'Other / not listed' ? '' : pickModel, year:pickYear, vin:keepVin || '', auto:false, ...keepFuel() });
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
