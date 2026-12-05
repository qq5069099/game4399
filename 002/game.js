/* =====================================================================
   冲天小火箭 · Rocket Leap
   ---------------------------------------------------------------------
   纵向跳跃跑酷 / 纯前端 / 零外部依赖
   逻辑分辨率 1280×720，全部美术用 Canvas 程序化绘制，声音用 WebAudio 合成
   配套：ads 激励视频（复活）、星尘货币 + 机库涂装、localStorage 存档
   ===================================================================== */
(function () {
'use strict';

/* =====================================================================
   §0  工具
   ===================================================================== */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[(Math.random() * a.length) | 0];
const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
const easeOut = t => 1 - Math.pow(1 - t, 3);

const rgbCache = new Map();
function rgbOf(hex) {
  let r = rgbCache.get(hex);
  if (r) return r;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  r = ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  rgbCache.set(hex, r);
  return r;
}
const C = (hex, a) => 'rgba(' + rgbOf(hex) + ',' + a + ')';

function store(k, v) {
  try {
    if (v === undefined) { const s = localStorage.getItem('rocket_' + k); return s === null ? null : JSON.parse(s); }
    localStorage.setItem('rocket_' + k, JSON.stringify(v));
  } catch (e) { return null; }
}

const glowCache = new Map();
function glow(hex, soft) {
  const key = hex + (soft ? 's' : '');
  if (glowCache.has(key)) return glowCache.get(key);
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (soft) {
    gr.addColorStop(0, C(hex, .5));
    gr.addColorStop(.5, C(hex, .18));
    gr.addColorStop(1, C(hex, 0));
  } else {
    gr.addColorStop(0, C(hex, 1));
    gr.addColorStop(.25, C(hex, .7));
    gr.addColorStop(.55, C(hex, .24));
    gr.addColorStop(1, C(hex, 0));
  }
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  glowCache.set(key, cv);
  return cv;
}

const $ = id => document.getElementById(id);

/* =====================================================================
   §1  数据
   ===================================================================== */
const SKINS = [
  { id: 'classic', name: '原味火箭', price: 0, body: '#ff6b4a', body2: '#ffd166', flame: '#ffb347', fin: '#e24e2e' },
  { id: 'mint', name: '薄荷号', price: 80, body: '#4fe0a0', body2: '#c8ffe4', flame: '#7dffc0', fin: '#22a874' },
  { id: 'violet', name: '紫电', price: 200, body: '#a888ff', body2: '#e6dbff', flame: '#c9a8ff', fin: '#7a5cd8' },
  { id: 'ocean', name: '深海', price: 400, body: '#4aa8ff', body2: '#bfe4ff', flame: '#7fd0ff', fin: '#2b6fc4' },
  { id: 'gold', name: '黄金圣衣', price: 700, body: '#ffc94d', body2: '#fff3c4', flame: '#ffe08a', fin: '#d99a12' },
  { id: 'void', name: '虚空', price: 1200, body: '#ff4ad0', body2: '#ffd0f4', flame: '#ff8ae0', fin: '#c41a9c' }
];
const SKIN_MAP = {};
SKINS.forEach(s => { SKIN_MAP[s.id] = s; });

const PX_PER_M = 12;       // 12 像素 = 1 米
const GRAV = 2600;
const MOVE_SPEED = 640;
const JUMP_V = 1250;
const SUPER_V = 1720;
const MAX_FALL = 1900;

/* 高度区域（用于进入提示与分层感） */
const ZONES = [
  { m: 0, name: '低空云海' },
  { m: 300, name: '暮色高塔' },
  { m: 700, name: '星夜长空' },
  { m: 1200, name: '极光之巅' },
  { m: 1800, name: '深邃宇宙' },
  { m: 2600, name: '未知边界' }
];
function zoneIndexAt(m) {
  for (let i = ZONES.length - 1; i >= 0; i--) if (m >= ZONES[i].m) return i;
  return 0;
}

/* 成就：单局 / 累计目标，奖励一次性星尘 */
const ACHIEVEMENTS = [
  { id: 'first', name: '初次起飞', icon: '起', desc: '完成第一局', target: 1, reward: 20, stat: s => s.runs, unit: '局' },
  { id: 'h300', name: '云端漫步', icon: '云', desc: '单局高度达到 300 米', target: 300, reward: 50, stat: s => s.runHeight, unit: 'm' },
  { id: 'h800', name: '星夜旅人', icon: '星', desc: '单局高度达到 800 米', target: 800, reward: 120, stat: s => s.runHeight, unit: 'm' },
  { id: 'h1500', name: '冲出宇宙', icon: '宇', desc: '单局高度达到 1500 米', target: 1500, reward: 300, stat: s => s.runHeight, unit: 'm' },
  { id: 'gems30', name: '晶片猎人', icon: '晶', desc: '单局收集 30 枚晶片', target: 30, reward: 80, stat: s => s.runGems, unit: '枚' },
  { id: 'storms10', name: '破云者', icon: '雷', desc: '单局撞碎 10 个雷暴', target: 10, reward: 80, stat: s => s.runStorms, unit: '个' },
  { id: 'perfect10', name: '完美主义', icon: '完', desc: '单局 10 次完美落点', target: 10, reward: 60, stat: s => s.runPerfect, unit: '次' },
  { id: 'skins3', name: '机库收藏家', icon: '涂', desc: '解锁 3 款涂装', target: 3, reward: 100, stat: s => s.skins, unit: '款' },
  { id: 'runs10', name: '坚持不懈', icon: '坚', desc: '累计完成 10 局', target: 10, reward: 60, stat: s => s.runs, unit: '局' }
];
const ACH_MAP = {};
ACHIEVEMENTS.forEach(a => { ACH_MAP[a.id] = a; });

/* =====================================================================
   §2  音频（WebAudio 实时合成）
   ===================================================================== */
const AudioSys = {
  ctx: null, master: null, mus: null, sfx: null,
  ready: false, muted: false, vol: 0.6,
  _step: 0, _next: 0, _timer: null, BPM: 120, intensity: 1,
  _last: {},

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.master.connect(c.destination);
    this.mus = c.createGain(); this.mus.gain.value = 0.22; this.mus.connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.7; this.sfx.connect(this.master);

    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.ready = true;
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.02);
  },

  startMusic() {
    if (!this.ready || this._timer) return;
    this._step = 0;
    this._next = this.ctx.currentTime + 0.08;
    this._timer = setInterval(() => this._tick(), 25);
  },
  stopMusic() { if (this._timer) { clearInterval(this._timer); this._timer = null; } },
  _tick() {
    if (!this.ctx) return;
    const horizon = this.ctx.currentTime + 0.16;
    let guard = 0;
    while (this._next < horizon && guard++ < 24) {
      this._playStep(this._step, this._next);
      this._next += (60 / this.BPM) / 4;
      this._step = (this._step + 1) % 64;
    }
  },
  _playStep(step, t) {
    // C - G - Am - F
    const chords = [
      { root: 130.81, notes: [261.63, 329.63, 392.00, 523.25] },
      { root: 98.00, notes: [196.00, 246.94, 293.66, 392.00] },
      { root: 110.00, notes: [220.00, 261.63, 329.63, 440.00] },
      { root: 87.31, notes: [174.61, 220.00, 261.63, 349.23] }
    ];
    const bar = (step / 16) | 0;
    const ch = chords[bar % 4];
    const s = step % 16;
    const I = this.intensity;

    if (s === 0) {
      for (let i = 0; i < 3; i++) this._mTone(ch.notes[i] * 0.5, 'triangle', t, 2.2, 0.05, 900);
    }
    if (s === 0 || s === 6 || s === 10) {
      this._mTone(ch.root, 'sawtooth', t, 0.22, 0.10 + I * 0.03, 620);
    }
    if (s % 2 === 0) {
      const idx = (s * 3 + bar) % 4;
      this._mTone(ch.notes[idx] * 2, 'square', t, 0.13, 0.028, 2600);
    }
    if (I >= 1) {
      if (s === 0 || s === 8) this._kick(t, 0.26);
      if (s === 4 || s === 12) this._snare(t, 0.11);
      if (s % 4 === 2) this._hat(t, 0.035);
    }
  },
  _mTone(freq, type, t, dur, vol, cut) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.mus);
    o.start(t); o.stop(t + dur + 0.05);
  },
  _kick(t, v) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.22);
  },
  _snare(t, v) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t); s.stop(t + 0.15);
  },
  _hat(t, v) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'highpass'; f.frequency.value = 7200;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t, Math.random() * 0.5); s.stop(t + 0.05);
  },

  _t(o) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const freq = o.freq || 440, dur = o.dur || 0.2, vol = o.vol || 0.2;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (o.atk || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.cut) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(o.cut, t); f.Q.value = 1;
      osc.connect(f); node = f;
    }
    node.connect(g); g.connect(this.sfx);
    osc.start(t); osc.stop(t + dur + 0.03);
  },
  _n(o) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const dur = o.dur || 0.25, vol = o.vol || 0.15;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = o.ftype || 'bandpass';
    f.frequency.setValueAtTime(o.freq || 1200, t);
    f.Q.value = o.q || 1;
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random() * 0.7); s.stop(t + dur + 0.03);
  },
  _th(name, ms) {
    const now = performance.now();
    if (this._last[name] && now - this._last[name] < ms) return false;
    this._last[name] = now; return true;
  },

  sJump(combo) {
    if (!this._th('j', 55)) return;
    const f = 420 + Math.min(combo || 0, 10) * 14;
    this._t({ freq: f, slide: 2.1, dur: 0.14, vol: 0.07, type: 'triangle' });
  },
  sPerfect() {
    if (!this._th('pf', 70)) return;
    this._t({ freq: 1320, dur: .07, vol: .045, type: 'sine' });
    this._t({ freq: 1760, dur: .10, vol: .032, type: 'sine', atk: .03 });
  },
  sCombo() {
    [784, 988, 1175, 1568].forEach((f, i) => this._t({ freq: f, dur: .16, vol: .06, type: 'square', cut: 5200, atk: .02 + i * .04 }));
  },
  sMilestone() {
    [523, 659, 784, 1046].forEach((f, i) => this._t({ freq: f, dur: .22, vol: .05, type: 'triangle', atk: .02 + i * .06 }));
  },
  sAch() {
    [659, 784, 988, 1319].forEach((f, i) => this._t({ freq: f, dur: .24, vol: .06, type: 'triangle', atk: .02 + i * .07 }));
  },
  sZone() {
    [392, 523, 659].forEach((f, i) => this._t({ freq: f, dur: .30, vol: .04, type: 'sine', atk: .02 + i * .08 }));
  },
  sRecord() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this._t({ freq: f, dur: .20, vol: .06, type: 'triangle', atk: .02 + i * .08 }));
  },
  sSuper() { this._t({ freq: 300, slide: 3.4, dur: 0.30, vol: 0.10, type: 'sawtooth', cut: 3000 }); },
  sGem() {
    if (!this._th('g', 45)) return;
    this._t({ freq: 1560, dur: 0.06, vol: 0.05, type: 'square', cut: 5200 });
    this._t({ freq: 2340, dur: 0.07, vol: 0.035, type: 'square', cut: 6400, atk: 0.03 });
  },
  sDash() {
    this._n({ freq: 600, freqTo: 3000, dur: 0.30, vol: 0.10, ftype: 'bandpass', q: 1.4 });
    this._t({ freq: 200, slide: 3.2, dur: 0.34, vol: 0.10, type: 'sawtooth', cut: 3400 });
  },
  sHit() {
    this._n({ freq: 900, freqTo: 120, dur: 0.34, vol: 0.18, ftype: 'lowpass' });
    this._t({ freq: 120, slide: 0.4, dur: 0.30, vol: 0.14, type: 'sine' });
  },
  sShield() {
    [523, 659, 784].forEach((f, i) => {
      this._t({ freq: f, dur: 0.12, vol: 0.06, type: 'triangle', atk: 0.02 + i * 0.05 });
    });
  },
  sDie() {
    this._t({ freq: 400, slide: 0.25, dur: 0.7, vol: 0.13, type: 'sawtooth', cut: 1200 });
    this._n({ freq: 800, freqTo: 60, dur: 0.8, vol: 0.14, ftype: 'lowpass' });
  },
  sClick() { this._t({ freq: 880, slide: 1.3, dur: 0.05, vol: 0.045, type: 'square', cut: 4000 }); },
  sBuy() {
    [523, 784, 1046].forEach((f, i) => this._t({ freq: f, dur: 0.14, vol: 0.06, type: 'square', cut: 4200, atk: 0.02 + i * 0.06 }));
  },
  sBreak() {
    this._n({ freq: 2200, freqTo: 400, dur: 0.22, vol: 0.12, ftype: 'highpass' });
  }
};

/* =====================================================================
   §3  4399 激励视频广告（与 001 同一套兼容层）
   ===================================================================== */
const Ads = {
  sdk: null, v2: null, _ad: null, _busy: false, remain: -1, loading: false,

  is4399() {
    const h = (location.hostname || '').toLowerCase();
    return /(^|\.)[a-z0-9-]*4399[a-z0-9-]*\.(com|cn)$/i.test(h);
  },
  init() {
    if (this.sdk) return;
    if (window.h5api && typeof window.h5api.playAd === 'function') { this.sdk = 'h5api'; return; }
    const cands = ['sdkInstance', 'miniGameSdk', 'mgSdk', 'gameSdk', 'm4399Sdk', 'M4399'];
    for (let i = 0; i < cands.length; i++) {
      const o = window[cands[i]];
      if (o && typeof o.createRewardedVideoAd === 'function') { this.v2 = o; this.sdk = 'v2'; return; }
    }
    if (window.NeonAds && typeof window.NeonAds.play === 'function') { this.sdk = 'custom'; return; }
    if (this.is4399()) { this.loadLegacy(); return; }
    this.sdk = 'demo';
  },
  loadLegacy() {
    if (this.loading) return;
    this.loading = true;
    const urls = [
      'https://h.api.4399.com/h5mini-2.0/h5api-interface.php',
      'http://h.api.4399.com/h5mini-2.0/h5api-interface.php'
    ];
    let i = 0;
    const fail = () => { this.loading = false; this.sdk = 'none'; refreshAdBtn(); };
    const next = () => {
      if (i >= urls.length) { fail(); return; }
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = () => {
        this.loading = false;
        this.sdk = (window.h5api && typeof window.h5api.playAd === 'function') ? 'h5api' : 'none';
        refreshAdBtn();
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
    setTimeout(() => { if (!this.sdk) fail(); }, 6000);
  },
  canPlay(cb) {
    this.init();
    if (this.sdk === 'demo') { cb(true); return; }
    if (this.sdk === 'h5api') {
      let done = false;
      const fin = ok => { if (done) return; done = true; clearTimeout(t); cb(ok); };
      const t = setTimeout(() => fin(false), 4000);
      try {
        window.h5api.canPlayAd(d => {
          this.remain = d && d.remain != null ? d.remain : -1;
          fin(!!(d && (d.canPlayAd || (d.remain | 0) > 0)));
        });
      } catch (e) { fin(false); }
      return;
    }
    if (this.sdk === 'v2' || this.sdk === 'custom') { cb(true); return; }
    cb(false);
  },
  play(cb) {
    this.init();
    if (this._busy) { cb(false); return; }
    this._busy = true;
    const done = ok => { this._busy = false; if (cb) cb(ok); };

    if (this.sdk === 'demo') { setTimeout(() => done(true), 1400); return; }

    if (this.sdk === 'h5api') {
      let settled = false;
      const fin = ok => { if (settled) return; settled = true; clearTimeout(t); done(ok); };
      const t = setTimeout(() => fin(false), 180000);
      try {
        window.h5api.playAd(o => {
          const c = o && o.code;
          if (c === 10001) fin(true);
          else if (c === 10010 || (c && c !== 10000)) fin(false);
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'v2') {
      let settled = false;
      const fin = ok => { if (settled) return; settled = true; clearTimeout(t); done(ok); };
      const t = setTimeout(() => fin(false), 180000);
      try {
        if (!this._ad) {
          this._ad = this.v2.createRewardedVideoAd({
            adPlatform: '4399',
            adPosition: 'rocket_reward',
            onComplete: r => fin(!!(r && r.data && r.data.isCompleted)),
            onError: () => fin(false),
            onClose: () => { if (!settled) setTimeout(() => fin(false), 700); }
          });
        }
        if (!this._ad) { fin(false); return; }
        this._ad.load(r => {
          if (!r || r.code !== 0) { fin(false); return; }
          this._ad.show({ adPosition: 'rocket_reward' }, r2 => { if (!r2 || r2.code !== 0) fin(false); });
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'custom') {
      try { window.NeonAds.play(ok => done(!!ok)); } catch (e) { done(false); }
      return;
    }
    done(false);
  }
};

/* =====================================================================
   §4  存档 / 机库
   ===================================================================== */
const Meta = {
  best: 0, dust: 0, skin: 'classic', owned: { classic: true }, muted: false, tut: false,
  ach: {}, runs: 0,

  load() {
    this.best = Math.max(0, +(store('best') || 0) | 0);
    this.dust = Math.max(0, +(store('dust') || 0) | 0);
    const sk = store('skin');
    if (sk && SKIN_MAP[sk]) this.skin = sk;
    const ow = store('owned');
    if (Array.isArray(ow)) {
      ow.forEach(k => { if (SKIN_MAP[k]) this.owned[k] = true; });
    } else if (ow && typeof ow === 'object') {
      for (const k in ow) if (SKIN_MAP[k]) this.owned[k] = !!ow[k];
    }
    this.owned.classic = true;
    const ac = store('ach');
    if (ac && typeof ac === 'object') {
      for (const k in ac) if (ACH_MAP[k]) this.ach[k] = !!ac[k];
    }
    this.runs = Math.max(0, +(store('runs') || 0) | 0);
    this.muted = !!store('mute');
    this.tut = !!store('tut');
  },
  save() {
    store('best', this.best); store('dust', this.dust); store('skin', this.skin);
    store('owned', this.owned); store('mute', this.muted); store('tut', this.tut);
    store('ach', this.ach); store('runs', this.runs);
  },
  addDust(n) { this.dust = Math.max(0, this.dust + n); this.save(); },
  buy(id) {
    const s = SKIN_MAP[id];
    if (!s || this.owned[id]) return false;
    if (this.dust < s.price) return false;
    this.dust -= s.price;
    this.owned[id] = true;
    this.save();
    return true;
  },
  equip(id) {
    if (!this.owned[id]) return false;
    this.skin = id; this.save(); return true;
  },
  get skinDef() { return SKIN_MAP[this.skin] || SKINS[0]; }
};

/* =====================================================================
   §5  粒子
   ===================================================================== */
const FX = {
  parts: [], rings: [], texts: [],
  clear() { this.parts.length = 0; this.rings.length = 0; this.texts.length = 0; },

  burst(x, y, color, n, spd, life, size) {
    for (let i = 0; i < (n || 8); i++) {
      const a = rand(0, TAU), v = rand((spd || 160) * .25, spd || 160);
      this.parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: rand((life || .5) * .5, life || .5), max: life || .5,
        color, size: rand((size || 3) * .6, size || 3), drag: rand(2.5, 5)
      });
    }
  },
  ring(x, y, color, r0, r1, dur, lw) {
    this.rings.push({ x, y, color, r0, r1, t: 0, dur: dur || .4, lw: lw || 2.5 });
  },
  text(x, y, str, color, size) {
    this.texts.push({ x, y, str, color, size: size || 14, t: 0, dur: .8 });
  },
  shake(mag, time) { G.shakeMag = Math.max(G.shakeMag, mag); G.shakeT = Math.max(G.shakeT, time || .2); },
  update(dt) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) { P.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.vy += 620 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    const R = this.rings;
    for (let i = R.length - 1; i >= 0; i--) { R[i].t += dt; if (R[i].t >= R[i].dur) R.splice(i, 1); }
    const T = this.texts;
    for (let i = T.length - 1; i >= 0; i--) {
      T[i].t += dt; T[i].y -= 46 * dt;
      if (T[i].t >= T[i].dur) T.splice(i, 1);
    }
  },
  draw(ctx, camY) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const k = p.life / p.max;
      ctx.globalAlpha = k;
      const s = p.size * (0.6 + k * 1.6) * 4;
      ctx.drawImage(glow(p.color), p.x - s / 2, p.y - camY - s / 2, s, s);
    }
    for (const r of this.rings) {
      const k = r.t / r.dur;
      ctx.globalAlpha = (1 - k) * .9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lw * (1 - k * .5);
      ctx.beginPath();
      ctx.arc(r.x, r.y - camY, lerp(r.r0, r.r1, easeOut(k)), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = 1 - t.t / t.dur;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.font = '900 ' + t.size + 'px Bahnschrift, Consolas, monospace';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,20,40,.55)';
      ctx.strokeText(t.str, t.x, t.y - camY);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y - camY);
    }
    ctx.globalAlpha = 1;
  }
};

/* =====================================================================
   §6  游戏状态
   ===================================================================== */
const G = {
  state: 'menu',            // menu | play | pause | dead
  t: 0,
  menuT: 0,
  camY: -560,
  player: null,
  platforms: [], storms: [], gems: [], shields: [], boosters: [],
  heightM: 0, bestM: 0,
  shieldsLeft: 3, maxShields: 3,
  isRecord: false,
  energy: 0,
  dashT: 0, boostT: 0, invT: 0,
  gemsGot: 0,
  stormsSmashed: 0,
  perfect: 0, combo: 0,
  bonusDust: 0, achDust: 0, paidDust: 0,
  nextMilestone: 250,
  zoneIdx: -1, zoneBanner: null,
  recordCelebrated: false, runCounted: false,
  runLeft: 180, overReason: '', _timeShown: -1,
  spawnTop: 0,
  nextId: 1,
  reviveUsed: false,
  adUsed: 0,
  shakeT: 0, shakeMag: 0,
  flashT: 0,
  trail: [],
  sky: 0
};

function newPlayer() {
  return {
    x: 640, y: 0, vx: 0, vy: 0,
    w: 44, h: 58,
    rot: 0,
    onGround: false,
    sx: 1, sy: 1,
    alive: true
  };
}

/* =====================================================================
   §7  世界生成
   ===================================================================== */
function difficultyAt(m) {
  return clamp(m / 420, 0, 1);
}

function spawnPlatform(y) {
  const diff = difficultyAt(G.heightM);
  const w = Math.round(lerp(178, 104, diff) * rand(0.92, 1.08));
  const lanePad = 40 + w / 2;
  // 保证相对上一座云台横向可达（±400px，一次弹跳的极限移动约 500px）
  const prev = G.platforms[G.platforms.length - 1];
  const baseX = prev ? (prev.baseX != null ? prev.baseX : prev.x) : 640;
  const x = clamp(baseX + rand(-400, 400), lanePad, 1280 - lanePad);
  let type = 'normal';
  const r = Math.random();
  if (G.heightM > 35 && r < 0.16) type = 'move';
  else if (G.heightM > 70 && r < 0.30) type = 'crumble';
  else if (G.heightM > 120 && r < 0.38) type = 'timed';
  else if (r > 0.94) type = 'super';

  const p = {
    id: G.nextId++,
    x, y, w, h: 22,
    type,
    baseX: x,
    phase: rand(0, TAU),
    amp: rand(50, 120),
    speed: rand(0.5, 1.1),
    used: false,
    broken: 0,
    fadeT: 0,
    t: 0
  };
  G.platforms.push(p);

  // 晶片
  if (Math.random() < 0.30) {
    G.gems.push({ x: p.x + rand(-20, 20), y: y - rand(40, 72), r: 13, t: rand(0, TAU), got: false });
  }
  // 护盾补给
  if (G.shields < G.maxShields && Math.random() < 0.055) {
    G.shields.push({ x, y: y - 70, r: 17, t: rand(0, TAU) });
  }
  // 推进器（稀有）
  if (Math.random() < 0.02) {
    G.boosters.push({ x: x + rand(-12, 12), y: y - 78, r: 16, t: rand(0, TAU) });
  }
  // 雷暴云
  if (G.heightM > 22 && Math.random() < 0.16 + diff * 0.14) {
    G.storms.push({
      x: rand(140, 1140), y: y - rand(70, 120),
      baseX: 0, phase: rand(0, TAU), amp: rand(60, 170), speed: rand(0.7, 1.5),
      r: rand(30, 40), hp: 1, t: rand(0, TAU)
    });
    const s = G.storms[G.storms.length - 1];
    s.baseX = s.x;
  }
  return p;
}

function resetWorld() {
  G.platforms.length = 0;
  G.storms.length = 0;
  G.gems.length = 0;
  G.shields.length = 0;
  G.boosters.length = 0;
  G.trail.length = 0;
  FX.clear();

  // 起始平台
  G.platforms.push({
    id: 0, x: 640, y: 120, w: 240, h: 22, type: 'normal',
    baseX: 640, phase: 0, amp: 0, speed: 0, used: false, broken: 0, t: 0
  });
  G.spawnTop = 120;
  for (let i = 0; i < 9; i++) {
    G.spawnTop -= rand(130, 185);
    spawnPlatform(G.spawnTop);
  }
}

function ensureGeneration() {
  const limit = G.camY - 500;
  let guard = 0;
  while (G.spawnTop > limit && guard++ < 30) {
    const diff = difficultyAt(G.heightM);
    G.spawnTop -= lerp(196, 128, diff) * rand(0.9, 1.12);
    spawnPlatform(G.spawnTop);
  }
  // 回收
  const cut = G.camY + 900;
  G.platforms = G.platforms.filter(p => p.y < cut);
  G.storms = G.storms.filter(s => s.y < cut);
  G.gems = G.gems.filter(g => g.y < cut && !g.got);
  G.shields = G.shields.filter(s => s.y < cut);
  G.boosters = G.boosters.filter(b => b.y < cut);
}

/* =====================================================================
   §8  更新
   ===================================================================== */
function update(dt) {
  G.t += dt;
  G.runLeft -= dt;
  if (G.runLeft <= 0) { G.runLeft = 0; die('time'); return; }

  if (G.state !== 'play') {
    FX.update(dt);
    G.trail.length = 0;
    return;
  }

  const P = G.player;
  FX.update(dt);

  // ---- 输入 ----
  let ax = 0;
  if (keys.left) ax -= 1;
  if (keys.right) ax += 1;
  if (ax !== 0) {
    G.moved = true;
    P.vx = lerp(P.vx, ax * MOVE_SPEED, 1 - Math.exp(-12 * dt));
    P.sx = lerp(P.sx, 1 + ax * 0.12, 1 - Math.exp(-10 * dt));
  } else {
    P.vx *= Math.exp(-5.5 * dt);
  }

  // ---- 冲刺 / 推进器 ----
  if (G.dashT > 0) {
    G.dashT -= dt;
    P.vy = -1750;
    G.invT = Math.max(G.invT, 0.05);
    if (Math.random() < 0.55) {
      FX.burst(P.x + rand(-12, 12), P.y + 30, '#ffd166', 2, 180, .35, 2.6);
    }
    if (G.dashT <= 0) { G.invT = Math.max(G.invT, 0.25); }
  } else if (G.boostT > 0) {
    G.boostT -= dt;
    P.vy = -1300;
    if (Math.random() < 0.6) {
      FX.burst(P.x + rand(-10, 10), P.y + 28, '#ffd166', 2, 200, .35, 2.6);
    }
  } else {
    P.vy += GRAV * dt;
    if (P.vy > MAX_FALL) P.vy = MAX_FALL;
  }

  // ---- 重力 & 位移 ----
  P.x += P.vx * dt;
  P.y += P.vy * dt;

  // 左右边界：穿屏（从一侧移出，从另一侧出现）
  const halfW = 26;
  if (P.x < -halfW) { P.x = 1280 + halfW; G.invT = Math.max(G.invT, 0.20); }
  else if (P.x > 1280 + halfW) { P.x = -halfW; G.invT = Math.max(G.invT, 0.20); }

  // 倾斜
  const targetRot = clamp(P.vx / MOVE_SPEED, -1, 1) * 0.28;
  P.rot = lerp(P.rot, targetRot, 1 - Math.exp(-10 * dt));

  // ---- 平台碰撞（只在下落时） ----
  P.onGround = false;
  if (P.vy > 0) {
    for (let i = 0; i < G.platforms.length; i++) {
      const pl = G.platforms[i];
      if (pl.broken >= 1) continue;
      const px = pl.type === 'move' ? pl.x : pl.x;
      const top = pl.y;
      const feet = P.y + P.h * 0.5;
      const prevFeet = feet - P.vy * dt;
      if (feet >= top && prevFeet <= top + 14 &&
          P.x > px - pl.w / 2 - 12 && P.x < px + pl.w / 2 + 12) {
        land(pl);
        break;
      }
    }
  }

  // ---- 平台行为 ----
  for (let i = 0; i < G.platforms.length; i++) {
    const pl = G.platforms[i];
    pl.t += dt;
    if (pl.type === 'move') pl.x = pl.baseX + Math.sin(pl.t * pl.speed + pl.phase) * pl.amp;
    if (pl.type === 'crumble' && pl.used) {
      pl.broken += dt * 1.6;
      if (pl.broken >= 1) pl.gone = true;
    }
    if (pl.type === 'timed' && pl.used) {
      pl.fadeT -= dt;
      if (pl.fadeT <= 0) pl.gone = true;
    }
  }
  G.platforms = G.platforms.filter(p => !p.gone);

  // ---- 雷暴云 ----
  for (let i = G.storms.length - 1; i >= 0; i--) {
    const s = G.storms[i];
    s.t += dt;
    s.x = s.baseX + Math.sin(s.t * s.speed + s.phase) * s.amp;
    if (dist2(P.x, P.y, s.x, s.y) < (s.r + 26) * (s.r + 26)) {
      if (G.dashT > 0) {
        // 冲刺撞碎
        G.storms.splice(i, 1);
        FX.burst(s.x, s.y, '#c9a8ff', 16, 300, .55, 3.4);
        FX.ring(s.x, s.y, 'rgba(200,170,255,.9)', 8, 90, .45, 3);
        FX.text(s.x, s.y - 20, '破云 +1', '#c9a8ff', 16);
        G.energy = Math.min(100, G.energy + 8);
        G.stormsSmashed++;
        AudioSys.sBreak();
      } else if (G.invT <= 0) {
        hurt();
      }
    }
  }

  // ---- 晶片 ----
  for (let i = G.gems.length - 1; i >= 0; i--) {
    const g = G.gems[i];
    g.t += dt;
    const gd2 = dist2(P.x, P.y, g.x, g.y);
    if (gd2 < 92 * 92 && gd2 > 46 * 46) {
      const k = Math.min(1, dt * 12);
      g.x += (P.x - g.x) * k;
      g.y += (P.y - g.y) * k;
    }
    if (dist2(P.x, P.y, g.x, g.y) < 46 * 46) {
      G.gems.splice(i, 1);
      G.gemsGot++;
      G.energy = Math.min(100, G.energy + 12);
      FX.burst(g.x, g.y, '#7fd0ff', 8, 180, .45, 2.6);
      AudioSys.sGem();
      if (!Guide.on && !Meta.tut && !G.tutGem) {
        G.tutGem = true;
        showTip('能量晶片 <b>+12</b> · 集满能量槽即可冲刺', 2600);
      }
      if (G.energy >= 100) showTip('能量已满 · <b>空格</b> 或点右下角冲刺！', 2200);
    }
  }

  // ---- 护盾补给 ----
  for (let i = G.shields.length - 1; i >= 0; i--) {
    const s = G.shields[i];
    s.t += dt;
    const sd2 = dist2(P.x, P.y, s.x, s.y);
    if (sd2 < 100 * 100 && sd2 > 50 * 50) {
      const k = Math.min(1, dt * 12);
      s.x += (P.x - s.x) * k;
      s.y += (P.y - s.y) * k;
    }
    if (dist2(P.x, P.y, s.x, s.y) < 50 * 50) {
      G.shields.splice(i, 1);
      G.shieldsLeft = Math.min(G.maxShields, G.shieldsLeft + 3);
      AudioSys.sShield();
      FX.ring(s.x, s.y, 'rgba(92,230,168,.9)', 10, 80, .5, 3);
      showTip('<b>护盾回满</b>', 1400);
      updateShieldUI(true);
    }
  }

  // ---- 推进器 ----
  for (let i = G.boosters.length - 1; i >= 0; i--) {
    const b = G.boosters[i];
    b.t += dt;
    if (dist2(P.x, P.y, b.x, b.y) < 64 * 64) {
      G.boosters.splice(i, 1);
      G.boostT = 2.0;
      G.invT = Math.max(G.invT, 0.15);
      AudioSys.sSuper();
      FX.ring(b.x, b.y, 'rgba(255,209,102,.95)', 12, 110, .55, 3.6);
      FX.burst(b.x, b.y, '#ffd166', 18, 260, .55, 3.2);
      FX.text(b.x, b.y - 26, '推进器 +2s', '#ffe9b0', 17);
      hintOnce('boost', '推进器：上升两秒', { el: DOM.heightBox }, 6000);
      showTip('<b>推进器</b> · 上升 2 秒', 1600);
    }
  }

  // ---- 计时器 ----
  if (G.invT > 0) G.invT -= dt;
  if (G.shakeT > 0) G.shakeT -= dt;
  if (G.flashT > 0) G.flashT = Math.max(0, G.flashT - dt * 2.2);

  // ---- 相机 ----
  const screenY = P.y - G.camY;
  if (screenY < 300 && P.vy < 0) {
    G.camY = lerp(G.camY, P.y - 300, 0.22);
  }

  // ---- 高度 ----
  const m = Math.max(0, Math.floor((0 - P.y) / PX_PER_M));
  if (m > G.heightM) {
    G.heightM = m;
    if (G.heightM > G.bestM) G.bestM = G.heightM;
  }

  // ---- 每 250 米里程碑 ----
  while (G.heightM >= G.nextMilestone) {
    const mm = G.nextMilestone;
    G.nextMilestone += 250;
    G.bonusDust += 5;
    G.energy = Math.min(100, G.energy + 10);
    toast(mm + ' 米达成 · +5 星尘');
    FX.ring(P.x, P.y, 'rgba(255,209,102,.9)', 20, 160, .65, 3.5);
    AudioSys.sMilestone();
    hintOnce('milestone', '每 250 米得星尘', { el: DOM.heightBox }, 6000);
  }

  // ---- 区域进入提示 ----
  const zi = zoneIndexAt(G.heightM);
  if (zi !== G.zoneIdx) {
    G.zoneIdx = zi;
    G.zoneBanner = { name: ZONES[zi].name, idx: zi, t: 0 };
    AudioSys.sZone();
  }
  if (G.zoneBanner) {
    G.zoneBanner.t += dt;
    if (G.zoneBanner.t > 2.6) G.zoneBanner = null;
  }

  // ---- 实时新纪录 ----
  if (!G.recordCelebrated && Meta.best > 0 && G.heightM > Meta.best) {
    G.recordCelebrated = true;
    toast('新纪录！' + G.heightM + ' 米');
    AudioSys.sRecord();
    FX.ring(P.x, P.y, 'rgba(255,233,168,1)', 20, 190, .7, 4);
  }

  // ---- 高空音乐强度 ----
  if (G.heightM > 500 && AudioSys.intensity < 2) AudioSys.intensity = 2;

  // ---- 成就检测 ----
  evaluateAchievements();

  // ---- 掉落死亡 ----
  if (P.y - G.camY > 800) die('fall');

  ensureGeneration();

  // 尾迹
  G.trail.push({ x: P.x, y: P.y + 26, life: .45 });
  if (G.trail.length > 22) G.trail.shift();
  for (const t of G.trail) t.life -= dt;

  G.sky = clamp((G.heightM) / 900, 0, 1);

  // 新手引导最多展示 35 秒，之后不再出现
  if (!Meta.tut && G.t > 35) { Meta.tut = true; Meta.save(); }
}

function land(pl) {
  const P = G.player;
  G.landed = true;
  P.y = pl.y - P.h * 0.5;
  P.vy = -(pl.type === 'super' ? SUPER_V : JUMP_V);
  P.sx = 1.28; P.sy = 0.76;
  P.onGround = true;
  pl.used = true;
  // 定时平台只在第一次踩上时开始倒计时，二次落上不会重置
  if (pl.type === 'timed' && pl.fadeT <= 0) pl.fadeT = 1.2;

  // 完美落点：落在云台中心附近，给能量与连击
  const perfect = Math.abs(P.x - pl.x) < Math.max(16, pl.w * 0.20);
  if (perfect) {
    G.combo++;
    G.perfect++;
    G.energy = Math.min(100, G.energy + 2);
    FX.ring(P.x, pl.y, 'rgba(255,209,102,.95)', 6, 64, .42, 2.6);
    FX.text(P.x, pl.y - 28, G.combo > 1 ? '完美 x' + G.combo : '完美 +2', '#ffe9b0', 14);
    AudioSys.sPerfect();
    if (G.combo % 5 === 0) {
      G.energy = Math.min(100, G.energy + 10);
      G.bonusDust += 3;
      FX.ring(P.x, pl.y, 'rgba(255,233,168,1)', 10, 140, .6, 4);
      FX.text(P.x, pl.y - 54, '连击奖励 +10', '#fff3c4', 17);
      AudioSys.sCombo();
    }
  } else {
    G.combo = 0;
  }

  AudioSys.sJump(G.combo);
  FX.burst(P.x, pl.y, '#ffffff', 5, 120, .3, 2.2);
  if (pl.type === 'super') {
    FX.ring(P.x, pl.y, 'rgba(255,209,102,.9)', 8, 120, .5, 3);
    showTip('弹力云 · <b>超级弹跳</b>', 1200);
  }
  if (pl.type === 'crumble') FX.burst(P.x, pl.y, '#a9c0de', 6, 140, .4, 2);
}

function hurt() {
  const P = G.player;
  G.combo = 0;
  if (G.shieldsLeft <= 0) { die('storm'); return; }
  G.shieldsLeft--;
  setShields(G.shieldsLeft);
  hintOnce('storm', '雷暴扣盾，绿盾回满', { el: DOM.shieldBox }, 7000);
  G.invT = 1.5;
  P.vy = -520;
  P.vx = P.x < 640 ? -420 : 420;
  G.shakeT = .28; G.shakeMag = 10;
  G.flashT = .35;
  FX.burst(P.x, P.y, '#ff6b4a', 18, 300, .55, 3.4);
  AudioSys.sHit();
  showTip('被雷暴击中 · 护盾 -1', 1500);
}

/* ---- 成就 ---- */
function achStats() {
  let skins = 0;
  for (const k in Meta.owned) if (Meta.owned[k] && SKIN_MAP[k]) skins++;
  return {
    runs: Meta.runs,
    runHeight: G.heightM,
    runGems: G.gemsGot,
    runStorms: G.stormsSmashed,
    runPerfect: G.perfect,
    skins
  };
}
function evaluateAchievements() {
  const s = achStats();
  let unlocked = false;
  for (let i = 0; i < ACHIEVEMENTS.length; i++) {
    const a = ACHIEVEMENTS[i];
    if (!Meta.ach[a.id] && a.stat(s) >= a.target) {
      Meta.ach[a.id] = true;
      Meta.dust += a.reward;
      G.achDust = (G.achDust || 0) + a.reward;
      toast('成就解锁 · ' + a.name + ' +' + a.reward + ' ◆');
      AudioSys.sAch();
      unlocked = true;
    }
  }
  if (unlocked) {
    Meta.save();
    updateTitleStats();
    if (DOM.achieve && DOM.achieve.style.display !== 'none') renderAchieve();
  }
}

function die(reason) {
  if (G.state !== 'play') return;
  G.state = 'dead';
  G.overReason = reason || '';
  Coach.hide();
  if (reason === 'time') {
    G._timeShown = 0;
    if (DOM.timeVal) DOM.timeVal.textContent = '0:00';
    if (DOM.timeBox) DOM.timeBox.classList.add('warn');
  }
  G.isRecord = G.heightM > Meta.best && G.heightM > 0;
  const P = G.player;
  P.alive = false;
  AudioSys.stopMusic();
  AudioSys.sDie();
  G.shakeT = .5; G.shakeMag = 14;
  FX.burst(P.x, P.y, '#ff6b4a', 26, 340, .9, 4);

  if (!G.runCounted) { G.runCounted = true; Meta.runs++; }

  // 只结算“本次死亡前新增”的星尘：复活后再死不会把同一段高度重复计入
  const totalDust = Math.floor(G.heightM / 5) + G.gemsGot * 2 + G.stormsSmashed * 2 + G.bonusDust;
  const gained = Math.max(0, totalDust - G.paidDust);
  G.paidDust = totalDust;
  G.lastDust = gained;
  Meta.addDust(gained);
  if (G.heightM > Meta.best) { Meta.best = G.heightM; Meta.save(); }
  if (!Meta.tut) { Meta.tut = true; Meta.save(); }
  evaluateAchievements();

  setTimeout(() => showResult(reason), 700);
}

/* =====================================================================
   §9  渲染
   ===================================================================== */
const cv = $('game');
const ctx = cv.getContext('2d');
let DPR = Math.min(2, window.devicePixelRatio || 1);
cv.width = 1280 * DPR; cv.height = 720 * DPR;
ctx.scale(DPR, DPR);

/* roundRect 兜底（老浏览器 / 旧 WebView） */
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rr = typeof r === 'number' ? r : Array.isArray(r) ? r[0] || 0 : 0;
    const rad = Math.min(rr, w / 2, h / 2);
    this.moveTo(x + rad, y);
    this.lineTo(x + w - rad, y);
    this.quadraticCurveTo(x + w, y, x + w, y + rad);
    this.lineTo(x + w, y + h - rad);
    this.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    this.lineTo(x + rad, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - rad);
    this.lineTo(x, y + rad);
    this.quadraticCurveTo(x, y, x + rad, y);
    return this;
  };
}

const STARS = [];
for (let i = 0; i < 130; i++) {
  STARS.push({ x: rand(0, 1280), y: rand(0, 4000), r: rand(.7, 2.2), a: rand(.25, .9), p: rand(0, 0.6) });
}

/* 预渲染云朵贴图（背景视差用，避免每帧画一堆椭圆） */
const cloudCache = new Map();
function cloudSprite(hex) {
  if (cloudCache.has(hex)) return cloudCache.get(hex);
  const W = 320, H = 176, cvs = document.createElement('canvas');
  cvs.width = W; cvs.height = H;
  const g = cvs.getContext('2d');
  const puffs = [
    [88, 108, 56], [150, 82, 66], [214, 94, 56], [264, 116, 40],
    [114, 120, 46], [184, 116, 50], [52, 128, 34]
  ];
  for (const p of puffs) {
    const x = p[0], y = p[1], r = p[2];
    const gr = g.createRadialGradient(x, y - r * .18, 1, x, y, r);
    gr.addColorStop(0, C(hex, .95));
    gr.addColorStop(.5, C(hex, .8));
    gr.addColorStop(.82, C(hex, .35));
    gr.addColorStop(1, C(hex, 0));
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  cloudCache.set(hex, cvs);
  return cvs;
}

// 三段式天色：低空深蓝白昼 → 高空墨蓝 → 宇宙黑
const SKY_KEYS = [
  { t: 0.0, top: '#16406e', bot: '#5ea8e0' },
  { t: 0.45, top: '#0c1738', bot: '#27407a' },
  { t: 1.0, top: '#03050c', bot: '#0a0e26' }
];
function skyAt(k) {
  k = clamp(k, 0, 1);
  let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (k >= SKY_KEYS[i].t && k <= SKY_KEYS[i + 1].t) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
  }
  const f = (b.t - a.t) > 0 ? (k - a.t) / (b.t - a.t) : 0;
  return { top: mix(a.top, b.top, f), bot: mix(a.bot, b.bot, f) };
}

function drawSky() {
  const k = G.sky;
  const pal = skyAt(k);
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, pal.top);
  g.addColorStop(1, pal.bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 720);

  // 低空的太阳光晕
  if (k < .55) {
    const sunA = (1 - k / .55) * .38;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = sunA;
    ctx.drawImage(glow('#ffd9a0'), 780, 430, 640, 640);
    ctx.globalAlpha = sunA * .9;
    ctx.drawImage(glow('#ffffff'), 1010, 640, 200, 200);
    ctx.restore();
  }

  // 星星（高空才明显）
  const starA = clamp((k - .30) / .45, 0, 1);
  if (starA > 0) {
    for (const s of STARS) {
      const sy = s.y - G.camY * s.p;
      const yy = ((sy % 4000) + 4000) % 4000 - 200;
      if (yy < -10 || yy > 730) continue;
      ctx.fillStyle = '#cfe6ff';
      ctx.globalAlpha = starA * s.a;
      ctx.fillRect(s.x, yy, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  // 月亮（中高空）
  const moonA = clamp((k - .22) / .35, 0, 1);
  if (moonA > .01) {
    const mx = 1024, my = 132;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = moonA * .45;
    ctx.drawImage(glow('#dcefff'), mx - 150, my - 150, 300, 300);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = moonA;
    const mg = ctx.createRadialGradient(mx - 12, my - 14, 4, mx, my, 42);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(.6, '#dcefff');
    mg.addColorStop(1, '#8fb9e8');
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(mx, my, 40, 0, TAU); ctx.fill();
    ctx.globalAlpha = moonA * .25;
    ctx.fillStyle = '#6f8fc0';
    ctx.beginPath(); ctx.arc(mx + 13, my - 9, 8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(mx - 12, my + 12, 6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 极光（高空）
  const aurA = clamp((k - .52) / .30, 0, 1) * .20;
  if (aurA > .004) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const cols = ['#5ce6a8', '#7fd0ff', '#b18cff'];
    for (let j = 0; j < 3; j++) {
      ctx.globalAlpha = aurA * (1 - j * .18);
      ctx.strokeStyle = cols[j];
      ctx.lineWidth = 22 - j * 4;
      ctx.beginPath();
      for (let x = -40; x <= 1320; x += 40) {
        const yy = 150 + j * 62 + Math.sin(x * .006 + G.t * .22 + j) * 36 + Math.sin(x * .013 + G.t * .37) * 14;
        if (x === -40) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 远景云层（预渲染云朵贴图，视差滚动）
  const camOff = -G.camY * .16;
  const cloudA = .20 * (1 - k * .82);
  if (cloudA > .01) {
    const sprite = cloudSprite('#eaf6ff');
    for (let i = 0; i < 10; i++) {
      const bx = (i * 173 + 70) % 1460 - 90;
      const by = ((i * 271 + camOff) % 1000 + 1000) % 1000 - 140;
      const sc = .75 + (i % 3) * .22;
      ctx.globalAlpha = cloudA * (i % 3 === 0 ? .85 : .55);
      ctx.drawImage(sprite, bx, by, 300 * sc, 165 * sc);
    }
    ctx.globalAlpha = 1;
  }
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  return 'rgb(' + Math.round(lerp(ar, br, t)) + ',' + Math.round(lerp(ag, bg, t)) + ',' + Math.round(lerp(ab, bb, t)) + ')';
}

function drawPlatform(pl) {
  const y = pl.y - G.camY;
  if (y < -80 || y > 820) return;
  const x = pl.x, w = pl.w, h = pl.h;
  const shake = pl.type === 'crumble' && pl.used ? Math.sin(pl.t * 42) * 3 * pl.broken : 0;

  ctx.save();
  ctx.translate(x + shake, y);

  const isSuper = pl.type === 'super';
  const isMove = pl.type === 'move';
  const isTimed = pl.type === 'timed';
  const col = isSuper ? '#ffd166' : isMove ? '#b18cff' : isTimed ? '#ff9de2' : '#ffffff';

  // 阴影
  ctx.globalAlpha = .18;
  ctx.fillStyle = '#0a2540';
  ctx.beginPath(); ctx.ellipse(0, h * .7, w * .44, 7, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
  if (isTimed && pl.used) {
    ctx.globalAlpha = 0.45 + Math.abs(Math.sin(pl.t * 20)) * 0.55;
  }

  // 云朵（三个圆 + 底座）
  ctx.fillStyle = isSuper ? '#ffe9a8' : isMove ? '#e6dbff' : isTimed ? '#ffe3f5' : '#ffffff';
  const r = h * .8;
  ctx.beginPath();
  ctx.arc(-w * .28, 0, r * .85, 0, TAU);
  ctx.arc(0, -r * .38, r, 0, TAU);
  ctx.arc(w * .28, 0, r * .85, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-w * .5, -2, w, h * .9, h * .45);
  ctx.fill();

  // 高光
  ctx.fillStyle = C(col === '#ffffff' ? '#ffffff' : col, .55);
  ctx.beginPath();
  ctx.ellipse(-w * .12, -r * .55, w * .22, r * .34, -.2, 0, TAU);
  ctx.fill();

  if (pl.type === 'crumble' && pl.used && pl.broken > .3) {
    ctx.strokeStyle = 'rgba(80,110,150,' + (pl.broken * .6) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * .3, -6); ctx.lineTo(-w * .1, 4); ctx.lineTo(w * .12, -4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStorm(s) {
  const y = s.y - G.camY;
  if (y < -120 || y > 860) return;
  ctx.save();
  ctx.translate(s.x, y);

  // 暗云
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, s.r * 1.5);
  g.addColorStop(0, '#4b3a6e');
  g.addColorStop(.6, '#2a1f42');
  g.addColorStop(1, 'rgba(20,14,36,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, s.r * 1.5, 0, TAU); ctx.fill();

  ctx.fillStyle = '#3a2d58';
  ctx.beginPath();
  ctx.arc(-s.r * .5, 0, s.r * .72, 0, TAU);
  ctx.arc(0, -s.r * .3, s.r * .92, 0, TAU);
  ctx.arc(s.r * .52, 0, s.r * .70, 0, TAU);
  ctx.fill();

  // 闪电
  const flick = (Math.sin(s.t * 9) + Math.sin(s.t * 17)) * .5;
  if (flick > .35) {
    ctx.strokeStyle = '#c9a8ff';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, 2);
    ctx.lineTo(-8, s.r * .55);
    ctx.lineTo(2, s.r * .62);
    ctx.lineTo(-4, s.r * 1.05);
    ctx.stroke();
  }
  // 眼睛
  ctx.fillStyle = 'rgba(255,120,160,.9)';
  ctx.beginPath(); ctx.arc(-s.r * .3, -s.r * .22, 3.4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(s.r * .3, -s.r * .22, 3.4, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawGem(g) {
  const y = g.y - G.camY;
  if (y < -60 || y > 800) return;
  const bob = Math.sin(g.t * 3) * 5;
  ctx.save();
  ctx.translate(g.x, y + bob);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .55 + Math.sin(g.t * 4) * .2;
  ctx.drawImage(glow('#7fd0ff'), -34, -34, 68, 68);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(Math.sin(g.t * 2) * .25);
  ctx.beginPath();
  ctx.moveTo(0, -g.r); ctx.lineTo(g.r * .72, 0); ctx.lineTo(0, g.r); ctx.lineTo(-g.r * .72, 0);
  ctx.closePath();
  const gg = ctx.createLinearGradient(0, -g.r, 0, g.r);
  gg.addColorStop(0, '#d6f2ff'); gg.addColorStop(.5, '#7fd0ff'); gg.addColorStop(1, '#2a8ccc');
  ctx.fillStyle = gg; ctx.fill();
  ctx.strokeStyle = '#eaf8ff'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}

function drawBooster(b) {
  const y = b.y - G.camY;
  if (y < -60 || y > 800) return;
  const bob = Math.sin(b.t * 3.2) * 5;
  ctx.save();
  ctx.translate(b.x, y + bob);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .62;
  ctx.drawImage(glow('#ffd166'), -46, -46, 92, 92);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(Math.sin(b.t * 2) * .18);
  // 箭头机身
  ctx.fillStyle = '#ffcf5c';
  ctx.beginPath();
  ctx.moveTo(0, -b.r * 1.2);
  ctx.lineTo(b.r * .75, b.r * .6);
  ctx.lineTo(0, b.r * .25);
  ctx.lineTo(-b.r * .75, b.r * .6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.moveTo(0, -b.r * .9);
  ctx.lineTo(b.r * .3, b.r * .25);
  ctx.lineTo(-b.r * .3, b.r * .25);
  ctx.closePath();
  ctx.fill();
  // 尾焰
  ctx.fillStyle = 'rgba(255,120,60,.9)';
  ctx.beginPath();
  ctx.moveTo(-b.r * .35, b.r * .55);
  ctx.lineTo(0, b.r * 1.25 + Math.sin(b.t * 8) * 3);
  ctx.lineTo(b.r * .35, b.r * .55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShieldPickup(s) {
  const y = s.y - G.camY;
  if (y < -60 || y > 800) return;
  const bob = Math.sin(s.t * 2.6) * 6;
  ctx.save();
  ctx.translate(s.x, y + bob);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .6;
  ctx.drawImage(glow('#5ce6a8'), -40, -40, 80, 80);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#5ce6a8';
  ctx.beginPath();
  ctx.moveTo(0, -s.r * 1.1);
  const rr = s.r;
  ctx.lineTo(rr * .95, -rr * .5);
  ctx.lineTo(rr * .95, rr * .25);
  ctx.quadraticCurveTo(rr * .85, rr * 1.1, 0, rr * 1.35);
  ctx.quadraticCurveTo(-rr * .85, rr * 1.1, -rr * .95, rr * .25);
  ctx.lineTo(-rr * .95, -rr * .5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d8fff0'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.arc(0, 0, rr * .28, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawRocket(P) {
  const sk = Meta.skinDef;
  const y = P.y - G.camY;
  ctx.save();
  ctx.translate(P.x, y);

  // 尾焰
  const thrust = clamp((P.vy < 0 ? -P.vy : 0) / 1400, 0, 1) + (G.dashT > 0 ? 0.8 : 0) + (G.boostT > 0 ? 0.7 : 0);
  if (thrust > .05 || G.dashT > 0 || G.boostT > 0) {
    ctx.globalCompositeOperation = 'lighter';
    const fh = 26 + thrust * 46 + Math.sin(G.t * 40) * 6;
    const fg = ctx.createLinearGradient(0, 26, 0, 26 + fh);
    fg.addColorStop(0, C('#fff3c4', .95));
    fg.addColorStop(.4, C(sk.flame, .85));
    fg.addColorStop(1, C(sk.flame, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-9, 26); ctx.quadraticCurveTo(0, 26 + fh, 9, 26);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = .5;
    ctx.drawImage(glow(sk.flame), -34, 18, 68, 68);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.rotate(P.rot * 0.55);
  ctx.scale(P.sx, P.sy);

  // 尾翼
  ctx.fillStyle = sk.fin;
  ctx.beginPath();
  ctx.moveTo(-14, 14); ctx.lineTo(-26, 30); ctx.lineTo(-10, 28); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 14); ctx.lineTo(26, 30); ctx.lineTo(10, 28); ctx.closePath(); ctx.fill();

  // 箭体
  const bg = ctx.createLinearGradient(-16, -30, 16, 30);
  bg.addColorStop(0, sk.body2);
  bg.addColorStop(.45, sk.body);
  bg.addColorStop(1, sk.fin);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.quadraticCurveTo(17, -14, 16, 12);
  ctx.quadraticCurveTo(15, 26, 0, 28);
  ctx.quadraticCurveTo(-15, 26, -16, 12);
  ctx.quadraticCurveTo(-17, -14, 0, -32);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 舷窗
  ctx.beginPath(); ctx.arc(0, -4, 9.5, 0, TAU);
  const wg = ctx.createRadialGradient(-3, -7, 1, 0, -4, 10);
  wg.addColorStop(0, '#ffffff');
  wg.addColorStop(.5, '#bfe9ff');
  wg.addColorStop(1, '#4a9fd8');
  ctx.fillStyle = wg; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.6; ctx.stroke();

  ctx.restore();

  // 无敌闪烁
  if (G.invT > 0 && Math.sin(G.t * 30) > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .45;
    ctx.drawImage(glow('#ffffff'), P.x - 46, y - 46, 92, 92);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
  // 冲刺光环
  if (G.dashT > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .55;
    ctx.drawImage(glow('#ffd166'), P.x - 70, y - 70, 140, 140);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
  // 推进器光环
  if (G.boostT > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .5;
    ctx.drawImage(glow('#ffd166'), P.x - 62, y - 62, 124, 124);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}

/* 标题页的动态背景：边缘放几朵云台、晶片和一只悬停的小火箭 */
function drawMenuScene() {
  const mt = G.menuT;
  const fakePlat = (x, sy, w, type, seed) => drawPlatform({
    x, y: G.camY + sy, w, h: 22, type, baseX: x, phase: seed, amp: 0, speed: 0,
    used: false, broken: 0, t: mt + seed
  });

  fakePlat(206, 596, 200, 'normal', 0);
  fakePlat(1078, 520, 180, 'super', 1);
  fakePlat(1120, 300, 150, 'normal', 2);
  fakePlat(196, 248, 160, 'move', 3);

  drawGem({ x: 1078, y: G.camY + 452, r: 13, t: mt + 1 });
  drawGem({ x: 1120, y: G.camY + 222, r: 13, t: mt + 2 });
  drawGem({ x: 206, y: G.camY + 520, r: 13, t: mt + 3 });

  const rx = 1032 + Math.sin(mt * .9) * 24;
  const ry = G.camY + 408 + Math.sin(mt * 1.4) * 11;
  drawRocket({
    x: rx, y: ry, vx: 0, vy: -210, rot: Math.sin(mt * .9) * .07,
    sx: 1, sy: 1, alive: true
  });
}

/* 进入新高度区域时的画面提示（屏幕空间，不随震屏抖动） */
function drawZoneBanner() {
  const b = G.zoneBanner;
  if (!b || G.state === 'menu') return;
  const k = b.t < .25 ? b.t / .25 : b.t > 2.05 ? clamp(1 - (b.t - 2.05) / .55, 0, 1) : 1;
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha = k;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const txt = '第 ' + (b.idx + 1) + ' 层 · ' + b.name;
  ctx.font = '800 16px "PingFang SC","Microsoft YaHei",sans-serif';
  const w = ctx.measureText(txt).width + 58;
  const x = 640 - w / 2;
  const y = 100 + (1 - k) * -8;
  ctx.fillStyle = 'rgba(5,14,30,.62)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 38, 19); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(txt, 640, y + 19);
  ctx.restore();
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, 1280, 720);

  ctx.save();
  if (G.shakeT > 0) {
    const k = G.shakeT / .5;
    ctx.translate(rand(-G.shakeMag, G.shakeMag) * k, rand(-G.shakeMag, G.shakeMag) * k);
  }

  drawSky();

  if (G.state === 'menu') {
    drawMenuScene();
  } else {
    // 尾迹
    if (G.trail.length && G.state === 'play') {
      ctx.globalCompositeOperation = 'lighter';
      for (const t of G.trail) {
        if (t.life <= 0) continue;
        const a = t.life / .45;
        ctx.globalAlpha = a * .16;
        const s = 19 * a;
        ctx.drawImage(glow(Meta.skinDef.flame), t.x - s / 2, t.y - G.camY - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    for (const pl of G.platforms) drawPlatform(pl);
    for (const s of G.shields) drawShieldPickup(s);
    for (const b of G.boosters) drawBooster(b);
    for (const g of G.gems) drawGem(g);
    for (const s of G.storms) drawStorm(s);

    if (G.player) drawRocket(G.player);

    FX.draw(ctx, G.camY);
  }

  ctx.restore();

  drawZoneBanner();

  if (G.flashT > 0) {
    ctx.fillStyle = 'rgba(255,240,200,' + (G.flashT * .45) + ')';
    ctx.fillRect(0, 0, 1280, 720);
  }
}

/* =====================================================================
   §10  HUD / UI
   ===================================================================== */
const DOM = {
  stage: $('stage'),
  heightVal: $('heightVal'), bestVal: $('bestVal'), dustVal: $('dustVal'),
  heightBox: $('heightBox'), shieldBox: $('shieldBox'),
  sh: [$('sh0'), $('sh1'), $('sh2')],
  comboBox: $('comboBox'), comboVal: $('comboVal'),
  timeBox: $('timeBox'), timeVal: $('timeVal'),
  padL: $('padL'), padR: $('padR'), dashBtn: $('dashBtn'), dashRing: $('dashRing'),
  tipBar: $('tipBar'), toast: $('toast'), flash: $('flash'),
  modal: $('modal'), title: $('title'), result: $('result'), hangar: $('hangar'),
  howto: $('howto'), pauseBox: $('pauseBox'),
  achieve: $('achieve'), achBtn: $('achBtn'), achList: $('achList'), achCount: $('achCount'), achClose: $('achClose'),
  startBtn: $('startBtn'), backLink: $('backLink'), hangarBtn: $('hangarBtn'),
  howBtn: $('howBtn'), titleSound: $('titleSound'), resetBtn: $('resetBtn'),
  titleBest: $('titleBest'), titleDust: $('titleDust'),
  resTitle: $('resTitle'), resSub: $('resSub'), newRecord: $('newRecord'),
  resHeight: $('resHeight'), resBest: $('resBest'), resGems: $('resGems'), resDust: $('resDust'),
  reviveBtn: $('reviveBtn'), againBtn: $('againBtn'), homeBtn: $('homeBtn'),
  hangarDust: $('hangarDust'), skinGrid: $('skinGrid'), hangarClose: $('hangarClose'),
  howClose: $('howClose'), replayGuide: $('replayGuide'), resumeBtn: $('resumeBtn'), quitBtn: $('quitBtn'),
  pauseBtn: $('pauseBtn'), soundBtn: $('soundBtn'), sndIco: $('sndIco'),
  subBtns: document.querySelector('#title .subBtns'),
  coach: $('coach'), coachHole: $('coachHole'), coachTip: $('coachTip'),
  coachText: $('coachText'), coachSkip: $('coachSkip'), coachOk: $('coachOk')
};

let tipTimer = 0;
function showTip(html, ms) {
  DOM.tipBar.innerHTML = html;
  DOM.tipBar.classList.add('show');
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => DOM.tipBar.classList.remove('show'), ms || 2000);
}

function toast(msg) {
  DOM.toast.textContent = msg;
  DOM.toast.classList.remove('show');
  void DOM.toast.offsetWidth;
  DOM.toast.classList.add('show');
}

/* ---------- 通用引导浮层（可跳过） ---------- */
const Coach = {
  cur: null,
  t: 0,
  show(step) {
    if (!step) return;
    if (this.cur && this.cur.kind === 'main') return;
    this.cur = step;
    this.t = 0;
    DOM.coachText.textContent = step.text || '';
    DOM.coachSkip.style.display = step.skip === false ? 'none' : '';
    DOM.coachOk.style.display = step.ok ? '' : 'none';
    DOM.coach.classList.add('show');
    if (step.onShow) step.onShow();
    this.place();
  },
  replace(step) {
    this.cur = null;
    DOM.coach.classList.remove('show');
    this.show(step);
  },
  place() {
    const c = this.cur;
    if (!c) return;
    let r;
    if (c.target && c.target.el) {
      const el = c.target.el;
      if (!el || el.offsetParent === null) { this.finish(true); return; }
      const sr = DOM.stage.getBoundingClientRect();
      const sc = (sr.width / 1280) || 1;
      const b = el.getBoundingClientRect();
      r = { x: (b.left - sr.left) / sc, y: (b.top - sr.top) / sc, w: b.width / sc, h: b.height / sc };
      if (r.w < 1 || r.h < 1) { this.finish(true); return; }
    } else if (typeof c.target === 'function') {
      r = c.target();
      if (!r) { this.finish(true); return; }
    } else if (c.target) {
      r = { x: c.target.x, y: c.target.y, w: c.target.w || 60, h: c.target.h || 60 };
    } else {
      r = { x: 480, y: 280, w: 320, h: 140 };
    }
    const pad = c.pad == null ? 6 : c.pad;
    const hx = r.x - pad, hy = r.y - pad, hw = r.w + pad * 2, hh = r.h + pad * 2;
    DOM.coachHole.style.left = hx + 'px';
    DOM.coachHole.style.top = hy + 'px';
    DOM.coachHole.style.width = hw + 'px';
    DOM.coachHole.style.height = hh + 'px';
    const tw = Math.min(380, Math.max(220, DOM.coachTip.offsetWidth || 280));
    const th = DOM.coachTip.offsetHeight || 90;
    let tx = hx + hw / 2 - tw / 2;
    let ty = hy - th - 12;
    if (ty < 8) ty = hy + hh + 12;
    tx = clamp(tx, 12, 1280 - tw - 12);
    ty = clamp(ty, 8, 720 - th - 8);
    DOM.coachTip.style.left = tx + 'px';
    DOM.coachTip.style.top = ty + 'px';
  },
  tick(dt) {
    if (!this.cur) return;
    this.t += dt;
    const c = this.cur;
    this.place();
    if (this.cur !== c) return;
    if (c.wait && c.wait()) { this.finish(false); return; }
    if (c.timeout && this.t >= c.timeout) this.finish(true);
  },
  finish(skipped) {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    DOM.coach.classList.remove('show');
    if (c.onDone) c.onDone(skipped);
  },
  hide() { this.cur = null; DOM.coach.classList.remove('show'); },
  dismiss(id) { if (this.cur && this.cur.id === id) this.finish(false); }
};

DOM.coachSkip.addEventListener('click', function (ev) {
  ev.stopPropagation();
  Coach.finish(true);
});
DOM.coachOk.addEventListener('click', function (ev) {
  ev.stopPropagation();
  Coach.finish(false);
});

/** 一次性情境提示：已看过 / 主引导进行中则不弹 */
function hintOnce(id, text, target, ms) {
  if (store('hint_' + id)) return;
  if (Guide.on) return;
  if (Coach.cur && Coach.cur.kind === 'main') return;
  Coach.show({
    id, text, target, kind: 'hint', ok: true, skip: false, timeout: ms || 7000,
    onShow: function () { store('hint_' + id, 1); }
  });
}

/* ---------- 新手引导（仅首次，可跳过） ---------- */
const Guide = {
  on: false,
  step: 0,
  startIfNeeded() {
    this.on = !store('guideDone');
    this.step = +(store('guideStep') || 0);
    if (!this.on) return;
    if (this.step >= 4) { this.finish(); return; }
    this.showStep();
  },
  showStep() {
    if (!this.on) return;
    const i = this.step;
    if (i >= 4) { this.finish(); return; }
    const self = this;
    const targets = [
      { el: DOM.padL },
      { el: DOM.heightBox },
      { el: DOM.dashBtn },
      { el: DOM.comboBox.parentElement }
    ];
    const waits = [
      function () { return !!G.landed && !!G.moved; },
      function () { return G.gemsGot > 0; },
      function () { return !!G.dashUsed; },
      function () { return G.perfect > 0; }
    ];
    const texts = [
      '← → 或点左右箭头移动',
      '吃晶片，攒满能量',
      '能量满点冲刺，无敌',
      '落云心，完美连击'
    ];
    Coach.replace({
      id: 'guide' + i,
      kind: 'main',
      skip: true,
      text: texts[i],
      target: targets[i],
      wait: waits[i],
      onDone: function (skipped) {
        if (skipped) { self.skipAll(); return; }
        self.step = i + 1;
        store('guideStep', self.step);
        if (self.step >= 4) self.finish();
        else self.showStep();
      }
    });
  },
  skipAll() {
    this.on = false;
    store('guideDone', 1);
    store('guideStep', 99);
    Meta.tut = true; Meta.save();
    Coach.hide();
    toast('已跳过引导');
  },
  finish() {
    this.on = false;
    store('guideDone', 1);
    store('guideStep', 99);
    Meta.tut = true; Meta.save();
    Coach.hide();
    toast('新手指引完成 · 去飞得更高');
  }
};

function setShields(n) {
  G.shieldsLeft = n;
  for (let i = 0; i < 3; i++) {
    DOM.sh[i].classList.toggle('off', i >= n);
  }
}
function updateShieldUI(pulse) {
  setShields(G.shieldsLeft);
  if (pulse) DOM.sh.forEach(el => { el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 360); });
  const box = $('shieldBox');
  if (box) box.classList.toggle('empty', G.shieldsLeft <= 0);
}

function refreshHUD() {
  DOM.heightVal.textContent = G.heightM;
  DOM.bestVal.textContent = Math.max(Meta.best, G.bestM);
  DOM.dustVal.textContent = Meta.dust;
  // 冲刺环
  const p = Math.round(G.energy);
  DOM.dashRing.style.setProperty('--p', p);
  const ready = G.energy >= 100;
  DOM.dashBtn.classList.toggle('ready', ready);
  // 完美连击
  if (DOM.comboBox) {
    DOM.comboBox.style.display = G.combo >= 2 ? '' : 'none';
    DOM.comboVal.textContent = G.combo;
  }
}



function showModal(which) {
  DOM.title.style.display = which === 'title' ? '' : 'none';
  DOM.result.style.display = which === 'result' ? '' : 'none';
  DOM.hangar.style.display = which === 'hangar' ? '' : 'none';
  DOM.achieve.style.display = which === 'achieve' ? '' : 'none';
  DOM.howto.style.display = which === 'howto' ? '' : 'none';
  DOM.pauseBox.style.display = which === 'pause' ? '' : 'none';
  DOM.modal.classList.toggle('title-mode', which === 'title');
  if (which) DOM.modal.classList.add('show');
  else DOM.modal.classList.remove('show');
  if (which) DOM.tipBar.classList.remove('show');
  document.body.classList.toggle('in-game', which === null);
  if (which === 'title' && Meta.runs > 0) {
    hintOnce('menu', '机库 · 成就 · 玩法 · 音效', { el: DOM.subBtns }, 9000);
  }
}

function updateTitleStats() {
  DOM.titleBest.textContent = Meta.best;
  DOM.titleDust.textContent = Meta.dust;
  DOM.hangarDust.textContent = Meta.dust;
  DOM.bestVal.textContent = Meta.best;
  DOM.dustVal.textContent = Meta.dust;
}

/* ---- 机库 ---- */
function renderHangar() {
  DOM.hangarDust.textContent = Meta.dust;
  DOM.skinGrid.innerHTML = '';
  SKINS.forEach(sk => {
    const owned = !!Meta.owned[sk.id];
    const equipped = Meta.skin === sk.id;
    const card = document.createElement('div');
    card.className = 'skinCard' + (equipped ? ' equipped' : '') + (owned ? '' : ' locked');

    const cvs = document.createElement('canvas');
    cvs.width = 280; cvs.height = 300;
    card.appendChild(cvs);

    const nm = document.createElement('div');
    nm.className = 'sn'; nm.textContent = sk.name;
    card.appendChild(nm);

    const pr = document.createElement('div');
    pr.className = 'sp' + (owned ? ' owned' : '');
    pr.textContent = owned ? '已拥有' : sk.price + ' ◆';
    card.appendChild(pr);

    const btn = document.createElement('button');
    btn.className = 'sbtn' + (equipped ? ' equip' : '');
    if (equipped) { btn.textContent = '使用中'; btn.disabled = true; }
    else if (owned) { btn.textContent = '使用'; }
    else { btn.textContent = '解锁 ' + sk.price + ' ◆'; btn.disabled = Meta.dust < sk.price; }
    btn.addEventListener('click', () => {
      if (equipped) return;
      if (owned) {
        Meta.equip(sk.id);
        AudioSys.sClick();
        renderHangar(); updateTitleStats();
      } else if (Meta.buy(sk.id)) {
        Meta.equip(sk.id);
        AudioSys.sBuy();
        evaluateAchievements();
        renderHangar(); updateTitleStats();
      } else {
        AudioSys.sHit();
        toast('星尘不足');
      }
    });
    card.appendChild(btn);

    DOM.skinGrid.appendChild(card);
    drawSkinPreview(cvs, sk);
  });
}

function drawSkinPreview(cvs, sk) {
  const g = cvs.getContext('2d');
  g.clearRect(0, 0, 280, 300);
  g.save();
  g.translate(140, 150);
  g.scale(1.55, 1.55);
  // 光晕
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = .5;
  g.drawImage(glow(sk.body), -70, -70, 140, 140);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  // 火箭（与游戏内同一套画法，简版）
  g.fillStyle = sk.fin;
  g.beginPath(); g.moveTo(-14, 14); g.lineTo(-26, 30); g.lineTo(-10, 28); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(14, 14); g.lineTo(26, 30); g.lineTo(10, 28); g.closePath(); g.fill();
  const bg = g.createLinearGradient(-16, -30, 16, 30);
  bg.addColorStop(0, sk.body2); bg.addColorStop(.45, sk.body); bg.addColorStop(1, sk.fin);
  g.fillStyle = bg;
  g.beginPath();
  g.moveTo(0, -32);
  g.quadraticCurveTo(17, -14, 16, 12);
  g.quadraticCurveTo(15, 26, 0, 28);
  g.quadraticCurveTo(-15, 26, -16, 12);
  g.quadraticCurveTo(-17, -14, 0, -32);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.arc(0, -4, 9.5, 0, TAU);
  const wg = g.createRadialGradient(-3, -7, 1, 0, -4, 10);
  wg.addColorStop(0, '#fff'); wg.addColorStop(.5, '#bfe9ff'); wg.addColorStop(1, '#4a9fd8');
  g.fillStyle = wg; g.fill();
  g.restore();
}

/* ---- 成就面板 ---- */
function renderAchieve() {
  if (!DOM.achList) return;
  const s = achStats();
  let done = 0;
  DOM.achList.innerHTML = '';
  for (let i = 0; i < ACHIEVEMENTS.length; i++) {
    const a = ACHIEVEMENTS[i];
    const got = !!Meta.ach[a.id];
    if (got) done++;
    const cur = Math.min(a.target, Math.max(0, a.stat(s) | 0));
    const pct = Math.round(cur / a.target * 100);
    const card = document.createElement('div');
    card.className = 'achCard' + (got ? ' done' : '');
    card.innerHTML =
      '<div class="aico">' + a.icon + '</div>' +
      '<div class="abody">' +
        '<div class="anm">' + a.name + '<span class="arw">+' + a.reward + ' ◆</span></div>' +
        '<div class="ads">' + a.desc + '</div>' +
        '<div class="abar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="afoot"><span>' + (got ? '已达成' : cur + ' / ' + a.target + ' ' + a.unit) + '</span><b>' + (got ? '✓' : '') + '</b></div>' +
      '</div>';
    DOM.achList.appendChild(card);
  }
  DOM.achCount.textContent = done + ' / ' + ACHIEVEMENTS.length;
}

/* ---- 结算 ---- */
function showResult(reason) {
  const isRecord = G.isRecord;
  if (reason === 'time') {
    DOM.resTitle.textContent = '时间到';
    DOM.resSub.textContent = '3 分钟飞行结束 · 本局 ' + G.heightM + ' m';
  } else {
    DOM.resTitle.textContent = reason === 'fall' ? '坠入云海' : '护盾破碎';
    DOM.resSub.textContent = reason === 'fall' ? '踩空掉下去了，再来一次冲得更高' : '被雷暴击穿了，记得收集绿盾';
  }
  if (G.achDust > 0) DOM.resSub.textContent += ' · 成就 +' + G.achDust + ' ◆';
  DOM.newRecord.style.display = isRecord ? '' : 'none';
  DOM.resHeight.textContent = G.heightM + ' m';
  DOM.resBest.textContent = Meta.best + ' m';
  DOM.resGems.textContent = G.gemsGot;
  DOM.resDust.textContent = '+' + (G.lastDust || 0);
  DOM.reviveBtn.style.display = 'none';
  DOM.reviveBtn.disabled = false;
  G.achDust = 0;   // 成就奖励已在本次结算副标题展示；复活后的下一次结算只显示新增
  showModal('result');
  updateTitleStats();
  hintOnce('result', '星尘可换涂装与成就', { el: DOM.resDust }, 9000);

  if (reason !== 'time' && !G.reviveUsed) {
    Ads.canPlay(ok => {
      if (ok && G.state === 'dead' && !G.reviveUsed) {
        DOM.reviveBtn.style.display = '';
        hintOnce('revive', '看广告复活，继续本局', { el: DOM.reviveBtn }, 8000);
      }
    });
  }
}
function refreshAdBtn() {
  if (G.overReason === 'time') { DOM.reviveBtn.style.display = 'none'; return; }
  if (G.state === 'dead' && !G.reviveUsed) {
    Ads.canPlay(ok => { DOM.reviveBtn.style.display = ok ? '' : 'none'; });
  }
}

/* =====================================================================
   §11  流程控制
   ===================================================================== */
function startRun() {
  AudioSys.init(); AudioSys.resume(); AudioSys.startMusic(); AudioSys.intensity = 1;

  G.state = 'play';
  G.player = newPlayer();
  G.camY = -560;
  G.t = 0; G.menuT = 0;
  G.heightM = 0; G.bestM = Meta.best;
  G.shieldsLeft = 3;
  G.energy = 0;
  G.dashT = 0; G.boostT = 0; G.invT = 0;
  G.gemsGot = 0;
  G.stormsSmashed = 0;
  G.perfect = 0; G.combo = 0;
  G.bonusDust = 0; G.achDust = 0; G.paidDust = 0;
  G.nextMilestone = 250;
  G.zoneIdx = -1; G.zoneBanner = null;
  G.recordCelebrated = false; G.runCounted = false;
  G.reviveUsed = false;
  G.adUsed = 0;
  G.shakeT = 0; G.shakeMag = 0; G.flashT = 0;
  G.lastDust = 0;
  G.isRecord = false;
  G.runLeft = 180;
  G.overReason = '';
  G._timeShown = -1;
  G.tutGem = false;
  G.landed = false;
  G.moved = false;
  G.dashUsed = false;
  resetWorld();
  updateShieldUI(false);
  refreshHUD();
  showModal(null);
  keys.left = keys.right = false;
  if (DOM.timeVal) DOM.timeVal.textContent = '3:00';
  if (DOM.timeBox) DOM.timeBox.classList.remove('warn');

  // 首次游玩：分步互动引导（可跳过）；之后只留一句简短提示
  Guide.startIfNeeded();
  if (!Guide.on) {
    showTip(Meta.tut
      ? '左右移动 · 踩云跳高 · 收集晶片'
      : '<b>← →</b> 或 <b>A / D</b> 左右移动 · 落到云上会自动弹跳', Meta.tut ? 2600 : 4200);
  }
}

function doRevive() {
  if (G.reviveUsed || G.state !== 'dead') return;
  DOM.reviveBtn.disabled = true;
  Ads.play(ok => {
    DOM.reviveBtn.disabled = false;
    if (!ok) { toast('未看完广告，无法复活'); return; }
    if (G.state !== 'dead') return;   // 广告期间玩家已返回主菜单
    G.reviveUsed = true;
    G.state = 'play';
    G.boostT = 0;
    const P = G.player;
    P.alive = true;
    P.y = G.camY + 430;
    P.vy = -900;
    P.vx = 0;
    G.shieldsLeft = 3;
    updateShieldUI(true);
    G.invT = 2.2;
    G.energy = Math.max(G.energy, 40);
    // 清掉附近的雷暴
    G.storms = G.storms.filter(s => Math.abs(s.y - P.y) > 420);
    // 保底平台
    G.platforms.push({
      id: G.nextId++, x: P.x, y: P.y + 120, w: 200, h: 22, type: 'normal',
      baseX: P.x, phase: 0, amp: 0, speed: 0, used: false, broken: 0, t: 0
    });
    showModal(null);
    AudioSys.startMusic();
    AudioSys.sShield();
    toast('复活成功');
    showTip('护盾已回满 · 继续冲！', 1800);
    if (Guide.on) Guide.showStep();
  });
}

function pauseGame() {
  if (G.state !== 'play') return;
  G.state = 'pause';
  keys.left = keys.right = false;
  AudioSys.stopMusic();
  showModal('pause');
  Coach.hide();
}
function resumeGame() {
  if (G.state !== 'pause') return;
  G.state = 'play';
  AudioSys.startMusic();
  showModal(null);
  if (Guide.on) Guide.showStep();
}
function toMenu() {
  G.state = 'menu';
  G.camY = -560;
  G.sky = 0;
  G.player = null;
  G.trail.length = 0;
  G.shakeT = 0; G.shakeMag = 0; G.flashT = 0;
  G.dashT = 0; G.boostT = 0; G.invT = 0;
  G.combo = 0;
  G.zoneBanner = null;
  FX.clear();
  AudioSys.stopMusic();
  Coach.hide();
  showModal('title');
  updateTitleStats();
}

/* =====================================================================
   §12  输入
   ===================================================================== */
const keys = { left: false, right: false };

function jumpDash() {
  if (G.state !== 'play') return;
  if (G.energy < 100 || G.dashT > 0) return;
  G.dashUsed = true;
  G.energy = 0;
  G.dashT = 0.82;
  G.invT = 0.82;
  AudioSys.sDash();
  FX.ring(G.player.x, G.player.y, 'rgba(255,209,102,.95)', 20, 200, .5, 4);
  FX.burst(G.player.x, G.player.y + 26, '#ffd166', 20, 320, .6, 3.4);
  refreshHUD();
  if (!Guide.on && !Meta.tut) {
    Meta.tut = true; Meta.save();
    showTip('冲刺中<b>无敌</b> · 可以撞碎雷暴云', 2400);
  }
}

window.addEventListener('keydown', e => {
  AudioSys.init(); AudioSys.resume();
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; e.preventDefault(); }
  else if (k === ' ' || k === 'Spacebar') { e.preventDefault(); jumpDash(); }
  else if (k === 'Escape') {
    if (G.state === 'play') pauseGame();
    else if (G.state === 'pause') resumeGame();
    else if (G.state === 'menu') {
      if (DOM.hangar.style.display !== 'none' || DOM.howto.style.display !== 'none') showModal('title');
    }
  }
});
window.addEventListener('keyup', e => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
});
window.addEventListener('blur', () => {
  keys.left = keys.right = false;
  DOM.padL.classList.remove('active');
  DOM.padR.classList.remove('active');
  if (G.state === 'play') pauseGame();
});

function bindPad(el, dir) {
  let active = false;
  const on = e => {
    e.preventDefault();
    active = true;
    el.classList.add('active');
    if (dir < 0) keys.left = true; else keys.right = true;
    AudioSys.init(); AudioSys.resume();
  };
  const off = e => {
    if (!active) return;
    active = false;
    el.classList.remove('active');
    if (dir < 0) keys.left = false; else keys.right = false;
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
  window.addEventListener('pointerup', off);
}
bindPad(DOM.padL, -1);
bindPad(DOM.padR, 1);

DOM.dashBtn.addEventListener('pointerdown', e => { e.preventDefault(); AudioSys.init(); AudioSys.resume(); jumpDash(); });

/* =====================================================================
   §13  主循环
   ===================================================================== */
let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let hudAcc = 0;

function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;

  if (G.state === 'play') {
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 8) { update(STEP); acc -= STEP; }
  } else {
    acc = 0;
    if (G.state === 'menu') {
      G.menuT += dt;
      G.t += dt;
    } else if (G.state === 'dead') {
      // 死亡后背景粒子/震屏继续自然消散（否则会永远抖动）
      G.t += dt;
      FX.update(dt);
      if (G.shakeT > 0) G.shakeT = Math.max(0, G.shakeT - dt);
      if (G.flashT > 0) G.flashT = Math.max(0, G.flashT - dt * 2.2);
    }
  }

  // HUD 节流
  hudAcc += dt;
  if (hudAcc > 0.08) { hudAcc = 0; if (G.state === 'play' || G.state === 'pause') refreshHUD(); }

  if (DOM.timeVal) {
    const left = Math.max(0, Math.ceil(G.runLeft));
    if (left !== G._timeShown) {
      G._timeShown = left;
      DOM.timeVal.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      DOM.timeBox.classList.toggle('warn', left <= 30);
    }
  }

  Coach.tick(dt);
  render();
}

/* =====================================================================
   §14  绑定 & 启动
   ===================================================================== */
function fit() {
  const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  document.getElementById('stage').style.transform = 'scale(' + s + ')';
}
window.addEventListener('resize', fit);
fit();

DOM.startBtn.addEventListener('click', () => { AudioSys.init(); AudioSys.resume(); startRun(); });
DOM.againBtn.addEventListener('click', () => { startRun(); });
DOM.homeBtn.addEventListener('click', () => { toMenu(); });
DOM.reviveBtn.addEventListener('click', doRevive);
DOM.pauseBtn.addEventListener('click', () => { if (G.state === 'play') pauseGame(); else if (G.state === 'pause') resumeGame(); });
DOM.resumeBtn.addEventListener('click', resumeGame);
DOM.quitBtn.addEventListener('click', toMenu);

DOM.hangarBtn.addEventListener('click', () => { AudioSys.sClick(); renderHangar(); showModal('hangar'); });
DOM.hangarClose.addEventListener('click', () => { AudioSys.sClick(); showModal('title'); updateTitleStats(); });
DOM.achBtn.addEventListener('click', () => { AudioSys.sClick(); renderAchieve(); showModal('achieve'); });
DOM.achClose.addEventListener('click', () => { AudioSys.sClick(); showModal('title'); });
DOM.howBtn.addEventListener('click', () => { AudioSys.sClick(); showModal('howto'); });
DOM.howClose.addEventListener('click', () => { AudioSys.sClick(); showModal('title'); });

DOM.soundBtn.addEventListener('click', () => {
  AudioSys.init();
  Meta.muted = !Meta.muted;
  AudioSys.setMuted(Meta.muted);
  Meta.save();
  DOM.soundBtn.style.opacity = Meta.muted ? '.45' : '1';
  DOM.titleSound.textContent = '音效：' + (Meta.muted ? '关' : '开');
  if (!Meta.muted) AudioSys.sClick();
});
DOM.titleSound.addEventListener('click', () => DOM.soundBtn.click());

DOM.resetBtn.addEventListener('click', () => {
  Meta.best = 0; Meta.dust = 0; Meta.skin = 'classic'; Meta.owned = { classic: true };
  Meta.tut = false; Meta.ach = {}; Meta.runs = 0;
  Meta.save();
  store('guideDone', 0); store('guideStep', 0);
  ['menu', 'storm', 'boost', 'milestone', 'result', 'revive'].forEach(function (id) {
    store('hint_' + id, 0);
  });
  G.heightM = 0; G.bestM = 0; G.gemsGot = 0; G.stormsSmashed = 0;
  G.perfect = 0; G.combo = 0; G.bonusDust = 0; G.achDust = 0;
  G.zoneBanner = null;
  updateTitleStats();
  AudioSys.sClick();
  toast('记录已清除');
});

if (DOM.replayGuide) DOM.replayGuide.addEventListener('click', () => {
  store('guideDone', 0);
  store('guideStep', 0);
  Meta.tut = false; Meta.save();
  ['menu', 'storm', 'boost', 'milestone', 'result', 'revive'].forEach(function (id) {
    store('hint_' + id, 0);
  });
  AudioSys.sClick();
  toast('下次飞行将重看引导');
  showModal('title');
});

// 返回合集（4399 内嵌时隐藏）
(function initBackLink() {
  try {
    const on4399 = /(^|\.)[a-z0-9-]*4399[a-z0-9-]*\.(com|cn)$/i.test(location.hostname);
    const framed = window.top !== window.self;
    if (DOM.backLink && !on4399 && !framed) DOM.backLink.style.display = '';
  } catch (e) { /* iframe 跨域 = 保持隐藏 */ }
})();

// 启动
Meta.load();
AudioSys.muted = Meta.muted;
Ads.init();
updateTitleStats();
setShields(3);
refreshHUD();
DOM.soundBtn.style.opacity = Meta.muted ? '.45' : '1';
DOM.titleSound.textContent = '音效：' + (Meta.muted ? '关' : '开');
showModal('title');
requestAnimationFrame(loop);

/* 调试接口（控制台用） */
G.start = startRun;
G.revive = doRevive;
G.update = update;
G.debugWarp = function (m) {
  if (G.state !== 'play') return;
  m = Math.max(0, m | 0);
  const y = -m * PX_PER_M;
  G.player.x = 640;
  G.player.y = y;
  G.player.vx = 0;
  G.player.vy = -600;
  G.camY = y - 360;
  G.heightM = m;
  G.bestM = Math.max(G.bestM, m);
  G.sky = clamp(m / 900, 0, 1);
  G.platforms.length = 0;
  G.storms.length = 0;
  G.gems.length = 0;
  G.shields.length = 0;
  G.platforms.push({
    id: G.nextId++, x: 640, y: y + 150, w: 240, h: 22, type: 'normal',
    baseX: 640, phase: 0, amp: 0, speed: 0, used: false, broken: 0, t: 0
  });
  G.spawnTop = y - 100;
  ensureGeneration();
  refreshHUD();
};
window.RocketLeap = G;
window.RocketMeta = Meta;
window.RocketAudio = AudioSys;
window.RocketStart = startRun;
})();
