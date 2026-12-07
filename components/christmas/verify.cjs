// Run: node components/christmas/verify.cjs
// Tests real component effects with controlled clocks/DOM boundaries, no network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const cache = new Map();
let current;
let sceneLoads = 0;
const Scene = () => null;
const react = {
  ...React,
  useId: () => 'test-santa',
  useRef(initial) {
    const index = current.index++;
    if (!current.hooks[index]) current.hooks[index] = { current: current.element ?? initial };
    return current.hooks[index];
  },
  useState(initial) {
    const instance = current, index = instance.index++;
    if (!(index in instance.hooks)) instance.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [instance.hooks[index], value => { instance.hooks[index] = typeof value === 'function' ? value(instance.hooks[index]) : value; }];
  },
  useEffect(callback, dependencies) {
    const instance = current, index = instance.index++;
    const old = instance.hooks[index];
    if (!old || dependencies.some((value, i) => value !== old.dependencies[i])) {
      instance.pending.push(() => {
        old?.cleanup?.();
        instance.hooks[index] = { dependencies, cleanup: callback() };
      });
    }
  },
};
function load(relative) {
  const filename = path.resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const requireLocal = name => {
    if (name === 'react') return react;
    if (name.endsWith('.css')) return {};
    if (name === './ChristmasScene') { sceneLoads++; return { __esModule: true, default: Scene }; }
    if (name.startsWith('.') || name.startsWith('@/')) {
      const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(filename), name);
      return load([base, base + '.ts', base + '.tsx'].find(p => fs.existsSync(p)));
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', compiled)(requireLocal, module, module.exports);
  return module.exports;
}
function mount(Component, props, element) {
  if (element && !element.addEventListener) {
    element.events = new Events();
    element.addEventListener = element.events.addEventListener.bind(element.events);
    element.removeEventListener = element.events.removeEventListener.bind(element.events);
  }
  if (element?.style) element.style.setProperty = function(name,value) {this[name]=value;};
  const instance = { hooks: [], pending: [], index: 0, element, props };
  instance.render = (props = instance.props) => {
    instance.props = props; instance.index = 0; current = instance;
    instance.output = Component(props); current = undefined;
    return instance.output;
  };
  instance.flush = () => { instance.pending.splice(0).forEach(effect => effect()); };
  instance.unmount = () => instance.hooks.forEach(hook => hook?.cleanup?.());
  instance.render(); instance.flush();
  return instance;
}
class Events {
  listeners = new Map();
  addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  emit(name, event = {}) { [...(this.listeners.get(name) ?? [])].forEach(fn => fn(event)); }
  count() { return [...this.listeners.values()].reduce((sum, group) => sum + group.size, 0); }
}
function environment({ width = 1440, height = 900, reduced = false, now = '2026-12-07T06:00:00Z', idle = true } = {}) {
  const original = Object.fromEntries(['window','document','Date','setTimeout','clearTimeout','requestAnimationFrame','cancelAnimationFrame'].map(key => [key, global[key]]));
  const timers = new Map(), frames = new Map(); let next = 0, time = new original.Date(now).getTime();
  const motion = Object.assign(new Events(), { matches: reduced });
  const viewport = Object.assign(new Events(), { matches: width >= 768 && height >= 360 });
  const window = Object.assign(new Events(), { innerWidth: width, innerHeight: height, devicePixelRatio: 3,
    matchMedia: query => query.includes('prefers-reduced-motion') ? motion : viewport });
  const document = Object.assign(new Events(), { visibilityState: 'visible', querySelector: selector => ({ getBoundingClientRect: () => selector === 'header' ? { top: 20, bottom: 68 } : { top: 118, bottom: 260 } }) });
  document.querySelectorAll = () => ['header','#home-hero-heading'].map(selector=>document.querySelector(selector)).filter(Boolean);
  global.window = window; global.document = document;
  global.Date = class extends original.Date {
    constructor(...args) { super(...(args.length ? args : [time])); }
    static now() { return time; }
  };
  global.setTimeout = (fn, delay = 0) => { const id = ++next; timers.set(id, { fn, due: time + delay, delay }); return id; };
  global.clearTimeout = id => timers.delete(id);
  global.requestAnimationFrame = fn => { const id = ++next; frames.set(id, fn); return id; };
  global.cancelAnimationFrame = id => frames.delete(id);
  if (idle) {
    window.requestIdleCallback = fn => setTimeout(fn, 1);
    window.cancelIdleCallback = id => clearTimeout(id);
  }
  return {
    timers, frames, window, document, motion, viewport,
    nextTimer() {
      const [id, entry] = [...timers].sort((a,b) => a[1].due - b[1].due)[0] ?? [];
      assert.ok(entry, 'Expected a timer'); timers.delete(id); time = entry.due; entry.fn(); return entry;
    },
    advance(milliseconds) { time += milliseconds; },
    frame(time) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(time)); },
    restore() { Object.assign(global, original); },
  };
}
const { christmasConfig, isChristmasActive } = load('lib/christmas-config.ts');
const Gate = load('components/christmas/ChristmasGate.tsx').default;
const Snow = load('components/christmas/SnowfallCanvas.tsx').default;
const Santa = load('components/christmas/FlyingSanta.tsx').default;
const Experience = load('components/christmas/ChristmasExperience.tsx').default;
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('PASS ' + name); }
async function inEnvironment(options, fn) { const env = environment(options); try { await fn(env); } finally { env.restore(); } }
(async () => {
  await test('inclusive Colombo season boundaries, across host timezones and years', () => {
    const before = process.env.TZ;
    try {
      for (const timezone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
        process.env.TZ = timezone;
        for (const [date, expected] of [
          ['2026-11-30T18:29:59.999Z', false], ['2026-11-30T18:30:00Z', true],
          ['2026-12-26T18:29:59.999Z', true], ['2026-12-26T18:30:00Z', false],
          ['2027-01-01T00:00:00Z', false], ['2027-12-01T00:00:00Z', true],
        ]) assert.equal(isChristmasActive(christmasConfig, new Date(date)), expected, timezone + ': ' + date);
      }
    } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
    assert.equal(isChristmasActive({ ...christmasConfig, enabled: false, automaticSeason: false }), false);
    assert.equal(isChristmasActive({ ...christmasConfig, automaticSeason: false }, new Date('2026-06-01')), true);
    assert.equal(isChristmasActive({ ...christmasConfig, snowfallEnabled: false, santaEnabled: false, festiveGlowEnabled: false }), false);
  });
  await test('disabled and off-season server integration returns no client boundary', async () => {
    await inEnvironment({ now: '2026-07-01T00:00:00Z' }, env => {
      assert.equal(Experience(), null); assert.equal(env.timers.size, 0); assert.equal(sceneLoads, 0);
    });
    await inEnvironment({}, env => {
      const enabled = christmasConfig.enabled;
      try { christmasConfig.enabled = false; assert.equal(Experience(), null); } finally { christmasConfig.enabled = enabled; }
      assert.equal(env.window.count(), 0); assert.equal(env.document.count(), 0);
    });
  });
  await test('hydration starts empty, defers assets, and cleans all gate resources on unmount', () => inEnvironment({}, async env => {
    const before = sceneLoads;
    const gate = mount(Gate, { config: christmasConfig });
    assert.equal(gate.output, null); assert.equal(sceneLoads, before);
    env.nextTimer(); await settle();
    assert.equal(sceneLoads, before + 1); assert.equal(gate.render().type, Scene);
    gate.unmount(); assert.equal(env.timers.size, 0); assert.equal(env.document.count(), 0); assert.equal(env.motion.count(), 0);
  }));
  await test('reduced motion and initially hidden tabs never import animation assets', async () => {
    for (const reduced of [false, true]) await inEnvironment({ reduced }, async env => {
      if (!reduced) env.document.visibilityState = 'hidden';
      const before = sceneLoads, gate = mount(Gate, { config: christmasConfig });
      await settle(); assert.equal(gate.render(), null); assert.equal(sceneLoads, before); assert.equal(env.timers.size, 0);
      gate.unmount(); assert.equal(env.motion.count(), 0); assert.equal(env.document.count(), 0);
    });
  });
  await test('visibility/reduced-motion changes remove the scene and cancel pending work', () => inEnvironment({}, async env => {
    const gate = mount(Gate, { config: christmasConfig }); env.nextTimer(); await settle();
    assert.ok(gate.render());
    env.document.visibilityState = 'hidden'; env.document.emit('visibilitychange');
    assert.equal(gate.render(), null); assert.equal(env.timers.size, 0);
    env.document.visibilityState = 'visible'; env.document.emit('visibilitychange'); env.nextTimer(); await settle(); assert.ok(gate.render());
    env.motion.matches = true; env.motion.emit('change'); assert.equal(gate.render(), null); assert.equal(env.timers.size, 0);
    gate.unmount();
  }));
  await test('season end removes the scene, timers, and listeners at Colombo midnight', () => inEnvironment({ now: '2026-12-26T18:29:30Z' }, async env => {
    const gate = mount(Gate, { config: christmasConfig }); env.nextTimer(); await settle(); assert.ok(gate.render());
    env.nextTimer(); assert.equal(gate.render(), null); assert.equal(env.timers.size, 0); assert.equal(env.document.count(), 0); assert.equal(env.motion.count(), 0);
    gate.unmount();
  }));
  await test('disabling a mounted gate clears timers/listeners and restores an empty result', () => inEnvironment({}, async env => {
    const gate = mount(Gate, { config: christmasConfig }); env.nextTimer(); await settle(); assert.ok(gate.render());
    gate.render({ config: { ...christmasConfig, enabled: false } }); gate.flush();
    assert.equal(gate.render(), null); assert.equal(env.timers.size, 0); assert.equal(env.motion.count(), 0); assert.equal(env.document.count(), 0);
    gate.unmount();
  }));
  await test('idle fallback and stale imports are cancelled if the route unmounts', () => inEnvironment({ idle: false }, async env => {
    const before = sceneLoads;
    const gate = mount(Gate, { config: christmasConfig }); gate.unmount();
    assert.equal(env.timers.size, 0); await settle(); assert.equal(sceneLoads, before);
    const pending = mount(Gate, { config: christmasConfig }); env.nextTimer(); pending.unmount(); await settle();
    assert.equal(pending.render(), null); assert.equal(env.timers.size, 0); pending.unmount();
  }));
  await test('canvas caps resolution and particles, responds to resize, and frees its frame/buffer', () => inEnvironment({}, env => {
    let arcs = 0;
    const context = { setTransform(){}, clearRect(){}, beginPath(){}, arc(){arcs++;}, fill(){} };
    const canvas = { getContext: () => context, width: 0, height: 0 };
    const snow = mount(Snow, {}, canvas);
    assert.equal(canvas.width, 2160); assert.equal(env.frames.size, 1);
    env.frame(100); assert.ok(arcs <= 84 * 3); const first = arcs;
    env.frame(110); assert.equal(arcs, first, 'High refresh rates must not redraw every frame');
    env.window.innerWidth = 390; env.window.innerHeight = 844; env.window.emit('resize'); arcs = 0; env.frame(150);
    assert.equal(canvas.width, 488); assert.ok(arcs <= 26 * 3);
    snow.unmount(); assert.equal(env.frames.size, 0); assert.equal(env.window.count(), 0); assert.equal(canvas.width, 0);
  }));
  await test('Santa starts at 3s in normal mode, flies for 8s, and starts again at 18s', () => inEnvironment({}, env => {
    const flights = [], attributes = new Set();
    const element = { dataset: {}, style: {}, setAttribute: name => attributes.add(name), removeAttribute: name => attributes.delete(name),
      animate: (keyframes, options) => { const animation = { keyframes, options, cancel(){this.cancelled=true;} }; flights.push(animation); return animation; } };
    const santa = mount(Santa, {}, element);
    const delay = [...env.timers.values()][0].delay; assert.equal(delay,3000); assert.equal(flights.length, 0);
    const pendingTimer = [...env.timers.keys()][0];
    env.window.emit('resize'); env.window.emit('resize'); env.viewport.emit('change');
    assert.deepEqual([...env.timers.keys()],[pendingTimer], 'Ordinary resizes must preserve the existing countdown');
    env.nextTimer(); const firstStart=Date.now(); assert.equal(flights.length, 1); assert.equal(env.timers.size, 1); assert.ok(attributes.has('data-flying'));
    assert.equal(flights[0].options.duration,8000);
    assert.ok(flights[0].keyframes.every(frame => typeof frame.transform === 'string'));
    assert.ok(flights[0].keyframes[1].opacity > 0);
    const svg = renderToStaticMarkup(santa.output);
    assert.ok(svg.includes('viewBox="0 0 480 128"'));
    assert.ok(svg.includes('translate(231 15)') && svg.includes('translate(353 3)'), 'Santa artwork must include both reindeer');
    assert.ok(parseFloat(element.style.top) + parseFloat(element.style.height) <= 114, 'Flight must stay above the hero headline');
    const direction = element.dataset.direction; env.advance(8000); flights[0].onfinish(); assert.equal(attributes.has('data-flying'), false); assert.equal(env.timers.size, 1);
    env.nextTimer(); assert.equal(Date.now()-firstStart,15000); assert.equal(flights.length, 2); assert.notEqual(element.dataset.direction, direction);
    santa.unmount(); assert.equal(env.timers.size, 0); assert.equal(env.window.count(), 0); assert.equal(env.viewport.count(), 0); assert.equal(flights[1].cancelled, true);
  }));
  await test('Santa starts on mobile and short screens and finds a fallback around cramped hero content', async () => {
    for (const options of [{width:390}, {height:320}]) await inEnvironment(options, env => {
      let count=0;
      const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){count++;return{cancel(){}};}};
      const santa = mount(Santa, {}, element);
      assert.equal([...env.timers.values()][0].delay,3000);env.nextTimer();assert.equal(count,1);
      santa.unmount();assert.equal(env.timers.size,0);assert.equal(element.events.count(),0);
    });
    await inEnvironment({}, env => {
      env.document.querySelector = selector => ({ getBoundingClientRect: () => selector === 'header' ? {top:20,bottom:95} : {top:115,bottom:250} });
      let count=0;
      const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){count++;return{cancel(){}};}};
      const santa = mount(Santa, {}, element);
      env.nextTimer(); assert.equal(count,1); assert.ok(parseFloat(element.style.top)>=0);
      assert.equal(env.timers.size, 1); santa.unmount(); assert.equal(env.timers.size, 0);
    });
  });
  await test('development test mode starts after 3s and repeats every 15s without overlap', async () => {
    const original = process.env.NODE_ENV; process.env.NODE_ENV = 'development';
    try {
      assert.equal(christmasConfig.santaTestMode,false);
      await inEnvironment({}, env => {
        const flights=[];
        const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(keyframes,options){const animation={options,cancel(){this.cancelled=true;}};flights.push(animation);return animation;}};
        const santa=mount(Santa,{testMode:true},element);
        assert.equal([...env.timers.values()][0].delay,3000);
        env.nextTimer(); const firstStart=Date.now();
        assert.equal(flights.length,1); assert.equal(env.timers.size,1);
        env.advance(flights[0].options.duration); flights[0].onfinish();
        assert.equal([...env.timers.values()][0].due-Date.now(),15000-flights[0].options.duration);
        env.nextTimer(); assert.equal(Date.now()-firstStart,15000); assert.equal(flights.length,2);
        santa.unmount(); assert.equal(env.timers.size,0); assert.equal(flights[1].cancelled,true);
      });
      assert.equal(isChristmasActive({...christmasConfig,santaTestMode:true,enabled:false}),false);
      assert.equal(isChristmasActive({...christmasConfig,santaTestMode:true},new Date('2026-07-01T00:00:00Z')),false);
    } finally {if(original===undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV=original;}
  });
  await test('production uses the same 3s/15s schedule regardless of the diagnostics flag', async () => {
    const original=process.env.NODE_ENV; process.env.NODE_ENV='production';
    try {
      for(const testMode of [false,true]) await inEnvironment({}, env => {
        const flights=[];
        const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(keyframes,options){const flight={options,cancel(){this.cancelled=true;}};flights.push(flight);return flight;}};
        const santa=mount(Santa,{testMode},element);
        assert.equal([...env.timers.values()][0].delay,3000);
        assert.equal(santa.output.props['data-santa-test-mode'],undefined);
        env.nextTimer();const first=Date.now();
        // Even with a missing animation finish event, the next timer still fires
        // and cancels the old animation before starting another.
        env.nextTimer();assert.equal(Date.now()-first,15000);assert.equal(flights.length,2);
        assert.equal(flights[0].cancelled,true);assert.equal(flights[1].options.duration,8000);
        santa.unmount();assert.equal(env.timers.size,0);
      });
    } finally {if(original===undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV=original;}
  });
  await test('short desktop viewports and headings above the flight band no longer hide Santa', async () => {
    await inEnvironment({height:478}, env => {
      let flightCount=0;
      env.document.querySelector=selector=>({getBoundingClientRect:()=>selector==='header'?{top:20,bottom:68}:{top:10,bottom:60}});
      const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){flightCount++;return{cancel(){}};}};
      const santa=mount(Santa,{},element);env.nextTimer();assert.equal(flightCount,1);
      assert.equal(element.style.top,'72px');
      santa.unmount();assert.equal(env.timers.size,0);
    });
    const css=fs.readFileSync(path.join(__dirname,'Christmas.module.css'),'utf8');
    assert.ok(!/\.flight[^}]*display:\s*none/.test(css), 'Santa must not be hidden by viewport CSS');
  });
  await test('1536 × 960 development preview visibly enters after 3s with no viewport suppression', async () => {
    const original=process.env.NODE_ENV; process.env.NODE_ENV='development';
    try {
      await inEnvironment({width:1536,height:960},env=>{
        env.document.querySelector=selector=>({getBoundingClientRect:()=>selector==='header'?{top:20,bottom:68}:{top:118,bottom:268}});
        const attributes=new Set(), flights=[];
        const element={dataset:{},style:{},setAttribute:name=>attributes.add(name),removeAttribute:name=>attributes.delete(name),animate(keyframes,options){const flight={keyframes,options,cancel(){}};flights.push(flight);return flight;}};
        const santa=mount(Santa,{testMode:true},element);
        assert.equal([...env.timers.values()][0].delay,3000);
        env.nextTimer(); assert.equal(flights.length,1); assert.equal(attributes.has('data-flying'),true);
        assert.equal(element.style.top,'72px'); assert.equal(element.style.height,'42px');
        assert.equal(santa.output.props['data-santa-test-mode'],'true');
        assert.ok(flights[0].keyframes[1].opacity>0);
        assert.ok(parseFloat(flights[0].keyframes[0].transform.slice(12))<0);
        assert.ok(parseFloat(flights[0].keyframes[3].transform.slice(12))>1536);
        assert.equal([...env.timers.values()][0].delay,15000);
        santa.unmount(); assert.equal(env.timers.size,0);
      });
    } finally {if(original===undefined) delete process.env.NODE_ENV;else process.env.NODE_ENV=original;}
  });
  await test('responsive flight lanes fit practical mobile, tablet, desktop, and landscape viewports',()=>{
    const lane=load('components/christmas/FlyingSanta.tsx').santaFlightLane;
    for(const [width,height] of [[240,320],[320,568],[360,800],[375,667],[390,844],[412,915],[430,932],[568,320],[844,390],[768,1024],[1024,768],[1536,960],[1920,1080]]) {
      const header={top:Math.min(20,height*.04),bottom:Math.min(20,height*.04)+44};
      const heading={top:header.bottom+30,bottom:header.bottom+30+Math.min(160,height*.2)};
      const result=lane({width,height},[header,heading]);
      assert.ok(result.height>0 && result.width>0 && result.width<=width*.55);
      assert.ok(result.top>=0 && result.top+result.height<=height,`${width}x${height} must stay visible`);
      for(const obstacle of [header,heading]) assert.ok(result.top+result.height<=obstacle.top || result.top>=obstacle.bottom,`${width}x${height} must avoid content`);
    }
    const fallback=lane({width:390,height:300},[{top:0,bottom:300}]);
    assert.ok(fallback.height>0 && fallback.top+fallback.height<=300,'Even an occupied screen must receive an edge fallback');
    const source=fs.readFileSync(path.join(__dirname,'FlyingSanta.tsx'),'utf8');
    assert.ok(!/min-width|min-height|max-width|max-height/.test(source),'No device-size visibility gates');
  });
  await test('active resizes and scrolling preserve the flight, its deadline, and content clearance',()=>inEnvironment({},env=>{
    let count=0,cancelled=false,overlap=false;
    env.document.querySelector=selector=>({getBoundingClientRect:()=>selector==='header'?{top:20,bottom:68}:overlap?{top:80,bottom:220}:{top:118,bottom:260}});
    const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){count++;return{cancel(){cancelled=true;}};}};
    const santa=mount(Santa,{},element);env.nextTimer();
    const pending=[...env.timers.keys()][0];
    env.window.innerWidth=1536;env.window.emit('resize');env.window.emit('resize');
    assert.equal(env.frames.size,1);env.frame(50);
    assert.equal(count,1);assert.equal(cancelled,false);assert.deepEqual([...env.timers.keys()],[pending]);
    overlap=true;env.window.emit('scroll');env.window.emit('scroll');assert.equal(env.frames.size,1);env.frame(100);
    assert.ok(parseFloat(element.style.top)>=0);assert.equal(cancelled,false);assert.deepEqual([...env.timers.keys()],[pending]);
    santa.unmount();assert.equal(env.frames.size,0);assert.equal(env.timers.size,0);assert.equal(env.window.count(),0);
  }));
  await test('Santa pauses while hidden/reduced-motion and resumes once without catching up',()=>inEnvironment({},env=>{
    let count=0;
    const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){count++;return{cancel(){}};}};
    const santa=mount(Santa,{},element);env.nextTimer();assert.equal(count,1);
    env.document.visibilityState='hidden';env.document.emit('visibilitychange');assert.equal(env.timers.size,0);
    env.advance(90000);env.document.visibilityState='visible';env.document.emit('visibilitychange');
    assert.equal(env.timers.size,1);assert.equal([...env.timers.values()][0].delay,3000);
    env.nextTimer();assert.equal(count,2);
    env.motion.matches=true;env.motion.emit('change');assert.equal(env.timers.size,0);
    env.motion.matches=false;env.motion.emit('change');assert.equal(env.timers.size,1);
    santa.unmount();assert.equal(env.timers.size,0);assert.equal(env.document.count(),0);assert.equal(env.motion.count(),0);
  }));
  await test('visual viewport browser-bar/orientation changes preserve progress and the 15s deadline',()=>inEnvironment({width:390,height:844},env=>{
    const visual=Object.assign(new Events(),{width:390,height:700,offsetTop:12,offsetLeft:5});
    env.window.visualViewport=visual;
    let count=0,updates=0,cancelled=false;
    const current={currentTime:2500,effect:{setKeyframes(frames){updates++;assert.equal(frames.length,4);}},cancel(){cancelled=true;}};
    const element={dataset:{},style:{},setAttribute(){},removeAttribute(){},animate(){count++;return current;}};
    const santa=mount(Santa,{},element);env.nextTimer();
    assert.equal(element.style.left,'5px');
    const pending=[...env.timers.keys()][0];
    visual.width=700;visual.height=300;visual.offsetTop=24;
    visual.emit('resize');visual.emit('scroll');env.window.emit('orientationchange');
    assert.equal(env.frames.size,1);env.frame(100);
    assert.equal(updates,1);assert.equal(current.currentTime,2500);assert.equal(cancelled,false);assert.equal(count,1);
    assert.deepEqual([...env.timers.keys()],[pending]);
    assert.ok(parseFloat(element.style.top)>=24 && parseFloat(element.style.top)+parseFloat(element.style.height)<=324);
    santa.unmount();assert.equal(visual.count(),0);assert.equal(element.events.count(),0);assert.equal(env.frames.size,0);assert.equal(env.timers.size,0);
  }));
  await test('older browsers without Web Animations use CSS flights with identical timing and cleanup',()=>inEnvironment({width:320,height:568},env=>{
    const attributes=new Set();
    const element={dataset:{},style:{},setAttribute:name=>attributes.add(name),removeAttribute:name=>attributes.delete(name)};
    const santa=mount(Santa,{},element);env.nextTimer();
    assert.ok(attributes.has('data-flying') && attributes.has('data-css-flight'));
    assert.ok(parseFloat(element.style['--santa-from'])<0 && parseFloat(element.style['--santa-to'])>320);
    const firstStart=Date.now();env.advance(8000);element.events.emit('animationend',{target:element});
    assert.equal(attributes.has('data-flying'),false);assert.equal(env.timers.size,1);
    env.nextTimer();assert.equal(Date.now()-firstStart,15000);assert.ok(attributes.has('data-css-flight'));
    santa.unmount();assert.equal(element.events.count(),0);assert.equal(env.timers.size,0);
    const css=fs.readFileSync(path.join(__dirname,'Christmas.module.css'),'utf8');
    assert.match(css,/\[data-css-flight\].*christmas-cross 8s/);
  }));
  await test('homepage is the only integration and all original homepage/SEO markup is preserved', () => {
    const filename = 'app/(marketing)/page.tsx';
    const source = fs.readFileSync(path.join(root, filename), 'utf8');
    const original = execFileSync('git', ['show', 'HEAD:' + filename], {cwd:root,encoding:'utf8'});
    const withoutChristmas = text => text.replace("import ChristmasExperience from '@/components/christmas/ChristmasExperience';\n",'').replace('\n      <ChristmasExperience />','');
    assert.equal(withoutChristmas(source),withoutChristmas(original));
    function walk(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(item => item.isDirectory() ? walk(path.join(dir,item.name)) : [path.join(dir,item.name)]); }
    const integrations = walk(path.join(root,'app')).filter(file => /\.tsx?$/.test(file) && /ChristmasExperience/.test(fs.readFileSync(file,'utf8')));
    assert.deepEqual(integrations,[path.join(root,filename)]);
    const css=fs.readFileSync(path.join(__dirname,'Christmas.module.css'),'utf8');
    assert.match(css,/pointer-events: none/); assert.match(css,/position: fixed/); assert.match(css,/overflow: clip/); assert.match(css,/prefers-reduced-motion/);
    for(const file of ['app/sitemap.ts','app/robots.ts','lib/seo.ts']) assert.equal(fs.readFileSync(path.join(root,file),'utf8'),execFileSync('git',['show','HEAD:'+file],{cwd:root,encoding:'utf8'}));
  });
  console.log(`\n${passed} Christmas lifecycle tests passed. Browser paint/performance is checked separately.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
