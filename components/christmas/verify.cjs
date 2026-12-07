// Run: node components/christmas/verify.cjs
// Tests real component effects with controlled clocks/DOM boundaries, no network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const cache = new Map();
let current;
let sceneLoads = 0;
const Scene = () => null;
const react = {
  ...React,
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
    assert.equal(isChristmasActive({ ...christmasConfig, snowfallEnabled: false, festiveGlowEnabled: false }), false);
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
  await test('homepage is the only integration and decorative safeguards remain intact', () => {
    const filename = 'app/(marketing)/page.tsx';
    function walk(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(item => item.isDirectory() ? walk(path.join(dir,item.name)) : [path.join(dir,item.name)]); }
    const integrations = walk(path.join(root,'app')).filter(file => /\.tsx?$/.test(file) && /ChristmasExperience/.test(fs.readFileSync(file,'utf8')));
    assert.deepEqual(integrations,[path.join(root,filename)]);
    const css=fs.readFileSync(path.join(__dirname,'Christmas.module.css'),'utf8');
    assert.match(css,/pointer-events: none/); assert.match(css,/position: fixed/); assert.match(css,/overflow: clip/); assert.match(css,/prefers-reduced-motion/);
    for(const file of ['app/sitemap.ts','app/robots.ts','lib/seo.ts']) assert.equal(fs.readFileSync(path.join(root,file),'utf8'),execFileSync('git',['show','HEAD:'+file],{cwd:root,encoding:'utf8'}));
  });
  console.log(`\n${passed} Christmas lifecycle tests passed. Browser paint/performance is checked separately.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
