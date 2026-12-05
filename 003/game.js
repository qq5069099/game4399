/* =====================================================================
   暴走弹球 · Neon Breaker
   霓虹打砖块 + 肉鸽构筑 + 无尽关卡
   ---------------------------------------------------------------------
   纯前端单机：无 fetch / XHR / WebSocket，无外部素材。
   逻辑分辨率固定 1280×720，页面整体 scale 适配。

   章节：
     §0  基础工具
     §1  数据表（卡牌 / 核心 / 成就 / 每日规则）
     §2  存档
     §3  程序化音频
     §4  粒子 / 光环 / 飘字 / 震屏
     §5  程序化美术
     §6  关卡生成
     §7  DOM 与游戏状态
     §8  流程控制（开局 / 关卡 / 升级选卡 / 结算）
     §9  战斗更新（挡板 / 球 / 砖 / 首领 / 补给 / 激光）
     §10 成就 / 每日 / 面板
     §11 输入
     §12 渲染
     §13 主循环与启动
   ===================================================================== */
'use strict';

/* =====================================================================
   §0  基础工具
   ===================================================================== */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;

const ARENA = { x0: 64, x1: 1216, y0: 96, y1: 712 };
const PADDLE_Y = 662, PADDLE_H = 16;
// 13 列 × 8 行上限：参考经典打砖块网格结构（玩法数据），布局与素材均为本作原创
const GRID_X = 97, GRID_Y = 142, BW = 78, BH = 34, PITCH_X = 84, PITCH_Y = 42;

const $ = function (id) { return document.getElementById(id); };
const clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
const lerp = function (a, b, t) { return a + (b - a) * t; };
const rand = function (a, b) { return a + Math.random() * (b - a); };
const pick = function (arr) { return arr[(Math.random() * arr.length) | 0]; };

function C(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

function fmt(n) {
  return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch (e) { /* 4399 iframe / 隐私模式：静默降级 */ }
  return null;
}

function parseJSON(s, fallback) {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' ? v : fallback;
  } catch (e) { return fallback; }
}

function mulberry32(seed) {
  let a = seed >>> 0;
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
  return h >>> 0;
}

function dateKey() {
  const d = new Date();
  const m = String(d.getMonth() + 1);
  const day = String(d.getDate());
  return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
}

function todayIndex() {
  return hashStr('nb-' + dateKey()) % DAILY_MODS.length;
}

// 预渲染发光贴图：避免 shadowBlur（手机上性能腰斩）
const _glowCache = {};
function glow(hex, soft) {
  const key = hex + (soft ? ':s' : '');
  if (_glowCache[key]) return _glowCache[key];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, C(hex, soft ? 0.32 : 0.95));
  grad.addColorStop(soft ? 0.4 : 0.42, C(hex, soft ? 0.14 : 0.36));
  grad.addColorStop(1, C(hex, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _glowCache[key] = c;
  return c;
}

if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
    return this;
  };
}

/* =====================================================================
   §1  数据表
   ===================================================================== */

/** 本局词条修正（每局重置；卡牌、核心、每日规则叠加到这里） */
function resetMods() {
  return {
    dmg: 0,          // 平伤
    dmgMul: 1,       // 伤害倍率（核心）
    speed: 0,        // 球速加成
    slow: 0,         // 球速减免
    paddle: 0,       // 挡板宽度加成
    pierce: 0,       // 穿透层数
    crit: 0.05,      // 暴击率
    critMul: 2,      // 暴击倍率
    splash: 0,       // 溅射伤害
    shieldCap: 0,    // 护盾上限加成
    scoreMul: 0,     // 得分加成
    dropMul: 0,      // 补给掉落加成
    magnet: false,   // 补给吸附
    extraStart: 0,   // 发球额外球数
    revive: false,   // 每局一次自动复活
    ramp: 0,         // 每次击砖球速成长
    ballR: 0,        // 球半径
    nearSlow: false, // 近底减速
    comboBonus: 0,   // 连击倍率加成
    centerKeep: false, // 中心接球不断连击
    keepCombo: false,  // 普通接球不断连击
    synergy: 0,      // 多球伤害协同
    bossDmg: 0,      // 首领伤害加成
    powerDur: 0,     // 补给时长加成
    stageShield: 0,  // 每关开始回盾
    laser: 0,        // 卡牌激光间隔（秒）
    critShield: false // 暴击充能
  };
}

const RARITY_NAME = { common: '普通', rare: '稀有', epic: '史诗' };
const RARITY_W = { common: 5, rare: 3, epic: 1.2 };

const CARDS = [
  { id: 'dmg1', name: '过载弹芯', glyph: '攻', rarity: 'common', tag: '攻击', desc: '所有球伤害 +1。', apply: function (m) { m.dmg += 1; } },
  { id: 'paddle1', name: '磁轨加宽', glyph: '宽', rarity: 'common', tag: '机动', desc: '挡板宽度 +14%。', apply: function (m) { m.paddle += 0.14; } },
  { id: 'speed1', name: '超频引擎', glyph: '速', rarity: 'common', tag: '攻击', desc: '球速 +7%，所有得分 +10%。', apply: function (m) { m.speed += 0.07; m.scoreMul += 0.10; } },
  { id: 'score1', name: '命中回响', glyph: '分', rarity: 'common', tag: '经济', desc: '所有得分 +15%。', apply: function (m) { m.scoreMul += 0.15; } },
  { id: 'drop1', name: '齿轮润滑', glyph: '落', rarity: 'common', tag: '经济', desc: '补给掉落率 +40%。', apply: function (m) { m.dropMul += 0.4; } },
  { id: 'cool1', name: '低温冷却', glyph: '缓', rarity: 'common', tag: '机动', desc: '球速 -6%，更容易接球。', apply: function (m) { m.slow += 0.06; } },
  { id: 'shield1', name: '护盾电容', glyph: '盾', rarity: 'common', tag: '防御', desc: '护盾上限 +1，并立刻恢复 1 层护盾。', apply: function (m) { m.shieldCap += 1; }, afterPick: function () { G.shield = Math.min(shieldMax(), G.shield + 1); } },
  { id: 'split1', name: '分裂协议', glyph: '裂', rarity: 'rare', unique: true, tag: '特殊', desc: '每次发球额外 +1 颗球。', apply: function (m) { m.extraStart += 1; } },
  { id: 'pierce1', name: '穿透弹头', glyph: '穿', rarity: 'rare', unique: true, tag: '攻击', desc: '球每次接触可额外穿透 1 块砖。', apply: function (m) { m.pierce += 1; } },
  { id: 'crit1', name: '暴击矩阵', glyph: '暴', rarity: 'rare', tag: '攻击', desc: '暴击率 +12%（基础 5%）。', apply: function (m) { m.crit += 0.12; } },
  { id: 'critmul1', name: '暴击增幅', glyph: '爆', rarity: 'rare', unique: true, tag: '攻击', desc: '暴击伤害提升到 3 倍。', apply: function (m) { m.critMul = 3; } },
  { id: 'splash1', name: '溅射核心', glyph: '溅', rarity: 'rare', tag: '攻击', desc: '击碎砖块时，对相邻砖块造成 1 点伤害。', apply: function (m) { m.splash += 1; } },
  { id: 'revive1', name: '应急装甲', glyph: '复', rarity: 'rare', unique: true, tag: '防御', desc: '每局第一次护盾耗尽时，自动恢复 2 层护盾。', apply: function (m) { m.revive = true; } },
  { id: 'combo1', name: '连击共鸣', glyph: '连', rarity: 'rare', tag: '攻击', desc: '每层连击额外提供 +0.04 倍率。', apply: function (m) { m.comboBonus += 0.04; } },
  { id: 'ramp1', name: '弹射加速', glyph: '增', rarity: 'rare', tag: '攻击', desc: '每次击中砖块球速 +1%，接球后重置，最多 +40%。', apply: function (m) { m.ramp += 0.01; } },
  { id: 'magnet1', name: '磁力拾取', glyph: '磁', rarity: 'rare', unique: true, tag: '经济', desc: '补给会缓慢飘向挡板。', apply: function (m) { m.magnet = true; } },
  { id: 'laser1', name: '激光炮塔', glyph: '光', rarity: 'epic', unique: true, tag: '特殊', desc: '挡板每 4 秒自动发射激光，造成 2 点伤害。', apply: function (m) { m.laser = 4; } },
  { id: 'startshield1', name: '相位护盾', glyph: '相', rarity: 'rare', tag: '防御', desc: '每关开始恢复 1 层护盾。', apply: function (m) { m.stageShield += 1; } },
  { id: 'bigball1', name: '巨核球体', glyph: '巨', rarity: 'rare', tag: '攻击', desc: '球半径 +2，球伤害 +1。', apply: function (m) { m.ballR += 2; m.dmg += 1; } },
  { id: 'timeslow1', name: '时间扭曲', glyph: '时', rarity: 'epic', unique: true, tag: '机动', desc: '球接近底部时速度降低 30%。', apply: function (m) { m.nearSlow = true; } },
  { id: 'perfect1', name: '完美主义', glyph: '心', rarity: 'rare', unique: true, tag: '攻击', desc: '用挡板中心接球时，连击不中断。', apply: function (m) { m.centerKeep = true; } },
  { id: 'keepcombo1', name: '精算弹道', glyph: '守', rarity: 'epic', unique: true, tag: '特殊', desc: '正常接球不再中断连击，只有掉球才重置。', apply: function (m) { m.keepCombo = true; } },
  { id: 'synergy1', name: '弹道协同', glyph: '协', rarity: 'epic', tag: '攻击', desc: '场上每颗球为全队提供 +6% 伤害（最多 +36%）。', apply: function (m) { m.synergy += 0.06; } },
  { id: 'bossdmg1', name: '终结者', glyph: '首', rarity: 'epic', tag: '攻击', desc: '对首领伤害 +60%。', apply: function (m) { m.bossDmg += 0.6; } },
  { id: 'powerdur1', name: '绝对零度', glyph: '久', rarity: 'rare', tag: '特殊', desc: '所有补给持续时间 +60%。', apply: function (m) { m.powerDur += 0.6; } },
  { id: 'critshield1', name: '暴击充能', glyph: '充', rarity: 'rare', unique: true, tag: '防御', desc: '每 20 次暴击恢复 1 层护盾。', apply: function (m) { m.critShield = true; } }
];

const CORES = [
  { id: 'standard', name: '标准核心', glyph: '标', color: '#2ef2ff', desc: '均衡开局：3 层护盾', unlock: null, mods: {} },
  { id: 'resonance', name: '谐振核心', glyph: '谐', color: '#4dffb8', desc: '挡板 +18%，球速 -5%', unlock: 'combo15', mods: { paddle: 0.18, slow: 0.05 } },
  { id: 'phase', name: '相位核心', glyph: '相', color: '#b06bff', desc: '球自带 1 层穿透，伤害 -10%', unlock: 'stage10', mods: { pierce: 1, dmgMul: 0.9 } },
  { id: 'overdrive', name: '超载核心', glyph: '超', color: '#ff8a4a', desc: '伤害 +30%，护盾 -1', unlock: 'boss3', mods: { dmgMul: 1.3, shieldCap: -1 } },
  { id: 'aegis', name: '壁垒核心', glyph: '壁', color: '#ffd166', desc: '护盾上限 +1，挡板 -8%', unlock: 'nohitboss', mods: { shieldCap: 1, paddle: -0.08 } }
];

const BOSS_NAMES = ['裂变守卫', '虚空吞噬者', '熔核暴君', '星环裁决者'];

const DAILY_MODS = [
  { id: 'speed', name: '超速球', desc: '球速 +18%，所有得分 +20%。', speed: 0.18, score: 0.20 },
  { id: 'tough', name: '加固砖', desc: '所有砖块 +1 生命，得分 +30%。', hp: 1, score: 0.30 },
  { id: 'narrow', name: '窄板协议', desc: '挡板宽度 -20%，初始护盾 +2。', paddle: -0.20, shield: 2 },
  { id: 'drops', name: '补给雨', desc: '补给掉落率翻倍。', drop: 1.0 },
  { id: 'crit', name: '暴击日', desc: '暴击率 +20%。', crit: 0.20 },
  { id: 'glass', name: '玻璃大炮', desc: '球伤害 -1（最低 1），得分 +60%。', dmg: -1, score: 0.60 },
  { id: 'bossrush', name: '首领狂潮', desc: '首领生命 -30%，每关额外 +1 排砖。', bossHp: -0.30, extraRow: 1 }
];

const ACHS = [
  { id: 'stage4', name: '初次破壁', glyph: '关', desc: '到达第 4 关', goal: 4, cur: function () { return Save.bestStage; } },
  { id: 'stage7', name: '深入区划', glyph: '深', desc: '到达第 7 关', goal: 7, cur: function () { return Save.bestStage; } },
  { id: 'stage10', name: '深空行者', glyph: '行', desc: '到达第 10 关', goal: 10, core: 'phase', cur: function () { return Save.bestStage; } },
  { id: 'stage15', name: '裂隙穿越者', glyph: '越', desc: '到达第 15 关', goal: 15, cur: function () { return Save.bestStage; } },
  { id: 'endless', name: '无尽开拓者', glyph: '∞', desc: '通关第 20 关，进入无尽模式', goal: 21, cur: function () { return Save.bestStage; } },
  { id: 'combo15', name: '连击达人', glyph: '连', desc: '单局达成 15 连击', goal: 15, core: 'resonance', cur: function () { return G.stats.maxCombo; } },
  { id: 'combo30', name: '连击狂人', glyph: '狂', desc: '单局达成 30 连击', goal: 30, cur: function () { return G.stats.maxCombo; } },
  { id: 'balls6', name: '弹幕风暴', glyph: '弹', desc: '同时拥有 6 颗球', goal: 6, cur: function () { return G.stats.maxBalls; } },
  { id: 'boss3', name: '首领克星', glyph: '首', desc: '单局击败 3 个首领', goal: 3, core: 'overdrive', cur: function () { return G.stats.bossKills; } },
  { id: 'score30k', name: '高分协议', glyph: '分', desc: '单局获得 30,000 分', goal: 30000, cur: function () { return Math.max(Save.bestScore, G.score); } },
  { id: 'cards8', name: '构筑大师', glyph: '构', desc: '单局获得 8 张卡牌', goal: 8, cur: function () { return G.stats.cards; } },
  { id: 'nohitboss', name: '完美防守', glyph: '守', desc: '不损失护盾通过一个首领关', goal: 1, core: 'aegis', cur: function () { return G.stats.nohitBoss ? 1 : 0; } },
  { id: 'daily', name: '每日挑战者', glyph: '日', desc: '完成一次每日挑战', goal: 1, cur: function () { return G.stats.dailyDone ? 1 : 0; } },
  { id: 'bricks500', name: '拆解专家', glyph: '拆', desc: '累计摧毁 500 块砖', goal: 500, cur: function () { return Save.totalBricks; } }
];

const POWER_KINDS = {
  split: { color: '#4dffb8', text: '分' },
  wide: { color: '#2ef2ff', text: '宽' },
  laser: { color: '#ff4fd8', text: '光' },
  slow: { color: '#b06bff', text: '缓' },
  shield: { color: '#ffd166', text: '盾' }
};

/* =====================================================================
   §2  存档
   ===================================================================== */
const Save = {
  bestStage: parseInt(store('neonbreaker_bestStage'), 10) || 0,
  bestScore: parseInt(store('neonbreaker_bestScore'), 10) || 0,
  totalBricks: parseInt(store('neonbreaker_totalBricks'), 10) || 0,
  ach: parseJSON(store('neonbreaker_ach'), {}),
  core: store('neonbreaker_core') || 'standard',
  daily: parseJSON(store('neonbreaker_daily'), { date: '', best: 0 }),
  tut: store('neonbreaker_tut') === '1'
};

function persistAch() { store('neonbreaker_ach', JSON.stringify(Save.ach)); }
function persistBest() {
  store('neonbreaker_bestStage', String(Save.bestStage));
  store('neonbreaker_bestScore', String(Save.bestScore));
  store('neonbreaker_totalBricks', String(Save.totalBricks));
}
function persistDaily() { store('neonbreaker_daily', JSON.stringify(Save.daily)); }

function coreOf(id) {
  for (let i = 0; i < CORES.length; i++) if (CORES[i].id === id) return CORES[i];
  return CORES[0];
}
if (!Save.core || coreOf(Save.core).id !== Save.core) Save.core = 'standard';
if (!Save.daily || typeof Save.daily !== 'object') Save.daily = { date: '', best: 0 };

/* =====================================================================
   §3  程序化音频（WebAudio 前瞻调度音序器 + 合成音效）
   ===================================================================== */
const AudioSys = {
  ctx: null,
  master: null,
  musicGain: null,
  sfxGain: null,
  muted: false,
  intensity: 0,
  _next: 0,
  _step: 0,
  _timer: null,
  _last: {},
  _noiseBuf: null,

  init: function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.5;
      this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.master);
      const len = Math.floor(this.ctx.sampleRate * 0.8);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noiseBuf = buf;
      this._next = this.ctx.currentTime + 0.12;
      this._step = 0;
      this._timer = setInterval(function () { AudioSys._schedule(); }, 25);
    } catch (e) {
      this.ctx = null;
    }
  },

  setMuted: function (m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    if (!this.muted) this.init();
  },

  setIntensity: function (n) { this.intensity = n | 0; },

  _mtof: function (m) { return 440 * Math.pow(2, (m - 69) / 12); },

  _tone: function (o) {
    const c = this.ctx;
    if (!c) return;
    const t0 = o.when == null ? c.currentTime : o.when;
    const dur = o.dur || 0.1;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain || 0.1), t0 + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.filter;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(o.dest || this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  },

  _noise: function (o) {
    const c = this.ctx;
    if (!c || !this._noiseBuf) return;
    const t0 = o.when == null ? c.currentTime : o.when;
    const dur = o.dur || 0.08;
    const src = c.createBufferSource();
    src.buffer = this._noiseBuf;
    const f = c.createBiquadFilter();
    f.type = o.highpass ? 'highpass' : 'lowpass';
    f.frequency.value = o.highpass ? 4200 : 1600;
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, o.gain || 0.08), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || this.sfxGain);
    src.start(t0, Math.random() * 0.3);
    src.stop(t0 + dur + 0.02);
  },

  _schedule: function () {
    const c = this.ctx;
    if (!c || this.muted) return;
    const now = c.currentTime;
    if (this._next < now - 0.4) this._next = now + 0.05;
    const stepDur = 60 / 126 / 4;
    while (this._next < now + 0.18) {
      this._playStep(this._step, this._next);
      this._next += stepDur;
      this._step = (this._step + 1) % 64;
    }
  },

  _playStep: function (step, t) {
    if (!this.ctx) return;
    const chords = [
      [50, 53, 57],  // Dm
      [46, 50, 53],  // Bb
      [41, 45, 48],  // F
      [48, 52, 55]   // C
    ];
    const bar = (step / 16) | 0;
    const local = step % 16;
    const ch = chords[bar % 4];
    const inten = this.intensity;

    // Pad：每小节铺底
    if (local === 0) {
      for (let i = 0; i < 3; i++) {
        this._tone({
          freq: this._mtof(ch[i]), dur: 1.75, type: 'triangle',
          gain: 0.055, when: t, dest: this.musicGain, filter: 1600, attack: 0.12
        });
      }
    }

    // Bass
    const bassSteps = inten >= 1 ? [0, 6, 8, 14] : [0, 8];
    if (bassSteps.indexOf(local) >= 0) {
      this._tone({
        freq: this._mtof(ch[0] - 12 + (local === 8 ? 12 : 0)), dur: 0.22,
        type: 'sawtooth', gain: 0.16, when: t, dest: this.musicGain, filter: 380, attack: 0.01
      });
    }

    // Arp
    if (inten >= 1 && local % 2 === 0) {
      const n = ch[(local / 2) % 3] + 12 + (inten >= 2 && local % 4 === 2 ? 12 : 0);
      this._tone({
        freq: this._mtof(n), dur: 0.10, type: 'square',
        gain: 0.038, when: t, dest: this.musicGain, filter: 2600, attack: 0.004
      });
    }

    // Drums
    if (inten >= 1) {
      if (local === 0 || local === 8 || (inten >= 2 && (local === 4 || local === 12))) {
        this._tone({ freq: 130, slideTo: 44, dur: 0.18, type: 'sine', gain: 0.5, when: t, dest: this.musicGain, attack: 0.004 });
      }
      if (local === 4 || local === 12) {
        this._noise({ dur: 0.10, gain: 0.14, when: t, dest: this.musicGain });
      }
      if (local % 2 === 0 || inten >= 2) {
        this._noise({ dur: 0.028, gain: 0.05, highpass: true, when: t, dest: this.musicGain });
      }
    } else if (local % 4 === 2) {
      this._noise({ dur: 0.025, gain: 0.03, highpass: true, when: t, dest: this.musicGain });
    }
  },

  _throttle: function (key, ms) {
    const t = performance.now();
    if (this._last[key] && t - this._last[key] < ms) return false;
    this._last[key] = t;
    return true;
  },

  ui: function () { if (!this.ctx) return; this._tone({ freq: 660, slideTo: 880, dur: 0.07, type: 'sine', gain: 0.10 }); },
  card: function () {
    if (!this.ctx) return;
    this._tone({ freq: 523, dur: 0.08, type: 'triangle', gain: 0.12 });
    this._tone({ freq: 784, dur: 0.12, type: 'triangle', gain: 0.10, when: this.ctx.currentTime + 0.07 });
  },
  ach: function () {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [880, 1175, 1568];
    for (let i = 0; i < 3; i++) this._tone({ freq: notes[i], dur: 0.16, type: 'triangle', gain: 0.10, when: t + i * 0.09 });
  },
  launch: function () {
    if (!this.ctx) return;
    this._tone({ freq: 220, slideTo: 560, dur: 0.13, type: 'sawtooth', gain: 0.10, filter: 2200 });
  },
  paddle: function () {
    if (!this.ctx || !this._throttle('paddle', 40)) return;
    this._tone({ freq: 380, slideTo: 300, dur: 0.06, type: 'triangle', gain: 0.14 });
  },
  hit: function () {
    if (!this.ctx || !this._throttle('hit', 26)) return;
    this._tone({ freq: 620, dur: 0.035, type: 'square', gain: 0.06, filter: 3000 });
  },
  brick: function () {
    if (!this.ctx || !this._throttle('brick', 34)) return;
    this._noise({ dur: 0.07, gain: 0.07 });
    this._tone({ freq: 320, slideTo: 180, dur: 0.08, type: 'triangle', gain: 0.07 });
  },
  crit: function () {
    if (!this.ctx || !this._throttle('crit', 60)) return;
    this._tone({ freq: 900, dur: 0.05, type: 'square', gain: 0.08, filter: 3400 });
    this._tone({ freq: 1300, dur: 0.07, type: 'square', gain: 0.06, filter: 4000, when: this.ctx.currentTime + 0.03 });
  },
  power: function () {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone({ freq: 520, slideTo: 1040, dur: 0.16, type: 'triangle', gain: 0.14, when: t });
    this._tone({ freq: 780, slideTo: 1560, dur: 0.16, type: 'sine', gain: 0.08, when: t + 0.04 });
  },
  shield: function () {
    if (!this.ctx) return;
    this._tone({ freq: 300, slideTo: 120, dur: 0.28, type: 'sawtooth', gain: 0.12, filter: 900 });
    this._noise({ dur: 0.18, gain: 0.08 });
  },
  hurt: function () {
    if (!this.ctx) return;
    this._tone({ freq: 200, slideTo: 55, dur: 0.42, type: 'sawtooth', gain: 0.16, filter: 700 });
  },
  laser: function () {
    if (!this.ctx || !this._throttle('laser', 80)) return;
    this._tone({ freq: 1500, slideTo: 340, dur: 0.12, type: 'sawtooth', gain: 0.08, filter: 2800 });
  },
  boss: function () {
    if (!this.ctx || !this._throttle('boss', 150)) return;
    this._tone({ freq: 90, slideTo: 48, dur: 0.6, type: 'sawtooth', gain: 0.18, filter: 400 });
    this._noise({ dur: 0.5, gain: 0.08 });
  },
  bossDown: function () {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noise({ dur: 0.7, gain: 0.18 });
    this._tone({ freq: 160, slideTo: 40, dur: 0.7, type: 'sawtooth', gain: 0.18, filter: 500 });
    this._tone({ freq: 880, dur: 0.3, type: 'triangle', gain: 0.10, when: t + 0.25 });
  },
  clear: function () {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523, 659, 784, 1046];
    for (let i = 0; i < 4; i++) {
      this._tone({ freq: notes[i], dur: 0.20, type: 'triangle', gain: 0.11, when: t + i * 0.085 });
    }
  },
  over: function () {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [440, 349, 262, 196];
    for (let i = 0; i < 4; i++) {
      this._tone({ freq: notes[i], dur: 0.34, type: 'triangle', gain: 0.11, when: t + i * 0.16 });
    }
    this._noise({ dur: 0.5, gain: 0.06, when: t });
  },
  combo: function (n) {
    if (!this.ctx || !this._throttle('combo', 180)) return;
    this._tone({ freq: 500 + Math.min(n, 30) * 22, dur: 0.06, type: 'square', gain: 0.05, filter: 3200 });
  }
};

/* =====================================================================
   §4  粒子 / 光环 / 飘字 / 震屏
   ===================================================================== */
const FX = {
  parts: [],
  rings: [],
  texts: [],

  spawn: function (x, y, color, n, opt) {
    const o = opt || {};
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 320) break;
      const a = o.angle == null ? Math.random() * Math.PI * 2 : o.angle + rand(-0.7, 0.7);
      const sp = o.speed == null ? rand(40, 210) : rand(o.speed * 0.4, o.speed);
      const life = o.life == null ? rand(0.28, 0.7) : rand(o.life * 0.6, o.life);
      this.parts.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: life, max: life,
        size: rand(1.6, o.size || 4.2),
        color: color,
        drag: o.drag == null ? 2.2 : o.drag,
        grav: o.grav == null ? 40 : o.grav
      });
    }
  },

  ring: function (x, y, color, r0, r1, life, width) {
    this.rings.push({ x: x, y: y, color: color, r0: r0, r1: r1, life: life, max: life, width: width || 2 });
  },

  text: function (x, y, str, color, size, vy) {
    if (this.texts.length > 26) this.texts.shift();
    this.texts.push({ x: x, y: y, str: str, color: color || '#fff', size: size || 18, life: 0.8, max: 0.8, vy: vy == null ? -46 : vy });
  },

  clear: function () { this.parts.length = 0; this.rings.length = 0; this.texts.length = 0; },

  update: function (dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      t.y += t.vy * dt;
    }
  },

  render: function () {
    // 光环
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const k = 1 - r.life / r.max;
      const rad = lerp(r.r0, r.r1, k);
      ctx.globalAlpha = Math.max(0, 1 - k) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 粒子
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      const a = p.life / p.max;
      ctx.globalAlpha = a * 0.9;
      const s = p.size * (1.6 + a);
      const img = glow(p.color);
      ctx.drawImage(img, p.x - s * 2, p.y - s * 2, s * 4, s * 4);
      ctx.globalAlpha = Math.min(1, a * 1.5);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // 飘字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i];
      const a = Math.min(1, t.life / 0.5);
      ctx.globalAlpha = a;
      ctx.font = '900 ' + t.size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x + 1, t.y + 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = a * 0.85;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
};

/* =====================================================================
   §5  程序化美术
   ===================================================================== */
const BRICK_COLORS = ['#ff4fd8', '#ff6bd6', '#c06bff', '#8a7bff', '#5b8bff', '#2ef2ff', '#4dffb8', '#ffe14d'];

/* ---------------------------------------------------------------------
   关卡结构参考（只采用玩法规则与数值结构，不复制竞品关卡原图/素材）：
   · 13 列砖墙 —— Arkanoid 的关卡网格结构
   · 最多 8 行 —— Breakout 经典砖墙行数
   · 20 关主线、5 种布局循环 —— 4399 系打砖块的常见关卡结构
   · 砖块耐久 1–3 —— 竞品数字砖
   · 每关球速 +7% —— 竞品数值（本作在 1280 宽场地加 1.75× 上限）
   · 挡板逐关变窄 —— 竞品 20 关版本
   · 首领每 10 关 —— 进阶竞品的「每 10 关要塞 Boss」频率
   7 种布局（整排 / 棋盘 / 金字塔 / 立柱 / 菱形 / 双柱回廊 / 斜向阶梯）均为本作原创绘制。
   --------------------------------------------------------------------- */
const LEVEL_PLAN = [
  { l: 0, r: 5 }, { l: 1, r: 5 }, { l: 2, r: 6 }, { l: 3, r: 6 }, { l: 4, r: 6 },
  { l: 5, r: 6 }, { l: 6, r: 7 }, { l: 0, r: 7 }, { l: 1, r: 7 }, { l: 2, r: 7 },
  { l: 3, r: 8 }, { l: 4, r: 8 }, { l: 5, r: 8 }, { l: 6, r: 8 }, { l: 0, r: 8 },
  { l: 1, r: 8 }, { l: 2, r: 8 }, { l: 3, r: 8 }, { l: 4, r: 8 }, { l: 5, r: 8 }
];

// 参考 Breakout 四色分行计分（黄 1 / 绿 3 / 橙 5 / 红 7），本作 ×10 便于计分展示
const ROW_SCORES = [70, 70, 50, 50, 30, 30, 10, 10];
const BAND_COLORS = ['#ff5d6c', '#ff5d6c', '#ff9a4d', '#ff9a4d', '#4dffb8', '#4dffb8', '#ffe14d', '#ffe14d'];

const Art = {
  background: function () {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b0626');
    g.addColorStop(0.5, '#070418');
    g.addColorStop(1, '#03020c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.drawImage(glow('#6b2eff', true), -140, -220, 820, 820);
    ctx.drawImage(glow('#ff2ea0', true), 720, -260, 860, 860);
    ctx.globalAlpha = 0.09;
    ctx.drawImage(glow('#2ef2ff', true), 360, 420, 700, 700);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 星点
    for (let i = 0; i < STARS.length; i++) {
      const s = STARS[i];
      const tw = 0.45 + 0.55 * Math.sin(G.time * s.sp + s.ph);
      ctx.globalAlpha = 0.18 + tw * 0.55;
      ctx.fillStyle = s.warm ? '#ffd9f4' : '#cfe6ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    // 地面网格
    ctx.strokeStyle = 'rgba(140,90,255,.10)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      const y = 610 + i * 12;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(46,242,255,.05)';
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(640 + i * 90, 610);
      ctx.lineTo(640 + i * 220, 720);
      ctx.stroke();
    }
  },

  arena: function () {
    // 侧墙 / 顶墙
    const grad = ctx.createLinearGradient(ARENA.x0, 0, ARENA.x1, 0);
    grad.addColorStop(0, 'rgba(255,79,216,.55)');
    grad.addColorStop(0.5, 'rgba(46,242,255,.55)');
    grad.addColorStop(1, 'rgba(255,79,216,.55)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ARENA.x0, ARENA.y0);
    ctx.lineTo(ARENA.x1, ARENA.y0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(170,120,255,.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ARENA.x0, ARENA.y0);
    ctx.lineTo(ARENA.x0, ARENA.y1);
    ctx.moveTo(ARENA.x1, ARENA.y0);
    ctx.lineTo(ARENA.x1, ARENA.y1);
    ctx.stroke();

    // 底部危险线
    ctx.setLineDash([14, 12]);
    ctx.strokeStyle = 'rgba(255,79,216,.22)';
    ctx.beginPath();
    ctx.moveTo(ARENA.x0, 706);
    ctx.lineTo(ARENA.x1, 706);
    ctx.stroke();
    ctx.setLineDash([]);

    // 四角
    const cap = 26;
    ctx.strokeStyle = 'rgba(46,242,255,.7)';
    ctx.lineWidth = 3;
    const corners = [
      [ARENA.x0 - 8, ARENA.y0 - 6, 1, 1],
      [ARENA.x1 + 8, ARENA.y0 - 6, -1, 1],
      [ARENA.x0 - 8, ARENA.y1 + 2, 1, -1],
      [ARENA.x1 + 8, ARENA.y1 + 2, -1, -1]
    ];
    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      ctx.beginPath();
      ctx.moveTo(c[0], c[1] + cap * c[3]);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(c[0] + cap * c[2], c[1]);
      ctx.stroke();
    }
  },

  brick: function (b) {
    if (b.dead && b.deadT <= 0) return;
    let alpha = 1;
    let sc = 1;
    if (b.dead) {
      alpha = Math.max(0, b.deadT / 0.16);
      sc = 1 + (1 - alpha) * 0.3;
    }
    const x = b.x, y = b.y, w = b.w, h = b.h;
    const cx = x + w / 2, cy = y + h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    ctx.globalAlpha = alpha;

    if (!b.dead && (b.hitFlash > 0 || b.type === 'bomb')) {
      ctx.globalCompositeOperation = 'lighter';
      const g = b.hitFlash > 0 ? b.hitFlash : 0.28 + 0.16 * Math.sin(G.time * 4 + b.phase);
      ctx.globalAlpha = alpha * 0.42 * Math.max(0.2, g);
      ctx.drawImage(glow(b.color), cx - 54, cy - 54, 108, 108);
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.fillStyle = 'rgba(7,5,22,.78)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C(b.color, b.type === 'tough' ? 0.36 : 0.22);
    ctx.fillRect(x, y, w, h);

    // 扫描线质感
    ctx.fillStyle = C(b.color, 0.06);
    for (let sy = y + 4; sy < y + h - 2; sy += 5) ctx.fillRect(x + 2, sy, w - 4, 1);

    ctx.strokeStyle = C(b.color, 0.9);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);

    ctx.fillStyle = C(b.color, 0.42);
    ctx.fillRect(x + 2, y + 2, w - 4, 2);
    ctx.strokeStyle = C(b.color, 0.14);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 5.5, y + 5.5, w - 11, h - 11);

    if (b.type === 'tough') {
      ctx.fillStyle = C('#ffd166', 0.85);
      for (let i = 0; i < 2; i++) {
        const px = x + 10 + i * 8;
        const py = y + h - 8;
        ctx.beginPath();
        ctx.moveTo(px, py - 3);
        ctx.lineTo(px + 3, py);
        ctx.lineTo(px, py + 3);
        ctx.lineTo(px - 3, py);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (b.type === 'bomb') {
      const pulse = 0.6 + 0.4 * Math.sin(G.time * 6 + b.phase);
      ctx.globalAlpha = alpha * pulse;
      ctx.fillStyle = '#ff8a4a';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha;
    }

    if (!b.dead && b.hp > 0 && b.hp < b.maxHp) {
      ctx.strokeStyle = 'rgba(10,6,26,.75)';
      ctx.lineWidth = 2;
      const crack = 1 - b.hp / b.maxHp;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 6);
      ctx.lineTo(x + 22 + crack * 8, y + 15);
      ctx.lineTo(x + 18, y + 25);
      if (crack > 0.34) {
        ctx.moveTo(x + w - 14, y + h - 6);
        ctx.lineTo(x + w - 26, y + h - 16);
        ctx.lineTo(x + w - 22, y + h - 26);
      }
      ctx.stroke();
    }

    if (b.hitFlash > 0) {
      ctx.globalAlpha = alpha * b.hitFlash * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, w, h);
    }

    ctx.restore();
  },

  ball: function (b, color) {
    const c = color || '#2ef2ff';
    // 拖尾
    for (let i = 0; i < b.trail.length; i++) {
      const t = b.trail[i];
      const a = (i + 1) / b.trail.length;
      ctx.globalAlpha = a * 0.26;
      const s = b.r * (0.8 + a * 1.1);
      ctx.drawImage(glow(c, true), t.x - s * 2, t.y - s * 2, s * 4, s * 4);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow(c), b.x - b.r * 4, b.y - b.r * 4, b.r * 8, b.r * 8);
    ctx.globalCompositeOperation = 'source-over';

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C(c, 0.9);
    ctx.beginPath();
    ctx.arc(b.x + b.r * 0.14, b.y + b.r * 0.14, b.r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.24, b.y - b.r * 0.24, b.r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  },

  paddle: function () {
    const w = G.paddle.w;
    const x = G.paddle.x - w / 2;
    const y = PADDLE_Y - PADDLE_H / 2;
    const core = coreOf(G.core);
    const col = core.color;
    const glowAmt = 0.5 + (G.power.wide > 0 ? 0.4 : 0);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = glowAmt;
    ctx.drawImage(glow(col), x - 40, y - 44, w + 80, 92);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const g = ctx.createLinearGradient(0, y, 0, y + PADDLE_H);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, C(col, 0.95));
    g.addColorStop(0.6, C(col, 0.62));
    g.addColorStop(1, C(col, 0.22));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y, w, PADDLE_H, 8);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 中心线圈
    ctx.strokeStyle = C(col, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(G.paddle.x, PADDLE_Y, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(G.paddle.x, PADDLE_Y, 2, 0, Math.PI * 2);
    ctx.fill();

    // 两侧端帽
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect(x + 3, y + 5, 3, PADDLE_H - 10);
    ctx.fillRect(x + w - 6, y + 5, 3, PADDLE_H - 10);

    // 护盾光环
    if (G.shield > 0 && G.mode === 'play') {
      ctx.globalAlpha = 0.1 + 0.05 * Math.sin(G.time * 3);
      ctx.strokeStyle = '#4dffb8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(G.paddle.x, PADDLE_Y + 2, w * 0.58, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 待发球预览
    if (G.serve && G.mode === 'play') {
      const r = 9 + G.mods.ballR;
      const bx = G.paddle.x, by = PADDLE_Y - 26;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(G.time * 5);
      ctx.drawImage(glow('#ffffff', true), bx - 34, by - 34, 68, 68);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C(col, 0.85);
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  powerup: function (p) {
    const info = POWER_KINDS[p.kind];
    const bob = Math.sin(G.time * 6 + p.phase) * 3;
    const y = p.y + bob;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glow(info.color), p.x - 34, y - 34, 68, 68);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.fillStyle = 'rgba(8,6,24,.88)';
    ctx.beginPath();
    ctx.roundRect(p.x - 20, y - 14, 40, 28, 9);
    ctx.fill();
    ctx.strokeStyle = C(info.color, 0.95);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = info.color;
    ctx.font = '900 15px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.text, p.x, y + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  },

  laser: function (l) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, l.life / l.max);
    ctx.strokeStyle = C(l.color, 0.22);
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y0);
    ctx.lineTo(l.x, l.y1);
    ctx.stroke();
    ctx.strokeStyle = C(l.color, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y0);
    ctx.lineTo(l.x, l.y1);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(l.x, l.y1, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  boss: function (b) {
    const x = b.x - b.w / 2;
    const y = b.y;
    const k = b.hp / b.maxHp;

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.4 + (b.hitFlash > 0 ? 0.35 : 0.08 * Math.sin(G.time * 3));
    ctx.drawImage(glow('#ff4fd8', true), x - 70, y - 80, b.w + 140, b.h + 160);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 旋转外环
    ctx.save();
    ctx.translate(b.x, y + b.h / 2);
    ctx.rotate(G.time * 0.55);
    ctx.strokeStyle = 'rgba(46,242,255,.26)';
    ctx.lineWidth = 2;
    ctx.setLineDash([24, 18]);
    ctx.beginPath();
    ctx.arc(0, 0, b.w * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,79,216,.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, b.w * 0.7, 0.35, Math.PI * 1.2);
    ctx.stroke();
    ctx.restore();

    // 侧翼炮舱
    for (let s = -1; s <= 1; s += 2) {
      const px = b.x + s * (b.w / 2 + 3);
      const py = y + b.h / 2 - 20;
      ctx.fillStyle = 'rgba(28,12,52,.98)';
      ctx.beginPath();
      ctx.roundRect(px - 17, py, 34, 40, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,79,216,.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ff8a4a';
      ctx.beginPath();
      ctx.arc(px, py + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,138,74,.35)';
      ctx.fillRect(px - 2, py + 30, 4, 7);
    }

    const g = ctx.createLinearGradient(0, y, 0, y + b.h);
    g.addColorStop(0, 'rgba(70,26,92,.98)');
    g.addColorStop(0.5, 'rgba(34,14,58,.98)');
    g.addColorStop(1, 'rgba(16,6,30,.98)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y, b.w, b.h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,79,216,.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 装甲板
    ctx.strokeStyle = 'rgba(255,160,240,.28)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const px = x + (b.w / 5) * i;
      ctx.beginPath();
      ctx.moveTo(px, y + 10);
      ctx.lineTo(px + 6, y + b.h - 10);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(170,120,255,.22)';
    for (let i = 1; i < 3; i++) {
      const py = y + (b.h / 3) * i;
      ctx.beginPath();
      ctx.moveTo(x + 8, py);
      ctx.lineTo(x + b.w - 8, py);
      ctx.stroke();
    }

    // 顶部警示灯
    for (let i = 0; i < 5; i++) {
      const lx = x + 30 + i * (b.w - 60) / 4;
      ctx.fillStyle = (i % 2 === 0) ? 'rgba(46,242,255,.85)' : 'rgba(255,79,216,.85)';
      ctx.fillRect(lx - 2, y - 6, 4, 3);
    }

    // 眼核
    const ex = b.x, ey = y + b.h / 2;
    const pulse = 0.55 + 0.25 * Math.sin(G.time * 4.5);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = pulse;
    ctx.drawImage(glow('#ff8a4a'), ex - 34, ey - 34, 68, 68);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(ex, ey, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a0c04';
    ctx.beginPath();
    ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6d0';
    ctx.beginPath();
    ctx.arc(ex - 4, ey - 4, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // 瞄准环
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(-G.time * 1.35);
    ctx.strokeStyle = 'rgba(255,209,102,.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 0.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 21, Math.PI, Math.PI * 1.55);
    ctx.stroke();
    ctx.restore();

    // 损伤裂纹
    if (k < 0.66) {
      ctx.strokeStyle = 'rgba(255,209,102,.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 22, y + 8);
      ctx.lineTo(x + 40, y + 26);
      ctx.lineTo(x + 32, y + b.h - 10);
      ctx.stroke();
    }
    if (k < 0.33) {
      ctx.strokeStyle = 'rgba(255,84,112,.75)';
      ctx.beginPath();
      ctx.moveTo(x + b.w - 26, y + 6);
      ctx.lineTo(x + b.w - 48, y + 30);
      ctx.lineTo(x + b.w - 36, y + b.h - 8);
      ctx.stroke();
    }

    if (b.hitFlash > 0) {
      ctx.globalAlpha = b.hitFlash * 0.4;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(x, y, b.w, b.h, 14);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
};

/* =====================================================================
   §6  关卡生成
   ===================================================================== */
const STARS = [];
(function buildStars() {
  const rng = mulberry32(20261129);
  for (let i = 0; i < 96; i++) {
    STARS.push({
      x: rng() * W,
      y: 90 + rng() * 600,
      r: rng() < 0.82 ? 1 : 2,
      ph: rng() * Math.PI * 2,
      sp: 0.5 + rng() * 1.6,
      warm: rng() < 0.35
    });
  }
})();

function bossNameFor(stage) {
  return BOSS_NAMES[Math.floor(stage / 10 - 1) % BOSS_NAMES.length];
}

function buildStage(n) {
  // 结构参考见 §5 顶部注释：13 列 / 最多 8 行 / 20 关 7 布局循环 / 1-3 耐久 / 每 10 关首领
  const isBoss = n % 10 === 0;
  const plan = n <= LEVEL_PLAN.length ? LEVEL_PLAN[n - 1] : { l: (n - 1) % 7, r: 8 };
  const extraRow = G.dailyExtraRow || 0;
  const rows = clamp(plan.r + extraRow, 4, 8);
  const cols = 13;
  const pattern = plan.l;
  const grid = [];
  for (let r = 0; r < rows; r++) {
    grid.push([]);
    for (let c = 0; c < cols; c++) grid[r].push(false);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let on = false;
      if (isBoss) {
        // 首领关：两侧堡垒墙（本作原创）
        on = (c <= 1 || c >= 11) || ((r % 2 === 0) && (c === 2 || c === 10));
      } else if (pattern === 0) {
        // 整排 + 固定竖缝
        on = !((r % 2 === 1) && c === 6) && !(r === 0 && (c === 0 || c === 12));
      } else if (pattern === 1) {
        // 棋盘
        on = ((r + c) % 2 === 0) || c === 0 || c === 12;
      } else if (pattern === 2) {
        // 金字塔
        const half = Math.min(6, 2 + r);
        on = Math.abs(c - 6) <= half;
      } else if (pattern === 3) {
        // 立柱
        on = (c % 3 !== 1);
      } else if (pattern === 5) {
        // 双柱回廊：左右各 2 列实心，中间隔行留缝
        on = (c <= 1 || c >= 11) || (r % 2 === 0 ? (c >= 4 && c <= 8) : c === 6);
      } else if (pattern === 6) {
        // 斜向阶梯：按 (r + c) % 3 留斜缝
        on = ((r + c) % 3 !== 1) || c === 0 || c === 12;
      } else {
        // 菱形
        on = Math.abs(c - 6) * 1.1 + Math.abs(r - (rows - 1) / 2) * 1.0 <= 5.0;
      }
      grid[r][c] = on;
    }
  }

  // 按固定顺序补齐（同一关每次布局一致，不使用随机）
  let count = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c]) count++;
  if (!isBoss) {
    for (let r = 0; r < rows && count < 30; r++) {
      for (let c = 0; c < cols && count < 30; c++) {
        if (!grid[r][c]) { grid[r][c] = true; count++; }
      }
    }
  } else if (count < 8) {
    for (let r = 0; r < rows && count < 8; r++) {
      for (let c = 0; c < cols && count < 8; c++) {
        if ((c < 4 || c > 9) && !grid[r][c]) { grid[r][c] = true; count++; }
      }
    }
  }

  const baseHp = n <= 6 ? 1 : (n <= 13 ? 2 : 3); // 1-3 耐久（竞品数字砖）
  const bricks = [];
  let uid = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid[r][c]) continue;
      let type = 'normal';
      let hp = baseHp + (G.dailyHp || 0);
      const code = r * 13 + c + n * 3;
      if (n >= 4 && code % 29 === 0) {
        type = 'bomb';
        hp = 1;
      } else if (n >= 3 && (r * 7 + c * 3 + n) % 9 === 0) {
        type = 'tough';
        hp = Math.min(3, baseHp + 1);
      }
      const color = type === 'tough' ? '#d8e6ff' : (type === 'bomb' ? '#ff4fd8' : BAND_COLORS[Math.min(r, 7)]);
      bricks.push({
        uid: uid++,
        x: GRID_X + c * PITCH_X,
        y: GRID_Y + r * PITCH_Y,
        w: BW, h: BH,
        hp: hp, maxHp: hp,
        type: type,
        color: color,
        row: r,
        dead: false,
        deadT: 0,
        hitFlash: 0,
        phase: (r * 1.7 + c * 0.9) % 6.283,
        value: ROW_SCORES[Math.min(r, 7)] + (type === 'bomb' ? 20 : 0)
      });
    }
  }

  let boss = null;
  if (isBoss) {
    const hp = Math.round((36 + n * 6) * (1 + (G.dailyBossHp || 0)));
    boss = {
      x: 640,
      y: 270,
      baseY: 270,
      w: 320,
      h: 78,
      hp: hp,
      maxHp: hp,
      vx: (n % 2 === 0 ? -1 : 1) * (62 + n * 3),
      t: 0,
      hitFlash: 0,
      dropped: false,
      behavior: n >= 40 ? 4 : n >= 30 ? 3 : n >= 20 ? 2 : 1,
      name: bossNameFor(n)
    };
  }

  return { bricks: bricks, boss: boss };
}

/* =====================================================================
   §7  DOM 与游戏状态
   ===================================================================== */
const DOM = {
  stage: $('stage'), canvas: canvas, modal: $('modal'),
  scoreVal: $('scoreVal'), bestVal: $('bestVal'), stageVal: $('stageVal'), stageSub: $('stageSub'),
  comboBox: $('comboBox'), comboVal: $('comboVal'), shieldWrap: $('shieldWrap'),
  timeBox: $('timeBox'), timeVal: $('timeVal'),
  pauseBtn: $('pauseBtn'), soundBtn: $('soundBtn'), sndIco: $('sndIco'),
  runLv: $('runLv'), xpWrap: $('xpWrap'), xpFill: $('xpFill'),
  bossWrap: $('bossWrap'), bossName: $('bossName'), bossFill: $('bossFill'),
  banner: $('banner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
  serveHint: $('serveHint'), toast: $('toast'), flash: $('flash'),
  title: $('title'), startBtn: $('startBtn'), backLink: $('backLink'), continueBtn: $('continueBtn'),
  coreBtn: $('coreBtn'), achBtn: $('achBtn'), dailyBtn: $('dailyBtn'), howBtn: $('howBtn'),
  titleSound: $('titleSound'), resetBtn: $('resetBtn'),
  titleBest: $('titleBest'), titleScore: $('titleScore'), titleDaily: $('titleDaily'),
  cores: $('cores'), coreGrid: $('coreGrid'), coreNote: $('coreNote'), coreClose: $('coreClose'),
  achieve: $('achieve'), achCount: $('achCount'), achList: $('achList'), achClose: $('achClose'),
  dailyBox: $('dailyBox'), dailyDate: $('dailyDate'), dailyName: $('dailyName'),
  dailyDesc: $('dailyDesc'), dailyBest: $('dailyBest'), dailyStart: $('dailyStart'), dailyClose: $('dailyClose'),
  howto: $('howto'), howClose: $('howClose'),
  pauseBox: $('pauseBox'), resumeBtn: $('resumeBtn'), quitBtn: $('quitBtn'), pauseSound: $('pauseSound'),
  result: $('result'), resTitle: $('resTitle'), resSub: $('resSub'), newRecord: $('newRecord'),
  resStage: $('resStage'), resScore: $('resScore'), resBricks: $('resBricks'),
  resCards: $('resCards'), resCombo: $('resCombo'),
  resultRevive: $('resultRevive'), againBtn: $('againBtn'), homeBtn: $('homeBtn'),
  cardBox: $('cardBox'), cardRow: $('cardRow'), cardHint: $('cardHint'),
  tutorial: $('tutorial'), tutStart: $('tutStart'), tutSkip: $('tutSkip'), replayGuide: $('replayGuide'),
  titleSubs: document.querySelector('#title .subBtns'),
  coach: $('coach'), coachHole: $('coachHole'), coachTip: $('coachTip'),
  coachText: $('coachText'), coachSkip: $('coachSkip'), coachOk: $('coachOk')
};

const G = {
  mode: 'menu',           // menu / play / card / paused / stageclear / over
  time: 0,
  runLeft: 180, overReason: '', _timeShown: -1,
  score: 0,
  stage: 1,
  balls: [],
  bricks: [],
  boss: null,
  powerups: [],
  dropPity: 0,
  lasers: [],
  paddle: { x: 640, w: 190, vx: 0, pointerX: null },
  serve: true,
  bonusServe: 0,
  shield: 3,
  combo: 0,
  runLv: 1,
  xp: 0,
  xpNeed: 10,
  pendingCards: 0,
  cardChoices: [],
  taken: {},
  mods: resetMods(),
  core: 'standard',
  power: { wide: 0, laser: 0, slow: 0 },
  cardLaserT: 2,
  powerLaserT: 0,
  stageClearT: 0,
  stageShieldsLost: 0,
  critCount: 0,
  daily: false,
  dailyMod: null,
  dailyHp: 0,
  dailyExtraRow: 0,
  dailyBossHp: 0,
  dailyShieldBonus: 0,
  seed: 1,
  adReviveUsed: false,
  autoReviveUsed: false,
  shake: 0,
  flash: 0,
  stats: {
    bricks: 0, maxCombo: 0, maxBalls: 1, cards: 0,
    bossKills: 0, shieldsLost: 0, nohitBoss: false, dailyDone: false
  },
  _hud: { stage: -1, xp: -1, score: -1, best: -1, combo: -1, shield: -1, shieldMax: -1, boss: -1 },
  _shieldSig: '',
  prevMode: 'play'
};

const menuDemo = { x: 420, y: 330, dx: 0.84, dy: -0.55, speed: 330, px: 640, trail: [] };
const keys = { left: false, right: false };
let tutTarget = 'normal';
let bannerTimer = null;
let toastTimer = null;

function paddleW() {
  // 竞品 20 关版本挡板逐关变窄；本作 0.6%/关，最多 -12%
  const stageScale = Math.max(0.88, 1 - 0.006 * (G.stage - 1));
  const w = 190 * stageScale * (1 + G.mods.paddle) * (G.power.wide > 0 ? 1.45 : 1);
  return clamp(w, 104, 440);
}

function shieldMax() {
  return clamp(3 + (G.mods.shieldCap || 0) + (G.dailyShieldBonus || 0), 1, 7);
}

function comboMult() {
  return Math.min(6, 1 + G.combo * (0.08 + G.mods.comboBonus));
}

function ballDamage() {
  let d = 1 + G.mods.dmg;
  d *= G.mods.dmgMul;
  if (G.mods.synergy > 0) d *= 1 + Math.min(0.36, G.mods.synergy * Math.max(0, G.balls.length - 1));
  if (G.dailyMod && G.dailyMod.dmg) d += G.dailyMod.dmg;
  return Math.max(1, Math.round(d));
}

function baseBallSpeed() {
  // 竞品每关 +7%；1280 宽场地加 1.75× 上限，避免 20 关后不可操作
  let s = 520 * Math.min(1.75, 1 + 0.07 * (G.stage - 1));
  s *= (1 + G.mods.speed) * (1 - G.mods.slow);
  if (G.dailyMod && G.dailyMod.speed) s *= 1 + G.dailyMod.speed;
  return s;
}

/* =====================================================================
   §8  流程控制
   ===================================================================== */
function openScreen(id) {
  DOM.modal.classList.add('show');
  DOM.modal.classList.toggle('title-mode', id === 'title');
  const list = ['title', 'cores', 'achieve', 'dailyBox', 'howto', 'pauseBox', 'result', 'cardBox', 'tutorial'];
  for (let i = 0; i < list.length; i++) {
    DOM[list[i]].style.display = list[i] === id ? '' : 'none';
  }
  if (id === 'title' && (Save.bestStage > 0 || Save.bestScore > 0)) {
    hintOnce('menu', '核心库 · 成就 · 每日 · 玩法', { el: DOM.titleSubs }, 9000);
  }
}

function closeScreen() {
  DOM.modal.classList.remove('show');
  DOM.modal.classList.remove('title-mode');
}

function showBanner(title, sub) {
  DOM.bannerTitle.textContent = title;
  DOM.bannerSub.textContent = sub || '';
  DOM.banner.classList.add('show');
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(function () { DOM.banner.classList.remove('show'); }, 1500);
}

function showToast(text) {
  DOM.toast.textContent = text;
  DOM.toast.classList.remove('show');
  void DOM.toast.offsetWidth;
  DOM.toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { DOM.toast.classList.remove('show'); }, 1450);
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
  if (store('hint_' + id) === '1') return;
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
    this.on = store('guideDone') !== '1';
    this.step = +(store('guideStep') || 0);
    if (!this.on) return;
    if (this.step >= 3) { this.finish(); return; }
    this.showStep();
  },
  showStep() {
    if (!this.on) return;
    const i = this.step;
    if (i >= 3) { this.finish(); return; }
    const self = this;
    const targets = [
      function () { return { x: G.paddle.x - 100, y: 636, w: 200, h: 48 }; },
      function () {
        const el = DOM.serveHint;
        if (G.serve && el && el.offsetParent !== null) {
          const sr = DOM.stage.getBoundingClientRect();
          const sc = (sr.width / 1280) || 1;
          const b = el.getBoundingClientRect();
          return { x: (b.left - sr.left) / sc, y: (b.top - sr.top) / sc, w: b.width / sc, h: b.height / sc };
        }
        return { x: G.paddle.x - 100, y: 636, w: 200, h: 48 };
      },
      { el: DOM.xpWrap }
    ];
    const waits = [
      function () { return !!G.paddleMoved; },
      function () { return !!G.launched; },
      function () { return G.stats.bricks > 0; }
    ];
    const texts = [
      '左右拖动挡板，接住球',
      '点击 / 空格发球',
      '碎砖攒经验，升级选卡'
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
        if (self.step >= 3) self.finish();
        else self.showStep();
      }
    });
  },
  skipAll() {
    this.on = false;
    store('guideDone', 1);
    store('guideStep', 99);
    Coach.hide();
    showToast('已跳过引导 · 随时在玩法里重看');
  },
  finish() {
    this.on = false;
    store('guideDone', 1);
    store('guideStep', 99);
    Coach.hide();
    showToast('上手完成 · 冲击更深关卡');
  }
};

function refreshTitle() {
  DOM.titleBest.textContent = Save.bestStage;
  DOM.titleScore.textContent = fmt(Save.bestScore);
  const t = dateKey();
  DOM.titleDaily.textContent = fmt(Save.daily && Save.daily.date === t ? Save.daily.best : 0);
  DOM.titleSound.textContent = '音效：' + (AudioSys.muted ? '关' : '开');
  DOM.pauseSound.textContent = DOM.titleSound.textContent;
  if (DOM.continueBtn) {
    DOM.continueBtn.style.display = Save.bestStage > 1 ? '' : 'none';
    DOM.continueBtn.textContent = '继续 ' + Save.bestStage + ' 关';
  }
}

function toMenu() {
  G.mode = 'menu';
  Coach.hide();
  G.bricks = [];
  G.boss = null;
  G.balls = [];
  G.powerups = [];
  G.lasers = [];
  G.shake = 0;
  G.flash = 0;
  G.serve = true;
  DOM.stage.classList.remove('in-game');
  AudioSys.setIntensity(0);
  closeScreen();
  openScreen('title');
  refreshTitle();
  syncHud(true);
}

function startRun(daily, startAt) {
  AudioSys.init();
  G.daily = !!daily;
  G.dailyMod = daily ? DAILY_MODS[todayIndex()] : null;
  G.dailyHp = 0;
  G.dailyExtraRow = 0;
  G.dailyBossHp = 0;
  G.dailyShieldBonus = 0;
  G.seed = daily ? hashStr('nb-' + dateKey()) : 1;
  G.core = coreOf(Save.core).id;

  G.mods = resetMods();
  const core = coreOf(G.core);
  for (const k in core.mods) {
    if (k === 'dmgMul') G.mods.dmgMul *= core.mods[k];
    else if (typeof core.mods[k] === 'boolean') G.mods[k] = G.mods[k] || core.mods[k];
    else G.mods[k] += core.mods[k];
  }
  if (G.dailyMod) {
    const d = G.dailyMod;
    if (d.speed) G.mods.speed += d.speed;
    if (d.paddle) G.mods.paddle += d.paddle;
    if (d.crit) G.mods.crit += d.crit;
    if (d.score) G.mods.scoreMul += d.score;
    if (d.drop) G.mods.dropMul += d.drop;
    if (d.dmg) G.mods.dmg += d.dmg;
    if (d.hp) G.dailyHp = d.hp;
    if (d.extraRow) G.dailyExtraRow = d.extraRow;
    if (d.bossHp) G.dailyBossHp = d.bossHp;
    if (d.shield) G.dailyShieldBonus = d.shield;
  }

  G.score = 0;
  G.stage = 1;
  G.runLeft = 180;
  G.overReason = '';
  G._timeShown = -1;
  G.combo = 0;
  G.balls = [];
  G.bricks = [];
  G.boss = null;
  G.powerups = [];
  G.dropPity = 0;
  G.lasers = [];
  G.power = { wide: 0, laser: 0, slow: 0 };
  G.runLv = 1;
  G.xp = 0;
  G.xpNeed = 10;
  G.pendingCards = 0;
  G.cardChoices = [];
  G.taken = {};
  G.critCount = 0;
  G.stageClearT = 0;
  G.stageShieldsLost = 0;
  G.adReviveUsed = false;
  G.autoReviveUsed = false;
  G.cardLaserT = 2;
  G.powerLaserT = 0;
  G.bonusServe = 0;
  G.serve = true;
  G.shake = 0;
  G.flash = 0;
  G.stats = {
    bricks: 0, maxCombo: 0, maxBalls: 1, cards: 0,
    bossKills: 0, shieldsLost: 0, nohitBoss: false, dailyDone: false
  };
  G.paddle.x = 640;
  G.paddle.vx = 0;
  G.paddle.pointerX = 640;
  G.paddleMoved = false;
  G.launched = false;
  G.shield = shieldMax();
  G._hud.stage = -1;
  G._hud.shield = -1;
  G._hud.shieldMax = -1;
  G._shieldSig = '';

  FX.clear();
  DOM.stage.classList.add('in-game');
  closeScreen();
  G.mode = 'play';
  const from = (!daily && startAt) ? clamp(Math.floor(startAt), 1, Math.max(1, Save.bestStage)) : 1;
  startStage(from);
  if (from > 1) {
    const extra = Math.min(10, Math.max(1, Math.floor((from - 1) / 2)));
    grantCatchUpCards(extra);
    showToast('继续挑战 · 第 ' + from + ' 关 · 补发 ' + extra + ' 张卡');
  }
  AudioSys.setIntensity(1);
  syncHud(true);
  if (DOM.timeVal) DOM.timeVal.textContent = '3:00';
  if (DOM.timeBox) DOM.timeBox.classList.remove('warn');
  Guide.startIfNeeded();
}

/** 继续挑战时补发卡牌，避免跳关后构筑落后 */
function grantCatchUpCards(n) {
  let guard = 0;
  while (n > 0 && guard++ < 30) {
    const pool = [];
    for (let i = 0; i < CARDS.length; i++) {
      const c = CARDS[i];
      if (c.unique && G.taken[c.id]) continue;
      pool.push(c);
    }
    if (!pool.length) break;
    const c = pool[Math.floor(Math.random() * pool.length)];
    c.apply(G.mods);
    if (c.afterPick) c.afterPick();
    if (c.unique) G.taken[c.id] = 1;
    G.stats.cards++;
    n--;
  }
  G.shield = Math.min(shieldMax(), G.shield);
}

function startStage(n) {
  G.stage = n;
  if (n > Save.bestStage) {
    Save.bestStage = n;
    store('neonbreaker_bestStage', String(Save.bestStage));
  }
  const built = buildStage(n);
  G.bricks = built.bricks;
  G.boss = built.boss;
  G.balls = [];
  G.powerups = [];
  G.lasers = [];
  G.serve = true;
  G.bonusServe = 0;
  G.combo = 0;
  G.stageClearT = 0;
  G.stageShieldsLost = 0;
  G.shield = Math.min(shieldMax(), G.shield + (G.mods.stageShield || 0));
  G.paddle.w = paddleW();
  G.paddle.x = clamp(640, ARENA.x0 + G.paddle.w / 2 + 4, ARENA.x1 - G.paddle.w / 2 - 4);
  G.paddle.vx = 0;
  G.paddle.pointerX = G.paddle.x;
  G.cardLaserT = Math.min(G.cardLaserT, 2);
  G.powerLaserT = 0;

  const isBoss = !!G.boss;
  showBanner('第 ' + n + ' 关', isBoss ? '首领来袭 · ' + G.boss.name : (n > 20 ? '无尽区域 · 清除全部砖块' : '清除全部砖块'));
  AudioSys.setIntensity(isBoss ? 2 : 1);
  if (isBoss) AudioSys.boss();
  FX.ring(640, 300, isBoss ? '#ff4fd8' : '#2ef2ff', 20, isBoss ? 460 : 300, 0.8, 2);
  checkAch();
  syncHud(true);
  if (isBoss) hintOnce('boss', '每 10 关首领来袭', { el: DOM.bossWrap }, 7000);
}

function stageClear() {
  G.mode = 'stageclear';
  G.stageClearT = 1.55;
  const bonus = 120 + G.stage * 45;
  G.score += Math.round(bonus * (1 + G.mods.scoreMul));
  if (G.stage % 2 === 0) G.shield = Math.min(shieldMax(), G.shield + 1);
  if (G.stage % 10 === 0 && G.stageShieldsLost === 0) G.stats.nohitBoss = true;
  if (G.stage === 20) {
    showBanner('主线完成', '20 关通关 · 无尽模式开启');
    showToast('无尽模式开启 · 继续深入');
    hintOnce('endless', '20 关后进入无尽，继续刷记录', { el: DOM.stageVal }, 7000);
  } else {
    showBanner('区域清除', '+' + fmt(bonus) + ' 分');
  }
  AudioSys.clear();
  AudioSys.setIntensity(1);
  FX.spawn(640, 300, '#2ef2ff', 34, { speed: 320, life: 1 });
  FX.ring(640, 300, '#2ef2ff', 30, 520, 1, 3);
  G.shake = Math.min(20, G.shake + 8);
  store('neonbreaker_totalBricks', String(Save.totalBricks));
  persistBest();
  checkAch();
}

function gameOver(reason) {
  if (G.mode === 'over') return;
  G.mode = 'over';
  G.overReason = reason || '';
  Coach.hide();
  if (reason === 'timeout') {
    G._timeShown = 0;
    if (DOM.timeVal) DOM.timeVal.textContent = '0:00';
    if (DOM.timeBox) DOM.timeBox.classList.add('warn');
  }
  G.serve = false;
  G.balls = [];
  AudioSys.over();
  AudioSys.setIntensity(0);
  G.shake = Math.max(G.shake, 16);
  G.flash = 0.45;

  const record = G.score > Save.bestScore;
  if (G.score > Save.bestScore) Save.bestScore = G.score;
  if (G.stage > Save.bestStage) Save.bestStage = G.stage;
  if (G.daily) {
    const t = dateKey();
    if (!Save.daily || Save.daily.date !== t) Save.daily = { date: t, best: 0 };
    if (G.score > Save.daily.best) Save.daily.best = G.score;
    persistDaily();
    G.stats.dailyDone = true;
  }
  persistBest();
  checkAch();

  if (reason === 'timeout') {
    DOM.resTitle.textContent = '时间耗尽';
    DOM.resSub.textContent = '3 分钟已到 · 第 ' + G.stage + ' 关';
  } else {
    DOM.resTitle.textContent = G.daily ? '挑 战 结 束' : '核 心 过 载';
    if (G.daily && G.dailyMod) {
      DOM.resSub.textContent = '每日挑战 · ' + G.dailyMod.name + ' · 今日最佳 ' + fmt(Save.daily.best) + ' 分';
    } else {
      DOM.resSub.textContent = '历史最高 ' + fmt(Save.bestScore) + ' 分 · 再来一局，冲破更深的区域';
    }
  }
  DOM.resStage.textContent = G.stage;
  DOM.resScore.textContent = fmt(G.score);
  DOM.resBricks.textContent = G.stats.bricks;
  DOM.resCards.textContent = G.stats.cards;
  DOM.resCombo.textContent = G.stats.maxCombo;
  DOM.newRecord.style.display = record ? '' : 'none';
  DOM.resultRevive.style.display = 'none';
  DOM.resultRevive.disabled = false;
  openScreen('result');
  hintOnce('result', '核心 / 成就 / 每日都在标题页', { el: DOM.homeBtn }, 9000);
  refreshReviveBtn();
  refreshTitle();
  syncHud(true);
}

function finalizeAbandonedRun() {
  if (G.mode !== 'paused' && G.mode !== 'stageclear') return;
  if (G.score > Save.bestScore) Save.bestScore = G.score;
  if (G.stage > Save.bestStage) Save.bestStage = G.stage;
  if (G.daily) {
    const t = dateKey();
    if (!Save.daily || Save.daily.date !== t) Save.daily = { date: t, best: 0 };
    if (G.score > Save.daily.best) Save.daily.best = G.score;
    persistDaily();
    G.stats.dailyDone = true;
  }
  persistBest();
  checkAch();
}

function startCards() {
  const core = coreOf(G.core);
  void core;
  AudioSys.card();
  G.mode = 'card';
  G.cardChoices = drawCards(3);
  renderCards(G.cardChoices);
  openScreen('cardBox');
  Coach.hide();
  hintOnce('cards', '升级选卡，构筑本局', { el: DOM.cardBox }, 9000);
}

function drawCards(n) {
  const pool = [];
  for (let i = 0; i < CARDS.length; i++) {
    const c = CARDS[i];
    if (c.unique && G.taken[c.id]) continue;
    pool.push(c);
  }
  const out = [];
  while (out.length < n && pool.length > 0) {
    let total = 0;
    for (let i = 0; i < pool.length; i++) total += RARITY_W[pool[i].rarity] || 1;
    let r = Math.random() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= RARITY_W[pool[i].rarity] || 1;
      if (r <= 0) { idx = i; break; }
    }
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}

function renderCards(list) {
  let html = '';
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    html += '<div class="card ' + c.rarity + '" data-i="' + i + '">' +
      '<span class="cKey">' + (i + 1) + '</span>' +
      '<span class="cRar">' + (RARITY_NAME[c.rarity] || '普通') + '</span>' +
      '<div class="cGlyph">' + c.glyph + '</div>' +
      '<div class="cName">' + c.name + '</div>' +
      '<div class="cDesc">' + c.desc + '</div>' +
      '<span class="cTag">' + c.tag + '</span>' +
      '</div>';
  }
  DOM.cardRow.innerHTML = html;
}

function pickCard(index) {
  if (G.mode !== 'card') return;
  const c = G.cardChoices[index];
  if (!c) return;
  c.apply(G.mods);
  if (c.afterPick) c.afterPick();
  if (c.unique) G.taken[c.id] = 1;
  G.stats.cards++;
  G.pendingCards = Math.max(0, G.pendingCards - 1);
  G.shield = Math.min(shieldMax(), G.shield);
  AudioSys.ui();
  FX.text(640, 420, c.name, '#9ff7ff', 24, -30);
  checkAch();
  if (G.pendingCards > 0) {
    G.cardChoices = drawCards(3);
    renderCards(G.cardChoices);
    AudioSys.card();
    return;
  }
  Coach.dismiss('cards');
  G.mode = 'play';
  closeScreen();
  syncHud(true);
  if (Guide.on) Guide.showStep();
}

function gainXP(n) {
  G.xp += n;
  let guard = 0;
  while (G.xp >= G.xpNeed && guard++ < 20) {
    G.xp -= G.xpNeed;
    G.runLv++;
    G.xpNeed = 10 + (G.runLv - 1) * 6;
    G.pendingCards++;
  }
}

/* =====================================================================
   §9  战斗更新
   ===================================================================== */
function launch() {
  if (G.mode !== 'play' || !G.serve) return;
  AudioSys.init();
  AudioSys.launch();
  G.serve = false;
  G.launched = true;
  const count = clamp(1 + G.mods.extraStart + G.bonusServe, 1, 5);
  G.bonusServe = 0;
  const wob = (Math.random() < 0.5 ? -1 : 1) * 0.055;
  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * 0.26 + wob;
    spawnBall(G.paddle.x, PADDLE_Y - 26, -Math.PI / 2 + spread);
  }
  FX.ring(G.paddle.x, PADDLE_Y - 20, coreOf(G.core).color, 6, 56, 0.32, 2);
}

function spawnBall(x, y, angle) {
  if (G.balls.length >= 12) return;
  G.balls.push({
    x: x, y: y,
    dx: Math.cos(angle), dy: Math.sin(angle),
    speed: baseBallSpeed(),
    r: 9 + G.mods.ballR,
    pierceLeft: G.mods.pierce,
    ramp: 1,
    trail: [],
    hitSet: {},
    dead: false
  });
  if (G.balls.length > G.stats.maxBalls) G.stats.maxBalls = G.balls.length;
}

function updatePaddle(dt) {
  const w = paddleW();
  const half = w / 2;
  const minX = ARENA.x0 + half + 4;
  const maxX = ARENA.x1 - half - 4;
  let x = G.paddle.x;
  const old = x;
  if (keys.left) x -= 920 * dt;
  if (keys.right) x += 920 * dt;
  if (!keys.left && !keys.right && G.paddle.pointerX != null) x = G.paddle.pointerX;
  x = clamp(x, minX, maxX);
  if (Math.abs(x - old) > 0.5) G.paddleMoved = true;
  G.paddle.x = x;
  G.paddle.w = w;
  G.paddle.vx = dt > 0 ? (x - old) / dt : 0;
}

function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

function collideWalls(b) {
  if (b.x - b.r < ARENA.x0) {
    b.x = ARENA.x0 + b.r;
    b.dx = Math.abs(b.dx);
    FX.spawn(ARENA.x0, b.y, '#2ef2ff', 3, { speed: 90, life: 0.3 });
  } else if (b.x + b.r > ARENA.x1) {
    b.x = ARENA.x1 - b.r;
    b.dx = -Math.abs(b.dx);
    FX.spawn(ARENA.x1, b.y, '#2ef2ff', 3, { speed: 90, life: 0.3 });
  }
  if (b.y - b.r < ARENA.y0) {
    b.y = ARENA.y0 + b.r;
    b.dy = Math.abs(b.dy);
    FX.spawn(b.x, ARENA.y0, '#b06bff', 3, { speed: 90, life: 0.3 });
  }
}

function collidePaddle(b) {
  if (b.dy <= 0) return;
  const w = paddleW();
  const rx = G.paddle.x - w / 2;
  const ry = PADDLE_Y - PADDLE_H / 2;
  if (!circleRect(b.x, b.y, b.r, rx, ry, w, PADDLE_H)) return;

  b.y = ry - b.r - 0.5;
  const half = w / 2;
  let off = clamp((b.x - G.paddle.x) / half, -1, 1);
  // 竞品挡板边缘最大反弹 60°（1.0472 rad）
  let ang = -Math.PI / 2 + off * 1.0472 + clamp(G.paddle.vx * 0.00025, -0.22, 0.22);
  // 防止正中反弹形成完全垂直的无限上下循环
  if (Math.abs(Math.cos(ang)) < 0.025) ang += (G.paddle.x < 640 ? 1 : -1) * 0.05;
  ang = clamp(ang, -Math.PI / 2 - 1.0472, -Math.PI / 2 + 1.0472);
  b.dx = Math.cos(ang);
  b.dy = Math.sin(ang);
  b.pierceLeft = G.mods.pierce;
  b.ramp = 1;
  b.hitSet = {};

  const col = coreOf(G.core).color;
  FX.spawn(b.x, ry, col, 7, { angle: -Math.PI / 2, speed: 160, life: 0.4 });
  FX.ring(b.x, ry, col, 4, 34, 0.25, 1.5);
  AudioSys.paddle();

  if (Math.abs(off) < 0.1) {
    FX.text(b.x, ry - 18, '完美', '#ffd166', 14, -28);
  }
  const keep = G.mods.keepCombo || (G.mods.centerKeep && Math.abs(off) < 0.14);
  if (!keep && G.combo > 0) {
    if (G.combo >= 5) FX.text(G.paddle.x, ry - 40, '连击结束', '#9aa8c8', 13, -24);
    G.combo = 0;
  }
}

function collideBricks(b, px, py) {
  for (let i = 0; i < G.bricks.length; i++) {
    const br = G.bricks[i];
    if (br.dead || b.hitSet[br.uid]) continue;
    if (!circleRect(b.x, b.y, b.r, br.x, br.y, br.w, br.h)) continue;

    const horiz = (px + b.r <= br.x || px - b.r >= br.x + br.w);
    const vert = (py + b.r <= br.y || py - b.r >= br.y + br.h);

    let dmg = ballDamage();
    const crit = Math.random() < G.mods.crit;
    if (crit) {
      dmg = Math.round(dmg * G.mods.critMul);
      FX.text(b.x, b.y - 14, '暴击', '#ffd166', 17, -30);
      FX.ring(b.x, b.y, '#ffd166', 4, 40, 0.3, 2);
      AudioSys.crit();
      if (G.mods.critShield) {
        G.critCount++;
        if (G.critCount >= 20) {
          G.critCount = 0;
          if (G.shield < shieldMax()) {
            G.shield++;
            showToast('暴击充能 · 护盾 +1');
            AudioSys.power();
          }
        }
      }
    }

    damageBrick(br, dmg, true, 0);

    b.hits = (b.hits || 0) + 1;
    if (G.mods.ramp > 0) b.ramp = Math.min(1.4, b.ramp + G.mods.ramp);
    b.speed = baseBallSpeed();

    if (br.dead && b.pierceLeft > 0) {
      b.pierceLeft--;
      b.hitSet[br.uid] = 1;
    } else {
      if (horiz && !vert) {
        b.dx = -b.dx;
        b.x = px;
      } else if (vert && !horiz) {
        b.dy = -b.dy;
        b.y = py;
      } else if (Math.abs(b.dx) > Math.abs(b.dy)) {
        b.dx = -b.dx;
        b.x = px;
      } else {
        b.dy = -b.dy;
        b.y = py;
      }
    }
    return;
  }
}

function damageBrick(br, dmg, countCombo, depth) {
  if (br.dead) return;
  br.hp -= dmg;
  br.hitFlash = 1;
  if (br.hp > 0) {
    FX.spawn(br.x + br.w / 2, br.y + br.h / 2, br.color, 3, { speed: 130, life: 0.35 });
    AudioSys.hit();
    return;
  }
  br.dead = true;
  br.deadT = 0.16;
  onBrickDestroyed(br, countCombo, depth);
}

function onBrickDestroyed(br, countCombo, depth) {
  const cx = br.x + br.w / 2;
  const cy = br.y + br.h / 2;
  G.stats.bricks++;
  Save.totalBricks++;
  if (Save.totalBricks % 25 === 0) store('neonbreaker_totalBricks', String(Save.totalBricks));

  if (countCombo) {
    G.combo++;
    if (G.combo > G.stats.maxCombo) G.stats.maxCombo = G.combo;
    if (G.combo >= 15 && G.combo % 5 === 0) {
      FX.text(cx, cy - 20, '连击 x' + comboMult().toFixed(1), '#ffd166', 18, -40);
      AudioSys.combo(G.combo);
    }
  }

  const gain = Math.round(br.value * comboMult() * (1 + G.mods.scoreMul) * (1 + (G.dailyMod && G.dailyMod.score ? G.dailyMod.score : 0)));
  G.score += gain;
  gainXP(1 + (br.maxHp > 2 ? 1 : 0));

  FX.spawn(cx, cy, br.color, 11, { speed: 240, life: 0.7, size: 4.6 });
  FX.ring(cx, cy, br.color, 4, 44, 0.34, 2);
  AudioSys.brick();
  if (G.combo > 0 && G.combo < 5) FX.text(cx, cy - 8, '+' + gain, C('#ffffff', 0.75), 12, -26);

  const dropBase = 0.11 * (1 + G.mods.dropMul + (G.dailyMod && G.dailyMod.drop ? G.dailyMod.drop : 0));
  // 12 块没掉补给时下一块必掉，避免长时间空窗
  const dropChance = Math.min(0.55, dropBase) + (G.dropPity >= 12 ? 1 : 0);
  if (Math.random() < dropChance) {
    G.dropPity = 0;
    spawnPowerup(cx, cy);
  } else {
    G.dropPity++;
  }

  if (br.type === 'bomb' && depth < 3) {
    FX.ring(cx, cy, '#ff8a4a', 8, 120, 0.5, 3);
    FX.spawn(cx, cy, '#ff8a4a', 20, { speed: 330, life: 0.7 });
    G.shake = Math.min(18, G.shake + 7);
    AudioSys.boss();
    for (let i = 0; i < G.bricks.length; i++) {
      const nb = G.bricks[i];
      if (nb.dead) continue;
      const nx = nb.x + nb.w / 2, ny = nb.y + nb.h / 2;
      if (Math.abs(nx - cx) <= 112 && Math.abs(ny - cy) <= 76) {
        damageBrick(nb, 2, false, depth + 1);
      }
    }
  }

  if (G.mods.splash > 0 && depth < 3) {
    for (let i = 0; i < G.bricks.length; i++) {
      const nb = G.bricks[i];
      if (nb.dead) continue;
      const nx = nb.x + nb.w / 2, ny = nb.y + nb.h / 2;
      if (Math.abs(nx - cx) <= 96 && Math.abs(ny - cy) <= 56) {
        damageBrick(nb, G.mods.splash, false, depth + 1);
      }
    }
  }
}

function spawnPowerup(x, y) {
  const kinds = ['split', 'wide', 'laser', 'slow', 'shield'];
  const weights = [0.24, 0.24, 0.2, 0.18, 0.14];
  let r = Math.random();
  let kind = kinds[kinds.length - 1];
  for (let i = 0; i < kinds.length; i++) {
    r -= weights[i];
    if (r <= 0) { kind = kinds[i]; break; }
  }
  G.powerups.push({
    x: x, y: y, vy: 150, kind: kind,
    phase: Math.random() * Math.PI * 2, t: 0
  });
}

function applyPowerup(p) {
  const durMul = 1 + G.mods.powerDur;
  const info = POWER_KINDS[p.kind];
  FX.spawn(p.x, p.y, info.color, 14, { speed: 240, life: 0.6 });
  FX.ring(p.x, p.y, info.color, 5, 54, 0.36, 2);
  AudioSys.power();
  hintOnce('power', '接住补给：分裂 / 加宽 / 激光 / 减速 / 护盾', { el: DOM.xpWrap }, 8000);
  if (p.kind === 'split') {
    const src = G.balls.slice();
    if (src.length === 0) {
      G.bonusServe += 1;
      FX.text(640, 540, '下轮 +1 球', info.color, 18, -30);
    } else {
      for (let i = 0; i < src.length; i++) {
        if (G.balls.length >= 12) break;
        const b = src[i];
        const base = Math.atan2(b.dy, b.dx);
        spawnBall(b.x, b.y, base + 0.34);
        spawnBall(b.x, b.y, base - 0.34);
      }
      FX.text(G.paddle.x, 540, '分裂！', info.color, 20, -34);
    }
  } else if (p.kind === 'wide') {
    G.power.wide = Math.max(G.power.wide, 12 * durMul);
    FX.text(G.paddle.x, 540, '挡板加宽', info.color, 18, -34);
  } else if (p.kind === 'laser') {
    G.power.laser = Math.max(G.power.laser, 8 * durMul);
    G.powerLaserT = 0;
    FX.text(G.paddle.x, 540, '激光上线', info.color, 18, -34);
  } else if (p.kind === 'slow') {
    G.power.slow = Math.max(G.power.slow, 8 * durMul);
    FX.text(G.paddle.x, 540, '球速降低', info.color, 18, -34);
  } else if (p.kind === 'shield') {
    if (G.shield < shieldMax()) {
      G.shield++;
      FX.text(G.paddle.x, 540, '护盾 +1', info.color, 18, -34);
    } else {
      G.score += 500;
      FX.text(G.paddle.x, 540, '+500 分', info.color, 18, -34);
    }
  }
}

function updatePowerups(dt) {
  const w = paddleW();
  for (let i = G.powerups.length - 1; i >= 0; i--) {
    const p = G.powerups[i];
    p.t += dt;
    if (G.mods.magnet) {
      const dx = G.paddle.x - p.x;
      if (Math.abs(dx) > 3) p.x += clamp(dx, -160 * dt, 160 * dt);
    }
    p.y += p.vy * dt;
    if (p.y > PADDLE_Y - 26 && p.y < PADDLE_Y + 34 && Math.abs(p.x - G.paddle.x) < w / 2 + 26) {
      G.powerups.splice(i, 1);
      applyPowerup(p);
      continue;
    }
    if (p.y > H + 40) G.powerups.splice(i, 1);
  }
}

function damageBoss(dmg, crit) {
  const b = G.boss;
  if (!b) return;
  let d = Math.round(dmg * (1 + G.mods.bossDmg));
  b.hp -= d;
  b.hitFlash = 1;
  FX.spawn(b.x + rand(-b.w / 2, b.w / 2), b.y + rand(4, b.h - 4), crit ? '#ffd166' : '#ff4fd8', crit ? 10 : 5, { speed: 190, life: 0.45 });
  FX.text(b.x, b.y - 8, '-' + d, crit ? '#ffd166' : '#ff9fe8', crit ? 20 : 15, -36);
  if (!b.dropped && b.hp <= b.maxHp * 0.5) {
    b.dropped = true;
    spawnPowerup(b.x, b.y + b.h + 10);
    spawnPowerup(b.x - 90, b.y + b.h + 10);
  }
  if (b.hp <= 0) {
    G.stats.bossKills++;
    G.score += 1200 + G.stage * 120;
    G.shield = Math.min(shieldMax(), G.shield + 1);
    FX.ring(b.x, b.y + b.h / 2, '#ff4fd8', 20, 420, 0.9, 4);
    FX.spawn(b.x, b.y + b.h / 2, '#ff8a4a', 46, { speed: 420, life: 1.1, size: 5.4 });
    G.shake = 24;
    G.flash = 0.5;
    AudioSys.bossDown();
    showToast('首领击破 · 护盾 +1');
    spawnPowerup(b.x, b.y + b.h + 20);
    G.boss = null;
    checkAch();
  }
}

function collideBoss(b, px, py) {
  if (!G.boss) return;
  const bs = G.boss;
  const rx = bs.x - bs.w / 2;
  const ry = bs.y;
  if (!circleRect(b.x, b.y, b.r, rx, ry, bs.w, bs.h)) return;
  const horiz = (px + b.r <= rx || px - b.r >= rx + bs.w);
  const vert = (py + b.r <= ry || py - b.r >= ry + bs.h);
  if (horiz && !vert) { b.dx = -b.dx; b.x = px; }
  else if (vert && !horiz) { b.dy = -b.dy; b.y = py; }
  else if (Math.abs(b.dx) > Math.abs(b.dy)) { b.dx = -b.dx; b.x = px; }
  else { b.dy = -b.dy; b.y = py; }
  let dmg = ballDamage();
  const crit = Math.random() < G.mods.crit;
  if (crit) dmg = Math.round(dmg * G.mods.critMul);
  damageBoss(dmg, crit);
  AudioSys.hit();
}

function updateBoss(dt) {
  const b = G.boss;
  if (!b) return;
  b.t += dt;
  const beh = b.behavior || 1;
  let sp = 1;
  if (beh === 2) sp = Math.sin(b.t * 1.05) > 0.3 ? 1.6 : 1;
  else if (beh === 3) sp = 1.15 + Math.max(0, Math.sin(b.t * 0.9)) * 0.35;
  else if (beh >= 4) sp = 1.25 + Math.max(0, Math.sin(b.t * 1.3)) * 0.40;
  b.x += b.vx * sp * dt;
  const minX = ARENA.x0 + b.w / 2 + 24;
  const maxX = ARENA.x1 - b.w / 2 - 24;
  if (b.x < minX) { b.x = minX; b.vx = Math.abs(b.vx); }
  if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx); }
  const amp = beh >= 4 ? 26 : beh >= 3 ? 18 : beh >= 2 ? 12 : 9;
  const freq = beh >= 4 ? 1.8 : beh >= 3 ? 1.4 : 1.1;
  b.y = b.baseY + Math.sin(b.t * freq) * amp;
  b.hitFlash = Math.max(0, b.hitFlash - dt * 4.5);
}

function fireLaser(dmg) {
  const offsets = [-paddleW() * 0.3, paddleW() * 0.3];
  for (let i = 0; i < offsets.length; i++) {
    const x = G.paddle.x + offsets[i];
    let best = null;
    let bestBottom = -Infinity;
    for (let j = 0; j < G.bricks.length; j++) {
      const br = G.bricks[j];
      if (br.dead) continue;
      if (x >= br.x - 2 && x <= br.x + br.w + 2) {
        const bottom = br.y + br.h;
        if (bottom > bestBottom) { bestBottom = bottom; best = br; }
      }
    }
    let bossBottom = -Infinity;
    if (G.boss && x >= G.boss.x - G.boss.w / 2 && x <= G.boss.x + G.boss.w / 2) {
      bossBottom = G.boss.y + G.boss.h;
    }
    const y1 = best ? bestBottom : ARENA.y0;
    G.lasers.push({ x: x, y0: PADDLE_Y - 10, y1: y1, life: 0.16, max: 0.16, color: '#ff4fd8' });

    if (G.boss && bossBottom >= bestBottom) {
      damageBoss(dmg, false);
    } else if (best) {
      damageBrick(best, dmg, false, 0);
    }
    FX.spawn(x, y1, '#ff4fd8', 4, { speed: 130, life: 0.3 });
  }
  AudioSys.laser();
}

function updateLasers(dt) {
  if (G.mods.laser > 0 && !G.serve) {
    G.cardLaserT -= dt;
    if (G.cardLaserT <= 0) {
      G.cardLaserT = G.mods.laser;
      fireLaser(2);
    }
  }
  if (G.power.laser > 0 && !G.serve) {
    G.powerLaserT -= dt;
    if (G.powerLaserT <= 0) {
      G.powerLaserT = 0.45;
      fireLaser(1);
    }
  }
  for (let i = G.lasers.length - 1; i >= 0; i--) {
    G.lasers[i].life -= dt;
    if (G.lasers[i].life <= 0) G.lasers.splice(i, 1);
  }
}

function updateBalls(dt) {
  if (G.serve) return;
  const slowOn = G.power.slow > 0;
  for (let i = 0; i < G.balls.length; i++) {
    const b = G.balls[i];
    if (b.dead) continue;
    let sp = b.speed * b.ramp;
    if (slowOn) sp *= 0.72;
    if (G.mods.nearSlow && b.dy > 0 && b.y > 550) sp *= 0.7;
    const dist = sp * dt;
    const steps = Math.max(1, Math.ceil(dist / 6.5));
    const step = dist / steps;
    for (let s = 0; s < steps; s++) {
      const px = b.x, py = b.y;
      b.x += b.dx * step;
      b.y += b.dy * step;
      collideWalls(b);
      collidePaddle(b);
      collideBricks(b, px, py);
      collideBoss(b, px, py);
      if (b.y - b.r > H + 30) { b.dead = true; break; }
    }
    if (b.dead) continue;
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 9) b.trail.shift();
  }

  let hasDead = false;
  for (let i = 0; i < G.balls.length; i++) if (G.balls[i].dead) { hasDead = true; break; }
  if (hasDead) {
    const alive = [];
    for (let i = 0; i < G.balls.length; i++) if (!G.balls[i].dead) alive.push(G.balls[i]);
    G.balls = alive;
  }
  if (G.balls.length === 0 && !G.serve) loseShield();
}

function loseShield() {
  if (G.mode !== 'play') return;
  G.combo = 0;
  G.shield--;
  G.stats.shieldsLost++;
  G.stageShieldsLost++;
  G.shake = 18;
  G.flash = 0.35;
  AudioSys.hurt();
  AudioSys.shield();
  FX.text(640, 560, '护盾 -1', '#ff5470', 24, -40);
  FX.ring(G.paddle.x, 700, '#ff5470', 10, 160, 0.5, 3);
  if (G.shield > 0) {
    hintOnce('shield', '掉球扣护盾，接住绿盾回盾', { el: DOM.shieldWrap }, 7000);
    G.serve = true;
    G.bonusServe = 0;
    G.balls = [];
    G.powerups = [];
    showToast('护盾剩余 ' + G.shield + ' · 重新发球');
    return;
  }
  if (G.mods.revive && !G.autoReviveUsed) {
    G.autoReviveUsed = true;
    G.shield = 2;
    G.serve = true;
    showToast('应急装甲启动 · 护盾 +2');
    AudioSys.power();
    return;
  }
  G.shield = 0;
  gameOver();
}

function checkStageClear() {
  if (G.mode !== 'play') return;
  if (G.boss) return;
  for (let i = 0; i < G.bricks.length; i++) if (!G.bricks[i].dead) return;
  stageClear();
}

function update(dt) {
  G.time += dt;
  G.runLeft -= dt;
  if (G.runLeft <= 0) { G.runLeft = 0; gameOver('timeout'); return; }

  if (G.mode === 'play') {
    updatePaddle(dt);
    updateBalls(dt);
    updatePowerups(dt);
    updateBoss(dt);
    updateLasers(dt);
    if (G.power.wide > 0) G.power.wide = Math.max(0, G.power.wide - dt);
    if (G.power.laser > 0) G.power.laser = Math.max(0, G.power.laser - dt);
    if (G.power.slow > 0) G.power.slow = Math.max(0, G.power.slow - dt);

    for (let i = 0; i < G.bricks.length; i++) {
      const b = G.bricks[i];
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5);
      if (b.dead && b.deadT > 0) b.deadT -= dt;
    }

    if (G.mode === 'play' && G.pendingCards > 0) startCards();
    if (G.mode === 'play') checkStageClear();
    checkAch();
  } else if (G.mode === 'stageclear') {
    G.stageClearT -= dt;
    if (G.stageClearT <= 0) {
      G.mode = 'play';
      startStage(G.stage + 1);
    }
  }

  FX.update(dt);
  G.shake = Math.max(0, G.shake - dt * 30);
  G.flash = Math.max(0, G.flash - dt * 3.4);
}

/* =====================================================================
   §10  成就 / 每日 / 面板
   ===================================================================== */
function achCur(a) {
  let v = 0;
  try { v = a.cur ? a.cur() : 0; } catch (e) { v = 0; }
  return Math.min(v, a.goal);
}

function achDoneState(a) {
  return !!Save.ach[a.id] || achCur(a) >= a.goal;
}

function checkAch() {
  let changed = false;
  for (let i = 0; i < ACHS.length; i++) {
    const a = ACHS[i];
    if (Save.ach[a.id]) continue;
    if (achCur(a) >= a.goal) {
      Save.ach[a.id] = 1;
      persistAch();
      changed = true;
      AudioSys.ach();
      showToast('成就解锁 · ' + a.name + (a.core ? ' · 新核心' : ''));
      FX.ring(640, 300, '#ffd166', 20, 340, 0.7, 2);
      if (a.core) FX.text(640, 360, '核心解锁 · ' + coreOf(a.core).name, '#ffd166', 22, -30);
    }
  }
  if (changed) {
    if (DOM.title.style.display !== 'none') refreshTitle();
    if (DOM.achieve.style.display !== 'none') renderAch();
    if (DOM.cores.style.display !== 'none') renderCores();
  }
}

function renderAch() {
  let done = 0;
  let html = '';
  for (let i = 0; i < ACHS.length; i++) {
    const a = ACHS[i];
    const isDone = !!Save.ach[a.id];
    if (isDone) done++;
    const cur = achCur(a);
    const pct = isDone ? 100 : Math.round((cur / a.goal) * 100);
    const coreName = a.core ? coreOf(a.core).name : '';
    html += '<div class="achCard ' + (isDone ? 'done' : '') + '">' +
      '<div class="aico">' + a.glyph + '</div>' +
      '<div class="abody">' +
      '<div class="anm"><span>' + a.name + '</span><span class="arw">' + (isDone ? '已达成' : (cur + ' / ' + a.goal)) + '</span></div>' +
      '<div class="ads">' + a.desc + (coreName ? ' · 解锁「' + coreName + '」' : '') + '</div>' +
      '<div class="abar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="afoot"><span>' + (isDone ? 'REWARD CLAIMED' : 'PROGRESS') + '</span><b>' + (isDone ? '✓' : pct + '%') + '</b></div>' +
      '</div></div>';
  }
  DOM.achList.innerHTML = html;
  DOM.achCount.textContent = done + ' / ' + ACHS.length;
}

function drawCoreIcon(cv, color) {
  cv.width = 168; cv.height = 168;
  const g = cv.getContext('2d');
  g.scale(2, 2);
  const cx = 42, cy = 42;
  const grad = g.createRadialGradient(cx, cy, 2, cx, cy, 36);
  grad.addColorStop(0, C(color, 0.9));
  grad.addColorStop(0.45, C(color, 0.25));
  grad.addColorStop(1, C(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 84, 84);
  g.strokeStyle = C(color, 0.85);
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(cx, cy, 25, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = C(color, 0.35);
  g.beginPath();
  g.arc(cx, cy, 33, 0.3, Math.PI * 1.4);
  g.stroke();
  g.fillStyle = C(color, 0.9);
  g.beginPath();
  g.moveTo(cx, cy - 16);
  g.lineTo(cx + 13, cy);
  g.lineTo(cx, cy + 16);
  g.lineTo(cx - 13, cy);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.beginPath();
  g.arc(cx - 3, cy - 3, 4.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C(color, 0.75);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    g.beginPath();
    g.arc(cx + Math.cos(a) * 33, cy + Math.sin(a) * 33, 2.2, 0, Math.PI * 2);
    g.fill();
  }
}

function renderCores() {
  let html = '';
  for (let i = 0; i < CORES.length; i++) {
    const c = CORES[i];
    const unlocked = !c.unlock || !!Save.ach[c.unlock];
    const equipped = Save.core === c.id;
    let status = '点击装备';
    if (equipped) status = '已装备';
    else if (!unlocked) {
      let an = '';
      for (let j = 0; j < ACHS.length; j++) if (ACHS[j].core === c.id) an = ACHS[j].name;
      status = '需成就：' + an;
    }
    html += '<div class="coreCard ' + (equipped ? 'equipped' : '') + ' ' + (!unlocked ? 'locked' : '') + '" data-core="' + c.id + '">' +
      '<canvas data-color="' + c.color + '"></canvas>' +
      '<div class="cn">' + c.name + '</div>' +
      '<div class="cd">' + c.desc + '</div>' +
      '<div class="cs">' + status + '</div>' +
      '</div>';
  }
  DOM.coreGrid.innerHTML = html;
  const cvs = DOM.coreGrid.querySelectorAll('canvas');
  for (let i = 0; i < cvs.length; i++) drawCoreIcon(cvs[i], cvs[i].getAttribute('data-color'));
  let unlockedCount = 0;
  for (let i = 0; i < CORES.length; i++) if (!CORES[i].unlock || Save.ach[CORES[i].unlock]) unlockedCount++;
  DOM.coreNote.textContent = '已解锁 ' + unlockedCount + ' / ' + CORES.length + ' 枚核心 · 达成对应成就即可永久解锁';
}

function refreshDaily() {
  const m = DAILY_MODS[todayIndex()];
  const key = dateKey();
  const parts = key.split('-');
  DOM.dailyDate.textContent = parts[0] + ' / ' + parts[1] + ' / ' + parts[2];
  DOM.dailyName.textContent = m.name;
  DOM.dailyDesc.textContent = m.desc;
  DOM.dailyBest.textContent = fmt(Save.daily && Save.daily.date === key ? Save.daily.best : 0);
}

function refreshReviveBtn() {
  DOM.resultRevive.style.display = 'none';
  if (G.adReviveUsed || G.mode !== 'over' || G.overReason === 'timeout') return;
  if (Ads.sdk === 'none') return;
  if (Ads.sdk === 'demo' || Ads.sdk === 'v2' || Ads.sdk === 'custom') {
    DOM.resultRevive.style.display = '';
    hintOnce('revive', '看广告复活，继续本局', { el: DOM.resultRevive }, 8000);
    return;
  }
  Ads.canPlay(function (ok) {
    if (ok && G.mode === 'over' && !G.adReviveUsed) {
      DOM.resultRevive.style.display = '';
      hintOnce('revive', '看广告复活，继续本局', { el: DOM.resultRevive }, 8000);
    }
  });
}

function syncHud(force) {
  const minfo = G.score !== G._hud.score;
  if (minfo) {
    G._hud.score = G.score;
    DOM.scoreVal.textContent = fmt(G.score);
  }
  const best = Math.max(Save.bestScore, G.score);
  if (best !== G._hud.best) {
    G._hud.best = best;
    DOM.bestVal.textContent = fmt(best);
  }
  if (G.stage !== G._hud.stage) {
    G._hud.stage = G.stage;
    DOM.stageVal.textContent = G.stage;
  }
  DOM.stageSub.textContent = G.boss ? '· 首领' : (G.stage <= 20 ? '· 主线' : '· 无尽');

  if (G.runLv !== G._hud.xp) {
    G._hud.xp = G.runLv;
    DOM.runLv.textContent = 'LV ' + G.runLv;
  }
  const xpPct = Math.round(clamp(G.xp / G.xpNeed, 0, 1) * 100);
  DOM.xpFill.style.width = xpPct + '%';

  const on = G.combo >= 2;
  DOM.comboBox.classList.toggle('on', on);
  if (on) {
    const txt = 'x' + comboMult().toFixed(1);
    if (DOM.comboVal.textContent !== txt) DOM.comboVal.textContent = txt;
  }

  const smax = Math.max(1, shieldMax());
  const scur = Math.max(0, G.shield);
  const sig = smax + ':' + scur;
  if (sig !== G._shieldSig) {
    G._shieldSig = sig;
    if (DOM.shieldWrap.children.length !== smax) {
      let h = '';
      for (let i = 0; i < smax; i++) {
        h += '<svg class="shield" viewBox="0 0 24 24"><path d="M12 2.2l7.4 2.8v5.6c0 4.7-3.1 8.5-7.4 10.4C7.7 19.1 4.6 15.3 4.6 10.6V5z" fill="currentColor"/><path d="M12 5.4l4.6 1.7v3.5c0 3-1.9 5.5-4.6 6.9-2.7-1.4-4.6-3.9-4.6-6.9V7.1z" fill="rgba(255,255,255,.28)"/></svg>';
      }
      DOM.shieldWrap.innerHTML = h;
    }
    const pips = DOM.shieldWrap.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('off', i >= scur);
    }
    DOM.shieldWrap.classList.toggle('empty', scur <= 0);
  }

  if (G.boss) {
    if (!DOM.bossWrap.classList.contains('on')) {
      DOM.bossWrap.classList.add('on');
      DOM.bossName.textContent = G.boss.name;
    }
    const pct = Math.max(0, G.boss.hp / G.boss.maxHp) * 100;
    DOM.bossFill.style.width = pct.toFixed(1) + '%';
  } else if (DOM.bossWrap.classList.contains('on')) {
    DOM.bossWrap.classList.remove('on');
  }

  const hint = G.mode === 'play' && G.serve;
  if (DOM.serveHint.classList.contains('show') !== hint) {
    DOM.serveHint.classList.toggle('show', hint);
  }
}

/* =====================================================================
   §11  输入
   ===================================================================== */
function toLogicalX(clientX) {
  const r = DOM.stage.getBoundingClientRect();
  if (!r.width) return 640;
  return (clientX - r.left) / r.width * W;
}

let touchDown = false;
let touchLastX = 0;

canvas.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  AudioSys.init();
  if (G.mode !== 'play') return;
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    touchDown = true;
    touchLastX = e.clientX;
    G.paddle.pointerX = G.paddle.x;
    if (G.serve) launch();
  } else {
    G.paddle.pointerX = toLogicalX(e.clientX);
    if (G.serve) launch();
  }
});

canvas.addEventListener('pointermove', function (e) {
  if (G.mode !== 'play') return;
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    if (!touchDown) return;
    const r = DOM.stage.getBoundingClientRect();
    const dx = r.width ? (e.clientX - touchLastX) / r.width * W : 0;
    touchLastX = e.clientX;
    if (G.paddle.pointerX == null) G.paddle.pointerX = G.paddle.x;
    G.paddle.pointerX += dx;
  } else {
    G.paddle.pointerX = toLogicalX(e.clientX);
  }
});

window.addEventListener('pointerup', function () { touchDown = false; });
window.addEventListener('pointercancel', function () { touchDown = false; });
canvas.addEventListener('pointerleave', function (e) {
  if (e.pointerType === 'touch') touchDown = false;
});

window.addEventListener('keydown', function (e) {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; G.paddle.pointerX = null; e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; G.paddle.pointerX = null; e.preventDefault(); }
  else if (k === ' ' || k === 'Spacebar') {
    e.preventDefault();
    AudioSys.init();
    if (G.mode === 'play' && G.serve) launch();
    else if (G.mode === 'paused') resumeGame();
  } else if (k === 'Escape') {
    if (G.mode === 'play' || G.mode === 'stageclear') pauseGame();
    else if (G.mode === 'paused') resumeGame();
  } else if (k === '1' || k === '2' || k === '3') {
    if (G.mode === 'card') pickCard(parseInt(k, 10) - 1);
  } else if (k === 'm' || k === 'M') {
    toggleSound();
  }
});

window.addEventListener('keyup', function (e) {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
});

function pauseGame() {
  if (G.mode !== 'play' && G.mode !== 'stageclear') return;
  G.prevMode = G.mode;
  G.mode = 'paused';
  refreshTitle();
  openScreen('pauseBox');
  Coach.hide();
  AudioSys.ui();
}

function resumeGame() {
  if (G.mode !== 'paused') return;
  G.mode = G.prevMode || 'play';
  closeScreen();
  AudioSys.ui();
  if (Guide.on) Guide.showStep();
}

function toggleSound() {
  AudioSys.init();
  AudioSys.setMuted(!AudioSys.muted);
  refreshTitle();
  if (G.mode === 'paused') DOM.pauseSound.textContent = '音效：' + (AudioSys.muted ? '关' : '开');
}

document.addEventListener('visibilitychange', function () {
  if (document.hidden && (G.mode === 'play' || G.mode === 'stageclear')) pauseGame();
});

/* =====================================================================
   §12  渲染
   ===================================================================== */
function drawMenuDemo() {
  // 幽灵砖块
  for (let i = 0; i < 16; i++) {
    const col = i % 8;
    const row = (i / 8) | 0;
    const x = 250 + col * 96;
    const y = 150 + row * 46;
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = C(BRICK_COLORS[col % BRICK_COLORS.length], 0.3);
    ctx.beginPath();
    ctx.roundRect(x, y, 84, 34, 5);
    ctx.fill();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = BRICK_COLORS[col % BRICK_COLORS.length];
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 演示球
  for (let i = 0; i < menuDemo.trail.length; i++) {
    const t = menuDemo.trail[i];
    ctx.globalAlpha = (i / menuDemo.trail.length) * 0.25;
    ctx.drawImage(glow('#2ef2ff', true), t.x - 26, t.y - 26, 52, 52);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glow('#2ef2ff'), menuDemo.x - 36, menuDemo.y - 36, 72, 72);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(menuDemo.x, menuDemo.y, 8, 0, Math.PI * 2);
  ctx.fill();

  // 演示挡板
  const w = 190;
  const x = menuDemo.px - w / 2;
  const y = PADDLE_Y - PADDLE_H / 2;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.4;
  ctx.drawImage(glow('#2ef2ff'), x - 30, y - 34, w + 60, 72);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(46,242,255,.4)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, PADDLE_H, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function render() {
  ctx.clearRect(0, 0, W, H);
  const sh = G.shake > 0.4 ? G.shake : 0;
  ctx.save();
  if (sh > 0) ctx.translate((Math.random() * 2 - 1) * sh * 0.5, (Math.random() * 2 - 1) * sh * 0.5);

  Art.background();
  Art.arena();

  if (G.mode === 'menu') {
    drawMenuDemo();
  } else {
    for (let i = 0; i < G.bricks.length; i++) Art.brick(G.bricks[i]);
    if (G.boss) Art.boss(G.boss);
    for (let i = 0; i < G.powerups.length; i++) Art.powerup(G.powerups[i]);
    for (let i = 0; i < G.lasers.length; i++) Art.laser(G.lasers[i]);
    const col = coreOf(G.core).color;
    for (let i = 0; i < G.balls.length; i++) Art.ball(G.balls[i], col);
    Art.paddle();
    FX.render();
  }

  ctx.restore();

  // DOM 闪光
  if (G.flash > 0.001) {
    DOM.flash.style.opacity = Math.min(0.85, G.flash * 0.8).toFixed(3);
  } else if (DOM.flash.style.opacity !== '0') {
    DOM.flash.style.opacity = '0';
  }
}

/* =====================================================================
   §13  主循环与启动
   ===================================================================== */
function fitStage() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  DOM.stage.style.transform = 'scale(' + s + ')';
}
window.addEventListener('resize', fitStage);

function updateMenu(dt) {
  menuDemo.x += menuDemo.dx * menuDemo.speed * dt;
  menuDemo.y += menuDemo.dy * menuDemo.speed * dt;
  if (menuDemo.x < ARENA.x0 + 10) { menuDemo.x = ARENA.x0 + 10; menuDemo.dx = Math.abs(menuDemo.dx); }
  if (menuDemo.x > ARENA.x1 - 10) { menuDemo.x = ARENA.x1 - 10; menuDemo.dx = -Math.abs(menuDemo.dx); }
  if (menuDemo.y < ARENA.y0 + 90) { menuDemo.y = ARENA.y0 + 90; menuDemo.dy = Math.abs(menuDemo.dy); }
  if (menuDemo.y > PADDLE_Y - 30) { menuDemo.y = PADDLE_Y - 30; menuDemo.dy = -Math.abs(menuDemo.dy); }
  menuDemo.px = lerp(menuDemo.px, clamp(menuDemo.x, ARENA.x0 + 110, ARENA.x1 - 110), Math.min(1, dt * 7));
  menuDemo.trail.push({ x: menuDemo.x, y: menuDemo.y });
  if (menuDemo.trail.length > 8) menuDemo.trail.shift();
}

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;

function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  if (dt < 0) dt = 0;

  if (G.mode === 'play' || G.mode === 'stageclear') {
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 10) {
      update(STEP);
      acc -= STEP;
    }
  } else {
    acc = 0;
    if (G.mode === 'over') {
      FX.update(dt);
      G.shake = Math.max(0, G.shake - dt * 30);
      G.flash = Math.max(0, G.flash - dt * 3.4);
      if (G.boss) G.boss.hitFlash = Math.max(0, G.boss.hitFlash - dt * 4);
    }
    if (G.mode === 'menu') {
      updateMenu(dt);
      G.time += dt;
    }
  }

  if (DOM.timeVal) {
    const left = Math.max(0, Math.ceil(G.runLeft));
    if (left !== G._timeShown) {
      G._timeShown = left;
      DOM.timeVal.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      DOM.timeBox.classList.toggle('warn', left <= 30);
    }
  }

  Coach.tick(dt);
  syncHud(false);
  render();
}

/* ---------- 4399 激励视频（两代 SDK 兼容） ---------- */
const Ads = {
  sdk: null,
  remain: -1,
  loading: false,
  v2: null,
  _ad: null,
  _busy: false,

  is4399: function () {
    const h = (location.hostname || '').toLowerCase();
    return /(^|\.)[a-z0-9-]*4399[a-z0-9-]*\.(com|cn)$/i.test(h);
  },

  init: function () {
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

  loadLegacy: function () {
    if (this.loading) return;
    this.loading = true;
    const urls = [
      'https://h.api.4399.com/h5mini-2.0/h5api-interface.php',
      'http://h.api.4399.com/h5mini-2.0/h5api-interface.php'
    ];
    let i = 0;
    const fail = function () { Ads.loading = false; Ads.sdk = 'none'; refreshReviveBtn(); };
    const next = function () {
      if (i >= urls.length) { fail(); return; }
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = function () {
        Ads.loading = false;
        if (window.h5api && typeof window.h5api.playAd === 'function') Ads.sdk = 'h5api';
        else Ads.sdk = 'none';
        refreshReviveBtn();
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
    setTimeout(function () { if (!Ads.sdk) fail(); }, 6000);
  },

  canPlay: function (cb) {
    this.init();
    if (this.sdk === 'demo') { cb(true, 99); return; }
    if (this.sdk === 'h5api') {
      let done = false;
      const fin = function (ok, r) { if (done) return; done = true; clearTimeout(t); cb(ok, r); };
      const t = setTimeout(function () { fin(false, 0); }, 4000);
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

  play: function (cb) {
    this.init();
    if (this._busy) { if (cb) cb(false); return; }
    this._busy = true;
    const done = function (ok) { Ads._busy = false; if (cb) cb(ok); };

    if (this.sdk === 'demo') {
      setTimeout(function () { done(true); }, 1500);
      return;
    }

    if (this.sdk === 'h5api') {
      let settled = false;
      const fin = function (ok) {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        if (ok) Ads.remain = Math.max(0, Ads.remain - 1);
        done(ok);
      };
      const t = setTimeout(function () { fin(false); }, 180000);
      try {
        window.h5api.playAd(function (o) {
          const c = o && o.code;
          if (c === 10001) fin(true);
          else if (c === 10010 || (c && c !== 10000)) fin(false);
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'v2') {
      let settled = false;
      const fin = function (ok) { if (settled) return; settled = true; clearTimeout(t); done(ok); };
      const t = setTimeout(function () { fin(false); }, 180000);
      try {
        if (!this._ad) {
          this._ad = this.v2.createRewardedVideoAd({
            adPlatform: '4399',
            adPosition: 'neonbreaker_reward',
            onComplete: function (r) { fin(!!(r && r.data && r.data.isCompleted)); },
            onError: function () { fin(false); },
            onClose: function () { if (!settled) setTimeout(function () { fin(false); }, 700); }
          });
        }
        if (!this._ad) { fin(false); return; }
        this._ad.load(function (r) {
          if (!r || r.code !== 0) { fin(false); return; }
          Ads._ad.show({ adPosition: 'neonbreaker_reward' }, function (r2) {
            if (!r2 || r2.code !== 0) fin(false);
          });
        });
      } catch (e) { fin(false); }
      return;
    }

    if (this.sdk === 'custom') {
      try { window.NeonAds.play(function (ok) { done(!!ok); }); }
      catch (e) { done(false); }
      return;
    }

    done(false);
  }
};

/* ---------- 事件绑定 ---------- */
function bindUI() {
  DOM.startBtn.addEventListener('click', function () {
    AudioSys.init();
    tutTarget = 'normal';
    if (!Save.tut) { openScreen('tutorial'); return; }
    startRun(false);
  });

  DOM.tutStart.addEventListener('click', function () {
    Save.tut = true;
    store('neonbreaker_tut', '1');
    AudioSys.ui();
    startRun(tutTarget === 'daily');
  });

  DOM.tutSkip.addEventListener('click', function () {
    Save.tut = true;
    store('neonbreaker_tut', '1');
    store('guideDone', 1);
    store('guideStep', 99);
    AudioSys.ui();
    startRun(tutTarget === 'daily');
  });

  if (DOM.continueBtn) DOM.continueBtn.addEventListener('click', function () {
    AudioSys.init();
    AudioSys.ui();
    startRun(false, Save.bestStage);
  });

  DOM.coreBtn.addEventListener('click', function () { AudioSys.ui(); renderCores(); openScreen('cores'); });
  DOM.coreClose.addEventListener('click', function () { AudioSys.ui(); openScreen('title'); });

  DOM.coreGrid.addEventListener('click', function (e) {
    let el = e.target;
    while (el && el !== DOM.coreGrid && !el.getAttribute('data-core')) el = el.parentNode;
    if (!el || el === DOM.coreGrid) return;
    const id = el.getAttribute('data-core');
    const c = coreOf(id);
    if (c.unlock && !Save.ach[c.unlock]) {
      let an = '';
      for (let j = 0; j < ACHS.length; j++) if (ACHS[j].core === c.id) an = ACHS[j].name;
      showToast('完成成就「' + an + '」解锁');
      AudioSys.ui();
      return;
    }
    Save.core = c.id;
    store('neonbreaker_core', Save.core);
    AudioSys.ui();
    renderCores();
    showToast('已装备 · ' + c.name);
  });

  DOM.achBtn.addEventListener('click', function () { AudioSys.ui(); renderAch(); openScreen('achieve'); });
  DOM.achClose.addEventListener('click', function () { AudioSys.ui(); openScreen('title'); });

  DOM.dailyBtn.addEventListener('click', function () { AudioSys.ui(); refreshDaily(); openScreen('dailyBox'); });
  DOM.dailyClose.addEventListener('click', function () { AudioSys.ui(); openScreen('title'); });
  DOM.dailyStart.addEventListener('click', function () {
    AudioSys.init();
    tutTarget = 'daily';
    if (!Save.tut) { openScreen('tutorial'); return; }
    startRun(true);
  });

  DOM.howBtn.addEventListener('click', function () { AudioSys.ui(); openScreen('howto'); });
  DOM.howClose.addEventListener('click', function () { AudioSys.ui(); openScreen('title'); });
  if (DOM.replayGuide) DOM.replayGuide.addEventListener('click', function () {
    Save.tut = false;
    try { localStorage.removeItem('neonbreaker_tut'); } catch (e) { /* ignore */ }
    store('guideDone', 0);
    store('guideStep', 0);
    ['menu', 'cards', 'power', 'shield', 'boss', 'endless', 'result', 'revive'].forEach(function (id) {
      try { localStorage.removeItem('hint_' + id); } catch (e) { /* ignore */ }
    });
    AudioSys.ui();
    openScreen('tutorial');
  });

  DOM.titleSound.addEventListener('click', toggleSound);
  DOM.pauseSound.addEventListener('click', function () {
    toggleSound();
    DOM.pauseSound.textContent = '音效：' + (AudioSys.muted ? '关' : '开');
  });
  DOM.soundBtn.addEventListener('click', function () {
    toggleSound();
    if (G.mode === 'paused') DOM.pauseSound.textContent = '音效：' + (AudioSys.muted ? '关' : '开');
  });

  DOM.pauseBtn.addEventListener('click', pauseGame);
  DOM.resumeBtn.addEventListener('click', resumeGame);
  DOM.quitBtn.addEventListener('click', function () {
    AudioSys.ui();
    finalizeAbandonedRun();
    toMenu();
  });

  DOM.cardRow.addEventListener('click', function (e) {
    let el = e.target;
    while (el && el !== DOM.cardRow && !el.getAttribute('data-i')) el = el.parentNode;
    if (!el || el === DOM.cardRow) return;
    pickCard(parseInt(el.getAttribute('data-i'), 10));
  });

  DOM.againBtn.addEventListener('click', function () {
    AudioSys.ui();
    startRun(G.daily);
  });
  DOM.homeBtn.addEventListener('click', function () { AudioSys.ui(); toMenu(); });

  DOM.resultRevive.addEventListener('click', function () {
    if (G.mode !== 'over' || G.adReviveUsed || Ads._busy) return;
    DOM.resultRevive.disabled = true;
    Ads.play(function (ok) {
      if (!ok) {
        DOM.resultRevive.disabled = false;
        showToast('广告暂不可用，请稍后再试');
        return;
      }
      if (G.mode !== 'over') return;
      G.adReviveUsed = true;
      G.shield = Math.min(shieldMax(), 2);
      G.serve = true;
      G.balls = [];
      G.powerups = [];
      G.combo = 0;
      G.flash = 0.3;
      G.score += 0;
      AudioSys.init();
      AudioSys.setIntensity(1);
      AudioSys.power();
      G.mode = 'play';
      closeScreen();
      showBanner('护盾重启', '恢复 2 层护盾');
      syncHud(true);
      if (Guide.on) Guide.showStep();
    });
  });

  let resetArmed = false;
  let resetTimer = null;
  DOM.resetBtn.addEventListener('click', function () {
    if (!resetArmed) {
      resetArmed = true;
      DOM.resetBtn.textContent = '再点一次确认清除';
      DOM.resetBtn.style.color = '#ff8fa3';
      resetTimer = setTimeout(function () {
        resetArmed = false;
        DOM.resetBtn.textContent = '清除本地记录';
        DOM.resetBtn.style.color = '';
      }, 3000);
      return;
    }
    clearTimeout(resetTimer);
    const keysToClear = [
      'neonbreaker_bestStage', 'neonbreaker_bestScore', 'neonbreaker_totalBricks',
      'neonbreaker_ach', 'neonbreaker_core', 'neonbreaker_daily', 'neonbreaker_tut',
      'guideDone', 'guideStep',
      'hint_menu', 'hint_cards', 'hint_power', 'hint_shield',
      'hint_boss', 'hint_endless', 'hint_result', 'hint_revive'
    ];
    for (let i = 0; i < keysToClear.length; i++) {
      try { localStorage.removeItem(keysToClear[i]); } catch (e) { /* ignore */ }
    }
    try { location.reload(); } catch (e) { /* ignore */ }
  });
}

function initBackLink() {
  let is4399 = false;
  try {
    const h = (location.hostname || '').toLowerCase();
    is4399 = /(^|\.)[a-z0-9-]*4399[a-z0-9-]*\.(com|cn)$/i.test(h);
  } catch (e) { /* ignore */ }
  let inFrame = false;
  try { inFrame = window.top !== window.self; } catch (e) { inFrame = true; }
  if (!is4399 && !inFrame) DOM.backLink.style.display = '';
}

function boot() {
  fitStage();
  initBackLink();
  bindUI();
  refreshTitle();
  refreshDaily();
  openScreen('title');
  DOM.stage.classList.remove('in-game');
  syncHud(true);
  AudioSys.setIntensity(0);
  Ads.init();
  // 首次交互再初始化音频（浏览器自动播放限制）
  window.addEventListener('pointerdown', function once() {
    AudioSys.init();
    window.removeEventListener('pointerdown', once);
  });
  window.addEventListener('keydown', function once() {
    AudioSys.init();
    window.removeEventListener('keydown', once);
  });
  requestAnimationFrame(loop);
}

// 调试接口（控制台可用）
window.NeonBreaker = G;
window.NeonBreakerBuildStage = buildStage;
window.NeonBreakerDamageBrick = damageBrick;
G.startRun = startRun;
G.startStage = startStage;
G.update = update;
G.pickCard = pickCard;
G.launch = launch;
G.toMenu = toMenu;
G.gameOver = gameOver;
G.audio = AudioSys;
G.save = Save;
G.ads = Ads;

boot();
