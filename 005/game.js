/* =====================================================================
   音浪方块 · BEAT CUBE
   ---------------------------------------------------------------------
   单键节奏跑酷 / 纯前端 / 零外部依赖
   逻辑分辨率 1280×720，全部美术用 Canvas 程序化绘制，声音用 WebAudio 合成
   6 条主线（方块 + 飞船） + 无尽音浪 + 每日节拍
   配套：4399 激励视频（碎片）、皮肤、成就、localStorage 存档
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
const sig = (v, n = 2) => v.toFixed(n);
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

const SAVE_KEY = 'beat_save_v1';
function store(k, v) {
  try {
    if (v === undefined) { const s = localStorage.getItem(k); return s === null ? null : JSON.parse(s); }
    localStorage.setItem(k, JSON.stringify(v));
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
const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/* =====================================================================
   §1  数据 / 关卡定义
   ===================================================================== */
const W = 1280, H = 720;
const GROUND = 600;          // 地面顶边
const CEIL = 96;             // 飞船天花板
const SIZE = 44;             // 方块边长
const LEVEL_SPEED = 400;     // 主线滚动速度 px/s
const GRAV = 2900;           // 方块重力
const JUMP_V = 870;          // 起跳速度（跳高约 130px，滞空 0.6s）
const ORB_V = 830;           // 空中圆环
const PAD_V = 1420;          // 弹板
const SHIP_G = 1400;         // 飞船重力
const SHIP_T = 2800;         // 飞船推力
const SHIP_MAX = 620;        // 飞船最大垂直速度
const PLAYER_X = 300;        // 玩家在屏幕上的固定 x

const SKINS = [
  { id: 'pulse', name: '初始脉冲', price: 0, body: '#18e6ff', body2: '#8b4dff', core: '#04121f', trim: '#eaffff', trail: '#35f0ff' },
  { id: 'lime', name: '青柠电波', price: 60, body: '#7dff7a', body2: '#118a5a', core: '#06180c', trim: '#eaffd9', trail: '#8dff8a' },
  { id: 'lava', name: '熔岩节拍', price: 120, body: '#ff8a3d', body2: '#ff2e63', core: '#1b0506', trim: '#fff0d9', trail: '#ff9a4d' },
  { id: 'deep', name: '深海低音', price: 200, body: '#3d7bff', body2: '#00d8ff', core: '#030b1e', trim: '#e0f4ff', trail: '#4aa8ff' },
  { id: 'violet', name: '紫电频率', price: 320, body: '#b06bff', body2: '#ff4fd8', core: '#120521', trim: '#f7e6ff', trail: '#c08aff' },
  { id: 'gold', name: '黄金唱片', price: 480, body: '#ffd166', body2: '#ff9a3d', core: '#241400', trim: '#fffbe6', trail: '#ffd166' }
];
const SKIN_MAP = {};
SKINS.forEach(s => { SKIN_MAP[s.id] = s; });

const PALETTES = [
  { bg1: '#050a20', bg2: '#0a1740', accent: '#35f0ff', accent2: '#ff3ea5', ground: '#081028', line: '#1f3f78' },
  { bg1: '#0b061d', bg2: '#1a0b38', accent: '#a76bff', accent2: '#b6ff4a', ground: '#100a26', line: '#3a2a70' },
  { bg1: '#190610', bg2: '#3a0c18', accent: '#ffb020', accent2: '#ff4d6d', ground: '#1c0812', line: '#5a2030' },
  { bg1: '#03121a', bg2: '#062a34', accent: '#33ffd0', accent2: '#3aa0ff', ground: '#04161c', line: '#0f4a52' },
  { bg1: '#0d0618', bg2: '#1e0b34', accent: '#ff5ec4', accent2: '#5cff9d', ground: '#120a24', line: '#4a1e60' },
  { bg1: '#090613', bg2: '#1c1030', accent: '#ffd166', accent2: '#ff4fd8', ground: '#0c0818', line: '#4a3460' }
];

/* 6 条主线：bpm / 总拍数 / 难度 / 色板 / 音乐 / 歌曲分段（拍）
   分段类型：intro 前奏 / verse 主歌 / build 蓄力 / drop 副歌 / break 间奏 / finale 尾声
   音频、谱面、视觉、飞船门全部按这组分段对齐。 */
const LEVELS = [
  {
    id: 'l1', name: '霓虹序曲', en: 'NEON OVERTURE', bpm: 120, beats: 112, diff: '入门',
    pal: PALETTES[0], music: 0,
    sections: [[0, 8, 'intro'], [8, 40, 'verse'], [40, 48, 'build'], [48, 72, 'drop'], [72, 88, 'break'], [88, 100, 'verse'], [100, 112, 'finale']],

    build(o) {
      o.intro(8);
      o.spike(9); o.spike(13); o.coin(13, 118);
      o.spike(17); o.spikes(21, 2); o.spike(26); o.spikes(30, 2);
      o.block(35, 1, 1); o.spike(40); o.spikes(44, 2); o.saw(49); o.spikes(53, 2);
      o.pad(57); o.coin(58.5, 268); o.spikes(62, 2); o.spikes(66, 2);
      o.block(71, 2, 1); o.coin(71.4, 128);
      o.spikes(76, 2); o.spike(81); o.spikes(85, 2); o.saw(90); o.spikes(94, 2);
      o.block(99, 1, 1); o.spikes(103, 2); o.spikes(108, 2);
      o.finish(112);
    }
  },
  {
    id: 'l2', name: '低音脉冲', en: 'BASS PULSE', bpm: 124, beats: 128, diff: '简单',
    pal: PALETTES[1], music: 1,
    sections: [[0, 8, 'intro'], [8, 40, 'verse'], [40, 48, 'build'], [48, 84, 'drop'], [84, 100, 'break'], [100, 120, 'verse'], [120, 128, 'finale']],

    build(o) {
      o.intro(8);
      o.spikes(9, 2); o.spike(14); o.spikes(18, 2); o.spike(23); o.coin(23, 120);
      o.block(27, 1, 1); o.spikes(32, 2);
      o.spikes(37, 3, 0.5); o.orb(37.5, 120);
      o.spikes(43, 2); o.saw(50); o.spikes(52, 2); o.block(57, 2, 1);
      o.pad(62); o.coin(63.5, 275); o.spikes(67, 2);
      o.spikes(71, 2); o.spikes(76, 3, 0.5); o.orb(76.5, 120);
      o.spikes(82, 2); o.block(87, 1, 2); o.coin(87.3, 152);
      o.saw(92); o.spikes(96, 2); o.block(101, 2, 1);
      o.spikes(106, 2); o.spikes(111, 2); o.spikes(116, 2); o.saw(120); o.spikes(124, 2);
      o.finish(128);
    }
  },
  {
    id: 'l3', name: '磁带风暴', en: 'TAPE STORM', bpm: 128, beats: 136, diff: '进阶',
    pal: PALETTES[2], music: 2,
    sections: [[0, 8, 'intro'], [8, 44, 'verse'], [44, 52, 'build'], [52, 84, 'drop'], [84, 100, 'break'], [100, 120, 'verse'], [120, 136, 'finale']],

    build(o) {
      o.intro(8);
      o.spikes(9, 2); o.spikes(14, 2); o.spike(18); o.coin(18, 120);
      o.block(22, 1, 1);
      o.spikes(27, 3, 0.5); o.orb(27.5, 120);
      o.spikes(33, 2); o.saw(38); o.block(43, 2, 1); o.spikes(48, 2);
      o.pad(53); o.coin(54.5, 278); o.spikes(58, 2);
      o.spikes(62, 2); o.spikes(67, 2); o.spikes(72, 3, 0.5); o.orb(72.5, 120);
      o.block(78, 1, 2); o.spikes(83, 2); o.saw(88); o.spikes(92, 2);
      o.spikes(97, 2); o.coin(97, 130);
      o.spikes(102, 2); o.spikes(107, 2); o.block(112, 2, 1); o.spikes(117, 2);
      o.spikes(122, 3, 0.5); o.orb(122.5, 120);
      o.spikes(128, 2); o.block(132, 1, 1);
      o.finish(136);
    }
  },
  {
    id: 'l4', name: '飞船电台', en: 'SHIP RADIO', bpm: 120, beats: 128, diff: '专家',
    pal: PALETTES[3], music: 3,
    sections: [[0, 8, 'intro'], [8, 16, 'verse'], [16, 24, 'build'], [24, 44, 'drop'], [44, 56, 'break'], [56, 64, 'build'], [64, 88, 'drop'], [88, 112, 'break'], [112, 128, 'finale']],

    build(o) {
      o.intro(8);
      o.spike(9); o.spike(13); o.spike(17);
      o.spikes(21, 2); o.coin(21, 120);
      o.ship(24, 18, [31]);
      o.spikes(48, 2); o.block(53, 2, 1); o.saw(58); o.spikes(62, 2);
      o.ship(64, 20, []);
      o.spikes(91, 2); o.spikes(96, 2); o.pad(101); o.coin(102.5, 278);
      o.spikes(105, 2); o.block(110, 2, 1); o.spikes(115, 2); o.spikes(120, 2); o.saw(124);
      o.finish(128);
    }
  },
  {
    id: 'l5', name: '失真边界', en: 'DISTORTION EDGE', bpm: 132, beats: 144, diff: '硬核',
    pal: PALETTES[4], music: 4,
    sections: [[0, 8, 'intro'], [8, 40, 'verse'], [40, 48, 'build'], [48, 64, 'drop'], [64, 80, 'break'], [80, 112, 'verse'], [112, 120, 'build'], [120, 136, 'drop'], [136, 144, 'finale']],

    build(o) {
      o.intro(8);
      o.spikes(9, 2); o.spikes(14, 2); o.block(19, 1, 1);
      o.spikes(23, 3, 0.5); o.orb(23.5, 120);
      o.spikes(29, 2); o.saw(34); o.block(39, 2, 1); o.spikes(44, 2);
      o.ship(48, 16, [56]);
      o.spikes(69, 2); o.spikes(74, 3, 0.5); o.orb(74.5, 120);
      o.spikes(79, 2); o.pad(84); o.coin(85.5, 278); o.spikes(89, 2);
      o.block(93, 2, 1); o.coin(93.6, 130); o.spikes(98, 2); o.saw(103); o.spikes(107, 2);
      o.spikes(112, 2); o.block(117, 1, 2); o.spikes(122, 2);
      o.spikes(127, 3, 0.5); o.orb(127.5, 120);
      o.spikes(133, 2); o.spikes(138, 2);
      o.finish(144);
    }
  },
  {
    id: 'l6', name: '全频共振', en: 'FULL SPECTRUM', bpm: 140, beats: 160, diff: '终章',
    pal: PALETTES[5], music: 5,
    sections: [[0, 8, 'intro'], [8, 20, 'verse'], [20, 28, 'build'], [28, 48, 'drop'], [48, 64, 'break'], [64, 96, 'verse'], [96, 104, 'build'], [104, 124, 'drop'], [124, 136, 'break'], [136, 160, 'finale']],

    build(o) {
      o.intro(8);
      o.spikes(9, 2); o.spikes(14, 2); o.spikes(19, 2); o.block(24, 1, 1);
      o.ship(28, 18, [36]);
      o.spikes(51, 2); o.spikes(56, 3, 0.5); o.orb(56.5, 120);
      o.spikes(60, 2);
      o.block(65, 2, 1); o.spikes(70, 2); o.saw(75); o.pad(80);
      o.spikes(84, 2); o.spikes(89, 2); o.block(94, 1, 2);
      o.spikes(99, 3, 0.5); o.orb(99.5, 120);
      o.ship(104, 16, [112]);
      o.spikes(125, 2); o.spikes(130, 2); o.spikes(135, 2);
      o.spikes(140, 3, 0.5); o.orb(140.5, 120); o.coin(140, 160);
      o.block(146, 2, 1); o.spikes(151, 2); o.spikes(156, 2);
      o.finish(160);
    }
  }
];

/* 成就：一次性领取碎片 */
const ACHS = [
  { id: 'first', name: '初次共振', icon: '启', desc: '通关第 1 关「霓虹序曲」', target: 1, reward: 30, stat: s => s.clears[0] ? 1 : 0, unit: '' },
  { id: 'nodeath', name: '零失误', icon: '准', desc: '任意关卡第一次尝试就通关', target: 1, reward: 80, stat: s => s.noDeathClears, unit: '次' },
  { id: 'close', name: '差一点', icon: '差', desc: '倒在 95% 以后', target: 1, reward: 40, stat: s => s.closeCalls, unit: '次' },
  { id: 'coins6', name: '芯片猎人', icon: '芯', desc: '累计收集 6 枚音浪芯片', target: 6, reward: 50, stat: s => totalCoins(s), unit: '枚' },
  { id: 'all6', name: '全频通关', icon: '全', desc: '通关全部 6 条主线', target: 6, reward: 150, stat: s => s.clears.filter(Boolean).length, unit: '关' },
  { id: 'attempts100', name: '百炼成钢', icon: '炼', desc: '累计尝试 100 次', target: 100, reward: 40, stat: s => s.attempts, unit: '次' },
  { id: 'l6', name: '节拍大师', icon: '拍', desc: '通关终章「全频共振」', target: 1, reward: 100, stat: s => s.clears[5] ? 1 : 0, unit: '' },
  { id: 'endless800', name: '无尽音浪', icon: '∞', desc: '无尽模式达到 800 米', target: 800, reward: 60, stat: s => s.bestEndless, unit: 'm' },
  { id: 'daily', name: '每日律动', icon: '日', desc: '每日节拍达到 800 米', target: 800, reward: 40, stat: s => s.bestDaily, unit: 'm' },
  { id: 'coins18', name: '芯片收藏家', icon: '藏', desc: '收集全部 18 枚音浪芯片', target: 18, reward: 120, stat: s => totalCoins(s), unit: '枚' }
];

/* =====================================================================
   §2  音频（WebAudio 实时合成）
   ===================================================================== */
const CHORDS = [
  { bass: [45, 41, 36, 43], notes: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] },
  { bass: [38, 34, 29, 36], notes: [[50, 53, 57], [46, 50, 53], [41, 45, 48], [48, 52, 55]] },
  { bass: [40, 36, 31, 38], notes: [[52, 55, 59], [48, 52, 55], [43, 47, 50], [50, 54, 57]] },
  { bass: [45, 40, 41, 43], notes: [[57, 60, 64], [52, 55, 59], [53, 57, 60], [55, 59, 62]] },
  { bass: [36, 32, 27, 34], notes: [[48, 51, 55], [44, 48, 51], [39, 43, 46], [46, 50, 53]] },
  { bass: [45, 41, 43, 40], notes: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]] }
];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

/* 每关 4 小节的副歌旋律轮廓：每个 bar 4 个 hook 音，索引到和弦音。
   同一段和声里横向变化，避免每小节都是同一句。 */
const MELODIES = [
  [[0, 2, 1, 2], [2, 1, 0, 1], [0, 2, 1, 0], [2, 1, 2, 0]],
  [[1, 2, 0, 2], [0, 1, 2, 1], [2, 0, 1, 0], [1, 2, 1, 0]],
  [[2, 1, 0, 1], [0, 2, 1, 2], [1, 0, 2, 0], [2, 0, 1, 2]],
  [[0, 1, 2, 1], [2, 0, 1, 0], [1, 2, 0, 2], [0, 1, 0, 1]],
  [[2, 0, 1, 0], [1, 2, 0, 2], [0, 1, 2, 1], [1, 0, 1, 2]],
  [[0, 2, 1, 2], [1, 0, 2, 0], [2, 1, 0, 1], [0, 1, 2, 0]]
];

const AudioSys = {
  ctx: null, master: null, mus: null, padGain: null, toneFilter: null,
  comp: null, delay: null, delayFb: null, delayWet: null, sfx: null,
  ready: false, muted: false, vol: 0.55,
  _step: 0, _next: 0, _timer: null, bpm: 120, intensity: 1, track: -1, menu: false,
  scene: 'menu', song: null, songStartStep: 0, songStartTime: 0,
  kickPulse: 0, _lastIntensity: 0, _last: {},

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.master.connect(c.destination);

    /* 音乐总线：压缩器 → master；pad/arp 走独立滤波与侧链 */
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -20;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.18;
    this.mus = c.createGain(); this.mus.gain.value = 0.30;
    this.mus.connect(this.comp); this.comp.connect(this.master);

    this.padGain = c.createGain(); this.padGain.gain.value = 1;
    this.toneFilter = c.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = 2800;
    this.toneFilter.Q.value = 0.6;
    this.padGain.connect(this.toneFilter);
    this.toneFilter.connect(this.mus);

    this.delay = c.createDelay(1.2);
    this.delay.delayTime.value = 0.375;
    this.delayFb = c.createGain(); this.delayFb.gain.value = 0.22;
    this.delayWet = c.createGain(); this.delayWet.gain.value = 0.16;
    this.delay.connect(this.delayFb); this.delayFb.connect(this.delay);
    this.delay.connect(this.delayWet); this.delayWet.connect(this.mus);

    this.sfx = c.createGain(); this.sfx.gain.value = 0.62; this.sfx.connect(this.master);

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

  /* 菜单 / 无尽 / 正式关卡三种场景 */
  setScene(scene) {
    this.scene = scene;
    this.menu = scene === 'menu';
    this.song = null;
    this.track = this.menu ? -1 : 5;
    this.bpm = this.menu ? 112 : 120;
    this._lastIntensity = 0;
    if (this.delay) this.delay.delayTime.value = this.menu ? 0.428 : 0.375;
    if (this.toneFilter) this.toneFilter.frequency.setTargetAtTime(this.menu ? 6000 : 9000, this.ctx.currentTime, 0.02);
  },

  setSong(L) {
    this.scene = 'level';
    this.menu = false;
    this.song = {
      sections: L.sections || [],
      accents: L.accents || {},
      bpm: L.bpm,
      idx: L.idx,
      dropStarts: (L.sections || []).filter(s => s.type === 'drop' || s.type === 'finale').map(s => s.from)
    };
    this.track = (L.def && typeof L.def.music === 'number') ? L.def.music : (L.idx % CHORDS.length);
    this.bpm = L.bpm;
    this._lastIntensity = 0;
    if (this.delay) this.delay.delayTime.value = (60 / this.bpm) * 0.75;
    this._applySectionState(0);
  },

  _applySectionState(beat) {
    if (!this.toneFilter || !this.ctx) return;
    const t = this.ctx.currentTime;
    const type = this.song ? sectionTypeAt(this.song, beat) : 'verse';
    let cut = 9000;
    if (type === 'intro') cut = 2800;
    else if (type === 'build') cut = 7000;
    else if (type === 'drop' || type === 'finale') cut = 15000;
    else if (type === 'break') cut = 3600;
    this.toneFilter.frequency.cancelScheduledValues(t);
    this.toneFilter.frequency.setTargetAtTime(cut, t, 0.08);
  },

  startMusic(fromStep) {
    if (!this.ready) return;
    this.stopMusic();
    this._step = fromStep | 0;
    this._next = this.ctx.currentTime + 0.07;
    this.songStartStep = this._step;
    this.songStartTime = this._next;
    if (this.song) this._applySectionState(this._step / 4);
    this._timer = setInterval(() => this._tick(), 25);
  },
  restartAt(fromStep) {
    if (!this.ready) return;
    if (!this._timer) { this.startMusic(fromStep); return; }
    this._step = fromStep | 0;
    this._next = this.ctx.currentTime + 0.06;
    this.songStartStep = this._step;
    this.songStartTime = this._next;
    if (this.song) this._applySectionState(this._step / 4);
  },
  stopMusic() { if (this._timer) { clearInterval(this._timer); this._timer = null; } },

  /* 音频时钟：视觉脉冲/分段以它为准，避免和 BGM 漂移 */
  beatNow() {
    if (!this.ctx || !this._timer) return this._step / 4;
    const beatSec = 60 / this.bpm;
    return Math.max(0, this.songStartStep / 4 + (this.ctx.currentTime - this.songStartTime) / beatSec);
  },

  _tick() {
    if (!this.ctx) return;
    const horizon = this.ctx.currentTime + 0.16;
    let guard = 0;
    while (this._next < horizon && guard++ < 24) {
      this._playStep(this._step, this._next);
      this._next += (60 / this.bpm) / 4;
      this._step++;
    }
  },

  _playStep(step, t) {
    if (this.menu || this.track < 0) { this._playMenu(step, t); return; }
    if (this.scene === 'endless') { this._playEndless(step, t); return; }
    if (!this.song) { this._playMenu(step, t); return; }

    const cfg = CHORDS[this.track % CHORDS.length];
    const bar = (step / 16) | 0;
    const ch = bar % 4;
    const s = step % 16;
    const beat = step / 4;
    const sec = sectionAt(this.song, beat);
    const type = sec ? sec.type : 'verse';

    if (sec && step === Math.round(sec.from * 4)) this._sectionStart(sec, t);
    this._playGroove(type, cfg, ch, s, bar, t, sec, step);

    const list = this.song.accents[step];
    if (list) {
      const prog = cfg.notes[ch], root = cfg.bass[ch];
      for (let i = 0; i < list.length; i++) this._accent(list[i], t, prog, root, bar);
    }
  },

  _playMenu(step, t) {
    const cfg = CHORDS[0];
    const bar = (step / 16) | 0;
    const ch = bar % 4;
    const s = step % 16;
    const beatSec = 60 / this.bpm;
    if (s === 0) {
      for (let i = 0; i < 3; i++) this._mtone(mtof(cfg.notes[ch][i]) * 0.5, 'triangle', t, beatSec * 4, 0.016, 900, this.padGain);
    }
    if (s === 0 || s === 6 || s === 10) {
      this._mtone(mtof(cfg.bass[ch]), 'sawtooth', t, 0.22, 0.045, 520);
    }
    if (s % 4 === 0) {
      const idx = (s * 3 + bar) % 3;
      this._mtone(mtof(cfg.notes[ch][idx]) * 2, 'square', t, 0.14, 0.010, 2200, this.padGain);
    }
  },

  _playEndless(step, t) {
    const cfg = CHORDS[5];
    const bar = (step / 16) | 0;
    const ch = bar % 4;
    const s = step % 16;
    const drop = this.intensity >= 2;
    if (drop && this._lastIntensity < 2) {
      this._crash(t, 0.07);
      this._sub(t, 0.12);
      if (this.toneFilter) this.toneFilter.frequency.setTargetAtTime(15000, t, 0.05);
    }
    if (!drop && this._lastIntensity >= 2 && this.toneFilter) {
      this.toneFilter.frequency.setTargetAtTime(9000, t, 0.05);
    }
    this._lastIntensity = drop ? 2 : 1;
    const sec = { from: 0, to: 64, type: drop ? 'drop' : 'verse' };
    this._playGroove(drop ? 'drop' : 'verse', cfg, ch, s, bar, t, sec, step);
  },

  _playGroove(type, cfg, ch, s, bar, t, sec, step) {
    const isDrop = type === 'drop' || type === 'finale';
    const isBuild = type === 'build';
    const isBreak = type === 'break';
    const isIntro = type === 'intro';
    const prog = cfg.notes[ch];
    const root = cfg.bass[ch];
    const beatSec = 60 / this.bpm;
    const beat = step / 4;
    const bp = sec ? clamp((beat - sec.from) / Math.max(1, sec.to - sec.from), 0, 1) : 0;

    /* Pad：每小节一次，低音量，被 kick 侧链压缩 */
    if (s === 0) {
      const vol = isIntro ? 0.016 : isBreak ? 0.019 : 0.017;
      for (let i = 0; i < 3; i++) {
        this._mtone(mtof(prog[i]) * 0.5, 'triangle', t, beatSec * 4, vol, 820, this.padGain);
      }
    }

    /* Bass */
    let bass = false;
    if (isDrop) bass = s % 2 === 0;
    else if (isBuild) bass = s === 0 || s === 8;
    else if (type === 'verse') bass = s === 0 || s === 6 || s === 10;
    else bass = s === 0;
    if (bass) {
      this._mtone(mtof(root), 'sawtooth', t, 0.18, isDrop ? 0.075 : 0.058, 520);
      if (isDrop) this._mtone(mtof(root - 12), 'sine', t, 0.22, 0.058, 220);
    }

    /* Kick：主歌 1/3 拍，副歌四拍全踩，蓄力最后两拍抽掉 */
    let kick = false;
    if (isDrop) kick = s === 0 || s === 4 || s === 8 || s === 12;
    else if (isBuild) kick = (s === 0 || s === 8) && bp < 0.78;
    else if (type === 'verse') kick = s === 0 || s === 8;
    else kick = s === 0;
    if (isIntro && s === 8) kick = true;
    if (kick) this._kick(t, isDrop ? 0.30 : isIntro ? 0.13 : 0.22);

    /* Snare / clap：主歌反拍；副歌 2/4 拍；蓄力滚奏 */
    if (type === 'verse' && (s === 4 || s === 12)) this._snare(t, 0.105);
    if (isDrop && (s === 4 || s === 12)) this._snare(t, 0.13);
    if (isBuild) {
      if (bp > 0.50 && s % 2 === 0) this._snare(t, 0.05 + bp * 0.06);
      if (bp > 0.78 && s % 2 === 1) this._snare(t, 0.04 + bp * 0.05);
    }
    if (isBreak && s === 8) this._snare(t, 0.075);

    /* Hats */
    if (isDrop) this._hat(t, s % 4 === 0 ? 0.027 : 0.016);
    else if (type === 'verse' || isBuild) { if (s % 2 === 0) this._hat(t, 0.018); }
    else { if (s % 4 === 0) this._hat(t, 0.010); }

    /* Arp */
    if (isDrop) { if (s % 2 === 0) this._arp(prog, bar, s, t, 0.017); }
    else if (type === 'verse') { if (s % 2 === 0) this._arp(prog, bar, s, t, 0.011); }
    else if (isBuild) { if (s % 4 === 0) this._arp(prog, bar, s, t, 0.009); }
    else { if (s % 4 === 0) this._arp(prog, bar, s, t, 0.007); }

    /* Lead：副歌用 0/3/6/10 的切分 hook；每关 4 小节旋律轮廓横向变化 */
    if (isDrop) {
      const hook = s === 0 ? 0 : s === 3 ? 1 : s === 6 ? 2 : s === 10 ? 3 : -1;
      if (hook >= 0) {
        const motifSet = MELODIES[(this.track | 0) % MELODIES.length] || MELODIES[0];
        const motif = motifSet[bar % 4];
        this._lead(mtof(prog[motif[hook]]) * 2, t, 0.24, 0.030);
      }
    }
  },

  _sectionStart(sec, t) {
    const type = sec.type;
    if (type === 'drop' || type === 'finale') {
      this._crash(t, 0.10);
      this._sub(t, 0.16);
      if (this.toneFilter) {
        this.toneFilter.frequency.cancelScheduledValues(t);
        this.toneFilter.frequency.setTargetAtTime(15000, t, 0.02);
      }
      this.kickPulse = 1;
    } else if (type === 'build') {
      const dur = Math.max(0.8, (sec.to - sec.from) * (60 / this.bpm));
      this._riser(t, dur, 0.045);
      if (this.toneFilter) {
        this.toneFilter.frequency.cancelScheduledValues(t);
        this.toneFilter.frequency.setValueAtTime(2600, t);
        this.toneFilter.frequency.exponentialRampToValueAtTime(12000, t + dur * 0.92);
      }
    } else if (type === 'break') {
      if (this.toneFilter) this.toneFilter.frequency.setTargetAtTime(3600, t, 0.25);
    } else if (type === 'intro') {
      if (this.toneFilter) this.toneFilter.frequency.setTargetAtTime(2800, t, 0.35);
    } else {
      if (this.toneFilter) this.toneFilter.frequency.setTargetAtTime(9000, t, 0.2);
    }
  },

  _accent(kind, t, prog, root, bar) {
    if (kind === 'impact' || kind === 'impact2' || kind === 'impact3') {
      /* 障碍组的第一拍 = 一个和弦内的旋律音；玩家每一次越过障碍都在“弹”这首歌 */
      const degree = (bar + (kind === 'impact3' ? 2 : kind === 'impact2' ? 1 : 0)) % prog.length;
      const bellVol = kind === 'impact3' ? 0.026 : kind === 'impact2' ? 0.021 : 0.017;
      this._lead(mtof(prog[degree]) * 2, t, 0.18, bellVol);
      if (kind === 'impact') {
        this._mtone(mtof(root + 12), 'sawtooth', t, 0.07, 0.030, 900);
        this._nMusic(2600, 900, 0.035, 0.022, 'highpass', 1, t);
      } else if (kind === 'impact2') {
        this._snare(t, 0.06);
        this._mtone(mtof(root + 12), 'sawtooth', t, 0.08, 0.035, 1000);
      } else {
        this._snare(t, 0.09);
        this._crash(t, 0.035);
        this._mtone(mtof(root + 12), 'sawtooth', t, 0.09, 0.035, 1000);
      }
    } else if (kind === 'pre') {
      /* 起跳前一拍的「手指重音」：玩家在这一点按下时，动作自己也在音乐里 */
      this._mtone(mtof(root + 12), 'triangle', t, 0.07, 0.030, 1400);
      this._nMusic(2200, 900, 0.03, 0.022, 'highpass', 1, t);
    } else if (kind === 'coin') {
      this._mtone(mtof(prog[0] + 24), 'sine', t, 0.10, 0.028, 6000);
      this._mtone(mtof(prog[2] + 24), 'sine', t + 0.055, 0.12, 0.020, 6000);
    } else if (kind === 'orb') {
      this._mtone(mtof(root + 24), 'triangle', t, 0.16, 0.028, 5000);
    } else if (kind === 'pad') {
      this._nMusic(600, 2600, 0.22, 0.028, 'bandpass', 1.2, t);
    } else if (kind === 'portalIn') {
      this._riser(t, 0.55, 0.040);
    } else if (kind === 'portalOut') {
      this._crash(t, 0.055);
    }
  },

  _arp(prog, bar, s, t, vol) {
    const idx = (s * 3 + bar) % 3;
    this._mtone(mtof(prog[idx]) * 2, 'square', t, 0.11, vol, 2600, this.padGain);
  },
  _lead(freq, t, dur, vol) {
    this._mtone(freq, 'triangle', t, dur, vol, 5200);
    const c = this.ctx;
    const send = c.createGain();
    send.gain.value = 0.30;
    /* 通过一个临时增益把同一音符送进延迟，形成节拍回声 */
    const osc = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.55, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(f); f.connect(g); g.connect(send); send.connect(this.delay);
    osc.start(t); osc.stop(t + dur + 0.05);
  },

  _mtone(freq, type, t, dur, vol, cut, bus) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(bus || this.mus);
    o.start(t); o.stop(t + dur + 0.05);
  },
  _kick(t, v) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.24);
    /* 高频 click，让 kick 在手机小喇叭上也能听见 */
    const s = c.createBufferSource(), f = c.createBiquadFilter(), gg = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'highpass'; f.frequency.value = 3000;
    gg.gain.setValueAtTime(v * 0.16, t);
    gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    s.connect(f); f.connect(gg); gg.connect(this.mus);
    s.start(t, Math.random() * 0.5); s.stop(t + 0.03);
    /* sidechain：kick 一响，pad/arp 往下压，制造 pumping */
    if (this.padGain) {
      const pg = this.padGain.gain;
      pg.setTargetAtTime(0.34, t, 0.008);
      pg.setTargetAtTime(1.0, t + 0.055, 0.10);
    }
    this.kickPulse = 1;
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
  _crash(t, v) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = 'highpass'; f.frequency.value = 5200;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t, Math.random() * 1.2); s.stop(t + 0.6);
  },
  _sub(t, v) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.45);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.55);
  },
  _riser(t, dur, vol) {
    const c = this.ctx;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(6200, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t); s.stop(t + dur + 0.05);
  },
  _nMusic(freq, freqTo, dur, vol, ftype, q, t) {
    const c = this.ctx;
    t = t == null ? c.currentTime : t;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = ftype || 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + dur);
    f.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.mus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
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

  sJump(synced) {
    if (!this._th('j', 45)) return;
    if (synced) {
      this._t({ freq: 760, dur: 0.075, vol: 0.050, type: 'triangle', cut: 6000 });
      this._t({ freq: 1140, dur: 0.10, vol: 0.032, type: 'sine', atk: 0.01 });
    } else {
      this._t({ freq: 430, slide: 1.9, dur: 0.13, vol: 0.040, type: 'triangle' });
    }
  },
  sLand() {
    if (!this._th('l', 60)) return;
    this._n({ freq: 380, freqTo: 120, dur: 0.09, vol: 0.035, ftype: 'lowpass' });
  },
  sOrb() {
    this._t({ freq: 620, slide: 2.4, dur: 0.18, vol: 0.06, type: 'sine' });
    this._t({ freq: 930, slide: 1.8, dur: 0.16, vol: 0.035, type: 'triangle', atk: 0.02 });
  },
  sPad() {
    this._t({ freq: 240, slide: 2.8, dur: 0.26, vol: 0.07, type: 'triangle' });
    this._n({ freq: 500, freqTo: 2200, dur: 0.2, vol: 0.055, ftype: 'bandpass', q: 1.4 });
  },
  sPortal() {
    this._n({ freq: 500, freqTo: 3600, dur: 0.35, vol: 0.08, ftype: 'bandpass', q: 1.2 });
    this._t({ freq: 300, slide: 2.4, dur: 0.32, vol: 0.06, type: 'sawtooth', cut: 2600 });
  },
  sCoin() {
    if (!this._th('c', 40)) return;
    this._t({ freq: 1560, dur: 0.06, vol: 0.04, type: 'square', cut: 5200 });
    this._t({ freq: 2340, dur: 0.09, vol: 0.028, type: 'square', cut: 6400, atk: 0.03 });
  },
  sDie() {
    this._t({ freq: 380, slide: 0.24, dur: 0.6, vol: 0.12, type: 'sawtooth', cut: 1100 });
    this._n({ freq: 900, freqTo: 60, dur: 0.7, vol: 0.13, ftype: 'lowpass' });
  },
  sNear() {
    if (!this._th('n', 120)) return;
    this._t({ freq: 1180, dur: 0.06, vol: 0.035, type: 'sine' });
  },
  sCheckpoint() {
    [660, 880, 1100].forEach((f, i) => this._t({ freq: f, dur: 0.14, vol: 0.045, type: 'sine', atk: 0.01 + i * 0.04 }));
  },
  sClear() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this._t({ freq: f, dur: 0.28, vol: 0.06, type: 'triangle', atk: 0.02 + i * 0.07 }));
  },
  sAchieve() {
    [784, 988, 1175, 1568].forEach((f, i) => this._t({ freq: f, dur: 0.22, vol: 0.055, type: 'triangle', atk: 0.02 + i * 0.06 }));
  },
  sClick() { this._t({ freq: 880, slide: 1.25, dur: 0.05, vol: 0.04, type: 'square', cut: 4000 }); },
  sBuy() {
    [523, 784, 1046].forEach((f, i) => this._t({ freq: f, dur: 0.14, vol: 0.055, type: 'square', cut: 4200, atk: 0.02 + i * 0.06 }));
  }
};

/* =====================================================================
   §3  4399 激励视频广告（与 001/002 同一套兼容层）
   ===================================================================== */
const Ads = {
  sdk: null, v2: null, _ad: null, _busy: false, remain: -1, loading: false,

  is4399() {
    const h = (location.hostname || '').toLowerCase();
    return /(^|\.)4399\.(com|cn)$/.test(h) || /4399/i.test(location.href);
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
            adPosition: 'beatcube_reward',
            onComplete: r => fin(!!(r && r.data && r.data.isCompleted)),
            onError: () => fin(false),
            onClose: () => { if (!settled) setTimeout(() => fin(false), 700); }
          });
        }
        if (!this._ad) { fin(false); return; }
        this._ad.load(r => {
          if (!r || r.code !== 0) { fin(false); return; }
          this._ad.show({ adPosition: 'beatcube_reward' }, r2 => { if (!r2 || r2.code !== 0) fin(false); });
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
   §4  存档 / 元进度
   ===================================================================== */
const DEFAULT_SAVE = () => ({
  version: 1,
  shards: 0,
  skin: 'pulse',
  owned: { pulse: true },
  muted: false,
  bestPct: [0, 0, 0, 0, 0, 0],
  coins: [0, 0, 0, 0, 0, 0],
  clears: [0, 0, 0, 0, 0, 0],
  practiceClear: [0, 0, 0, 0, 0, 0],
  attempts: 0,
  jumps: 0,
  deaths: 0,
  closeCalls: 0,
  noDeathClears: 0,
  bestEndless: 0,
  endlessMs: {},
  daily: { date: '', best: 0, claimed: [] },
  bestDaily: 0,
  dailyDays: 0,
  ach: {},
  adDay: '',
  adCount: 0,
  tut: false,
  shipTut: false
});

function totalCoins(s) {
  let n = 0;
  for (let i = 0; i < s.coins.length; i++) n += bitCount(s.coins[i] & 7);
  return n;
}
function bitCount(v) { let n = 0; while (v) { n += v & 1; v >>= 1; } return n; }

const Meta = Object.assign(DEFAULT_SAVE(), {
  load() {
    const raw = store(SAVE_KEY);
    const base = DEFAULT_SAVE();
    if (raw && typeof raw === 'object') {
      for (const k in base) {
        if (raw[k] === undefined) continue;
        if (Array.isArray(base[k]) && Array.isArray(raw[k])) {
          for (let i = 0; i < base[k].length; i++) base[k][i] = typeof raw[k][i] === 'number' ? raw[k][i] : base[k][i];
        } else if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && raw[k] && typeof raw[k] === 'object') {
          base[k] = Object.assign(base[k], raw[k]);
        } else {
          base[k] = raw[k];
        }
      }
    }
    Object.assign(this, base);
    this.owned.pulse = true;
    if (!SKIN_MAP[this.skin]) this.skin = 'pulse';
    if (!this.owned[this.skin]) this.owned[this.skin] = true;
    if (!this.daily || typeof this.daily !== 'object') this.daily = { date: '', best: 0, claimed: [] };
    this.daily.best = +this.daily.best || 0;
    if (!Array.isArray(this.daily.claimed)) this.daily.claimed = [];
    if (this.daily.date !== todayStr()) {
      if (this.daily.best > this.bestDaily) this.bestDaily = this.daily.best;
      this.daily = { date: todayStr(), best: 0, claimed: [] };
    }
    if (this.adDay !== todayStr()) { this.adDay = todayStr(); this.adCount = 0; }
  },
  save() {
    store(SAVE_KEY, {
      version: 1, shards: this.shards, skin: this.skin, owned: this.owned, muted: this.muted,
      bestPct: this.bestPct, coins: this.coins, clears: this.clears, practiceClear: this.practiceClear,
      attempts: this.attempts, jumps: this.jumps, deaths: this.deaths, closeCalls: this.closeCalls,
      noDeathClears: this.noDeathClears, bestEndless: this.bestEndless, endlessMs: this.endlessMs,
      daily: this.daily, bestDaily: this.bestDaily, dailyDays: this.dailyDays, ach: this.ach,
      adDay: this.adDay, adCount: this.adCount, tut: this.tut, shipTut: this.shipTut
    });
  },
  grant(n) {
    n = Math.max(0, Math.round(n));
    this.shards += n;
    this.save();
    refreshShardUI();
    return n;
  }
});

function refreshShardUI() {
  const ids = ['titleShards', 'levelsShardVal', 'skinShardVal'];
  ids.forEach(id => { const el = $(id); if (el) el.textContent = Meta.shards; });
}

function levelUnlocked(i) {
  if (i <= 0) return true;
  return !!Meta.clears[i - 1] || !!Meta.practiceClear[i - 1];
}

/* 检查成就是否达成并一次性领奖 */
function checkAch(silent) {
  let got = 0;
  ACHS.forEach(a => {
    if (Meta.ach[a.id]) return;
    if (a.stat(Meta) >= a.target) {
      Meta.ach[a.id] = 1;
      Meta.grant(a.reward);
      got++;
      if (!silent) {
        toast('成就达成 · ' + a.name + '  +' + a.reward + '◆');
        AudioSys.sAchieve();
      }
    }
  });
  if (got) { Meta.save(); renderAchPanel(); }
  return got;
}

/* =====================================================================
   §5  关卡构建：把拍点编译成对象
   ===================================================================== */
function Composer(bpm) {
  this.bpm = bpm;
  this.px = LEVEL_SPEED * 60 / bpm;
  this.objs = [];
  this.coinIdx = 0;
  this.shipZones = [];
  this.endBeat = 0;
  /* 关键：障碍放在反拍，玩家起跳点（障碍前半拍）落在强拍上 */
  this.hz = 0.5;
}
Composer.prototype.X = function (beat) { return beat * this.px; };
Composer.prototype.add = function (o) { this.objs.push(o); return o; };
Composer.prototype.intro = function () { };

Composer.prototype.spike = function (beat) {
  const b = beat + this.hz;
  this.add({ k: 'spike', x: this.X(b), y: GROUND, w: 44, h: 44, beat: b });
};
Composer.prototype.spikes = function (beat, n, gap) {
  gap = gap == null ? 0.5 : gap;
  for (let i = 0; i < n; i++) this.spike(beat + i * gap);
};
Composer.prototype.block = function (beat, wB, hB) {
  wB = wB || 1; hB = hB || 1;
  const w = wB * SIZE, h = hB * SIZE;
  const b = beat + this.hz;
  this.add({ k: 'block', x: this.X(b), y: GROUND - h, w: w, h: h, beat: b });
};
Composer.prototype.saw = function (beat, lift) {
  const b = beat + this.hz;
  this.add({ k: 'saw', x: this.X(b), y: GROUND - 30 - (lift || 0), r: 30, beat: b });
};
Composer.prototype.pad = function (beat) {
  const b = beat + this.hz;
  this.add({ k: 'pad', x: this.X(b), y: GROUND - 12, w: 50, h: 12, beat: b });
};
Composer.prototype.orb = function (beat, height) {
  const b = beat + this.hz;
  this.add({ k: 'orb', x: this.X(b), y: GROUND - height, r: 22, beat: b });
};
Composer.prototype.coin = function (beat, height) {
  const b = beat + this.hz;
  this.add({ k: 'coin', x: this.X(b), y: GROUND - height, r: 26, beat: b, bit: this.coinIdx++ });
};
Composer.prototype.finish = function (beat) { this.endBeat = beat; };

/* 飞船隧道：1 拍缓冲 → 波浪形走廊 → 1 拍缓冲 → 出口门 */
Composer.prototype.ship = function (startBeat, len, coinBeats) {
  const gap = 250;
  const phase = (startBeat * 1.37) % TAU;
  const topAtBeat = b => {
    const p = clamp((b - startBeat) / len, 0, 1);
    const env = clamp(Math.min(p * 3.5, (1 - p) * 3.5), 0, 1);
    const wave = Math.sin(p * Math.PI * 3 + phase) * 55 + Math.sin(p * Math.PI * 7.3 + phase * 1.7) * 16;
    return 212 + wave * env;
  };
  const topAtX = x => topAtBeat(x / this.px);
  const center = topAtBeat(startBeat) + gap / 2;

  this.add({
    k: 'portal', to: 'ship', x: this.X(startBeat) - 20, y: CEIL, w: 40, h: GROUND - CEIL,
    cy: center, beat: startBeat
  });

  const step = 0.5;
  for (let b = startBeat + 1; b < startBeat + len; b += step) {
    const top = topAtBeat(b);
    const bot = top + gap;
    const w = step * this.px + 2;
    const x = this.X(b);
    this.add({ k: 'wall', x: x, y: 0, w: w, h: top, beat: b });
    this.add({ k: 'wall', x: x, y: bot, w: w, h: H - bot, beat: b });
  }

  if (coinBeats) {
    coinBeats.forEach(bb => {
      const b = bb + this.hz;
      const cy = topAtBeat(b) + gap / 2;
      this.add({ k: 'coin', x: this.X(b), y: cy, r: 26, beat: b, bit: this.coinIdx++ });
    });
  }

  this.add({
    k: 'portal', to: 'cube', x: this.X(startBeat + len) - 20, y: CEIL, w: 40, h: GROUND - CEIL,
    cy: topAtBeat(startBeat + len) + gap / 2, beat: startBeat + len
  });

  this.shipZones.push({ sx: this.X(startBeat), ex: this.X(startBeat + len), topAt: topAtX, gap: gap });
};

function buildLevel(idx) {
  const def = LEVELS[idx];
  const o = new Composer(def.bpm);
  def.build(o);
  o.objs.sort((a, b) => a.x - b.x);

  const sections = (def.sections || []).map(s => ({ from: s[0], to: s[1], type: s[2] }));
  const drops = sections.filter(s => s.type === 'drop' || s.type === 'finale').map(s => [s.from, s.to]);

  /* 把障碍组编译成音乐重音：每组的第一个障碍落在拍点上，
     音频调度器会在同一个 16 分音符位置打一记 impact / 军鼓；起跳前半拍给一个 hat。 */
  const accents = {};
  const addAccent = (beat, type) => {
    if (beat == null || beat < 0) return;
    const step = Math.round(beat * 4);
    (accents[step] || (accents[step] = [])).push(type);
  };
  let group = null;
  const flushGroup = () => {
    if (!group) return;
    addAccent(group.beat, group.n >= 3 ? 'impact3' : group.n >= 2 ? 'impact2' : 'impact');
    addAccent(group.beat - 0.5, 'pre');
    group = null;
  };
  for (let i = 0; i < o.objs.length; i++) {
    const obj = o.objs[i];
    if (obj.k === 'spike' || obj.k === 'block' || obj.k === 'saw') {
      if (group && group.k === obj.k && obj.beat - group.lastBeat <= 0.75) {
        group.n++;
        group.lastBeat = obj.beat;
      } else {
        flushGroup();
        group = { k: obj.k, beat: obj.beat, lastBeat: obj.beat, n: 1 };
      }
    } else if (obj.k === 'coin' || obj.k === 'orb' || obj.k === 'pad') {
      flushGroup();
      addAccent(obj.beat, obj.k);
    } else if (obj.k === 'portal') {
      flushGroup();
      addAccent(obj.beat, obj.to === 'ship' ? 'portalIn' : 'portalOut');
    }
  }
  flushGroup();

  const out = {
    idx: idx, def: def, bpm: def.bpm, px: o.px,
    objs: o.objs, shipZones: o.shipZones,
    endBeat: o.endBeat, endX: o.endBeat * o.px,
    speed: LEVEL_SPEED, pal: def.pal,
    sections: sections, drops: drops, accents: accents,
    coins: o.objs.filter(x => x.k === 'coin').length
  };
  return out;
}

function sectionAt(L, beat) {
  if (!L || !L.sections || !L.sections.length) return null;
  const S = L.sections;
  for (let i = 0; i < S.length; i++) {
    if (beat >= S[i].from && beat < S[i].to) return S[i];
  }
  return beat >= S[S.length - 1].to ? S[S.length - 1] : S[0];
}
function sectionTypeAt(L, beat) {
  const s = sectionAt(L, beat);
  return s ? s.type : 'verse';
}

/* =====================================================================
   §6  物理：方块 / 飞船
   （game 与自动测试共用，保证“零随机”和可验证性）
   ===================================================================== */
function makeRunner(level, opts) {
  opts = opts || {};
  return {
    x: 0,
    y: GROUND - SIZE,
    vy: 0,
    mode: 'cube',
    grounded: true,
    speed: level ? level.speed : LEVEL_SPEED,
    portalCd: 0,
    padCd: 0,
    orbCd: 0,
    jumpLock: 0,
    dead: false,
    finished: false,
    coins: {},
    near: {},
    lastGround: true,
    color: opts.color || null
  };
}

function rectHit(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
function pointRectDist(px, py, rx, ry, rw, rh) {
  const nx = clamp(px, rx, rx + rw), ny = clamp(py, ry, ry + rh);
  return Math.hypot(px - nx, py - ny);
}

function stepRunner(R, L, input, dt, ev) {
  if (R.dead || R.finished) return;
  if (R.portalCd > 0) R.portalCd -= dt;
  if (R.padCd > 0) R.padCd -= dt;
  if (R.orbCd > 0) R.orbCd -= dt;
  if (R.jumpLock > 0) R.jumpLock -= dt;

  const prevY = R.y;
  R.x += R.speed * dt;

  if (R.mode === 'cube') {
    if (input.jump && R.grounded && R.jumpLock <= 0) {
      R.vy = -JUMP_V;
      R.grounded = false;
      R.jumpLock = 0.045;
      ev.jump = true;
    }
    R.vy = Math.min(R.vy + GRAV * dt, 2400);
    R.y += R.vy * dt;
    R.grounded = false;

    /* 地面 */
    if (R.y + SIZE >= GROUND && R.vy >= 0) {
      if (!R.lastGround && R.vy > 320) ev.land = true;
      R.y = GROUND - SIZE;
      R.vy = 0;
      R.grounded = true;
    }

    /* 方块 / 墙 */
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 220) break;
      if (o.k !== 'block' && o.k !== 'wall') continue;
      if (!rectHit(R.x, R.y, SIZE, SIZE, o.x, o.y, o.w, o.h)) continue;
      if (prevY + SIZE <= o.y + 12 && R.vy >= 0) {
        if (!R.lastGround) ev.land = true;
        R.y = o.y - SIZE;
        R.vy = 0;
        R.grounded = true;
      } else {
        ev.death = 'block';
        R.dead = true;
        return;
      }
    }

    /* 尖刺 */
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 220) break;
      if (o.k !== 'spike') continue;
      if (rectHit(R.x + 5, R.y + 4, SIZE - 10, SIZE - 8, o.x - 14, GROUND - 36, 28, 36)) {
        ev.death = 'spike'; R.dead = true; return;
      }
    }

    /* 锯片 */
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 260) break;
      if (o.k !== 'saw') continue;
      const d = pointRectDist(o.x, o.y, R.x + 5, R.y + 5, SIZE - 10, SIZE - 10);
      if (d < o.r * 0.72) { ev.death = 'saw'; R.dead = true; return; }
    }

    /* 弹板 */
    if (R.padCd <= 0) {
      for (let i = 0; i < L.objs.length; i++) {
        const o = L.objs[i];
        if (o.x > R.x + 120) break;
        if (o.k !== 'pad') continue;
        if (rectHit(R.x, R.y + SIZE - 12, SIZE, 26, o.x, o.y, o.w, o.h)) {
          R.vy = -PAD_V; R.grounded = false; R.padCd = 0.3;
          ev.pad = true;
          break;
        }
      }
    }

    /* 空中圆环：需要一次新的按下 */
    if (input.jumpQueued && R.orbCd <= 0) {
      for (let i = 0; i < L.objs.length; i++) {
        const o = L.objs[i];
        if (o.x > R.x + 90) break;
        if (o.k !== 'orb') continue;
        const d = pointRectDist(o.x, o.y, R.x, R.y, SIZE, SIZE);
        if (d < o.r + 16) {
          R.vy = -ORB_V; R.grounded = false; R.orbCd = 0.2;
          ev.orb = true;
          input.jumpQueued = false;
          break;
        }
      }
    }
  } else {
    /* 飞船 */
    if (input.jump) R.vy -= SHIP_T * dt;
    else R.vy += SHIP_G * dt;
    R.vy = clamp(R.vy, -SHIP_MAX, SHIP_MAX);
    R.y += R.vy * dt;
    if (R.y < CEIL) { R.y = CEIL; R.vy = 0; }
    if (R.y + SIZE > GROUND) { R.y = GROUND - SIZE; R.vy = 0; }
    R.grounded = false;

    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 220) break;
      if (o.k !== 'block' && o.k !== 'wall') continue;
      if (rectHit(R.x + 3, R.y + 3, SIZE - 6, SIZE - 6, o.x, o.y, o.w, o.h)) {
        ev.death = 'wall'; R.dead = true; return;
      }
    }
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 220) break;
      if (o.k !== 'saw') continue;
      const d = pointRectDist(o.x, o.y, R.x + 5, R.y + 5, SIZE - 10, SIZE - 10);
      if (d < o.r * 0.72) { ev.death = 'saw'; R.dead = true; return; }
    }
  }

  /* 传送门 / 芯片 / 终点 */
  for (let i = 0; i < L.objs.length; i++) {
    const o = L.objs[i];
    if (o.x > R.x + 160) break;
    if (o.k === 'portal' && R.portalCd <= 0 && o.to !== R.mode) {
      if (rectHit(R.x, R.y, SIZE, SIZE, o.x, o.y, o.w, o.h)) {
        R.mode = o.to;
        R.vy = 0;
        R.portalCd = 0.5;
        if (o.to === 'ship') R.y = clamp(o.cy - SIZE / 2, CEIL, GROUND - SIZE);
        ev.portal = o.to;
      }
    }
    if (o.k === 'coin' && !R.coins[o.bit]) {
      if (pointRectDist(o.x, o.y, R.x, R.y, SIZE, SIZE) < o.r + 10) {
        R.coins[o.bit] = true;
        ev.coin = o;
      }
    }
  }

  R.lastGround = R.grounded;
  if (R.x >= L.endX) { R.finished = true; ev.finish = true; }
}

/* =====================================================================
   §7  特效
   ===================================================================== */
const FX = {
  parts: [], rings: [], pops: [], shake: 0, flash: 0,
  maxParts: 320,

  burst(x, y, color, n, spd, size) {
    spd = spd || 260;
    size = size || 4;
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.maxParts) this.parts.shift();
      const a = rand(0, TAU), v = rand(spd * 0.25, spd);
      this.parts.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: rand(0.35, 0.9), max: 0.9, size: rand(size * 0.6, size * 1.4),
        color: color, grav: 900
      });
    }
  },
  trail(x, y, color) {
    if (this.parts.length >= this.maxParts) this.parts.shift();
    this.parts.push({
      x: x, y: y, vx: rand(-60, -20), vy: rand(-30, 30),
      life: rand(0.18, 0.34), max: 0.34, size: rand(2, 5),
      color: color, grav: 0
    });
  },
  ring(x, y, color, r0, r1, w) {
    this.rings.push({ x: x, y: y, r0: r0, r: r0, r1: r1, life: 0.45, max: 0.45, color: color, w: w || 3 });
  },
  pop(x, y, str, color, size) {
    this.pops.push({ x: x, y: y, str: str, color: color, size: size || 18, life: 0.75, max: 0.75, vy: -55 });
  },
  hit(amount, f) {
    this.shake = Math.max(this.shake, amount);
    this.flash = Math.max(this.flash, f == null ? 0.5 : f);
  },
  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= (1 - 1.4 * dt);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) { this.rings.splice(i, 1); continue; }
      r.r = lerp(r.r0, r.r1, 1 - r.life / r.max);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life -= dt;
      if (p.life <= 0) { this.pops.splice(i, 1); continue; }
      p.y += p.vy * dt;
      p.vy *= (1 - 1.2 * dt);
    }
    this.shake = Math.max(0, this.shake - dt * 30);
    this.flash = Math.max(0, this.flash - dt * 2.2);
  },
  clear() { this.parts.length = 0; this.rings.length = 0; this.pops.length = 0; this.shake = 0; this.flash = 0; },
  render(ctx) {
    ctx.save();
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const a = clamp(r.life / r.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.w * a + 0.5;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.font = '900 ' + p.size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.str, p.x, p.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
};

/* =====================================================================
   §8  美术
   ===================================================================== */
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* 老 WebView 不一定有 ctx.ellipse，用 4 段贝塞尔兜底 */
function ellipsePath(ctx, cx, cy, rx, ry) {
  const k = 0.5522847498;
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.bezierCurveTo(cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy);
  ctx.bezierCurveTo(cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry);
  ctx.bezierCurveTo(cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy);
  ctx.bezierCurveTo(cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry);
  ctx.closePath();
}

function pathRound(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const Art = {
  drawCube(ctx, cx, cy, size, skin, rot, alpha) {
    const s = size / SIZE;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot || 0);
    ctx.scale(s, s);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(skin.trail), -64, -64, 128, 128);
    ctx.globalCompositeOperation = 'source-over';

    const h = SIZE / 2;
    /* 深色外描边，保证在亮背景上也能看清 */
    pathRound(ctx, -h - 2.5, -h - 2.5, SIZE + 5, SIZE + 5, 11);
    ctx.fillStyle = 'rgba(2,6,16,.92)'; ctx.fill();
    /* 外框 */
    const g = ctx.createLinearGradient(-h, -h, h, h);
    g.addColorStop(0, skin.body);
    g.addColorStop(.55, skin.body2);
    g.addColorStop(1, skin.body);
    pathRound(ctx, -h, -h, SIZE, SIZE, 9);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2.8; ctx.strokeStyle = skin.trim; ctx.globalAlpha = 0.95;
    ctx.stroke();
    ctx.globalAlpha = alpha == null ? 1 : alpha;

    /* 内屏 */
    pathRound(ctx, -h + 7, -h + 7, SIZE - 14, SIZE - 14, 6);
    ctx.fillStyle = skin.core; ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = C(skin.body, .75); ctx.stroke();

    /* 磁带双轮 */
    const rr = 5.2;
    ctx.strokeStyle = C(skin.body, .95);
    ctx.fillStyle = C(skin.body2, .55);
    ctx.lineWidth = 1.6;
    for (let i = -1; i <= 1; i += 2) {
      ctx.beginPath(); ctx.arc(i * 8, -3, rr, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(i * 8, -3, 1.6, 0, TAU); ctx.fillStyle = skin.trim; ctx.fill();
      ctx.fillStyle = C(skin.body2, .55);
    }
    /* 波形 */
    ctx.strokeStyle = C(skin.trim, .85); ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const x = -13 + i * 2.6;
      const y = 9 + Math.sin(i * 1.7) * 2.4;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    /* 高光 */
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    pathRound(ctx, -h + 4, -h + 4, SIZE - 8, 8, 4);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  },

  drawShip(ctx, x, y, size, skin, tilt, thrust) {
    const s = size / SIZE;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt || 0);
    ctx.scale(s, s);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(skin.trail), -64, -64, 128, 128);
    ctx.globalCompositeOperation = 'source-over';
    if (thrust) {
      ctx.globalCompositeOperation = 'lighter';
      const fl = 24 + Math.sin(performance.now() * 0.03) * 6;
      const fg = ctx.createLinearGradient(-34, 0, -34 - fl, 0);
      fg.addColorStop(0, C(skin.trail, .95));
      fg.addColorStop(1, C(skin.trail, 0));
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-26, -9); ctx.lineTo(-26 - fl, 0); ctx.lineTo(-26, 9); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    /* 机身 */
    const g = ctx.createLinearGradient(-30, -20, 30, 20);
    g.addColorStop(0, skin.body); g.addColorStop(.55, skin.body2); g.addColorStop(1, skin.body);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(6, -18);
    ctx.lineTo(-16, -20);
    ctx.lineTo(-24, -8);
    ctx.lineTo(-30, 0);
    ctx.lineTo(-24, 8);
    ctx.lineTo(-16, 20);
    ctx.lineTo(6, 18);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = skin.trim; ctx.globalAlpha = .85; ctx.stroke(); ctx.globalAlpha = 1;
    /* 座舱 */
    pathRound(ctx, -3, -11, 20, 22, 7);
    ctx.fillStyle = skin.core; ctx.fill();
    ctx.strokeStyle = C(skin.trim, .8); ctx.lineWidth = 1.4; ctx.stroke();
    /* 核心 */
    ctx.fillStyle = C(skin.trail, .95);
    ctx.beginPath(); ctx.arc(7, 0, 4, 0, TAU); ctx.fill();
    /* 机翼 */
    ctx.fillStyle = C(skin.body2, .9);
    ctx.beginPath(); ctx.moveTo(-6, -18); ctx.lineTo(-22, -30); ctx.lineTo(-26, -14); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6, 18); ctx.lineTo(-22, 30); ctx.lineTo(-26, 14); ctx.closePath(); ctx.fill();
    ctx.restore();
  },

  spike(ctx, o, pal, pulse) {
    const x = o.x, y = GROUND;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(pal.accent2, true), x - 52, y - 70, 104, 104);
    ctx.globalCompositeOperation = 'source-over';
    const h = 44, w = 44;
    /* 先描一圈深色底，把尖刺从背景里“抠”出来 */
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 3, y + 2);
    ctx.lineTo(x, y - h - 3);
    ctx.lineTo(x + w / 2 + 3, y + 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(2,6,16,.9)'; ctx.fill();
    const g = ctx.createLinearGradient(x, y, x, y - h);
    g.addColorStop(0, C(pal.accent2, .95));
    g.addColorStop(.5, C(pal.accent2, 1));
    g.addColorStop(1, 'rgba(255,255,255,.98)');
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + w / 2, y);
    ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + 8, y - 3);
    ctx.lineTo(x, y - h + 9);
    ctx.lineTo(x + w / 2 - 8, y - 3);
    ctx.closePath();
    ctx.strokeStyle = C(pal.accent, .75 + pulse * .25); ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  },

  block(ctx, o, pal, pulse) {
    /* 深色外框先压住背景 */
    pathRound(ctx, o.x - 2, o.y - 2, o.w + 4, o.h + 4, 7);
    ctx.fillStyle = 'rgba(2,6,16,.92)'; ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    g.addColorStop(0, C(pal.accent, .30));
    g.addColorStop(.5, 'rgba(8,16,36,.96)');
    g.addColorStop(1, C(pal.accent2, .26));
    pathRound(ctx, o.x + 2, o.y + 2, o.w - 4, o.h - 4, 5);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C(pal.accent, 1); ctx.stroke();
    /* 网格 */
    ctx.save();
    ctx.beginPath(); ctx.rect(o.x + 3, o.y + 3, o.w - 6, o.h - 6); ctx.clip();
    ctx.strokeStyle = C(pal.accent2, .25); ctx.lineWidth = 1;
    for (let x = o.x + SIZE; x < o.x + o.w; x += SIZE) {
      ctx.beginPath(); ctx.moveTo(x, o.y); ctx.lineTo(x, o.y + o.h); ctx.stroke();
    }
    for (let y = o.y + SIZE; y < o.y + o.h; y += SIZE) {
      ctx.beginPath(); ctx.moveTo(o.x, y); ctx.lineTo(o.x + o.w, y); ctx.stroke();
    }
    ctx.restore();
    /* 四角 */
    ctx.strokeStyle = C(pal.accent, .55 + pulse * .25); ctx.lineWidth = 3;
    const c = 10;
    ctx.beginPath(); ctx.moveTo(o.x + 4, o.y + 4 + c); ctx.lineTo(o.x + 4, o.y + 4); ctx.lineTo(o.x + 4 + c, o.y + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.x + o.w - 4 - c, o.y + o.h - 4); ctx.lineTo(o.x + o.w - 4, o.y + o.h - 4); ctx.lineTo(o.x + o.w - 4, o.y + o.h - 4 - c); ctx.stroke();
  },

  wall(ctx, o, pal, pulse) {
    if (o.h <= 0) return;
    ctx.fillStyle = 'rgba(3,8,20,.96)';
    ctx.fillRect(o.x, o.y, o.w + 0.6, o.h);
    /* 隧道内侧亮边：上墙亮下沿，下墙亮上沿 */
    const topWall = o.y === 0;
    const edgeY = topWall ? o.y + o.h - 2 : o.y;
    ctx.fillStyle = C(pal.accent, .07 + pulse * .04);
    ctx.fillRect(o.x, topWall ? edgeY - 14 : edgeY, o.w + 0.6, 14);
    ctx.fillStyle = C(pal.accent, .55 + pulse * .2);
    ctx.fillRect(o.x, edgeY, o.w + 0.6, 2);
    /* 每片之间的竖线 */
    ctx.fillStyle = C(pal.line, .18);
    ctx.fillRect(o.x, o.y, 1, o.h);
  },

  saw(ctx, o, pal, t, pulse) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(t * 7);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(pal.accent2, true), -70, -70, 140, 140);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = C(pal.accent2, .16);
    ctx.strokeStyle = C(pal.accent2, .92);
    ctx.lineWidth = 2.2;
    const teeth = 10, r = o.r;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * TAU;
      const rr = i % 2 === 0 ? r : r * 0.78;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.36, 0, TAU);
    ctx.strokeStyle = C(pal.accent, .85); ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 4 + pulse * 2, 0, TAU);
    ctx.fillStyle = C(pal.accent, .9); ctx.fill();
    ctx.restore();
  },

  pad(ctx, o, pal, pulse) {
    const x = o.x, y = GROUND;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(pal.accent, true), x + o.w / 2 - 52, y - 46, 104, 80);
    ctx.globalCompositeOperation = 'source-over';
    pathRound(ctx, x, y - 12, o.w, 12, 4);
    ctx.fillStyle = C(pal.accent, .26); ctx.fill();
    ctx.strokeStyle = C(pal.accent, .95); ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = C(pal.accent, .8 + pulse * .2); ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const yy = y - 17 - i * 8 - pulse * 5;
      ctx.beginPath();
      ctx.moveTo(x + 12, yy);
      ctx.lineTo(x + o.w / 2, yy - 8);
      ctx.lineTo(x + o.w - 12, yy);
      ctx.stroke();
    }
    ctx.restore();
  },

  orb(ctx, o, pal, pulse) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(pal.accent, true), -58, -58, 116, 116);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = C(pal.accent, .92);
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, 0, o.r + pulse * 2, 0, TAU); ctx.stroke();
    ctx.strokeStyle = C(pal.accent, .38);
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(0, 0, o.r + 7 + pulse * 4, 0, TAU); ctx.stroke();
    ctx.fillStyle = C(pal.accent, .22 + pulse * .18);
    ctx.beginPath(); ctx.arc(0, 0, o.r - 4, 0, TAU); ctx.fill();
    ctx.fillStyle = C(pal.accent, .95);
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
  },

  coin(ctx, o, pal, t) {
    const bob = Math.sin(t * 2.4 + o.x * 0.01) * 3;
    ctx.save();
    ctx.translate(o.x, o.y + bob);
    const sc = 0.85 + Math.abs(Math.sin(t * 2.6 + o.x * 0.02)) * 0.2;
    ctx.scale(sc, 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow('#ffd166', true), -46, -46, 92, 92);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = C('#ffd166', .2);
    ctx.strokeStyle = 'rgba(255,209,102,.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? 17 : 8;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,247,214,.95)';
    ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU); ctx.fill();
    ctx.restore();
  },

  portal(ctx, o, pal, t, pulse) {
    const x = o.x + o.w / 2;
    const col = o.to === 'ship' ? pal.accent2 : pal.accent;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(col, true), x - 90, o.cy - 90, 180, 180);
    ctx.globalCompositeOperation = 'source-over';
    /* 两道光柱 */
    ctx.strokeStyle = C(col, .55);
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 12]);
    ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.moveTo(o.x + 3, CEIL); ctx.lineTo(o.x + 3, GROUND); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.x + o.w - 3, CEIL); ctx.lineTo(o.x + o.w - 3, GROUND); ctx.stroke();
    ctx.setLineDash([]);
    /* 传送环 */
    ctx.strokeStyle = C(col, .95); ctx.lineWidth = 3;
    ellipsePath(ctx, x, o.cy, 22 + pulse * 2, 58 + pulse * 3); ctx.stroke();
    ctx.strokeStyle = C(col, .4); ctx.lineWidth = 1.4;
    ellipsePath(ctx, x, o.cy, 30 + pulse * 3, 70 + pulse * 4); ctx.stroke();
    ctx.fillStyle = C(col, .12);
    ellipsePath(ctx, x, o.cy, 10, 42); ctx.fill();
    ctx.font = '900 11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C(col, .95);
    ctx.fillText(o.to === 'ship' ? '飞船' : '方块', x, o.cy + 92);
    ctx.restore();
  },

  finish(ctx, x, pal, t, pulse) {
    ctx.save();
    ctx.strokeStyle = C(pal.accent, .9);
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -t * 30;
    ctx.beginPath(); ctx.moveTo(x, 100); ctx.lineTo(x, GROUND); ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 14; i++) {
      const y = 112 + i * 34;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,.9)' : 'rgba(10,20,40,.9)';
      ctx.fillRect(x - 9, y, 18, 17);
    }
    ctx.font = '900 13px "Bahnschrift",Consolas,monospace';
    ctx.textAlign = 'center'; ctx.fillStyle = C(pal.accent, .95);
    ctx.fillText('FINISH', x, 98);
    ctx.restore();
  }
};

/* 背景：每关一套确定性星点与漂浮体 */
const Backdrops = [];
function getBackdrop(idx) {
  if (Backdrops[idx]) return Backdrops[idx];
  const rnd = seeded(9127 + idx * 7919);
  const stars = [], shapes = [];
  for (let i = 0; i < 64; i++) {
    stars.push({ x: rnd() * W, y: rnd() * 560, s: rnd() * 2 + 0.8, p: rnd() * TAU, a: rnd() * .5 + .2 });
  }
  for (let i = 0; i < 16; i++) {
    shapes.push({
      x: rnd() * W, y: 80 + rnd() * 460, s: 16 + rnd() * 46,
      rot: rnd() * TAU, sp: (rnd() - .5) * 0.5, a: rnd() * .10 + .04, kind: rnd() < .5 ? 'sq' : 'tri'
    });
  }
  Backdrops[idx] = { stars: stars, shapes: shapes };
  return Backdrops[idx];
}

function drawBackdrop(ctx, pal, camX, beat, t, isMenu) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, pal.bg1);
  g.addColorStop(.55, pal.bg2);
  g.addColorStop(1, pal.bg1);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const bd = getBackdrop(isMenu ? 7 : (G.level ? G.level.idx : 0));
  const pulse = Math.pow(1 - (beat % 1), 2);

  /* 星点 */
  for (let i = 0; i < bd.stars.length; i++) {
    const s = bd.stars[i];
    let x = (s.x - camX * 0.08) % W;
    if (x < 0) x += W;
    const a = s.a * (0.55 + 0.45 * Math.sin(beat * 0.8 + s.p)) * (0.7 + pulse * 0.5);
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
    ctx.fillRect(x, s.y, s.s, s.s);
  }

  /* 远景均衡器天际线（压暗，别和障碍抢视觉） */
  const baseY = 572;
  for (let layer = 0; layer < 2; layer++) {
    const off = (camX * (layer ? 0.22 : 0.12)) % 60;
    const alpha = layer ? 0.075 : 0.05;
    for (let i = -2; i < 24; i++) {
      const x = i * 60 - off;
      const h = 28 + (Math.sin(beat * 0.75 + i * 0.55 + layer * 2.1) * 0.5 + 0.5) * (52 + layer * 32) * (0.65 + pulse * 0.55);
      ctx.fillStyle = C(layer ? pal.accent2 : pal.accent, alpha);
      ctx.fillRect(x, baseY - h, 46, h);
      if (layer === 0) {
        ctx.fillStyle = C(pal.accent, .03);
        ctx.fillRect(x + 6, baseY - h + 6, 34, h - 6);
      }
    }
  }

  /* 赛道暗带：让尖刺 / 方块从背景里跳出来 */
  const haze = ctx.createLinearGradient(0, 500, 0, GROUND);
  haze.addColorStop(0, 'rgba(2,6,18,0)');
  haze.addColorStop(.55, 'rgba(2,6,18,.5)');
  haze.addColorStop(1, 'rgba(2,6,18,.78)');
  ctx.fillStyle = haze; ctx.fillRect(0, 500, W, GROUND - 500);

  /* 漂浮几何体 */
  for (let i = 0; i < bd.shapes.length; i++) {
    const s = bd.shapes[i];
    let x = (s.x - camX * 0.36) % W;
    if (x < -100) x += W + 100;
    ctx.save();
    ctx.translate(x, s.y + Math.sin(beat * 0.7 + i) * 9);
    ctx.rotate(s.rot + beat * s.sp);
    ctx.globalAlpha = s.a * (0.7 + pulse * 0.5);
    ctx.strokeStyle = i % 3 === 0 ? pal.accent2 : pal.accent;
    ctx.lineWidth = 2;
    if (s.kind === 'sq') ctx.strokeRect(-s.s / 2, -s.s / 2, s.s, s.s);
    else {
      ctx.beginPath();
      ctx.moveTo(0, -s.s / 2); ctx.lineTo(s.s / 2, s.s / 2); ctx.lineTo(-s.s / 2, s.s / 2);
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  /* 地平线光带 */
  const hg = ctx.createLinearGradient(0, GROUND - 40, 0, GROUND);
  hg.addColorStop(0, C(pal.accent, 0));
  hg.addColorStop(.7, C(pal.accent, .10 + pulse * .10));
  hg.addColorStop(1, C(pal.accent2, .28 + pulse * .12));
  ctx.fillStyle = hg; ctx.fillRect(0, GROUND - 40, W, 40);

  /* 地面 */
  ctx.fillStyle = pal.ground; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, GROUND, W, H - GROUND); ctx.clip();
  ctx.strokeStyle = C(pal.line, .8); ctx.lineWidth = 1;
  const off = camX % 80;
  for (let x = -off; x < W + 80; x += 80) {
    ctx.beginPath(); ctx.moveTo(x, GROUND); ctx.lineTo(x - 60, H); ctx.stroke();
  }
  for (let y = GROUND + 24; y < H; y += 26) {
    ctx.strokeStyle = C(pal.line, .35);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.restore();
  /* 地面亮线 */
  ctx.fillStyle = C(pal.accent, .7 + pulse * .3);
  ctx.fillRect(0, GROUND - 1, W, 2 + pulse * 2);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glow(pal.accent, true), 0, GROUND - 34, W, 68);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

function drawDrops(ctx, pal, beat, drops, pulse) {
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    if (beat < d[0] || beat > d[1]) continue;
    const k = clamp((beat - d[0]) / 4, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 5; j++) {
      const x = 120 + j * 260 + Math.sin(beat * 0.7 + j) * 40;
      const w = 60 + Math.sin(beat * 1.3 + j * 1.7) * 22;
      const gr = ctx.createLinearGradient(x, 0, x, GROUND);
      gr.addColorStop(0, C(j % 2 ? pal.accent2 : pal.accent, 0.16 * k));
      gr.addColorStop(1, C(j % 2 ? pal.accent2 : pal.accent, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 0); ctx.lineTo(x + w / 2, 0);
      ctx.lineTo(x + w * 1.8, GROUND); ctx.lineTo(x - w * 1.8, GROUND);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = .5 + pulse * .3;
    ctx.strokeStyle = C(pal.accent, .5);
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, W, H);
    ctx.restore();
    break;
  }
}

/* =====================================================================
   §9  游戏状态 / DOM
   ===================================================================== */
const DOM = {};
const PANEL_IDS = ['title', 'levels', 'skins', 'ach', 'howto', 'pause', 'result'];

const G = {
  state: 'menu',            // menu / playing / dead / paused / result
  levelIndex: -1,
  level: null,
  practice: false,
  runner: null,
  attempt: 1,
  runTime: 0,
  beat: 0,
  menuBeat: 0,
  menuCam: 0,
  camX: -PLAYER_X,
  progress: 0,
  maxProgress: 0,
  deathT: 0,
  deathPct: 0,
  deathReason: '',
  coinsGot: 0,
  nearCount: 0,
  checkpoint: null,
  cpTimer: 0,
  endless: null,
  resultKind: 'level',
  rot: 0,
  hintT: 0,
  bannerT: 0,
  jumpHeld: false,
  jumpQueued: 0,
  autoplay: false,
  lastPct: -1,
  lastBestShown: -1,
  pauseStep: 0,
  clearedThisRun: false,
  visBeat: 0,
  kickPulse: 0,
  viewZoom: 1,
  lastSectionFrom: -1,
  sectionType: '',
  startDelay: 0,
  audioPending: null,
  fastForwarding: false,
  jumpSynced: false,
  guideJumped: false,
  guideJumps: 0,
  guideSynced: false,
  guideCoin: false,
  guideHoldT: 0
};

const ENDLESS_MILES = [300, 600, 1000, 1600, 2400];
const ENDLESS_REWARDS = [20, 30, 50, 80, 120];
const DAILY_TIERS = [400, 800, 1200];
const DAILY_REWARDS = [20, 30, 50];

function currentSkin() { return SKIN_MAP[Meta.skin] || SKINS[0]; }

function setInGame(on) {
  if (DOM.stage) DOM.stage.classList.toggle('in-game', !!on);
}
function setPracticeMode(on) {
  if (DOM.stage) DOM.stage.classList.toggle('practice-mode', !!on);
}

function showModal(name) {
  const m = DOM.modal;
  if (!m) return;
  m.classList.remove('hidden');
  m.classList.toggle('title-mode', name === 'title');
  PANEL_IDS.forEach(id => {
    const el = DOM['panel_' + id];
    if (el) el.classList.toggle('cur', id === name);
  });
  if (name === 'title') {
    updateTitleUI();
    ensureMenuMusic();
    if (Meta.attempts > 0) {
      hintOnce('menu', '无尽 · 每日 · 皮肤 · 成就 · 玩法', { el: DOM.titleSubs }, 9000);
    }
  }
  if (name === 'levels') { renderLevelGrid(); refreshShardUI(); ensureMenuMusic(); }
  if (name === 'skins') { renderSkinPanel(); ensureMenuMusic(); }
  if (name === 'ach') { renderAchPanel(); ensureMenuMusic(); }
  if (name === 'howto') { ensureMenuMusic(); }
}
function hideModal() {
  if (DOM.modal) DOM.modal.classList.add('hidden');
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

function bindCoach() {
  if (DOM.coachSkip) DOM.coachSkip.addEventListener('click', function (ev) {
    ev.stopPropagation();
    Coach.finish(true);
  });
  if (DOM.coachOk) DOM.coachOk.addEventListener('click', function (ev) {
    ev.stopPropagation();
    Coach.finish(false);
  });
}

/** 一次性情境提示：已看过 / 主引导进行中则不弹 */
function hintOnce(id, text, target, ms) {
  if (store('beat_hint_' + id)) return;
  if (Guide.on) return;
  if (Coach.cur && Coach.cur.kind === 'main') return;
  Coach.show({
    id, text, target, kind: 'hint', ok: true, skip: false, timeout: ms || 7000,
    onShow: function () { store('beat_hint_' + id, true); }
  });
}

/* ---------- 新手引导（仅主线首局，可跳过） ---------- */
const Guide = {
  on: false,
  step: 0,
  startIfNeeded() {
    if (G.endless || G.practice) { Coach.hide(); return; }
    this.on = !store('beat_guide_done');
    this.step = +(store('beat_guide_step') || 0);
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
      { el: DOM.hud },
      { el: DOM.hud },
      { el: DOM.hud },
      { el: DOM.coinRow }
    ];
    const waits = [
      function () { return !!G.guideJumped; },
      function () { return G.guideHoldT >= 0.4 && G.guideJumps >= 2; },
      function () { return !!G.guideSynced; },
      function () { return !!G.guideCoin; }
    ];
    const texts = [
      '点击屏幕 / 空格跳跃',
      '长按会自动连跳',
      '踩准拍点更带感',
      '每关收集 3 枚芯片'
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
        store('beat_guide_step', self.step);
        if (self.step >= 4) self.finish();
        else self.showStep();
      }
    });
  },
  skipAll() {
    this.on = false;
    store('beat_guide_done', true);
    store('beat_guide_step', 99);
    Meta.tut = true; Meta.save();
    Coach.hide();
    toast('已跳过引导 · 随时在玩法里重看');
  },
  finish() {
    this.on = false;
    store('beat_guide_done', true);
    store('beat_guide_step', 99);
    Meta.tut = true; Meta.save();
    Coach.hide();
    toast('上手完成 · 跟着节拍继续');
  }
};

function toast(msg) {
  if (!DOM.toast) return;
  DOM.toast.textContent = msg;
  DOM.toast.classList.remove('show');
  void DOM.toast.offsetWidth;
  DOM.toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => DOM.toast.classList.remove('show'), 1500);
}

const SECTION_LABELS = {
  intro: '前奏', verse: '主歌', build: '蓄 力 …',
  drop: '副歌 · 大 释 放', break: '间奏', finale: '尾 声 · 全 频'
};
function showSectionTag(type, color) {
  const el = DOM.sectionTag;
  if (!el) return;
  el.textContent = SECTION_LABELS[type] || type;
  el.style.color = color || '#bffaff';
  el.style.borderColor = color ? C(color, .45) : 'rgba(53,240,255,.28)';
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(showSectionTag._t);
  showSectionTag._t = setTimeout(() => el.classList.remove('show'), 1400);
}
function hideSectionTag() {
  if (!DOM.sectionTag) return;
  DOM.sectionTag.classList.remove('show');
}

function ensureMenuMusic() {
  if (!AudioSys.ready || document.hidden) return;
  if (G.state === 'playing' || G.state === 'dead') return;
  if (AudioSys._timer && AudioSys.menu) return;
  AudioSys.setScene('menu');
  AudioSys.intensity = 0;
  AudioSys.startMusic(0);
}

function ensureAudio() {
  AudioSys.init();
  AudioSys.resume();
  AudioSys.setMuted(Meta.muted);
}

/* ---------- 标题 ---------- */
function updateTitleUI() {
  refreshShardUI();
  const clears = Meta.clears.filter(Boolean).length;
  if (DOM.titleClears) DOM.titleClears.textContent = clears;
  if (DOM.titleEndless) DOM.titleEndless.textContent = Math.floor(Meta.bestEndless);
  if (DOM.titleSound) DOM.titleSound.textContent = '音效：' + (Meta.muted ? '关' : '开');
  refreshAdBtn();
}

/* ---------- 关卡选择 ---------- */
function renderLevelGrid() {
  if (!DOM.levelGrid) return;
  const coinSvg = '<svg class="lcCoin" viewBox="0 0 24 24"><path d="M12 2l2.9 6.3L21 9.6l-5 4.5 1.4 6.6L12 17.4 6.6 20.7 8 14.1 3 9.6l6.1-1.3z" fill="currentColor"/></svg>';
  let html = '';
  LEVELS.forEach((d, i) => {
    const unlocked = levelUnlocked(i);
    const best = Meta.clears[i] ? 100 : Math.floor(Meta.bestPct[i] || 0);
    const bits = Meta.coins[i] & 7;
    let coins = '';
    for (let b = 0; b < 3; b++) {
      coins += coinSvg.replace('class="lcCoin"', 'class="lcCoin' + (bits & (1 << b) ? ' got' : '') + '"');
    }
    html += '<div class="levelCard' + (unlocked ? '' : ' locked') + '" data-idx="' + i + '" ' +
      'style="--lc1:' + d.pal.accent + ';--lc2:' + d.pal.accent2 + '">' +
      '<div class="lcTop"><span class="lcNum">' + String(i + 1).padStart(2, '0') + ' / 06</span>' +
      '<span class="lcDiff">' + d.diff + '</span></div>' +
      '<div class="lcName">' + d.name + '</div>' +
      '<div class="lcEn">' + d.en + '</div>' +
      '<div class="lcBar"><i style="width:' + best + '%"></i></div>' +
      '<div class="lcMeta"><span class="lcBest">最佳<b>' + best + '%</b></span>' +
      '<span class="lcCoins">' + coins + '</span></div>' +
      (Meta.clears[i] ? '<svg class="lcClear" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M4 12.5l5 5L20 6.5"/></svg>' : '') +
      (unlocked ? '' : '<div class="lcLock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>先通关上一关</div>') +
      '</div>';
  });
  DOM.levelGrid.innerHTML = html;
  DOM.levelGrid.querySelectorAll('.levelCard').forEach(el => {
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      ensureAudio();
      AudioSys.sClick();
      const i = +el.dataset.idx;
      if (!levelUnlocked(i)) { toast('先通关上一关'); return; }
      startLevel(i);
    });
  });
}

/* ---------- 皮肤 ---------- */
function renderSkinPanel() {
  if (!DOM.skinGrid) return;
  refreshShardUI();
  let html = '';
  SKINS.forEach(s => {
    const owned = !!Meta.owned[s.id];
    const equipped = Meta.skin === s.id;
    const canBuy = Meta.shards >= s.price;
    let btn;
    if (equipped) btn = '<button class="sbtn equip" disabled>已装备</button>';
    else if (owned) btn = '<button class="sbtn equip" data-act="equip" data-id="' + s.id + '">装备</button>';
    else btn = '<button class="sbtn" data-act="buy" data-id="' + s.id + '"' + (canBuy ? '' : ' disabled') + '>' + (canBuy ? '解锁 ' + s.price + ' ◆' : '需要 ' + s.price + ' ◆') + '</button>';
    html += '<div class="skinCard' + (equipped ? ' equipped' : '') + '">' +
      '<canvas width="128" height="128" data-skin="' + s.id + '"></canvas>' +
      '<div class="sn">' + s.name + '</div>' +
      '<div class="sp' + (owned ? ' owned' : '') + '">' + (owned ? '已拥有' : s.price + ' ◆') + '</div>' +
      btn + '</div>';
  });
  DOM.skinGrid.innerHTML = html;
  DOM.skinGrid.querySelectorAll('canvas[data-skin]').forEach(cv => {
    const s = SKIN_MAP[cv.dataset.skin];
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    Art.drawCube(ctx, 64, 66, 78, s, 0.25, 1);
  });
  DOM.skinGrid.querySelectorAll('.sbtn[data-act]').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const s = SKIN_MAP[btn.dataset.id];
      if (btn.dataset.act === 'equip') {
        Meta.skin = s.id; Meta.save();
        AudioSys.sClick();
        renderSkinPanel();
        toast('已装备 · ' + s.name);
      } else if (btn.dataset.act === 'buy') {
        if (Meta.shards < s.price) { toast('碎片不足'); return; }
        Meta.shards -= s.price;
        Meta.owned[s.id] = true;
        Meta.skin = s.id;
        Meta.save();
        AudioSys.sBuy();
        renderSkinPanel();
        checkAch();
        toast('解锁并装备 · ' + s.name);
      }
    });
  });
}

/* ---------- 成就 ---------- */
function renderAchPanel() {
  if (!DOM.achList) return;
  let done = 0;
  let html = '';
  ACHS.forEach(a => {
    const st = a.stat(Meta);
    const ok = !!Meta.ach[a.id];
    if (ok) done++;
    const pct = clamp(st / a.target * 100, 0, 100);
    const prog = a.unit ? Math.min(st, a.target) + ' / ' + a.target + ' ' + a.unit : (ok ? '已完成' : '未完成');
    html += '<div class="achCard' + (ok ? ' done' : '') + '">' +
      '<div class="aico">' + a.icon + '</div>' +
      '<div class="abody"><div class="anm"><span>' + a.name + '</span><span class="arw">+' + a.reward + ' ◆</span></div>' +
      '<div class="ads">' + a.desc + '</div>' +
      '<div class="abar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="afoot"><span>' + prog + '</span><b>' + (ok ? '已领取' : '进行中') + '</b></div></div></div>';
  });
  DOM.achList.innerHTML = html;
  if (DOM.achCount) DOM.achCount.textContent = done + ' / ' + ACHS.length;
}

/* ---------- 广告按钮 ---------- */
function refreshAdBtn() {
  const el = DOM.adBtn;
  if (!el) return;
  if (Meta.adCount >= 3) { el.style.display = 'none'; return; }
  Ads.init();
  if (Ads.sdk === 'none') { el.style.display = 'none'; return; }
  el.style.display = '';
  el.textContent = '看广告 +40 ◆ (' + (3 - Meta.adCount) + ')';
  Ads.canPlay(ok => { if (!ok) el.style.display = 'none'; });
}

/* ---------- HUD ---------- */
function updateHUD() {
  if (!DOM.progFill) return;
  const best = G.levelIndex >= 0 ? Math.floor(Meta.bestPct[G.levelIndex] || 0) : 0;
  if (G.endless) {
    const dist = Math.floor(G.runner.x / 20);
    DOM.progWrap.style.display = 'none';
    DOM.progTxt.style.display = '';
    DOM.progTxt.textContent = '距离 ' + dist + ' m';
    DOM.hudBest.textContent = Math.floor(G.endless.daily ? Meta.daily.best : Meta.bestEndless) + 'm';
    DOM.coinRow.style.display = 'none';
    if (G.lastPct !== dist) { G.lastPct = dist; DOM.attemptVal.textContent = G.attempt; }
    return;
  }
  DOM.progWrap.style.display = '';
  DOM.progTxt.style.display = '';
  DOM.coinRow.style.display = '';
  const pct = G.progress;
  DOM.progFill.style.width = clamp(pct, 0, 100).toFixed(2) + '%';
  DOM.progBest.style.left = clamp(best, 0, 100) + '%';
  const pi = Math.floor(pct);
  if (pi !== G.lastPct) {
    G.lastPct = pi;
    DOM.progTxt.textContent = pi + '%';
    DOM.attemptVal.textContent = G.attempt;
  }
  if (best !== G.lastBestShown) {
    G.lastBestShown = best;
    DOM.hudBest.textContent = best + '%';
  }
  const bits = (G.levelIndex >= 0 ? Meta.coins[G.levelIndex] : 0) | (G.runner ? (G.runner.coins[0] ? 1 : 0) | (G.runner.coins[1] ? 2 : 0) | (G.runner.coins[2] ? 4 : 0) : 0);
  for (let i = 0; i < 3; i++) {
    const el = DOM['coin' + i];
    if (el) el.classList.toggle('got', !!(bits & (1 << i)));
  }
}

/* ---------- 关卡流程 ---------- */
function banner(idx, name, en, bpm) {
  if (!DOM.levelBanner) return;
  DOM.lbNum.textContent = idx >= 0 ? String(idx + 1).padStart(2, '0') + ' / 06' : '∞';
  DOM.lbName.textContent = name;
  DOM.lbBpm.textContent = bpm + ' BPM · ' + (idx >= 0 ? '点击 / 空格 跳跃' : '活得越久，BPM 越快');
  DOM.levelBanner.classList.add('show');
  clearTimeout(banner._t);
  banner._t = setTimeout(() => DOM.levelBanner.classList.remove('show'), 2400);
}

function resetAttemptCommon(L) {
  G.level = L;
  G.runner = makeRunner(L);
  G.runTime = 0;
  G.beat = 0;
  G.progress = 0;
  G.maxProgress = 0;
  G.deathT = 0;
  G.deathPct = 0;
  G.camX = -PLAYER_X;
  G.coinsGot = 0;
  G.nearCount = 0;
  G.checkpoint = null;
  G.cpTimer = 0;
  G.rot = 0;
  G.jumpQueued = 0;
  G.clearedThisRun = false;
  G.lastPct = -1;
  G.lastBestShown = -1;
  G.visBeat = 0;
  G.kickPulse = 0;
  G.viewZoom = 1;
  G.lastSectionFrom = -1;
  G.sectionType = '';
  G.startDelay = 0;
  G.jumpSynced = false;
  G.guideJumped = false;
  G.guideJumps = 0;
  G.guideSynced = false;
  G.guideCoin = false;
  G.guideHoldT = 0;
  AudioSys.kickPulse = 0;
  hideSectionTag();
  L.objs.forEach(o => { if (o.k === 'coin') o.got = false; });
  hideDeath();
}

function startLevel(idx, opts) {
  opts = opts || {};
  const L = buildLevel(idx);
  G.levelIndex = idx;
  G.endless = null;
  G.practice = !!opts.practice;
  G.attempt = 1;
  G.clearedThisRun = false;
  G.resultKind = 'level';
  resetAttemptCommon(L);
  G.state = 'playing';
  Meta.attempts++;
  Meta.save();
  setInGame(true);
  setPracticeMode(G.practice);
  hideModal();
  updateHUD();
  banner(idx, L.def.name, L.def.en, L.bpm);
  Guide.startIfNeeded();
  if (!Guide.on) {
    if (!Meta.tut) showHint('点击屏幕 / <b>空格</b> 跳跃');
    else if (G.practice) toast('练习模式 · 自动检查点');
  }
  ensureAudio();
  AudioSys.intensity = 1;
  G.audioPending = { scene: 'level', step: 0, settle: 0.07 };
  G.startDelay = 0;
  FX.clear();
}

function startEndless(daily) {
  const seed = daily ? hashStr(todayStr()) : ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
  const pal = daily ? PALETTES[3] : PALETTES[1];
  const L = {
    idx: daily ? 9 : 8,
    def: { name: daily ? '每日节拍' : '无尽音浪', en: daily ? 'DAILY BEAT' : 'ENDLESS WAVE', bpm: 120, diff: '∞' },
    bpm: 120, px: 190, objs: [], shipZones: [], endBeat: 0, endX: Infinity,
    speed: 380, pal: pal, drops: [], isEndless: true
  };
  G.levelIndex = -1;
  G.endless = {
    daily: !!daily, seed: seed, rnd: seeded(seed), nextX: 2400, chunk: 0,
    bpm: 120, elapsed: 0, speed: 380, startX: 0
  };
  G.practice = false;
  G.attempt = 1;
  G.resultKind = daily ? 'daily' : 'endless';
  resetAttemptCommon(L);
  G.state = 'playing';
  Meta.attempts++;
  Meta.save();
  setInGame(true);
  setPracticeMode(false);
  hideModal();
  updateHUD();
  banner(-1, daily ? '每日节拍 · ' + todayStr() : '无尽音浪', daily ? 'DAILY BEAT' : 'ENDLESS WAVE', 120);
  toast(daily ? '每日同一份谱面 · 今日最佳 ' + Math.floor(Meta.daily.best) + 'm' : '速度会越来越快，活到最后');
  ensureAudio();
  AudioSys.intensity = 1;
  G.audioPending = { scene: 'endless', step: 0, bpm: 120, settle: 0.07 };
  G.startDelay = 0;
  FX.clear();
  endlessGen();
  hintOnce('endless', '无尽：点击 / 空格跳跃，BPM 会加快', { el: DOM.hud }, 8000);
}

function retryAttempt() {
  if (G.resultKind !== 'level' && G.endless) { startEndless(G.endless.daily); return; }
  const L = G.level;
  if (!L) return;
  const wasPractice = G.practice;
  let cp = G.practice ? G.checkpoint : null;
  G.attempt++;
  G.state = 'playing';
  Meta.attempts++;
  Meta.save();
  G.coinsGot = 0;
  G.deathT = 0;
  G.maxProgress = cp ? Math.max(0, cp.pct) : 0;
  G.progress = cp ? cp.pct : 0;
  G.rot = 0;
  G.jumpQueued = 0;
  G.clearedThisRun = false;
  G.lastPct = -1;
  hideDeath();
  if (cp) {
    G.runner = makeRunner(L);
    G.runner.x = cp.x;
    G.runner.y = cp.y;
    G.runner.mode = cp.mode;
    G.runner.grounded = cp.mode === 'cube';
    G.runner.vy = 0;
    G.beat = cp.beat;
    G.runTime = cp.beat * 60 / L.bpm;
    G.camX = cp.x - PLAYER_X;
    L.objs.forEach(o => { if (o.k === 'coin') o.got = false; });
    G.audioPending = { scene: 'level', step: Math.floor(cp.beat * 4), settle: 0.07 };
    G.startDelay = 0;
    toast('从检查点继续');
  } else {
    resetAttemptCommon(L);
    G.beat = 0;
    G.audioPending = { scene: 'level', step: 0, settle: 0.07 };
    G.startDelay = 0;
  }
  AudioSys.intensity = 1;
  G.practice = wasPractice;
  setPracticeMode(G.practice);
  updateHUD();
  Guide.startIfNeeded();
}

function die(reason) {
  if (G.state !== 'playing') return;
  const R = G.runner;
  hideSectionTag();
  Coach.hide();
  G.state = 'dead';
  G.deathT = G.endless ? 1.15 : 0.7;
  G.deathPct = G.maxProgress;
  G.deathReason = reason || '';
  G.jumpHeld = false;
  AudioSys.stopMusic();
  AudioSys.sDie();
  FX.burst(PLAYER_X + SIZE / 2, R.y + SIZE / 2, currentSkin().trail, 26, 380, 5);
  FX.burst(PLAYER_X + SIZE / 2, R.y + SIZE / 2, '#ffffff', 10, 260, 3);
  FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, currentSkin().trail, 10, 110, 4);
  FX.hit(13, .65);
  if (!G.endless) {
    const idx = G.levelIndex;
    const prevBest = Math.floor(Meta.bestPct[idx] || 0);
    const isNew = !G.practice && G.progress > prevBest + 0.05;
    if (!G.practice && G.progress > prevBest) Meta.bestPct[idx] = G.progress;
    if (!G.practice && G.progress >= 95) Meta.closeCalls++;
    Meta.deaths++;
    Meta.save();
    DOM.deathPct.textContent = Math.floor(G.deathPct) + '%';
    const near = G.deathPct >= 90 || (prevBest > 0 && prevBest - G.deathPct <= 4 && G.deathPct >= 55);
    DOM.deathNote.textContent = G.practice ? '从检查点继续' : (near ? (isNew ? '新纪录 · 差一点！' : '差一点！') : (isNew ? '新纪录！' : '再来一次'));
    DOM.deathTip.innerHTML = G.practice ? '点击 / <b>R</b> 继续' : '点击立即重来 · <b>R</b>';
    DOM.deathMsg.classList.add('show');
    checkAch();
  } else {
    Meta.deaths++;
    Meta.save();
    DOM.deathPct.textContent = Math.floor(R.x / 20) + 'm';
    DOM.deathNote.textContent = G.endless.daily ? '今日挑战结束' : '音浪中断';
    DOM.deathTip.innerHTML = '点击查看结算';
    DOM.deathMsg.classList.add('show');
  }
}

function hideDeath() {
  if (DOM.deathMsg) DOM.deathMsg.classList.remove('show');
}

function handleDeathTap() {
  if (G.state !== 'dead') return;
  if (G.endless) { showEndlessResult(); return; }
  retryAttempt();
}

function showHint(html) {
  if (!DOM.hintBar) return;
  DOM.hintBar.innerHTML = '<span class="hand">👆</span>' + html;
  DOM.hintBar.classList.add('show');
  G.hintT = 9;
  clearTimeout(showHint._t);
  showHint._t = setTimeout(() => DOM.hintBar.classList.remove('show'), 9000);
}
function hideHint() {
  if (DOM.hintBar) DOM.hintBar.classList.remove('show');
  G.hintT = 0;
}

/* ---------- 通关 / 无尽结算 ---------- */
function completeLevel() {
  if (G.state !== 'playing') return;
  hideSectionTag();
  G.state = 'result';
  Coach.hide();
  G.resultKind = 'level';
  G.clearedThisRun = true;
  const idx = G.levelIndex;
  const firstClear = !Meta.clears[idx];
  const wasPractice = G.practice;

  let earned = 0;
  if (wasPractice) {
    Meta.practiceClear[idx] = 1;
    Meta.save();
  } else {
    Meta.bestPct[idx] = 100;
    Meta.clears[idx] = 1;
    if (firstClear) {
      earned = 30 + idx * 10;
      Meta.grant(earned);
    }
    if (G.attempt === 1) { Meta.noDeathClears++; Meta.save(); }
  }
  /* 本局新收集的芯片（正常模式已在拾取时入账，这里只统计展示） */
  const coinBits = Meta.coins[idx] & 7;
  const coinCount = bitCount(coinBits);
  Meta.save();
  AudioSys.stopMusic();
  if (!wasPractice) AudioSys.sClear();
  checkAch();
  hideDeath();

  DOM.resTitle.textContent = wasPractice ? '练习通关' : '通关！';
  DOM.resSub.textContent = wasPractice ? '练习不计入碎片，但下一关已解锁' : (firstClear ? '第一次打通 · 这条音轨属于你了' : '又踩准了一遍 · 试试零失误');
  setResLabels(['进度', '尝试次数', '音浪芯片', '获得碎片']);
  DOM.resPct.textContent = '100%';
  DOM.resAttempts.textContent = G.attempt;
  DOM.resCoins.textContent = coinCount + ' / 3';
  DOM.resShards.textContent = earned;
  DOM.resReward.innerHTML = earned > 0 ? '首通奖励 <b>+' + earned + '</b> ◆' : (wasPractice ? '练习模式不发放碎片' : '本关已领取过首通奖励');
  DOM.resNext.style.display = '';
  DOM.resRetry.textContent = '再来一次';
  if (idx >= LEVELS.length - 1) DOM.resNext.textContent = '无尽音浪';
  else DOM.resNext.textContent = '下一关';
  G.resultKind = 'level';
  showModal('result');
  setInGame(true);
  hintOnce('result', '碎片可解锁皮肤与成就', { el: DOM.resShards }, 8000);
}

function showEndlessResult() {
  if (G.state === 'result') return;
  hideSectionTag();
  G.state = 'result';
  Coach.hide();
  const m = Math.floor(G.runner.x / 20);
  const daily = !!G.endless.daily;
  let earned = 0;
  let hit = 0;
  let best;
  if (daily) {
    Meta.daily.best = Math.max(Meta.daily.best, m);
    Meta.bestDaily = Math.max(Meta.bestDaily, m);
    DAILY_TIERS.forEach((t, i) => {
      if (m >= t && !Meta.daily.claimed.includes(t)) {
        Meta.daily.claimed.push(t);
        earned += DAILY_REWARDS[i];
        hit++;
      }
    });
    best = Math.floor(Meta.daily.best);
  } else {
    Meta.bestEndless = Math.max(Meta.bestEndless, m);
    ENDLESS_MILES.forEach((t, i) => {
      if (m >= t && !Meta.endlessMs[t]) {
        Meta.endlessMs[t] = 1;
        earned += ENDLESS_REWARDS[i];
        hit++;
      }
    });
    best = Math.floor(Meta.bestEndless);
  }
  if (earned) Meta.grant(earned);
  Meta.save();
  checkAch();
  hideDeath();
  AudioSys.stopMusic();

  DOM.resTitle.textContent = daily ? '今日节拍结束' : '音浪结束';
  DOM.resSub.textContent = (daily ? '同一份谱面，明天再来' : '再快一点，就差一点') + ' · 本局 ' + m + ' 米';
  setResLabels(['本局距离', '历史最佳', '达成里程碑', '获得碎片']);
  DOM.resPct.textContent = m + 'm';
  DOM.resAttempts.textContent = best + 'm';
  DOM.resCoins.textContent = hit + ' 个';
  DOM.resShards.textContent = earned;
  DOM.resReward.innerHTML = earned > 0 ? '里程碑奖励 <b>+' + earned + '</b> ◆' : (daily ? '今日奖励已领取，明天刷新' : '下一个里程碑还差一点');
  DOM.resNext.style.display = 'none';
  DOM.resRetry.textContent = daily ? '再挑战一次' : '再来一次';
  showModal('result');
  setInGame(true);
  hintOnce('result', '碎片可解锁皮肤与成就', { el: DOM.resShards }, 8000);
}

function setResLabels(labels) {
  const nodes = document.querySelectorAll('#result .rStat .k');
  labels.forEach((t, i) => { if (nodes[i]) nodes[i].textContent = t; });
}

/* ---------- 暂停 ---------- */
function togglePause(forceResume) {
  if (G.state === 'playing' && !forceResume) {
    G.state = 'paused';
    G.jumpHeld = false;
    G.pauseStep = Math.floor(G.beat * 4);
    AudioSys.stopMusic();
    if (DOM.practiceBtn) DOM.practiceBtn.textContent = G.practice ? '关闭练习模式' : '开启练习模式';
    showModal('pause');
    setInGame(true);
    Coach.hide();
  } else if (G.state === 'paused') {
    G.state = 'playing';
    hideModal();
    if (G.levelIndex >= 0 && G.level) G.audioPending = { scene: 'level', step: G.pauseStep, settle: 0.07 };
    else G.audioPending = { scene: 'endless', step: G.pauseStep, bpm: AudioSys.bpm, settle: 0.07 };
    G.startDelay = 0;
    if (Guide.on) Guide.showStep();
  }
}

/* ---------- 返回菜单 ---------- */
function showTitleScreen() {
  hideSectionTag();
  G.state = 'menu';
  Coach.hide();
  Guide.on = false;
  G.endless = null;
  G.level = null;
  G.runner = null;
  AudioSys.stopMusic();
  hideDeath();
  setInGame(false);
  setPracticeMode(false);
  updateTitleUI();
  showModal('title');
}
function showLevelScreen() {
  hideSectionTag();
  G.state = 'menu';
  Coach.hide();
  Guide.on = false;
  G.endless = null;
  G.level = null;
  G.runner = null;
  AudioSys.stopMusic();
  hideDeath();
  setInGame(false);
  setPracticeMode(false);
  showModal('levels');
}

/* ---------- 无尽生成 ---------- */
function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function endlessGen() {
  const e = G.endless, L = G.level, R = G.runner;
  if (!e || !L || !R) return;
  while (e.nextX < R.x + 3400) {
    e.chunk++;
    if (e.chunk % 9 === 0) { e.nextX += e.speed * 1.3; continue; }
    const t = e.elapsed;
    const tier = t > 120 ? 3 : t > 70 ? 2 : t > 30 ? 1 : 0;
    const gapSec = Math.max(1.15, 2.25 - t * 0.0045);
    const x = e.nextX;
    const r = e.rnd();
    if (r < 0.30) {
      L.objs.push({ k: 'spike', x: x, y: GROUND, w: 44, h: 44, beat: 0 });
    } else if (r < 0.52) {
      L.objs.push({ k: 'spike', x: x, y: GROUND, w: 44, h: 44, beat: 0 });
      L.objs.push({ k: 'spike', x: x + e.speed * 0.11, y: GROUND, w: 44, h: 44, beat: 0 });
    } else if (r < 0.68) {
      L.objs.push({ k: 'block', x: x, y: GROUND - SIZE, w: SIZE, h: SIZE, beat: 0 });
    } else if (r < 0.80 && tier >= 1) {
      L.objs.push({ k: 'saw', x: x, y: GROUND - 30, r: 30, beat: 0 });
    } else if (tier >= 2 && r < 0.93) {
      L.objs.push({ k: 'spike', x: x, y: GROUND, w: 44, h: 44, beat: 0 });
      L.objs.push({ k: 'spike', x: x + e.speed * 0.11, y: GROUND, w: 44, h: 44, beat: 0 });
      L.objs.push({ k: 'spike', x: x + e.speed * 0.22, y: GROUND, w: 44, h: 44, beat: 0 });
    } else {
      L.objs.push({ k: 'block', x: x, y: GROUND - SIZE * 2, w: SIZE * 2, h: SIZE * 2, beat: 0 });
    }
    e.nextX += e.speed * gapSec;
  }
}

/* =====================================================================
   §10  游戏更新
   ===================================================================== */
function nearestHazard(R, L, range) {
  let best = null;
  for (let i = 0; i < L.objs.length; i++) {
    const o = L.objs[i];
    if (o.x > R.x + range) break;
    if (o.x + (o.w || 50) < R.x - 60) continue;
    if (o.k === 'spike' || o.k === 'block' || o.k === 'saw') {
      if (!best || o.x - R.x < best.x - R.x) best = o;
    }
  }
  return best;
}

function maybeCheckpoint(dt) {
  if (!G.practice || G.endless) return;
  const R = G.runner;
  if (R.mode !== 'cube' || !R.grounded) { G.cpTimer = 0; return; }
  G.cpTimer += dt;
  if (G.cpTimer < 3.6) return;
  if (nearestHazard(R, G.level, 340)) return;
  G.cpTimer = 0;
  G.checkpoint = { x: R.x, y: R.y, mode: R.mode, beat: G.beat, pct: G.progress };
  FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, '#5cffb0', 10, 46, 2.5);
  FX.pop(PLAYER_X + SIZE / 2, R.y - 18, '检查点', '#5cffb0', 13);
  AudioSys.sCheckpoint();
}

function updatePlaying(dt) {
  const R = G.runner, L = G.level;
  if (!R || !L) return;

  /* 音频在玩家真正开始的第一帧才排上时间轴：标签页被挂起时不会先跑音乐 */
  if (G.audioPending) {
    const p = G.audioPending;
    G.audioPending = null;
    if (!G.fastForwarding) {
      if (p.scene === 'endless') {
        AudioSys.setScene('endless');
        AudioSys.bpm = p.bpm || 120;
        AudioSys.intensity = 1;
        AudioSys.startMusic(0);
      } else {
        AudioSys.setSong(L);
        AudioSys.startMusic(p.step || 0);
      }
      G.startDelay = p.settle || 0.07;
      return;
    }
  }

  /* 等音频第一个 16 分音符真正排上时间轴再开跑：谱面与鼓点同一拍起步 */
  if (G.startDelay > 0) { G.startDelay -= dt; return; }
  G.runTime += dt;

  /* 视觉拍点以音频时钟为准；音频未跑（自动测试/无手势）时退回物理拍 */
  const audioLive = !G.fastForwarding && !!(AudioSys.ready && AudioSys._timer && AudioSys.ctx && AudioSys.ctx.state === 'running');
  if (audioLive) {
    const ab = AudioSys.beatNow();
    /* 帧率骤停/标签页挂起后，音频可能领先；超过半拍就把音乐追回玩家位置 */
    if (Math.abs(ab - G.beat) > 0.45) {
      AudioSys.restartAt(Math.round(G.beat * 4));
      G.visBeat = G.beat;
    } else {
      G.visBeat = ab;
    }
    if (AudioSys.kickPulse > 0) { G.kickPulse = 1; AudioSys.kickPulse = 0; }
  } else {
    G.visBeat = G.beat;
  }
  G.kickPulse = Math.max(0, G.kickPulse - dt * 7);
  if (G.endless) {
    const e = G.endless;
    e.elapsed += dt;
    const nb = 120 + Math.min(40, Math.floor(e.elapsed / 20) * 4);
    if (nb !== e.bpm) {
      e.bpm = nb;
      L.bpm = nb;
      e.speed = 190 * nb / 60;
      L.speed = e.speed;
      R.speed = e.speed;
      AudioSys.bpm = nb;
      toast('BPM ' + nb + ' · 提速！');
    }
    G.beat += e.bpm / 60 * dt;
    endlessGen();
  } else {
    G.beat += L.bpm / 60 * dt;
  }

  /* 输入 */
  let input;
  if (G.autoplay) {
    input = botInput(R, L);
  } else {
    input = {
      jump: G.jumpHeld,
      jumpQueued: G.jumpQueued > 0
    };
    if (G.jumpQueued > 0) G.jumpQueued = Math.max(0, G.jumpQueued - dt);
  }

  if (G.jumpHeld) G.guideHoldT += dt; else G.guideHoldT = 0;

  const ev = {};
  stepRunner(R, L, input, dt, ev);

  /* 事件 */
  if (ev.jump) {
    const synced = !!G.jumpSynced;
    G.jumpSynced = false;
    G.guideJumped = true;
    G.guideJumps++;
    if (synced) G.guideSynced = true;
    AudioSys.sJump(synced);
    Meta.jumps++;
    FX.burst(PLAYER_X + SIZE / 2, R.y + SIZE, currentSkin().trail, 5, 150, 3);
    if (synced) {
      FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, '#ffd166', 10, 48, 2.2);
      FX.pop(PLAYER_X + SIZE / 2, R.y - 14, '踩点', '#ffd166', 12);
    }
    if (!Meta.tut) { Meta.tut = true; Meta.save(); hideHint(); }
  }
  if (ev.land) {
    AudioSys.sLand();
    FX.burst(PLAYER_X + SIZE / 2, R.y + SIZE, '#ffffff', 5, 120, 2.5);
  }
  if (ev.orb) {
    AudioSys.sOrb();
    FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, currentSkin().trail, 12, 62, 3);
    hintOnce('orb', '空中圆环：再点一次二段跳', { el: DOM.hud }, 6000);
  }
  if (ev.pad) {
    AudioSys.sPad();
    FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE, '#ffd166', 14, 74, 3);
    hintOnce('pad', '弹板：踩上自动高抛', { el: DOM.hud }, 6000);
  }
  if (ev.portal) {
    AudioSys.sPortal();
    FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, ev.portal === 'ship' ? '#5cffb0' : '#35f0ff', 16, 130, 4);
    if (ev.portal === 'ship' && !Meta.shipTut) {
      Meta.shipTut = true; Meta.save();
      showHint('按住上升 · 松开下降');
    }
  }
  if (ev.coin) {
    G.guideCoin = true;
    AudioSys.sCoin();
    FX.burst(PLAYER_X + SIZE / 2, ev.coin.y, '#ffd166', 10, 200, 3);
    FX.pop(PLAYER_X + SIZE / 2, R.y - 10, '+芯片', '#ffd166', 14);
    if (!G.endless && !G.practice && G.levelIndex >= 0) {
      const idx = G.levelIndex;
      const mask = 1 << ev.coin.bit;
      if (!(Meta.coins[idx] & mask)) {
        Meta.coins[idx] |= mask;
        Meta.grant(10);
        toast('音浪芯片 +1 · 碎片 +10');
        checkAch();
      }
      Meta.save();
    }
    updateHUD();
  }
  if (ev.death) { die(ev.death); return; }
  if (ev.finish) { completeLevel(); return; }

  /* 近失 */
  if (!G.endless && !G.practice && R.mode === 'cube') {
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (Math.abs(o.x - R.x) > 30) continue;
      if (R.near[o.beat + ':' + o.k]) continue;
      if (o.k !== 'spike') continue;
      const clearance = (GROUND - (R.y + SIZE)) - 36;
      if (clearance > 2 && clearance < 18) {
        R.near[o.beat + ':' + o.k] = 1;
        G.nearCount++;
        FX.pop(PLAYER_X + SIZE / 2, R.y - 20, '擦过！', '#ffd166', 14);
        AudioSys.sNear();
      }
    }
  }

  /* 进度 / 相机 */
  G.camX = R.x - PLAYER_X;
  if (!G.endless) {
    G.progress = clamp(R.x / L.endX * 100, 0, 100);
    if (G.progress > G.maxProgress) G.maxProgress = G.progress;
  }
  maybeCheckpoint(dt);

  /* 旋转 */
  if (R.mode === 'cube') {
    if (!R.grounded) G.rot += dt * (Math.PI / 0.6);
    else {
      const snap = Math.round(G.rot / (Math.PI / 2)) * (Math.PI / 2);
      G.rot = snap;
    }
  } else {
    G.rot = clamp(R.vy / 900, -0.5, 0.5);
  }

  /* 拖尾 */
  if (Math.random() < 0.85) {
    FX.trail(PLAYER_X + rand(2, 14), R.y + SIZE / 2 + rand(-8, 8), currentSkin().trail);
  }

  /* 歌曲分段：蓄力推近镜头，副歌/尾声大释放 */
  if (!G.endless && L.sections && L.sections.length) {
    const sec = sectionAt(L, G.visBeat);
    if (sec) {
      G.sectionType = sec.type;
      const sp = clamp((G.visBeat - sec.from) / Math.max(1, sec.to - sec.from), 0, 1);
      G.viewZoom = sec.type === 'build' ? 1 + 0.025 * sp : 1;
      if (sec.from !== G.lastSectionFrom) {
        G.lastSectionFrom = sec.from;
        const hot = sec.type === 'drop' || sec.type === 'finale';
        showSectionTag(sec.type, hot ? L.pal.accent2 : L.pal.accent);
        if (sec.type === 'build') {
          FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, L.pal.accent, 16, 120, 2.5);
        }
        if (hot) {
          FX.hit(8, 0.42);
          FX.flash = Math.max(FX.flash, 0.5);
          FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, L.pal.accent2, 24, 520, 6);
          FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, L.pal.accent, 14, 300, 4);
        }
      }
    }
  } else {
    G.viewZoom = 1;
    G.sectionType = '';
  }

  /* 音乐强度（无尽模式用；关卡由 song 分段驱动） */
  if (G.endless) {
    const inten = G.endless.elapsed > 45 ? 2 : 1;
    if (AudioSys.intensity !== inten) {
      AudioSys.intensity = inten;
      if (inten === 2) {
        FX.hit(6, 0.3);
        FX.ring(PLAYER_X + SIZE / 2, R.y + SIZE / 2, '#ffd166', 20, 420, 5);
      }
    }
  }

  updateHUD();
}

function update(dt) {
  if (G.state === 'playing') {
    updatePlaying(dt);
    FX.update(dt);
  } else if (G.state === 'dead') {
    G.deathT -= dt;
    FX.update(dt);
    if (G.deathT <= 0) {
      if (G.endless) showEndlessResult();
      else retryAttempt();
    }
  } else if (G.state === 'menu') {
    G.menuBeat += 112 / 60 * dt;
    G.menuCam += 90 * dt;
    FX.update(dt);
  } else {
    /* paused / result：刻意冻结 */
    FX.update(dt * 0.35);
  }
}

/* =====================================================================
   §11  渲染
   ===================================================================== */
function render(t) {
  const ctx = DOM.ctx;
  if (!ctx) return;
  const isMenu = G.state === 'menu' || !G.level;
  const pal = G.level ? G.level.pal : PALETTES[0];
  const beat = isMenu ? G.menuBeat : (G.visBeat || G.beat);
  const camX = isMenu ? G.menuCam : G.camX;
  const animT = isMenu ? t : G.runTime;
  const pulse = Math.pow(1 - (beat % 1), 2);
  const skin = currentSkin();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (G.state === 'dead' && FX.shake > 0) {
    ctx.translate(rand(-FX.shake, FX.shake), rand(-FX.shake, FX.shake));
  }
  if (!isMenu && (G.state === 'playing' || G.state === 'dead')) {
    const z = (G.viewZoom || 1) * (1 + (G.kickPulse || 0) * 0.003);
    if (z !== 1) {
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);
    }
  }

  drawBackdrop(ctx, pal, camX, beat, t, isMenu);
  if (G.state !== 'menu' && G.level && !isMenu) {
    if (!G.endless && G.level.drops.length) drawDrops(ctx, pal, beat, G.level.drops, pulse);
    if (!G.endless) drawBuildAura(ctx, pal, G.level, beat);
    drawWorld(ctx, pal, beat, animT, camX, pulse, skin);
  } else {
    drawMenuScene(ctx, pal, beat, t, skin);
  }

  FX.render(ctx);
  ctx.restore();
  if (FX.flash > 0) {
    ctx.fillStyle = 'rgba(225,250,255,' + (FX.flash * 0.55).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawBuildAura(ctx, pal, L, beat) {
  if (!L || !L.sections || !L.sections.length) return;
  const sec = sectionAt(L, beat);
  if (!sec) return;
  if (sec.type === 'build') {
    const p = clamp((beat - sec.from) / Math.max(1, sec.to - sec.from), 0, 1);
    const g = ctx.createLinearGradient(0, GROUND, 0, GROUND - 300);
    g.addColorStop(0, C(pal.accent, 0.02 + 0.12 * p));
    g.addColorStop(1, C(pal.accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND - 300, W, 300);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = i % 2 === 0 ? 70 + i * 26 : W - 70 - i * 26;
      const bw = 22 + p * 16;
      const bg = ctx.createLinearGradient(x, GROUND, x, GROUND - 260);
      bg.addColorStop(0, C(pal.accent, 0.035 + 0.10 * p));
      bg.addColorStop(1, C(pal.accent, 0));
      ctx.fillStyle = bg;
      ctx.fillRect(x - bw / 2, GROUND - 260, bw, 260);
    }
    ctx.strokeStyle = C(pal.accent, 0.10 + 0.24 * p);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(PLAYER_X + SIZE / 2, GROUND - 150, 90 + 230 * p, 0, TAU);
    ctx.stroke();
    ctx.restore();
  } else if (sec.type === 'break') {
    ctx.fillStyle = 'rgba(2,6,16,.14)';
    ctx.fillRect(0, 0, W, GROUND);
  }
}

function drawMenuScene(ctx, pal, beat, t, skin) {
  /* 浮动方块 */
  ctx.save();
  ctx.globalAlpha = .9;
  Art.drawCube(ctx, 1010, 430 + Math.sin(beat * 0.9) * 14, 88, skin, beat * 0.5, .95);
  ctx.globalAlpha = .55;
  Art.drawCube(ctx, 200, 300 + Math.sin(beat * 0.7 + 2) * 12, 54, SKINS[(SKINS.indexOf(skin) + 2) % SKINS.length], -beat * 0.4, .7);
  ctx.globalAlpha = .35;
  Art.drawCube(ctx, 790, 230 + Math.sin(beat * 0.6 + 4) * 10, 36, SKINS[(SKINS.indexOf(skin) + 4) % SKINS.length], beat * 0.7, .5);
  ctx.restore();
  /* 地面尖刺剪影 */
  for (let i = 0; i < 6; i++) {
    const x = 470 + i * 120;
    ctx.save();
    ctx.globalAlpha = .22;
    ctx.fillStyle = i % 2 ? pal.accent2 : pal.accent;
    ctx.beginPath();
    ctx.moveTo(x - 22, GROUND); ctx.lineTo(x, GROUND - 44); ctx.lineTo(x + 22, GROUND);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  /* 节拍环 */
  ctx.save();
  ctx.globalAlpha = .18 + Math.pow(1 - (beat % 1), 3) * .15;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(640, 440, 210 + Math.sin(beat * 1.2) * 8, 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawWorld(ctx, pal, beat, t, camX, pulse, skin) {
  const L = G.level, R = G.runner;
  const left = camX - 100, right = camX + W + 100;

  if (!G.endless) {
    const fx = L.endX - camX;
    if (fx > -60 && fx < W + 60) Art.finish(ctx, fx, pal, t, pulse);
  }

  /* 检查点标记 */
  if (G.practice && G.checkpoint) {
    const cx = G.checkpoint.x - camX;
    if (cx > -40 && cx < W + 40) {
      ctx.save();
      ctx.strokeStyle = 'rgba(92,255,176,.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.moveTo(cx, CEIL); ctx.lineTo(cx, GROUND); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(92,255,176,.85)';
      ctx.font = '900 11px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('检查点', cx, GROUND - 14);
      ctx.restore();
    }
  }

  /* 障碍：世界坐标 → 屏幕坐标 */
  ctx.save();
  ctx.translate(-camX, 0);
  for (let i = 0; i < L.objs.length; i++) {
    const o = L.objs[i];
    if (o.x + (o.w || 80) < left) continue;
    if (o.x > right) break;
    switch (o.k) {
      case 'spike': Art.spike(ctx, o, pal, pulse); break;
      case 'block': Art.block(ctx, o, pal, pulse); break;
      case 'wall': Art.wall(ctx, o, pal, pulse); break;
      case 'saw': Art.saw(ctx, o, pal, t, pulse); break;
      case 'pad': Art.pad(ctx, o, pal, pulse); break;
      case 'orb': Art.orb(ctx, o, pal, pulse); break;
      case 'coin':
        if (!R.coins[o.bit]) Art.coin(ctx, o, pal, t);
        break;
      case 'portal': Art.portal(ctx, o, pal, t, pulse); break;
    }
  }
  ctx.restore();

  /* 地面影子 */
  if (G.state !== 'dead' && R) {
    const px = R.x - camX + SIZE / 2;
    const h = clamp(1 - (GROUND - (R.y + SIZE)) / 420, 0.2, 1);
    ctx.save();
    ctx.globalAlpha = 0.25 * h;
    ctx.fillStyle = '#000';
    ellipsePath(ctx, px, GROUND + 2, SIZE * 0.62 * h, 7 * h);
    ctx.fill();
    ctx.restore();
  }

  /* 玩家 */
  if (G.state !== 'dead' && R) {
    const px = PLAYER_X + SIZE / 2;
    const py = R.y + SIZE / 2;
    if (R.mode === 'ship') {
      Art.drawShip(ctx, px, py, SIZE + 10, skin, G.rot, G.jumpHeld);
    } else {
      Art.drawCube(ctx, px, py, SIZE, skin, G.rot, 1);
    }
    /* 无敌? 没有无敌 —— 这就是零随机 */
  }
}

/* =====================================================================
   §12  DOM 初始化 / 界面按钮
   ===================================================================== */
function initDOM() {
  DOM.stage = $('stage');
  DOM.canvas = $('game');
  DOM.ctx = DOM.canvas ? DOM.canvas.getContext('2d') : null;
  DOM.modal = $('modal');
  PANEL_IDS.forEach(id => { DOM['panel_' + id] = $(id); });
  [
    'startBtn', 'endlessBtn', 'dailyBtn', 'skinsBtn', 'achBtn', 'howBtn', 'backLink',
    'adBtn', 'titleSound', 'titleShards', 'titleClears', 'titleEndless',
    'levelGrid', 'levelsClose', 'levelsShardVal', 'skinsClose', 'skinGrid', 'skinShardVal',
    'achClose', 'achList', 'achCount', 'howClose', 'pauseBtn', 'resumeBtn', 'restartBtn',
    'practiceBtn', 'quitBtn', 'resTitle', 'resSub', 'resPct', 'resAttempts', 'resCoins',
    'resShards', 'resReward', 'resNext', 'resRetry', 'resLevels', 'resMenu',
    'deathMsg', 'deathPct', 'deathNote', 'deathTip', 'levelBanner', 'lbNum', 'lbName', 'lbBpm',
    'hintBar', 'toast', 'flash', 'progWrap', 'progFill', 'progBest', 'progTxt',
    'attemptVal', 'hudBest', 'coinRow', 'coin0', 'coin1', 'coin2', 'sectionTag',
    'hud', 'replayGuide', 'coach', 'coachHole', 'coachTip', 'coachText', 'coachSkip', 'coachOk'
  ].forEach(id => { DOM[id] = $(id); });
  DOM.titleSubs = document.querySelector('#title .subBtns');
}

function bindUI() {
  bindCoach();
  function on(id, fn) {
    const el = DOM[id];
    if (!el) return;
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      ensureAudio();
      AudioSys.sClick();
      fn(e);
    });
  }

  on('startBtn', () => showLevelScreen());
  on('endlessBtn', () => startEndless(false));
  on('dailyBtn', () => startEndless(true));
  on('skinsBtn', () => showModal('skins'));
  on('achBtn', () => showModal('ach'));
  on('howBtn', () => showModal('howto'));
  on('levelsClose', () => showTitleScreen());
  on('skinsClose', () => showTitleScreen());
  on('achClose', () => showTitleScreen());
  on('howClose', () => showTitleScreen());
  on('replayGuide', () => {
    store('beat_guide_done', false);
    store('beat_guide_step', 0);
    ['menu', 'orb', 'pad', 'result'].forEach(function (id) {
      store('beat_hint_' + id, false);
    });
    Meta.tut = false;
    Meta.save();
    startLevel(0);
  });
  on('pauseBtn', () => togglePause());
  on('resumeBtn', () => togglePause());
  on('restartBtn', () => { hideModal(); restartRun(); });
  on('practiceBtn', () => togglePracticeAndRestart());
  on('quitBtn', () => showTitleScreen());
  on('resNext', () => {
    if (G.resultKind !== 'level') return;
    if (G.levelIndex >= LEVELS.length - 1) startEndless(false);
    else startLevel(G.levelIndex + 1, { practice: G.practice });
  });
  on('resRetry', () => {
    if (G.resultKind === 'level') startLevel(G.levelIndex, { practice: G.practice });
    else startEndless(G.endless ? G.endless.daily : false);
  });
  on('resLevels', () => showLevelScreen());
  on('resMenu', () => showTitleScreen());

  if (DOM.titleSound) {
    DOM.titleSound.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      ensureAudio();
      Meta.muted = !Meta.muted;
      Meta.save();
      AudioSys.setMuted(Meta.muted);
      if (!Meta.muted) AudioSys.sClick();
      updateTitleUI();
    });
  }

  if (DOM.adBtn) {
    DOM.adBtn.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      ensureAudio();
      if (Meta.adCount >= 3) { toast('今天的广告次数用完了'); refreshAdBtn(); return; }
      AudioSys.sClick();
      toast('广告加载中…');
      Ads.play(ok => {
        if (ok) {
          Meta.adCount++;
          Meta.adDay = todayStr();
          Meta.grant(40);
          AudioSys.sBuy();
          toast('碎片 +40 ◆');
        } else {
          toast('广告暂时不可用');
        }
        refreshAdBtn();
      });
    });
  }
}

function initBackLink() {
  if (!DOM.backLink) return;
  const h = (location.hostname || '').toLowerCase();
  const is4399 = /(^|\.)4399\.(com|cn)$/.test(h) || /4399/i.test(location.href);
  const inFrame = window.top !== window.self;
  DOM.backLink.style.display = (is4399 || inFrame) ? 'none' : 'inline-block';
}

/* =====================================================================
   §13  输入
   ===================================================================== */
function pressJump() {
  if (G.state !== 'playing') return;
  const audioLive = !!(AudioSys.ready && AudioSys._timer && AudioSys.ctx && AudioSys.ctx.state === 'running');
  const beat = audioLive ? AudioSys.beatNow() : G.beat;
  const dist = Math.abs(beat - Math.round(beat)); // 距最近强拍（四分音符）的拍数
  G.jumpSynced = dist < 0.11;                     // ±55ms @120BPM
  G.jumpHeld = true;
  G.jumpQueued = 0.13;
  if (Meta.tut) hideHint();
}
function releaseJump() { G.jumpHeld = false; }

function restartRun() {
  if (!G.level) return;
  if (G.endless) { startEndless(G.endless.daily); return; }
  G.state = 'playing';
  G.attempt++;
  Meta.attempts++;
  Meta.save();
  G.checkpoint = null;
  resetAttemptCommon(G.level);
  setPracticeMode(G.practice);
  setInGame(true);
  hideDeath();
  hideModal();
  G.lastPct = -1;
  AudioSys.intensity = 1;
  G.audioPending = { scene: 'level', step: 0, settle: 0.07 };
  G.startDelay = 0;
  updateHUD();
  Guide.startIfNeeded();
}

function togglePracticeAndRestart() {
  if (!G.level) return;
  if (G.endless) return;
  G.practice = !G.practice;
  G.state = 'playing';
  G.attempt++;
  Meta.attempts++;
  Meta.save();
  G.checkpoint = null;
  resetAttemptCommon(G.level);
  setPracticeMode(G.practice);
  setInGame(true);
  hideDeath();
  hideModal();
  G.lastPct = -1;
  G.audioPending = { scene: 'level', step: 0, settle: 0.07 };
  G.startDelay = 0;
  toast(G.practice ? '练习模式 · 自动检查点' : '已关闭练习模式');
  updateHUD();
  if (G.practice) Coach.hide(); else Guide.startIfNeeded();
}

function bindInput() {
  const stage = DOM.stage;
  if (!stage) return;
  stage.addEventListener('pointerdown', e => {
    ensureAudio();
    if (G.state === 'menu') ensureMenuMusic();
    if (DOM.modal && !DOM.modal.classList.contains('hidden')) return;
    if (e.target.closest('#hud') || e.target.closest('button')) return;
    if (G.state === 'playing') {
      e.preventDefault();
      pressJump();
    } else if (G.state === 'dead') {
      e.preventDefault();
      handleDeathTap();
    }
  }, { passive: false });

  window.addEventListener('pointerup', releaseJump);
  window.addEventListener('pointercancel', releaseJump);
  window.addEventListener('pointerleave', releaseJump);

  window.addEventListener('keydown', e => {
    const k = e.code;
    if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') {
      e.preventDefault();
      ensureAudio();
      if (G.state === 'playing') { pressJump(); }
      else if (G.state === 'dead') { handleDeathTap(); }
      else if (G.state === 'paused') { togglePause(true); }
      return;
    }
    if (k === 'Escape' || k === 'KeyP') {
      e.preventDefault();
      if (G.state === 'playing' || G.state === 'paused') togglePause();
      return;
    }
    if (k === 'KeyR') {
      e.preventDefault();
      if (G.state === 'playing' || G.state === 'dead' || G.state === 'paused') {
        hideModal();
        G.state = 'playing';
        restartRun();
      }
    }
  });

  window.addEventListener('keyup', e => {
    const k = e.code;
    if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') releaseJump();
  });

  /* 页面隐藏 / 切后台 / 关闭：立刻停音乐并挂起 AudioContext。
     否则菜单/关卡音乐会在后台标签里继续响。 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAudioForPage();
    else resumeAudioForPage();
  });
  window.addEventListener('pagehide', stopAudioForPage);
  window.addEventListener('beforeunload', stopAudioForPage);
  window.addEventListener('pageshow', () => resumeAudioForPage());
  window.addEventListener('freeze', stopAudioForPage);
  window.addEventListener('resume', () => resumeAudioForPage());
}

function stopAudioForPage() {
  if (G.state === 'playing') togglePause();
  AudioSys.stopMusic();
  if (AudioSys.ctx && AudioSys.ctx.state === 'running') {
    try { AudioSys.ctx.suspend(); } catch (e) { /* ignore */ }
  }
}

function resumeAudioForPage() {
  if (document.hidden) return;
  if (AudioSys.ctx && AudioSys.ctx.state === 'suspended') {
    try { AudioSys.ctx.resume(); } catch (e) { /* ignore */ }
  }
  if (G.state === 'menu') ensureMenuMusic();
}

/* =====================================================================
   §14  适配 / 主循环 / 启动
   ===================================================================== */
function fitStage() {
  if (!DOM.stage) return;
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  DOM.stage.style.transform = 'scale(' + s + ')';
  DOM.stage.style.marginLeft = (-W / 2) + 'px';
  DOM.stage.style.marginTop = (-H / 2) + 'px';
}

const STEP = 1 / 60;
let _last = 0, _acc = 0;

function loop(now) {
  if (!_last) _last = now;
  let dt = (now - _last) / 1000;
  _last = now;
  if (dt > 0.1) dt = 0.1;
  _acc += dt;
  let guard = 0;
  while (_acc >= STEP && guard++ < 8) {
    update(STEP);
    _acc -= STEP;
  }
  Coach.tick(dt);
  render(now / 1000);
  requestAnimationFrame(loop);
}

/* =====================================================================
   §15  调试 / 自动通关测试
   ===================================================================== */
function botInput(R, L) {
  if (R.mode === 'ship') {
    let target = 340;
    if (L.shipZones) {
      for (let i = 0; i < L.shipZones.length; i++) {
        const z = L.shipZones[i];
        if (R.x + 150 >= z.sx - 80 && R.x <= z.ex + 80) {
          target = z.topAt(R.x + 150) + z.gap / 2;
          break;
        }
      }
    }
    const yc = R.y + SIZE / 2;
    return { jump: yc > target + 6, jumpQueued: false };
  }

  let jump = false, queued = false;
  if (R.grounded) {
    let best = null;
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 340) break;
      if (o.x + (o.w || 60) < R.x - 20) continue;
      if (o.k !== 'spike' && o.k !== 'block' && o.k !== 'saw') continue;
      if (!best || o.x < best.x) best = o;
    }
    if (best) {
      const d = best.x - R.x;
      /* 96px 是实测出来的甜点：再晚会在第一根刺的入口撞上，
         再早会在双刺的第二根下落段撞上。
         两格高的方块入口更高，需要提前到 150px 起跳。 */
      const lead = (best.k === 'block' && best.h >= 88) ? 150 : 96;
      if (d <= lead) jump = true;
    }
  } else {
    for (let i = 0; i < L.objs.length; i++) {
      const o = L.objs[i];
      if (o.x > R.x + 90) break;
      if (o.k !== 'orb') continue;
      if (Math.abs(o.y - (R.y + SIZE / 2)) < 92) queued = true;
    }
  }
  return { jump: jump, jumpQueued: queued };
}

function simulateLevel(idx) {
  const L = buildLevel(idx);
  const R = makeRunner(L);
  const dt = 1 / 120;
  let steps = 0;
  const maxSteps = Math.ceil((L.endX / L.speed) / dt) + 600;
  let ev = {};
  while (!R.finished && !R.dead && steps < maxSteps) {
    const inp = botInput(R, L);
    ev = {};
    stepRunner(R, L, inp, dt, ev);
    steps++;
  }
  return {
    level: idx + 1, name: L.def.name,
    ok: !!R.finished,
    pct: +(clamp(R.x / L.endX * 100, 0, 100).toFixed(1)),
    x: Math.round(R.x), mode: R.mode,
    reason: ev.death || '', beat: +(R.x / L.px).toFixed(1),
    coins: Object.keys(R.coins).length,
    totalCoins: L.objs.filter(o => o.k === 'coin').length
  };
}

function testAllLevels() {
  const out = LEVELS.map((d, i) => simulateLevel(i));
  if (window.console) console.log('[BEAT CUBE] auto test', out);
  return out;
}

window.NeonBeat = {
  G: G, Meta: Meta, LEVELS: LEVELS, AudioSys: AudioSys, Ads: Ads,
  startLevel: startLevel,
  startEndless: startEndless,
  showTitle: showTitleScreen,
  showLevels: showLevelScreen,
  restart: restartRun,
  testLevel: simulateLevel,
  testAll: testAllLevels,
  complete: () => { if (G.state === 'playing') completeLevel(); },
  die: () => { if (G.state === 'playing') die('debug'); },
  jump: pressJump,
  autoplay(on, levelIdx) {
    G.autoplay = !!on;
    if (on) {
      if (G.state === 'menu' || G.state === 'result' || G.state === 'paused') startLevel(levelIdx || 0);
    }
    return G.autoplay;
  },
  tick(frames) {
    const n = Math.max(1, Math.min(600, frames || 1));
    for (let i = 0; i < n; i++) update(1 / 60);
    return {
      state: G.state, beat: +G.beat.toFixed(2), vis: +G.visBeat.toFixed(2),
      step: AudioSys._step, audioBeat: +AudioSys.beatNow().toFixed(2),
      delay: +G.startDelay.toFixed(3)
    };
  },
  fastForward(sec) {
    const n = Math.min(40000, Math.round((sec || 5) * 60));
    let i = 0;
    const prevFF = G.fastForwarding;
    G.fastForwarding = true;
    for (; i < n; i++) {
      if (G.state === 'result' || G.state === 'menu') break;
      update(1 / 60);
    }
    G.fastForwarding = prevFF;
    return {
      steps: i, state: G.state, attempt: G.attempt,
      pct: +(G.progress || 0).toFixed(1), max: +(G.maxProgress || 0).toFixed(1),
      best: G.levelIndex >= 0 ? +(+Meta.bestPct[G.levelIndex] || 0).toFixed(1) : null,
      cleared: G.levelIndex >= 0 ? !!Meta.clears[G.levelIndex] : false,
      dist: G.endless ? Math.floor(G.runner.x / 20) : null
    };
  },
  unlockAll() {
    for (let i = 0; i < LEVELS.length; i++) { Meta.clears[i] = 1; Meta.practiceClear[i] = 1; }
    Meta.save();
    renderLevelGrid();
  },
  addShards(n) { Meta.grant(n || 999); },
  pose(levelIdx, beat, mode) {
    startLevel(levelIdx, {});
    const L = G.level, R = G.runner;
    R.x = beat * L.px;
    G.beat = beat;
    G.camX = R.x - PLAYER_X;
    G.progress = clamp(R.x / L.endX * 100, 0, 100);
    G.maxProgress = G.progress;
    if (mode === 'ship') {
      R.mode = 'ship';
      let cy = 330;
      if (L.shipZones) {
        for (let i = 0; i < L.shipZones.length; i++) {
          const z = L.shipZones[i];
          if (R.x >= z.sx && R.x <= z.ex) { cy = z.topAt(R.x) + z.gap / 2; break; }
        }
      }
      R.y = cy - SIZE / 2; R.vy = 0;
    } else {
      R.mode = 'cube'; R.y = GROUND - SIZE; R.vy = 0; R.grounded = true;
    }
    G.state = 'paused';
    AudioSys.stopMusic();
    hideDeath(); hideHint();
    if (DOM.levelBanner) DOM.levelBanner.classList.remove('show');
    updateHUD();
    render(performance.now() / 1000);
    return { pct: G.progress, mode: R.mode, x: R.x };
  },
  warp(beat, mode) {
    if (!G.level) return 'no level';
    G.runner.x = beat * G.level.px;
    G.beat = beat;
    G.camX = G.runner.x - PLAYER_X;
    G.progress = clamp(G.runner.x / G.level.endX * 100, 0, 100);
    if (mode === 'ship') {
      G.runner.mode = 'ship';
      G.runner.y = 330;
      G.runner.vy = 0;
    } else if (mode === 'cube') {
      G.runner.mode = 'cube';
      G.runner.y = GROUND - SIZE;
      G.runner.vy = 0;
      G.runner.grounded = true;
    }
    updateHUD();
    return { x: G.runner.x, mode: G.runner.mode, pct: G.progress };
  }
};

/* =====================================================================
   启动
   ===================================================================== */
function boot() {
  initDOM();
  Meta.load();
  AudioSys.muted = Meta.muted;
  initBackLink();
  bindUI();
  bindInput();
  fitStage();
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', () => setTimeout(fitStage, 120));
  setInGame(false);
  setPracticeMode(false);
  updateTitleUI();
  showModal('title');
  Ads.init();
  setTimeout(refreshAdBtn, 600);
  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

})();
