/* =====================================================================
   007 节拍轨道 / BEAT TRACK
   ---------------------------------------------------------------------
   四轨下落节奏点击：点亮方块落线时点击；空轨终止；漏音断连；
   一曲三段（演奏 → 金币 → 加速）；三档无尽；每日挑战；原创程序化音乐。
   纯单机、零外部素材、零构建。逻辑分辨率 1280×720。
   ===================================================================== */
(function () {
'use strict';

/* =====================================================================
   §0  基础工具
   ===================================================================== */
const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const pad2 = (n) => (n < 10 ? '0' : '') + n;
const nowSec = () => performance.now() / 1000;
// 主指针是触屏 → 手机提示；有鼠标/键盘 → 电脑提示
const IS_TOUCH = (() => {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && (navigator.maxTouchPoints || 0) > 0;
  } catch (e) { return false; }
})();

function store(k, v) {
  try {
    if (v === undefined) {
      const s = localStorage.getItem(k);
      return s === null ? null : JSON.parse(s);
    }
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) { return null; }
}

function C(hex, a) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (a === undefined) return `rgb(${r},${g},${b})`;
  return `rgba(${r},${g},${b},${a})`;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0);
}

function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

// ctx.roundRect polyfill（老 WebView）
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
  };
}

// 预渲染发光贴图：绝不使用 shadowBlur（手机掉帧）
const _glowCache = {};
function glow(hex) {
  const key = String(hex);
  if (_glowCache[key]) return _glowCache[key];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 96;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grd.addColorStop(0, C(hex, 0.95));
  grd.addColorStop(0.28, C(hex, 0.42));
  grd.addColorStop(1, C(hex, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, 96, 96);
  _glowCache[key] = cv;
  return cv;
}

/* =====================================================================
   §1  数据表
   ===================================================================== */
const VIEW_W = 720;
const VIEW_H = 1280;
// 页面 DOM 设计尺寸（手机竖屏）；画布内部仍用 720×1280 坐标，等比映射进来
const STAGE_W = 400;
const STAGE_H = 711;
const LANES = 4;
const LANE_X0 = 80;
const LANE_W = 140;
const PLAY_TOP = 150;
const HIT_Y = 1010;
const PAD_BOTTOM = 1120;
const TILE_W = 124;
const TILE_H = 44;
const PERFECT_S = 0.060;
const GREAT_S = 0.110;
const GOOD_S = 0.160;
const BASE_SCROLL = 280;
const STAR3 = 0.93;
const STAR2 = 0.82;

const SKINS = [
  { id: 'neon',     name: '霓虹', price: 0,    colors: ['#3ee7ff', '#ff5ccf', '#ffd166', '#6dffb0'], bg: '#070b1a', accent: '#3ee7ff' },
  { id: 'midnight', name: '午夜', price: 300,  colors: ['#6f8cff', '#a26bff', '#4fd1ff', '#9aa7ff'], bg: '#050817', accent: '#7c8cff' },
  { id: 'dawn',     name: '晨曦', price: 600,  colors: ['#ffb86b', '#ff7a9c', '#ffd166', '#ff9f68'], bg: '#170b12', accent: '#ffb86b' },
  { id: 'lava',     name: '熔岩', price: 1000, colors: ['#ff5b3d', '#ff2e63', '#ffb03a', '#ff7a00'], bg: '#180608', accent: '#ff5b3d' }
];

const SCALE = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10]
};

const PROG = {
  I_V_vi_IV: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
  I_IV_V_I:  [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]],
  i_VI_III_VII: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
  i_VI_VII_V:   [[0, 3, 7], [8, 12, 15], [10, 14, 17], [7, 11, 14]],
  i_VII_VI_VII: [[0, 3, 7], [10, 14, 17], [8, 12, 15], [10, 14, 17]],
  i_VI_VII_i:   [[0, 3, 7], [8, 12, 15], [10, 14, 17], [0, 3, 7]]
};

const SONGS = [
  {
    id: 'morning', title: '晨光电台', en: 'MORNING RADIO',
    bpm: 100, bars: 24, scale: 'major', root: 60, prog: 'I_V_vi_IV',
    density: [3, 4, 6], longRate: 0.05, goldRate: 0.06,
    unlock: 0, diff: 1, seed: 1001,
    color: '#3ee7ff', color2: '#34b7ff',
    desc: '凌晨四点的电台，只播给还没睡的人。'
  },
  {
    id: 'bicycle', title: '霓虹单车', en: 'NEON BICYCLE',
    bpm: 112, bars: 24, scale: 'major', root: 62, prog: 'I_IV_V_I',
    density: [3, 4, 6], longRate: 0.06, goldRate: 0.06,
    unlock: 0, diff: 2, seed: 1002,
    color: '#ffd166', color2: '#ff9f43',
    desc: '骑过雨后的高架，车灯把水洼切成两半。'
  },
  {
    id: 'store', title: '雨夜便利店', en: 'RAINY STORE',
    bpm: 120, bars: 26, scale: 'minor', root: 57, prog: 'i_VI_III_VII',
    density: [3, 4, 6], longRate: 0.08, goldRate: 0.06,
    unlock: 3, diff: 3, seed: 1003,
    color: '#7c8cff', color2: '#5b6cff',
    desc: '关东煮的热气，是这条街最后一盏灯。'
  },
  {
    id: 'pixel', title: '像素心跳', en: 'PIXEL HEART',
    bpm: 128, bars: 26, scale: 'minor', root: 64, prog: 'i_VI_VII_V',
    density: [4, 5, 7], longRate: 0.09, goldRate: 0.08,
    unlock: 6, diff: 4, seed: 1004,
    color: '#ff5ccf', color2: '#ff3da8',
    desc: '旧掌机的第七关，心跳和方波一起过载。'
  },
  {
    id: 'flight', title: '逆光飞行', en: 'BACKLIGHT FLIGHT',
    bpm: 140, bars: 28, scale: 'major', root: 62, prog: 'I_V_vi_IV',
    density: [4, 5, 7], longRate: 0.10, goldRate: 0.08,
    unlock: 9, diff: 5, seed: 1005,
    color: '#ff8a3d', color2: '#ff6b2b',
    desc: '跑道尽头是太阳，别眨眼。'
  },
  {
    id: 'pulse', title: '零点脉冲', en: 'MIDNIGHT PULSE',
    bpm: 152, bars: 30, scale: 'minor', root: 59, prog: 'i_VII_VI_VII',
    density: [4, 6, 8], longRate: 0.11, goldRate: 0.08,
    unlock: 12, diff: 6, seed: 1006,
    color: '#b28dff', color2: '#8c6bff',
    desc: '城市睡了，服务器还醒着。'
  },
  {
    id: 'dust', title: '超频星尘', en: 'OVERCLOCKED DUST',
    bpm: 164, bars: 32, scale: 'minor', root: 61, prog: 'i_VI_III_VII',
    density: [5, 6, 8], longRate: 0.12, goldRate: 0.08,
    unlock: 15, diff: 7, seed: 1007,
    color: '#6dffb0', color2: '#3ee7ff',
    desc: '把风扇拆掉，让频率替你说完。'
  },
  {
    id: 'final', title: '终焉节拍', en: 'FINAL BEAT',
    bpm: 176, bars: 36, scale: 'minor', root: 61, prog: 'i_VI_VII_i',
    density: [5, 7, 8], longRate: 0.14, goldRate: 0.10,
    unlock: 18, diff: 8, seed: 1008,
    color: '#ff4d6d', color2: '#ff2e63',
    desc: '最后一拍之后，世界重新计数。'
  }
];

const ENDLESS_TIERS = [
  { id: 'rookie',   name: '新手赛', en: 'ROOKIE',   start: 3.3, ramp: 0.6, cap: 6.5,  unlock: 0,  color: '#6dffb0' },
  { id: 'advanced', name: '高手赛', en: 'ADVANCED', start: 5.0, ramp: 1.0, cap: 9.0,  unlock: 6,  color: '#3ee7ff' },
  { id: 'master',   name: '大师赛', en: 'MASTER',   start: 7.5, ramp: 1.4, cap: 12.0, unlock: 12, color: '#ff5ccf' }
];

const DAILY_MODS = [
  { id: 'mirror', name: '镜像轨道', desc: '左右轨道翻转。谱面不变，落点全反过来。' },
  { id: 'speed',  name: '加速 10%', desc: '下落速度提高 10%，判定窗口不变。' },
  { id: 'gold',   name: '金币雨',   desc: '金币块数量翻倍，每块金币 +5。' },
  { id: 'hold',   name: '长条挑战', desc: '长条块更多、更长；提前松手仍算漏音。' }
];

const ACHIEVEMENTS = [
  { id: 'first',     name: '初次登台', desc: '完成新手引导', reward: 100, target: 1,
    prog: () => (Profile.data.tutorialCleared ? 1 : 0) },
  { id: 'star1',     name: '第一颗星', desc: '任意曲目获得 1 星', reward: 50, target: 1,
    prog: () => Math.max(0, ...SONGS.map((s) => Profile.song(s.id).stars)) },
  { id: 'star3',     name: '三星演奏', desc: '任意曲目获得 3 星', reward: 150, target: 3,
    prog: () => Math.max(0, ...SONGS.map((s) => Profile.song(s.id).stars)) },
  { id: 'combo100',  name: '百连击', desc: '单局最高连击达到 100', reward: 100, target: 100,
    prog: () => Profile.data.stats.maxCombo },
  { id: 'fc',        name: '全连一首', desc: '任意曲目全连（无漏音）', reward: 200, target: 1,
    prog: () => SONGS.reduce((n, s) => n + (Profile.song(s.id).fc ? 1 : 0), 0) },
  { id: 'ap',        name: '全完美', desc: '任意曲目全部完美', reward: 300, target: 1,
    prog: () => SONGS.reduce((n, s) => n + (Profile.song(s.id).ap ? 1 : 0), 0) },
  { id: 'clear4',    name: '四曲通', desc: '通关 4 首不同曲目', reward: 150, target: 4,
    prog: () => SONGS.reduce((n, s) => n + (Profile.song(s.id).stars > 0 ? 1 : 0), 0) },
  { id: 'rate6',     name: '六音速', desc: '无尽赛达到 6 块/秒', reward: 150, target: 6,
    prog: () => Math.max(0, ...ENDLESS_TIERS.map((t) => (Profile.data.endless[t.id] || {}).maxRate || 0)) },
  { id: 'endless5k', name: '无尽五千', desc: '任意无尽档位得分达到 5000', reward: 200, target: 5000,
    prog: () => Math.max(0, ...ENDLESS_TIERS.map((t) => (Profile.data.endless[t.id] || {}).best || 0)) },
  { id: 'daily1',    name: '每日打卡', desc: '完成 1 次每日挑战', reward: 100, target: 1,
    prog: () => Profile.data.daily.clearedCount || 0 },
  { id: 'coins1k',   name: '千金', desc: '累计获得 1000 金币', reward: 200, target: 1000,
    prog: () => Profile.data.stats.coinsEarned || 0 },
  { id: 'all8',      name: '曲目全开', desc: '8 首曲目全部通关', reward: 300, target: 8,
    prog: () => SONGS.reduce((n, s) => n + (Profile.song(s.id).stars > 0 ? 1 : 0), 0) }
];

const GUIDE_STEPS = [
  { tip: '点亮方块', sub: '点一下亮起的方块', wait: (g) => g.hits >= 1, fallback: 7 },
  { tip: '跟着节拍', sub: '再点 3 个，连起来', wait: (g) => g.hits >= 4, fallback: 9 },
  { tip: '长条按住', sub: '按住直到尾巴过线', wait: (g) => g.holds >= 1, fallback: 12 },
  { tip: '滑动连击', sub: '按住滑过连续方块', wait: (g) => g.dragHits >= 2, fallback: 11 }
];

const TUTORIAL_SONG = {
  id: 'tutorial', title: '第一拍', en: 'FIRST BEAT',
  bpm: 90, bars: 12, scale: 'major', root: 60, prog: 'I_V_vi_IV',
  density: [2, 3, 4], longRate: 0.2, goldRate: 0.05,
  unlock: 0, diff: 1, seed: 1,
  color: '#3ee7ff', color2: '#ff5ccf',
  desc: '只教四件事：点亮、长按、滑动、别碰空轨。'
};

/* =====================================================================
   §2  存档 / 档案
   ===================================================================== */
const Profile = {
  key: 'beat_track_save_v1',
  data: null,

  defaults() {
    return {
      v: 1,
      tutorialDone: false,
      tutorialCleared: false,
      tutorialReward: false,
      coins: 0,
      skin: 'neon',
      ownedSkins: ['neon'],
      songs: {},
      endless: {
        rookie: { best: 0, maxRate: 0, maxCombo: 0, plays: 0 },
        advanced: { best: 0, maxRate: 0, maxCombo: 0, plays: 0 },
        master: { best: 0, maxRate: 0, maxCombo: 0, plays: 0 }
      },
      daily: { date: '', best: 0, tiers: { clear: false, acc: false, fc: false }, clearedCount: 0, plays: 0, cleared: false },
      ach: {},
      stats: { plays: 0, notes: 0, perfect: 0, great: 0, good: 0, miss: 0, maxCombo: 0, coinsEarned: 0 },
      settings: { music: 70, sfx: 80, offset: 0, speed: 0.85, ghost: true, reduceFlash: false },
      seen: {}
    };
  },

  load() {
    const base = this.defaults();
    let d = null;
    try { d = store(this.key); } catch (e) { d = null; }
    if (d && typeof d === 'object') {
      Object.keys(base).forEach((k) => { if (d[k] !== undefined) base[k] = d[k]; });
      base.settings = Object.assign(this.defaults().settings, d.settings || {});
      base.stats = Object.assign(this.defaults().stats, d.stats || {});
      base.daily = Object.assign(this.defaults().daily, d.daily || {});
      base.daily.tiers = Object.assign(this.defaults().daily.tiers, (d.daily && d.daily.tiers) || {});
      base.endless = Object.assign(this.defaults().endless, d.endless || {});
      Object.keys(base.endless).forEach((id) => {
        base.endless[id] = Object.assign({ best: 0, maxRate: 0, maxCombo: 0, plays: 0 }, base.endless[id] || {});
      });
      base.ach = d.ach || {};
      base.songs = d.songs || {};
    }
    this.data = base;
    this.ensure();
    this.save();
  },

  save() { store(this.key, this.data); },

  ensure() {
    const d = this.data;
    SONGS.forEach((s) => {
      if (!d.songs[s.id]) {
        d.songs[s.id] = {
          best: 0, stars: 0, acc: 0, fc: false, ap: false, plays: 0,
          masterBest: 0, masterStars: 0, masterAcc: 0, masterFc: false, masterPlays: 0
        };
      }
    });
    if (!d.daily || d.daily.date !== todayKey()) {
      d.daily = {
        date: todayKey(), best: 0,
        tiers: { clear: false, acc: false, fc: false },
        clearedCount: d.daily ? d.daily.clearedCount || 0 : 0,
        plays: d.daily ? d.daily.plays || 0 : 0,
        cleared: false
      };
    }
    if ([0.85, 1, 1.15].indexOf(d.settings.speed) < 0) d.settings.speed = 0.85;
    if (!SKINS.some((s) => s.id === d.skin)) d.skin = 'neon';
    if (!Array.isArray(d.ownedSkins)) d.ownedSkins = ['neon'];
    if (d.ownedSkins.indexOf('neon') < 0) d.ownedSkins.unshift('neon');
    if (d.ownedSkins.indexOf(d.skin) < 0) d.ownedSkins.push(d.skin);
  },

  song(id) { return this.data.songs[id]; },

  totalStars() {
    return SONGS.reduce((n, s) => n + (this.song(s.id).stars || 0), 0);
  },

  masterStars() {
    return SONGS.reduce((n, s) => n + (this.song(s.id).masterStars || 0), 0);
  },

  unlockedCount() {
    const total = this.totalStars();
    return SONGS.reduce((n, s) => n + (total >= s.unlock ? 1 : 0), 0);
  },

  addCoins(n) {
    if (!n) return;
    this.data.coins += n;
    this.data.stats.coinsEarned += n;
    this.save();
  },

  spendCoins(n) {
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.save();
    return true;
  },

  checkAchievements() {
    const d = this.data;
    const got = [];
    ACHIEVEMENTS.forEach((a) => {
      if (d.ach[a.id]) return;
      let p = 0;
      try { p = a.prog() || 0; } catch (e) { p = 0; }
      if (p >= a.target) {
        d.ach[a.id] = Date.now();
        d.coins += a.reward;
        d.stats.coinsEarned += a.reward;
        got.push(a);
      }
    });
    if (got.length) this.save();
    return got;
  }
};

/* =====================================================================
   §3  程序化音频引擎
   ---------------------------------------------------------------------
   - 伴奏 / 鼓 / 贝斯 / 幽灵旋律全部 WebAudio 实时合成。
   - 点击方块播放对应旋律音；漏音时只有幽灵旋律（可在设置关闭）。
   - AudioContext 必须在用户手势后创建/恢复。
   ===================================================================== */
function songSections(song) {
  if (song._secs) return song._secs;
  const a = Math.max(3, Math.round(song.bars * 0.35));
  const b = Math.max(a + 3, Math.round(song.bars * 0.60));
  song._secs = [
    { start: 0, end: a, idx: 0, label: '起 · 演奏' },
    { start: a, end: b, idx: 1, label: '承 · 金币' },
    { start: b, end: song.bars, idx: 2, label: '终 · 加速' }
  ];
  return song._secs;
}

function sectionAtBar(song, bar) {
  const s = songSections(song);
  return bar < s[1].start ? 0 : bar < s[2].start ? 1 : 2;
}

const ENDLESS_PROG = PROG.i_VI_VII_V;

const AudioSys = {
  ctx: null, master: null, musicGain: null, sfxGain: null, comp: null,
  delay: null, delaySend: null, ready: false, playing: false, paused: false,
  pauseAt: 0, startAt: 0, song: null, mode: null, notes: null,
  backing: [], schedIdx: 0, timer: null, perfStart: 0, perfPaused: 0,
  endlessBar: -1, rate: 3.3, wave: null, noiseBuf: null,
  musicVol: 0.7, sfxVol: 0.8, ghost: true, _last: {},

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.ready = false; return; }
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 5;
      this.comp.attack.value = 0.003;
      this.comp.release.value = 0.25;
      this.master.connect(this.comp);
      this.comp.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.musicGain.connect(this.master);
      this.sfxGain.connect(this.master);

      this.delay = this.ctx.createDelay(1.0);
      this.delay.delayTime.value = 0.22;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.24;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1900;
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.30;
      this.delaySend.connect(this.delay);
      this.delay.connect(lp);
      lp.connect(fb);
      fb.connect(this.delay);
      lp.connect(this.musicGain);

      this.noiseBuf = this._makeNoise();
      this.wave = this._makePianoWave();
      this.ready = true;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) {
      this.ctx = null;
      this.ready = false;
    }
  },

  _makeNoise() {
    const len = Math.floor(this.ctx.sampleRate * 0.8);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },

  _makePianoWave() {
    const n = 16;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    imag[1] = 1.0;
    imag[2] = 0.52;
    imag[3] = 0.26;
    imag[4] = 0.14;
    imag[5] = 0.08;
    imag[6] = 0.045;
    imag[7] = 0.025;
    imag[8] = 0.015;
    try { return this.ctx.createPeriodicWave(real, imag); }
    catch (e) { return null; }
  },

  _now() { return this.ctx ? this.ctx.currentTime : nowSec(); },
  _at(t) {
    if (!this.ctx) return 0;
    return Math.max(t, this.ctx.currentTime + 0.001);
  },

  _tone(freq, when, dur, gain, type, dest, attack) {
    if (!this.ready || !this.ctx) return;
    const t = this._at(when);
    const o = this.ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    const a = attack === undefined ? 0.005 : attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.02, dur));
    o.connect(g);
    g.connect(dest || this.musicGain);
    o.start(t);
    o.stop(t + Math.max(a + 0.02, dur) + 0.02);
  },

  _piano(midi, when, dur, gain, dest, send) {
    if (!this.ready || !this.ctx) return;
    const t = this._at(when);
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const o = this.ctx.createOscillator();
    if (this.wave) o.setPeriodicWave(this.wave); else o.type = 'sine';
    o.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.12, dur));
    o.connect(g);
    g.connect(dest || this.musicGain);
    if (send && this.delaySend) {
      const s = this.ctx.createGain();
      s.gain.value = 0.28;
      g.connect(s);
      s.connect(this.delaySend);
    }
    o.start(t);
    o.stop(t + Math.max(0.12, dur) + 0.03);
  },

  _pad(freqs, when, dur, gain) {
    if (!this.ready || !this.ctx) return;
    const t = this._at(when);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    f.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.14);
    g.gain.setValueAtTime(gain, t + Math.max(0.2, dur - 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.24, dur));
    f.connect(g);
    g.connect(this.musicGain);
    freqs.forEach((fr, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.detune.value = (i - 1) * 5;
      o.connect(f);
      o.start(t);
      o.stop(t + Math.max(0.24, dur) + 0.03);
    });
  },

  _kick(when) {
    if (!this.ready || !this.ctx) return;
    const t = this._at(when);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.20, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    o.connect(g);
    g.connect(this.musicGain);
    o.start(t);
    o.stop(t + 0.22);
  },

  _noise(when, dur, gain, freq, type, dest) {
    if (!this.ready || !this.ctx || !this.noiseBuf) return;
    const t = this._at(when);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type || 'highpass';
    f.frequency.value = freq || 3000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, dur));
    src.connect(f);
    f.connect(g);
    g.connect(dest || this.musicGain);
    src.start(t);
    src.stop(t + Math.max(0.02, dur) + 0.02);
  },

  buildBacking(song, notes) {
    const ev = [];
    const beat = 60 / song.bpm;
    const barDur = beat * 4;
    const prog = PROG[song.prog];
    for (let bar = 0; bar < song.bars; bar++) {
      const si = sectionAtBar(song, bar);
      const chord = prog[bar % prog.length];
      const t = bar * barDur;
      const freqs = [
        song.root + chord[0],
        song.root + chord[1] + 12,
        song.root + chord[2] + 12
      ];
      ev.push({ t, kind: 'pad', freqs, dur: barDur * 0.96, gain: si === 2 ? 0.024 : 0.020 });
      const bassBeats = si === 2 ? [0, 1, 2, 3] : [0, 2];
      bassBeats.forEach((b) => ev.push({
        t: t + b * beat, kind: 'bass',
        freq: song.root + chord[0] - 12, dur: beat * 0.78, gain: 0.11
      }));
      const kicks = si === 2 ? [0, 1, 2, 3] : [0, 2];
      kicks.forEach((b) => ev.push({ t: t + b * beat, kind: 'kick' }));
      [1, 3].forEach((b) => ev.push({ t: t + b * beat, kind: 'snare' }));
      for (let h = 0; h < 8; h++) {
        ev.push({
          t: t + h * beat / 2, kind: 'hat',
          gain: si === 2 ? 0.020 : si === 1 ? 0.014 : 0.010
        });
      }
      if (si >= 1) {
        const arp = [chord[0], chord[1], chord[2], chord[1] + 12];
        for (let a = 0; a < 8; a++) {
          ev.push({
            t: t + a * beat / 2, kind: 'arp',
            freq: song.root + arp[a % 4] + 12,
            gain: si === 2 ? 0.030 : 0.021
          });
        }
      }
    }
    if (notes) {
      notes.forEach((n) => ev.push({ t: n.t, kind: 'ghost', midi: n.midi }));
    }
    ev.sort((a, b) => a.t - b.t);
    return ev;
  },

  scheduleEvent(ev, when) {
    if (ev.kind === 'ghost' && !this.ghost) return;
    switch (ev.kind) {
      case 'pad': this._pad(ev.freqs, when, ev.dur, ev.gain); break;
      case 'bass': this._tone(ev.freq, when, ev.dur, ev.gain, 'triangle', this.musicGain, 0.008); break;
      case 'kick': this._kick(when); break;
      case 'snare': this._noise(when, 0.11, 0.045, 1900, 'highpass', this.musicGain); break;
      case 'hat': this._noise(when, 0.035, ev.gain, 7200, 'highpass', this.musicGain); break;
      case 'arp': this._tone(ev.freq, when, 0.14, ev.gain, 'sine', this.musicGain, 0.004); break;
      case 'ghost': this._piano(ev.midi, when, 0.38, 0.028, this.musicGain, true); break;
    }
  },

  scheduleBacking(st) {
    const horizon = st + 0.25;
    while (this.schedIdx < this.backing.length && this.backing[this.schedIdx].t <= horizon) {
      const ev = this.backing[this.schedIdx++];
      if (ev.t < st - 0.10) continue;
      this.scheduleEvent(ev, this.startAt + ev.t);
    }
  },

  scheduleEndless(st) {
    const barDur = 4 * 60 / 128;
    const cur = Math.floor(st / barDur);
    if (this.endlessBar < 0) this.endlessBar = cur - 1;
    for (let b = this.endlessBar + 1; b <= cur + 1; b++) {
      if (b < 0) continue;
      const t = this.startAt + b * barDur;
      const chord = ENDLESS_PROG[b % 4];
      this.scheduleEvent({
        kind: 'pad', freqs: [48 + chord[0], 48 + chord[1] + 12, 48 + chord[2] + 12],
        dur: barDur * 0.95, gain: 0.020
      }, t);
      [0, 2].forEach((k) => this.scheduleEvent({ kind: 'kick' }, t + k * barDur / 4));
      [1, 3].forEach((k) => this.scheduleEvent({ kind: 'snare' }, t + k * barDur / 4));
      for (let h = 0; h < 8; h++) {
        this.scheduleEvent({ kind: 'hat', gain: this.rate >= 6 ? 0.021 : 0.013 }, t + h * barDur / 8);
      }
      for (let a = 0; a < 8; a++) {
        this.scheduleEvent({
          kind: 'arp', freq: 48 + chord[a % 3] + 12,
          gain: this.rate >= 6 ? 0.028 : 0.019
        }, t + a * barDur / 8);
      }
    }
    this.endlessBar = cur + 1;
  },

  start(song, mode, notes, offset) {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.stop(true);
    this.playing = true;
    this.paused = false;
    this.pauseAt = 0;
    this.song = song;
    this.mode = mode;
    this.notes = notes || null;
    this.schedIdx = 0;
    this.endlessBar = -1;
    this.rate = 3.3;
    this.backing = mode === 'endless' ? [] : this.buildBacking(song, notes);
    offset = offset || 0;
    this.startAt = this._now() + 1.0 - offset;
    this.perfStart = nowSec() + 1.0 - offset;
    this.perfPaused = 0;
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(0.0001, t);
      this.master.gain.setTargetAtTime(0.9, t + 0.02, 0.05);
    }
    if (offset === 0 && this.ready) {
      const base = this.startAt;
      [0, 0.4, 0.8].forEach((d, i) => {
        this._tone(880 + i * 110, base - 0.8 + d, 0.05, 0.045, 'sine', this.sfxGain, 0.002);
      });
    }
    if (this.backing.length) {
      let i = 0;
      while (i < this.backing.length && this.backing[i].t < offset - 0.08) i++;
      this.schedIdx = i;
    }
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  },

  tick() {
    if (!this.playing || this.paused) return;
    const st = this.songTime();
    if (st < -1.1) return;
    if (this.mode === 'endless') this.scheduleEndless(st);
    else this.scheduleBacking(st);
  },

  songTime() {
    if (this.paused) return this.pauseAt;
    if (this.ctx) return this.ctx.currentTime - this.startAt;
    return nowSec() - this.perfStart - this.perfPaused;
  },

  pause() {
    if (!this.playing || this.paused) return;
    this.pauseAt = this.songTime();
    this.paused = true;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0.0001, t, 0.03);
    }
  },

  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.startAt = this.ctx.currentTime - this.pauseAt;
      if (this.master) this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.05);
    } else {
      this.perfStart = nowSec() - this.pauseAt;
      this.perfPaused = 0;
    }
    let i = 0;
    while (i < this.backing.length && this.backing[i].t < this.pauseAt - 0.08) i++;
    this.schedIdx = i;
    this.endlessBar = -1;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  },

  seek(t) {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.playing = true;
    this.paused = false;
    this.pauseAt = 0;
    this.startAt = this._now() + 0.65 - t;
    this.perfStart = nowSec() + 0.65 - t;
    this.perfPaused = 0;
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(0.0001, now);
      this.master.gain.setTargetAtTime(0.9, now + 0.06, 0.05);
    }
    let i = 0;
    while (i < this.backing.length && this.backing[i].t < t - 0.08) i++;
    this.schedIdx = i;
    this.endlessBar = -1;
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  },

  stop(hard) {
    this.playing = false;
    this.paused = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0.0001, t, hard ? 0.02 : 0.06);
    }
    this.song = null;
    this.notes = null;
    this.backing = [];
    this.schedIdx = 0;
    this.endlessBar = -1;
  },

  endSong(sfx) {
    this.playing = false;
    this.paused = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (sfx) this.playSfx(sfx);
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0.0001, t + 0.55, 0.16);
    }
  },

  setVolumes(m, s) {
    this.musicVol = clamp(m / 100, 0, 1);
    this.sfxVol = clamp(s / 100, 0, 1);
    if (this.ready) {
      this.musicGain.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.03);
      this.sfxGain.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.03);
    }
  },

  setGhost(on) { this.ghost = !!on; },

  hit(midi, judge, gold) {
    if (!this.ready || !this.ctx) { this.playSfx(judge); return; }
    const vel = judge === 'perfect' ? 1 : judge === 'great' ? 0.84 : 0.66;
    const t = this.ctx.currentTime + 0.003;
    this._piano(midi, t, judge === 'perfect' ? 0.85 : 0.70, 0.24 * vel, this.musicGain, true);
    if (gold) this._tone(1760, t + 0.02, 0.10, 0.05, 'sine', this.sfxGain, 0.003);
    this.playSfx(judge);
  },

  playSfx(name) {
    if (!this.ready || !this.ctx) return;
    const now = this._now();
    const gap = name === 'miss' ? 0.09 : name === 'perfect' ? 0.035 : 0.025;
    if (this._last[name] && now - this._last[name] < gap) return;
    this._last[name] = now;
    const t = now;
    switch (name) {
      case 'perfect':
        this._tone(1318, t, 0.09, 0.045, 'sine', this.sfxGain, 0.003);
        this._tone(1760, t + 0.045, 0.10, 0.035, 'sine', this.sfxGain, 0.003);
        break;
      case 'great':
        this._tone(1046, t, 0.08, 0.040, 'sine', this.sfxGain, 0.003);
        break;
      case 'good':
        this._tone(784, t, 0.07, 0.035, 'sine', this.sfxGain, 0.003);
        break;
      case 'miss':
        this._tone(180, t, 0.11, 0.035, 'sawtooth', this.sfxGain, 0.004);
        break;
      case 'wrong':
        this._tone(92, t, 0.34, 0.12, 'sawtooth', this.sfxGain, 0.004);
        this._noise(t, 0.22, 0.09, 900, 'lowpass', this.sfxGain);
        break;
      case 'coin':
        this._tone(1568, t, 0.06, 0.040, 'sine', this.sfxGain, 0.003);
        this._tone(2093, t + 0.055, 0.08, 0.035, 'sine', this.sfxGain, 0.003);
        break;
      case 'shield':
        this._tone(523, t, 0.08, 0.045, 'triangle', this.sfxGain, 0.004);
        this._tone(784, t + 0.07, 0.12, 0.04, 'triangle', this.sfxGain, 0.004);
        break;
      case 'ui':
        this._tone(660, t, 0.035, 0.025, 'sine', this.sfxGain, 0.002);
        break;
      case 'clear':
        [523, 659, 784, 1046].forEach((f, i) => {
          this._tone(f, t + i * 0.09, 0.22, 0.05, 'triangle', this.sfxGain, 0.004);
        });
        break;
      case 'fail':
        this._tone(220, t, 0.5, 0.07, 'sawtooth', this.sfxGain, 0.008);
        this._tone(147, t + 0.14, 0.55, 0.06, 'sawtooth', this.sfxGain, 0.008);
        break;
      case 'cal':
        this._tone(1000, t, 0.04, 0.04, 'sine', this.sfxGain, 0.002);
        break;
    }
  }
};

/* =====================================================================
   §4  谱面生成
   ===================================================================== */
function buildChart(song) {
  if (song._chart) return song._chart;
  const beat = 60 / song.bpm;
  const barDur = beat * 4;
  const lead = 1.0;
  const scale = SCALE[song.scale];
  const prog = PROG[song.prog];
  const rng = mulberry32(song.seed);
  const notes = [];
  const busy = [0, 0, 0, 0];
  let deg = 6;
  let prevLane = 1;
  let sameLane = 0;
  let noteCount = 0;
  let sweep = null;

  for (let bar = 0; bar < song.bars; bar++) {
    const si = sectionAtBar(song, bar);
    const chord = prog[bar % prog.length];
    const density = clamp(song.density[si], 1, 8);
    const firstOfSection = (bar === songSections(song)[1].start || bar === songSections(song)[2].start);
    const steps = [];
    if (firstOfSection) steps.push(2);
    else steps.push(0);

    const pool = [2, 4, 6, 1, 3, 5, 7, 0];
    // 确定性洗牌
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    for (let i = 0; i < pool.length && steps.length < density; i++) {
      const st = pool[i];
      if (steps.indexOf(st) >= 0) continue;
      if (firstOfSection && st === 0) continue;
      steps.push(st);
    }
    steps.sort((a, b) => a - b);

    if (si === 2 && rng() < 0.16) {
      sweep = { dir: rng() < 0.5 ? 1 : -1, lane: rng() < 0.5 ? 0 : 3, left: 4 };
    }

    for (let si2 = 0; si2 < steps.length; si2++) {
      const step = steps[si2];
      const t = lead + bar * barDur + step * beat / 2;

      // 音高：强拍先找和弦音，弱拍在音阶内游走
      let d = deg;
      if (step % 2 === 0) {
        const tones = [];
        for (let k = 0; k < 15; k++) {
          const pc = (song.root + scale[k % 7] + 12 * Math.floor(k / 7)) % 12;
          for (let ci = 0; ci < chord.length; ci++) {
            if ((song.root + chord[ci]) % 12 === pc) { tones.push(k); break; }
          }
        }
        d = tones.length ? tones[Math.floor(rng() * tones.length)] : deg;
      } else {
        const delta = (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 2));
        d = clamp(deg + delta, 0, 14);
      }
      deg = d;
      const midi = song.root + scale[d % 7] + 12 * Math.floor(d / 7);

      // 轨道：音高偏右 + 相邻游走 + 偶尔扫弦
      let lane;
      if (sweep && sweep.left > 0) {
        lane = clamp(sweep.lane, 0, 3);
        sweep.lane += sweep.dir;
        sweep.left--;
        if (sweep.lane < 0 || sweep.lane > 3) {
          sweep.dir *= -1;
          sweep.lane = clamp(sweep.lane, 0, 3);
        }
      } else {
        const target = clamp(Math.floor((midi - song.root) / 5), 0, 3);
        if (rng() < 0.55) lane = target;
        else if (rng() < 0.70) lane = clamp(prevLane + (rng() < 0.5 ? -1 : 1), 0, 3);
        else lane = Math.floor(rng() * 4);
        if (lane === prevLane) {
          sameLane++;
          if (sameLane >= 2) {
            lane = (lane + 1 + Math.floor(rng() * 3)) % 4;
            sameLane = 0;
          }
        } else sameLane = 0;
      }

      // 占轨检查：长条期间同轨不再生成
      let tries = 0;
      while (t < busy[lane] + 0.045 && tries < 4) {
        lane = (lane + 1) % 4;
        tries++;
      }
      if (t < busy[lane] + 0.045) continue;

      let dur = 0;
      if (step > 0 && step < 7 && rng() < song.longRate * (si === 2 ? 1.25 : 1)) {
        dur = (rng() < 0.30 ? 1.5 : 1.0) * beat;
      }

      let gold = false;
      if (si === 1 && noteCount % 4 === 0) gold = true;
      else if (rng() < song.goldRate) gold = true;

      notes.push({ t, lane, midi, dur, gold, bar, step });
      busy[lane] = t + dur + 0.05;
      prevLane = lane;
      noteCount++;
      if (step === 0 || step === 4) {
        deg = clamp(deg + (rng() < 0.5 ? -1 : 1), 0, 14);
      }
    }
  }

  notes.sort((a, b) => a.t - b.t);
  if (!notes.length || notes[0].t > 1.4) {
    notes.unshift({ t: 1.0, lane: 1, midi: song.root + 4, dur: 0, gold: false, bar: 0, step: 0 });
  }
  let endTime = 0;
  for (let i = 0; i < notes.length; i++) endTime = Math.max(endTime, notes[i].t + notes[i].dur);
  const chart = { notes, total: notes.length, endTime: endTime + 1.2, songId: song.id };
  song._chart = chart;
  return chart;
}

function buildTutorialChart() {
  if (TUTORIAL_SONG._chart) return TUTORIAL_SONG._chart;
  const song = TUTORIAL_SONG;
  const beat = 60 / song.bpm;
  const barDur = beat * 4;
  const lead = 0.8;
  const notes = [];
  function add(bar, step, lane, midi, beats, gold) {
    notes.push({
      t: lead + bar * barDur + step * beat / 2,
      lane, midi, dur: (beats || 0) * beat, gold: !!gold
    });
  }

  // 0–1 小节：8 个单块
  const laneA = [1, 2, 0, 3, 1, 2, 1, 3];
  const midiA = [64, 67, 60, 72, 64, 67, 64, 71];
  for (let i = 0; i < 8; i++) add(Math.floor(i / 4), (i % 4) * 2, laneA[i], midiA[i], 0, false);

  // 2–3 小节：两个长条
  add(2, 0, 0, 60, 2, false);
  add(3, 0, 3, 72, 2, false);

  // 4–5 小节：滑动串
  const dragA = [0, 1, 2, 3, 2, 1, 0, 1];
  const dragMidiA = [60, 62, 64, 67, 64, 62, 60, 62];
  for (let i = 0; i < 8; i++) add(4 + Math.floor(i / 4), (i % 4) * 2, dragA[i], dragMidiA[i], 0, false);

  // 6–7 小节：自由单块 + 一个金币
  const laneB = [1, 0, 2, 3, 2, 1, 3, 2];
  const midiB = [64, 60, 65, 67, 65, 60, 71, 67];
  for (let i = 0; i < 8; i++) add(6 + Math.floor(i / 4), (i % 4) * 2, laneB[i], midiB[i], 0, i === 3);

  // 8–9 小节：再给一次滑动串
  const dragB = [3, 2, 1, 0, 1, 2, 3, 2];
  for (let i = 0; i < 8; i++) add(8 + Math.floor(i / 4), (i % 4) * 2, dragB[i], dragMidiA[i], 0, false);

  // 10–11 小节：收尾（长条 + 最后一拍）
  add(10, 0, 0, 60, 0, false);
  add(10, 2, 2, 64, 0, false);
  add(10, 4, 1, 67, 0, false);
  add(10, 6, 3, 72, 0, true);
  add(11, 0, 1, 67, 2, false);
  add(11, 4, 3, 72, 0, false);

  notes.sort((a, b) => a.t - b.t);
  let endTime = 0;
  for (let i = 0; i < notes.length; i++) endTime = Math.max(endTime, notes[i].t + notes[i].dur);
  const chart = { notes, total: notes.length, endTime: endTime + 1.2, songId: 'tutorial' };
  song._chart = chart;
  return chart;
}

function cloneChart(chart, song, opts) {
  opts = opts || {};
  const beat = 60 / song.bpm;
  const out = chart.notes.map((n) => ({
    t: n.t,
    lane: opts.mirror ? (3 - n.lane) : n.lane,
    midi: n.midi,
    dur: n.dur,
    gold: n.gold,
    state: 'idle',
    judge: null,
    holdPid: null,
    holdDone: false,
    missed: false,
    fromDrag: false,
    broke: false
  }));
  if (opts.gold) {
    out.forEach((n, i) => { if (i % 5 === 0) n.gold = true; });
  }
  if (opts.hold) {
    const nextSame = [Infinity, Infinity, Infinity, Infinity];
    for (let i = out.length - 1; i >= 0; i--) {
      const n = out[i];
      if (n.dur > 0 && n.t + n.dur * 1.5 < nextSame[n.lane] - 0.05) {
        n.dur *= 1.5;
      }
      nextSame[n.lane] = Math.min(nextSame[n.lane], n.t);
    }
    const lastEnd = [0, 0, 0, 0];
    for (let i = 0; i < out.length; i++) {
      const n = out[i];
      if (n.t < lastEnd[n.lane] - 0.01) continue;
      if (n.dur === 0 && i % 3 === 0) {
        let next = Infinity;
        for (let j = i + 1; j < out.length; j++) {
          if (out[j].lane === n.lane) { next = out[j].t; break; }
        }
        if (next - n.t > 1.2) n.dur = beat * 0.9;
      }
      lastEnd[n.lane] = Math.max(lastEnd[n.lane], n.t + n.dur + 0.05);
    }
  }
  let endTime = 0;
  for (let i = 0; i < out.length; i++) endTime = Math.max(endTime, out[i].t + out[i].dur);
  return { notes: out, total: out.length, endTime: endTime + 1.2, songId: chart.songId };
}

function rollDaily() {
  const date = todayKey();
  const h = hashStr(date);
  const song = SONGS[h % SONGS.length];
  const mod = DAILY_MODS[(h >>> 5) % DAILY_MODS.length];
  return { date, song, mod };
}

/* =====================================================================
   §5  4399 激励视频（仅在平台 SDK 可用时显示入口）
   ===================================================================== */
const Ads = {
  sdk: null, remain: -1, loading: false, v2: null, _ad: null, _busy: false,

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
    if (window.BeatAds && typeof window.BeatAds.play === 'function') { this.sdk = 'custom'; return; }
    if (this.is4399()) { this.loadLegacy(); return; }
    this.sdk = 'none';
  },

  loadLegacy() {
    if (this.loading) return;
    this.loading = true;
    const urls = [
      'https://h.api.4399.com/h5mini-2.0/h5api-interface.php',
      'http://h.api.4399.com/h5mini-2.0/h5api-interface.php'
    ];
    let i = 0;
    const fail = () => { this.loading = false; this.sdk = 'none'; };
    const next = () => {
      if (i >= urls.length) { fail(); return; }
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = () => {
        this.loading = false;
        this.sdk = (window.h5api && typeof window.h5api.playAd === 'function') ? 'h5api' : 'none';
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
    setTimeout(() => { if (!this.sdk) fail(); }, 6000);
  },

  canPlay(cb) {
    this.init();
    if (this.sdk === 'h5api') {
      let done = false;
      const fin = (ok, r) => { if (done) return; done = true; clearTimeout(tm); cb(ok, r); };
      const tm = setTimeout(() => fin(false, 0), 4000);
      try {
        window.h5api.canPlayAd((d) => {
          const ok = !!(d && (d.canPlayAd || (d.remain | 0) > 0));
          this.remain = d && d.remain != null ? d.remain : -1;
          fin(ok, this.remain);
        });
      } catch (e) { fin(false, 0); }
      return;
    }
    if (this.sdk === 'v2' || this.sdk === 'custom') { cb(true, -1); return; }
    cb(false, 0);
  },

  play(cb) {
    this.init();
    if (this._busy) { cb(false); return; }
    this._busy = true;
    const done = (ok) => { this._busy = false; if (cb) cb(ok); };

    if (this.sdk === 'h5api') {
      let settled = false;
      const fin = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(tm);
        if (ok) this.remain = Math.max(0, this.remain - 1);
        done(ok);
      };
      const tm = setTimeout(() => fin(false), 180000);
      try {
        window.h5api.playAd((o) => {
          const c = o && o.code;
          if (c === 10001) fin(true);
          else if (c === 10010 || (c && c !== 10000)) fin(false);
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'v2') {
      let settled = false;
      const fin = (ok) => { if (settled) return; settled = true; clearTimeout(tm); done(ok); };
      const tm = setTimeout(() => fin(false), 180000);
      try {
        if (!this._ad) {
          this._ad = this.v2.createRewardedVideoAd({
            adPlatform: '4399',
            adPosition: 'beat_track_reward',
            onComplete: (r) => fin(!!(r && r.data && r.data.isCompleted)),
            onError: () => fin(false),
            onClose: (r) => { if (!settled) setTimeout(() => fin(false), 700); }
          });
        }
        if (!this._ad) { fin(false); return; }
        this._ad.load((r) => {
          if (!r || r.code !== 0) { fin(false); return; }
          this._ad.show({ adPosition: 'beat_track_reward' }, (r2) => {
            if (!(r2 && r2.code === 0)) fin(false);
          });
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'custom') {
      try { window.BeatAds.play((ok) => done(!!ok)); }
      catch (e) { done(false); }
      return;
    }
    done(false);
  }
};

/* =====================================================================
   §6  游戏状态与核心逻辑
   ===================================================================== */
const G = {
  state: 'menu', mode: 'performance', song: null, chart: null, notes: [], totalNotes: 0,
  runId: 0, time: 0, freezeTime: 0, freezeNow: 0, overT: 0, failReason: '', failLane: null,
  result: null, resultShown: false,
  score: 0, combo: 0, maxCombo: 0, perfect: 0, great: 0, good: 0, miss: 0,
  holdBreak: 0, wrong: 0, gold: 0, coins: 0, shield: 0,
  master: false, daily: false, dailyInfo: null, dailyMod: null, trial: false,
  section: 0, sectionLabel: '', sectionSpeed: 1, speedScale: 1, playSpeed: 1,
  rate: 3.3, hearts: 3, tier: null, endlessNext: 0, endlessCount: 0,
  endlessRng: null, endlessLane: 1, endlessDegree: 6,
  guide: null, tutorial: false, replayTutorial: false,
  particles: [], rings: [], texts: [], banner: null,
  shake: 0, flash: 0, flashColor: '#ffffff', comboPop: 0,
  lastLaneTap: [-9, -9, -9, -9],
  pointers: new Map(), holds: new Map(),
  reviveUsed: false, doubleUsed: false, adChecked: false, adAvailable: false,
  cal: null, bgStars: null, fakeNotes: null, attractT: 0
};

function resetRunStats() {
  G.score = 0; G.combo = 0; G.maxCombo = 0;
  G.perfect = 0; G.great = 0; G.good = 0; G.miss = 0;
  G.holdBreak = 0; G.wrong = 0; G.gold = 0; G.coins = 0;
  G.section = 0; G.sectionLabel = '';
  G.sectionSpeed = 1; G.shield = 0;
  G.guide = null; G.particles = []; G.rings = []; G.texts = [];
  G.banner = null; G.shake = 0; G.flash = 0; G.comboPop = 0;
  G.lastLaneTap = [-9, -9, -9, -9];
  G.pointers.clear(); G.holds.clear();
  G.result = null; G.resultShown = false;
  G.reviveUsed = false; G.doubleUsed = false;
  G.overT = 0; G.failReason = ''; G.failLane = null;
  G.hearts = 3; G.rate = 3.3;
  G.endlessNext = 0; G.endlessCount = 0;
  G.endlessLane = 1; G.endlessDegree = 6;
}

function startPerformance(song, opts) {
  opts = opts || {};
  AudioSys.init();
  if (!opts.daily && !opts.trial && Profile.totalStars() < song.unlock) {
    toast('再获得 ' + song.unlock + ' 颗星即可解锁');
    return;
  }
  if (opts.master && Profile.song(song.id).stars < 3) {
    toast('大师谱需要该曲 3 星');
    return;
  }
  const chart = buildChart(song);
  let mods = {};
  G.daily = !!opts.daily;
  G.dailyInfo = opts.dailyInfo || null;
  G.dailyMod = G.dailyInfo ? G.dailyInfo.mod : null;
  G.speedScale = G.dailyMod && G.dailyMod.id === 'speed' ? 1.1 : 1;
  if (G.dailyMod) {
    mods.mirror = G.dailyMod.id === 'mirror';
    mods.gold = G.dailyMod.id === 'gold';
    mods.hold = G.dailyMod.id === 'hold';
  }
  const clone = cloneChart(chart, song, mods);
  G.song = song;
  G.chart = clone;
  G.notes = clone.notes;
  G.totalNotes = clone.total;
  G.master = !!opts.master;
  G.mode = G.daily ? 'daily' : (opts.master ? 'master' : 'performance');
  G.tutorial = false;
  G.replayTutorial = false;
  G.trial = !!opts.trial || G.daily;
  resetRunStats();
  G.daily = !!opts.daily;
  G.dailyInfo = opts.dailyInfo || null;
  G.dailyMod = G.dailyInfo ? G.dailyInfo.mod : null;
  G.master = !!opts.master;
  G.speedScale = G.dailyMod && G.dailyMod.id === 'speed' ? 1.1 : 1;
  G.playSpeed = (Profile.data.settings.speed || 1) * (G.master ? 1.15 : 1);
  G.shield = (opts.trial || G.daily) ? 0 : (song.diff <= 2 ? 1 : 0);
  if (G.master) G.shield = 0;
  G.state = 'play';
  G.runId++;
  G.time = -1;
  hideScreens();
  showHUD();
  updateSkipButton();
  AudioSys.start(song, 'performance', G.notes, 0);
}

function startTutorial(replay) {
  AudioSys.init();
  const chart = buildTutorialChart();
  const clone = cloneChart(chart, TUTORIAL_SONG, {});
  G.song = TUTORIAL_SONG;
  G.chart = clone;
  G.notes = clone.notes;
  G.totalNotes = clone.total;
  G.mode = 'tutorial';
  G.tutorial = true;
  G.replayTutorial = !!replay;
  G.master = false;
  G.daily = false;
  G.dailyInfo = null;
  G.dailyMod = null;
  G.trial = true;
  G.speedScale = 1;
  G.playSpeed = 1;
  resetRunStats();
  G.shield = Infinity;
  G.guide = {
    active: true, step: 0, hits: 0, holds: 0, dragHits: 0,
    stepT: 0, hintT: 0, wrongs: 0, graduated: false, lastWrong: -9
  };
  G.state = 'play';
  G.runId++;
  G.time = -1;
  hideScreens();
  showHUD();
  updateSkipButton();
  AudioSys.start(TUTORIAL_SONG, 'performance', G.notes, 0);
}

function startEndless(tier) {
  if (Profile.totalStars() < tier.unlock) {
    toast('无尽赛 · ' + tier.name + ' 需要 ' + tier.unlock + ' 颗星');
    return;
  }
  AudioSys.init();
  G.mode = 'endless';
  G.tutorial = false;
  G.daily = false;
  G.master = false;
  G.trial = false;
  G.song = null;
  G.chart = null;
  G.notes = [];
  G.totalNotes = 0;
  G.tier = tier;
  G.speedScale = 1;
  G.playSpeed = 1;
  resetRunStats();
  G.tier = tier;
  G.hearts = 3;
  G.rate = tier.start;
  G.endlessNext = 1.15;
  G.endlessRng = mulberry32(4242 + G.runId * 17);
  G.state = 'play';
  G.runId++;
  G.time = -1;
  hideScreens();
  showHUD();
  updateSkipButton();
  AudioSys.start(null, 'endless', null, 0);
  AudioSys.rate = G.rate;
}

function startDaily() {
  const info = rollDaily();
  startPerformance(info.song, { daily: true, dailyInfo: info, trial: true });
}

function update(dt) {
  updateEffects(dt);
  if (G.state === 'over') {
    G.overT += dt;
    if (!G.resultShown && G.overT > (G.failReason ? 0.62 : 0.35)) showResult();
    return;
  }
  if (G.state !== 'play') return;
  const t = AudioSys.songTime();
  G.time = t;
  if (t < 0) { updateBanner(dt); return; }
  if (G.mode === 'endless') updateEndless(t);
  else updateChart(t);
  updateBanner(dt);
  G.comboPop = Math.max(0, G.comboPop - dt);
  if (G.guide && G.guide.active) updateGuide(dt);
}

function offsetSec() {
  return (Profile.data.settings.offset || 0) / 1000;
}

function winScale() {
  return G.master ? 0.85 : 1;
}

function updateChart(t) {
  const judgeT = t - offsetSec();
  const win = GOOD_S * winScale();
  const secs = songSections(G.song);
  const bar = clamp(Math.floor((t - 1.0) / (4 * 60 / G.song.bpm)), 0, G.song.bars - 1);
  const si = sectionAtBar(G.song, bar);
  if (si > G.section) {
    G.section = si;
    G.sectionLabel = secs[si].label;
    G.sectionSpeed = si === 2 ? 1.18 : 1;
    G.banner = { text: secs[si].label, sub: si === 2 ? '速度提升' : si === 1 ? '金币段' : '演奏段', color: si === 2 ? '#ff5ccf' : si === 1 ? '#ffd166' : '#3ee7ff', t: 0, dur: 1.4 };
    G.flash = Math.max(G.flash, 0.18);
    G.flashColor = si === 2 ? '#ff5ccf' : '#3ee7ff';
    AudioSys.playSfx('ui');
  }

  for (let i = 0; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.state === 'idle' && judgeT > n.t + win) missNote(n);
  }

  // 长条按住中：到尾巴自动完成
  G.holds.forEach((n, pid) => {
    if (n.state === 'holding' && judgeT >= n.t + n.dur - 0.04) {
      completeHold(n);
    }
  });

  if (t > G.chart.endTime) finishRun();
}

function updateEndless(t) {
  const tier = G.tier;
  const nextRate = Math.min(tier.cap, tier.start + Math.floor(t / 10) * tier.ramp);
  if (Math.abs(nextRate - G.rate) > 0.001) {
    G.rate = nextRate;
    AudioSys.rate = nextRate;
  }

  const judgeT = t - offsetSec();
  while (G.endlessNext < t + 2.1) {
    const rng = G.endlessRng;
    let lane = 0;
    if (G.endlessCount % 7 === 0) {
      const dir = rng() < 0.5 ? 1 : -1;
      lane = (G.endlessLane + dir + 4) % 4;
    } else if (rng() < 0.55) {
      lane = clamp(G.endlessLane + (rng() < 0.5 ? -1 : 1), 0, 3);
    } else {
      lane = Math.floor(rng() * 4);
    }
    if (lane === G.endlessLane && rng() < 0.6) lane = (lane + 2) % 4;
    G.endlessLane = lane;
    G.endlessDegree = clamp(G.endlessDegree + (rng() < 0.5 ? -1 : 1) * (rng() < 0.7 ? 1 : 2), 0, 14);
    const scale = SCALE.major;
    const midi = 60 + scale[G.endlessDegree % 7] + 12 * Math.floor(G.endlessDegree / 7);
    G.notes.push({
      t: G.endlessNext, lane, midi, dur: 0,
      gold: G.endlessCount % 12 === 0,
      state: 'idle', judge: null, holdPid: null, holdDone: false,
      missed: false, fromDrag: false, broke: false, endless: true
    });
    G.endlessCount++;
    const step = 1 / G.rate;
    G.endlessNext += step * (0.92 + rng() * 0.16);
  }

  for (let i = 0; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.state === 'idle' && judgeT > n.t + GOOD_S) {
      n.state = 'miss';
      G.miss++;
      G.combo = 0;
      G.hearts--;
      spawnMiss(n.lane, '漏音');
      AudioSys.playSfx('miss');
      if (G.hearts <= 0) { failRun('hearts'); return; }
    }
  }

  if (t - (G._lastCleanup || 0) > 2) {
    G._lastCleanup = t;
    G.notes = G.notes.filter((n) => !(n.state !== 'idle' && n.t < t - 1.6));
  }
}

function missNote(n) {
  if (n.state !== 'idle') return;
  n.state = 'miss';
  n.missed = true;
  G.miss++;
  G.combo = 0;
  G.comboPop = 0;
  spawnMiss(n.lane, '漏音');
  AudioSys.playSfx('miss');
  if (G.mode === 'endless') {
    G.hearts--;
    if (G.hearts <= 0) failRun('hearts');
  }
}

function startHold(n, pid, judge) {
  n.state = 'holding';
  n.judge = judge;
  n.holdPid = pid;
  G.holds.set(pid, n);
  AudioSys.hit(n.midi, judge, n.gold);
  spawnText(70 + n.lane * 140 + LANE_W / 2, HIT_Y - 54, '按住', judge === 'perfect' ? '#6dffb0' : '#ffd166', 18);
  G.comboPop = 0.18;
  G.lastLaneTap[n.lane] = G.time;
}

function completeHold(n) {
  if (n.state !== 'holding') return;
  n.state = 'hit';
  n.holdDone = true;
  G.holds.delete(n.holdPid);
  awardNote(n, n.judge || 'great', true, true, false);
  if (G.guide) G.guide.holds++;
}

function breakHold(n) {
  if (!n || n.state !== 'holding') return;
  n.state = 'miss';
  n.broke = true;
  G.holds.delete(n.holdPid);
  G.holdBreak++;
  G.miss++;
  G.combo = 0;
  spawnMiss(n.lane, '早放');
  AudioSys.playSfx('miss');
}

function awardNote(n, judge, isHold, silent, fromDrag) {
  if (n.state === 'hit' || n.state === 'miss') return;
  n.state = 'hit';
  n.judge = judge;
  n.fromDrag = !!fromDrag;
  const base = judge === 'perfect' ? 100 : judge === 'great' ? 70 : 40;
  const comboMult = 1 + Math.min(G.combo, 100) * 0.01;
  const speedMult = G.mode === 'endless' ? 1 + Math.max(0, G.rate - 3.3) * 0.08 : 1;
  let pts = base * comboMult * speedMult;
  if (n.gold) pts *= 2;
  if (G.master) pts *= 1.2;
  G.score += Math.round(pts);

  G.combo++;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  if (judge === 'perfect') G.perfect++;
  else if (judge === 'great') G.great++;
  else G.good++;
  if (n.gold) { G.gold++; G.coins += 5; }

  if (!silent) AudioSys.hit(n.midi, judge, n.gold);
  else if (n.gold) AudioSys.playSfx('coin');

  spawnHit(n.lane, judge, n.gold, isHold);
  G.comboPop = 0.24;

  if (G.guide && G.tutorial) {
    G.guide.hits++;
    if (fromDrag) G.guide.dragHits++;
  }
  if (G.combo === 50 || G.combo === 100) {
    spawnText(VIEW_W / 2, 330, G.combo + ' 连击！', G.combo >= 100 ? '#ff5ccf' : '#ffd166', 30);
    G.flash = Math.max(G.flash, 0.22);
    G.flashColor = G.combo >= 100 ? '#ff5ccf' : '#ffd166';
  }
}

function tapLane(lane, pid, fromDrag) {
  if (G.state !== 'play' || G.time < 0) return;
  const judgeT = G.time - offsetSec();
  const scl = winScale();
  const pWin = PERFECT_S * scl;
  const gWin = GREAT_S * scl;
  const okWin = GOOD_S * scl;
  let best = null;
  let bestAbs = 999;
  for (let i = 0; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.state !== 'idle' || n.lane !== lane) continue;
    const d = judgeT - n.t;
    const abs = Math.abs(d);
    if (abs <= okWin && abs < bestAbs) { best = n; bestAbs = abs; }
  }
  if (best) {
    const judge = bestAbs <= pWin ? 'perfect' : bestAbs <= gWin ? 'great' : 'good';
    G.lastLaneTap[lane] = G.time;
    if (best.dur > 0) startHold(best, pid, judge);
    else awardNote(best, judge, false, false, !!fromDrag);
    return;
  }
  if (fromDrag) return;
  if (G.tutorial) { guideWrong(lane); return; }
  if (G.time - G.lastLaneTap[lane] < 0.14) return;
  if (G.shield > 0) {
    G.shield--;
    G.shake = 8;
    G.flash = Math.max(G.flash, 0.35);
    G.flashColor = '#3ee7ff';
    spawnText(laneCenter(lane), HIT_Y - 60, '护盾抵消', '#3ee7ff', 20);
    AudioSys.playSfx('shield');
    return;
  }
  failRun('wrong', lane);
}

function laneCenter(lane) { return LANE_X0 + lane * LANE_W + LANE_W / 2; }

function guideWrong(lane) {
  if (!G.guide) return;
  G.guide.wrongs++;
  if (G.time - G.guide.lastWrong > 1.1) {
    G.guide.lastWrong = G.time;
    spawnText(laneCenter(lane), HIT_Y - 70, '空轨！正式演奏会终止', '#ff4d6d', 16);
    G.flash = Math.max(G.flash, 0.18);
    G.flashColor = '#ff4d6d';
    G.shake = Math.max(G.shake, 5);
    AudioSys.playSfx('wrong');
  }
}

function updateGuide(dt) {
  const g = G.guide;
  if (!g || !g.active || g.graduated) return;
  g.stepT += dt;
  g.hintT += dt;
  const stp = GUIDE_STEPS[g.step];
  if (!stp) { g.graduated = true; return; }
  const ok = stp.wait(g);
  const fallback = stp.fallback && g.stepT > stp.fallback;
  if (ok || fallback) {
    g.step++;
    g.stepT = 0;
    g.hintT = 0;
    AudioSys.playSfx('ui');
    if (g.step >= GUIDE_STEPS.length) {
      g.graduated = true;
      G.banner = { text: '引导完成', sub: '跟到最后，别碰空轨', color: '#6dffb0', t: 0, dur: 1.6 };
    }
  }
}

function skipGuide() {
  if (!G.guide) return;
  G.guide.active = false;
  Profile.data.tutorialDone = true;
  Profile.save();
  AudioSys.stop(true);
  G.state = 'menu';
  hideHUD();
  showScreen('songs');
  toast('已跳过引导 · 可在「玩法」里重看');
}

function failRun(reason, lane) {
  if (G.state !== 'play') return;
  G.state = 'over';
  G.failReason = reason || 'wrong';
  G.failLane = lane == null ? null : lane;
  G.freezeTime = G.time;
  G.freezeNow = nowSec();
  G.overT = 0;
  G.resultShown = false;
  G.shake = 18;
  G.flash = 0.8;
  G.flashColor = '#ff3355';
  if (lane != null) spawnX(lane);
  if (G.guide) G.guide.active = false;
  AudioSys.endSong(reason === 'wrong' ? 'wrong' : 'fail');
  G.result = computeResult(false);
  saveRunResult(false);
  Profile.checkAchievements().forEach((a) => toast('成就解锁：' + a.name + ' +' + a.reward + ' 金币'));
  Profile.save();
}

function finishRun() {
  if (G.state !== 'play') return;
  G.state = 'over';
  G.failReason = '';
  G.freezeTime = Math.min(G.time, G.chart ? G.chart.endTime : G.time);
  G.freezeNow = nowSec();
  G.overT = 0;
  G.resultShown = false;
  G.flash = Math.max(G.flash, 0.4);
  G.flashColor = '#3ee7ff';
  if (G.guide) G.guide.active = false;
  AudioSys.endSong('clear');
  G.result = computeResult(true);
  saveRunResult(true);
  Profile.checkAchievements().forEach((a) => toast('成就解锁：' + a.name + ' +' + a.reward + ' 金币'));
  Profile.save();
}

function computeResult(clear) {
  const attempted = G.perfect + G.great + G.good + G.miss;
  const total = G.mode === 'endless' ? Math.max(1, attempted) : Math.max(1, G.totalNotes);
  const acc = (G.perfect + G.great * 0.7 + G.good * 0.4) / total;
  const hitCount = G.perfect + G.great + G.good;
  const fc = clear && G.miss === 0 && G.holdBreak === 0 && G.wrong === 0 &&
    (G.mode === 'endless' ? true : hitCount === G.totalNotes);
  const ap = clear && G.perfect === G.totalNotes && G.totalNotes > 0;
  let stars = 0;
  if (clear && G.mode !== 'endless' && !G.daily) {
    stars = acc >= STAR3 ? 3 : acc >= STAR2 ? 2 : 1;
  }
  const rank = !clear ? '败' : acc >= 0.97 ? '极' : acc >= 0.93 ? '优' : acc >= 0.85 ? '良' : acc >= 0.70 ? '中' : '差';
  return {
    clear: !!clear,
    mode: G.mode,
    tutorial: G.tutorial,
    daily: G.daily,
    songId: G.song ? G.song.id : null,
    songTitle: G.song ? G.song.title : (G.tier ? G.tier.name : ''),
    master: G.master,
    score: G.score,
    accuracy: acc,
    stars,
    rank,
    fc,
    ap,
    perfect: G.perfect,
    great: G.great,
    good: G.good,
    miss: G.miss,
    holdBreak: G.holdBreak,
    maxCombo: G.maxCombo,
    gold: G.gold,
    coins: G.coins,
    notes: total,
    rate: G.rate,
    hearts: G.hearts,
    failReason: G.failReason,
    best: 0,
    newBest: false,
    dailyRewards: []
  };
}

function saveRunResult(clear) {
  const res = G.result;
  const stats = Profile.data.stats;
  stats.plays++;
  stats.notes += G.perfect + G.great + G.good + G.miss;
  stats.perfect += G.perfect;
  stats.great += G.great;
  stats.good += G.good;
  stats.miss += G.miss;
  if (G.maxCombo > stats.maxCombo) stats.maxCombo = G.maxCombo;

  if (G.tutorial) {
    const d = Profile.data;
    d.tutorialDone = true;
    if (clear) d.tutorialCleared = true;
    let reward = 0;
    if (clear && !d.tutorialReward && !G.replayTutorial) {
      reward = 100;
      d.tutorialReward = true;
      Profile.addCoins(100);
    }
    res.coins = reward;
    res.stars = clear ? 3 : 0;
    res.rank = clear ? '极' : '中';
    if (G.replayTutorial) res.replay = true;
    Profile.save();
    return;
  }

  if (G.mode === 'endless') {
    const rec = Profile.data.endless[G.tier.id];
    const before = rec.best || 0;
    rec.best = Math.max(before, G.score);
    rec.maxRate = Math.max(rec.maxRate || 0, G.rate);
    rec.maxCombo = Math.max(rec.maxCombo || 0, G.maxCombo);
    rec.plays = (rec.plays || 0) + 1;
    res.best = before;
    res.newBest = clear ? false : G.score > before;
    res.coins = G.coins;
    if (G.coins) Profile.addCoins(G.coins);
    Profile.save();
    return;
  }

  if (G.daily) {
    const d = Profile.data.daily;
    d.best = Math.max(d.best || 0, G.score);
    d.plays = (d.plays || 0) + 1;
    if (!d.cleared && clear) { d.cleared = true; d.clearedCount = (d.clearedCount || 0) + 1; }
    let reward = 0;
    if (clear) {
      const tiers = [
        { key: 'clear', ok: true, coins: 80, label: '通关' },
        { key: 'acc', ok: res.accuracy >= 0.80, coins: 120, label: '准确率 80%' },
        { key: 'fc', ok: res.fc, coins: 200, label: '全连' }
      ];
      tiers.forEach((t) => {
        if (t.ok && !d.tiers[t.key]) {
          d.tiers[t.key] = true;
          reward += t.coins;
          res.dailyRewards.push(t);
        }
      });
    }
    const baseCoins = G.coins + (clear ? 20 + (G.song ? G.song.diff : 1) * 10 : 0) + reward;
    res.coins = baseCoins;
    if (baseCoins) Profile.addCoins(baseCoins);
    res.best = d.best;
    res.newBest = G.score >= d.best && G.score > 0;
    Profile.save();
    return;
  }

  const rec = Profile.song(G.song.id);
  const field = G.master ? 'master' : '';
  const starsKey = G.master ? 'masterStars' : 'stars';
  const bestKey = G.master ? 'masterBest' : 'best';
  const accKey = G.master ? 'masterAcc' : 'acc';
  const fcKey = G.master ? 'masterFc' : 'fc';
  const playsKey = G.master ? 'masterPlays' : 'plays';
  const beforeBest = rec[bestKey] || 0;
  const firstClear = clear && (rec[starsKey] || 0) === 0;
  let coins = G.coins;
  if (clear) {
    coins += 20 + (G.song.diff || 1) * 10;
    if (firstClear) coins += 50;
    if (res.stars >= 3) coins += 30;
    if (res.fc) coins += 50;
  }
  res.best = beforeBest;
  res.newBest = G.score > beforeBest;
  res.coins = coins;
  rec[playsKey] = (rec[playsKey] || 0) + 1;
  if (clear) {
    rec[starsKey] = Math.max(rec[starsKey] || 0, res.stars);
    rec[bestKey] = Math.max(beforeBest, G.score);
    rec[accKey] = Math.max(rec[accKey] || 0, res.accuracy);
    if (res.fc) rec[fcKey] = true;
    if (res.ap && !G.master) rec.ap = true;
  }
  if (coins) Profile.addCoins(coins);
  Profile.save();
}

function pauseGame() {
  if (G.state !== 'play') return;
  G.state = 'paused';
  G.freezeNow = nowSec();
  AudioSys.pause();
  showPauseScreen();
}

function resumeGame() {
  if (G.state !== 'paused') return;
  hideScreens();
  G.state = 'play';
  showHUD();
  AudioSys.resume();
}

function retryRun() {
  if (!G.song && G.mode !== 'endless') { showScreen('songs'); return; }
  hideScreens();
  if (G.tutorial) startTutorial(G.replayTutorial);
  else if (G.mode === 'endless') startEndless(G.tier);
  else if (G.daily) startDaily();
  else startPerformance(G.song, { master: G.master });
}

function nextSong() {
  if (!G.song) { showScreen('songs'); return; }
  const idx = SONGS.findIndex((s) => s.id === G.song.id);
  const total = Profile.totalStars();
  for (let i = idx + 1; i < SONGS.length; i++) {
    if (total >= SONGS[i].unlock) {
      startPerformance(SONGS[i], { master: false });
      return;
    }
  }
  toast('已经到最后一首已解锁曲目');
}

function quitToSongs() {
  AudioSys.stop(true);
  G.state = 'menu';
  hideHUD();
  hideScreens();
  showScreen('songs');
}

function reviveRun() {
  if (G.state !== 'over' || !G.failReason || G.reviveUsed) return;
  Ads.play((ok) => {
    if (!ok) { toast('广告未完成，未消耗复活次数'); return; }
    if (G.state !== 'over' || !G.failReason) return;
    G.reviveUsed = true;
    G.resultShown = false;
    G.overT = 0;
    G.state = 'play';
    G.failReason = '';
    G.combo = 0;
    G.holds.clear();
    G.pointers.clear();
    G.shield = G.mode === 'endless' ? 0 : 1;
    G.hearts = 3;
    const resumeAt = Math.max(0, G.freezeTime - 0.35);
    if (G.mode === 'endless') {
      G.notes.forEach((n) => {
        if (n.state === 'idle' && n.t < resumeAt + 0.55) n.state = 'past';
      });
      G.endlessNext = resumeAt + 0.9;
    } else {
      G.notes.forEach((n) => {
        if (n.state === 'idle' && n.t < resumeAt + 0.55) n.state = 'past';
      });
    }
    G.banner = { text: '复活 · 继续', sub: '护盾已就位', color: '#ffd166', t: 0, dur: 1.5 };
    hideScreens();
    showHUD();
    AudioSys.seek(resumeAt);
    G.time = resumeAt;
    toast('复活成功 · 继续');
  });
}

function doubleCoins() {
  if (G.state !== 'over' || !G.result || G.doubleUsed || !G.result.clear) return;
  Ads.play((ok) => {
    if (!ok) { toast('广告未完成'); return; }
    if (G.state !== 'over' || !G.result || G.doubleUsed) return;
    G.doubleUsed = true;
    const add = G.result.coins;
    if (add > 0) Profile.addCoins(add);
    G.result.coins += add;
    G.result.doubled = true;
    updateResultCoins();
    if (DOM && DOM.btnDouble) DOM.btnDouble.classList.add('hidden');
    Profile.save();
    toast('金币翻倍 +' + add);
  });
}

/* =====================================================================
   §7  输入
   ===================================================================== */
function canvasPoint(e) {
  const rect = gameCanvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * VIEW_W,
    y: (e.clientY - rect.top) / rect.height * VIEW_H
  };
}

function pointLane(x, y) {
  if (x < LANE_X0 || x >= LANE_X0 + LANE_W * LANES) return -1;
  if (y < PLAY_TOP || y > PAD_BOTTOM + 50) return -1;
  return clamp(Math.floor((x - LANE_X0) / LANE_W), 0, LANES - 1);
}

function onPointerDown(e) {
  AudioSys.init();
  if (G.cal) return;
  if (G.state !== 'play') return;
  const p = canvasPoint(e);
  const lane = pointLane(p.x, p.y);
  if (lane < 0) return;
  e.preventDefault();
  try { gameCanvas.setPointerCapture(e.pointerId); } catch (err) {}
  G.pointers.set(e.pointerId, { lane, down: true });
  tapLane(lane, e.pointerId, false);
}

function onPointerMove(e) {
  if (G.state !== 'play' || G.cal) return;
  const ptr = G.pointers.get(e.pointerId);
  if (!ptr) return;
  const p = canvasPoint(e);
  const lane = pointLane(p.x, p.y);
  if (lane < 0 || lane === ptr.lane) return;
  if (G.holds.has(e.pointerId)) {
    breakHold(G.holds.get(e.pointerId));
  } else {
    tapLane(lane, e.pointerId, true);
  }
  ptr.lane = lane;
}

function onPointerUp(e) {
  if (G.holds.has(e.pointerId)) breakHold(G.holds.get(e.pointerId));
  G.pointers.delete(e.pointerId);
}

const KEY_LANES = {
  KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3,
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3
};

function onKeyDown(e) {
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'play') { pauseGame(); e.preventDefault(); }
    else if (G.state === 'paused') { resumeGame(); e.preventDefault(); }
    return;
  }
  if (G.state === 'over') {
    if (e.code === 'KeyR') { retryRun(); e.preventDefault(); }
    if (e.code === 'Enter') { if (G.result && G.result.clear) nextSong(); else retryRun(); e.preventDefault(); }
    return;
  }
  if (G.state !== 'play') return;
  const lane = KEY_LANES[e.code];
  if (lane === undefined) return;
  e.preventDefault();
  const pid = 'key' + e.code;
  if (G.holds.has(pid)) return;
  tapLane(lane, pid, false);
}

function onKeyUp(e) {
  const lane = KEY_LANES[e.code];
  if (lane === undefined) return;
  const pid = 'key' + e.code;
  if (G.holds.has(pid)) breakHold(G.holds.get(pid));
}

/* =====================================================================
   §8  音画校准
   ===================================================================== */
function startCalibration() {
  AudioSys.init();
  const now = AudioSys.ctx ? AudioSys._now() : nowSec();
  G.cal = { start: now, taps: [], timer: null };
  G.cal.timer = setInterval(() => {
    if (!G.cal) return;
    AudioSys.playSfx('cal');
  }, 500);
  showScreen('calibrate');
  updateCalUI();
}

function calTap() {
  if (!G.cal) return;
  const now = AudioSys.ctx ? AudioSys._now() : nowSec();
  const ph = (now - G.cal.start) % 0.5;
  const off = ph > 0.25 ? ph - 0.5 : ph;
  G.cal.taps.push(off);
  AudioSys.playSfx('ui');
  updateCalUI();
  if (G.cal.taps.length >= 8) {
    const arr = G.cal.taps.slice().sort((a, b) => a - b);
    const median = (arr[3] + arr[4]) / 2;
    let ms = Math.round(median * 1000 / 10) * 10;
    ms = clamp(ms, -150, 150);
    Profile.data.settings.offset = ms;
    Profile.save();
    stopCalibration();
    if (DOM.setOffset) DOM.setOffset.value = String(ms);
    if (DOM.offsetVal) DOM.offsetVal.textContent = ms + ' 毫秒';
    toast('校准完成 · 偏移 ' + ms + ' 毫秒');
  }
}

function stopCalibration() {
  if (G.cal && G.cal.timer) clearInterval(G.cal.timer);
  G.cal = null;
  hideScreens();
  showScreen('settings');
}

function updateCalUI() {
  if (DOM.calCount) DOM.calCount.textContent = (G.cal ? G.cal.taps.length : 0) + ' / 8';
}

/* =====================================================================
   §9  特效
   ===================================================================== */
function skinColors() {
  const skin = SKINS.find((s) => s.id === Profile.data.skin) || SKINS[0];
  return skin.colors;
}

function spawnText(x, y, str, color, size) {
  G.texts.push({ x, y, str, color: color || '#fff', size: size || 18, t: 0, life: 0.9 });
}

function spawnHit(lane, judge, gold, hold) {
  const cols = skinColors();
  const col = gold ? '#ffd166' : cols[lane];
  const x = laneCenter(lane);
  const n = hold ? 18 : 12;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const sp = 90 + Math.random() * 250;
    G.particles.push({
      x, y: HIT_Y - 6,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 40,
      life: 0.35 + Math.random() * 0.35,
      max: 0.7, size: 2 + Math.random() * 4, color: gold ? '#ffd166' : (Math.random() < 0.5 ? col : '#ffffff')
    });
  }
  G.rings.push({ x, y: HIT_Y - 4, r: 10, life: 0.32, max: 0.32, color: col });
  const label = judge === 'perfect' ? '完美' : judge === 'great' ? '优秀' : '良好';
  spawnText(x, HIT_Y - 48, label, judge === 'perfect' ? '#6dffb0' : judge === 'great' ? '#ffd166' : '#8ea6c8', judge === 'perfect' ? 20 : 17);
  if (gold) spawnText(x, HIT_Y - 76, '+5', '#ffd166', 15);
}

function spawnMiss(lane, label) {
  const x = laneCenter(lane);
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * TAU;
    const sp = 50 + Math.random() * 130;
    G.particles.push({
      x, y: HIT_Y - 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.3 + Math.random() * 0.25, max: 0.55, size: 2 + Math.random() * 3, color: '#ff4d6d'
    });
  }
  spawnText(x, HIT_Y - 48, label || '漏音', '#ff4d6d', 16);
}

function spawnX(lane) {
  const x = laneCenter(lane);
  G.rings.push({ x, y: HIT_Y, r: 20, life: 0.5, max: 0.5, color: '#ff3355' });
  spawnText(x, HIT_Y - 70, '空轨！', '#ff3355', 24);
}

function updateEffects(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 380 * dt;
    p.life -= dt;
    if (p.life <= 0) G.particles.splice(i, 1);
  }
  for (let i = G.rings.length - 1; i >= 0; i--) {
    const r = G.rings[i];
    r.r += 420 * dt;
    r.life -= dt;
    if (r.life <= 0) G.rings.splice(i, 1);
  }
  for (let i = G.texts.length - 1; i >= 0; i--) {
    const t = G.texts[i];
    t.y -= 38 * dt;
    t.t += dt;
    if (t.t >= t.life) G.texts.splice(i, 1);
  }
  G.shake = Math.max(0, G.shake - dt * 55);
  G.flash = Math.max(0, G.flash - dt * 2.7);
  G.comboPop = Math.max(0, G.comboPop - dt);
}

function updateBanner(dt) {
  if (!G.banner) return;
  G.banner.t += dt;
  if (G.banner.t >= G.banner.dur) G.banner = null;
}

/* =====================================================================
   §10  画面
   ===================================================================== */
const stage = $('stage');
const gameCanvas = $('game');
const ctx = gameCanvas.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);
gameCanvas.width = VIEW_W * DPR;
gameCanvas.height = VIEW_H * DPR;
gameCanvas.style.width = STAGE_W + 'px';
gameCanvas.style.height = STAGE_H + 'px';
// 画布 backing 保持 720×1280，由 CSS 一次性缩放到 400×711 舞台；不要在这里再缩放一次
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

function fitStage() {
  const w = window.innerWidth, h = window.innerHeight;
  const s = Math.min(w / STAGE_W, h / STAGE_H);
  stage.style.transform = 'translate(-50%,-50%) scale(' + s + ')';
}

function ensureBG() {
  if (G.bgStars) return;
  const rng = mulberry32(909);
  G.bgStars = [];
  for (let i = 0; i < 80; i++) {
    G.bgStars.push({
      x: rng() * VIEW_W, y0: rng() * VIEW_H,
      r: 0.4 + rng() * 1.5, v: 10 + rng() * 34, a: 0.12 + rng() * 0.45
    });
  }
}

function skinDef() {
  return SKINS.find((s) => s.id === Profile.data.skin) || SKINS[0];
}

function scrollSpeed() {
  return BASE_SCROLL * (G.playSpeed || 1) * (G.speedScale || 1) * (G.sectionSpeed || 1);
}

function render(now) {
  ensureBG();
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (G.state === 'play' || G.state === 'paused' || G.state === 'over') {
    drawGameScene(now);
  } else {
    drawBackdrop(now, true);
    drawAttract(now);
  }
  if (G.cal) drawCalibration(now);
  if (G.flash > 0.002) {
    const reduce = Profile.data.settings.reduceFlash;
    ctx.fillStyle = C(G.flashColor, G.flash * (reduce ? 0.16 : 0.46));
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawBackdrop(now, menu) {
  const skin = skinDef();
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#050914');
  g.addColorStop(0.5, skin.bg);
  g.addColorStop(1, '#040711');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // 星点
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < G.bgStars.length; i++) {
    const s = G.bgStars[i];
    const y = (s.y0 + now * s.v) % (VIEW_H + 20) - 10;
    ctx.fillStyle = C('#cfe8ff', s.a);
    ctx.beginPath();
    ctx.arc(s.x, y, s.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // 底部透视网格
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.strokeStyle = skin.accent;
  ctx.lineWidth = 1;
  const horizon = 1010;
  for (let i = 0; i < 9; i++) {
    const y = horizon + ((now * 26 + i * 34) % 280);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VIEW_W, y);
    ctx.stroke();
  }
  for (let i = 0; i <= 12; i++) {
    const x = (i / 12) * VIEW_W;
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2, horizon);
    ctx.lineTo(x - 30, VIEW_H);
    ctx.stroke();
  }
  ctx.restore();

  // 两侧频谱条
  drawSideBars(now, skin);

  // 上下压暗
  const top = ctx.createLinearGradient(0, 0, 0, 240);
  top.addColorStop(0, 'rgba(2,5,12,.72)');
  top.addColorStop(1, 'rgba(2,5,12,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, VIEW_W, 240);
  const bot = ctx.createLinearGradient(0, VIEW_H - 220, 0, VIEW_H);
  bot.addColorStop(0, 'rgba(2,5,12,0)');
  bot.addColorStop(1, 'rgba(2,5,12,.78)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, VIEW_H - 220, VIEW_W, 220);
}

function drawSideBars(now, skin) {
  const bpm = G.song ? G.song.bpm : 100;
  const phase = 1 - ((Math.max(0, now) * bpm / 60) % 1);
  const cols = skin.colors;
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 9; i++) {
      const h = 18 + (Math.sin(now * 2.4 + i * 0.9 + side) * 0.5 + 0.5) * 46 + phase * 14;
      const x = side === 0 ? 14 + i * 6 : VIEW_W - 20 - i * 6;
      const y = 850 - h;
      ctx.fillStyle = C(cols[i % cols.length], 0.18);
      ctx.fillRect(x, y, 4, h);
    }
  }
  ctx.restore();
}

function drawAttract(now) {
  const cols = skinColors();
  ctx.save();
  ctx.globalAlpha = 0.55;
  // 轨道
  ctx.fillStyle = 'rgba(3,8,18,.55)';
  roundBox(LANE_X0 - 14, PLAY_TOP - 20, LANE_W * 4 + 28, PAD_BOTTOM - PLAY_TOP + 40, 22);
  ctx.fill();
  for (let lane = 0; lane < 4; lane++) {
    const x = LANE_X0 + lane * LANE_W;
    const grd = ctx.createLinearGradient(0, PLAY_TOP, 0, PAD_BOTTOM);
    grd.addColorStop(0, C(cols[lane], 0.03));
    grd.addColorStop(1, C(cols[lane], 0.12));
    ctx.fillStyle = grd;
    ctx.fillRect(x + 3, PLAY_TOP, LANE_W - 6, PAD_BOTTOM - PLAY_TOP);
    ctx.fillStyle = C(cols[lane], 0.18);
    ctx.fillRect(x, PLAY_TOP, 1, PAD_BOTTOM - PLAY_TOP);
  }
  // 假方块
  for (let i = 0; i < 18; i++) {
    const t = now * 0.55 + i * 0.37;
    const y = PLAY_TOP + ((t * 190) % (PAD_BOTTOM - PLAY_TOP + 180)) - 90;
    const lane = (i * 3 + Math.floor(t * 1.7)) % 4;
    drawTile(lane, y, i % 7 === 0, 0.55);
  }
  // 判定线
  ctx.fillStyle = C(cols[0], 0.5);
  ctx.fillRect(LANE_X0, HIT_Y - 1, LANE_W * 4, 2);
  ctx.restore();
}

function roundBox(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawGameScene(now) {
  const frozen = G.state !== 'play';
  const t = frozen ? (G.state === 'over' ? G.freezeTime : G.time) : G.time;
  drawBackdrop(frozen ? (G.freezeNow || now) : now, false);

  ctx.save();
  if (G.shake > 0 && !Profile.data.settings.reduceFlash) {
    ctx.translate((Math.random() * 2 - 1) * G.shake, (Math.random() * 2 - 1) * G.shake);
  }
  drawLanes(t);
  drawNotes(t);
  drawEffects();
  if (!((G.state === 'over' && G.resultShown) || G.state === 'paused')) drawHUD(t);
  drawBanner(t);
  drawCountdown(t);
  if (G.tutorial) drawGuide(t);
  ctx.restore();
}

function drawLanes(t) {
  const cols = skinColors();
  const skin = skinDef();
  ctx.save();
  // 外框
  ctx.fillStyle = 'rgba(3,8,18,.60)';
  roundBox(LANE_X0 - 14, PLAY_TOP - 20, LANE_W * 4 + 28, PAD_BOTTOM - PLAY_TOP + 66, 22);
  ctx.fill();
  ctx.strokeStyle = C(skin.accent, 0.22);
  ctx.lineWidth = 1;
  roundBox(LANE_X0 - 14, PLAY_TOP - 20, LANE_W * 4 + 28, PAD_BOTTOM - PLAY_TOP + 66, 22);
  ctx.stroke();

  const bpm = G.song ? G.song.bpm : 100;
  const phase = 1 - ((Math.max(0, t) * bpm / 60) % 1);
  const pulse = 0.35 + phase * 0.65;

  for (let lane = 0; lane < 4; lane++) {
    const x = LANE_X0 + lane * LANE_W;
    const grd = ctx.createLinearGradient(0, PLAY_TOP, 0, PAD_BOTTOM);
    grd.addColorStop(0, C(cols[lane], 0.015));
    grd.addColorStop(0.65, C(cols[lane], 0.045));
    grd.addColorStop(1, C(cols[lane], 0.14));
    ctx.fillStyle = grd;
    ctx.fillRect(x + 3, PLAY_TOP, LANE_W - 6, PAD_BOTTOM - PLAY_TOP);

    ctx.fillStyle = C(cols[lane], 0.16 + phase * 0.05);
    ctx.fillRect(x, PLAY_TOP, 1, PAD_BOTTOM - PLAY_TOP);

    // 底部按键
    const padY = HIT_Y + 10;
    const padH = PAD_BOTTOM - padY - 12;
    const pg = ctx.createLinearGradient(0, padY, 0, padY + padH);
    pg.addColorStop(0, C(cols[lane], 0.22 + phase * 0.12));
    pg.addColorStop(1, C(cols[lane], 0.04));
    ctx.fillStyle = pg;
    roundBox(x + 9, padY, LANE_W - 18, padH, 12);
    ctx.fill();
    ctx.strokeStyle = C(cols[lane], 0.42);
    ctx.lineWidth = 1;
    roundBox(x + 9, padY, LANE_W - 18, padH, 12);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (IS_TOUCH) {
      ctx.fillStyle = C(cols[lane], 0.28);
      ctx.beginPath();
      ctx.arc(x + LANE_W / 2, padY + padH / 2, 5, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = C('#dff4ff', 0.32);
      ctx.font = '600 16px Consolas, monospace';
      ctx.fillText(['D', 'F', 'J', 'K'][lane], x + LANE_W / 2, padY + padH / 2 + 2);
    }
    ctx.font = '600 15px "Segoe UI", sans-serif';
    ctx.fillStyle = C(cols[lane], 0.55);
    ctx.fillText(['◆', '●', '▲', '■'][lane], x + LANE_W / 2, padY - 22);
  }

  // 判定线发光
  const lineGrad = ctx.createLinearGradient(LANE_X0, 0, LANE_X0 + LANE_W * 4, 0);
  lineGrad.addColorStop(0, C(cols[0], 0.3));
  lineGrad.addColorStop(0.33, C(cols[1], 0.9));
  lineGrad.addColorStop(0.66, C(cols[2], 0.9));
  lineGrad.addColorStop(1, C(cols[3], 0.3));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 + pulse * 0.4;
  ctx.drawImage(glow(skin.accent), LANE_X0 - 60, HIT_Y - 90, LANE_W * 4 + 120, 180);
  ctx.restore();
  ctx.fillStyle = lineGrad;
  ctx.globalAlpha = 0.55 + pulse * 0.35;
  ctx.fillRect(LANE_X0, HIT_Y - 2, LANE_W * 4, 4);
  ctx.globalAlpha = 1;

  // 顶部渐隐
  const topFade = ctx.createLinearGradient(0, PLAY_TOP, 0, PLAY_TOP + 100);
  topFade.addColorStop(0, 'rgba(4,8,18,.95)');
  topFade.addColorStop(1, 'rgba(4,8,18,0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(LANE_X0 - 14, PLAY_TOP - 20, LANE_W * 4 + 28, 110);
  ctx.restore();
}

function drawTile(lane, y, gold, alpha) {
  const cols = skinColors();
  const x = LANE_X0 + lane * LANE_W + 8;
  const w = TILE_W;
  const h = TILE_H;
  const col = gold ? '#ffd166' : cols[lane];
  const col2 = gold ? '#ff9f43' : cols[lane];
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  const g = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2);
  g.addColorStop(0, C(col, 0.98));
  g.addColorStop(0.45, C(col, 0.72));
  g.addColorStop(1, C(col2, 0.52));
  ctx.fillStyle = g;
  roundBox(x, y - h / 2, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = gold ? 'rgba(255,244,190,.95)' : C('#ffffff', 0.55);
  ctx.lineWidth = 1.5;
  roundBox(x, y - h / 2, w, h, 12);
  ctx.stroke();
  // 顶部高光
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  roundBox(x + 10, y - h / 2 + 5, w - 20, 5, 3);
  ctx.fill();
  // 符号
  ctx.fillStyle = gold ? 'rgba(60,28,0,.92)' : 'rgba(3,12,24,.72)';
  ctx.font = '700 20px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(gold ? '★' : '♪', x + w / 2, y + 1);
  ctx.restore();
}

function drawNotes(t) {
  const pps = scrollSpeed();
  const cols = skinColors();
  // 只在轨道区域内绘制，避免方块越界盖住顶部 HUD
  ctx.save();
  ctx.beginPath();
  ctx.rect(LANE_X0 - 20, PLAY_TOP - 24, LANE_W * 4 + 40, PAD_BOTTOM - PLAY_TOP + 60);
  ctx.clip();
  for (let i = 0; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.state === 'hit' || n.state === 'miss' || n.state === 'past') continue;
    let y = HIT_Y - (n.t - t) * pps;
    if (n.state === 'holding') y = HIT_Y;
    if (y > PAD_BOTTOM + 90 || y < PLAY_TOP - 120) continue;

    // 长条尾巴
    if (n.dur > 0) {
      const tailY = HIT_Y - (n.t + n.dur - t) * pps;
      const top = Math.max(tailY, PLAY_TOP - 40);
      const bot = Math.min(y, HIT_Y);
      if (bot > top) {
        const x = LANE_X0 + n.lane * LANE_W + LANE_W / 2;
        ctx.save();
        ctx.globalAlpha = n.state === 'holding' ? 0.55 : 0.30;
        const tg = ctx.createLinearGradient(0, top, 0, bot);
        tg.addColorStop(0, C(cols[n.lane], 0.10));
        tg.addColorStop(1, C(cols[n.lane], 0.68));
        ctx.fillStyle = tg;
        roundBox(x - 22, top, 44, bot - top, 16);
        ctx.fill();
        ctx.strokeStyle = C(cols[n.lane], n.state === 'holding' ? 0.9 : 0.4);
        ctx.lineWidth = 1;
        roundBox(x - 22, top, 44, bot - top, 16);
        ctx.stroke();
        if (n.state === 'holding') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.5;
          ctx.drawImage(glow(cols[n.lane]), x - 60, HIT_Y - 80, 120, 160);
        }
        ctx.restore();
      }
    }

    if (n.state === 'holding') {
      drawTile(n.lane, HIT_Y, n.gold, 1);
      continue;
    }

    const near = Math.abs(n.t - t) < 0.18;
    if (near) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.45;
      ctx.drawImage(glow(n.gold ? '#ffd166' : cols[n.lane]),
        LANE_X0 + n.lane * LANE_W - 6, y - 64, LANE_W + 12, 128);
      ctx.restore();
    }
    drawTile(n.lane, y, n.gold, 1);
    if (n.dur > 0) {
      ctx.save();
      ctx.strokeStyle = C('#ffffff', 0.70);
      ctx.lineWidth = 1.5;
      roundBox(LANE_X0 + n.lane * LANE_W + 12, y - TILE_H / 2 - 8, TILE_W - 8, 5, 3);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawEffects() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < G.particles.length; i++) {
    const p = G.particles[i];
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < G.rings.length; i++) {
    const r = G.rings[i];
    ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.8;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  for (let i = 0; i < G.texts.length; i++) {
    const t = G.texts[i];
    const a = Math.max(0, 1 - t.t / t.life);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = t.color;
    ctx.font = '800 ' + t.size + 'px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.str, t.x, t.y);
    ctx.restore();
  }
}

function drawHUD(t) {
  const skin = skinDef();
  const cols = skinColors();
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // 曲名
  ctx.textAlign = 'center';
  ctx.fillStyle = C('#eaf4ff', 0.92);
  ctx.font = '700 19px "Segoe UI", "Microsoft YaHei", sans-serif';
  let title = '节拍轨道';
  if (G.mode === 'endless') title = '无尽赛 · ' + G.tier.name;
  else if (G.tutorial) title = '第一拍 · 引导';
  else if (G.daily) title = '每日挑战 · ' + (G.song ? G.song.title : '');
  else if (G.song) title = G.song.title + (G.master ? ' · 大师谱' : '');
  ctx.fillText(title, VIEW_W / 2, 44);

  // 分数
  ctx.textAlign = 'left';
  ctx.fillStyle = C('#8ea6c8', 0.9);
  ctx.font = '600 10px "Segoe UI", sans-serif';
  ctx.fillText('得分', 28, 36);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '800 30px "Consolas", monospace';
  ctx.fillText(fmt(G.score), 28, 66);

  // 准确率
  const attempted = G.perfect + G.great + G.good + G.miss;
  const acc = G.mode === 'endless' ? (attempted ? (G.perfect + G.great * 0.7 + G.good * 0.4) / attempted : 1) : (G.totalNotes ? (G.perfect + G.great * 0.7 + G.good * 0.4) / G.totalNotes : 1);
  ctx.textAlign = 'right';
  ctx.fillStyle = C('#8ea6c8', 0.9);
  ctx.font = '600 10px "Segoe UI", sans-serif';
  ctx.fillText('准确率', VIEW_W - 126, 36);
  ctx.fillStyle = acc >= 0.93 ? '#6dffb0' : acc >= 0.82 ? '#ffd166' : '#eaf4ff';
  ctx.font = '800 24px "Consolas", monospace';
  ctx.fillText((acc * 100).toFixed(1) + '%', VIEW_W - 126, 66);

  // 金币 / 护盾
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 13px "Segoe UI", sans-serif';
  ctx.fillText('● ' + fmt(G.coins), 28, 94);
  if (G.shield > 0) {
    ctx.fillStyle = '#3ee7ff';
    ctx.fillText('◇ 护盾 ' + (G.shield === Infinity ? '∞' : G.shield), 112, 94);
  }

  // 无尽：速度 / 心
  if (G.mode === 'endless') {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eaf4ff';
    ctx.font = '800 18px "Consolas", monospace';
    ctx.fillText(G.rate.toFixed(1) + ' 块/秒', VIEW_W - 126, 96);
    ctx.fillStyle = '#ff5ccf';
    ctx.font = '700 15px "Segoe UI", sans-serif';
    ctx.fillText('♥'.repeat(Math.max(0, G.hearts)) + '♡'.repeat(Math.max(0, 3 - G.hearts)), VIEW_W - 126, 120);
    // 速度条
    const cap = G.tier ? G.tier.cap : 12;
    const pct = clamp((G.rate - (G.tier ? G.tier.start : 3.3)) / Math.max(0.1, cap - (G.tier ? G.tier.start : 3.3)), 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    roundBox(28, 128, VIEW_W - 56, 5, 3); ctx.fill();
    ctx.fillStyle = C('#ff5ccf', 0.85);
    roundBox(28, 128, (VIEW_W - 56) * pct, 5, 3); ctx.fill();
  } else {
    // 进度条
    const end = G.chart ? G.chart.endTime : 1;
    const pct = clamp(t / end, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    roundBox(28, 126, VIEW_W - 56, 5, 3); ctx.fill();
    const pg = ctx.createLinearGradient(28, 0, VIEW_W - 28, 0);
    pg.addColorStop(0, C(cols[0], 0.9));
    pg.addColorStop(1, C(cols[3], 0.9));
    ctx.fillStyle = pg;
    roundBox(28, 126, (VIEW_W - 56) * pct, 5, 3); ctx.fill();
    if (G.song) {
      const secs = songSections(G.song);
      [secs[1].start / G.song.bars, secs[2].start / G.song.bars].forEach((p) => {
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillRect(28 + (VIEW_W - 56) * p - 1, 124, 2, 9);
      });
    }
    // 段落
    if (G.song) {
      const secs = songSections(G.song);
      const bar = clamp(Math.floor((t - 1.0) / (4 * 60 / G.song.bpm)), 0, G.song.bars - 1);
      const si = sectionAtBar(G.song, bar);
      ctx.textAlign = 'center';
      ctx.fillStyle = C('#8ea6c8', 0.9);
      ctx.font = '600 10px "Segoe UI", sans-serif';
      ctx.fillText(secs[si].label, VIEW_W / 2, 118);
      if (G.dailyMod) {
        ctx.fillStyle = C('#ffd166', 0.9);
        ctx.fillText('变体 · ' + G.dailyMod.name, VIEW_W / 2, 148);
      }
    }
  }

  // 连击
  if (G.combo >= 10) {
    const sc = 1 + G.comboPop * 1.3;
    ctx.save();
    ctx.translate(VIEW_W / 2, 268);
    ctx.scale(sc, sc);
    ctx.textAlign = 'center';
    ctx.fillStyle = G.combo >= 100 ? '#ff5ccf' : G.combo >= 50 ? '#ffd166' : '#eaf4ff';
    ctx.font = '900 54px "Consolas", monospace';
    ctx.fillText(String(G.combo), 0, 0);
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillStyle = C('#8ea6c8', 0.85);
    ctx.fillText('连击', 0, 20);
    ctx.restore();
  }

  // 底部提示
  ctx.textAlign = 'center';
  ctx.fillStyle = C('#8ea6c8', 0.55);
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.fillText(IS_TOUCH
    ? '点亮方块 · 空轨即终 · 单指点击 / 按住滑动'
    : '点亮方块 · 空轨即终 · 鼠标点击 / 键盘 D F J K', VIEW_W / 2, 1178);

  ctx.restore();
}

function drawBanner(t) {
  if (!G.banner) return;
  const b = G.banner;
  const p = clamp(b.t / b.dur, 0, 1);
  const a = Math.min(1, p * 6, (1 - p) * 6);
  const sc = 0.92 + 0.08 * Math.min(1, p * 8);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(VIEW_W / 2, 372);
  ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(4,9,20,.78)';
  roundBox(-180, -42, 360, 84, 16);
  ctx.fill();
  ctx.strokeStyle = C(b.color, 0.55);
  ctx.lineWidth = 1;
  roundBox(-180, -42, 360, 84, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = b.color;
  ctx.font = '900 26px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(b.text, 0, 4);
  ctx.fillStyle = C('#eaf4ff', 0.72);
  ctx.font = '600 12px "Segoe UI", sans-serif';
  ctx.fillText(b.sub || '', 0, 26);
  ctx.restore();
}

function drawCountdown(t) {
  if (G.state !== 'play' || t >= 0.32) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (t < -0.04) {
    const n = Math.ceil(-t * 3);
    ctx.fillStyle = 'rgba(3,8,18,.55)';
    roundBox(VIEW_W / 2 - 90, 520, 180, 150, 24);
    ctx.fill();
    ctx.fillStyle = '#3ee7ff';
    ctx.font = '900 92px "Consolas", monospace';
    ctx.fillText(String(Math.max(1, n)), VIEW_W / 2, 590);
    ctx.fillStyle = C('#8ea6c8', 0.8);
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillText('准备', VIEW_W / 2, 650);
  } else {
    ctx.fillStyle = '#6dffb0';
    ctx.font = '900 58px "Segoe UI", sans-serif';
    ctx.fillText('开始！', VIEW_W / 2, 600);
  }
  ctx.restore();
}

function guideTarget() {
  if (!G.guide) return null;
  let best = null;
  for (let i = 0; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.state !== 'idle') continue;
    if (G.guide.step === 2 && n.dur <= 0) continue;
    if (!best || n.t < best.t) best = n;
  }
  return best;
}

function drawGuide() {
  const g = G.guide;
  if (!g || !g.active || g.graduated) return;
  const stp = GUIDE_STEPS[g.step] || GUIDE_STEPS[GUIDE_STEPS.length - 1];
  const isDrag = g.step === 3;
  const target = guideTarget();
  const pulse = 0.5 + Math.sin(nowSec() * 5) * 0.5;

  let hole;
  if (isDrag) {
    hole = { x: LANE_X0 - 10, y: HIT_Y - 125, w: LANE_W * 4 + 20, h: 210 };
  } else if (target) {
    hole = {
      x: LANE_X0 + target.lane * LANE_W + 2, y: HIT_Y - 205,
      w: LANE_W - 4, h: 290
    };
  } else {
    hole = { x: LANE_X0, y: HIT_Y - 205, w: LANE_W * 4, h: 290 };
  }

  // 挖洞压暗
  ctx.save();
  ctx.fillStyle = 'rgba(2,5,12,.52)';
  ctx.fillRect(0, 0, VIEW_W, hole.y);
  ctx.fillRect(0, hole.y, hole.x, VIEW_H - hole.y);
  ctx.fillRect(hole.x + hole.w, hole.y, VIEW_W - hole.x - hole.w, VIEW_H - hole.y);
  ctx.fillRect(hole.x, hole.y + hole.h, hole.w, VIEW_H - hole.y - hole.h);
  ctx.restore();

  // 高亮框
  ctx.save();
  ctx.strokeStyle = C(isDrag ? '#ffd166' : '#3ee7ff', 0.55 + pulse * 0.4);
  ctx.lineWidth = 3;
  roundBox(hole.x, hole.y, hole.w, hole.h, 18);
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.28 + pulse * 0.22;
  ctx.drawImage(glow(isDrag ? '#ffd166' : '#3ee7ff'),
    hole.x + hole.w / 2 - 90, hole.y + hole.h / 2 - 90, 180, 180);
  ctx.restore();

  // 箭头
  ctx.save();
  ctx.fillStyle = isDrag ? '#ffd166' : '#3ee7ff';
  const ax = hole.x + hole.w / 2;
  const ay = hole.y - 16 - pulse * 6;
  ctx.beginPath();
  ctx.moveTo(ax, ay + 16);
  ctx.lineTo(ax - 13, ay - 2);
  ctx.lineTo(ax + 13, ay - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 提示框
  ctx.save();
  ctx.fillStyle = 'rgba(4,9,20,.84)';
  roundBox(70, 196, VIEW_W - 140, 96, 18);
  ctx.fill();
  ctx.strokeStyle = C(isDrag ? '#ffd166' : '#3ee7ff', 0.4);
  ctx.lineWidth = 1;
  roundBox(70, 196, VIEW_W - 140, 96, 18);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = isDrag ? '#ffd166' : '#3ee7ff';
  ctx.font = '900 25px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(stp.tip, VIEW_W / 2, 232);
  let sub = stp.sub;
  if (g.step === 0) sub = IS_TOUCH ? '用手指点一下亮起的方块' : '用鼠标点一下亮起的方块';
  if (g.step === 3) sub = IS_TOUCH ? '按住手指滑过连续方块' : '按住鼠标滑过连续方块';
  ctx.fillStyle = C('#eaf4ff', 0.72);
  ctx.font = '600 13px "Segoe UI", sans-serif';
  ctx.fillText(sub, VIEW_W / 2, 262);
  if (g.hintT > 5) {
    ctx.fillStyle = C('#8ea6c8', 0.75);
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.fillText('别急，跟着下一块走', VIEW_W / 2, 282);
  }
  ctx.restore();
}

function drawCalibration() {
  const c = G.cal;
  if (!c) return;
  const now = AudioSys.ctx ? AudioSys._now() : nowSec();
  const ph = ((now - c.start) % 0.5) / 0.5;
  const cx = VIEW_W / 2, cy = 640;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const r = 50 + i * 34 + ph * 28;
    ctx.strokeStyle = C('#3ee7ff', (0.48 - i * 0.12) * (1 - ph * 0.6));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.55 + ph * 0.3;
  ctx.drawImage(glow('#3ee7ff'), cx - 90, cy - 90, 180, 180);
  ctx.restore();
  ctx.save();
  ctx.fillStyle = '#eaf4ff';
  ctx.textAlign = 'center';
  ctx.font = '800 18px "Consolas", monospace';
  ctx.fillText(c.taps.length + ' / 8', cx, cy + 108);
  ctx.restore();
}

/* =====================================================================
   §11  UI 与流程
   ===================================================================== */
const DOM = {};
[
  'rotate', 'backLink', 'hud', 'btnPause', 'btnSkipGuide',
  'screen-home', 'homeStars', 'homeCoins', 'homeBest', 'btnPlay', 'btnEndless',
  'btnDaily', 'dailyDot', 'btnAch', 'btnSettings', 'btnHelp',
  'homeTrack', 'homeTrackMeta',
  'screen-songs', 'songsStars', 'songGrid', 'songDetail', 'songDetailBox',
  'screen-endless', 'endlessTiers',
  'screen-daily', 'dailyDate', 'dailySong', 'dailyMod', 'dailyDesc', 'dailyRewards', 'dailyBest', 'btnDailyStart',
  'screen-achievements', 'achSummary', 'achGrid',
  'screen-settings', 'setMusic', 'musicVal', 'setSfx', 'sfxVal', 'setOffset', 'offsetVal',
  'btnCalibrate', 'speedRow', 'setGhost', 'setFlash', 'skinRow', 'btnReset',
  'screen-help', 'helpOps', 'btnReplayGuide',
  'screen-result', 'resultKicker', 'resultTitle', 'resultRank', 'resultStars', 'resultStats',
  'resultCause', 'resultTip', 'btnRetry', 'btnNext', 'btnRevive', 'btnDouble', 'btnQuit',
  'screen-pause', 'pauseStats', 'btnResume', 'btnRestart', 'btnQuitPause',
  'screen-calibrate', 'calCount', 'btnCalCancel',
  'modal', 'modalBox', 'toast'
].forEach((id) => { DOM[id] = $(id); });

const SCREEN_NAMES = ['home', 'songs', 'endless', 'daily', 'achievements', 'settings', 'help', 'result', 'pause', 'calibrate'];

function updateBackLink(show) {
  if (!DOM.backLink) return;
  let on4399 = false, framed = false;
  try {
    on4399 = /(^|\.)[a-z0-9-]*4399[a-z0-9-]*\.(com|cn)$/i.test((location.hostname || '').toLowerCase());
  } catch (e) {}
  try { framed = window.top !== window.self; } catch (e) { framed = true; }
  DOM.backLink.style.display = (show && !on4399 && !framed) ? 'inline-block' : 'none';
}

function hideHUD() {
  if (DOM.hud) DOM.hud.classList.remove('show');
}

function showHUD() {
  if (DOM.hud) DOM.hud.classList.add('show');
  updateSkipButton();
  updateBackLink(false);
}

function updateSkipButton() {
  if (!DOM.btnSkipGuide) return;
  DOM.btnSkipGuide.classList.toggle('hidden', !(G.tutorial && G.guide && G.guide.active));
}

function hideScreens() {
  SCREEN_NAMES.forEach((n) => {
    const el = $('screen-' + n);
    if (el) el.classList.remove('active');
  });
  if (DOM.songDetail) DOM.songDetail.classList.add('hidden');
  closeModal();
  hideHUD();
  updateBackLink(false);
}

function showScreen(name, keepState) {
  SCREEN_NAMES.forEach((n) => {
    const el = $('screen-' + n);
    if (el) el.classList.toggle('active', n === name);
  });
  if (!keepState) G.state = 'menu';
  hideHUD();
  if (DOM.songDetail) DOM.songDetail.classList.add('hidden');
  if (name === 'home') renderHome();
  else if (name === 'songs') renderSongs();
  else if (name === 'endless') renderEndless();
  else if (name === 'daily') renderDaily();
  else if (name === 'achievements') renderAchievements();
  else if (name === 'settings') renderSettings();
  else if (name === 'help') renderHelp();
  updateBackLink(name === 'home');
  if (DOM.btnSkipGuide) DOM.btnSkipGuide.classList.add('hidden');
}

let toastTimer = null;
function toast(msg, ms) {
  if (!DOM.toast) return;
  DOM.toast.textContent = msg;
  DOM.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => DOM.toast.classList.remove('show'), ms || 2200);
}

function dailyPending() {
  const t = Profile.data.daily.tiers;
  return !t.clear || !t.acc || !t.fc;
}

function renderHome() {
  Profile.ensure();
  const d = Profile.data;
  DOM.homeStars.textContent = Profile.totalStars();
  DOM.homeCoins.textContent = fmt(d.coins);
  const best = Math.max(0, ...ENDLESS_TIERS.map((t) => (d.endless[t.id] || {}).best || 0));
  DOM.homeBest.textContent = fmt(best);
  DOM.dailyDot.classList.toggle('hidden', !dailyPending());
  DOM.btnPlay.textContent = d.tutorialDone ? '开始演奏' : '首次登台';
  let song = SONGS.find((s) => Profile.totalStars() >= s.unlock && Profile.song(s.id).stars < 3);
  if (!song) song = SONGS[SONGS.length - 1];
  DOM.homeTrack.textContent = song.title;
  const rec = Profile.song(song.id);
  DOM.homeTrackMeta.textContent = song.bpm + ' 拍/分 · ' +
    (Profile.totalStars() >= song.unlock ? '已解锁' : '★' + song.unlock + ' 解锁') +
    ' · 最佳 ' + fmt(rec.best || 0);
}

function renderSongs() {
  Profile.ensure();
  DOM.songsStars.textContent = Profile.totalStars();
  if (DOM.songDetail) DOM.songDetail.classList.add('hidden');
  const total = Profile.totalStars();
  DOM.songGrid.innerHTML = SONGS.map((s) => {
    const rec = Profile.song(s.id);
    const unlocked = total >= s.unlock;
    const stars = '★★★'.slice(0, rec.stars) + '☆☆☆'.slice(0, 3 - rec.stars);
    const badge = rec.stars >= 3 ? '大师' : '';
    return '<div class="song-card ' + (unlocked ? '' : 'locked') + '" data-id="' + s.id + '">' +
      '<div class="mini">' + [0, 1, 2, 3].map(() => '<i style="--c:' + s.color + '"></i>').join('') + '</div>' +
      '<div class="sc-title">' + s.title + '</div>' +
      '<div class="sc-meta"><span>' + s.bpm + ' 拍/分</span><span>' + fmt(rec.best || 0) + '</span></div>' +
      '<div class="sc-stars">' + stars + '</div>' +
      (badge ? '<div class="sc-badge">' + badge + '</div>' : '') +
      (unlocked ? '' : '<div class="sc-lock">★ <b>' + s.unlock + '</b> 解锁</div>') +
      '</div>';
  }).join('');
}

function openSongDetail(id) {
  const s = SONGS.find((x) => x.id === id);
  if (!s) return;
  const total = Profile.totalStars();
  const unlocked = total >= s.unlock;
  const rec = Profile.song(s.id);
  const chart = buildChart(s);
  const masterUnlocked = rec.stars >= 3;
  const stars = '★★★'.slice(0, rec.stars) + '☆☆☆'.slice(0, 3 - rec.stars);
  const mstars = rec.masterStars
    ? ('★★★'.slice(0, rec.masterStars) + '☆☆☆'.slice(0, 3 - rec.masterStars))
    : '未解锁';
  DOM.songDetailBox.innerHTML =
    '<div class="detail-head">' +
      '<div><div class="detail-title">' + s.title + '</div></div>' +
      '<button class="btn ghost small" data-close="songDetail">关闭</button>' +
    '</div>' +
    '<div class="detail-desc">' + s.desc + '</div>' +
    '<div class="detail-stats">' +
      '<div class="detail-stat"><span>速度</span><b>' + s.bpm + ' 拍/分</b></div>' +
      '<div class="detail-stat"><span>时长</span><b>' + chart.endTime.toFixed(1) + ' 秒</b></div>' +
      '<div class="detail-stat"><span>音符</span><b>' + chart.total + '</b></div>' +
      '<div class="detail-stat"><span>最佳</span><b>' + fmt(rec.best || 0) + '</b></div>' +
      '<div class="detail-stat"><span>星级</span><b style="color:var(--gold)">' + stars + '</b></div>' +
      '<div class="detail-stat"><span>大师谱</span><b>' + (masterUnlocked ? mstars : '3 星解锁') + '</b></div>' +
    '</div>' +
    '<div class="detail-btns">' +
      '<button class="btn primary" data-action="play" data-id="' + s.id + '">' + (unlocked ? '开始演奏' : '需要 ' + s.unlock + ' 星') + '</button>' +
      '<button class="btn" data-action="master" data-id="' + s.id + '">' + (masterUnlocked ? '开始大师谱' : '大师谱 · 3 星解锁') + '</button>' +
    '</div>';
  DOM.songDetail.classList.remove('hidden');
}

function closeSongDetail() {
  if (DOM.songDetail) DOM.songDetail.classList.add('hidden');
}

function renderEndless() {
  Profile.ensure();
  const total = Profile.totalStars();
  DOM.endlessTiers.innerHTML = ENDLESS_TIERS.map((t) => {
    const rec = Profile.data.endless[t.id] || {};
    const unlocked = total >= t.unlock;
    return '<div class="tier-card ' + (unlocked ? '' : 'locked') + '">' +
      '<div class="tier-name">' + t.name + '</div>' +
      '<div class="tier-sub">每 10 秒 +' + t.ramp.toFixed(1) + ' 块/秒</div>' +
      '<div class="tier-rate">' + t.start.toFixed(1) + '<small>块 / 秒</small></div>' +
      '<div class="tier-best">最佳 <b>' + fmt(rec.best || 0) + '</b> · 最高 ' + (rec.maxRate || 0).toFixed(1) + ' 块/秒</div>' +
      '<button class="btn ' + (unlocked ? 'primary' : 'ghost') + '" data-tier="' + t.id + '"' + (unlocked ? '' : ' disabled') + '>' +
        (unlocked ? '开始挑战' : '★ ' + t.unlock + ' 解锁') + '</button>' +
      '</div>';
  }).join('');
}

function renderDaily() {
  Profile.ensure();
  const info = rollDaily();
  G._dailyInfo = info;
  DOM.dailyDate.textContent = info.date;
  DOM.dailySong.textContent = info.song.title;
  DOM.dailyMod.textContent = info.mod.name;
  DOM.dailyDesc.textContent = info.mod.desc + '（曲目试玩，不计入曲库星级）';
  const tiers = [
    { key: 'clear', label: '通关', coins: 80 },
    { key: 'acc', label: '准确率 80%', coins: 120 },
    { key: 'fc', label: '全连', coins: 200 }
  ];
  DOM.dailyRewards.innerHTML = tiers.map((t) =>
    '<div class="daily-reward ' + (Profile.data.daily.tiers[t.key] ? 'done' : '') + '">' +
      t.label + '<b>+' + t.coins + '</b></div>'
  ).join('');
  const d = Profile.data.daily;
  DOM.dailyBest.textContent = '今日最佳：' + fmt(d.best || 0) + ' · 尝试 ' + (d.plays || 0) + ' 次';
  DOM.btnDailyStart.textContent = dailyPending() ? '开始挑战' : '今日奖励已领完 · 再练一局';
}

function renderAchievements() {
  const done = Object.keys(Profile.data.ach).length;
  DOM.achSummary.textContent = done + '/' + ACHIEVEMENTS.length + ' · 奖励自动发放，不会重复';
  DOM.achGrid.innerHTML = ACHIEVEMENTS.map((a) => {
    const claimed = !!Profile.data.ach[a.id];
    let p = 0;
    try { p = a.prog() || 0; } catch (e) { p = 0; }
    const pct = clamp(p / a.target, 0, 1);
    return '<div class="ach-card ' + (claimed ? 'done' : '') + '">' +
      '<div class="ach-title">' + a.name + '<em>' + (claimed ? '已领取' : '未解锁') + '</em></div>' +
      '<div class="ach-desc">' + a.desc + '</div>' +
      '<div class="ach-bar"><i style="width:' + (pct * 100).toFixed(0) + '%"></i></div>' +
      '<div class="ach-reward">进度 ' + Math.min(Math.floor(p), a.target) + '/' + a.target + ' · 奖励 +' + a.reward + ' 金币</div>' +
      '</div>';
  }).join('');
}

function renderSettings() {
  const st = Profile.data.settings;
  DOM.setMusic.value = st.music;
  DOM.musicVal.textContent = st.music;
  DOM.setSfx.value = st.sfx;
  DOM.sfxVal.textContent = st.sfx;
  DOM.setOffset.value = st.offset;
  DOM.offsetVal.textContent = st.offset + ' 毫秒';
  DOM.setGhost.checked = !!st.ghost;
  DOM.setFlash.checked = !!st.reduceFlash;
  DOM.speedRow.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', parseFloat(b.dataset.speed) === st.speed);
  });
  const owned = Profile.data.ownedSkins || ['neon'];
  DOM.skinRow.innerHTML = SKINS.map((s) => {
    const isOwned = owned.indexOf(s.id) >= 0;
    const on = Profile.data.skin === s.id;
    return '<button class="skin-btn ' + (on ? 'on ' : '') + (isOwned ? '' : 'locked') + '" data-skin="' + s.id + '">' +
      '<span class="skin-dots">' + s.colors.map((c) => '<i style="background:' + c + '"></i>').join('') + '</span>' +
      '<span>' + s.name + '</span>' +
      '<span style="color:var(--gold);font-family:var(--mono)">' + (isOwned ? '已拥有' : s.price + ' 币') + '</span>' +
      '</button>';
  }).join('');
}

function renderHelp() {
  if (!DOM.helpOps) return;
  const tip = '<p style="margin-top:10px"><b>小技巧</b>：盯住判定线上方一点，把“看到”提前成“按下”；连击越高，单块得分越高。</p>';
  if (IS_TOUCH) {
    DOM.helpOps.innerHTML = '<h3>操作</h3>' +
      '<p><b>单指</b>：点亮起的轨道；<b>滑动连击</b>：按住手指滑过连续方块。</p>' +
      '<p><b>手机竖屏</b>：四轨在下方，拇指落点就在判定线下面；横屏会提示竖屏。</p>' +
      '<p><b>长条</b>：按住到尾巴过线，提前松手算漏音。</p>' + tip;
  } else {
    DOM.helpOps.innerHTML = '<h3>操作</h3>' +
      '<p><b>鼠标</b>：点击轨道；<b>滑动连击</b>：按住鼠标滑过连续方块。</p>' +
      '<p><b>键盘</b>：<span class="keycap">D</span><span class="keycap">F</span><span class="keycap">J</span><span class="keycap">K</span> 对应四轨；<span class="keycap">P</span> 暂停。</p>' +
      '<p><b>结算</b>：<span class="keycap">R</span> 重开，回车下一首。</p>' + tip;
  }
}

function resultStatsHTML(res) {
  const cells = [
    ['得分', fmt(res.score)],
    ['准确率', (res.accuracy * 100).toFixed(1) + '%'],
    ['最高连击', res.maxCombo],
    ['金币', '+' + fmt(res.coins)],
    ['完美', res.perfect],
    ['优秀', res.great],
    ['良好', res.good],
    ['漏音', res.miss]
  ];
  return cells.map((c) => '<div><span>' + c[0] + '</span><b>' + c[1] + '</b></div>').join('');
}

function updateResultCoins() {
  if (G.result && DOM.resultStats) DOM.resultStats.innerHTML = resultStatsHTML(G.result);
}

function hasNextSong() {
  if (!G.song) return false;
  const idx = SONGS.findIndex((s) => s.id === G.song.id);
  const total = Profile.totalStars();
  for (let i = idx + 1; i < SONGS.length; i++) {
    if (total >= SONGS[i].unlock) return true;
  }
  return false;
}

function checkAdForResult(isDouble) {
  if (G._adChecking) return;
  G._adChecking = true;
  Ads.canPlay((ok) => {
    G._adChecking = false;
    if (ok) {
      if (G.state !== 'over' || !G.resultShown || !G.result) return;
      if (isDouble) {
        if (!G.doubleUsed && G.result.clear && G.result.coins > 0) DOM.btnDouble.classList.remove('hidden');
      } else {
        if (!G.reviveUsed && !G.result.clear) DOM.btnRevive.classList.remove('hidden');
      }
      return;
    }
    if (Ads.loading && (G._adRetry = (G._adRetry || 0) + 1) <= 3) {
      setTimeout(() => checkAdForResult(isDouble), 1200);
    }
  });
}

function showResult() {
  if (G.resultShown || !G.result) return;
  G.resultShown = true;
  const res = G.result;
  const fail = !res.clear;
  showScreen('result', true);
  DOM.resultKicker.textContent = res.tutorial ? '引导结算' : fail ? '本局结束' : '曲目结算';
  DOM.resultTitle.textContent = res.tutorial
    ? '首演成功'
    : fail
      ? (res.failReason === 'wrong' ? '空轨终止' : '音准耗尽')
      : (res.daily ? '每日挑战完成' : '演奏完成');
  DOM.resultRank.textContent = res.rank;
  DOM.resultRank.style.color = fail ? '#ff4d6d' : res.rank === '极' ? '#ffd166' : res.rank === '优' ? '#6dffb0' : '#eaf4ff';
  let starStr = '';
  if (res.tutorial) starStr = '★★★';
  else if (res.mode === 'endless' || res.daily) starStr = '';
  else starStr = '★★★'.slice(0, res.stars) + '☆☆☆'.slice(0, 3 - res.stars);
  DOM.resultStars.textContent = starStr;
  DOM.resultStats.innerHTML = resultStatsHTML(res);

  let cause = '';
  let tip = '';
  if (fail) {
    cause = res.failReason === 'wrong'
      ? '空轨终止 · 点到了没有音符的轨道'
      : '音准耗尽 · 漏掉了 3 个音符';
    tip = '下次只点亮起的方块；空轨一律不碰。';
  } else if (res.tutorial) {
    cause = '引导完成 · 已解锁前两首曲';
    tip = res.coins > 0 ? ('首演奖励 +' + res.coins + ' 金币') : '可以在「玩法」里重看引导。';
  } else if (res.daily) {
    cause = '每日挑战 · ' + (res.dailyRewards.length
      ? res.dailyRewards.map((r) => r.label + ' +' + r.coins).join(' · ')
      : '今日奖励已领过');
    tip = '准确率 ' + (res.accuracy * 100).toFixed(1) + '% · 全连 ' + (res.fc ? '是' : '否');
  } else {
    cause = '准确率 ' + (res.accuracy * 100).toFixed(1) + '% · 连击 ' + res.maxCombo +
      ' · 漏音 ' + res.miss + (res.holdBreak ? ' · 长条早放 ' + res.holdBreak : '');
    if (res.stars < 3) {
      tip = '距 3 星还差 ' + Math.max(0, (STAR3 - res.accuracy) * 100).toFixed(1) + '% 准确率；把判定线提前半拍看。';
    } else {
      tip = '试试大师谱或无尽赛，速度会更快。';
    }
  }
  if (res.newBest && !fail) tip = '新纪录！' + tip;
  DOM.resultCause.textContent = cause;
  DOM.resultTip.textContent = tip;

  DOM.btnRetry.textContent = res.tutorial ? '再走一遍' : '再来一次';
  DOM.btnQuit.textContent = res.tutorial ? '进入曲库' : '返回曲库';
  DOM.btnNext.classList.toggle('hidden', !(res.clear && !res.tutorial && !res.daily && res.mode !== 'endless' && hasNextSong()));
  DOM.btnRevive.classList.add('hidden');
  DOM.btnDouble.classList.add('hidden');
  G._adRetry = 0;
  G._adChecking = false;
  if (fail && !G.reviveUsed) checkAdForResult(false);
  if (!fail && res.coins > 0 && !G.doubleUsed) checkAdForResult(true);
}

function showPauseScreen() {
  const attempted = G.perfect + G.great + G.good + G.miss;
  const acc = attempted ? (G.perfect + G.great * 0.7 + G.good * 0.4) / attempted : 1;
  DOM.pauseStats.innerHTML =
    '得分 ' + fmt(G.score) + '<br>' +
    '最高连击 ' + G.maxCombo + '<br>' +
    '准确率 ' + (acc * 100).toFixed(1) + '%';
  showScreen('pause', true);
}

function openModal(html) {
  if (!DOM.modal) return;
  DOM.modalBox.innerHTML = html;
  DOM.modal.classList.remove('hidden');
}

function closeModal() {
  if (!DOM.modal) return;
  DOM.modal.classList.add('hidden');
  DOM.modalBox.innerHTML = '';
}

function confirmReset() {
  openModal(
    '<div class="detail-title" style="font-size:22px">清空存档？</div>' +
    '<p style="color:var(--dim);font-size:12px;line-height:1.7;margin:12px 0 18px">最高分、星级、金币、成就都会清零，无法恢复。</p>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end">' +
      '<button class="btn ghost small" data-close-modal>取消</button>' +
      '<button class="btn primary small" data-confirm-reset>确认清空</button>' +
    '</div>'
  );
}

function doReset() {
  try { localStorage.removeItem(Profile.key); } catch (e) {}
  Profile.load();
  AudioSys.setVolumes(Profile.data.settings.music, Profile.data.settings.sfx);
  AudioSys.setGhost(Profile.data.settings.ghost);
  closeModal();
  showScreen('home');
  toast('存档已清空');
}

function pickSkin(id) {
  const skin = SKINS.find((s) => s.id === id);
  if (!skin) return;
  const owned = Profile.data.ownedSkins;
  if (owned.indexOf(id) < 0) {
    if (Profile.data.coins < skin.price) {
      toast('还差 ' + (skin.price - Profile.data.coins) + ' 金币');
      return;
    }
    Profile.spendCoins(skin.price);
    owned.push(id);
    toast('已解锁皮肤：' + skin.name);
  }
  Profile.data.skin = id;
  Profile.save();
  renderSettings();
  AudioSys.playSfx('ui');
}

function checkRotate() {
  const phoneLandscape = window.innerWidth > window.innerHeight && window.innerHeight < 620;
  if (DOM.rotate) DOM.rotate.classList.toggle('show', phoneLandscape);
  if (phoneLandscape && G.state === 'play') pauseGame();
}

function bindUI() {
  DOM.btnPlay.addEventListener('click', () => {
    AudioSys.init();
    AudioSys.playSfx('ui');
    if (!Profile.data.tutorialDone) startTutorial(false);
    else showScreen('songs');
  });
  DOM.btnEndless.addEventListener('click', () => { AudioSys.playSfx('ui'); showScreen('endless'); });
  DOM.btnDaily.addEventListener('click', () => { AudioSys.playSfx('ui'); showScreen('daily'); });
  DOM.btnAch.addEventListener('click', () => { AudioSys.playSfx('ui'); showScreen('achievements'); });
  DOM.btnSettings.addEventListener('click', () => { AudioSys.playSfx('ui'); showScreen('settings'); });
  DOM.btnHelp.addEventListener('click', () => { AudioSys.playSfx('ui'); showScreen('help'); });

  document.querySelectorAll('[data-back]').forEach((el) => {
    el.addEventListener('click', () => {
      AudioSys.playSfx('ui');
      showScreen(el.dataset.back || 'home');
    });
  });

  DOM.songGrid.addEventListener('click', (e) => {
    const card = e.target.closest('.song-card');
    if (!card) return;
    const s = SONGS.find((x) => x.id === card.dataset.id);
    if (!s) return;
    const total = Profile.totalStars();
    if (total < s.unlock) {
      toast('再获得 ' + (s.unlock - total) + ' 颗星解锁《' + s.title + '》');
      return;
    }
    openSongDetail(s.id);
    AudioSys.playSfx('ui');
  });
  DOM.songDetailBox.addEventListener('click', (e) => {
    const close = e.target.closest('[data-close]');
    if (close) { closeSongDetail(); return; }
    const act = e.target.closest('[data-action]');
    if (!act) return;
    const s = SONGS.find((x) => x.id === act.dataset.id);
    if (!s) return;
    if (act.dataset.action === 'master') {
      if (Profile.song(s.id).stars < 3) { toast('大师谱需要该曲 3 星'); return; }
      closeSongDetail();
      startPerformance(s, { master: true });
    } else {
      if (Profile.totalStars() < s.unlock) { toast('再获得 ' + (s.unlock - Profile.totalStars()) + ' 颗星'); return; }
      closeSongDetail();
      startPerformance(s);
    }
  });
  DOM.songDetail.addEventListener('click', (e) => {
    if (e.target === DOM.songDetail) closeSongDetail();
  });

  DOM.endlessTiers.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tier]');
    if (!btn || btn.disabled) return;
    const tier = ENDLESS_TIERS.find((t) => t.id === btn.dataset.tier);
    if (tier) startEndless(tier);
  });

  DOM.btnDailyStart.addEventListener('click', () => startDaily());

  DOM.setMusic.addEventListener('input', () => {
    Profile.data.settings.music = +DOM.setMusic.value;
    DOM.musicVal.textContent = DOM.setMusic.value;
    AudioSys.setVolumes(Profile.data.settings.music, Profile.data.settings.sfx);
    Profile.save();
  });
  DOM.setSfx.addEventListener('input', () => {
    Profile.data.settings.sfx = +DOM.setSfx.value;
    DOM.sfxVal.textContent = DOM.setSfx.value;
    AudioSys.setVolumes(Profile.data.settings.music, Profile.data.settings.sfx);
    Profile.save();
  });
  DOM.setOffset.addEventListener('input', () => {
    Profile.data.settings.offset = +DOM.setOffset.value;
    DOM.offsetVal.textContent = DOM.setOffset.value + ' 毫秒';
    Profile.save();
  });
  DOM.setGhost.addEventListener('change', () => {
    Profile.data.settings.ghost = DOM.setGhost.checked;
    AudioSys.setGhost(DOM.setGhost.checked);
    Profile.save();
  });
  DOM.setFlash.addEventListener('change', () => {
    Profile.data.settings.reduceFlash = DOM.setFlash.checked;
    Profile.save();
  });
  DOM.speedRow.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-speed]');
    if (!btn) return;
    Profile.data.settings.speed = parseFloat(btn.dataset.speed);
    Profile.save();
    renderSettings();
  });
  DOM.skinRow.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-skin]');
    if (btn) pickSkin(btn.dataset.skin);
  });
  DOM.btnCalibrate.addEventListener('click', startCalibration);
  DOM.btnReset.addEventListener('click', confirmReset);
  DOM.btnReplayGuide.addEventListener('click', () => {
    hideScreens();
    startTutorial(true);
  });

  DOM.btnRetry.addEventListener('click', retryRun);
  DOM.btnNext.addEventListener('click', nextSong);
  DOM.btnRevive.addEventListener('click', reviveRun);
  DOM.btnDouble.addEventListener('click', doubleCoins);
  DOM.btnQuit.addEventListener('click', quitToSongs);

  DOM.btnResume.addEventListener('click', resumeGame);
  DOM.btnRestart.addEventListener('click', retryRun);
  DOM.btnQuitPause.addEventListener('click', quitToSongs);

  DOM.btnPause.addEventListener('click', pauseGame);
  DOM.btnSkipGuide.addEventListener('click', skipGuide);

  const calHit = document.querySelector('#screen-calibrate .cal-hit');
  if (calHit) calHit.addEventListener('pointerdown', (e) => { e.preventDefault(); calTap(); });
  DOM.btnCalCancel.addEventListener('click', stopCalibration);

  DOM.modal.addEventListener('click', (e) => {
    if (e.target === DOM.modal) closeModal();
  });
  DOM.modalBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-modal]')) { closeModal(); return; }
    if (e.target.closest('[data-confirm-reset]')) doReset();
  });

  gameCanvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  gameCanvas.addEventListener('pointermove', onPointerMove, { passive: false });
  gameCanvas.addEventListener('pointerup', onPointerUp);
  gameCanvas.addEventListener('pointercancel', onPointerUp);
  gameCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  window.addEventListener('resize', () => {
    fitStage();
    checkRotate();
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => { fitStage(); checkRotate(); }, 120);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.state === 'play') pauseGame();
  });
  window.addEventListener('blur', () => {
    if (G.state === 'play') pauseGame();
  });
}

/* =====================================================================
   §12  自检 / 调试 / 启动
   ===================================================================== */
function testAll() {
  const out = [];
  let ok = true;
  SONGS.forEach((song) => {
    const chart = buildChart(song);
    const issues = [];
    if (chart.total < 40) issues.push('notes<40');
    if (chart.notes[0].t > 1.4) issues.push('first>' + chart.notes[0].t.toFixed(2));
    if (chart.endTime < 35 || chart.endTime > 75) issues.push('endTime=' + chart.endTime.toFixed(1));
    const holdUntil = [0, 0, 0, 0];
    for (let i = 0; i < chart.notes.length; i++) {
      const n = chart.notes[i];
      if (n.lane < 0 || n.lane > 3) issues.push('lane');
      if (n.dur < 0) issues.push('dur');
      if (n.t < holdUntil[n.lane] - 0.01) issues.push('overlap L' + n.lane + '@' + n.t.toFixed(2));
      if (n.dur > 0) holdUntil[n.lane] = n.t + n.dur;
    }
    if (issues.length) ok = false;
    out.push({ id: song.id, notes: chart.total, dur: +chart.endTime.toFixed(1), issues });
  });
  const tut = buildTutorialChart();
  const tIssues = [];
  if (tut.total < 30) tIssues.push('notes<30');
  if (tut.notes[0].t > 1.4) tIssues.push('first');
  if (tIssues.length) ok = false;
  out.push({ id: 'tutorial', notes: tut.total, dur: +tut.endTime.toFixed(1), issues: tIssues });
  return { ok, songs: out };
}

function debugPerfectRun(songId, master) {
  const song = SONGS.find((s) => s.id === songId) || SONGS[0];
  startPerformance(song, { master: !!master, trial: true });
  const chart = G.chart;
  G.notes.forEach((n) => { n.state = 'hit'; n.judge = 'perfect'; });
  G.perfect = chart.total;
  G.combo = chart.total;
  G.maxCombo = chart.total;
  G.score = chart.total * 200;
  G.time = chart.endTime;
  finishRun();
}

function debugFail(songId) {
  const song = SONGS.find((s) => s.id === songId) || SONGS[0];
  startPerformance(song, { trial: true });
  G.time = 2;
  failRun('wrong', 1);
}

let lastFrame = nowSec();
let accum = 0;
function loop(ts) {
  const now = ts / 1000;
  let dt = now - lastFrame;
  lastFrame = now;
  if (!isFinite(dt) || dt < 0) dt = 0;
  accum += Math.min(0.1, dt);
  let guard = 0;
  while (accum >= 1 / 60 && guard++ < 6) {
    update(1 / 60);
    accum -= 1 / 60;
  }
  render(now);
  requestAnimationFrame(loop);
}

function boot() {
  Profile.load();
  AudioSys.setVolumes(Profile.data.settings.music, Profile.data.settings.sfx);
  AudioSys.setGhost(Profile.data.settings.ghost);
  fitStage();
  checkRotate();
  ensureBG();
  bindUI();
  showScreen('home');
  requestAnimationFrame(loop);
}

window.BeatTrack = {
  G, Profile, SONGS, ENDLESS_TIERS, AudioSys, Ads,
  startPerformance, startTutorial, startEndless, startDaily,
  retryRun, pauseGame, resumeGame, failRun, finishRun, parse: null,
  testAll, debugPerfectRun, debugFail,
  buildChart, buildTutorialChart, cloneChart,
  showScreen, hideScreens, toast
};

boot();
})();
