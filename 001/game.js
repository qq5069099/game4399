/* =====================================================================
   星核防线 · Neon Core
   ---------------------------------------------------------------------
   科幻肉鸽塔防 / 纯前端 / 零外部资源
   所有美术由 Canvas 程序化绘制，所有声音由 WebAudio 实时合成
   ===================================================================== */
(function () {
'use strict';

/* =====================================================================
   §0  基础工具
   ===================================================================== */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[(Math.random() * arr.length) | 0];
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/** '#rrggbb' -> 'r,g,b' 供 rgba 拼接 */
function rgbOf(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
}
const rgbCache = new Map();
function C(hex, a) { // color with alpha
  let r = rgbCache.get(hex);
  if (!r) { r = rgbOf(hex); rgbCache.set(hex, r); }
  return 'rgba(' + r + ',' + a + ')';
}
function fmt(n) {
  n = Math.round(n);
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  return '' + n;
}
function store(k, v) {
  try {
    if (v === undefined) { const s = localStorage.getItem('neoncore_' + k); return s === null ? null : JSON.parse(s); }
    localStorage.setItem('neoncore_' + k, JSON.stringify(v));
  } catch (e) { return null; }
}

/* 预渲染发光贴图（比 shadowBlur 快数十倍） */
const glowCache = new Map();
function glow(hex, soft) {
  const key = hex + (soft ? 's' : '');
  if (glowCache.has(key)) return glowCache.get(key);
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (soft) {
    gr.addColorStop(0, C(hex, .55));
    gr.addColorStop(.45, C(hex, .22));
    gr.addColorStop(1, C(hex, 0));
  } else {
    gr.addColorStop(0, C(hex, 1));
    gr.addColorStop(.22, C(hex, .8));
    gr.addColorStop(.5, C(hex, .30));
    gr.addColorStop(1, C(hex, 0));
  }
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  glowCache.set(key, cv);
  return cv;
}

/* =====================================================================
   §1  游戏数据表
   ===================================================================== */

const TOWERS = {
  pulse: {
    id: 'pulse', name: '脉冲炮', key: '1', cost: 80, color: '#2ef2ff',
    desc: '高频单体射击，性价比之王',
    dmg: 14, rate: 2.2, range: 155, bs: 1050, kind: 'bullet'
  },
  frost: {
    id: 'frost', name: '冰霜阵列', key: '2', cost: 140, color: '#7fd4ff',
    desc: '范围冰雾，大幅减速敌人',
    dmg: 12, rate: 0.9, range: 145, bs: 600, kind: 'frost',
    aoe: 64, slow: 0.52, slowDur: 1.8
  },
  tesla: {
    id: 'tesla', name: '电弧塔', key: '3', cost: 190, color: '#ffe45c',
    desc: '闪电连锁，最多命中 3 个目标',
    dmg: 21, rate: 1.0, range: 155, kind: 'chain', chain: 3, chainRange: 118
  },
  rail: {
    id: 'rail', name: '磁轨炮', key: '4', cost: 245, color: '#ff3d9a',
    desc: '穿透直线，无视一半护甲',
    dmg: 80, rate: 0.48, range: 238, kind: 'rail', pierceArmor: 0.5
  },
  missile: {
    id: 'missile', name: '导弹巢', key: '5', cost: 265, color: '#ffa03d',
    desc: '追踪导弹，爆炸范围伤害',
    dmg: 48, rate: 0.55, range: 222, bs: 460, kind: 'missile', aoe: 82
  }
};
const TOWER_IDS = Object.keys(TOWERS);

const ENEMIES = {
  crawler: { name: '爬行体', hp: 46, speed: 150, reward: 7, armor: 0, r: 11, color: '#b06bff', shape: 'tri' },
  swarm: { name: '蜂群', hp: 26, speed: 182, reward: 5, armor: 0, r: 8, color: '#3dffa0', shape: 'diamond' },
  brute: { name: '装甲兵', hp: 180, speed: 80, reward: 14, armor: 4, r: 17, color: '#4a7dff', shape: 'square' },
  warden: { name: '护盾者', hp: 130, speed: 96, reward: 16, armor: 1, r: 15, color: '#ff8a3d', shape: 'hex', shield: 78, regen: 16 },
  bomber: { name: '自爆虫', hp: 92, speed: 122, reward: 11, armor: 0, r: 13, color: '#ff4d5e', shape: 'circle', coreDmg: 4 },
  boss: { name: '毁灭者', hp: 600, speed: 60, reward: 100, armor: 3, r: 32, color: '#ff2d7a', shape: 'boss', coreDmg: 18 }
};

/* 5 波短局编排：每波若干组 {t:类型, n:数量, g:间隔秒} */
const WAVES = [
  [{ t: 'crawler', n: 3, g: 0.7 }, { t: 'swarm', n: 2, g: 0.4 }],
  [{ t: 'crawler', n: 2, g: 0.5 }, { t: 'brute', n: 1, g: 0.9 }, { t: 'swarm', n: 2, g: 0.28 }],
  [{ t: 'warden', n: 1, g: 0.9 }, { t: 'bomber', n: 1, g: 0.55 }, { t: 'crawler', n: 4, g: 0.38 }],
  [{ t: 'brute', n: 1, g: 0.75 }, { t: 'warden', n: 1, g: 0.85 }, { t: 'swarm', n: 2, g: 0.24 }],
  [{ t: 'boss', n: 1, g: 1 }, { t: 'bomber', n: 1, g: 0.55 }, { t: 'crawler', n: 2, g: 0.38 }]
];

/* ---- 无尽模式：5 波主线之后按公式生成 ---- */
function getWaveGroups(w) {
  if (w <= WAVES.length) return WAVES[w - 1] || null;
  const k = w - WAVES.length;                 // 1,2,3...
  const g = [
    { t: 'swarm', n: 14 + Math.floor(k * 1.4), g: Math.max(0.14, 0.30 - k * 0.004) },
    { t: 'crawler', n: 8 + Math.floor(k * 0.8), g: Math.max(0.2, 0.36 - k * 0.004) },
    { t: 'brute', n: 4 + Math.floor(k * 0.45), g: 0.75 },
    { t: 'warden', n: 3 + Math.floor(k * 0.35), g: 0.85 },
    { t: 'bomber', n: 4 + Math.floor(k * 0.35), g: 0.6 }
  ];
  if (k % 2 === 0) g.push({ t: 'boss', n: 1 + Math.floor(k / 15), g: 1.4 });
  return g;
}

/** 血量倍率：5 波主线 1.15^(n-1)，无尽每波再 ×1.085，避免瞬间失控 */
function hpMultiplier(w) {
  const capped = Math.min(w, WAVES.length);
  return Math.pow(1.15, capped - 1) * Math.pow(1.085, Math.max(0, w - WAVES.length));
}

/* 肉鸽强化卡池 */
const CARDS = [
  { id: 'atk', name: '过载协议', rar: '稀有', color: '#ff3d9a',
    desc: '所有防御塔伤害 <b>+18%</b>', apply: g => g.mods.dmg += 0.18 },
  { id: 'spd', name: '超频冷却', rar: '稀有', color: '#ff3d9a',
    desc: '所有防御塔攻击速度 <b>+15%</b>', apply: g => g.mods.rate += 0.15 },
  { id: 'gold', name: '战争经济', rar: '普通', color: '#3dffa0',
    desc: '金币收益 <b>+25%</b>', apply: g => g.mods.gold += 0.25 },
  { id: 'slow', name: '绝对零度', rar: '普通', color: '#7fd4ff',
    desc: '减速效果 <b>+35%</b>，持续时间 +40%', apply: g => { g.mods.slow += 0.35; g.mods.slowDur += 0.4; } },
  { id: 'range', name: '校准阵列', rar: '普通', color: '#ffe45c',
    desc: '所有防御塔射程 <b>+16%</b>', apply: g => g.mods.range += 0.16 },
  { id: 'crit', name: '精准打击', rar: '史诗', color: '#a06bff',
    desc: '<b>12%</b> 概率造成 <b>3 倍</b>伤害', apply: g => g.mods.crit += 0.12 },
  { id: 'splash', name: '扩散弹头', rar: '史诗', color: '#a06bff',
    desc: '所有攻击附带 <b>30%</b> 范围溅射', apply: g => g.mods.splash += 0.30 },
  { id: 'repair', name: '纳米修复', rar: '普通', color: '#3dffa0',
    desc: '立即回复星核 <b>20</b> 点，之后每波回复 3 点', apply: g => { g.healNow(20); g.mods.regen += 3; } },
  { id: 'cash', name: '紧急拨款', rar: '普通', color: '#ffc94d',
    desc: '立即获得 <b>260</b> 金币', apply: g => g.addGold(260) },
  { id: 'discount', name: '量产工艺', rar: '稀有', color: '#ff3d9a',
    desc: '建造与升级费用 <b>-18%</b>', apply: g => g.mods.cost += 0.18 },
  { id: 'bounty', name: '悬赏令', rar: '普通', color: '#ffc94d',
    desc: '每波结束额外获得 <b>70</b> 金币', apply: g => g.mods.waveGold += 70 },
  { id: 'armor', name: '穿甲弹芯', rar: '稀有', color: '#4a7dff',
    desc: '无视敌人 <b>60%</b> 护甲', apply: g => g.mods.pierce += 0.6 },
  { id: 'hp', name: '能量壁垒', rar: '史诗', color: '#a06bff',
    desc: '星核最大生命 <b>+30</b> 并回满', apply: g => { g.maxHp += 30; g.hp = g.maxHp; } },
  { id: 'freeze', name: '时滞力场', rar: '史诗', color: '#7fd4ff',
    desc: '每 <b>8 秒</b>自动冻结全场敌人 1 秒', apply: g => g.mods.stasis = 1 },
  { id: 'overload', name: '超载核心', rar: '史诗', color: '#ff2d7a',
    desc: '伤害 <b>+40%</b>，但攻速 <b>-15%</b>', apply: g => { g.mods.dmg += 0.40; g.mods.rate -= 0.15; } },
  { id: 'boom', name: '连锁爆炸', rar: '史诗', color: '#ffa03d',
    desc: '敌人死亡时爆炸，对周围造成 <b>35</b> 点伤害', apply: g => g.mods.boom += 1 },
  { id: 'refund', name: '回收协议', rar: '稀有', color: '#3dffa0',
    desc: '出售防御塔返还 <b>100%</b> 投资', apply: g => { g.mods.refund = 1; } },
  { id: 'greed', name: '贪婪之眼', rar: '稀有', color: '#ffc94d',
    desc: '金币收益 <b>+45%</b>，但星核上限 <b>-8</b>', apply: g => {
      g.mods.gold += 0.45;
      g.maxHp = Math.max(40, g.maxHp - 8);
      g.hp = Math.min(g.hp, g.maxHp);
    } }
];

/* =====================================================================
   §1.5  局外成长：星核碎片 + 永久强化
   ===================================================================== */
const META_UPGRADES = [
  { id: 'gold', name: '战备资金', desc: '开局额外金币', base: 60, max: 5,
    eff: v => '+' + (v * 60) },
  { id: 'hp', name: '核心装甲', desc: '星核生命上限', base: 60, max: 5,
    eff: v => '+' + (v * 12) },
  { id: 'dmg', name: '火控算法', desc: '全塔伤害', base: 80, max: 5,
    eff: v => '+' + (v * 6) + '%' },
  { id: 'rate', name: '过载冷却', desc: '全塔攻速', base: 80, max: 5,
    eff: v => '+' + (v * 5) + '%' },
  { id: 'cost', name: '量产工艺', desc: '建造费用', base: 70, max: 5,
    eff: v => '-' + (v * 4) + '%' }
];

const Meta = {
  shards: 0,
  lv: { gold: 0, hp: 0, dmg: 0, rate: 0, cost: 0 },

  load() {
    this.shards = Math.max(0, +(store('shards') || 0) | 0);
    const lv = store('metaLv');
    if (lv && typeof lv === 'object') {
      for (const k in this.lv) this.lv[k] = clamp(+(lv[k] || 0) | 0, 0, 5);
    }
  },
  save() {
    store('shards', this.shards);
    store('metaLv', this.lv);
  },
  /** 一局结束能拿多少碎片 */
  rewardFor(wave, kills) {
    return Math.max(1, Math.floor(8 + wave * 3 + kills * 0.35));
  },
  add(n) { this.shards = Math.max(0, this.shards + n); this.save(); },
  costOf(id) {
    const u = META_UPGRADES.find(x => x.id === id);
    if (!u) return 0;
    return Math.round(u.base * (this.lv[id] + 1) * 0.8);
  },
  buy(id) {
    const u = META_UPGRADES.find(x => x.id === id);
    if (!u || this.lv[id] >= u.max) return false;
    const c = this.costOf(id);
    if (this.shards < c) return false;
    this.shards -= c;
    this.lv[id]++;
    this.save();
    return true;
  },
  reset() {
    let refund = 0;
    for (const u of META_UPGRADES) {
      for (let l = 0; l < this.lv[u.id]; l++) refund += Math.round(u.base * (l + 1) * 0.8);
      this.lv[u.id] = 0;
    }
    this.add(Math.floor(refund * 0.5));
    return refund;
  },
  /** 开新局时应用永久加成 */
  applyTo(g) {
    g.gold += this.lv.gold * 60;
    g.maxHp += this.lv.hp * 12;
    g.hp = g.maxHp;
    g.mods.dmg += this.lv.dmg * 0.06;
    g.mods.rate += this.lv.rate * 0.05;
    g.mods.cost += this.lv.cost * 0.04;
  }
};

/* =====================================================================
   §2  程序化音频引擎（BGM 合成器 + 音效）
   ===================================================================== */
const AudioSys = {
  ctx: null, master: null, mus: null, sfx: null, delay: null,
  ready: false, muted: false, vol: 0.7,
  intensity: 0, _step: 0, _next: 0, _timer: null,
  BPM: 112, _lastSfx: {},
  _chords: [
    { root: 110.00, notes: [220.00, 261.63, 329.63, 440.00] }, // Am
    { root: 87.31, notes: [174.61, 220.00, 261.63, 349.23] }, // F
    { root: 130.81, notes: [261.63, 329.63, 392.00, 523.25] }, // C
    { root: 98.00, notes: [196.00, 246.94, 293.66, 392.00] }  // G
  ],

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.master.connect(c.destination);

    this.mus = c.createGain(); this.mus.gain.value = 0.30; this.mus.connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.70; this.sfx.connect(this.master);

    // 音乐用反馈延迟做空间感
    this.delay = c.createDelay(1.2);
    this.delay.delayTime.value = (60 / this.BPM) * 0.75;
    const fb = c.createGain(); fb.gain.value = 0.32;
    const dOut = c.createGain(); dOut.gain.value = 0.55;
    this.delay.connect(fb); fb.connect(this.delay);
    this.delay.connect(dOut); dOut.connect(this.mus);

    // 噪声源
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.ready = true;
  },

  resume() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  setVol(v) {
    this.vol = v;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.02);
  },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.02);
  },
  setIntensity(n) {
    if (this.intensity === n) return;
    this.intensity = n;
    if (!this.ready) return;
    const target = n === 0 ? 0.24 : n === 1 ? 0.32 : 0.42;
    this.mus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.5);
  },

  /* ---- 乐句调度 ---- */
  startMusic() {
    if (!this.ready || this._timer) return;
    this._step = 0;
    this._next = this.ctx.currentTime + 0.08;
    this._timer = setInterval(() => this._tick(), 25);
  },
  stopMusic() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },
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
    const bar = (step / 16) | 0;
    const ch = this._chords[bar % 4];
    const s = step % 16;
    const I = this.intensity;

    // 铺底 Pad（每小节起始）
    if (s === 0) {
      for (let i = 0; i < 3; i++) {
        this._mTone(ch.notes[i] * 0.5, 'triangle', t, 2.3, 0.055 + I * 0.012, 0.35, true);
      }
    }
    // 低音
    const bassPat = [0, 0, 6, 0, 0, 6, 0, 6, 0, 0, 6, 0, 0, 6, 0, 3];
    if (bassPat[s] > 0) {
      this._mTone(ch.root * (s === 15 ? 1.5 : 1), 'sawtooth', t, 0.24, 0.16 + I * 0.05, 700, false);
    }
    if (I >= 1) {
      // 琶音
      if (s % 2 === 0 || I >= 2) {
        const idx = (s * 3 + bar) % 4;
        const oct = (s % 8 === 0) ? 2 : 1;
        this._mTone(ch.notes[idx] * oct, 'square', t, 0.16, 0.052, 2100, true);
      }
      // 底鼓
      if (s === 0 || s === 8 || (I >= 2 && s === 11)) this._kick(t, I >= 2 ? 0.42 : 0.32);
      // 军鼓
      if (s === 4 || s === 12) this._snare(t, 0.16);
      // 踩镲
      if (s % 4 === 2) this._hat(t, 0.055);
      if (I >= 2 && s % 2 === 1) this._hat(t, 0.032);
    }
  },

  _mTone(freq, type, t, dur, vol, cut, echo) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.Q.value = 0.9;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.mus);
    if (echo) g.connect(this.delay);
    o.start(t); o.stop(t + dur + 0.05);
  },
  _kick(t, v) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    o.connect(g); g.connect(this.mus);
    o.start(t); o.stop(t + 0.24);
  },
  _snare(t, v) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t); s.stop(t + 0.16);
  },
  _hat(t, v) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'highpass'; f.frequency.value = 7200;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t, Math.random() * 0.5); s.stop(t + 0.06);
  },

  /* ---- 音效基元 ---- */
  _t(o) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const freq = o.freq || 440, dur = o.dur || 0.2, vol = o.vol || 0.2;
    const type = o.type || 'sine', atk = o.atk || 0.006;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(18, freq * o.slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.cut) {
      const f = c.createBiquadFilter();
      f.type = o.ftype || 'lowpass';
      f.frequency.setValueAtTime(o.cut, t); f.Q.value = o.q || 1;
      if (o.cutTo) f.frequency.exponentialRampToValueAtTime(o.cutTo, t + dur);
      osc.connect(f); node = f;
    }
    node.connect(g); g.connect(o.dest || this.sfx);
    osc.start(t); osc.stop(t + dur + 0.03);
  },
  _n(o) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + (o.delay || 0);
    const dur = o.dur || 0.3, vol = o.vol || 0.2;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = o.ftype || 'bandpass';
    f.frequency.setValueAtTime(o.freq || 1200, t);
    f.Q.value = o.q || 1;
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(o.dest || this.sfx);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.03);
  },
  _throttle(name, ms) {
    const now = performance.now();
    if (this._lastSfx[name] && now - this._lastSfx[name] < ms) return false;
    this._lastSfx[name] = now; return true;
  },

  /* ---- 具体音效 ---- */
  sPulse() {
    if (!this._throttle('p', 55)) return;
    this._t({ freq: 1180, slide: 0.55, dur: 0.075, vol: 0.075, type: 'square', cut: 3800 });
    this._t({ freq: 1760, slide: 0.4, dur: 0.05, vol: 0.035, type: 'sawtooth', cut: 5000 });
  },
  sFrost() {
    if (!this._throttle('f', 90)) return;
    this._n({ freq: 2600, freqTo: 900, dur: 0.24, vol: 0.10, ftype: 'bandpass', q: 2.2 });
    this._t({ freq: 520, slide: 1.8, dur: 0.16, vol: 0.05, type: 'sine' });
  },
  sTesla() {
    if (!this._throttle('t', 80)) return;
    this._n({ freq: 4200, freqTo: 1600, dur: 0.13, vol: 0.10, ftype: 'highpass', q: 1 });
    this._t({ freq: 240, slide: 2.4, dur: 0.10, vol: 0.07, type: 'sawtooth', cut: 3000 });
  },
  sRail() {
    this._t({ freq: 1500, slide: 0.14, dur: 0.30, vol: 0.13, type: 'sawtooth', cut: 5200, cutTo: 400 });
    this._n({ freq: 5200, freqTo: 700, dur: 0.26, vol: 0.10, ftype: 'highpass', q: 0.8 });
    this._t({ freq: 68, dur: 0.34, vol: 0.14, type: 'sine', slide: 0.6 });
  },
  sMissile() {
    if (!this._throttle('m', 90)) return;
    this._n({ freq: 700, freqTo: 2400, dur: 0.22, vol: 0.085, ftype: 'bandpass', q: 1.6 });
    this._t({ freq: 210, slide: 2.6, dur: 0.20, vol: 0.06, type: 'triangle' });
  },
  sHit() {
    if (!this._throttle('h', 40)) return;
    this._t({ freq: 320, slide: 0.5, dur: 0.05, vol: 0.05, type: 'triangle' });
  },
  sExplode() {
    if (!this._throttle('e', 55)) return;
    this._n({ freq: 900, freqTo: 90, dur: 0.34, vol: 0.20, ftype: 'lowpass', q: 1.2 });
    this._t({ freq: 120, slide: 0.3, dur: 0.30, vol: 0.16, type: 'sine' });
  },
  sKill() {
    if (!this._throttle('k', 60)) return;
    this._t({ freq: 660, slide: 0.6, dur: 0.09, vol: 0.05, type: 'triangle' });
  },
  sCoin() {
    if (!this._throttle('c', 45)) return;
    this._t({ freq: 1560, dur: 0.055, vol: 0.045, type: 'square', cut: 5200 });
    this._t({ freq: 2340, dur: 0.065, vol: 0.035, type: 'square', cut: 6400, atk: 0.03 });
  },
  sBuild() {
    this._t({ freq: 180, slide: 3.2, dur: 0.20, vol: 0.10, type: 'square', cut: 2600 });
    this._n({ freq: 1600, freqTo: 3400, dur: 0.18, vol: 0.06, ftype: 'bandpass' });
    this._t({ freq: 880, dur: 0.14, vol: 0.05, type: 'triangle', atk: 0.08 });
  },
  sUpgrade() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this._t({ freq: f, dur: 0.13, vol: 0.06, type: 'square', cut: 4200, atk: 0.02 + i * 0.055 });
    });
    if (this.ready) {
      const c = this.ctx, t = c.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'square'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.055, t + i * 0.055 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.055 + 0.13);
        o.connect(g); g.connect(this.sfx); o.start(t + i * 0.055); o.stop(t + i * 0.055 + 0.16);
      });
    }
  },
  sSell() {
    this._t({ freq: 600, slide: 0.4, dur: 0.18, vol: 0.09, type: 'triangle' });
    this.sCoin();
  },
  sError() {
    this._t({ freq: 190, dur: 0.10, vol: 0.10, type: 'square', cut: 900 });
    this._t({ freq: 150, dur: 0.14, vol: 0.09, type: 'square', cut: 700, atk: 0.07 });
  },
  sClick() {
    this._t({ freq: 900, slide: 1.35, dur: 0.045, vol: 0.05, type: 'square', cut: 4000 });
  },
  sWave() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    [330, 415, 495].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t + i * 0.045);
      o.frequency.exponentialRampToValueAtTime(f * 1.5, t + i * 0.045 + 0.5);
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 2200;
      g.gain.setValueAtTime(0.0001, t + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.055, t + i * 0.045 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.045 + 0.55);
      o.connect(fl); fl.connect(g); g.connect(this.sfx);
      o.start(t + i * 0.045); o.stop(t + i * 0.045 + 0.6);
    });
  },
  sBoss() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(64, t);
    o.frequency.linearRampToValueAtTime(42, t + 1.2);
    f.type = 'lowpass'; f.frequency.setValueAtTime(360, t); f.Q.value = 6;
    f.frequency.exponentialRampToValueAtTime(180, t + 1.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.20, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
    o.connect(f); f.connect(g); g.connect(this.sfx);
    o.start(t); o.stop(t + 1.4);
    this._n({ freq: 420, freqTo: 70, dur: 1.1, vol: 0.13, ftype: 'lowpass' });
  },
  sLose() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    [440, 349, 262, 175].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = f;
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1400;
      g.gain.setValueAtTime(0.0001, t + i * 0.19);
      g.gain.exponentialRampToValueAtTime(0.10, t + i * 0.19 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.19 + 0.42);
      o.connect(fl); fl.connect(g); g.connect(this.sfx);
      o.start(t + i * 0.19); o.stop(t + i * 0.19 + 0.46);
    });
    this._n({ freq: 900, freqTo: 60, dur: 1.3, vol: 0.14, ftype: 'lowpass' });
  },
  sWin() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.09, t + i * 0.11 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.7);
      o.connect(g); g.connect(this.sfx);
      o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.75);
    });
  },
  sCoreHit() {
    this._n({ freq: 300, freqTo: 60, dur: 0.55, vol: 0.22, ftype: 'lowpass' });
    this._t({ freq: 90, slide: 0.45, dur: 0.5, vol: 0.16, type: 'sawtooth', cut: 700 });
  }
};

/* =====================================================================
   §3  粒子 / 飘字 / 屏幕震动
   ===================================================================== */
const FX = {
  parts: [], texts: [], rings: [], bolts: [],
  shakeT: 0, shakeMag: 0, flashT: 0,

  clear() { this.parts.length = 0; this.texts.length = 0; this.rings.length = 0; this.bolts.length = 0; },

  burst(x, y, color, n, spd, life, size) {
    n = n || 10; spd = spd || 150; life = life || 0.5; size = size || 3;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(spd * 0.25, spd);
      this.parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: rand(life * 0.55, life), max: life,
        color, size: rand(size * 0.55, size), drag: rand(2.5, 5), grav: 0
      });
    }
  },
  spark(x, y, color, n, dir, spread, spd, life) {
    for (let i = 0; i < (n || 5); i++) {
      const a = dir + rand(-spread, spread), v = rand(spd * 0.4, spd);
      this.parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: rand((life || 0.3) * 0.5, life || 0.3), max: life || 0.3,
        color, size: rand(1.4, 3.2), drag: 6, grav: 0
      });
    }
  },
  ring(x, y, color, r0, r1, dur, lw) {
    this.rings.push({ x, y, color, r0, r1, t: 0, dur: dur || 0.4, lw: lw || 2.5 });
  },
  bolt(x1, y1, x2, y2, color, dur, seg) {
    this.bolts.push({ x1, y1, x2, y2, color, t: 0, dur: dur || 0.14, seg: seg || 7, seed: Math.random() * 999 });
  },
  text(x, y, str, color, size, vy) {
    this.texts.push({ x, y, str, color, size: size || 14, t: 0, dur: 0.75, vy: vy === undefined ? -52 : vy });
  },
  shake(mag, time) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeT = Math.max(this.shakeT, time || 0.18);
  },
  flash(a) { this.flashT = a; },

  update(dt) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) { P.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    const T = this.texts;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i]; t.t += dt;
      if (t.t >= t.dur) { T.splice(i, 1); continue; }
      t.y += t.vy * dt; t.vy *= Math.exp(-2.2 * dt);
    }
    const R = this.rings;
    for (let i = R.length - 1; i >= 0; i--) {
      const r = R[i]; r.t += dt;
      if (r.t >= r.dur) R.splice(i, 1);
    }
    const B = this.bolts;
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i]; b.t += dt;
      if (b.t >= b.dur) B.splice(i, 1);
    }
    if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeMag = 0; }
    if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt * 2.6);
  },

  drawParts(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    const P = this.parts;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      const k = p.life / p.max;
      ctx.globalAlpha = k;
      const g = glow(p.color);
      const s = p.size * (0.6 + k * 1.5) * 4;
      ctx.drawImage(g, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  drawRings(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const k = r.t / r.dur;
      const rr = lerp(r.r0, r.r1, easeOut(k));
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lw * (1 - k * 0.6);
      ctx.beginPath(); ctx.arc(r.x, r.y, rr, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  drawBolts(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      const k = 1 - b.t / b.dur;
      const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      ctx.globalAlpha = k;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1);
      let sd = b.seed;
      for (let s = 1; s < b.seg; s++) {
        const f = s / b.seg;
        sd = (sd * 9301 + 49297) % 233280;
        const j = (sd / 233280 - 0.5) * 16 * (1 - Math.abs(f - 0.5) * 2) * k;
        ctx.lineTo(lerp(b.x1, b.x2, f) + nx * j, lerp(b.y1, b.y2, f) + ny * j);
      }
      ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.globalAlpha = k * 0.45; ctx.lineWidth = 5; ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  drawTexts(ctx) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i];
      const k = 1 - t.t / t.dur;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.font = '800 ' + t.size + 'px Bahnschrift, Consolas, monospace';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.65)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
};

/* =====================================================================
   §3.5  4399 激励视频广告接入
   ---------------------------------------------------------------------
   兼容两代 SDK：
     A. 原创平台 h5mini-2.0 —— window.h5api.canPlayAd / playAd
     B. 开放平台 V2 —— sdkInstance.createRewardedVideoAd({...})
   不在 4399 域名下时自动进入 demo 模式（本地可完整体验流程）。
   所有入口失败均静默降级，绝不阻塞游戏。
   ===================================================================== */
const Ads = {
  sdk: null,          // 'h5api' | 'v2' | 'custom' | 'demo' | 'none'
  remain: -1,
  loading: false,
  v2: null,
  _ad: null,
  _busy: false,
  DAILY_HINT: 10,

  is4399() {
    const h = (location.hostname || '').toLowerCase();
    return /(^|\.)4399\.(com|cn)$/.test(h) || /(^|\.)4399\./i.test(location.href);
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
    const fail = () => { this.loading = false; this.sdk = 'none'; refreshAdUI(); };
    const next = () => {
      if (i >= urls.length) { fail(); return; }
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = () => {
        this.loading = false;
        if (window.h5api && typeof window.h5api.playAd === 'function') this.sdk = 'h5api';
        else { this.sdk = 'none'; }
        refreshAdUI();
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
    setTimeout(() => { if (!this.sdk) fail(); }, 6000);
  },

  /** cb(available:boolean, remain:number) */
  canPlay(cb) {
    this.init();
    if (this.sdk === 'demo') { cb(true, 99); return; }
    if (this.sdk === 'h5api') {
      let done = false;
      const fin = (ok, r) => { if (done) return; done = true; clearTimeout(t); cb(ok, r); };
      const t = setTimeout(() => fin(false, 0), 4000);
      try {
        window.h5api.canPlayAd(function (d) {
          const ok = !!(d && (d.canPlayAd || (d.remain | 0) > 0));
          Ads.remain = d && d.remain != null ? d.remain : -1;
          fin(ok, Ads.remain);
        });
      } catch (e) { fin(false, 0); }
      return;
    }
    if (this.sdk === 'v2' || this.sdk === 'custom') { cb(true, -1); return; }
    cb(false, 0);
  },

  /** cb(success:boolean) */
  play(cb) {
    this.init();
    if (this._busy) { cb(false); return; }
    this._busy = true;
    const done = ok => { this._busy = false; if (cb) cb(ok); };

    if (this.sdk === 'demo') {
      setTimeout(() => done(true), 1500);
      return;
    }

    if (this.sdk === 'h5api') {
      let settled = false;
      const fin = ok => { if (settled) return; settled = true; clearTimeout(t); if (ok) this.remain = Math.max(0, this.remain - 1); done(ok); };
      const t = setTimeout(() => fin(false), 180000);
      try {
        window.h5api.playAd(function (o) {
          const c = o && o.code;
          if (c === 10001) fin(true);
          else if (c === 10010 || (c && c !== 10000)) fin(false);
          // 10000 = 开始播放，继续等待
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
            adPosition: 'neoncore_reward',
            onComplete: r => fin(!!(r && r.data && r.data.isCompleted)),
            onError: e => fin(false),
            onClose: r => { if (!settled) setTimeout(() => fin(false), 700); }
          });
        }
        if (!this._ad) { fin(false); return; }
        this._ad.load(r => {
          if (!r || r.code !== 0) { fin(false); return; }
          this._ad.show({ adPosition: 'neoncore_reward' }, r2 => {
            if (r2 && r2.code === 0) { /* 已展示，等待 onComplete */ }
            else fin(false);
          });
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'custom') {
      try {
        window.NeonAds.play(ok => done(!!ok));
      } catch (e) { done(false); }
      return;
    }

    done(false);
  }
};

/* =====================================================================
   §4  地图生成（蛇形能量通道 + 塔位）
   ===================================================================== */
function hexPath(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = rot + i * TAU / 6 - Math.PI / 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}
function polyPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function roundCorners(raw, radius) {
  if (raw.length < 3) return raw.slice();
  const out = [{ x: raw[0].x, y: raw[0].y }];
  for (let i = 1; i < raw.length - 1; i++) {
    const p0 = raw[i - 1], p1 = raw[i], p2 = raw[i + 1];
    const d1 = dist(p0.x, p0.y, p1.x, p1.y);
    const d2 = dist(p1.x, p1.y, p2.x, p2.y);
    const r = Math.min(radius, d1 / 2 - 1, d2 / 2 - 1);
    if (r < 3) { out.push({ x: p1.x, y: p1.y }); continue; }
    const a = { x: p1.x + (p0.x - p1.x) / d1 * r, y: p1.y + (p0.y - p1.y) / d1 * r };
    const b = { x: p1.x + (p2.x - p1.x) / d2 * r, y: p1.y + (p2.y - p1.y) / d2 * r };
    const N = 9;
    for (let s = 0; s <= N; s++) {
      const t = s / N, u = 1 - t;
      out.push({
        x: u * u * a.x + 2 * u * t * p1.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * p1.y + t * t * b.y
      });
    }
  }
  const last = raw[raw.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

function distToSeg(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - a.x) * dx + (py - a.y) * dy) / L2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

function buildMap() {
  const dir = Math.random() < 0.5 ? 1 : -1;
  const xL = 200, xR = 1080;
  // 3 车道：路线短（约 3000px）、塔位少，节奏更紧张；4 车道：标准
  const laneCount = Math.random() < 0.35 ? 3 : 4;
  const TOPY = 160, BOTY = 500;
  const yLanes = [];
  for (let i = 0; i < laneCount; i++) {
    yLanes.push(TOPY + (BOTY - TOPY) * i / (laneCount - 1) + rand(-5, 5));
  }
  const startX = dir > 0 ? -130 : 1410;

  const raw = [{ x: startX, y: yLanes[0] }];
  let lastRight = false;
  for (let i = 0; i < laneCount; i++) {
    const goingRight = dir > 0 ? (i % 2 === 0) : (i % 2 === 1);
    const endX = goingRight ? xR : xL;
    raw.push({ x: endX, y: yLanes[i] });
    if (i < laneCount - 1) raw.push({ x: endX, y: yLanes[i + 1] });
    lastRight = goingRight;
  }
  const coreX = lastRight ? xR + 52 : xL - 52;
  raw.push({ x: coreX, y: yLanes[laneCount - 1] });

  const pts = roundCorners(raw, 46);

  // 累积弧长
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
  const total = cum[cum.length - 1];

  const core = { x: coreX, y: yLanes[laneCount - 1] };

  // ---- 塔位 ----
  const rowY = [yLanes[0] - 62];
  for (let i = 0; i < laneCount - 1; i++) rowY.push((yLanes[i] + yLanes[i + 1]) / 2);
  rowY.push(yLanes[laneCount - 1] + 62);

  const spots = [];
  for (let r = 0; r < rowY.length; r++) {
    const off = (r % 2) * 54;
    for (let x = 262 + off; x <= 1024; x += 108) {
      if (distToPath(x, rowY[r], pts) < 54) continue;
      if (dist(x, rowY[r], core.x, core.y) < 92) continue;
      let ok = true;
      for (const s of spots) if (dist2(x, rowY[r], s.x, s.y) < 88 * 88) { ok = false; break; }
      if (!ok) continue;
      spots.push({ x, y: rowY[r], tower: null, id: spots.length, pulse: Math.random() * TAU });
    }
  }

  // 3 车道地图路线更短，适当放慢敌人作为补偿
  const speedScale = laneCount === 3 ? 0.86 : 1;

  return { dir, pts, cum, total, core, spots, yLanes, xL, xR, laneCount, speedScale };
}

function distToPath(x, y, pts) {
  let m = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const d = distToSeg(x, y, pts[i - 1], pts[i]);
    if (d < m) m = d;
  }
  return m;
}

function samplePath(map, d, out) {
  const cum = map.cum, n = cum.length;
  d = clamp(d, 0, map.total);
  let lo = 0, hi = n - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
  const seg = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / seg;
  const a = map.pts[lo], b = map.pts[hi];
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.ang = Math.atan2(b.y - a.y, b.x - a.x);
  return out;
}

/* =====================================================================
   §5  程序化美术：塔 / 敌人 / 星核
   ===================================================================== */
/* =====================================================================
   §5.0  怪物贴图 —— Kenney "More Enemies and Animations"（CC0）
   ---------------------------------------------------------------------
   素材：assets/enemies.png（1024×512 图集）
   授权：assets/LICENSE-kenney.txt（CC0，可商用，署名非必需）
   图集坐标来自随包的 enemies.xml（Starling 格式），已内联到 FRAMES。
   加载失败自动回退到 §5 的程序化绘制，不会白屏。
   ===================================================================== */
const MonsterArt = {
  img: null,
  ready: false,
  cache: {},

  // [x, y, w, h] —— 直接来自 enemies.xml
  FRAMES: {
    spider_walk1: [0, 90, 72, 51],
    spider_walk2: [0, 37, 77, 53],
    bee_fly: [140, 23, 61, 42],
    bee: [315, 353, 56, 48],
    barnacle: [318, 239, 51, 57],
    snail: [314, 468, 55, 40],
    snail_walk: [197, 435, 60, 40],
    ghost: [528, 147, 51, 73],
    ghost_normal: [371, 386, 51, 73],
    ladyBug_walk: [135, 99, 61, 34],
    ladyBug_fly: [201, 293, 59, 42],
    snakeLava: [372, 40, 53, 147],
    snakeLava_ani: [477, 0, 52, 147]
  },

  // 每种敌人用哪几帧、播放速度、显示缩放
  SPEC: {
    crawler: { frames: ['spider_walk1', 'spider_walk2'], fps: 5.5, s: 0.80, yOff: 0 },
    swarm:   { frames: ['bee_fly', 'bee'], fps: 11, s: 0.68, yOff: -4 },
    brute:   { frames: ['snail', 'snail_walk'], fps: 1.4, s: 1.30, yOff: 0 },
    warden:  { frames: ['ghost', 'ghost_normal'], fps: 1.8, s: 0.82, yOff: -8 },
    bomber:  { frames: ['ladyBug_walk', 'ladyBug_fly'], fps: 4.5, s: 1.25, yOff: 0 },
    boss:    { frames: ['snakeLava', 'snakeLava_ani'], fps: 2.2, s: 0.78, yOff: 0, rotate: true }
  },

  load() {
    const img = new Image();
    img.onload = () => { this.ready = img.width > 0; };
    img.onerror = () => { this.ready = false; };
    img.src = 'assets/enemies.png';
    this.img = img;
  },

  /** 取（并按主题色染色）一帧，结果缓存 */
  frame(name, color, alpha) {
    const key = name + '|' + color + '|' + alpha;
    if (this.cache[key]) return this.cache[key];
    const f = this.FRAMES[name];
    if (!f) return null;
    const c = document.createElement('canvas');
    c.width = f[2]; c.height = f[3];
    const g = c.getContext('2d');
    g.drawImage(this.img, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    if (color) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = C(color, alpha);
      g.fillRect(0, 0, f[2], f[3]);
    }
    this.cache[key] = c;
    return c;
  },

  draw(ctx, type, x, y, t, scale, angle, hpRatio, shieldRatio, flash) {
    const d = ENEMIES[type];
    const col = d.color;
    const spec = this.SPEC[type] || this.SPEC.crawler;
    const name = spec.frames.length === 1
      ? spec.frames[0]
      : spec.frames[Math.floor(t * spec.fps) % spec.frames.length];

    // 保留素材原本的配色（不再染色），主题色只通过光环和血条表达
    const base = this.frame(name, null, 0);
    if (!base) return;
    const pic = flash ? (this.frame(name, '#ffffff', 0.75) || base) : base;

    // 地面投影
    ctx.save();
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + d.r * scale * 0.85, d.r * scale * 0.95, d.r * scale * 0.36, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 主题色光环
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (type === 'boss' ? .50 : .30) + Math.sin(t * 4 + x * .05) * .06;
    const gs = d.r * scale * (type === 'boss' ? 7 : 5.5);
    ctx.drawImage(glow(col), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // 贴图（左右朝向翻转）
    const s = spec.s * scale;
    const w = base.width * s, h = base.height * s;
    ctx.save();
    ctx.translate(x, y + spec.yOff * scale);
    if (spec.rotate) {
      // 长条形怪物（Boss 熔岩蛇）沿路径方向旋转，像贴地游动
      ctx.rotate(angle + Math.PI / 2);
    } else {
      // 图集原画朝左：只有向右移动时才水平翻转，向左 / 垂直时保持原朝向
      ctx.scale(Math.cos(angle) > 0.01 ? -1 : 1, 1);
    }
    ctx.drawImage(pic, -w / 2, -h / 2, w, h);
    ctx.restore();

    // 护盾弧
    if (shieldRatio > 0) {
      ctx.save();
      ctx.strokeStyle = C('#8fd0ff', .50 + shieldRatio * .45);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, d.r * scale * 1.72, t * 2.4, t * 2.4 + TAU * shieldRatio);
      ctx.stroke();
      ctx.restore();
    }

    // 血条
    const hr = clamp(hpRatio, 0, 1);
    if (hr < 1) {
      const bw = Math.max(24, d.r * scale * 2.6), bh = 3.6;
      const bx = x - bw / 2, by = y - (spec.rotate ? w : h) / 2 - 8;
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = hr > .5 ? '#3dffa0' : hr > .25 ? '#ffc94d' : '#ff4d5e';
      ctx.fillRect(bx, by, bw * hr, bh);
    }
  }
};

const Art = {
  /* ---------- 防御塔 ---------- */
  tower(ctx, type, x, y, s, level, angle, t) {
    const def = TOWERS[type];
    const col = def.color;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);

    // 地面光晕
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.30 + Math.sin(t * 2.2 + x * 0.01) * 0.07;
    const gsz = 100;
    ctx.drawImage(glow(col), -gsz / 2, -gsz / 2, gsz, gsz);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 底座六边形
    hexPath(ctx, 0, 0, 20, 0);
    const bg = ctx.createLinearGradient(0, -22, 0, 22);
    bg.addColorStop(0, '#20304f'); bg.addColorStop(.55, '#111e36'); bg.addColorStop(1, '#070d18');
    ctx.fillStyle = bg; ctx.fill();
    ctx.lineWidth = 1.7; ctx.strokeStyle = C(col, .85); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = C(col, .28);
    hexPath(ctx, 0, 0, 15.5, 0); ctx.stroke();

    // 等级刻痕
    for (let i = 0; i < 3; i++) {
      const on = i < level;
      ctx.fillStyle = on ? C(col, .95) : 'rgba(255,255,255,.13)';
      ctx.fillRect(-11 + i * 8, 15.5, 6, 2.4);
    }

    ctx.save();
    ctx.rotate(angle + Math.PI / 2);

    if (type === 'pulse') {
      // 双炮管
      ctx.fillStyle = '#0d1728';
      ctx.strokeStyle = C(col, .9); ctx.lineWidth = 1.3;
      for (const off of [-5.5, 5.5]) {
        ctx.beginPath(); ctx.roundRect(off - 2.6, -22, 5.2, 20, 2.2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = C(col, .5 + Math.sin(t * 9) * .1);
      ctx.beginPath(); ctx.roundRect(-3, -24, 6, 5, 2); ctx.fill();
      // 转轴
      ctx.fillStyle = '#1b2b47';
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill();
      ctx.strokeStyle = C(col, .95); ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .8; ctx.drawImage(glow(col), -13, -13, 26, 26);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    else if (type === 'frost') {
      // 旋转冰晶
      for (let i = 0; i < 3; i++) {
        const a = t * 1.5 + i * TAU / 3;
        const px = Math.cos(a) * 12, py = Math.sin(a) * 12;
        ctx.save(); ctx.translate(px, py); ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = C(col, .85);
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(3.4, 0); ctx.lineTo(0, 6); ctx.lineTo(-3.4, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // 中央晶体
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(6.5, 0); ctx.lineTo(0, 10); ctx.lineTo(-6.5, 0); ctx.closePath();
      const cg = ctx.createLinearGradient(0, -10, 0, 10);
      cg.addColorStop(0, '#eafbff'); cg.addColorStop(.5, col); cg.addColorStop(1, '#1d6d96');
      ctx.fillStyle = cg; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = .9; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .55 + Math.sin(t * 3) * .15;
      ctx.drawImage(glow(col), -20, -20, 40, 40);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    else if (type === 'tesla') {
      // 双电极
      ctx.strokeStyle = C(col, .9); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(-9, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, 4); ctx.lineTo(9, -12); ctx.stroke();
      // 顶部球
      const bg2 = ctx.createRadialGradient(-2, -17, 1, 0, -15, 10);
      bg2.addColorStop(0, '#fffbe0'); bg2.addColorStop(.55, col); bg2.addColorStop(1, '#8a6a00');
      ctx.fillStyle = bg2;
      ctx.beginPath(); ctx.arc(0, -15, 7.5, 0, TAU); ctx.fill();
      // 电弧
      ctx.strokeStyle = '#fff8c8'; ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        const ph = t * 14 + i * 3.1;
        if (Math.sin(ph) < 0.2) continue;
        ctx.beginPath(); ctx.moveTo(0, -15);
        const a1 = Math.sin(ph * 2.3) * 7, a2 = Math.cos(ph * 1.7) * 7;
        ctx.lineTo(a1, -22); ctx.lineTo(a2, -17); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .75 + Math.sin(t * 8) * .2;
      ctx.drawImage(glow(col), -22, -38, 44, 44);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      // 底座中心
      ctx.fillStyle = '#1b2b47';
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.strokeStyle = C(col, .8); ctx.lineWidth = 1.3; ctx.stroke();
    }

    else if (type === 'rail') {
      // 长炮身
      ctx.fillStyle = '#0d1728';
      ctx.strokeStyle = C(col, .9); ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.roundRect(-4, -30, 8, 28, 3); ctx.fill(); ctx.stroke();
      // 双磁轨发光
      const ch = (Math.sin(t * 4) + 1) / 2;
      ctx.strokeStyle = C(col, .45 + ch * .55); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-6.5, -26); ctx.lineTo(-6.5, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6.5, -26); ctx.lineTo(6.5, -4); ctx.stroke();
      // 充能口
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .4 + ch * .6;
      ctx.drawImage(glow('#ffffff'), -11, -37, 22, 22);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#1b2b47';
      ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = C(col, .95); ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    }

    else if (type === 'missile') {
      // 4 发射管
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + Math.PI / 4;
        const px = Math.cos(a) * 9, py = Math.sin(a) * 9;
        ctx.save(); ctx.translate(px, py); ctx.rotate(a);
        ctx.fillStyle = '#0d1728'; ctx.strokeStyle = C(col, .8); ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.roundRect(-3.6, -12, 7.2, 14, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = C(col, .55 + Math.sin(t * 5 + i) * .20);
        ctx.beginPath(); ctx.roundRect(-2.4, -13.4, 4.8, 3.6, 1.4); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#1b2b47';
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.strokeStyle = C(col, .95); ctx.lineWidth = 1.4; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .55;
      ctx.drawImage(glow(col), -22, -22, 44, 44);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();
    ctx.restore();
  },

  /* ---------- 敌人（生物 / 机械体，各自独立造型 + 肢体动画） ---------- */
  enemy(ctx, type, x, y, angle, t, scale, hpRatio, shieldRatio, flash) {
    if (MonsterArt.ready) {
      MonsterArt.draw(ctx, type, x, y, t, scale, angle, hpRatio, shieldRatio, flash);
      return;
    }
    const d = ENEMIES[type];
    const col = d.color;
    const r = d.r * scale;

    // 地面投影（不随朝向旋转）
    ctx.save();
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + r * 0.9, r * 0.95, r * 0.38, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 外发光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (type === 'boss' ? .50 : .26) + Math.sin(t * 4 + x * .05) * .05;
    const gs = r * (type === 'boss' ? 7 : 6);
    ctx.drawImage(glow(col), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const FLASH = 'rgba(255,255,255,.85)';
    const grad = (c1, c2) => {
      const g = ctx.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      return g;
    };
    const fill = flash ? FLASH : null;
    const strokeMain = flash ? '#fff' : null;

    /* ===== 爬行体：多足甲虫 ===== */
    if (type === 'crawler') {
      ctx.lineCap = 'round';
      ctx.strokeStyle = flash ? '#fff' : 'rgba(214,190,255,.55)';
      ctx.lineWidth = Math.max(1.3, r * .14);
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 3; i++) {
          const ph = t * 12 + i * 2.0 + (side > 0 ? Math.PI : 0);
          const sw = Math.sin(ph) * r * .42;
          const bx = -r * .55 + i * r * .62;
          ctx.beginPath();
          ctx.moveTo(bx, side * r * .35);
          ctx.lineTo(bx + sw * .55, side * r * .92);
          ctx.lineTo(bx + sw, side * r * 1.28);
          ctx.stroke();
        }
      }
      const segs = [[-r * 1.12, r * .60], [-r * .30, r * .72], [r * .50, r * .56]];
      for (let i = 0; i < segs.length; i++) {
        ctx.beginPath();
        ctx.ellipse(segs[i][0], 0, segs[i][1], segs[i][1] * .80, 0, 0, TAU);
        ctx.fillStyle = fill || grad(C(col, .96), C(col, .34));
        ctx.fill();
        ctx.strokeStyle = strokeMain || 'rgba(240,230,255,.72)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(r * 1.02, 0, r * .56, r * .50, 0, 0, TAU);
      ctx.fillStyle = fill || grad(C(col, 1), C(col, .48));
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#f2e6ff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = flash ? '#fff' : 'rgba(255,255,255,.78)';
      ctx.lineWidth = Math.max(1.1, r * .12);
      for (let k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.moveTo(r * 1.34, k * r * .26);
        ctx.quadraticCurveTo(r * 1.72, k * r * .30, r * 1.66, k * r * .04);
        ctx.stroke();
      }
      if (!flash) {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(r * 1.10, -r * .19, r * .15, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 1.10, r * .19, r * .15, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(60,0,90,.85)';
        ctx.beginPath(); ctx.arc(r * 1.13, -r * .19, r * .07, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 1.13, r * .19, r * .07, 0, TAU); ctx.fill();
      }
    }

    /* ===== 蜂群：振翅飞虫 ===== */
    else if (type === 'swarm') {
      const flap = 0.45 + 0.55 * Math.abs(Math.sin(t * 30));
      ctx.globalAlpha = .55;
      ctx.fillStyle = flash ? '#fff' : 'rgba(210,255,236,.85)';
      for (let k = -1; k <= 1; k += 2) {
        ctx.save();
        ctx.translate(-r * .12, k * r * .28);
        ctx.scale(1, k * flap);
        ctx.beginPath();
        ctx.ellipse(-r * .30, 0, r * .95, r * .32, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.22, r * .58, 0, 0, TAU);
      ctx.fillStyle = fill || grad(C(col, .98), C(col, .38));
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#d8ffe9';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (!flash) {
        ctx.strokeStyle = 'rgba(4,30,18,.45)';
        ctx.lineWidth = Math.max(1, r * .12);
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * r * .34, -r * .42);
          ctx.lineTo(i * r * .34, r * .42);
          ctx.stroke();
        }
      }
      ctx.fillStyle = flash ? '#fff' : C(col, .95);
      ctx.beginPath();
      ctx.moveTo(-r * 1.15, 0); ctx.lineTo(-r * 1.72, 0); ctx.lineTo(-r * 1.15, r * .22);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(r * .92, 0, r * .42, 0, TAU);
      ctx.fillStyle = flash ? '#fff' : C(col, 1); ctx.fill();
      if (!flash) {
        ctx.fillStyle = '#04120a';
        ctx.beginPath(); ctx.arc(r * 1.06, 0, r * .16, 0, TAU); ctx.fill();
        ctx.strokeStyle = C(col, .9); ctx.lineWidth = Math.max(1, r * .1);
        ctx.beginPath(); ctx.moveTo(r * .9, -r * .3); ctx.lineTo(r * 1.25, -r * .55); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r * .9, r * .3); ctx.lineTo(r * 1.25, r * .55); ctx.stroke();
      }
    }

    /* ===== 装甲兵：重装机械 ===== */
    else if (type === 'brute') {
      ctx.lineCap = 'round';
      ctx.strokeStyle = flash ? '#fff' : 'rgba(150,190,255,.8)';
      ctx.lineWidth = Math.max(2, r * .20);
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const ph = Math.sin(t * 6 + i * Math.PI) * r * .28;
        ctx.beginPath();
        ctx.moveTo(-r * .18, side * r * .50);
        ctx.lineTo(-r * .05 + ph, side * r * 1.02);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-r * .92, -r * .70);
      ctx.lineTo(r * .72, -r * .58);
      ctx.lineTo(r * .94, 0);
      ctx.lineTo(r * .72, r * .58);
      ctx.lineTo(-r * .92, r * .70);
      ctx.closePath();
      ctx.fillStyle = fill || grad(C(col, .92), C(col, .26));
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#cfe0ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      if (!flash) {
        ctx.fillStyle = C(col, .62);
        ctx.strokeStyle = 'rgba(220,235,255,.5)';
        ctx.lineWidth = 1.1;
        for (let k = -1; k <= 1; k += 2) {
          ctx.beginPath();
          ctx.roundRect(-r * .58, k > 0 ? r * .52 : -r * .90, r * .82, r * .38, r * .10);
          ctx.fill(); ctx.stroke();
        }
        const cg = ctx.createRadialGradient(-r * .1, 0, 1, -r * .1, 0, r * .38);
        cg.addColorStop(0, '#fff');
        cg.addColorStop(.45, C(col, .95));
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(-r * .1, 0, r * .38, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = .9;
        ctx.drawImage(glow('#bfe4ff'), r * .22, -r * .30, r * .75, r * .60);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#eaf6ff';
        ctx.beginPath(); ctx.roundRect(r * .40, -r * .13, r * .34, r * .26, r * .07); ctx.fill();
      }
    }

    /* ===== 护盾者：悬浮哨戒 ===== */
    else if (type === 'warden') {
      const bob = Math.sin(t * 3) * r * .13;
      for (let i = 0; i < 3; i++) {
        const a = t * 2.2 + i * TAU / 3;
        const px = Math.cos(a) * r * 1.85, py = Math.sin(a) * r * 1.05;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = flash ? '#fff' : C(col, .88);
        ctx.beginPath();
        ctx.moveTo(0, -r * .27); ctx.lineTo(r * .17, 0); ctx.lineTo(0, r * .27); ctx.lineTo(-r * .17, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(0, bob);
      hexPath(ctx, 0, 0, r * .88, t * .5);
      ctx.fillStyle = fill || grad(C(col, .96), C(col, .32));
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#ffe0c4';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (!flash) {
        const eg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * .52);
        eg.addColorStop(0, '#fff');
        eg.addColorStop(.45, C(col, .92));
        eg.addColorStop(1, C(col, 0));
        ctx.fillStyle = eg;
        ctx.beginPath(); ctx.arc(0, 0, r * .52, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.5)';
        ctx.lineWidth = 1;
        hexPath(ctx, 0, 0, r * .45, -t * .8); ctx.stroke();
      }
      ctx.restore();
      if (shieldRatio > 0) {
        ctx.strokeStyle = C('#8fd0ff', .50 + shieldRatio * .45);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.72, t * 2.4, t * 2.4 + TAU * shieldRatio);
        ctx.stroke();
      }
    }

    /* ===== 自爆虫：圆滚炸弹虫 ===== */
    else if (type === 'bomber') {
      ctx.lineCap = 'round';
      ctx.strokeStyle = flash ? '#fff' : 'rgba(255,150,160,.75)';
      ctx.lineWidth = Math.max(1.4, r * .15);
      for (let i = 0; i < 4; i++) {
        const a = (i % 2 ? 1 : -1) * (0.9 + (i >> 1) * 0.55);
        const ph = Math.sin(t * 14 + i * 1.7) * r * .16;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * .68, Math.sin(a) * r * .68);
        ctx.lineTo(Math.cos(a) * (r * 1.14 + ph), Math.sin(a) * (r * 1.14 + ph));
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
      ctx.fillStyle = fill || grad(C(col, .98), '#4a0812');
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#ffd3d8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (!flash) {
        ctx.save();
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
        ctx.fillStyle = 'rgba(255,214,110,.45)';
        for (let i = -2; i <= 2; i++) ctx.fillRect(-r * 1.3, i * r * .42 - r * .05, r * 2.6, r * .11);
        ctx.restore();
        ctx.strokeStyle = C(col, .75);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, r * .70, 0, TAU); ctx.stroke();
      }
      ctx.strokeStyle = flash ? '#fff' : '#d8c8a8';
      ctx.lineWidth = Math.max(1.1, r * .11);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * .22, -r * 1.40, r * .06, -r * 1.52);
      ctx.stroke();
      const bl = (Math.sin(t * 16) + 1) / 2;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .45 + bl * .55;
      ctx.drawImage(glow('#ffe45c'), r * .06 - r * .55, -r * 1.52 - r * .55, r * 1.1, r * 1.1);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    /* ===== 毁灭者：Boss 机甲 ===== */
    else if (type === 'boss') {
      for (let k = -1; k <= 1; k += 2) {
        const sway = Math.sin(t * 1.6 + k) * .10;
        ctx.save();
        ctx.rotate(k * (Math.PI / 2 + .30) + sway);
        ctx.fillStyle = flash ? '#fff' : '#2a0616';
        ctx.strokeStyle = strokeMain || C(col, .85);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(r * .50, -r * .26, r * 1.30, r * .52, r * .12);
        ctx.fill(); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = .65 + Math.sin(t * 5 + k) * .3;
        ctx.drawImage(glow(col), r * 1.55, -r * .5, r, r);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.restore();
      }
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(t * (i ? -1.1 : 1.4));
        ctx.strokeStyle = C(col, .42 + i * .20);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = k * TAU / 6;
          const rr = r * (1.45 + i * .22);
          k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
            : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.stroke();
        ctx.restore();
      }
      hexPath(ctx, 0, 0, r, t * .6);
      ctx.fillStyle = fill || grad(C(col, .92), '#2a0418');
      ctx.fill();
      ctx.strokeStyle = strokeMain || '#ffd0e2';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      hexPath(ctx, 0, 0, r * .62, -t * .9);
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      const eg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * .52);
      eg.addColorStop(0, '#fff');
      eg.addColorStop(.42, col);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.arc(0, 0, r * .52, 0, TAU); ctx.fill();
      if (!flash) {
        const pr = r * (.16 + Math.sin(t * 3) * .03);
        ctx.fillStyle = '#1a0010';
        ctx.beginPath(); ctx.ellipse(0, 0, pr * .6, pr, 0, 0, TAU); ctx.fill();
      }
    }

    ctx.restore();

    // 血条
    const hr = clamp(hpRatio, 0, 1);
    if (hr < 1) {
      const bw = Math.max(24, r * 2.6), bh = 3.6;
      const bx = x - bw / 2, by = y - r - (type === 'boss' ? 24 : 13);
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = hr > .5 ? '#3dffa0' : hr > .25 ? '#ffc94d' : '#ff4d5e';
      ctx.fillRect(bx, by, bw * hr, bh);
    }
  },

  /* ---------- 星核 ---------- */
  core(ctx, x, y, t, ratio) {
    const col = ratio > .35 ? '#2ef2ff' : '#ff4d5e';
    ctx.save();
    ctx.translate(x, y);

    // 地面光池
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .30 + Math.sin(t * 1.8) * .09;
    ctx.drawImage(glow(col, true), -170, -170, 340, 340);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 底座环
    ctx.strokeStyle = C(col, .35); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.stroke();
    ctx.setLineDash([9, 13]); ctx.lineDashOffset = t * 26;
    ctx.strokeStyle = C(col, .22); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 55, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);

    // 旋转轨道
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(t * (0.55 + i * 0.25) * (i % 2 ? -1 : 1) + i);
      ctx.strokeStyle = C(i === 1 ? '#a06bff' : col, .30 + i * .07);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 63 - i * 8, 24 - i * 3, i * 0.8, 0, TAU);
      ctx.stroke();
      // 轨道上的光点
      const a = t * (1.1 + i * .4);
      const rr = 63 - i * 8;
      const px = Math.cos(a) * rr, py = Math.sin(a) * (24 - i * 3);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .9;
      ctx.drawImage(glow('#ffffff'), px - 9, py - 9, 18, 18);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }

    // 核心晶体（双锥）
    const R = 34;
    const pulse = 1 + Math.sin(t * 2.6) * .05;
    ctx.save(); ctx.scale(pulse, pulse); ctx.rotate(t * .3);
    const grad = ctx.createLinearGradient(-R, -R, R, R);
    grad.addColorStop(0, '#eafeff');
    grad.addColorStop(.35, '#8ef2ff');
    grad.addColorStop(.7, '#1eb8e6');
    grad.addColorStop(1, '#07507e');
    hexPath(ctx, 0, 0, R, .3);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = 'rgba(235,253,255,.95)'; ctx.lineWidth = 1.8; ctx.stroke();
    // 切面
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const a = .3 + i * TAU / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      ctx.stroke();
    }
    hexPath(ctx, 0, 0, R * .52, .3);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
    ctx.restore();

    // 内芯辉光
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .55 + Math.sin(t * 4) * .12;
    ctx.drawImage(glow('#ffffff'), -30, -30, 60, 60);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.restore();
  }
};

/* =====================================================================
   §6  实体：敌人 / 弹体 / 塔
   ===================================================================== */
const PATH_PT = { x: 0, y: 0, ang: 0 };

class Enemy {
  constructor(type, wave, hpMul) {
    const d = ENEMIES[type];
    this.type = type;
    this.def = d;
    this.maxHp = Math.round(d.hp * hpMul);
    this.hp = this.maxHp;
    this.shield = d.shield ? Math.round(d.shield * hpMul) : 0;
    this.maxShield = this.shield;
    this.armor = d.armor;
    this.speed = d.speed * rand(0.95, 1.05);
    this.d = -rand(0, 26) - (type === 'boss' ? 30 : 0);
    this.x = 0; this.y = 0; this.ang = 0;
    this.r = d.r;
    this.reward = d.reward;
    this.slowT = 0; this.slowAmt = 0;
    this.freeze = 0;
    this.hurt = 0;
    this.dead = false;
    this.reached = false;
    this.regenDelay = 0;
    this.alive = 0;
    this.scale = type === 'boss' ? 1 : rand(0.92, 1.08);
  }
  update(g, dt) {
    this.alive += dt;
    if (this.hurt > 0) this.hurt -= dt;

    // 盾回复
    if (this.maxShield > 0) {
      if (this.regenDelay > 0) this.regenDelay -= dt;
      else if (this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + this.def.regen * dt);
      }
    }

    let sp = this.speed;
    if (this.slowT > 0) { this.slowT -= dt; sp *= (1 - this.slowAmt); }
    if (this.freeze > 0) { this.freeze -= dt; sp = 0; }

    this.d += sp * dt;
    samplePath(g.map, this.d, PATH_PT);
    this.x = PATH_PT.x; this.y = PATH_PT.y; this.ang = PATH_PT.ang;

    if (this.d >= g.map.total) { this.reached = true; this.dead = true; }
  }
  draw(ctx, t) {
    Art.enemy(ctx, this.type, this.x, this.y, this.ang, t + this.alive,
      this.scale, this.hp / this.maxHp,
      this.maxShield > 0 ? this.shield / this.maxShield : 0,
      this.hurt > 0);
    // 冰霜/冻结标记
    if (this.slowT > 0 || this.freeze > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.freeze > 0 ? .65 : .34;
      const s = this.def.r * this.scale * 5;
      ctx.drawImage(glow('#7fd4ff'), this.x - s / 2, this.y - s / 2, s, s);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }
  }
}

class Bullet {
  constructor(o) {
    Object.assign(this, o);
    this.t = 0;
    this.dead = false;
    this.trail = [];
  }
}

class Tower {
  constructor(spot, type, game) {
    this.spot = spot;
    this.type = type;
    this.def = TOWERS[type];
    this.level = 1;
    this.angle = -Math.PI / 2;
    this.cd = 0;
    this.t = 0;
    this.game = game;
    this.invested = this.def.cost;
    this.recoil = 0;
    this.spent = 0;
    this.buildAnim = 0;
    this.targetMode = 'first';
  }
  get range() { return this.def.range * (1 + (this.level - 1) * 0.12) * (1 + this.game.mods.range); }
  get dmg() { return this.def.dmg * Math.pow(1.62, this.level - 1) * (1 + this.game.mods.dmg); }
  get rate() { return this.def.rate * (1 + this.game.mods.rate); }
  upgradeCost() {
    return Math.round(this.def.cost * 0.80 * this.level * (1 - this.game.mods.cost));
  }
  sellValue() {
    return Math.round(this.invested * (this.game.mods.refund ? 1 : 0.7));
  }
  update(dt) {
    this.t += dt;
    if (this.buildAnim < 1) this.buildAnim = Math.min(1, this.buildAnim + dt * 3.2);
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 6);
    if (this.cd > 0) this.cd -= dt;
    const g = this.game;

    // 找目标：按 targetMode 选择（默认最前，和旧行为一致）
    let best = null, bestScore = -Infinity;
    const R = this.range, R2 = R * R;
    const mode = this.targetMode || 'first';
    const es = g.enemies;
    for (let i = 0; i < es.length; i++) {
      const e = es[i];
      if (e.dead) continue;
      const d2 = dist2(this.spot.x, this.spot.y, e.x, e.y);
      if (d2 > R2) continue;
      let score;
      if (mode === 'last') score = -e.d;
      else if (mode === 'strong') score = e.hp + (e.shield || 0);
      else if (mode === 'close') score = -d2;
      else score = e.d;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (best) {
      const want = Math.atan2(best.y - this.spot.y, best.x - this.spot.x);
      let diff = want - this.angle;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      this.angle += diff * Math.min(1, dt * 11);
      if (this.cd <= 0) { this.fire(best); this.cd = 1 / this.rate; }
    }
  }
  fire(target) {
    const g = this.game, def = this.def;
    const ox = this.spot.x + Math.cos(this.angle) * 16;
    const oy = this.spot.y + Math.sin(this.angle) * 16;
    this.recoil = 1;

    if (def.kind === 'bullet') {
      g.bullets.push(new Bullet({
        x: ox, y: oy, vx: Math.cos(this.angle) * def.bs, vy: Math.sin(this.angle) * def.bs,
        dmg: this.dmg, color: def.color, life: 1.6, kind: 'bullet', target: null, tower: this, r: 3.4
      }));
      FX.spark(ox, oy, def.color, 3, this.angle, .35, 120, .16);
      AudioSys.sPulse();
    }

    else if (def.kind === 'frost') {
      g.bullets.push(new Bullet({
        x: ox, y: oy, vx: Math.cos(this.angle) * def.bs, vy: Math.sin(this.angle) * def.bs,
        dmg: this.dmg, color: def.color, life: 1.4, kind: 'frost', tower: this, r: 6,
        aoe: def.aoe, slow: def.slow * (1 + g.mods.slow), slowDur: def.slowDur * (1 + g.mods.slowDur)
      }));
      AudioSys.sFrost();
    }

    else if (def.kind === 'missile') {
      g.bullets.push(new Bullet({
        x: ox, y: oy, vx: Math.cos(this.angle) * def.bs * .5, vy: Math.sin(this.angle) * def.bs * .5,
        dmg: this.dmg, color: def.color, life: 3.0, kind: 'missile', tower: this, r: 4.5,
        target, aoe: def.aoe, speed: def.bs, ang: this.angle
      }));
      AudioSys.sMissile();
    }

    else if (def.kind === 'rail') {
      this.fireRail(target);
    }

    else if (def.kind === 'chain') {
      this.fireChain(target);
    }
  }
  fireRail(target) {
    const g = this.game, def = this.def;
    const ang = Math.atan2(target.y - this.spot.y, target.x - this.spot.x);
    this.angle = ang;
    const len = def.range * 1.12;
    const ex = this.spot.x + Math.cos(ang) * len;
    const ey = this.spot.y + Math.sin(ang) * len;
    // 穿透：命中所有靠近该射线的敌人
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = distToSeg(e.x, e.y, this.spot, { x: ex, y: ey });
      if (d < e.r + 10) {
        g.hitEnemy(e, this.dmg, { pierce: def.pierceArmor + g.mods.pierce, color: def.color, crit: true });
      }
    }
    // 视觉：一道粗光束
    FX.bolts.push({ x1: this.spot.x + Math.cos(ang) * 20, y1: this.spot.y + Math.sin(ang) * 20,
      x2: ex, y2: ey, color: '#ff8ec4', t: 0, dur: 0.16, seg: 2, seed: 1 });
    FX.bolts.push({ x1: this.spot.x + Math.cos(ang) * 20, y1: this.spot.y + Math.sin(ang) * 20,
      x2: ex, y2: ey, color: '#ffffff', t: 0, dur: 0.10, seg: 2, seed: 2 });
    FX.spark(this.spot.x + Math.cos(ang) * 24, this.spot.y + Math.sin(ang) * 24, def.color, 9, ang, .5, 260, .25);
    FX.shake(4, 0.10);
    AudioSys.sRail();
  }
  fireChain(target) {
    const g = this.game, def = this.def;
    let cur = target;
    const hitSet = new Set();
    const pts = [{ x: this.spot.x, y: this.spot.y }];
    let dmg = this.dmg;
    for (let n = 0; n < def.chain && cur; n++) {
      hitSet.add(cur);
      pts.push({ x: cur.x, y: cur.y });
      g.hitEnemy(cur, dmg, { pierce: 0.25 + g.mods.pierce, color: def.color });
      dmg *= 0.78;
      // 找下一个
      let nx = null, nd = 1e9;
      for (const e of g.enemies) {
        if (e.dead || hitSet.has(e)) continue;
        const dd = dist2(cur.x, cur.y, e.x, e.y);
        if (dd < def.chainRange * def.chainRange && dd < nd) { nd = dd; nx = e; }
      }
      cur = nx;
    }
    for (let i = 1; i < pts.length; i++) {
      FX.bolt(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, '#fff3a8', .13, 8);
    }
    FX.spark(this.spot.x, this.spot.y - 15, def.color, 8, -Math.PI / 2, 1.4, 180, .2);
    AudioSys.sTesla();
  }
  draw(ctx, t) {
    const s = (0.4 + 0.6 * easeOut(this.buildAnim)) * 1.12;
    // 建造时上升动画
    const yy = this.spot.y + (1 - easeOut(this.buildAnim)) * 16;
    const rec = -this.recoil * 3;
    ctx.save();
    ctx.translate(Math.cos(this.angle) * rec, Math.sin(this.angle) * rec);
    Art.tower(ctx, this.type, this.spot.x, yy, s, this.level, this.angle, this.t + this.game.time);
    ctx.restore();

    // 射程圈（悬停时由外部绘制）
  }
}

/* =====================================================================
   §7  兼容性补丁 + DOM
   ===================================================================== */
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    if (typeof r === 'number') r = [r, r, r, r];
    else if (!Array.isArray(r)) r = [0, 0, 0, 0];
    const [a, b, c2, d] = r;
    this.beginPath();
    this.moveTo(x + a, y);
    this.lineTo(x + w - b, y); this.quadraticCurveTo(x + w, y, x + w, y + b);
    this.lineTo(x + w, y + h - c2); this.quadraticCurveTo(x + w, y + h, x + w - c2, y + h);
    this.lineTo(x + d, y + h); this.quadraticCurveTo(x, y + h, x, y + h - d);
    this.lineTo(x, y + a); this.quadraticCurveTo(x, y, x + a, y);
    this.closePath();
    return this;
  };
}

const $ = id => document.getElementById(id);
const DOM = {
  stage: $('stage'), canvas: $('game'),
  hpNum: $('hpNum'), hpFill: $('hpFill'), hpGhost: $('hpGhost'),
  goldVal: $('goldVal'), goldBox: $('goldBox'),
  waveVal: $('waveVal'), waveBox: $('waveBox'), enemyVal: $('enemyVal'),
  timeBox: $('timeBox'), timeVal: $('timeVal'),
  speedBtn: $('speedBtn'), pauseBtn: $('pauseBtn'), soundBtn: $('soundBtn'),
  helpBtn: $('helpBtn'), vol: $('vol'),
  nextWaveBtn: $('nextWaveBtn'), nextWaveSub: $('nextWaveSub'), autoTip: $('autoTip'),
  nextWaveLabel: $('nextWaveLabel'),
  adBtn: $('adBtn'), adRemain: $('adRemain'), reviveBtn: $('reviveBtn'),
  buildbar: $('buildbar'), buildCards: $('buildCards'), bbTitle: $('bbTitle'), bbClose: $('bbClose'), bbHint: $('bbHint'),
  autoDeployBtn: $('autoDeployBtn'), autoDeploySub: $('autoDeploySub'),
  upPanel: $('upPanel'), upIcon: $('upIcon'), upName: $('upName'), upLv: $('upLv'),
  upStats: $('upStats'), upBtn: $('upBtn'), upCost: $('upCost'), sellBtn: $('sellBtn'), sellVal: $('sellVal'),
  upTarget: $('upTarget'), upTargetRow: $('upTargetRow'),
  modal: $('modal'), title: $('title'), result: $('result'), pauseBox: $('pauseBox'),
  clearBox: $('clearBox'), clearKill: $('clearKill'), clearHp: $('clearHp'), clearShard: $('clearShard'),
  endlessBtn: $('endlessBtn'), endRunBtn: $('endRunBtn'), waveMax: $('waveMax'),
  shopBox: $('shopBox'), shopList: $('shopList'), shopShard: $('shopShard'),
  metaBtn: $('metaBtn'), shopClose: $('shopClose'), shopReset: $('shopReset'),
  shardVal: $('shardVal'), resShard: $('resShard'),
  startBtn: $('startBtn'), againBtn: $('againBtn'), howBtn: $('howBtn'), resetBtn: $('resetBtn'),
  bestWave: $('bestWave'), bestKill: $('bestKill'),
  resTitle: $('resTitle'), resSub: $('resSub'), resWave: $('resWave'), resPerfect: $('resPerfect'), resKill: $('resKill'), resDmg: $('resDmg'),
  resumeBtn: $('resumeBtn'), quitBtn: $('quitBtn'),
  howto: $('howto'), howClose: $('howClose'),
  cardPick: $('cardPick'), cpRow: $('cpRow'),
  coach: $('coach'), coachHole: $('coachHole'), coachTip: $('coachTip'),
  coachText: $('coachText'), coachSkip: $('coachSkip'), coachOk: $('coachOk'),
  replayTut: $('replayTut'),
  toast: $('toast'), flash: $('flash')
};

const ctx = DOM.canvas.getContext('2d');
let DPR = Math.min(2, window.devicePixelRatio || 1);
DOM.canvas.width = 1280 * DPR;
DOM.canvas.height = 720 * DPR;
ctx.scale(DPR, DPR);

/* =====================================================================
   §8  游戏主体
   ===================================================================== */
const G = {
  mode: 'menu',            // menu | build | wave | paused | card | over
  time: 0,
  map: null,
  enemies: [], towers: [], bullets: [],
  hp: 100, maxHp: 100, hpShown: 100,
  gold: 420,
  wave: 0, maxWave: WAVES.length, endless: false,
  runLeft: 180, overReason: '', _timeShown: -1,
  spawnQ: [], waveT: 0, waveActive: false,
  kills: 0, dmgDealt: 0,
  speed: 1,
  mods: null,
  hover: null, selSpot: null, selTower: null,
  stasisT: 0,
  takenUnique: {},
  pausedFrom: null,
  isBossWave: false,
  coreFlash: 0,
  gems: 0,
  adUsed: 0,
  reviveUsed: false,
  armedType: null
};

function resetMods() {
  return {
    dmg: 0, rate: 0, gold: 0, slow: 0, slowDur: 0, range: 0,
    crit: 0, splash: 0, cost: 0, pierce: 0, regen: 0, waveGold: 0, stasis: 0,
    boom: 0, refund: 0
  };
}

/* ---------- 星域背景 ---------- */
const Stars = [];
for (let i = 0; i < 170; i++) {
  Stars.push({
    x: rand(0, 1280), y: rand(0, 720),
    r: rand(0.4, 1.7), a: rand(0.25, 0.95),
    sp: rand(2, 14), ph: rand(0, TAU)
  });
}
function drawBg(t, withGrid) {
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, '#050a18');
  g.addColorStop(.45, '#04070f');
  g.addColorStop(1, '#02040a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 720);

  // 星云
  ctx.globalCompositeOperation = 'lighter';
  const blobs = [
    { x: 200 + Math.sin(t * .12) * 60, y: 180 + Math.cos(t * .09) * 40, r: 420, c: '#1b3a7a', a: .16 },
    { x: 1040 + Math.cos(t * .11) * 70, y: 520 + Math.sin(t * .13) * 50, r: 460, c: '#4a1470', a: .15 },
    { x: 640 + Math.sin(t * .07) * 90, y: 380 + Math.cos(t * .1) * 60, r: 380, c: '#0a4a5e', a: .10 }
  ];
  for (const b of blobs) {
    ctx.globalAlpha = b.a;
    ctx.drawImage(glow(b.c, true), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // 星星
  for (let i = 0; i < Stars.length; i++) {
    const s = Stars[i];
    const x = (s.x - t * s.sp) % 1280;
    const xx = x < 0 ? x + 1280 : x;
    const tw = 0.55 + 0.45 * Math.sin(t * 1.6 + s.ph);
    ctx.globalAlpha = s.a * tw;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillRect(xx, s.y, s.r, s.r);
  }
  ctx.globalAlpha = 1;

  if (withGrid) {
    ctx.strokeStyle = 'rgba(70,150,220,.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= 1280; x += 64) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, 720); }
    for (let y = 0; y <= 720; y += 64) { ctx.moveTo(0, y + .5); ctx.lineTo(1280, y + .5); }
    ctx.stroke();
    // 地平扫描光
    const sy = ((t * 26) % 900) - 90;
    const lg = ctx.createLinearGradient(0, sy - 90, 0, sy + 90);
    lg.addColorStop(0, 'rgba(46,242,255,0)');
    lg.addColorStop(.5, 'rgba(46,242,255,.055)');
    lg.addColorStop(1, 'rgba(46,242,255,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, sy - 90, 1280, 180);
  }
}

/* ---------- 路径 ---------- */
function strokePath(pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
}
/* ---------- 战场框架 ---------- */
function drawArena(t) {
  const g = ctx.createRadialGradient(640, 330, 60, 640, 330, 640);
  g.addColorStop(0, 'rgba(18,42,86,.55)');
  g.addColorStop(.55, 'rgba(9,22,46,.42)');
  g.addColorStop(1, 'rgba(2,6,14,.12)');
  ctx.fillStyle = g;
  ctx.fillRect(10, 80, 1260, 512);

  ctx.strokeStyle = 'rgba(70,160,235,.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10.5, 80.5, 1259, 511);

  // 四角装饰
  const cs = [[10, 80, 1, 1], [1270, 80, -1, 1], [10, 592, 1, -1], [1270, 592, -1, -1]];
  ctx.strokeStyle = 'rgba(46,242,255,.42)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'square';
  for (let i = 0; i < 4; i++) {
    const [x, y, sx, sy] = cs[i];
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 22);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * 22, y);
    ctx.stroke();
  }

  // 中央十字准星尘
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = '#2ef2ff'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(640, 300); ctx.lineTo(640, 360);
  ctx.moveTo(610, 330); ctx.lineTo(670, 330);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/* ---------- 路径 ---------- */
function drawPath(t) {
  const p = G.map.pts;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  strokePath(p);
  ctx.strokeStyle = 'rgba(46,242,255,.13)'; ctx.lineWidth = 66; ctx.stroke();
  strokePath(p);
  ctx.strokeStyle = '#060d1c'; ctx.lineWidth = 52; ctx.stroke();
  strokePath(p);
  ctx.strokeStyle = 'rgba(30,62,104,.95)'; ctx.lineWidth = 46; ctx.stroke();
  strokePath(p);
  ctx.strokeStyle = 'rgba(46,242,255,.22)'; ctx.lineWidth = 1.6; ctx.stroke();

  // 流动能量虚线
  ctx.save();
  ctx.setLineDash([16, 30]);
  ctx.lineDashOffset = -t * 90;
  strokePath(p);
  ctx.strokeStyle = 'rgba(46,242,255,.42)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.setLineDash([6, 40]);
  ctx.lineDashOffset = -t * 150;
  strokePath(p);
  ctx.strokeStyle = 'rgba(180,250,255,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
}

/* ---------- 塔位 ---------- */
function drawSpots(t) {
  for (const s of G.map.spots) {
    if (s.tower) continue;
    const hov = G.hover === s;
    const sel = G.selSpot === s;
    const r = 21;
    ctx.save();
    ctx.translate(s.x, s.y);
    // 底光
    if (hov || sel) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .28;
      ctx.drawImage(glow('#2ef2ff'), -46, -46, 92, 92);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = hov || sel ? 'rgba(46,242,255,.14)' : 'rgba(70,150,220,.07)';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -t * 16 + s.pulse * 4;
    ctx.strokeStyle = hov || sel ? 'rgba(46,242,255,.95)' : 'rgba(110,195,255,.55)';
    ctx.lineWidth = hov || sel ? 2.2 : 1.6;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // 十字
    ctx.strokeStyle = hov || sel ? 'rgba(180,250,255,.85)' : 'rgba(110,195,255,.55)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
    ctx.moveTo(0, -6); ctx.lineTo(0, 6);
    ctx.stroke();
    ctx.restore();
  }
}

/* ---------- 新手引导提示 ---------- */
function drawTutorial(t) {
  if (!Tutorial.on) return;
  const s = Tutorial.currentSpot();
  if (!s || s.tower) return;
  const k = (Math.sin(t * 4) + 1) / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .35 + k * .45;
  ctx.drawImage(glow('#ffe45c'), s.x - 58, s.y - 58, 116, 116);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  ctx.strokeStyle = '#ffe45c';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(s.x, s.y, 26 + k * 7, 0, TAU); ctx.stroke();

  const above = s.y > 250;
  const ay = above ? s.y - 62 - k * 9 : s.y + 62 + k * 9;
  ctx.fillStyle = '#ffe45c';
  ctx.beginPath();
  if (above) {
    ctx.moveTo(s.x, ay + 17);
    ctx.lineTo(s.x - 12, ay + 1);
    ctx.lineTo(s.x + 12, ay + 1);
  } else {
    ctx.moveTo(s.x, ay - 17);
    ctx.lineTo(s.x - 12, ay - 1);
    ctx.lineTo(s.x + 12, ay - 1);
  }
  ctx.closePath(); ctx.fill();

  ctx.restore();
}

/* ---------- 范围预览 ---------- */
function drawRange(x, y, r, color) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, r * .2, x, y, r);
  g.addColorStop(0, C(color, .055));
  g.addColorStop(.8, C(color, .035));
  g.addColorStop(1, C(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.setLineDash([7, 8]);
  ctx.lineDashOffset = -G.time * 24;
  ctx.strokeStyle = C(color, .55); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.restore();
}

/* =====================================================================
   §9  战斗逻辑
   ===================================================================== */
G.hitEnemy = function (e, amount, opts) {
  if (!e || e.dead) return 0;
  opts = opts || {};
  const pierce = clamp((opts.pierce || 0), 0, 1);
  let dmg = Math.max(1, amount - e.armor * (1 - pierce));
  let crit = false;
  if (Math.random() < this.mods.crit) { dmg *= 3; crit = true; }

  let rem = dmg;
  if (e.shield > 0) {
    const abs = Math.min(e.shield, rem);
    e.shield -= abs; rem -= abs; e.regenDelay = 3;
  }
  if (rem > 0) e.hp -= rem;
  e.hurt = 0.09;
  this.dmgDealt += dmg;

  if (crit) FX.text(e.x + rand(-8, 8), e.y - e.r - 8, fmt(dmg), '#ffe45c', 15);
  if (opts.color) FX.spark(e.x, e.y, opts.color, crit ? 6 : 3, rand(0, TAU), 1.2, 150, .22);

  if (e.hp <= 0) { this.killEnemy(e); return dmg; }

  if (this.mods.splash > 0 && !opts.noSplash) {
    const s = this.mods.splash;
    for (let i = 0; i < this.enemies.length; i++) {
      const o = this.enemies[i];
      if (o === e || o.dead) continue;
      if (dist2(e.x, e.y, o.x, o.y) < 54 * 54) {
        const sd = dmg * s * 0.55;
        let r2 = sd;
        if (o.shield > 0) { const a = Math.min(o.shield, r2); o.shield -= a; r2 -= a; }
        o.hp -= r2; o.hurt = 0.07;
        if (o.hp <= 0) this.killEnemy(o);
      }
    }
  }
  return dmg;
};

G.killEnemy = function (e, depth) {
  if (e.dead) return;
  e.dead = true;
  depth = depth || 0;
  this.kills++;
  const gold = Math.round(e.reward * (1 + this.mods.gold));
  this.gold += gold;
  FX.text(e.x, e.y - e.r - 4, '+' + gold, '#ffc94d', e.type === 'boss' ? 22 : 13);
  const n = e.type === 'boss' ? 40 : 9;
  FX.burst(e.x, e.y, e.def.color, n, e.type === 'boss' ? 330 : 190, e.type === 'boss' ? .9 : .55, e.type === 'boss' ? 5 : 3);
  FX.ring(e.x, e.y, C(e.def.color, .8), e.r, e.r * (e.type === 'boss' ? 7 : 3.4), e.type === 'boss' ? .6 : .35, 2.5);
  if (e.type === 'boss') { FX.shake(11, .35); AudioSys.sExplode(); }
  else if (e.type === 'bomber') { FX.shake(4, .12); AudioSys.sExplode(); }
  else AudioSys.sKill();
  AudioSys.sCoin();

  // 连锁爆炸
  if (this.mods.boom && depth < 3 && e.type !== 'boss') {
    const R = 64, dmg = 35 * this.mods.boom;
    FX.ring(e.x, e.y, 'rgba(255,160,61,.9)', 4, R, .3, 2.5);
    FX.burst(e.x, e.y, '#ffa03d', 7, 150, .35, 2.4);
    for (let i = 0; i < this.enemies.length; i++) {
      const o = this.enemies[i];
      if (o === e || o.dead) continue;
      if (dist2(e.x, e.y, o.x, o.y) > R * R) continue;
      let d = dmg;
      if (o.shield > 0) { const a = Math.min(o.shield, d); o.shield -= a; d -= a; }
      o.hp -= d; o.hurt = .07;
      if (o.hp <= 0) this.killEnemy(o, depth + 1);
    }
  }
};

G.addGold = function (n) {
  this.gold += n;
  bumpGold();
  refreshHUD();
};

G.healNow = function (n) {
  this.hp = Math.min(this.maxHp, this.hp + n);
  FX.text(640, 660, '+' + n + ' 星核', '#3dffa0', 20);
  refreshHUD();
};

G.damageCore = function (amount) {
  this.hp = Math.max(0, this.hp - amount);
  this.coreFlash = 1;
  FX.shake(Math.min(18, 5 + amount * .8), .3);
  FX.flash(.22);
  AudioSys.sCoreHit();
  refreshHUD();
  if (this.hp <= 0) { gameOver(); return; }
};

/* ---------- 波次 ---------- */
G.startWave = function (auto) {
  if (this.mode !== 'build') return;
  this.wave++;
  const groups = getWaveGroups(this.wave);
  if (!groups) { this.wave--; return; }
  const q = [];
  groups.forEach((grp, gi) => {
    const start = gi * 0.9;
    for (let i = 0; i < grp.n; i++) q.push({ t: start + i * grp.g, type: grp.t });
  });
  q.sort((a, b) => a.t - b.t);
  this.spawnQ = q;
  this.waveT = 0;
  this.waveActive = true;
  this.mode = 'wave';
  this.waveHpStart = this.hp;
  this.isBossWave = groups.some(x => x.t === 'boss');
  if (Tutorial.on) Tutorial.finish();

  AudioSys.setIntensity(this.isBossWave ? 2 : 1);
  if (this.isBossWave) { AudioSys.sBoss(); toast('⚠ 首领来袭', '#ff4d5e', 26); FX.shake(9, .5); }
  else AudioSys.sWave();

  // 提前召唤奖励：仅玩家主动点按钮 / 按空格触发；自动开波不发放
  AudioSys.sClick();
  if (this.wave === 1) hintOnce('hud', 'X 加速 · ESC 暂停 · ? 看玩法', { el: DOM.speedBtn.parentElement }, 7000);
  if (!auto) {
    const bonus = Math.round((8 + this.wave * 2) * (1 + this.mods.gold));
    this.gold += bonus;
    FX.text(640, 660, '提前召唤 +' + bonus, '#ffc94d', 18);
  }
  refreshHUD();
  hideBuildBar();
};

G.spawn = function (type) {
  const hpMul = hpMultiplier(this.wave);
  const e = new Enemy(type, this.wave, hpMul);
  e.speed *= (this.map.speedScale || 1);
  samplePath(this.map, 0, PATH_PT);
  e.x = PATH_PT.x; e.y = PATH_PT.y;
  this.enemies.push(e);
  if (type === 'boss') {
    FX.ring(e.x, e.y, 'rgba(255,45,122,.9)', 10, 160, .7, 3);
  }
};

G.waveCleared = function () {
  if (this.mode === 'over') return;
  this.waveActive = false;
  const bonus = Math.round((36 + this.wave * 11) * (1 + this.mods.gold)) + this.mods.waveGold;
  this.gold += bonus;
  // 无伤：本波星核没有掉血，额外奖励 + 计入结算
  const perfect = this.waveHpStart != null && this.hp >= this.waveHpStart;
  let perfectBonus = 0;
  if (perfect) {
    this.perfectWaves = (this.perfectWaves || 0) + 1;
    perfectBonus = Math.round((20 + this.wave * 4) * (1 + this.mods.gold));
    this.gold += perfectBonus;
    FX.text(640, 254, '完美防守 +' + perfectBonus, '#3dffa0', 18);
  }
  if (this.mods.regen) { this.hp = Math.min(this.maxHp, this.hp + this.mods.regen); }
  FX.text(640, 300, '+' + bonus, '#ffc94d', 24);
  AudioSys.sCoin();
  toast('第 ' + this.wave + ' 波清除  +' + bonus + (perfect ? ' · 完美 +' + perfectBonus : ''), '#3dffa0', 20);

  if (this.wave >= this.maxWave && !this.endless) { showClearPanel(); return; }

  this.mode = 'build';
  AudioSys.setIntensity(0);
  refreshHUD();
  if (this.wave === 1) Tutorial.maybeUpgrade();

  // 每 2 波：三选一强化（5 波短局至少给 2 次构筑）
  if (this.wave % 2 === 0) {
    setTimeout(() => { if (this.mode === 'build') showCards(); }, 420);
  }
};

/* ---------- 更新 ---------- */
G.update = function (dt) {
  this.time += dt;
  if (this.mode !== 'wave' && this.mode !== 'build') { FX.update(dt); return; }
  if (!this.endless && !Tutorial.on) {
    this.runLeft -= dt;
    if (this.runLeft <= 0) { this.runLeft = 0; gameOver('timeout'); return; }
  }
  FX.update(dt);

  // 生成
  if (this.waveActive) {
    this.waveT += dt;
    while (this.spawnQ.length && this.spawnQ[0].t <= this.waveT) {
      this.spawn(this.spawnQ.shift().type);
    }
  }

  // 敌人
  const es = this.enemies;
  for (let i = es.length - 1; i >= 0; i--) {
    const e = es[i];
    e.update(this, dt);
    if (e.dead) {
      if (e.reached && this.hp > 0) {
        const cd = e.def.coreDmg !== undefined ? e.def.coreDmg : 2;
        this.damageCore(cd);
        FX.burst(640, 640, '#ff4d5e', 14, 220, .6, 3);
      }
      es.splice(i, 1);
    }
  }

  if (this.mode === 'over') return;

  // 塔
  const ts = this.towers;
  for (let i = 0; i < ts.length; i++) ts[i].update(dt);

  // 弹体
  this.updateBullets(dt);

  // 时滞力场
  if (this.mods.stasis) {
    this.stasisT += dt;
    if (this.stasisT >= 8) {
      this.stasisT = 0;
      for (const e of this.enemies) e.freeze = 1.0;
      FX.ring(640, 380, 'rgba(127,212,255,.85)', 80, 900, .8, 4);
      AudioSys.sFrost();
    }
  }

  // 波次完成判定
  if (this.waveActive && this.spawnQ.length === 0 && this.enemies.length === 0 && this.hp > 0) {
    this.waveCleared();
  }

  if (this.coreFlash > 0) this.coreFlash = Math.max(0, this.coreFlash - dt * 2);
  if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) refreshHUD();
};

function homingTarget(b) {
  const es = G.enemies;
  let best = null, bd = 1e9;
  for (let i = 0; i < es.length; i++) {
    if (es[i].dead) continue;
    const d = dist2(b.x, b.y, es[i].x, es[i].y);
    if (d < bd) { bd = d; best = es[i]; }
  }
  return best;
}

G.updateBullets = function (dt) {
  const bs = this.bullets;
  for (let i = bs.length - 1; i >= 0; i--) {
    const b = bs[i];
    b.t += dt;
    b.life -= dt;
    if (b.life <= 0) { bs.splice(i, 1); continue; }

    if (b.kind === 'missile') {
      let tx, ty;
      if (b.target && !b.target.dead) { tx = b.target.x; ty = b.target.y; }
      else {
        const nt = homingTarget(b);
        if (nt) { b.target = nt; tx = nt.x; ty = nt.y; }
        else { tx = b.x + Math.cos(b.ang) * 50; ty = b.y + Math.sin(b.ang) * 50; }
      }
      const want = Math.atan2(ty - b.y, tx - b.x);
      let diff = want - b.ang;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      b.ang += diff * Math.min(1, dt * 7);
      const sp = b.speed;
      b.vx = Math.cos(b.ang) * sp;
      b.vy = Math.sin(b.ang) * sp;
      if (b.t % 0.03 < dt) FX.spark(b.x, b.y, '#ffa03d', 1, b.ang + Math.PI, .5, 40, .3);
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.target && !b.target.dead && dist2(b.x, b.y, b.target.x, b.target.y) < (b.target.r + 10) * (b.target.r + 10)) {
        this.explode(b);
        bs.splice(i, 1); continue;
      }
    } else {
      b.x += b.vx * dt; b.y += b.vy * dt;
      // 命中检测
      let hit = null;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const rr = e.r + b.r;
        if (dist2(b.x, b.y, e.x, e.y) < rr * rr) { hit = e; break; }
      }
      if (hit) {
        if (b.kind === 'frost') this.splash(b.x, b.y, b);
        else {
          this.hitEnemy(hit, b.dmg, { pierce: 0.15 + this.mods.pierce, color: b.color });
        }
        bs.splice(i, 1); continue;
      }
    }
    if (b.x < -80 || b.x > 1360 || b.y < -80 || b.y > 800) { bs.splice(i, 1); }
  }
};

G.splash = function (x, y, b) {
  const R = b.aoe;
  FX.ring(x, y, C(b.color, .9), 6, R, .38, 3);
  FX.burst(x, y, b.color, 12, 200, .45, 3);
  for (const e of this.enemies) {
    if (e.dead) continue;
    if (dist2(x, y, e.x, e.y) < R * R) {
      this.hitEnemy(e, b.dmg, { pierce: 0.3 + this.mods.pierce, color: b.color, noSplash: true });
      if (b.slow) {
        e.slowAmt = Math.max(e.slowAmt, b.slow);
        e.slowT = Math.max(e.slowT, b.slowDur);
      }
    }
  }
  AudioSys.sFrost();
};

G.explode = function (b) {
  const R = b.aoe;
  FX.ring(b.x, b.y, 'rgba(255,190,90,.95)', 6, R * 1.15, .4, 4);
  FX.ring(b.x, b.y, 'rgba(255,255,255,.8)', 2, R * .7, .22, 3);
  FX.burst(b.x, b.y, '#ffa03d', 16, 260, .5, 4);
  FX.shake(3.5, .09);
  for (const e of this.enemies) {
    if (e.dead) continue;
    if (dist2(b.x, b.y, e.x, e.y) < R * R) {
      this.hitEnemy(e, b.dmg, { pierce: 0.2 + this.mods.pierce, color: '#ffa03d', noSplash: true });
    }
  }
  AudioSys.sExplode();
};

/* =====================================================================
   §10  渲染
   ===================================================================== */
function render() {
  const t = G.time;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, 1280, 720);

  ctx.save();
  if (FX.shakeT > 0) {
    const m = FX.shakeMag * (FX.shakeT / 0.3);
    ctx.translate(rand(-m, m), rand(-m, m));
  }

  drawBg(t, G.mode !== 'menu');

  if (G.map && G.mode !== 'menu') {
    drawArena(t);
    drawPath(t);

    // 终点标记
    const core = G.map.core;

    // 塔位
    drawSpots(t);
    drawTutorial(t);

    // 范围预览
    if (G.selTower) {
      drawRange(G.selTower.spot.x, G.selTower.spot.y, G.selTower.range, G.selTower.def.color);
    } else if (G.hover && G.hover.tower) {
      drawRange(G.hover.x, G.hover.y, G.hover.tower.range, G.hover.tower.def.color);
    }

    // 星核
    Art.core(ctx, core.x, core.y, t, G.hp / G.maxHp);
    if (G.coreFlash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = G.coreFlash * .7;
      ctx.drawImage(glow('#ff4d5e'), core.x - 150, core.y - 150, 300, 300);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // 塔
    for (const tw of G.towers) tw.draw(ctx, t);

    // 弹体
    drawBullets();

    // 敌人
    for (const e of G.enemies) e.draw(ctx, t);

    // 特效
    FX.drawParts(ctx);
    FX.drawRings(ctx);
    FX.drawBolts(ctx);
    FX.drawTexts(ctx);

    // 选中塔高亮
    if (G.selTower) {
      ctx.save();
      ctx.strokeStyle = C(G.selTower.def.color, .9);
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]); ctx.lineDashOffset = -t * 22;
      ctx.beginPath(); ctx.arc(G.selTower.spot.x, G.selTower.spot.y, 28, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();

  if (FX.flashT > 0) {
    ctx.fillStyle = 'rgba(200,240,255,' + (FX.flashT * .45) + ')';
    ctx.fillRect(0, 0, 1280, 720);
  }
}

function drawBullets() {
  const P = G.bullets;
  ctx.globalCompositeOperation = 'lighter';
  for (const b of P) {
    const s = b.kind === 'missile' ? 34 : b.kind === 'frost' ? 30 : 20;
    ctx.globalAlpha = .85;
    ctx.drawImage(glow(b.color), b.x - s / 2, b.y - s / 2, s, s);
    ctx.globalAlpha = 1;
    if (b.kind === 'bullet') {
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * .018, b.y - b.vy * .018);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* =====================================================================
   §11  HUD / UI
   ===================================================================== */
let hudAcc = 0;
function refreshHUD() {
  const hpR = clamp(G.hp / G.maxHp, 0, 1);
  DOM.hpNum.textContent = Math.ceil(G.hp);
  DOM.hpFill.style.width = (hpR * 100) + '%';
  DOM.hpGhost.style.width = (hpR * 100) + '%';
  DOM.hpFill.className = hpR > .5 ? '' : hpR > .25 ? 'warn' : 'danger';
  DOM.goldVal.textContent = Math.floor(G.gold);
  DOM.waveVal.textContent = G.wave;
  if (DOM.waveMax) DOM.waveMax.textContent = G.endless ? ' / ∞' : ' / ' + G.maxWave;
  if (DOM.timeBox) DOM.timeBox.style.display = G.endless ? 'none' : '';
  DOM.enemyVal.textContent = G.enemies.length;
  DOM.waveBox.classList.toggle('warn', G.isBossWave && G.mode === 'wave');

  // 建造栏可买状态
  const cards = DOM.buildCards.children;
  for (let i = 0; i < cards.length; i++) {
    const el = cards[i];
    const cost = +el.dataset.cost;
    el.classList.toggle('poor', G.gold < cost);
    el.classList.toggle('sel', el.dataset.type === G.armedType);
  }
  // 升级面板
  if (G.selTower) {
    const tw = G.selTower;
    const maxLv = tw.level >= 3;
    DOM.upBtn.classList.toggle('dis', maxLv || G.gold < tw.upgradeCost());
    DOM.upCost.textContent = maxLv ? '已满级' : tw.upgradeCost() + ' ◆';
    DOM.upBtn.firstChild.textContent = maxLv ? '满级' : '升级';
    DOM.sellVal.textContent = '+' + tw.sellValue() + ' ◆';
  }
  refreshAdUI();
  syncAutoDeployUI();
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
  clearQueue() {},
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
  if (Tutorial.on) return;
  if (Coach.cur && Coach.cur.kind === 'main') return;
  Coach.show({
    id, text, target, kind: 'hint', ok: true, skip: false, timeout: ms || 7000,
    onShow: function () { store('hint_' + id, 1); }
  });
}

/* ---------- 新手引导（仅首次游玩，可跳过） ---------- */
const TUT_TEXTS = [
  ['① 点击发光塔位', '② 选一座防御塔'],
  ['③ 再建一座，覆盖另一条路', '④ 换个塔种也可以'],
  ['⑤ 最后一座，准备开战', '⑥ 建好自动开波']
];
const Tutorial = {
  on: false,
  step: 0,
  spots: [],
  beginIfNeeded() {
    this.on = !store('tut');
    this.step = 0;
    this.spots = [];
    if (!this.on || !G.map) return;

    // 沿路径均匀挑 3 个塔位作为引导目标
    const picks = [];
    const p = { x: 0, y: 0, ang: 0 };
    for (let k = 0; k < 3; k++) {
      samplePath(G.map, G.map.total * (0.12 + k * 0.17), p);
      let best = null, bd = 1e9;
      for (let i = 0; i < G.map.spots.length; i++) {
        const s = G.map.spots[i];
        if (s.tower || picks.indexOf(s) >= 0) continue;
        if (s.y < 190 || s.y > 470) continue;     // 避开贴边、提示会出屏的塔位
        const d = dist2(p.x, p.y, s.x, s.y);
        if (d < bd) { bd = d; best = s; }
      }
      if (!best) {
        for (let i = 0; i < G.map.spots.length; i++) {
          const s = G.map.spots[i];
          if (s.tower || picks.indexOf(s) >= 0) continue;
          const d = dist2(p.x, p.y, s.x, s.y);
          if (d < bd) { bd = d; best = s; }
        }
      }
      if (best) picks.push(best);
    }
    this.spots = picks;
    this.showStep(0);
  },
  currentSpot() {
    if (!this.on) return null;
    return this.spots[Math.floor(this.step / 2)] || null;
  },
  showStep(i) {
    this.step = i;
    const idx = Math.floor(i / 2), phase = i % 2;
    const s = this.spots[idx];
    if (!s) { this.finish(); return; }
    const self = this;
    Coach.clearQueue();
    Coach.replace({
      id: 'tut' + i,
      kind: 'main',
      skip: true,
      text: (TUT_TEXTS[idx] || [])[phase] || '',
      target: phase === 0
        ? { x: s.x - 38, y: s.y - 38, w: 76, h: 76 }
        : { el: DOM.buildCards.children[0] },
      wait: phase === 0
        ? function () { return G.selSpot === s || !!s.tower; }
        : function () { return !!s.tower; },
      onDone: function (skipped) {
        if (skipped) { self.skipAll(); return; }
        if (phase === 0 && s.tower) self.showStep(i + 2);
        else self.showStep(i + 1);
      }
    });
  },
  skipAll() {
    if (!this.on) return;
    this.on = false;
    store('tut', 1);
    Coach.hide();
    toast('已跳过引导 · 随时点右上角 ? 查看玩法', '#7d90b5', 16);
    refreshHUD();
  },
  finish() {
    if (!this.on) return;
    this.on = false;
    store('tut', 1);
    Coach.hide();
    toast('防线就绪 · 准备迎战', '#3dffa0', 18);
    // 引导走完自动开第一波，避免新手卡在建造阶段
    setTimeout(function () {
      if (G.mode === 'build' && G.wave === 0) G.startWave(true);
    }, 1500);
  },
  /** 第一波结束后补一节课：点塔升级 / 出售 / 换目标 */
  maybeUpgrade() {
    if (this.on || store('tutUp') || G.wave !== 1 || G.mode !== 'build' || !G.towers.length) return;
    const self = this;
    const tw = G.towers[0];
    Coach.clearQueue();
    Coach.replace({
      id: 'tutUp1',
      kind: 'main',
      skip: true,
      text: '点击已建塔：升级 / 出售 / 换目标',
      target: { x: tw.spot.x - 34, y: tw.spot.y - 34, w: 68, h: 68 },
      wait: function () { return !!G.selTower; },
      timeout: 20000,
      onDone: function (skipped) {
        if (skipped) { store('tutUp', 1); return; }
        self.upgradeStep2();
      }
    });
  },
  upgradeStep2() {
    Coach.replace({
      id: 'tutUp2',
      kind: 'main',
      skip: true,
      text: '升级提升伤害；点「目标优先」可切换索敌',
      target: { el: DOM.upBtn },
      wait: function () { return !!G.selTower && G.selTower.level >= 2; },
      timeout: 20000,
      onDone: function () { store('tutUp', 1); }
    });
  }
};

/* ---------- 资源花完 → 自动开波 ---------- */
const AUTO_WAVE_DELAY = 1.2;
let autoWaveStart = 0;

function canAffordTower() {
  if (!G.map || !G.map.spots.some(s => !s.tower)) return false;
  let cheapest = Infinity;
  for (let i = 0; i < TOWER_IDS.length; i++) {
    const c = Math.round(TOWERS[TOWER_IDS[i]].cost * (1 - G.mods.cost));
    if (c < cheapest) cheapest = c;
  }
  return G.gold >= cheapest;
}

/** 下一波组成速览：把同类敌人合并成「蜂18 爬6」这种短文本 */
const WAVE_SHORT = { crawler: '爬', swarm: '蜂', brute: '甲', warden: '盾', bomber: '爆', boss: '王' };
function nextWaveHint() {
  const groups = getWaveGroups(G.wave + 1);
  if (!groups) return '';
  const counts = {};
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    counts[g.t] = (counts[g.t] || 0) + g.n;
  }
  const order = ['boss', 'warden', 'brute', 'swarm', 'bomber', 'crawler'];
  const parts = [];
  for (let i = 0; i < order.length; i++) {
    const t = order[i];
    if (counts[t]) parts.push(WAVE_SHORT[t] + counts[t]);
  }
  return parts.length ? '下 ' + parts.join(' ') : '';
}

/** 建造阶段的副标题提示：下一波组成 + 继续建塔 / 提前开波 */
function syncWaveSub() {
  if (!DOM.nextWaveSub) return;
  let want;
  if (G.mode === 'wave') want = '波次进行中…';
  else if (autoWaveStart) return;
  else {
    const hint = nextWaveHint();
    const tail = (G.towers.length < 8 && canAffordTower()) ? '可建塔' : '空格开波';
    want = (hint ? hint + ' · ' : '') + tail;
  }
  if (DOM.nextWaveSub.textContent !== want) DOM.nextWaveSub.textContent = want;
}

function canAffordAnything() {
  let cheapest = Infinity;
  for (let i = 0; i < TOWER_IDS.length; i++) {
    const c = Math.round(TOWERS[TOWER_IDS[i]].cost * (1 - G.mods.cost));
    if (c < cheapest) cheapest = c;
  }
  if (G.gold >= cheapest && G.map && G.map.spots.some(s => !s.tower)) return true;
  for (let i = 0; i < G.towers.length; i++) {
    const t = G.towers[i];
    if (t.level < 3 && G.gold >= t.upgradeCost()) return true;
  }
  return false;
}

function resetAutoWaveUI() {
  if (DOM.nextWaveLabel) DOM.nextWaveLabel.textContent = '开始下一波';
  if (DOM.nextWaveSub) {
    const hint = nextWaveHint();
    DOM.nextWaveSub.textContent = hint ? hint + ' · 空格开波' : '按 空格 提前召唤';
  }
}

function hasEmptySpot() {
  return !!(G.map && G.map.spots.some(s => !s.tower));
}

/**
 * 建造阶段要不要自动开下一波：
 *   ① 已经没有空地可建塔了（塔位全满）→ 别让玩家干等
 *   ② 钱不够建塔、也不够升级 → 无事可做
 * 两种情况都直接推进，玩家仍然可以随时点按钮或按空格提前开。
 */
function shouldAutoAdvance() {
  if (!hasEmptySpot()) return true;
  return !canAffordAnything();
}

function checkAutoWave() {
  if (G.mode !== 'build') { autoWaveStart = 0; return; }
  if (!shouldAutoAdvance()) {
    if (autoWaveStart) { autoWaveStart = 0; resetAutoWaveUI(); }
    return;
  }
  const idle = !hasEmptySpot();
  // 用墙钟计时，避免掉帧 / 后台节流导致倒计时变慢
  if (!autoWaveStart) autoWaveStart = performance.now();
  const elapsed = (performance.now() - autoWaveStart) / 1000;
  const left = Math.max(0, AUTO_WAVE_DELAY - elapsed);
  // 按钮永远保持「开始下一波」，只在小字里提示倒计时，玩家随时可以自己点
  if (DOM.nextWaveSub) {
    const hint = nextWaveHint();
    DOM.nextWaveSub.textContent = hint
      ? hint + ' · ' + left.toFixed(1) + 's 开波'
      : (idle ? '塔位已满 · ' : '资源已用尽 · ') + left.toFixed(1) + 's 后自动开波';
  }
  if (elapsed >= AUTO_WAVE_DELAY) {
    autoWaveStart = 0;
    resetAutoWaveUI();
    if (G.mode === 'build') G.startWave(true);
  }
}

/* ---------- 激励视频入口显隐 ---------- */
function refreshAdUI() {
  if (!DOM.adBtn) return;
  const sdkReady = Ads.sdk === 'h5api' || Ads.sdk === 'v2' || Ads.sdk === 'custom' || Ads.sdk === 'demo';
  const canAd = G.mode === 'build' && G.adUsed < 3 && sdkReady && !Ads._busy;
  DOM.adBtn.classList.toggle('show', canAd);
  if (canAd) DOM.adRemain.textContent = (3 - G.adUsed) + '/3';
  if (DOM.reviveBtn) {
    DOM.reviveBtn.style.display = (G.mode === 'over' && G._reviveOk && !G.reviveUsed) ? '' : 'none';
  }
  if (canAd && G.wave >= 1 && !Coach.cur) hintOnce('ad', '看广告 +200 金币，每局 3 次', { el: DOM.adBtn }, 6000);
  if (G.mode === 'over' && G._reviveOk && !G.reviveUsed) {
    hintOnce('revive', '看广告复活一次，继续本局', { el: DOM.reviveBtn }, 8000);
  }
}

function bumpGold() {
  DOM.goldBox.classList.add('bump');
  setTimeout(() => DOM.goldBox.classList.remove('bump'), 130);
}

function toast(msg, color, size) {
  const el = DOM.toast;
  el.textContent = msg;
  el.style.color = color || '#2ef2ff';
  el.style.fontSize = (size || 20) + 'px';
  el.style.textShadow = '0 0 24px ' + (color || '#2ef2ff');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

/* ---------- 建造栏 ---------- */
const thumbCache = {};
function thumb(type) {
  if (thumbCache[type]) return thumbCache[type];
  const c = document.createElement('canvas');
  const S = 2;
  c.width = 44 * S; c.height = 44 * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  Art.tower(g, type, 22, 23, 0.92, 1, -Math.PI / 2, 0);
  const url = c.toDataURL();
  thumbCache[type] = url;
  return url;
}

function buildCardHTML(type) {
  const d = TOWERS[type];
  return '<div class="tcard" data-type="' + type + '" data-cost="' + d.cost + '" title="' + d.name + ' · ' + d.desc + '  [快捷键 ' + d.key + ']" ' +
    'style="--tc:' + d.color + ';--tcg:' + C(d.color, .45) + '">' +
    '<img class="cvs" src="' + thumb(type) + '">' +
    '<div class="ti">' +
    '<div class="nm">' + d.name + '<span class="key">' + d.key + '</span></div>' +
    '<div class="ds">' + d.desc + '</div>' +
    '</div>' +
    '<div class="pr"><svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.2 6.1 20.3l1.2-6.6L2.5 9l6.6-.9L12 2z" fill="#ffc94d"/></svg>' + d.cost + '</div>' +
    '</div>';
}

function initBuildBar() {
  DOM.buildCards.innerHTML = TOWER_IDS.map(buildCardHTML).join('');
  Array.prototype.forEach.call(DOM.buildCards.children, el => {
    el.addEventListener('click', () => tryBuild(el.dataset.type));
    el.addEventListener('pointerenter', () => { G._lastType = el.dataset.type; });
  });
}

function showBuildBar(spot) {
  G.selSpot = spot;
  G.selTower = null;
  DOM.upPanel.classList.remove('show');
  if (DOM.bbHint) { DOM.bbHint.textContent = '已选中塔位 · 选择下方防御塔'; DOM.bbHint.classList.add('on'); }
  G._lastType = null;
  refreshHUD();
}
function positionTowerPanel(tw) {
  const W = 472, H = 108;
  let x = tw.spot.x - W / 2;
  let y = tw.spot.y - H - 44;
  if (y < 88) y = tw.spot.y + 44;
  x = clamp(x, 10, 1280 - W - 10);
  y = clamp(y, 84, 720 - H - 122);
  DOM.upPanel.style.left = Math.round(x) + 'px';
  DOM.upPanel.style.top = Math.round(y) + 'px';
}

function showUpgradePanel(tw) {
  G.selTower = tw;
  G.selSpot = null;
  if (DOM.bbHint) { DOM.bbHint.textContent = '点击地图上的虚线塔位'; DOM.bbHint.classList.remove('on'); }
  DOM.upName.textContent = tw.def.name;
  DOM.upName.style.color = tw.def.color;
  DOM.upPanel.style.setProperty('--tc', tw.def.color);
  DOM.upPanel.style.setProperty('--tcg', C(tw.def.color, .55));
  positionTowerPanel(tw);
  DOM.upPanel.classList.add('show');
  // 等级
  let lvHtml = '';
  for (let i = 0; i < 3; i++) lvHtml += '<i class="' + (i < tw.level ? 'on' : '') + '"></i>';
  DOM.upLv.innerHTML = lvHtml;
  // 图标
  const ic = DOM.upIcon.getContext('2d');
  ic.setTransform(1, 0, 0, 1, 0, 0);
  ic.clearRect(0, 0, DOM.upIcon.width, DOM.upIcon.height);
  ic.save(); ic.scale(2, 2);
  Art.tower(ic, tw.type, 39, 40, 1.5, tw.level, -Math.PI / 2, 0);
  ic.restore();
  updateUpStats(tw);
  refreshHUD();
}

function updateUpStats(tw) {
  const rows = [
    ['伤害', Math.round(tw.dmg), tw.level < 3 ? '+' + Math.round(tw.def.dmg * Math.pow(1.62, tw.level) * (1 + G.mods.dmg) - tw.dmg) : ''],
    ['射速', tw.rate.toFixed(2), tw.level < 3 ? '+' + ((tw.def.rate * (1 + G.mods.rate) * Math.pow(1.62, tw.level - 1) * 1) - tw.rate).toFixed(2) : ''],
    ['射程', Math.round(tw.range), tw.level < 3 ? '+' + Math.round(tw.def.range * (1 + tw.level * .12) * (1 + G.mods.range) - tw.range) : '']
  ];
  DOM.upStats.innerHTML = rows.map(r =>
    '<div>' + r[0] + ' <b>' + r[1] + '</b>' + (r[2] ? '<span class="up">' + r[2] + '</span>' : '') + '</div>'
  ).join('');
  const names = { first: '最前', last: '最后', strong: '最强', close: '最近' };
  if (DOM.upTarget) DOM.upTarget.textContent = names[tw.targetMode] || '最前';
}

function hideBuildBar() {
  if (DOM.upPanel) DOM.upPanel.classList.remove('show');
  G.selSpot = null;
  G.selTower = null;
  if (DOM.bbHint && !G.armedType) {
    DOM.bbHint.textContent = '点击地图上的虚线塔位';
    DOM.bbHint.classList.remove('on');
  }
}

function setArmed(type) {
  G.armedType = type;
  const d = type ? TOWERS[type] : null;
  if (DOM.bbHint) {
    if (d) {
      DOM.bbHint.textContent = '已选 ' + d.name + ' · 点击地图塔位放置';
      DOM.bbHint.classList.add('on');
    } else {
      DOM.bbHint.textContent = '点击地图上的虚线塔位';
      DOM.bbHint.classList.remove('on');
    }
  }
  refreshHUD();
}

/**
 * 建造：两种顺序都支持
 *   ① 先点塔位 → 再点塔种
 *   ② 先点塔种（进入待放置）→ 再点塔位
 */
function tryBuild(type) {
  const spot = G.selSpot;
  if (spot && !spot.tower) { doBuild(spot, type); return; }
  // 没有选中塔位 → 切到「待放置」状态（再点一次同一个塔种可取消）
  if (G.armedType === type) {
    setArmed(null);
    AudioSys.sClick();
    return;
  }
  const cost = Math.round(TOWERS[type].cost * (1 - G.mods.cost));
  if (G.gold < cost) { AudioSys.sError(); toast('金币不足', '#ff4d5e', 16); return; }
  setArmed(type);
  AudioSys.sClick();
  toast('已选择 ' + TOWERS[type].name + ' · 点地图塔位放置', TOWERS[type].color, 16);
}

function doBuild(spot, type) {
  if (!spot || spot.tower) return;
  const cost = Math.round(TOWERS[type].cost * (1 - G.mods.cost));
  if (G.gold < cost) { AudioSys.sError(); toast('金币不足', '#ff4d5e', 16); return; }
  G.gold -= cost;
  const tw = new Tower(spot, type, G);
  tw.invested = cost;
  spot.tower = tw;
  G.towers.push(tw);
  AudioSys.sBuild();
  FX.ring(spot.x, spot.y, C(TOWERS[type].color, .9), 8, 52, .45, 3);
  FX.burst(spot.x, spot.y, TOWERS[type].color, 12, 150, .4, 2.6);
  bumpGold();
  G.armedType = null;
  hideBuildBar();
  refreshHUD();
}

/* ---------- 一键上阵：按合理规则自动建塔 ---------- */
const AUTO_DEPLOY_PLAN = ['pulse', 'frost', 'pulse', 'tesla', 'pulse', 'missile', 'pulse', 'rail', 'frost', 'tesla'];

function towerCost(type) {
  return Math.round(TOWERS[type].cost * (1 - G.mods.cost));
}

/** 塔位对路径的覆盖分：沿路径每 18px 采样一次，统计落在半径内的点数 */
function pathCoverage(x, y, radius) {
  if (!G.map) return 0;
  const r2 = radius * radius;
  let n = 0;
  for (let d = 0; d <= G.map.total; d += 18) {
    samplePath(G.map, d, PATH_PT);
    if (dist2(x, y, PATH_PT.x, PATH_PT.y) <= r2) n++;
  }
  return n;
}

function syncAutoDeployUI() {
  const btn = DOM.autoDeployBtn;
  if (!btn) return;
  let empty = 0;
  if (G.map) {
    for (let i = 0; i < G.map.spots.length; i++) if (!G.map.spots[i].tower) empty++;
  }
  let cheapest = Infinity;
  for (let i = 0; i < TOWER_IDS.length; i++) cheapest = Math.min(cheapest, towerCost(TOWER_IDS[i]));
  const canPlay = G.mode === 'build' || G.mode === 'wave';
  const canStart = G.mode === 'build' && G.towers.length > 0;
  const noBuildMoney = G.gold < cheapest;
  const dis = !canPlay || Tutorial.on || empty === 0 || (noBuildMoney && !canStart);
  btn.classList.toggle('dis', dis);
  btn.disabled = dis;
  let sub;
  if (!canPlay) sub = '等待开战';
  else if (Tutorial.on) sub = '先完成引导';
  else if (empty === 0) sub = '塔位已满';
  else if (noBuildMoney) sub = canStart ? '无金币 · 直接开波' : '金币不足';
  else sub = '空位 ' + empty;
  if (DOM.autoDeploySub && DOM.autoDeploySub.textContent !== sub) DOM.autoDeploySub.textContent = sub;
  if (!dis && !Tutorial.on && G.mode === 'build' && G.wave >= 2 && !Coach.cur) {
    hintOnce('auto', '一键上阵：自动铺塔并开波', { el: btn }, 8000);
  }
}

/**
 * 一键上阵：
 *   ① 塔种按 AUTO_DEPLOY_PLAN 轮换，保证有减速、单体、连锁、范围；
 *   ② 优先建在「路径覆盖最多」且「不与现有塔过度重叠」的空位；
 *   ③ 钱不够下一个计划塔种就顺延到买得起的，直到空位或金币耗尽。
 *   手动建造完全保留，按钮只是批量入口。
 */
function autoDeploy() {
  if (Tutorial.on) { toast('先完成新手引导，再使用一键上阵', '#ffc94d', 16); return; }
  if (G.mode !== 'build' && G.mode !== 'wave') return;
  if (!G.map) return;
  const empty = G.map.spots.filter(s => !s.tower);
  if (!empty.length) { toast('塔位已满', '#ffc94d', 16); return; }
  let cheapest = Infinity;
  for (let i = 0; i < TOWER_IDS.length; i++) cheapest = Math.min(cheapest, towerCost(TOWER_IDS[i]));
  const canStart = G.mode === 'build' && G.towers.length > 0;
  if (G.gold < cheapest && !canStart) { AudioSys.sError(); toast('金币不足', '#ff4d5e', 16); return; }

  // 每个空位的路径覆盖分只算一次
  const cover = new Map();
  for (let i = 0; i < empty.length; i++) cover.set(empty[i], pathCoverage(empty[i].x, empty[i].y, 165));

  const startGold = G.gold;
  let planIdx = G.towers.length % AUTO_DEPLOY_PLAN.length;
  let built = 0;

  while (G.gold >= cheapest && built < 60) {
    const spots = G.map.spots.filter(s => !s.tower);
    if (!spots.length) break;
    // 找到计划中第一个买得起的塔种
    let type = null;
    for (let k = 0; k < AUTO_DEPLOY_PLAN.length; k++) {
      const cand = AUTO_DEPLOY_PLAN[(planIdx + k) % AUTO_DEPLOY_PLAN.length];
      if (G.gold >= towerCost(cand)) { type = cand; planIdx = (planIdx + k + 1) % AUTO_DEPLOY_PLAN.length; break; }
    }
    if (!type) break;
    // 选位：覆盖高、离现有塔远
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      let near = 0;
      for (let j = 0; j < G.towers.length; j++) {
        if (dist2(s.x, s.y, G.towers[j].spot.x, G.towers[j].spot.y) < 150 * 150) near++;
      }
      const score = (cover.get(s) || 0) - near * 5;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (!best) break;
    const cost = towerCost(type);
    G.gold -= cost;
    const tw = new Tower(best, type, G);
    tw.invested = cost;
    best.tower = tw;
    G.towers.push(tw);
    built++;
    FX.ring(best.x, best.y, C(TOWERS[type].color, .85), 6, 40, .38, 2.4);
  }

  if (!built) {
    if (canStart) {
      // 建不起新塔，但玩家已经点了一键上阵：直接开波，别让他卡在建造阶段
      toast('金币不足 · 直接开波', '#ffc94d', 18);
      G.startWave(true);
    } else {
      AudioSys.sError();
      toast('金币不足', '#ff4d5e', 16);
    }
    return;
  }
  AudioSys.sBuild();
  G.selSpot = null;
  G.selTower = null;
  G.armedType = null;
  DOM.upPanel.classList.remove('show');
  bumpGold();
  refreshHUD();
  toast('一键上阵 · ' + built + ' 座 · -' + (startGold - G.gold) + ' 金币', '#3dffa0', 18);
  FX.text(640, 300, '一键上阵 ×' + built, '#3dffa0', 22);
  // 玩家点一键上阵就是「准备好了」：建造阶段直接开下一波，不再让他多点一次
  if (G.mode === 'build') G.startWave(true);
}

function doUpgrade() {
  const tw = G.selTower;
  if (!tw || tw.level >= 3) return;
  const c = tw.upgradeCost();
  if (G.gold < c) { AudioSys.sError(); toast('金币不足', '#ff4d5e', 16); return; }
  G.gold -= c; tw.invested += c; tw.level++;
  AudioSys.sUpgrade();
  FX.ring(tw.spot.x, tw.spot.y, C(tw.def.color, .9), 10, 70, .55, 3.5);
  FX.burst(tw.spot.x, tw.spot.y, tw.def.color, 18, 200, .5, 3);
  FX.text(tw.spot.x, tw.spot.y - 34, 'LV.' + tw.level, tw.def.color, 16);
  showUpgradePanel(tw);
  bumpGold();
}

function doSell() {
  const tw = G.selTower;
  if (!tw) return;
  G.gold += tw.sellValue();
  AudioSys.sSell();
  FX.burst(tw.spot.x, tw.spot.y, '#ffc94d', 14, 180, .45, 2.6);
  tw.spot.tower = null;
  const i = G.towers.indexOf(tw);
  if (i >= 0) G.towers.splice(i, 1);
  hideBuildBar();
  bumpGold();
  refreshHUD();
}

/* ---------- 三选一 ---------- */
function showCards() {
  G.mode = 'card';
  const pool = CARDS.filter(c => !(G.takenUnique[c.id]));
  const picked = [];
  const copy = pool.slice();
  for (let i = 0; i < 3 && copy.length; i++) {
    const k = randInt(0, copy.length - 1);
    picked.push(copy.splice(k, 1)[0]);
  }
  DOM.cpRow.innerHTML = picked.map(c =>
    '<div class="pcard" data-id="' + c.id + '" style="--cc:' + c.color + ';--ccg:' + C(c.color, .5) + '">' +
    '<div class="rar">' + c.rar + '</div>' +
    '<svg class="cico" viewBox="0 0 100 100" fill="none">' + cardIcon(c.id) + '</svg>' +
    '<div class="cnm">' + c.name + '</div>' +
    '<div class="cds">' + c.desc + '</div>' +
    '<div class="cbtn">选 择</div>' +
    '</div>'
  ).join('');
  Array.prototype.forEach.call(DOM.cpRow.children, el => {
    el.addEventListener('click', () => chooseCard(el.dataset.id));
  });
  DOM.cardPick.classList.add('show');
  hintOnce('cards', '每 2 波选 1 张强化卡，构筑本局流派', { el: DOM.cpRow }, 9000);
  AudioSys.sUpgrade();
}

function cardIcon(id) {
  const s = 'stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"';
  switch (id) {
    case 'atk': return '<path d="M50 14l9 20 22 3-16 15 4 22-19-11-19 11 4-22-16-15 22-3z" ' + s + '/><circle cx="50" cy="52" r="7" fill="#fff"/>';
    case 'spd': return '<circle cx="50" cy="50" r="30" ' + s + '/><path d="M50 30v22l15 9" ' + s + '/><path d="M84 26l6-8M90 38l9-1" ' + s + '/>';
    case 'gold': return '<circle cx="50" cy="50" r="28" ' + s + '/><path d="M50 32v36M40 42h16a8 8 0 010 16H40h20" ' + s + '/>';
    case 'slow': return '<path d="M50 16v68M22 33l56 34M78 33L22 67" ' + s + '/><circle cx="50" cy="50" r="10" fill="#fff"/>';
    case 'range': return '<circle cx="50" cy="50" r="12" ' + s + '/><circle cx="50" cy="50" r="26" ' + s + ' stroke-dasharray="5 5"/><circle cx="50" cy="50" r="38" ' + s + ' stroke-dasharray="3 7"/>';
    case 'crit': return '<circle cx="50" cy="50" r="28" ' + s + '/><circle cx="50" cy="50" r="15" ' + s + '/><circle cx="50" cy="50" r="5" fill="#fff"/><path d="M50 8v12M50 80v12M8 50h12M80 50h12" ' + s + '/>';
    case 'splash': return '<circle cx="50" cy="50" r="10" fill="#fff"/><path d="M50 22a28 28 0 0128 28M50 78A28 28 0 0122 50" ' + s + '/><path d="M50 10a40 40 0 0140 40M50 90A40 40 0 0110 50" ' + s + ' stroke-dasharray="4 6"/>';
    case 'repair': return '<path d="M50 84S18 62 18 40a18 18 0 0132-11 18 18 0 0132 11c0 22-32 44-32 44z" ' + s + '/><path d="M50 38v18M41 47h18" ' + s + '/>';
    case 'cash': return '<rect x="18" y="32" width="64" height="38" rx="5" ' + s + '/><circle cx="50" cy="51" r="10" ' + s + '/><path d="M28 32v38M72 32v38" ' + s + '/>';
    case 'discount': return '<path d="M20 20h30l30 30-30 30-30-30z" ' + s + '/><circle cx="36" cy="36" r="6" fill="#fff"/><path d="M40 60l20-20" ' + s + '/>';
    case 'bounty': return '<circle cx="50" cy="50" r="30" ' + s + ' stroke-dasharray="6 5"/><path d="M50 26l7 15 17 2-12 12 3 17-15-8-15 8 3-17-12-12 17-2z" fill="#fff"/>';
    case 'armor': return '<path d="M50 14l26 10v22c0 18-12 30-26 38-14-8-26-20-26-38V24z" ' + s + '/><path d="M50 30v34M38 44h24" ' + s + '/>';
    case 'hp': return '<path d="M50 14l30 14v20c0 20-14 32-30 40-16-8-30-20-30-40V28z" ' + s + '/><path d="M50 40v22M39 51h22" ' + s + '/>';
    case 'freeze': return '<circle cx="50" cy="50" r="30" ' + s + '/><path d="M50 22v56M28 36l44 28M72 36L28 64" ' + s + '/>';
    case 'overload': return '<path d="M56 12L30 52h18l-6 36 28-44H52z" fill="#fff"/>' +
      '<path d="M18 20l8 8M82 20l-8 8M14 66l10 4M86 66l-10 4" ' + s + '/>';
    case 'boom': return '<circle cx="50" cy="50" r="9" fill="#fff"/>' +
      '<path d="M50 16l7 18 18-9-9 18 18 7-18 7 9 18-18-9-7 18-7-18-18 9 9-18-18-7 18-7-9-18 18 9z" ' + s + '/>';
    case 'refund': return '<path d="M28 50a22 22 0 114 13" ' + s + '/><path d="M28 32v18h18" ' + s + '/>' +
      '<circle cx="50" cy="50" r="7" fill="#fff"/>';
    case 'greed': return '<path d="M14 50s14-22 36-22 36 22 36 22-14 22-36 22S14 50 14 50z" ' + s + '/>' +
      '<circle cx="50" cy="50" r="11" ' + s + '/><circle cx="50" cy="50" r="4" fill="#fff"/>';
  }
  return '<circle cx="50" cy="50" r="28" ' + s + '/>';
}

function chooseCard(id) {
  const c = CARDS.find(x => x.id === id);
  if (!c) return;
  DOM.cardPick.classList.remove('show');
  Coach.dismiss('cards');
  G.mode = 'build';
  try { c.apply(G); } catch (e) { console.error('card apply', id, e); }
  if (['repair', 'cash', 'hp', 'freeze'].indexOf(id) >= 0) G.takenUnique[id] = true;
  AudioSys.sUpgrade();
  toast('获得强化 · ' + c.name, c.color, 20);
  FX.ring(640, 360, C(c.color, .8), 40, 700, .8, 4);
  refreshHUD();
}

/* ---------- 局外强化商店 ---------- */
function updateShardUI() {
  if (DOM.shardVal) DOM.shardVal.textContent = Meta.shards;
  if (DOM.shopShard) DOM.shopShard.textContent = Meta.shards;
}

function renderShop() {
  updateShardUI();
  DOM.shopList.innerHTML = META_UPGRADES.map(u => {
    const lv = Meta.lv[u.id];
    const maxed = lv >= u.max;
    const cost = Meta.costOf(u.id);
    const canBuy = !maxed && Meta.shards >= cost;
    let pips = '';
    for (let i = 0; i < u.max; i++) pips += '<i class="' + (i < lv ? 'on' : '') + '"></i>';
    return '<div class="shopRow' + (maxed ? ' maxed' : '') + '">' +
      '<div class="sn">' +
        '<div class="nm">' + u.name + '<em>LV.' + lv + ' / ' + u.max + '</em></div>' +
        '<div class="ds">' + u.desc + ' <b>' + u.eff(lv) + '</b>' +
          (maxed ? ' <em style="font-style:normal;color:#ffc94d">已满级</em>' : ' → <b>' + u.eff(lv + 1) + '</b>') +
        '</div>' +
        '<div class="pips">' + pips + '</div>' +
      '</div>' +
      '<button class="buy" ' + (canBuy ? '' : 'disabled') + ' data-buy="' + u.id + '">' +
        (maxed ? '满级' : cost + ' ◆') + '</button>' +
    '</div>';
  }).join('');
  Array.prototype.forEach.call(DOM.shopList.querySelectorAll('[data-buy]'), b => {
    b.addEventListener('click', () => {
      if (Meta.buy(b.dataset.buy)) { AudioSys.sUpgrade(); renderShop(); }
      else { AudioSys.sError(); }
    });
  });
}

function openShop() {
  AudioSys.init(); AudioSys.resume(); AudioSys.sClick();
  renderShop();
  showModal('shop');
  hintOnce('shop', '碎片结算获得，可永久强化下一局', { el: DOM.shopList }, 8000);
}

/* ---------- 通关抉择 ---------- */
function showClearPanel() {
  G.mode = 'clear';
  AudioSys.setIntensity(0);
  AudioSys.sWin();
  FX.flash(.85);
  hideBuildBar();
  saveBest();
  DOM.clearKill.textContent = G.kills;
  DOM.clearHp.textContent = Math.ceil(G.hp);
  DOM.clearShard.textContent = '+' + Meta.rewardFor(G.wave, G.kills);
  showModal('clear');
  hintOnce('endless', G.maxWave + ' 波后可进无尽，记录最高波', { el: DOM.endlessBtn }, 8000);
}

/** 一局结束时发放碎片（只发一次） */
function grantShards() {
  if (G.shardsGranted) return 0;
  G.shardsGranted = true;
  const n = Meta.rewardFor(G.wave, G.kills);
  Meta.add(n);
  updateShardUI();
  return n;
}

/* ---------- 结算 ---------- */
function gameOver(reason) {
  if (G.mode === 'over') return;
  G.mode = 'over';
  G.overReason = reason || 'core';
  if (G.overReason === 'timeout') {
    G._timeShown = 0;
    if (DOM.timeVal) DOM.timeVal.textContent = '0:00';
    if (DOM.timeBox) DOM.timeBox.classList.add('warn');
  }
  AudioSys.setIntensity(0);
  AudioSys.stopMusic();
  AudioSys.sLose();
  FX.shake(20, .6);
  hideBuildBar();
  saveBest();
  const earnedShard = grantShards();
  setTimeout(() => {
    if (G.overReason === 'timeout') {
      DOM.resTitle.textContent = '时间耗尽';
      DOM.resTitle.className = 'rt lose';
      DOM.resSub.textContent = '3 分钟已到 · ' + (G.wave > 0 ? '星核在第 ' + G.wave + ' 波失守' : '未能开始第一波');
    } else {
      DOM.resTitle.textContent = '防线失守';
      DOM.resTitle.className = 'rt lose';
      DOM.resSub.textContent = (G.endless ? '无尽模式 · ' : '') + '星核在第 ' + G.wave + ' 波被摧毁';
    }
    DOM.resWave.textContent = G.wave;
    DOM.resPerfect.textContent = G.perfectWaves || 0;
    DOM.resKill.textContent = G.kills;
    DOM.resDmg.textContent = fmt(G.dmgDealt);
    DOM.resShard.textContent = '+' + earnedShard;
    showModal('result');
    // 广告复活机会
    G._reviveOk = false;
    if (G.overReason !== 'timeout' && !G.reviveUsed) {
      Ads.canPlay(ok => {
        if (ok && G.mode === 'over' && !G.reviveUsed) { G._reviveOk = true; refreshAdUI(); }
      });
    }
  }, 700);
}

function victory() {
  if (G.mode === 'over') return;
  G.mode = 'over';
  AudioSys.stopMusic();
  AudioSys.sWin();
  FX.flash(.9);
  hideBuildBar();
  for (let i = 0; i < 10; i++) {
    setTimeout(() => {
      FX.burst(rand(150, 1130), rand(120, 600), pick(['#2ef2ff', '#ffc94d', '#a06bff', '#3dffa0', '#ff3d9a']), 26, 320, 1.1, 4);
    }, i * 130);
  }
  saveBest();
  const earnedShard = grantShards();
  setTimeout(() => {
    DOM.resTitle.textContent = '星核守护成功';
    DOM.resTitle.className = 'rt win';
    DOM.resSub.textContent = '你守住了星核 · ' + G.maxWave + ' 波进攻全部结束';
    G._reviveOk = false;
    refreshAdUI();
    DOM.resWave.textContent = String(G.maxWave);
    DOM.resPerfect.textContent = G.perfectWaves || 0;
    DOM.resKill.textContent = G.kills;
    DOM.resDmg.textContent = fmt(G.dmgDealt);
    DOM.resShard.textContent = '+' + earnedShard;
    showModal('result');
  }, 1400);
}

function saveBest() {
  const bw = +(store('bestWave') || 0);
  const bk = +(store('bestKill') || 0);
  if (G.wave > bw) store('bestWave', G.wave);
  if (G.kills > bk) store('bestKill', G.kills);
  loadBest();
}
function loadBest() {
  DOM.bestWave.textContent = store('bestWave') || 0;
  DOM.bestKill.textContent = store('bestKill') || 0;
}

function showModal(which) {
  DOM.title.style.display = which === 'title' ? '' : 'none';
  DOM.result.style.display = which === 'result' ? '' : 'none';
  DOM.pauseBox.style.display = which === 'pause' ? '' : 'none';
  DOM.clearBox.style.display = which === 'clear' ? '' : 'none';
  DOM.shopBox.style.display = which === 'shop' ? '' : 'none';
  DOM.modal.classList.toggle('title-mode', which === 'title');
  if (which) DOM.modal.classList.add('show');
  else DOM.modal.classList.remove('show');
  if (which === 'title' && !Tutorial.on && Meta.shards > 0) {
    hintOnce('meta', '碎片可永久强化，点「强化核心」', { el: DOM.metaBtn }, 8000);
  }
}

/* =====================================================================
   §12  流程控制
   ===================================================================== */
function newRun() {
  G.map = buildMap();
  G.enemies.length = 0;
  G.towers.length = 0;
  G.bullets.length = 0;
  FX.clear();
  G.hp = 100; G.maxHp = 100;
  G.gold = 480;
  G.wave = 0;
  G.endless = false;
  G.runLeft = 180;
  G._timeShown = -1;
  G.overReason = '';
  G.spawnQ = [];
  G.waveT = 0;
  G.waveActive = false;
  G.kills = 0; G.dmgDealt = 0;
  G.perfectWaves = 0;
  G.waveHpStart = null;
  G.mods = resetMods();
  G.selSpot = null; G.selTower = null; G.hover = null;
  G.takenUnique = {};
  G.stasisT = 0;
  G.isBossWave = false;
  G.coreFlash = 0;
  G.adUsed = 0;
  G.reviveUsed = false;
  G.armedType = null;
  G.shardsGranted = false;
  autoWaveStart = 0;
  Meta.applyTo(G);
  Tutorial.beginIfNeeded();
  G.mode = 'build';
  G.speed = 1;
  DOM.speedBtn.textContent = '1×';
  DOM.speedBtn.classList.remove('on');
  hideBuildBar();
  showModal(null);
  refreshHUD();
  if (DOM.timeVal) DOM.timeVal.textContent = '3:00';
  if (DOM.timeBox) DOM.timeBox.classList.remove('warn');

  AudioSys.setIntensity(0);
  if (!Tutorial.on) toast('部署你的第一座防御塔', '#2ef2ff', 19);
}

function startGame() {
  AudioSys.init();
  AudioSys.resume();
  AudioSys.startMusic();
  AudioSys.setVol(0.7);
  newRun();
}

/* =====================================================================
   §13  输入
   ===================================================================== */
const mouse = { x: -999, y: -999, down: false };

function canvasPos(ev) {
  const r = DOM.canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - r.left) / r.width * 1280,
    y: (ev.clientY - r.top) / r.height * 720
  };
}

function hitSpot(x, y) {
  let best = null, bd = 34 * 34;
  for (const s of G.map ? G.map.spots : []) {
    const d = dist2(x, y, s.x, s.y);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

DOM.canvas.addEventListener('pointerdown', ev => {
  ev.preventDefault();
  AudioSys.resume();
  if (G.mode !== 'build' && G.mode !== 'wave') return;
  const p = canvasPos(ev);
  const s = hitSpot(p.x, p.y);
  if (s) {
    AudioSys.sClick();
    if (s.tower) { if (G.armedType) setArmed(null); showUpgradePanel(s.tower); }
    else if (G.armedType) doBuild(s, G.armedType);
    else showBuildBar(s);
  } else {
    if (G.armedType) setArmed(null);
    hideBuildBar();
  }
});

DOM.canvas.addEventListener('pointermove', ev => {
  const p = canvasPos(ev);
  mouse.x = p.x; mouse.y = p.y;
  if (G.mode !== 'build' && G.mode !== 'wave') { G.hover = null; return; }
  G.hover = hitSpot(p.x, p.y);
  DOM.canvas.style.cursor = G.hover ? 'pointer' : 'default';
});
DOM.canvas.addEventListener('pointerleave', () => { G.hover = null; mouse.x = mouse.y = -999; });

window.addEventListener('keydown', ev => {
  if (ev.repeat) return;
  const k = ev.key;
  if (k === ' ') {
    ev.preventDefault();
    if (G.mode === 'build') G.startWave();
    else if (G.mode === 'pauseAuto') { }
    return;
  }
  if (k === 'Escape') {
    ev.preventDefault();
    togglePause();
    return;
  }
  if (k === 'x' || k === 'X') { cycleSpeed(); return; }
  if (/^[1-5]$/.test(k) && (G.mode === 'build' || G.mode === 'wave')) {
    const t = TOWER_IDS[+k - 1];
    if (t) tryBuild(t);
  }
});

/* ---------- 按钮 ---------- */
DOM.startBtn.addEventListener('click', () => { AudioSys.init(); AudioSys.resume(); startGame(); });
DOM.againBtn.addEventListener('click', () => { startGame(); });
DOM.nextWaveBtn.addEventListener('click', () => {
  if (G.mode === 'build') G.startWave();
});
if (DOM.autoDeployBtn) DOM.autoDeployBtn.addEventListener('click', autoDeploy);

DOM.pauseBtn.addEventListener('click', togglePause);
DOM.resumeBtn.addEventListener('click', () => { togglePause(); });
DOM.quitBtn.addEventListener('click', () => {
  showModal('title');
  G.mode = 'menu';
  G.endless = false;
  G.runLeft = 180;
  AudioSys.stopMusic();
  G.map = null;
  hideBuildBar();
  loadBest();
  refreshHUD();
});

function togglePause() {
  if (G.mode === 'paused') {
    G.mode = G.pausedFrom || 'build';
    showModal(null);
    DOM.pauseBtn.classList.remove('on');
    AudioSys.resume();
  } else if (G.mode === 'build' || G.mode === 'wave') {
    G.pausedFrom = G.mode;
    G.mode = 'paused';
    showModal('pause');
    DOM.pauseBtn.classList.add('on');
  } else if (G.mode === 'card') {
    // 卡牌阶段不允许暂停
  }
}

function cycleSpeed() {
  G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 3 : 1;
  DOM.speedBtn.textContent = G.speed + '×';
  DOM.speedBtn.classList.toggle('on', G.speed > 1);
  AudioSys.sClick();
}
DOM.speedBtn.addEventListener('click', cycleSpeed);

DOM.soundBtn.addEventListener('click', () => {
  AudioSys.init();
  const m = !AudioSys.muted;
  AudioSys.setMuted(m);
  DOM.soundBtn.classList.toggle('on', !m);
  DOM.soundBtn.style.opacity = m ? '.5' : '1';
  if (!m) AudioSys.sClick();
});
DOM.soundBtn.style.opacity = '1';

DOM.vol.addEventListener('input', () => {
  const v = +DOM.vol.value / 100;
  AudioSys.setVol(v);
  if (AudioSys.muted && v > 0) { AudioSys.setMuted(false); DOM.soundBtn.style.opacity = '1'; }
  DOM.vol.style.background = 'linear-gradient(90deg,var(--cyan) ' + DOM.vol.value + '%,rgba(255,255,255,.14) ' + DOM.vol.value + '%)';
});

/* ---------- 激励视频广告 ---------- */
DOM.adBtn.addEventListener('click', () => {
  if (G.mode !== 'build' || G.adUsed >= 3 || Ads._busy) return;
  AudioSys.sClick();
  const label = DOM.adBtn.querySelector('.t1');
  DOM.adBtn.classList.add('busy');
  Ads.canPlay(ok => {
    if (!ok) {
      DOM.adBtn.classList.remove('busy');
      toast('广告暂不可用', '#ff4d5e', 16);
      return;
    }
    label.textContent = '加载中…';
    Ads.play(success => {
      DOM.adBtn.classList.remove('busy');
      label.textContent = '看广告';
      if (!success) { toast('未看完广告，未获得奖励', '#ff4d5e', 16); return; }
      G.adUsed++;
      G.addGold(200);
      FX.text(640, 320, '+200 金币', '#ffc94d', 26);
      toast('+200 金币', '#ffc94d', 20);
      AudioSys.sCoin();
      refreshHUD();
    });
  });
});

DOM.reviveBtn.addEventListener('click', () => {
  if (G.reviveUsed || G.mode !== 'over') return;
  AudioSys.sClick();
  DOM.reviveBtn.disabled = true;
  Ads.play(ok => {
    DOM.reviveBtn.disabled = false;
    if (!ok) { toast('未看完广告，无法复活', '#ff4d5e', 16); return; }
    G.reviveUsed = true;
    G._reviveOk = false;
    G.hp = Math.round(G.maxHp * 0.5);
    G.mode = G.waveActive ? 'wave' : 'build';
    showModal(null);
    refreshHUD();
    AudioSys.startMusic();
    AudioSys.setIntensity(G.mode === 'wave' ? (G.isBossWave ? 2 : 1) : 0);
    toast('星核重启 · 生命恢复 50%', '#3dffa0', 20);
    AudioSys.sUpgrade();
    FX.flash(.55);
    FX.ring(G.map.core.x, G.map.core.y, 'rgba(61,255,160,.9)', 20, 300, .9, 4);
  });
});

DOM.metaBtn.addEventListener('click', openShop);
DOM.shopClose.addEventListener('click', () => { showModal('title'); AudioSys.sClick(); updateShardUI(); });
DOM.shopReset.addEventListener('click', () => {
  const r = Meta.reset();
  if (r > 0) toast('强化已重置 · 返还 ' + Math.floor(r * 0.5) + ' 碎片', '#a06bff', 16);
  else toast('还没有强化可以重置', '#7d90b5', 15);
  AudioSys.sClick();
  renderShop();
});

DOM.endlessBtn.addEventListener('click', () => {
  AudioSys.sClick();
  G.endless = true;
  G.mode = 'build';
  showModal(null);
  AudioSys.setIntensity(0);
  toast('无尽模式开启 · 记录你守到的最高波', '#a06bff', 20);
  refreshHUD();
});
DOM.endRunBtn.addEventListener('click', () => {
  AudioSys.sClick();
  showModal(null);
  victory();
});

DOM.helpBtn.addEventListener('click', () => DOM.howto.classList.add('show'));
DOM.howBtn.addEventListener('click', () => DOM.howto.classList.add('show'));
DOM.howClose.addEventListener('click', () => DOM.howto.classList.remove('show'));
DOM.bbClose.addEventListener('click', hideBuildBar);
if (DOM.upTargetRow) DOM.upTargetRow.addEventListener('click', () => {
  const tw = G.selTower;
  if (!tw) return;
  const modes = ['first', 'last', 'strong', 'close'];
  const names = { first: '最前', last: '最后', strong: '最强', close: '最近' };
  tw.targetMode = modes[(modes.indexOf(tw.targetMode) + 1) % modes.length];
  if (DOM.upTarget) DOM.upTarget.textContent = names[tw.targetMode];
  AudioSys.sClick();
  toast('目标优先：' + names[tw.targetMode], tw.def.color, 14);
});
DOM.upBtn.addEventListener('click', doUpgrade);
DOM.sellBtn.addEventListener('click', doSell);

DOM.resetBtn.addEventListener('click', () => {
  store('bestWave', 0); store('bestKill', 0); loadBest();
  toast('记录已清除', '#7d90b5', 15);
  AudioSys.sClick();
});

if (DOM.replayTut) DOM.replayTut.addEventListener('click', () => {
  store('tut', 0);
  store('tutUp', 0);
  ['cards', 'shop', 'auto', 'hud', 'ad', 'revive', 'meta', 'endless'].forEach(function (id) {
    store('hint_' + id, 0);
  });
  toast('开始游戏时将重看新手引导', '#2ef2ff', 16);
  AudioSys.sClick();
});

/* =====================================================================
   §14  自适应缩放
   ===================================================================== */
function fitStage() {
  const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  DOM.stage.style.transform = 'scale(' + s + ')';
}
window.addEventListener('resize', fitStage);
fitStage();

/* =====================================================================
   §15  主循环
   ===================================================================== */
let last = performance.now();
let acc = 0;
const STEP = 1 / 60;

function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;

  const active = G.mode === 'build' || G.mode === 'wave';
  if (active) {
    const times = G.mode === 'wave' ? G.speed : G.speed;
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 12) {
      for (let s = 0; s < times; s++) G.update(STEP);
      acc -= STEP;
    }
    // 按钮状态
    if (G.mode === 'build') checkAutoWave();
    else if (autoWaveStart) { autoWaveStart = 0; resetAutoWaveUI(); }
    syncWaveSub();
    if (DOM.timeVal && !G.endless) {
      const left = Math.max(0, Math.ceil(G.runLeft));
      if (left !== G._timeShown) {
        G._timeShown = left;
        DOM.timeVal.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
        DOM.timeBox.classList.toggle('warn', left <= 30);
      }
    }
    DOM.nextWaveBtn.classList.toggle('wait', G.mode !== 'build');
    DOM.autoTip.style.opacity = G.mode === 'wave' ? '1' : '0';
    DOM.nextWaveBtn.style.opacity = G.mode === 'build' ? '1' : '.35';
    DOM.nextWaveBtn.style.pointerEvents = G.mode === 'build' ? 'auto' : 'none';
  } else {
    acc = 0;
    if (G.mode === 'over') FX.update(dt);   // 让爆炸余波自然消散
  }

  // 仅在标题 / 卡牌界面推进背景动画；结算与暂停时完全冻结，避免晃眼
  if (G.mode === 'menu' || G.mode === 'card') G.time += dt;
  Coach.tick(dt);
  render();
}

/* =====================================================================
   §16  启动
   ===================================================================== */
loadBest();
Meta.load();
MonsterArt.load();

// 多游戏合集：只在自家页面显示「返回合集」，4399 内嵌 / iframe 下自动隐藏（避免外链违规）
(function initBackLink() {
  try {
    const on4399 = /(^|\.)4399\.(com|cn)$/i.test(location.hostname) || /4399/i.test(location.href);
    const framed = window.top !== window.self;
    const el = document.getElementById('backLink');
    if (el && !on4399 && !framed) el.style.display = '';
  } catch (e) { /* 跨域访问 top 失败 = 处于 iframe，保持隐藏 */ }
})();
updateShardUI();
initBuildBar();
Ads.init();
DOM.vol.style.background = 'linear-gradient(90deg,var(--cyan) 70%,rgba(255,255,255,.14) 70%)';
G.mods = resetMods();
refreshHUD();
showModal('title');

// 首次交互解锁音频
function unlockAudio() {
  AudioSys.init();
  AudioSys.resume();
  if (G.mode !== 'menu') AudioSys.startMusic();
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

requestAnimationFrame(loop);

// 暴露到全局，方便调试
window.NeonCore = G;
window.NeonCoreMeta = Meta;
window.NeonCoreMonster = MonsterArt;
window.NeonCoreTutorial = Tutorial;

})();

