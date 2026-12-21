'use strict';
/* =========================================================
   Helpers
   ========================================================= */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hx = n => n.toString(16).toUpperCase().padStart(2, '0');
function hexBytes(h){ const out=[]; for(let i=0;i+2<=h.length;i+=2) out.push(parseInt(h.slice(i,i+2),16)); return out; }
function store(key, val){ try{ localStorage.setItem('dkdiag.'+key, JSON.stringify(val)); }catch(e){} }
function load(key, def){ try{ const v = localStorage.getItem('dkdiag.'+key); return v ? JSON.parse(v) : def; }catch(e){ return def; } }

let toastTimer;
function toast(msg, err){ const t=$('#toast'); t.textContent=msg; t.className='toast show'+(err?' err':''); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.className='toast', 4000); }
function confirmBox(title, text, yesLabel){
  return new Promise(res => {
    $('#cfmTitle').textContent=title; $('#cfmText').textContent=text; $('#cfmYes').textContent=yesLabel||'Yes';
    $('#cfmModal').classList.add('show');
    const done = v => { $('#cfmModal').classList.remove('show'); $('#cfmYes').onclick=null; $('#cfmNo').onclick=null; res(v); };
    $('#cfmYes').onclick=()=>done(true); $('#cfmNo').onclick=()=>done(false);
  });
}
function prog(id, on){ const e=$(id); if(e) e.classList.toggle('show', !!on); }

/* =========================================================
   OBD-II PID definitions (Mode 01)
   ========================================================= */
const PIDS = {
  '04':{n:'Engine load',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '05':{n:'Coolant temperature',u:'°C',min:-40,max:130,f:(a)=>a-40},
  '06':{n:'Short term fuel trim B1',u:'%',min:-30,max:30,f:(a)=>(a-128)*100/128},
  '07':{n:'Long term fuel trim B1',u:'%',min:-30,max:30,f:(a)=>(a-128)*100/128},
  '08':{n:'Short term fuel trim B2',u:'%',min:-30,max:30,f:(a)=>(a-128)*100/128},
  '09':{n:'Long term fuel trim B2',u:'%',min:-30,max:30,f:(a)=>(a-128)*100/128},
  '0A':{n:'Fuel pressure',u:'kPa',min:0,max:765,f:(a)=>a*3},
  '0B':{n:'Intake manifold pressure (MAP)',u:'kPa',min:0,max:255,f:(a)=>a},
  '0C':{n:'Engine RPM',u:'rpm',min:0,max:8000,f:(a,b)=>(a*256+b)/4},
  '0D':{n:'Vehicle speed',u:'km/h',min:0,max:220,f:(a)=>a},
  '0E':{n:'Ignition timing advance',u:'°',min:-20,max:60,f:(a)=>a/2-64},
  '0F':{n:'Intake air temperature',u:'°C',min:-40,max:100,f:(a)=>a-40},
  '10':{n:'Mass air flow (MAF)',u:'g/s',min:0,max:250,f:(a,b)=>(a*256+b)/100},
  '11':{n:'Throttle position',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '14':{n:'O2 sensor B1S1 voltage',u:'V',min:0,max:1.275,f:(a)=>a/200},
  '15':{n:'O2 sensor B1S2 voltage',u:'V',min:0,max:1.275,f:(a)=>a/200},
  '16':{n:'O2 sensor B1S3 voltage',u:'V',min:0,max:1.275,f:(a)=>a/200},
  '18':{n:'O2 sensor B2S1 voltage',u:'V',min:0,max:1.275,f:(a)=>a/200},
  '19':{n:'O2 sensor B2S2 voltage',u:'V',min:0,max:1.275,f:(a)=>a/200},
  '1F':{n:'Run time since start',u:'s',min:0,max:65535,f:(a,b)=>a*256+b},
  '21':{n:'Distance with MIL on',u:'km',min:0,max:65535,f:(a,b)=>a*256+b},
  '22':{n:'Fuel rail pressure (rel.)',u:'kPa',min:0,max:5178,f:(a,b)=>(a*256+b)*0.079},
  '59':{n:'Fuel rail absolute pressure',u:'kPa',min:0,max:655350,f:(a,b)=>(a*256+b)*10},
  '23':{n:'Fuel rail pressure (diesel/GDI)',u:'kPa',min:0,max:655350,f:(a,b)=>(a*256+b)*10},
  '2C':{n:'Commanded EGR',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '2D':{n:'EGR error',u:'%',min:-100,max:100,f:(a)=>(a-128)*100/128},
  '2E':{n:'Commanded evap purge',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '2F':{n:'Fuel tank level',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '30':{n:'Warm-ups since codes cleared',u:'',min:0,max:255,f:(a)=>a},
  '31':{n:'Distance since codes cleared',u:'km',min:0,max:65535,f:(a,b)=>a*256+b},
  '33':{n:'Barometric pressure',u:'kPa',min:0,max:255,f:(a)=>a},
  '3C':{n:'Catalyst temp B1S1',u:'°C',min:-40,max:1000,f:(a,b)=>(a*256+b)/10-40},
  '3E':{n:'Catalyst temp B1S2',u:'°C',min:-40,max:1000,f:(a,b)=>(a*256+b)/10-40},
  '42':{n:'Control module voltage',u:'V',min:0,max:18,f:(a,b)=>(a*256+b)/1000},
  '43':{n:'Absolute load',u:'%',min:0,max:200,f:(a,b)=>(a*256+b)*100/255},
  '44':{n:'Commanded air-fuel ratio (λ)',u:'',min:0,max:2,f:(a,b)=>(a*256+b)*2/65536},
  '45':{n:'Relative throttle position',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '46':{n:'Ambient air temperature',u:'°C',min:-40,max:60,f:(a)=>a-40},
  '47':{n:'Absolute throttle position B',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '49':{n:'Accelerator pedal position D',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '4A':{n:'Accelerator pedal position E',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '4C':{n:'Commanded throttle actuator',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '4D':{n:'Time run with MIL on',u:'min',min:0,max:65535,f:(a,b)=>a*256+b},
  '4E':{n:'Time since codes cleared',u:'min',min:0,max:65535,f:(a,b)=>a*256+b},
  '52':{n:'Ethanol fuel %',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '5A':{n:'Relative accelerator pedal',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '5B':{n:'Hybrid battery remaining',u:'%',min:0,max:100,f:(a)=>a*100/255},
  '5C':{n:'Engine oil temperature',u:'°C',min:-40,max:160,f:(a)=>a-40},
  '5E':{n:'Engine fuel rate',u:'L/h',min:0,max:100,f:(a,b)=>(a*256+b)/20},
  '61':{n:'Driver demand torque',u:'%',min:-125,max:130,f:(a)=>a-125},
  '62':{n:'Actual engine torque',u:'%',min:-125,max:130,f:(a)=>a-125},
  '63':{n:'Engine reference torque',u:'Nm',min:0,max:65535,f:(a,b)=>a*256+b},
  'A6':{n:'Odometer',u:'km',min:0,max:999999,f:(a,b,c,d)=>((a*16777216)+(b*65536)+(c*256)+d)/10}
};
const pidDecimals = pid => ({ '0C':0,'0D':0,'05':0,'0F':0,'46':0,'5C':0,'1F':0,'21':0,'31':0,'0B':0,'33':0,'0A':0,'14':3,'15':3,'16':3,'18':3,'19':3,'42':2,'44':3,'10':1 }[pid] ?? 1);
function fmt(pid, v){ if (v == null || isNaN(v)) return '—'; return v.toFixed(pidDecimals(pid)); }

/* =========================================================
   Fault code descriptions (generic SAE codes)
   ========================================================= */
const DTC_DB = {
P0010:'Intake camshaft timing actuator circuit (bank 1)',P0011:'Intake cam timing over-advanced or performance (bank 1)',P0012:'Intake cam timing over-retarded (bank 1)',
P0013:'Exhaust camshaft timing actuator circuit (bank 1)',P0014:'Exhaust cam timing over-advanced or performance (bank 1)',P0016:'Crankshaft and camshaft position signals out of sync (bank 1 sensor A)',
P0017:'Crankshaft and exhaust camshaft out of sync (bank 1)',P0030:'O2 sensor heater control circuit (B1S1)',P0036:'O2 sensor heater control circuit (B1S2)',
P0087:'Fuel rail / system pressure too low',P0088:'Fuel rail / system pressure too high',P0089:'Fuel pressure regulator performance',P0093:'Large fuel leak detected',
P0100:'Mass air flow (MAF) sensor circuit',P0101:'MAF sensor reading out of expected range',P0102:'MAF sensor signal low',P0103:'MAF sensor signal high',
P0105:'MAP / barometric pressure sensor circuit',P0106:'MAP sensor reading out of expected range',P0107:'MAP sensor signal low',P0108:'MAP sensor signal high',
P0110:'Intake air temperature sensor circuit',P0111:'Intake air temp sensor out of range',P0112:'Intake air temp sensor signal low',P0113:'Intake air temp sensor signal high',
P0115:'Engine coolant temperature sensor circuit',P0116:'Coolant temp sensor out of range',P0117:'Coolant temp sensor signal low',P0118:'Coolant temp sensor signal high',
P0120:'Throttle position sensor A circuit',P0121:'Throttle position sensor A out of range',P0122:'Throttle position sensor A signal low',P0123:'Throttle position sensor A signal high',
P0125:'Engine takes too long to reach closed-loop temperature',P0128:'Engine running cold - check thermostat',P0130:'O2 sensor circuit (B1S1)',P0131:'O2 sensor low voltage (B1S1)',
P0132:'O2 sensor high voltage (B1S1)',P0133:'O2 sensor slow response (B1S1)',P0134:'O2 sensor no activity (B1S1)',P0135:'O2 sensor heater circuit (B1S1)',
P0136:'O2 sensor circuit (B1S2)',P0137:'O2 sensor low voltage (B1S2)',P0138:'O2 sensor high voltage (B1S2)',P0139:'O2 sensor slow response (B1S2)',P0140:'O2 sensor no activity (B1S2)',P0141:'O2 sensor heater circuit (B1S2)',
P0150:'O2 sensor circuit (B2S1)',P0151:'O2 sensor low voltage (B2S1)',P0152:'O2 sensor high voltage (B2S1)',P0155:'O2 sensor heater circuit (B2S1)',
P0170:'Fuel trim problem (bank 1)',P0171:'System too lean (bank 1) - check for air leaks, MAF, fuel pressure',P0172:'System too rich (bank 1) - check injectors, MAF, O2 sensor',
P0174:'System too lean (bank 2)',P0175:'System too rich (bank 2)',P0180:'Fuel temperature sensor circuit',P0190:'Fuel rail pressure sensor circuit',P0191:'Fuel rail pressure sensor out of range',P0192:'Fuel rail pressure sensor signal low',P0193:'Fuel rail pressure sensor signal high',
P0200:'Injector circuit',P0201:'Injector circuit - cylinder 1',P0202:'Injector circuit - cylinder 2',P0203:'Injector circuit - cylinder 3',P0204:'Injector circuit - cylinder 4',P0205:'Injector circuit - cylinder 5',P0206:'Injector circuit - cylinder 6',
P0217:'Engine over-temperature condition',P0219:'Engine over-speed condition',P0220:'Throttle position sensor B circuit',P0221:'Throttle position sensor B out of range',P0222:'Throttle position sensor B signal low',P0223:'Throttle position sensor B signal high',
P0230:'Fuel pump primary circuit',P0234:'Turbo / supercharger overboost',P0235:'Turbo boost sensor A circuit',P0236:'Turbo boost sensor A out of range',P0237:'Turbo boost sensor A signal low',P0238:'Turbo boost sensor A signal high',P0243:'Turbo wastegate solenoid A',P0251:'Injection pump fuel metering control A',
P0263:'Cylinder 1 contribution / balance',P0266:'Cylinder 2 contribution / balance',P0269:'Cylinder 3 contribution / balance',P0272:'Cylinder 4 contribution / balance',P0299:'Turbo / supercharger underboost',
P0300:'Random / multiple cylinder misfire',P0301:'Cylinder 1 misfire',P0302:'Cylinder 2 misfire',P0303:'Cylinder 3 misfire',P0304:'Cylinder 4 misfire',P0305:'Cylinder 5 misfire',P0306:'Cylinder 6 misfire',P0307:'Cylinder 7 misfire',P0308:'Cylinder 8 misfire',
P0316:'Misfire detected on startup (first 1000 revolutions)',P0325:'Knock sensor 1 circuit (bank 1)',P0326:'Knock sensor 1 out of range',P0327:'Knock sensor 1 signal low',P0328:'Knock sensor 1 signal high',
P0335:'Crankshaft position sensor A circuit',P0336:'Crankshaft position sensor A out of range',P0337:'Crankshaft position sensor A signal low',P0338:'Crankshaft position sensor A signal high',P0339:'Crankshaft position sensor A intermittent',
P0340:'Camshaft position sensor A circuit (bank 1)',P0341:'Camshaft position sensor A out of range',P0342:'Camshaft position sensor A signal low',P0343:'Camshaft position sensor A signal high',P0344:'Camshaft position sensor A intermittent',
P0351:'Ignition coil A primary/secondary circuit',P0352:'Ignition coil B primary/secondary circuit',P0353:'Ignition coil C primary/secondary circuit',P0354:'Ignition coil D primary/secondary circuit',
P0380:'Glow plug / heater circuit A',P0381:'Glow plug indicator circuit',P0400:'EGR flow',P0401:'EGR flow insufficient',P0402:'EGR flow excessive',P0403:'EGR control circuit',P0404:'EGR control circuit range/performance',P0405:'EGR position sensor A low',P0406:'EGR position sensor A high',
P0410:'Secondary air injection system',P0420:'Catalytic converter efficiency below threshold (bank 1)',P0421:'Warm-up catalyst efficiency below threshold (bank 1)',P0430:'Catalytic converter efficiency below threshold (bank 2)',
P0440:'Evaporative emission (EVAP) system',P0441:'EVAP incorrect purge flow',P0442:'EVAP small leak detected',P0443:'EVAP purge control valve circuit',P0446:'EVAP vent control circuit',P0449:'EVAP vent valve circuit',P0451:'EVAP pressure sensor range/performance',P0455:'EVAP large leak detected (check fuel cap)',P0456:'EVAP very small leak detected',P0457:'EVAP leak - fuel cap loose or off',
P0460:'Fuel level sensor A circuit',P0461:'Fuel level sensor A out of range',P0462:'Fuel level sensor A signal low',P0463:'Fuel level sensor A signal high',P0470:'Exhaust pressure sensor',P0480:'Cooling fan 1 control circuit',P0481:'Cooling fan 2 control circuit',
P0500:'Vehicle speed sensor A',P0501:'Vehicle speed sensor A out of range',P0502:'Vehicle speed sensor A signal low',P0503:'Vehicle speed sensor A intermittent / erratic',
P0505:'Idle air control system',P0506:'Idle speed lower than expected',P0507:'Idle speed higher than expected',P0520:'Engine oil pressure sensor/switch circuit',P0524:'Engine oil pressure too low',
P0530:'A/C refrigerant pressure sensor A circuit',P0532:'A/C refrigerant pressure sensor A low',P0533:'A/C refrigerant pressure sensor A high',P0560:'System voltage',P0562:'System voltage low',P0563:'System voltage high',
P0571:'Brake switch A circuit',P0600:'Serial communication link (ECU internal)',P0601:'ECU internal memory checksum error',P0602:'ECU programming error',P0603:'ECU keep-alive memory error',P0604:'ECU RAM error',P0605:'ECU ROM error',P0606:'ECU processor fault',
P0615:'Starter relay circuit',P0620:'Generator (alternator) control circuit',P0627:'Fuel pump A control circuit open',P0641:'Sensor reference voltage A circuit',P0645:'A/C clutch relay control circuit',P0651:'Sensor reference voltage B circuit',
P0670:'Glow plug control module circuit',P0700:'Transmission control system - check TCM codes',P0705:'Transmission range sensor circuit',P0710:'Transmission fluid temp sensor circuit',P0715:'Transmission input/turbine speed sensor',P0720:'Transmission output speed sensor',
P0730:'Incorrect gear ratio',P0740:'Torque converter clutch circuit',P0741:'Torque converter clutch stuck off',P0750:'Shift solenoid A',P0755:'Shift solenoid B',P0760:'Shift solenoid C',P0841:'Transmission fluid pressure sensor/switch A',P0850:'Park/neutral switch input circuit',
P0382:'Glow plug / heater circuit B malfunction',P0383:'Glow plug control module control circuit low',P0384:'Glow plug control module control circuit high',P0471:'Exhaust pressure sensor A range/performance',P0472:'Exhaust pressure sensor A circuit low',P0473:'Exhaust pressure sensor A circuit high',P0478:'Exhaust pressure control valve high input',P0544:'Exhaust gas temperature sensor circuit (bank 1 sensor 1)',P0545:'Exhaust gas temperature sensor circuit low (bank 1 sensor 1)',P0546:'Exhaust gas temperature sensor circuit high (bank 1 sensor 1)',P0671:'Cylinder 1 glow plug circuit',P0672:'Cylinder 2 glow plug circuit',P0673:'Cylinder 3 glow plug circuit',P0674:'Cylinder 4 glow plug circuit',P0683:'Glow plug control module to ECU communication circuit',P0684:'Glow plug control module to ECU communication range/performance',P2032:'Exhaust gas temperature sensor circuit low (bank 1 sensor 2)',P2033:'Exhaust gas temperature sensor circuit high (bank 1 sensor 2)',P2080:'Exhaust gas temperature sensor range/performance (bank 1 sensor 1)',P2084:'Exhaust gas temperature sensor range/performance (bank 1 sensor 2)',P2264:'Water in fuel sensor circuit',P2459:'Diesel particulate filter regeneration frequency too high',P20EE:'SCR NOx catalyst efficiency below threshold (bank 1)',P2BAD:'NOx exceedence – root cause unknown',P2201:'NOx sensor circuit range/performance (bank 1)',P2202:'NOx sensor circuit low (bank 1)',P203F:'Reductant (AdBlue/DEF) level too low',P20B9:'Reductant heater A control circuit / open',
P2002:'Diesel particulate filter efficiency below threshold (bank 1)',P2004:'Intake manifold runner control stuck open',P2096:'Post-catalyst fuel trim too lean (bank 1)',P2097:'Post-catalyst fuel trim too rich (bank 1)',
P2101:'Throttle actuator control motor circuit range/performance',P2106:'Throttle actuator forced limited power (limp mode)',P2111:'Throttle actuator stuck open',P2112:'Throttle actuator stuck closed',
P2119:'Throttle body range/performance',P2122:'Pedal position sensor D signal low',P2123:'Pedal position sensor D signal high',P2127:'Pedal position sensor E signal low',P2128:'Pedal position sensor E signal high',P2135:'Throttle position sensors A/B disagree',P2138:'Pedal position sensors D/E disagree',
P2146:'Fuel injector group A supply voltage circuit',P2187:'System too lean at idle (bank 1)',P2188:'System too rich at idle (bank 1)',P2195:'O2 sensor signal stuck lean (B1S1)',P2196:'O2 sensor signal stuck rich (B1S1)',
P2263:'Turbo boost system performance',P2269:'Water in fuel condition',P2270:'O2 sensor signal stuck lean (B1S2)',P2271:'O2 sensor signal stuck rich (B1S2)',P2279:'Intake air system leak',
P242F:'Diesel particulate filter restriction - ash accumulation',P2452:'DPF pressure sensor A circuit',P2453:'DPF pressure sensor A range/performance',P2463:'DPF restriction - soot accumulation',
B0001:'Driver frontal airbag stage 1 deployment control',B0002:'Driver frontal airbag stage 2 deployment control',B0010:'Passenger frontal airbag stage 1 deployment control',B0011:'Passenger frontal airbag stage 2 deployment control',B0020:'Left side airbag deployment control',B0028:'Right side airbag deployment control',
U0001:'High speed CAN communication bus',U0073:'Control module communication bus A off',U0100:'Lost communication with engine ECU',U0101:'Lost communication with transmission TCM',U0121:'Lost communication with ABS module',U0140:'Lost communication with body control module',U0151:'Lost communication with airbag module',U0155:'Lost communication with instrument cluster',U0164:'Lost communication with HVAC module'
};
const SUBSYS = {'0':'Fuel/air metering and auxiliary emissions','1':'Fuel and air metering','2':'Fuel and air metering (injector circuit)','3':'Ignition system or misfire','4':'Auxiliary emission controls','5':'Vehicle speed, idle control and auxiliary inputs','6':'Computer and output circuits','7':'Transmission','8':'Transmission','9':'Transmission','A':'Hybrid propulsion','B':'Hybrid propulsion','C':'Hybrid propulsion'};
function describeDTC(code){
  if (DTC_DB[code]) return {text: DTC_DB[code], generic:true};
  const sys = {P:'Powertrain',C:'Chassis',B:'Body',U:'Network'}[code[0]];
  const d = code[1];
  const manuf = d==='1' || (code[0]==='P' && d==='3' && /[0-3]/.test(code[2])) || (code[0]!=='P' && d==='2');
  let t = (manuf ? 'Manufacturer-specific ' : 'Generic ') + sys.toLowerCase() + ' code';
  if (code[0]==='P' && SUBSYS[code[2]]) t += ' - ' + SUBSYS[code[2]];
  t += manuf ? '. Check the service manual for this make.' : '.';
  return {text:t, generic:!manuf};
}
function dtcSeverity(code){
  if (/^P03/.test(code) || /^P021[79]/.test(code) || /^P052[0-4]/.test(code) || /^P060[0-6]/.test(code) || /^U0[01]/.test(code) || code==='P2106') return 'high';
  return 'normal';
}

/* =========================================================
   Transports: Bluetooth LE, Web Serial (USB / classic BT), Demo
   ========================================================= */
const BLE_SERVICES = [0xfff0, 0xffe0, 0x18f0, 0xffe5, 0xae30, 0xbeef, 0xfee7,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '0000fff0-0000-1000-8000-00805f9b34fb'];
class BleTransport{
  static supported(){ return !!(navigator.bluetooth && navigator.bluetooth.requestDevice); }
  async connect(){
    const extra = (state.settings.uuid || '').trim().toLowerCase();
    const svcList = BLE_SERVICES.slice(); if (extra) svcList.push(/^[0-9a-f]{4}$/.test(extra) ? parseInt(extra, 16) : extra);
    this.device = await navigator.bluetooth.requestDevice({ acceptAllDevices:true, optionalServices:svcList });
    this.device.addEventListener('gattserverdisconnected', () => this.onDisconnect && this.onDisconnect());
    const server = await this.device.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const svc of services){
      let chars; try{ chars = await svc.getCharacteristics(); }catch(e){ continue; }
      let n=null, w=null;
      for (const c of chars){
        if (!n && (c.properties.notify || c.properties.indicate)) n=c;
        if (!w && (c.properties.write || c.properties.writeWithoutResponse)) w=c;
      }
      if (n && w){ this.rx=n; this.tx=w; break; }
    }
    if (!this.rx) throw new Error('This Bluetooth device has no OBD data channel. Is it an ELM327 BLE adapter?');
    const dec = new TextDecoder();
    this.rx.addEventListener('characteristicvaluechanged', e => this.onData && this.onData(dec.decode(e.target.value)));
    await this.rx.startNotifications();
  }
  async write(str){
    const bytes = new TextEncoder().encode(str);
    for (let i=0;i<bytes.length;i+=20){
      const chunk = bytes.slice(i, i+20);
      if (this.tx.properties.writeWithoutResponse && this.tx.writeValueWithoutResponse) await this.tx.writeValueWithoutResponse(chunk);
      else await this.tx.writeValue(chunk);
    }
  }
  async disconnect(){ try{ if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); }catch(e){} }
  get name(){ return (this.device && this.device.name) || 'Bluetooth adapter'; }
}
class SerialTransport{
  static supported(){ return !!navigator.serial; }
  async connect(baud){
    this.port = await navigator.serial.requestPort();
    await this.port.open({ baudRate: baud, bufferSize: 4096 });
    this.writer = this.port.writable.getWriter();
    this.alive = true;
    this.readLoop();
  }
  async readLoop(){
    const dec = new TextDecoder();
    while (this.alive && this.port.readable){
      this.reader = this.port.readable.getReader();
      try{
        for(;;){ const {value, done} = await this.reader.read(); if (done) break; if (value && this.onData) this.onData(dec.decode(value, {stream:true})); }
      }catch(e){ if (this.alive){ this.alive=false; } }
      finally{ try{ this.reader.releaseLock(); }catch(e){} }
    }
    if (this.onDisconnect && !this.closing) this.onDisconnect();
  }
  async write(str){ await this.writer.write(new TextEncoder().encode(str)); }
  async disconnect(){
    this.closing = true; this.alive = false;
    try{ await this.reader?.cancel(); }catch(e){}
    try{ this.writer?.releaseLock(); }catch(e){}
    try{ await this.port?.close(); }catch(e){}
  }
  get name(){ return 'USB / Serial adapter'; }
}

/* USB cable over WebUSB – works in Chrome on Android, where the Web Serial port list is empty.
   Built-in drivers for the chips used in ELM327 USB cables: CH340/CH341, FTDI FT232, Silicon Labs CP210x, Prolific PL2303, and standard CDC-ACM. */
const REVIX_VERSION = 'v18';
const USB_FILTERS = [{ vendorId:0x1a86 }, { vendorId:0x0403 }, { vendorId:0x10c4 }, { vendorId:0x067b }, { vendorId:0x4348 }, { vendorId:0x0483 }, { classCode:0x02 }, { classCode:0xFF }];
class UsbTransport{
  static supported(){ return !!navigator.usb; }
  static isAndroid(){
    // Chrome on tablets often runs in "Desktop site" mode, which hides "Android" from the user agent – check the CPU type too
    const p = (navigator.userAgentData && navigator.userAgentData.platform) || '';
    return /Android/i.test(navigator.userAgent) || /Android/i.test(p) || /arm|aarch64/i.test(navigator.platform || '') || (/Linux/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
  }
  static preferred(){ return !!navigator.usb && (UsbTransport.isAndroid() || !navigator.serial); }
  chipName(){ return { ch34x:'CH340', ftdi:'FTDI', cp210x:'CP210x', pl2303:'PL2303', cdc:'CDC-ACM' }[this.chip] || 'USB'; }
  get name(){ return 'USB cable (' + this.chipName() + ' chip)'; }
  async ctrlOut(type, recipient, request, value, index, data){
    const r = await this.dev.controlTransferOut({ requestType:type, recipient, request, value, index }, data);
    if (r.status !== 'ok') throw new Error('USB control ' + request.toString(16) + ' ' + r.status);
  }
  async ctrlIn(type, recipient, request, value, index, len){
    const r = await this.dev.controlTransferIn({ requestType:type, recipient, request, value, index }, len);
    return r.data;
  }
  findEndpoints(){
    const cfg = this.dev.configuration;
    let pick = null;
    for (const itf of cfg.interfaces){
      const alt = itf.alternates[0];
      const inn = alt.endpoints.find(e => e.direction === 'in' && e.type === 'bulk');
      const out = alt.endpoints.find(e => e.direction === 'out' && e.type === 'bulk');
      if (inn && out && (!pick || alt.interfaceClass === 0x0A || alt.interfaceClass === 0xFF)) pick = { itf:itf.interfaceNumber, inn, out };
    }
    if (!pick) throw new Error('No data channel found on this USB device');
    this.itf = pick.itf; this.epIn = pick.inn.endpointNumber; this.epOut = pick.out.endpointNumber; this.pkt = pick.inn.packetSize || 64;
    const ctl = cfg.interfaces.find(i => i.alternates[0].interfaceClass === 0x02);
    this.ctlItf = ctl ? ctl.interfaceNumber : this.itf;
  }
  async connect(baud){
    this.dev = await navigator.usb.requestDevice({ filters: USB_FILTERS });
    await this.dev.open();
    if (!this.dev.configuration) await this.dev.selectConfiguration(1);
    const v = this.dev.vendorId;
    this.chip = v === 0x1a86 || v === 0x4348 ? 'ch34x' : v === 0x0403 ? 'ftdi' : v === 0x10c4 ? 'cp210x' : v === 0x067b ? 'pl2303' : 'cdc';
    this.findEndpoints();
    for (const itf of this.dev.configuration.interfaces){ try{ await this.dev.claimInterface(itf.interfaceNumber); }catch(e){ if (itf.interfaceNumber === this.itf) throw new Error('Cable is busy – close other OBD apps and replug it'); } }
    await this['init_' + this.chip](baud);
    this.alive = true;
    this.readLoop();
  }
  async init_ch34x(baud){
    const V = 'vendor', D = 'device';
    await this.ctrlIn(V, D, 0x5F, 0, 0, 2).catch(() => {});
    await this.ctrlOut(V, D, 0xA1, 0, 0);
    await this.ch34xBaud(baud);
    await this.ctrlOut(V, D, 0x9A, 0x2518, 0x00C3);          // 8N1, RX/TX on
    await this.ctrlOut(V, D, 0xA1, 0x501F, 0xD90A);
    await this.ch34xBaud(baud);
    await this.ctrlOut(V, D, 0xA4, ~((1 << 5) | (1 << 6)) & 0xFF, 0); // DTR + RTS on
  }
  async ch34xBaud(baud){
    const T = { 2400:[0xD901,0x0038], 4800:[0x6402,0x001F], 9600:[0xB202,0x0013], 19200:[0xD902,0x000D], 38400:[0x6403,0x000A], 57600:[0x9803,0x0010], 115200:[0xCC03,0x0008], 230400:[0xE603,0x0008] };
    let a, b;
    if (T[baud]) [a, b] = T[baud];
    else { let ps = 3, fact = 1532620800 / baud; while (fact > 0xFFF0 && ps > 0){ fact >>= 3; ps--; } fact = 0x10000 - Math.round(fact); a = (fact & 0xFF00) | ps | 0x80; b = fact & 0xFF; }
    await this.ctrlOut('vendor', 'device', 0x9A, 0x1312, a);
    await this.ctrlOut('vendor', 'device', 0x9A, 0x0F2C, b);
  }
  async init_ftdi(baud){
    const V = 'vendor', D = 'device', ix = 1;
    await this.ctrlOut(V, D, 0x00, 0, ix);                    // reset
    const d8 = Math.round(3000000 * 8 / baud), frac = [0, 3, 2, 4, 1, 5, 6, 7][d8 & 7];
    let enc = (d8 >> 3) | (frac << 14); if (enc === 1) enc = 0;
    await this.ctrlOut(V, D, 0x03, enc & 0xFFFF, ((enc >> 16) << 8) | ix);  // baud
    await this.ctrlOut(V, D, 0x04, 0x0008, ix);               // 8N1
    await this.ctrlOut(V, D, 0x02, 0x0000, ix);               // no flow control
    await this.ctrlOut(V, D, 0x01, 0x0303, ix);               // DTR + RTS
    await this.ctrlOut(V, D, 0x09, 2, ix).catch(() => {});    // 2 ms latency = faster replies
    this.ftdiStrip = true;
  }
  async init_cp210x(baud){
    const V = 'vendor', I = 'interface', ix = this.itf;
    await this.ctrlOut(V, I, 0x00, 0x0001, ix);               // enable
    const b = new ArrayBuffer(4); new DataView(b).setUint32(0, baud, true);
    await this.ctrlOut(V, I, 0x1E, 0, ix, b);                 // baud
    await this.ctrlOut(V, I, 0x03, 0x0800, ix);               // 8N1
    await this.ctrlOut(V, I, 0x07, 0x0303, ix);               // DTR + RTS
  }
  async init_pl2303(baud){
    const r = v => this.ctrlIn('vendor', 'device', 0x01, v, 0, 1).catch(() => {});
    const w = (v, i) => this.ctrlOut('vendor', 'device', 0x01, v, i).catch(() => {});
    await r(0x8484); await w(0x0404, 0); await r(0x8484); await r(0x8383); await r(0x8484); await w(0x0404, 1); await r(0x8484); await r(0x8383);
    await w(0, 1); await w(1, 0); await w(2, 0x44);
    await this.cdcLine(baud);
  }
  async init_cdc(baud){ await this.cdcLine(baud); }
  async cdcLine(baud){
    const b = new ArrayBuffer(7), dv = new DataView(b); dv.setUint32(0, baud, true); dv.setUint8(4, 0); dv.setUint8(5, 0); dv.setUint8(6, 8);
    await this.ctrlOut('class', 'interface', 0x20, 0, this.ctlItf, b);
    await this.ctrlOut('class', 'interface', 0x22, 0x0003, this.ctlItf).catch(() => {});
  }
  async readLoop(){
    const dec = new TextDecoder();
    while (this.alive){
      try{
        const r = await this.dev.transferIn(this.epIn, this.ftdiStrip ? this.pkt : Math.max(this.pkt, 64));
        if (r.status === 'stall'){ await this.dev.clearHalt('in', this.epIn).catch(() => {}); continue; }
        if (!r.data || !r.data.byteLength) continue;
        let u8 = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
        if (this.ftdiStrip){ const parts = []; for (let i = 0; i < u8.length; i += this.pkt) parts.push(...u8.subarray(i + 2, Math.min(i + this.pkt, u8.length))); u8 = new Uint8Array(parts); }
        if (u8.length && this.onData) this.onData(dec.decode(u8, { stream:true }));
      }catch(e){ if (this.alive){ this.alive = false; } break; }
    }
    if (this.onDisconnect && !this.closing) this.onDisconnect();
  }
  async write(str){ const r = await this.dev.transferOut(this.epOut, new TextEncoder().encode(str)); if (r.status !== 'ok') throw new Error('USB write ' + r.status); }
  async disconnect(){
    this.closing = true; this.alive = false;
    try{ for (const itf of this.dev.configuration.interfaces) await this.dev.releaseInterface(itf.interfaceNumber).catch(() => {}); }catch(e){}
    try{ await this.dev.close(); }catch(e){}
  }
}

/* Simulated car for Demo mode */
class DemoTransport{
  static supported(){ return true; }
  constructor(){
    this.t0 = Date.now();
    this.dtcs = ['0302']; this.pend = ['0420']; this.perm = ['0302'];
    this.sup = new Set(['01','04','05','06','07','0B','0C','0D','0E','0F','10','11','14','15','1C','1F','20','21','2F','31','33','40','42','46','49','4C','51','5C']);
  }
  async connect(){ await sleep(500); }
  async write(str){
    const cmd = str.replace(/[\r\n\s]/g,'').toUpperCase();
    const resp = this.respond(cmd);
    setTimeout(() => this.onData && this.onData(resp + '\r\r>'), 20 + Math.random()*35);
  }
  async disconnect(){}
  get name(){ return 'Demo car (simulated)'; }
  sim(t){
    let speed = Math.max(0, 45 + 40*Math.sin(t/14));
    const sc = this.script;
    if (sc){ const u = (Date.now() - sc.t0) / 1000;
      if (sc.kind === 'acc') speed = u < 2.5 ? 0 : u < 14 ? Math.min(118, 118 * (1 - Math.exp(-(u - 2.5) / 6.5))) : Math.max(0, 118 - (u - 14) * 22);
      else if (sc.kind === 'ovt') speed = u < 2 ? 34 : Math.min(95, 34 + (u - 2) * 6.2);
      else if (sc.kind === 'brk') speed = u < 6 ? Math.min(72, 30 + u * 9) : Math.max(0, 72 - (u - 6) * 24);
      else speed = 0; }
    let rpm = speed > 3 ? 1100 + speed*28 + 180*Math.sin(t*1.7) : 820 + 25*Math.sin(t*3);
    if (this.rpmHold != null) rpm = this.rpmHold ? this.rpmHold + 40*Math.sin(t*3) : 0;
    const thr = Math.max(0, Math.min(100, 12 + 30*Math.cos(t/14) + 8*Math.sin(t*1.7)));
    return { speed, rpm, thr, load: 18 + thr*0.6, cool: Math.min(89 + Math.sin(t/20), 35 + t*1.2), iat: Math.min(48, 30 + t*0.1) };
  }
  mask(base){ let m=0; for (let i=1;i<=32;i++){ if (this.sup.has(hx(base+i))) m = (m | (1 << (32-i))) >>> 0; } return m.toString(16).toUpperCase().padStart(8,'0'); }
  pidBytes(pid, t){
    const s = this.sim(t), b = v => Math.max(0, Math.min(255, Math.round(v)));
    switch(pid){
      case '01': return [ (this.dtcs.length? 0x80:0) | this.dtcs.length, 0x07, 0x65, this.dtcs.length? 0x04 : 0x00 ];
      case '04': return [b(s.load*2.55)];
      case '05': return [b(s.cool+40)];
      case '06': return [b(128 + (4*Math.sin(t*2.3))*1.28)];
      case '07': return [b(128 + 9.4*1.28)];
      case '0B': return [b(30 + s.thr*0.6)];
      case '0C': { const r = Math.round(s.rpm*4); return [r>>8, r&255]; }
      case '0D': return [b(s.speed)];
      case '0E': return [b((12 + 10*Math.sin(t) + 64)*2)];
      case '0F': return [b(s.iat+40)];
      case '10': { const r = Math.round(s.rpm/180*100); return [r>>8, r&255]; }
      case '11': return [b(s.thr*2.55)];
      case '14': return [b((0.45 + 0.4*Math.sin(t*4))*200), 0xFF];
      case '15': return [b(0.68*200), 0xFF];
      case '1C': return [6];
      case '1F': { const r = Math.round(t); return [r>>8, r&255]; }
      case '21': return [0, 42];
      case '2F': return [b(62*2.55)];
      case '31': return [0x04, 0xB0];
      case '33': return [91];
      case '42': { const r = Math.round((13.9 + 0.1*Math.sin(t))*1000); return [r>>8, r&255]; }
      case '46': return [b(29+40)];
      case '49': return [b(s.thr*2.2)];
      case '4C': return [b(s.thr*2.55)];
      case '51': return [1];
      case '5C': return [b(Math.min(95, 30 + t*0.9) + 40)];
    }
    return null;
  }
  frames(bytes){
    const len = bytes.length, h = bytes.map(hx).join('');
    let out = hx(len >> 8).slice(1) + hx(len & 255) + '\r';
    let i = 0, n = 0;
    out += '0:' + h.slice(0, 12) + '\r'; i = 12; n = 1;
    while (i < h.length){ let part = h.slice(i, i+14); out += (n % 16).toString(16).toUpperCase() + ':' + part.padEnd(14,'0') + '\r'; i += 14; n++; }
    return out.trim();
  }
  ascii(s){ return Array.from(s).map(c => c.charCodeAt(0)); }
  codes(mode, list){ return hx(mode) + hx(list.length) + list.join(''); }
  udsModules(){
    if (!this.mods) this.mods = {
      0x7E0:{rx:0x7E8, name:'ECM-K12N', pn:'33920M72R00', items:[[0x03,0x02,0x00,0x2F]]},
      0x7E1:{rx:0x7E9, name:'AT-TCM', pn:'38881M66T10', items:[[0x07,0x00,0,0],[0x07,0x10,0,0x50],[0x07,0x15,0,0],[0x07,0x20,0,0],[0x07,0x40,0,0],[0x07,0x50,0,0],[0x07,0x55,0,0],[0xC1,0x00,0,0]]},
      0x760:{rx:0x768, name:'ABS-ESP', pn:'56100M55R00', items:[[0x50,0x31,0,0],[0x50,0x32,0,0],[0x50,0x33,0,0],[0x50,0x34,0,0],[0x50,0x35,0x13,0x08],[0x50,0x36,0,0],[0x50,0x37,0,0],[0x50,0x38,0,0],[0xC1,0x00,0,0]]},
      0x737:{rx:0x73F, name:'SRS-AIRBAG', pn:'38910M72R10', items:[[0x80,0x01,0,0],[0x80,0x02,0,0],[0x80,0x10,0,0],[0x80,0x11,0,0],[0x80,0x20,0,0],[0x80,0x28,0,0],[0x9A,0x00,0,0],[0x9A,0x01,0,0],[0x9A,0x02,0,0x50],[0x9A,0x03,0,0],[0xC1,0x00,0,0]]},
      0x726:{rx:0x72E, name:'BCM', pn:'36770M72R00', items:[[0x91,0x00,0,0],[0x91,0x01,0,0],[0x91,0x02,0,0x50],[0x91,0x05,0,0],[0xC1,0x55,0,0]]},
      0x720:{rx:0x728, name:'METER', pn:'34100M72R30', items:[[0xC1,0x00,0,0],[0xC1,0x21,0,0],[0xC1,0x40,0,0],[0x95,0x00,0,0]]}
    };
    return this.mods;
  }
  canFrames(rx, data){
    const id = rx.toString(16).toUpperCase().padStart(3,'0');
    if (data.length <= 7) return id + hx(data.length) + data.map(hx).join('');
    const out = [id + hx(0x10 | (data.length >> 8)) + hx(data.length & 255) + data.slice(0,6).map(hx).join('')];
    let i = 6, sn = 1;
    while (i < data.length){ out.push(id + hx(0x20 | (sn & 15)) + data.slice(i, i+7).map(hx).join('')); i += 7; sn++; }
    return out.join('\r');
  }
  udsRespond(c){
    const m = this.udsModules()[parseInt(this.hdr, 16)];
    if (!m) return 'NO DATA';
    const b = hexBytes(c), sid = b[0];
    let r;
    if (sid === 0x3E) r = [0x7E, 0x00];
    else if (sid === 0x10) r = [0x50, b[1], 0x00, 0x32, 0x01, 0xF4];
    else if (sid === 0x19 && b[1] === 0x0A) r = [0x59, 0x0A, 0xFF, ...m.items.flat()];
    else if (sid === 0x19) r = [0x59, 0x02, 0xFF, ...m.items.filter(x => x[3] & (b[2] || 0xFF) & 0x0D).flat()];
    else if (sid === 0x14){ m.items.forEach(x => { if (!(x[3] & 0x01)) x[3] &= ~0x0C; }); r = [0x54]; }
    else if (sid === 0x22){
      const did = (b[1] << 8) | b[2];
      const txt = {0xF190:'MA3EWDE1SK0123456', 0xF187:m.pn, 0xF197:m.name, 0xF18A:'DEMO-SUPPLIER', 0xF189:'V2.31', 0xF191:'HW-A07', 0xF18C:'SN' + this.hdr + '0042'}[did];
      if (txt) r = [0x62, b[1], b[2], ...this.ascii(txt)];
      else if (did >= 0x0130 && did <= 0x0133 && this.hdr === '7E0') r = [0x62, b[1], b[2], ...this.ascii(['A1B2C3D','E4F5G6H','J7K8L9M','N1P2Q3R'][did - 0x0130])];
      else r = [0x7F, 0x22, 0x31];
    }
    else if (sid === 0x2E) r = [0x7F, 0x2E, 0x33];
    else r = [0x7F, sid, 0x11];
    return this.canFrames(m.rx, r);
  }
  mode6(c){
    const mids = { 'A2':[3,1], 'A3':[0,0], 'A4':[41,18], 'A5':[1,0], '21':null, '01':null };
    if (c === '0600') return '4600' + 'C0000001';
    if (c === '0620') return '4620' + '80000001';
    if (c === '0640') return '4640' + '00000001';
    if (c === '0660') return '4660' + '00000001';
    if (c === '0680') return '4680' + '00000001';
    if (c === '06A0') return '46A0' + 'F8000000';
    const id = c.slice(2);
    const rec = (mid, tid, uas, v, mn, mx) => [mid, tid, uas, v>>8, v&255, mn>>8, mn&255, mx>>8, mx&255];
    let recs = null;
    if (id === '01') recs = [...rec(0x01,0x01,0x0A,3600,0,3690), ...rec(0x01,0x02,0x0A,1640,0,3690), ...rec(0x01,0x05,0x10,62,0,300)];
    else if (id === '02') recs = rec(0x02,0x07,0x0A,4900,4100,65535);
    else if (id === '21') recs = rec(0x21,0x80,0x01,34,0,123);
    else if (id === 'A1') recs = [...rec(0xA1,0x0B,0x24,7,0,65535), ...rec(0xA1,0x0C,0x24,4,0,65535)];
    else if (/^A[2-6]$/.test(id)){ const v = {A2:[1,0],A3:[18,41],A4:[0,1],A5:[0,0],A6:[0,0]}[id]; const mid = parseInt(id,16); recs = [...rec(mid,0x0B,0x24,v[0],0,65535), ...rec(mid,0x0C,0x24,v[1],0,65535)]; }
    if (!recs) return 'NO DATA';
    return this.frames([0x46, ...recs]);
  }
  respond(c){
    const t = (Date.now() - this.t0) / 1000;
    if (c.startsWith('ATSH')){ this.hdr = c.slice(4); return 'OK'; }
    if (c === 'ATH1'){ this.h1 = true; return 'OK'; }
    if (c === 'ATH0' || c === 'ATD'){ this.h1 = false; this.hdr = '7DF'; return 'OK'; }
    if (c === 'STI') return 'STN2255 v5.10.3';
    if (c.startsWith('STPX')){ const m = c.match(/D:([0-9A-F]+)/); return m ? this.udsRespond(m[1]) : '?'; }
    if (this.h1 && !c.startsWith('AT')) return this.udsRespond(c);
    if (/^06[0-9A-F]{2}$/.test(c)) return this.mode6(c);
    if (c.startsWith('AT')){
      if (c==='ATZ' || c==='ATI' || c==='ATWS') return 'ELM327 v1.5';
      if (c==='ATRV'){
        const sc = this.script;
        if (sc && sc.kind === 'crank'){ const u = (Date.now() - sc.t0) / 1000; return (u < 3 ? 12.5 : u < 4.6 ? 10.1 + 0.4*Math.sin(u*40) : u < 5.2 ? 11.8 : 14.2).toFixed(1) + 'V'; }
        if (this.rpmHold === 0) return '12.5V';
        return (this.sim(t).rpm > 900 ? 14.1 : 13.7).toFixed(1) + 'V';
      }
      if (c==='ATDPN') return 'A6';
      if (c==='ATDP') return 'AUTO, ISO 15765-4 (CAN 11/500)';
      return 'OK';
    }
    let m = c.match(/^01([0-9A-F]{2})1?$/);
    if (m){
      const pid = m[1], base = parseInt(pid,16);
      if (base % 32 === 0){ if (base===0 || this.sup.has(pid)) return '41' + pid + this.mask(base); return 'NO DATA'; }
      if (!this.sup.has(pid)) return 'NO DATA';
      const by = this.pidBytes(pid, t); return by ? '41' + pid + by.map(hx).join('') : 'NO DATA';
    }
    m = c.match(/^02([0-9A-F]{2})00$/);
    if (m){
      if (!this.dtcs.length) return 'NO DATA';
      if (m[1]==='02') return '420200' + this.dtcs[0];
      if (m[1]==='00') return '420000' + 'FFFF8000';
      const by = this.pidBytes(m[1], 400); return by ? '42' + m[1] + '00' + by.map(hx).join('') : 'NO DATA';
    }
    if (c==='03') return this.codes(0x43, this.dtcs);
    if (c==='07') return this.codes(0x47, this.pend);
    if (c==='0A') return this.codes(0x4A, this.perm);
    if (c==='04'){ this.dtcs=[]; this.pend=[]; return '44'; }
    if (c==='0902') return this.frames([0x49,0x02,0x01, ...this.ascii('MA3EWDE1SK0123456')]);
    if (c==='0904') return this.frames([0x49,0x04,0x01, ...this.ascii('DEMOCAL-K12M-001')]);
    if (c==='090A') return this.frames([0x49,0x0A,0x01, ...this.ascii('ECM-EngineControl'), 0,0,0]);
    return 'NO DATA';
  }
}

/* =========================================================
   ELM327 protocol layer
   ========================================================= */
class ELM{
  constructor(t){ this.t=t; this.buf=''; this.pending=null; this.queue=Promise.resolve(); t.onData = d => this.onData(d); }
  onData(d){
    this.buf += d;
    const i = this.buf.indexOf('>');
    if (i >= 0 && this.pending){
      const resp = this.buf.slice(0, i); this.buf = this.buf.slice(i+1);
      const p = this.pending; this.pending = null; clearTimeout(p.timer); p.resolve(resp);
    }
  }
  send(cmd, timeout){
    timeout = timeout || 4000;
    const run = () => new Promise((resolve, reject) => {
      this.buf = '';
      const timer = setTimeout(() => { this.pending = null; reject(new Error('No reply to ' + cmd)); }, timeout);
      this.pending = { resolve, timer };
      this.t.write(cmd + '\r').catch(e => { clearTimeout(timer); this.pending = null; reject(e); });
    });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p.then(raw => {
      const lines = raw.replace(/\0/g,'').split(/[\r\n]+/).map(l => l.trim()).filter(Boolean)
        .map(l => l.replace(/^BUS INIT:?\s*\.*\s*(OK)?/i, '').trim())
        .filter(l => l && !/^SEARCHING/i.test(l) && l.replace(/\s/g,'').toUpperCase() !== cmd.replace(/\s/g,'').toUpperCase());
      termLog('tx', cmd); termLog('rx', lines.join('\n') || '(empty)');
      return lines;
    });
  }
}
const ERR_RE = /^(NO DATA|UNABLE TO CONNECT|CAN ERROR|BUS ERROR|BUS BUSY|DATA ERROR|FB ERROR|LV RESET|STOPPED|ERROR|\?|ACT ALERT|BUFFER FULL)/i;
function parseMessages(lines){
  const msgs = []; let cur = null;
  for (const raw of lines){
    if (ERR_RE.test(raw)) continue;
    const l = raw.replace(/\s+/g,'').toUpperCase();
    if (/^[0-9A-F]{3}$/.test(l)){ cur = {len:parseInt(l,16), data:''}; msgs.push(cur); continue; }
    const m = l.match(/^([0-9A-F]):([0-9A-F]+)$/);
    if (m){ if (!cur){ cur = {len:0, data:''}; msgs.push(cur); } cur.data += m[2]; continue; }
    if (/^[0-9A-F]+$/.test(l) && l.length % 2 === 0){ msgs.push({len:0, data:l}); cur = null; }
  }
  return msgs.map(m => m.len ? m.data.slice(0, m.len*2) : m.data);
}

/* =========================================================
   App state
   ========================================================= */
const state = {
  t:null, elm:null, connected:false, busy:false, polling:false, view:'dash',
  isCAN:true, protocol:'', adapter:'', supported:new Set(),
  values:{}, minmax:{}, history:{}, log:[], logging:false, errStreak:0,
  liveSel:new Set(load('liveSel', [])), graphPids: load('graphPids', ['0C','0D','11','05']),
  settings: Object.assign({ protocol:'0', baud:38400, fast:false, delay:0, wake:true, garage:'' }, load('settings', {})),
  lastScan:null, wakeLock:null, vin:''
};
const sup = pid => state.supported.has(pid);

/* =========================================================
   OBD operations
   ========================================================= */
async function connect(kind){
  if (state.connected) await disconnect();
  let t;
  if (kind==='ble') t = new BleTransport();
  else if (kind==='serial') t = UsbTransport.preferred() ? new UsbTransport() : new SerialTransport();
  else t = new DemoTransport();
  $('#connStatus').textContent = 'Opening adapter…'; prog('#connProg', 1); setConn('busy', 'Connecting…');
  $('#connModal').classList.remove('show');
  procOpen('Connecting to your car', kind === 'ble' ? 'Bluetooth adapter' : kind === 'serial' ? 'USB / serial cable' : 'Demo car', 'obd', PROC_ALL);
  procSet('link', 'run', kind === 'ble' ? 'Choose your adapter in the Bluetooth list' : kind === 'serial' ? 'Choose the cable in the USB list and tap Connect' : '');
  let curStep = 'link';
  try{
    await t.connect(+state.settings.baud);
    procSet('link', 'done', t.name); procSet('chip', 'run'); curStep = 'chip';
    state.t = t; state.elm = new ELM(t);
    t.onDisconnect = () => { if (state.connected){ toast('Adapter disconnected', true); markDisconnected(); } };
    $('#connStatus').textContent = 'Starting ELM327…';
    const elm = state.elm;
    try{ await elm.send('ATZ', 5000); }
    catch(e){
      // wrong speed? USB cables come at 38400 or 115200 (some 9600) – try the others automatically
      let ok = false;
      if (t instanceof UsbTransport){
        for (const b of [38400, 115200, 9600, 57600].filter(b => b !== +state.settings.baud)){
          procSet('chip', 'run', 'Trying speed ' + b + '…');
          await t['init_' + t.chip](b).catch(() => {}); await sleep(200);
          try{ await elm.send('ATZ', 3000); ok = true; state.settings.baud = b; store('settings', state.settings); break; }catch(e2){}
        }
      }
      if (!ok){ await sleep(500); await elm.send('ATZ', 5000); }
    }
    await sleep(300);
    const ver = await elm.send('ATI', 3000).catch(()=>['ELM327']);
    state.adapter = (ver.find(l => /ELM|OBD|v\d/i.test(l)) || ver[0] || 'ELM327');
    procSet('chip', 'done', state.adapter); procSet('car', 'run', 'Can take 10–20 s the first time'); curStep = 'car';
    for (const c of ['ATE0','ATL0','ATS0','ATH0','ATAT1']) await elm.send(c, 3000).catch(()=>{});
    await elm.send('ATSP' + state.settings.protocol, 3000);
    $('#connStatus').textContent = 'Talking to the car (can take 10–20 s the first time)…';
    let r = await elm.send('0100', 20000).catch(e => [String(e.message || e)]);
    const okR = x => parseMessages(x).some(m => m.startsWith('4100'));
    if (!okR(r)){
      // Auto search failed – try every protocol one by one (old Maruti/Hyundai/Tata use K-line, which auto often misses)
      const firstReply = r.join(' ');
      const rv = await elm.send('ATRV', 2000).catch(() => ['']);
      const volt = parseFloat((rv[0] || '').replace(/[^\d.]/g, ''));
      if (!isNaN(volt) && volt < 9) throw new Error('Adapter sees only ' + volt.toFixed(1) + ' V from the car – the OBD port is not giving power. Check the cigarette-lighter fuse, then try again.');
      const PROTOS = [['6','CAN 11-bit 500k'],['8','CAN 11-bit 250k'],['7','CAN 29-bit 500k'],['9','CAN 29-bit 250k'],['5','KWP2000 fast (K-line)'],['4','KWP2000 slow (K-line)'],['3','ISO 9141-2 (K-line)'],['1','J1850 PWM'],['2','J1850 VPW']];
      const last = load('lastProto', '');
      if (last) PROTOS.sort((a, b) => (b[0] === last) - (a[0] === last));
      let found = null;
      for (const [n, label] of PROTOS){
        procSet('car', 'run', 'Trying ' + label + '…');
        await elm.send('ATSP' + n, 3000).catch(() => {});
        const k = /[345]/.test(n);
        const rr = await elm.send('0100', k ? 12000 : 6000).catch(e => [String(e.message || e)]);
        if (okR(rr)){ r = rr; found = n; break; }
      }
      if (!found){
        await elm.send('ATSP0', 3000).catch(() => {});
        throw new Error('The car did not answer on any protocol (battery ' + (isNaN(volt) ? '?' : volt.toFixed(1) + ' V') + '). Adapter said: ' + firstReply.slice(0, 80));
      }
      store('lastProto', found);
    }
    procSet('car', 'done', 'The car answered'); procSet('proto', 'run'); curStep = 'proto';
    const dp = (await elm.send('ATDPN', 3000).catch(()=>['']))[0] || '';
    const pn = dp.replace(/^A(?=[0-9A-C]$)/,'');
    state.isCAN = /^[6-9A-C]$/.test(pn); state.protoNum = pn || '0';
    const sti = await elm.send('STI', 2000).catch(()=>[]); state.stn = sti.some(l => /STN/i.test(l));
    const pd = (await elm.send('ATDP', 3000).catch(()=>['']))[0] || '';
    state.protocol = pd.replace(/^AUTO,?\s*/i,'') || ('Protocol ' + pn);
    await discoverPids(r);
    state.batchMiss = 0; await speedTest().catch(() => {});
    state.connected = true; state.errStreak = 0; setTimeout(() => { if (state.view === "home") renderHome(); }, 0);
    setConn('on', t.name.replace(' (simulated)', ''));
    $('#chipProto').textContent = state.protocol.replace(/ISO 15765-4 /,'CAN ').slice(0, 28);
    $('#connModal').classList.remove('show');
    $('#dashHint').textContent = 'Connected to ' + t.name + ' · ' + state.supported.size + ' sensors available.';
    if (state.liveSel.size === 0) [...state.supported].filter(p => PIDS[p]).forEach(p => state.liveSel.add(p));
    buildLive(); buildGraphSel(); keepAwake(true);
    readVoltage().catch(()=>{}); readStatus().catch(()=>{});
    toast('Connected · ' + state.protocol);
    pollLoop();
    procSet('proto', 'done', state.protocol + ' · ' + state.supported.size + ' sensors');
    const cb = state.afterConnect; state.afterConnect = null;
    setTimeout(() => identifyVehicle(cb && cb !== autoDetect ? cb : null), 250);
  }catch(e){
    procSet(curStep, 'fail', e && e.name === 'NotFoundError' ? 'No device chosen' : (e.message || String(e)));
    procFail('Could not connect', e && e.name === 'NotFoundError' ? 'No adapter was chosen.' : 'Check the plug, ignition ON, and try again.');
    console.error(e);
    try{ await t.disconnect(); }catch(_){}
    state.t = null; state.elm = null;
    setConn('', 'Not connected');
    const msg = e && e.name === 'NotFoundError' ? 'No device chosen.' : (e.message || String(e));
    $('#connStatus').textContent = msg;
    toast(msg, true);
  }finally{ prog('#connProg', 0); }
}
async function discoverPids(first){
  state.supported = new Set();
  let base = 0, resp = first;
  for (;;){
    const key = '41' + hx(base);
    const msgs = parseMessages(resp).filter(m => m.startsWith(key));
    if (!msgs.length) break;
    for (const m of msgs){
      const mask = parseInt(m.slice(4, 12), 16) >>> 0;
      for (let i=1;i<=32;i++) if ((mask >>> (32-i)) & 1) state.supported.add(hx(base+i));
    }
    const next = base + 0x20;
    if (!state.supported.has(hx(next)) || next > 0xE0) break;
    base = next;
    try{ resp = await state.elm.send('01' + hx(base), 5000); }catch(e){ break; }
  }
}
async function disconnect(){
  state.connected = false;
  if (state.logging) toggleRec();
  try{ await state.t?.disconnect(); }catch(e){}
  markDisconnected();
}
function markDisconnected(){
  $('#chipBat').classList.remove('show'); $('#chipMil').classList.remove('show');
  state.connected = false; state.t = null; state.elm = null;
  setConn('', 'Connect adapter');
  $('#chipVolt').textContent = ''; $('#chipProto').textContent = '';
  keepAwake(false);
}
function setConn(cls, text){ $('#connDot').className = 'dot ' + cls; $('#connText').textContent = text; if (state.view === 'home' && typeof renderHome === 'function') renderHome(); }
function needConn(cb){ if (!state.connected){ state.afterConnect = typeof cb === 'function' ? cb : null; toast('Connect to the car first', true); $('#connModal').classList.add('show'); return false; } return true; }

/* Speed: ask up to 6 sensors in ONE request on CAN cars (6x fewer round trips) */
const PLEN = (() => { const L = {};
  '04 05 06 07 08 09 0A 0B 0D 0E 0F 11 12 13 1C 1D 1E 2C 2D 2E 2F 30 33 45 46 47 48 49 4A 4B 4C 51 52 5A 5B 5C'.split(' ').forEach(p => L[p] = 1);
  '0C 10 14 15 16 17 18 19 1A 1B 1F 21 22 23 31 32 3C 3D 3E 3F 42 43 44 4D 4E 53 54 59 5D 5E 63'.split(' ').forEach(p => L[p] = 2);
  '24 25 26 27 28 29 2A 2B 34 35 36 37 38 39 3A 3B 41 4F 50'.split(' ').forEach(p => L[p] = 4);
  return L; })();
async function readPidsBatch(pids){
  const lines = await state.elm.send('01' + pids.join(''), 3000);
  if (lines.some(l => /UNABLE TO CONNECT|CAN ERROR|BUS ERROR/i.test(l))) throw new Error(lines.join(' '));
  const out = {};
  for (const msg of parseMessages(lines)){
    if (!msg.startsWith('41')) continue;
    const by = hexBytes(msg.slice(2));
    let i = 0;
    while (i < by.length){
      const pid = by[i].toString(16).toUpperCase().padStart(2, '0'), n = PLEN[pid];
      if (!n || !pids.includes(pid)) break;
      const d = by.slice(i + 1, i + 1 + n); i += 1 + n;
      const def = PIDS[pid]; if (!def || d.length < n) continue;
      const v = def.f(d[0]||0, d[1]||0, d[2]||0, d[3]||0); if (isFinite(v)) out[pid] = v;
    }
  }
  return out;
}
async function speedTest(){
  // Called once after connecting: turn on the fastest settings this adapter + car support
  state.multiOK = false;
  if (!state.isCAN || isDemo()) return;
  await state.elm.send('ATAT2', 2000).catch(() => {});
  const both = ['0C','0D'].filter(sup);
  if (both.length === 2){
    try{ const r = await readPidsBatch(both); state.multiOK = r['0C'] != null && r['0D'] != null; }catch(e){}
  }
  try{ const l = await state.elm.send('010C1', 2000); state.fastOK = parseMessages(l).some(m => m.startsWith('410C')); }catch(e){ state.fastOK = false; }
}
