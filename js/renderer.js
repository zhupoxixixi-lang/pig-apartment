// 《猪猪公寓》Web 移植版 - 资源加载器与 1080p 自适应 Canvas 2D 渲染器
class PigRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.images = new Map();
    this.pending = new Map();
    this.failedCount = 0;
  }

  _loadImage(src) {
    if (this.images.has(src)) return Promise.resolve(true);
    if (this.pending.has(src)) return this.pending.get(src);
    const task = new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        this.images.set(src, img);
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = src;
    }).finally(() => this.pending.delete(src));
    this.pending.set(src, task);
    return task;
  }

  // 共用场景只下载一次。未选择的角色动作、必杀插画和未装备的新装不阻塞开局。
  async prepareHero(id, dressed, onProgress) {
    const assets = window.PIG_ASSETS;
    const urls = new Set();
    const collect = obj => {
      if (!obj || typeof obj !== "object") return;
      if (obj.src?.endsWith(".webp")) urls.add(obj.src);
      else Object.values(obj).forEach(collect);
    };
    collect(assets.maps);
    for (const [name, item] of Object.entries(assets.ui)) {
      if (!/^(cutin|danmu)_/.test(name) || name.endsWith("_" + id)) collect(item);
    }
    for (const group of [assets.sheets, assets.rigs]) {
      for (const [name, parts] of Object.entries(group)) {
        if (!window.PIG_SKINS[name] || name === id) collect(parts);
      }
    }
    if (dressed) {
      for (const src of window.PIG_SKINS[id].files) urls.add(src.replace("assets/", "assets/skins/"));
    }
    const missing = [...urls].filter(src => !this.images.has(src));
    let done = 0;
    const results = await Promise.all(missing.map(async src => {
      let ok = await this._loadImage(src);
      if (!ok && location.protocol !== "file:") ok = await this._loadImage(src);
      onProgress?.(++done, missing.length);
      return ok;
    }));
    return results.filter(ok => !ok).length;
  }

  setSkin(id) {
    this.skinFiles = new Set(window.PIG_SKINS?.[id]?.files);
  }

  getImg(src) {
    if(this.skinFiles?.has(src)){
      const image=this.images.get(src.replace("assets/","assets/skins/"));
      if(image)return image;
    }
    return this.images.get(src) || null;
  }

  // 原版 Unity 各动作剪辑相对 idle 的真实世界高度倍率（避免含大武器/特效帧的技能把人物本体压扁缩小）
  _sheetScaleH(charId, state, lvbuActive) {
    if (charId === "ZXB") {
      if (lvbuActive) {
        if (state === "super") return 2.25;
        if (state === "skill1" || state === "skill2" || state === "dazhao") return 1.66;
        if (state === "attack") return 1.26;
        if (state === "run" || state === "jump") return 1.22;
        return 1.24;
      }
      if (state === "skill1" || state === "skill2") return 1.18;
    } else if (charId === "ZDL") {
      if (state === "skill2" || state === "dazhao") return 1.25;
      if (state === "skill1") return 1.18;
    } else if (charId === "ZYD") {
      if (state === "skill1") return 1.14;
    }
    return 1.0;
  }

  resolveSheet(charId, state, lvbuActive) {
    const sheets = window.PIG_ASSETS.sheets[charId];
    if (!sheets) return null;
    if (charId === "ZXB" && lvbuActive) {
      const map = {
        idle: "lvbu_idle",
        run: "lvbu_run",
        jump: "lvbu_run",
        attack: "lvbu_attack",
        skill1: "lvbu_skill",
        skill2: "lvbu_skill",
        dazhao: "lvbu_skill",
        super: "lvbu_super",
      };
      return sheets[map[state] || "lvbu_idle"] || sheets.lvbu_idle;
    }
    if (charId === "ZSQ") {
      const map = {
        idle: "idle",
        run: "jump",
        jump: "up",
        attack: "kick",
        skill1: "sweep",
        skill2: "down",
        dazhao: "kick",
      };
      return sheets[map[state] || "idle"] || sheets.idle;
    }
    const fallbacks = {
      idle: ["idle"],
      run: ["run", "idle"],
      jump: ["jump", "run", "idle"],
      attack: ["attack", "idle"],
      skill1: ["skill1", "attack", "idle"],
      skill2: ["skill2", "skill1", "attack", "idle"],
      dazhao: ["dazhao", "skill2", "skill1", "attack", "idle"],
      super: ["lvbu_super", "dazhao", "attack", "idle"],
    };
    for (const k of fallbacks[state] || ["idle"]) {
      if (sheets[k]) return sheets[k];
    }
    return Object.values(sheets)[0] || null;
  }

  drawSheetFrame(sheetInfo, frameIdx, x, y, targetH, flipX = false, alpha = 1, tint = null, motion = null) {
    if (!sheetInfo) return;
    const img = this.getImg(sheetInfo.src);
    if (!img) return;
    let idx = ((frameIdx % sheetInfo.frames) + sheetInfo.frames) % sheetInfo.frames;
    // The source finisher includes a transparent frame. Hold the preceding pose.
    const frames=window.PIG_OUTLINES?.[sheetInfo.src];
    while(idx>0 && frames?.[idx]?.length===0)idx--;
    const col = idx % sheetInfo.cols;
    const row = Math.floor(idx / sheetInfo.cols);
    const sx = col * sheetInfo.cw;
    const sy = row * sheetInfo.ch;
    const drawH = targetH;
    const drawW = (sheetInfo.cw / sheetInfo.ch) * drawH;

    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    const mx = motion ? motion.ox || 0 : 0;
    const my = motion ? motion.oy || 0 : 0;
    const mrot = motion ? motion.rot || 0 : 0;
    const msx = motion ? motion.sx || 1 : 1;
    const msy = motion ? motion.sy || 1 : 1;
    const mFlip = motion && motion.flipCycle ? -1 : 1;
    const scaleX=(flipX?-1:1)*msx*mFlip;
    const fit=motion?.bounds ? this._fitPose(motion.bounds,x+mx,y+my,mrot,scaleX,msy,
      [{src:sheetInfo.src,idx,px:0,py:-drawH/2,pw:drawW,ph:drawH,rot:0,psx:1,psy:1}]) : {x:x+mx,y:y+my};
    ctx.translate(fit.x,fit.y);
    if (mrot) ctx.rotate(mrot);
    ctx.scale(scaleX,msy);
    if (tint) ctx.filter = tint;
    ctx.drawImage(img, sx, sy, sheetInfo.cw, sheetInfo.ch, -drawW / 2, -drawH, drawW, drawH);
    ctx.restore();
  }

  // 按角色与技能特性计算适配的肢体动态变形（蓄力/突刺/后坐力/浮空/旋转/落地缓冲）
  _computeSkillMotion(p, S) {
    const m = { ox: 0, oy: 0, rot: 0, sx: 1, sy: 1, flipCycle: false, aura: null };
    const st = p.state;
    const t = p.animTime || 0;
    const dur = Math.max(0.16, p.actionDur || 0.4);
    const u = Math.min(1, t / dur);
    const f = p.facing || 1;
    const cid = p.charId;

    // 1. 通用跳跃拉伸 & 落地缓冲压扁
    if (st === "jump") {
      if (p.vy < -0.1) { m.sx = 0.89; m.sy = 1.13; }
      else if (p.vy > 0.15) { m.sx = 0.92; m.sy = 1.09; }
      return m;
    }
    if (p.landSquash > 0 && (st === "idle" || st === "run")) {
      const sq = p.landSquash / 0.14;
      m.sx = 1 + 0.18 * sq;
      m.sy = 1 - 0.15 * sq;
      return m;
    }
    if (st === "idle") {
      m.sy = 1 + Math.sin(t * 4) * 0.02;
      m.sx = 1 - Math.sin(t * 4) * 0.015;
      return m;
    }
    if (st === "run") {
      m.oy = -Math.abs(Math.sin(t * 14)) * 5 * S;
      m.rot = f * 0.06;
      return m;
    }

    // 2. 八角色专属技能动作适配
    if (cid === "ZYF") {
      if (st === "attack") {
        // 蓄力后仰 -> 爆发前劈
        const swing = u < 0.28 ? -0.14 * (u / 0.28) : 0.20 * Math.sin(((u - 0.28) / 0.72) * Math.PI);
        m.rot = f * swing;
        m.ox = f * (u < 0.28 ? -5 : 12 * Math.sin(u * Math.PI)) * S;
        m.sx = u > 0.28 && u < 0.65 ? 1.12 : 1;
      } else if (st === "skill1") {
        // 旋风斩：高速 360° 陀螺翻转 + 浮空
        // The authored rig already spins. A second mirror would swap hands mid-swing.
        m.oy = (-16 - Math.abs(Math.sin(t * 20)) * 8) * S;
        m.sx = 1.14;
        m.sy = 0.94;
        m.aura = "rgba(255, 92, 122, 0.36)";
      } else if (st === "skill2") {
        // 裂地突刺：低伏高速水平穿刺
        m.rot = f * 0.32;
        m.sx = 1.24;
        m.sy = 0.86;
        m.ox = f * 14 * S;
        m.aura = "rgba(255, 209, 102, 0.36)";
      } else if (st === "dazhao") {
        // 弹一闪：居合低蹲蓄力 -> 闪现凌空爆发
        const draw = t < 0.32;
        m.rot = f * (draw ? -0.22 : 0.26);
        m.sx = draw ? 1.12 : 1.16;
        m.sy = draw ? 0.86 : 1.06;
        m.oy = draw ? 4 * S : -18 * S;
        m.aura = "rgba(255, 214, 74, 0.48)";
      }
    } else if (cid === "ZXX") {
      if (st === "attack") {
        m.rot = f * (u < 0.35 ? -0.18 : 0.24);
        m.sx = u > 0.35 ? 1.16 : 0.94;
        m.ox = f * (u > 0.35 ? 10 : -5) * S;
      } else if (st === "skill1") {
        // 长嗝冲击：深吸气鼓胀 -> 喷射震动后坐
        const inh = t < 0.24;
        m.rot = f * (inh ? -0.26 : 0.24);
        m.sx = inh ? 1.24 : 1.12 + Math.sin(t * 48) * 0.06;
        m.sy = inh ? 1.18 : 0.94 + Math.cos(t * 48) * 0.05;
        m.ox = inh ? -f * 8 * S : f * (10 + Math.sin(t * 55) * 4) * S;
        m.aura = "rgba(58, 224, 195, 0.36)";
      } else if (st === "skill2") {
        // 滑步挑衅：魔性左右摇摆太空步
        m.rot = Math.sin(t * 18) * 0.24;
        m.oy = -Math.abs(Math.cos(t * 18)) * 12 * S;
        m.sx = 1 + Math.sin(t * 18) * 0.08;
        m.aura = "rgba(76, 201, 240, 0.34)";
      } else if (st === "dazhao") {
        // 眉毛舞：疯狂蹦迪摇摆
        m.rot = Math.sin(t * 26) * 0.30;
        m.oy = -Math.abs(Math.sin(t * 22)) * 18 * S;
        m.sx = 1.06 + Math.sin(t * 32) * 0.1;
        m.sy = 1.04 - Math.sin(t * 32) * 0.08;
        m.aura = "rgba(255, 92, 138, 0.44)";
      }
    } else if (cid === "ZYD") {
      if (st === "attack") {
        const beat = Math.sin(u * Math.PI * 2);
        m.ox = f * Math.max(0, beat) * 14 * S;
        m.sx = 1 + Math.max(0, beat) * 0.14;
        m.rot = f * beat * 0.12;
      } else if (st === "skill1") {
        // 法典回旋镖：甩臂旋转投掷
        m.rot = f * (-0.24 + u * 0.52);
        m.sx = u > 0.25 && u < 0.6 ? 1.18 : 1;
        m.ox = f * Math.sin(u * Math.PI) * 12 * S;
      } else if (st === "skill2") {
        // 抗议冲击：逆转裁判指天前冲
        m.rot = f * 0.28;
        m.sx = 1.22;
        m.sy = 0.92;
        m.ox = f * 18 * S;
        m.aura = "rgba(245, 166, 35, 0.40)";
      } else if (st === "dazhao") {
        // 律政先锋：金色圣光浮空召唤法槌
        m.oy = (-16 + Math.sin(t * 10) * 6) * S;
        m.sx = 1.08;
        m.sy = 1.08;
        m.aura = "rgba(255, 209, 102, 0.48)";
      }
    } else if (cid === "ZXB") {
      const lv = p.lvbuTimer > 0;
      if (st === "attack") {
        m.rot = f * (u < 0.3 ? -0.18 : 0.22);
        m.sx = u > 0.3 ? (lv ? 1.20 : 1.12) : 0.94;
        m.sy = u < 0.3 ? 1.12 : 0.95;
        m.ox = f * (u > 0.3 ? 12 : -4) * S;
      } else if (st === "skill1") {
        // 策马三连突刺：3拍节奏突进
        const beat = (t % 0.14) / 0.14;
        m.ox = f * Math.sin(beat * Math.PI) * 20 * S;
        m.sx = 1 + Math.sin(beat * Math.PI) * 0.20;
        m.rot = f * 0.18;
        m.aura = lv ? "rgba(255, 77, 45, 0.44)" : "rgba(255, 92, 138, 0.34)";
      } else if (st === "skill2") {
        // 残影瞬步：高速贴地拉伸
        m.rot = f * 0.26;
        m.sx = 1.28;
        m.sy = 0.84;
      } else if (st === "dazhao") {
        // 吕布无双变身升空爆发
        m.oy = -22 * Math.sin(u * Math.PI) * S;
        m.sx = 1.16;
        m.sy = 1.16;
        m.aura = "rgba(255, 60, 40, 0.56)";
      } else if (st === "super") {
        // 79帧无双终结斩：雷击节拍蓄能 + 终结放大爆发
        const pulse = Math.sin(t * 20) * 0.05;
        m.sx = 1.10 + pulse + (t > 2.0 ? 0.14 : 0);
        m.sy = 1.10 - pulse + (t > 2.0 ? 0.10 : 0);
        m.oy = (-10 + Math.sin(t * 14) * 6) * S;
        m.aura = "rgba(255, 209, 102, 0.52)";
      }
    } else if (cid === "ZDL") {
      if (st === "attack") {
        m.ox = f * Math.sin(u * Math.PI) * 10 * S;
        m.rot = f * Math.sin(u * Math.PI) * 0.12;
      } else if (st === "skill1") {
        // 科学爆破：推掌发射能量球后坐
        m.ox = f * (u < 0.35 ? -8 : 12 * (1 - u)) * S;
        m.sx = u > 0.3 && u < 0.65 ? 1.15 : 1;
        m.aura = "rgba(58, 217, 255, 0.38)";
      } else if (st === "skill2") {
        // 超频疾斩激光束：架炮后仰 + 高频电弧抖动
        m.rot = -f * 0.15;
        m.ox = (-f * 10 + Math.sin(t * 64) * 3.5) * S;
        m.sx = 1.10;
        m.sy = 0.94;
        m.aura = "rgba(0, 229, 255, 0.48)";
      } else if (st === "dazhao") {
        // 科学就是力量：平滑反重力悬浮
        m.oy = (-18 + Math.sin(t * 8) * 7) * S;
        m.aura = "rgba(0, 229, 255, 0.50)";
      }
    } else if (cid === "ZGL") {
      if (st === "attack") {
        m.rot = f * (u < 0.35 ? -0.18 : 0.24);
        m.sy = u < 0.35 ? 1.14 : 0.88;
        m.sx = u > 0.35 ? 1.18 : 0.94;
      } else if (st === "skill1") {
        // 大力丸投掷：高举蓄力抛投
        m.rot = f * (u < 0.4 ? -0.26 : 0.24);
        m.oy = (u < 0.4 ? -8 : 0) * S;
      } else if (st === "skill2") {
        // 逛吃火车头冲锋：前倾猛冲 + 节奏颠簸
        m.rot = f * 0.28;
        m.sx = 1.20 + Math.sin(t * 28) * 0.08;
        m.sy = 0.88 - Math.sin(t * 28) * 0.06;
        m.oy = -Math.abs(Math.sin(t * 28)) * 7 * S;
        m.aura = "rgba(255, 146, 43, 0.42)";
      } else if (st === "dazhao") {
        // 美食狂欢：欢呼起跳
        m.oy = (-14 - Math.abs(Math.sin(t * 14)) * 12) * S;
        m.sx = 1.08;
        m.sy = 1.08;
        m.aura = "rgba(74, 222, 128, 0.44)";
      }
    } else if (cid === "ZDC") {
      if (st === "attack") {
        m.ox = f * Math.sin(u * Math.PI) * 12 * S;
        m.sx = 1 + Math.sin(u * Math.PI) * 0.14;
      } else if (st === "skill1") {
        // 盐汽水高压喷射：后仰稳住水枪 + 高频喷射抖动
        m.rot = -f * 0.16;
        m.ox = (-f * 8 + Math.sin(t * 58) * 3) * S;
        m.sx = 1.08;
        m.sy = 0.95;
        m.aura = "rgba(92, 232, 255, 0.42)";
      } else if (st === "skill2") {
        // 樱花闪避步：轻盈斜掠拉伸
        m.rot = f * 0.24;
        m.sx = 1.24;
        m.sy = 0.86;
        m.aura = "rgba(244, 114, 182, 0.42)";
      } else if (st === "dazhao") {
        // 超高压盐汽水洪流巨炮：凌空稳住后坐力
        m.rot = -f * 0.18;
        m.oy = (-10 + Math.sin(t * 40) * 3) * S;
        m.ox = (-f * 12 + Math.cos(t * 60) * 4) * S;
        m.sx = 1.12;
        m.aura = "rgba(56, 217, 255, 0.52)";
      }
    } else if (cid === "ZSQ") {
      if (st === "attack") {
        // 飞踢突袭：水平凌空飞踢倾角
        m.rot = f * 0.20;
        m.sx = 1.24;
        m.sy = 0.88;
        m.oy = -8 * S;
      } else if (st === "skill1") {
        // 扫堂腿：360° 街舞旋风低扫
        m.flipCycle = Math.cos(t * 26) < 0;
        m.sx = 1.20;
        m.sy = 0.84;
        m.oy = 4 * S;
        m.aura = "rgba(168, 85, 247, 0.42)";
      } else if (st === "skill2") {
        // 极速下砸：上升团身 -> 垂直流星俯冲拉伸 -> 砸地压扁
        if (p.vy < 0) { m.rot = f * t * 14; m.sx = 0.92; m.sy = 0.92; }
        else if (!p.isGround) { m.sx = 0.82; m.sy = 1.28; m.aura = "rgba(168, 85, 247, 0.48)"; }
        else { m.sx = 1.28; m.sy = 0.78; }
      } else if (st === "dazhao") {
        // 暴走连踢：高速闪现多角度狂踢
        m.rot = f * (Math.sin(t * 32) * 0.34);
        m.sx = 1.18;
        m.sy = 0.92;
        m.oy = -10 * S;
        m.aura = "rgba(192, 132, 252, 0.54)";
      }
    }
    return m;
  }

  _sampleRigClip(rigKey, clipKey, animTime) {
    const all = window.PIG_RIG_ANIMS && window.PIG_RIG_ANIMS[rigKey];
    if (!all) return null;
    const clip = all[clipKey] || (clipKey === "super" ? all.dazhao : null);
    if (!clip || !clip.frames || !clip.frames.length) return null;

    const count = clip.frames.length;
    const dur = Math.max(0.05, clip.duration || 0.5);
    const rawT = clip.loop ? ((animTime % dur) + dur) % dur : Math.min(dur, Math.max(0, animTime));
    const fracIdx = (rawT / dur) * (count - (clip.loop ? 0 : 1));
    const i0 = Math.floor(fracIdx) % count;
    const i1 = clip.loop ? (i0 + 1) % count : Math.min(count - 1, i0 + 1);
    const t = fracIdx - Math.floor(fracIdx);
    const f0 = clip.frames[i0] || {};
    const f1 = clip.frames[i1] || {};
    const out = {};
    const keys = new Set([...Object.keys(f0), ...Object.keys(f1)]);
    const bodyName = rigKey === "ZXX" ? "身体1" : "身体";
    let rootDx = 0;
    let rootDy = 0;
    if (f0[bodyName] || f1[bodyName]) {
      const b0 = f0[bodyName] || f1[bodyName];
      const b1 = f1[bodyName] || f0[bodyName];
      rootDx = (b0.dx || 0) + ((b1.dx || 0) - (b0.dx || 0)) * t;
      rootDy = (b0.dy || 0) + ((b1.dy || 0) - (b0.dy || 0)) * t;
    }
    const keptDx = Math.max(-0.4, Math.min(0.4, rootDx * 0.12));
    const keptDy = Math.max(-0.15, Math.min(0.95, rootDy * 0.55));
    const wrapDelta = (a, b) => {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    };

    for (const k of keys) {
      const a = f0[k];
      const b = f1[k];
      if (!a && !b) continue;
      const p0 = a || b;
      const p1 = b || a;
      let dx = (p0.dx || 0) + ((p1.dx || 0) - (p0.dx || 0)) * t;
      let dy = (p0.dy || 0) + ((p1.dy || 0) - (p0.dy || 0)) * t;
      if (f0[bodyName] || f1[bodyName]) {
        dx = dx - rootDx + keptDx;
        dy = dy - rootDy + keptDy;
      }
      let rot = (p0.rot || 0) + wrapDelta(p0.rot || 0, p1.rot || 0) * t;
      const sx = (p0.sx !== undefined ? p0.sx : 1) + ((p1.sx !== undefined ? p1.sx : 1) - (p0.sx !== undefined ? p0.sx : 1)) * t;
      const sy = (p0.sy !== undefined ? p0.sy : 1) + ((p1.sy !== undefined ? p1.sy : 1) - (p0.sy !== undefined ? p0.sy : 1)) * t;
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(rot)) continue;
      dx = Math.max(-1.6, Math.min(1.6, dx));
      dy = Math.max(-0.8, Math.min(1.6, dy));
      const isProp = k.includes("刀") || k.includes("大力丸");
      const minS = isProp ? 0.55 : 0.92;
      const maxS = isProp ? 1.65 : 1.12;
      out[k] = {
        dx,
        dy,
        rot,
        sx: Number.isFinite(sx) ? Math.max(minS, Math.min(maxS, sx)) : 1,
        sy: Number.isFinite(sy) ? Math.max(minS, Math.min(maxS, sy)) : 1,
        active: p0.active !== false,
      };
    }
    return Object.keys(out).length ? out : null;
  }

  _proceduralRigPose(rigKey, state, animTime, S) {
    const walkPhase = animTime * 13;
    const idlePhase = animTime * 3.5;
    const body = { bob: 0, tilt: 0, scaleX: 1, scaleY: 1, partOverride: {} };
    const p = body.partOverride;

    if (state === "run") {
      body.bob = Math.abs(Math.sin(walkPhase)) * 7 * S;
      body.tilt = 0.08;
    } else if (state === "jump") {
      body.bob = 10 * S;
      body.tilt = -0.06;
    } else if (state === "idle") {
      body.bob = Math.sin(idlePhase) * 2.5 * S;
    }

    if (rigKey === "ZYF") {
      const t = Math.min(1, animTime * 4.5);
      if (state === "attack") {
        // J: 锐利斜劈
        const swing = t < 0.3 ? -1.4 * (t / 0.3) : -1.4 + 2.8 * ((t - 0.3) / 0.7);
        body.tilt = t < 0.3 ? -0.1 : 0.18;
        p["刀"] = { rot: swing, ox: Math.sin(t * Math.PI) * 0.10, oy: 0 };
        p["右手上"] = { rot: swing * 0.6 };
        p["右手下"] = { rot: swing * 0.85, ox: Math.sin(t * Math.PI) * 0.06 };
      } else if (state === "skill1") {
        // U: 陀螺旋风斩
        const spin = Math.sin(animTime * 22);
        body.scaleX = Math.cos(animTime * 18) >= 0 ? 1 : -1;
        body.bob = 14 * S + Math.abs(spin) * 6 * S;
        p["刀"] = { rot: -1.3 + animTime * 16, ox: 0.12, oy: -0.02 };
        p["右手上"] = { rot: -0.6, ox: 0.06 };
        p["左手上"] = { rot: 0.9, ox: -0.06 };
      } else if (state === "skill2") {
        // I: 裂地突刺水平穿刺
        body.tilt = 0.34;
        body.bob = 4 * S;
        p["刀"] = { rot: 1.52, ox: 0.24, oy: -0.06 };
        p["右手上"] = { rot: 0.9, ox: 0.14 };
        p["右手下"] = { rot: 1.1, ox: 0.20 };
        p["左脚下"] = { rot: -0.55 };
        p["右脚下"] = { rot: 0.55 };
      } else if (state === "dazhao") {
        // O: 居合拔刀一闪
        const draw = animTime < 0.35;
        body.tilt = draw ? -0.22 : 0.28;
        body.bob = draw ? -4 * S : 12 * S;
        p["刀"] = { rot: draw ? -1.8 : 1.75, ox: draw ? -0.14 : 0.28, oy: draw ? -0.05 : 0.08 };
        p["右手上"] = { rot: draw ? -1.1 : 1.0, ox: draw ? -0.06 : 0.14 };
      }
    } else if (rigKey === "ZXX") {
      if (state === "attack") {
        // J: 搞怪大力拍击
        const t = Math.min(1, animTime * 5);
        body.tilt = t < 0.35 ? -0.18 : 0.22;
        p["手2"] = { rot: t < 0.35 ? -1.3 : 1.45, ox: Math.sin(t * Math.PI) * 0.16, sx: 1.25, sy: 1.25 };
        p["手臂2"] = { rot: t < 0.35 ? -0.9 : 1.1 };
      } else if (state === "skill1") {
        // U: 后仰吸气 -> 前倾长嗝
        const inhale = animTime < 0.22;
        body.tilt = inhale ? -0.26 : 0.28;
        body.scaleX = inhale ? 0.95 : 1.10;
        p["zui2"] = { oy: inhale ? -0.02 : 0.03, sx: inhale ? 0.85 : 1.55, sy: inhale ? 0.85 : 1.65 };
        p["nose"] = { oy: Math.sin(animTime * 28) * 0.02, sx: 1.2, sy: 1.2 };
      } else if (state === "skill2") {
        // I: 魔性滑步挑衅
        body.tilt = Math.sin(animTime * 16) * 0.22;
        body.bob = Math.abs(Math.cos(animTime * 16)) * 9 * S;
        p["nose"] = { oy: Math.sin(animTime * 34) * 0.035, rot: Math.sin(animTime * 24) * 0.28 };
        p["zui2"] = { oy: Math.cos(animTime * 30) * 0.03, rot: Math.cos(animTime * 20) * 0.22 };
        p["手1"] = { rot: Math.sin(animTime * 18) * 1.1 };
        p["手2"] = { rot: -Math.sin(animTime * 18) * 1.1 };
        p["脚1"] = { ox: Math.sin(animTime * 16) * 0.07 };
        p["脚2"] = { ox: -Math.sin(animTime * 16) * 0.07 };
      } else if (state === "dazhao") {
        // O: 狂魔眉毛舞
        body.tilt = Math.sin(animTime * 24) * 0.30;
        body.bob = Math.abs(Math.sin(animTime * 20)) * 14 * S;
        p["nose"] = { oy: Math.sin(animTime * 48) * 0.055, rot: Math.sin(animTime * 36) * 0.42, sx: 1.35, sy: 1.35 };
        p["zui2"] = { oy: -Math.sin(animTime * 42) * 0.045, rot: -Math.sin(animTime * 32) * 0.36, sx: 1.3, sy: 1.3 };
        p["手1"] = { rot: -1.6 + Math.sin(animTime * 26) * 0.8 };
        p["手2"] = { rot: -1.6 - Math.sin(animTime * 26) * 0.8 };
      }
    } else if (rigKey === "ZGL") {
      const t = Math.min(1, animTime * 4);
      if (state === "attack") {
        // J: 重拍砸击
        body.tilt = t < 0.35 ? -0.16 : 0.25;
        p["大力丸"] = { rot: t < 0.35 ? -1.4 : 1.3, ox: t > 0.35 ? 0.16 : -0.05, sy: 1.15 };
        p["手1"] = { rot: t < 0.35 ? -1.1 : 1.2 };
        p["手2"] = { rot: t < 0.35 ? -1.2 : 1.35 };
      } else if (state === "skill1") {
        // U: 投手式抛扔大力丸
        body.tilt = t < 0.4 ? -0.24 : 0.22;
        p["大力丸"] = { ox: t < 0.4 ? -0.12 : 0.20, oy: t < 0.4 ? 0.12 : -0.02, rot: animTime * 14 };
        p["手3"] = { rot: -1.4 + t * 2.6 };
        p["手4"] = { rot: -1.1 + t * 2.1 };
      } else if (state === "skill2") {
        // I: 火车头低头狂冲
        body.tilt = 0.28;
        body.bob = Math.abs(Math.sin(animTime * 26)) * 6 * S;
        p["头发"] = { rot: -0.45 + Math.sin(animTime * 24) * 0.16 };
        p["手1"] = { rot: Math.sin(animTime * 24) * 0.8 };
        p["手2"] = { rot: -Math.sin(animTime * 24) * 0.8 };
      } else if (state === "dazhao") {
        // O: 美食狂欢高举欢呼
        body.bob = 12 * S + Math.abs(Math.sin(animTime * 14)) * 10 * S;
        p["大力丸"] = { oy: 0.18 + Math.sin(animTime * 16) * 0.06, sx: 1.4, sy: 1.4, rot: animTime * 8 };
        p["手1"] = { rot: -1.55 + Math.sin(animTime * 14) * 0.25 };
        p["手2"] = { rot: -1.55 + Math.sin(animTime * 14) * 0.25 };
        p["手3"] = { rot: 1.45 - Math.sin(animTime * 14) * 0.25 };
        p["手4"] = { rot: 1.45 - Math.sin(animTime * 14) * 0.25 };
      }
    }

    return body;
  }

  drawRig(rigKey, x, y, targetH, facing, nativeFacing, state, animTime, S, alpha = 1, flash = false, motion = null) {
    const parts = window.PIG_ASSETS.rigs[rigKey];
    if (!parts || !parts.length) return;
    const ctx = this.ctx;
    const flipX = facing * nativeFacing < 0;

    // 结合原版 Unity 骨骼关键帧与技能专属动作强调（保证每招姿态鲜明）
    const clipPose = this._sampleRigClip(rigKey, state, animTime);
    const proc = this._proceduralRigPose(rigKey, state, animTime, S);

    const mx = motion ? motion.ox || 0 : 0;
    const my = motion ? motion.oy || 0 : 0;
    const mrot = motion ? motion.rot || 0 : 0;
    const msx = motion ? motion.sx || 1 : 1;
    const msy = motion ? motion.sy || 1 : 1;
    const mFlip = motion && motion.flipCycle ? -1 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    const pieces=[];
    if (flash) ctx.filter = "brightness(2.2)";
    else if (motion?.tint) ctx.filter=motion.tint;

    const walkPhase = animTime * 13;
    const idlePhase = animTime * 3.5;

    for (const part of parts) {
      const img = this.getImg(part.src);
      if (!img) continue;
      const nm = part.name;
      const cp = clipPose ? clipPose[nm] : null;
      if (cp && cp.active === false) continue;

      let px = part.dx * targetH;
      let py = -part.dy * targetH;
      const pw = part.ww * targetH;
      const ph = part.hh * targetH;
      let rot = 0;
      let psx = 1;
      let psy = 1;

      if (cp) {
        px += cp.dx * targetH;
        py -= cp.dy * targetH;
        rot = cp.rot;
        psx = cp.sx;
        psy = cp.sy;
      } else {
        const ov = proc.partOverride[nm];
        if (ov) {
          px += (ov.ox || 0) * targetH;
          py -= (ov.oy || 0) * targetH;
          rot = ov.rot || 0;
          psx = ov.sx || 1;
          psy = ov.sy || 1;
        } else {
          if (nm.includes("左脚") || nm.includes("腿1") || nm.includes("脚1")) {
            rot = state === "run" ? Math.sin(walkPhase) * 0.45 : state === "jump" ? 0.35 : 0;
          } else if (nm.includes("右脚") || nm.includes("腿2") || nm.includes("脚2")) {
            rot = state === "run" ? -Math.sin(walkPhase) * 0.45 : state === "jump" ? -0.35 : 0;
          } else if (nm.includes("左手") || nm.includes("手3") || nm.includes("手4") || nm.includes("手臂2")) {
            rot = state === "run" ? -Math.sin(walkPhase) * 0.35 : -Math.sin(idlePhase) * 0.08;
          } else if (nm.includes("右手") || nm.includes("手1") || nm.includes("手2") || nm.includes("手臂1") || nm.includes("刀")) {
            rot = state === "run" ? Math.sin(walkPhase) * 0.35 : Math.sin(idlePhase) * 0.08;
          } else if (nm === "头发") {
            rot = state === "run" ? -0.25 + Math.sin(walkPhase * 2) * 0.12 : Math.sin(idlePhase) * 0.06;
          }
        }
      }

      pieces.push({img,name:nm,src:part.src,px,py,pw,ph,rot,psx:part.flipX?-psx:psx,psy});
    }
    this._joinRig(pieces,rigKey,targetH);
    const front = {ZYF:["刀","右手上","右手下"],ZXX:["zui2"],ZGL:["手4","手3","大力丸"]}[rigKey];
    if(front && !(rigKey==="ZYF" && state==="dazhao")) pieces.sort((a,b)=>Number(front.includes(a.name))-Number(front.includes(b.name)));
    const angle=mrot || (clipPose?0:facing*proc.tilt);
    const ax=(flipX?-1:1)*(clipPose?msx:proc.scaleX*msx)*mFlip;
    const ay=clipPose?msy:proc.scaleY*msy;
    const base=y+my-(clipPose?0:proc.bob);
    const fit=motion?.bounds?this._fitPose(motion.bounds,x+mx,base,angle,ax,ay,pieces):{x:x+mx,y:base};
    ctx.translate(fit.x,fit.y);
    ctx.rotate(angle);
    ctx.scale(ax,ay);
    for(const {img,px,py,pw,ph,rot,psx,psy} of pieces){
      ctx.save();
      ctx.translate(px,py);
      ctx.rotate(rot);
      ctx.scale(psx,psy);
      ctx.drawImage(img,-pw/2,-ph/2,pw,ph);
      ctx.restore();
    }
    ctx.restore();
  }

  // Match both sides of a joint in the animated pose, preserving the authored angles.
  _joinRig(pieces,id,h) {
    const parts=Object.fromEntries(pieces.map(p=>[p.name,p]));
    const attach=(parent,child,x,y,u,v)=>{
      const a=parts[parent],b=parts[child];
      if(!a||!b)return;
      const ac=Math.cos(a.rot),as=Math.sin(a.rot),bc=Math.cos(b.rot),bs=Math.sin(b.rot);
      b.px=a.px+h*(x*ac-y*as-u*bc+v*bs);
      b.py=a.py+h*(x*as+y*ac-u*bs-v*bc);
    };
    if(id==="ZYF"){
      attach("右手上","右手下",.043,.056,-.046,.009);
      attach("右手下","刀",.043,0,.005,.117);
      attach("左手上","左手下",-.013,.076,-.047,.024);
      for(const side of ["左","右"])attach(side+"脚上",side+"脚下",0,.05,0,-.05);
    } else {
      for(const n of [1,2]){
        attach("腿"+n,"脚"+n,0,id==="ZXX" ? .059 : .04,0,id==="ZXX" ? -.056 : -.041);
        if(id==="ZXX")attach("手臂"+n,"手"+n,n===1?-.01:.01,.05,n===1 ? .01 : -.01,-.052);
      }
      if(id==="ZGL"){
        attach("手1","手2",.05,.044,-.05,-.046);
        attach("手4","手3",-.038,.055,.039,-.055);
        attach("手3","大力丸",-.03,.044,0,0);
      }
    }
  }

  // Fit the visible silhouette as a unit. Transparent frame padding is ignored.
  _fitPose(bounds,x,y,angle,ax,ay,pieces) {
    const cos=Math.cos(angle),sin=Math.sin(angle);
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const part of pieces){
      const outline=window.PIG_OUTLINES[part.src]?.[part.idx||0];
      if(!outline)continue;
      const a=Math.cos(part.rot),b=Math.sin(part.rot);
      for(let i=0;i<outline.length;i+=2){
        const u=(outline[i]/128-.5)*part.pw*part.psx;
        const v=(outline[i+1]/128-.5)*part.ph*part.psy;
        const dx=(part.px+u*a-v*b)*ax,dy=(part.py+u*b+v*a)*ay;
        const X=dx*cos-dy*sin,Y=dx*sin+dy*cos;
        left=Math.min(left,X);right=Math.max(right,X);
        top=Math.min(top,Y);bottom=Math.max(bottom,Y);
      }
    }
    return {
      x:Math.max(bounds.left-left,Math.min(x,bounds.right-right)),
      y:Math.max(bounds.top-top,Math.min(y,bounds.floor-bottom))
    };
  }

  drawExcavator(ex, W, H, S) {
    const parts = window.PIG_ASSETS.rigs.Wajueji;
    if (!parts || !parts.length) return;
    const ctx = this.ctx;
    const x = ex.x * W;
    const y = ex.y * H;
    const sizeH = H * 0.36;
    const flipX = ex.dir < 0;
    const clipPose = this._sampleRigClip("Wajueji", "active", ex.time);

    // 地面阴影
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(x, y - 4 * S, sizeH * 0.56, 12 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    if (flipX) ctx.scale(-1, 1);
    const rumble = Math.sin(ex.time * 42) * 3.5 * S;
    ctx.translate(0, rumble);

    for (const part of parts) {
      const img = this.getImg(part.src);
      if (!img) continue;
      const cp = clipPose ? clipPose[part.name] : null;
      let px = part.dx * sizeH;
      let py = -part.dy * sizeH;
      const pw = part.ww * sizeH;
      const ph = part.hh * sizeH;
      let rot = 0;
      if (cp) {
        px += cp.dx * sizeH;
        py -= cp.dy * sizeH;
        rot = cp.rot;
      } else if (part.name === "图层 2" || part.name === "图层 3") {
        rot = Math.sin(ex.time * 16) * 0.34;
      }
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.drawImage(img, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    }
    ctx.restore();
  }

  _enemyWarning(ctx,e,x,y,h,p) {
    ctx.save();
    ctx.translate(x,y-h*.52);
    ctx.scale(h*e.facing,h);
    if(e.shootCd<.52 && !e.moving && e.stunTimer<=0) {
      ctx.strokeStyle="#ff5447";ctx.lineWidth=.026;
      if(e.kind==="sniper" || e.kind==="runner"){
        ctx.setLineDash([.08,.05]);ctx.beginPath();ctx.moveTo(.45,0);
        const distance=(p.x-e.x)*e.facing*ctx.canvas.width/h;
        if(distance>.55){
          ctx.lineTo(distance,e.kind==="sniper"?(p.y-e.y)*ctx.canvas.height/h:0);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.fillStyle="#fff1ad";ctx.beginPath();ctx.arc(.56,.01,.059,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.restore();
  }

  _castAura(ctx, cast, age, x, y, height) {
    const ultimate = cast.key === "O" || cast.key === "L";
    const t = age / (ultimate ? 0.82 : 0.42);
    if (t >= 1) return;
    const dash = cast.key === "I";
    const r = height * (ultimate ? 1.22 : 0.72) * (1 - (1-t)**3 * 0.65);
    ctx.save();
    ctx.translate(x, y - height * 0.42);
    ctx.scale(cast.dir, 1);
    ctx.globalAlpha = (1-t*t)*0.86;
    ctx.shadowColor = cast.color;
    ctx.shadowBlur = height * 0.09;
    ctx.fillStyle = cast.color;
    ctx.strokeStyle = "#fffbe4";
    ctx.lineWidth = height * 0.013;
    if (dash) {
      for (let i=0; i<7; i++) {
        const dy = (i-3)*height*0.12;
        const tail = -r*(1.2 + (i%3)*0.42);
        ctx.beginPath();
        ctx.moveTo(tail,dy);
        ctx.lineTo(0,dy-height*0.04);
        ctx.lineTo(0,dy+height*0.04);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      ctx.scale(1, ultimate ? 0.9 : 0.57);
      ctx.rotate(t*3.8);
      const count = ultimate ? 8 : 3;
      for (let i=0;i<count;i++) {
        ctx.rotate(Math.PI*2/count);
        ctx.beginPath();
        ctx.arc(0,0,r,0,5/count);
        ctx.arc(0,0,r*0.9,5/count,0,true);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(r*0.91,0);
        ctx.lineTo(r*1.1,-r*.06);
        ctx.lineTo(r*(ultimate?1.39:1.2),0);
        ctx.lineTo(r*1.1,r*.06);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawPlayer(p,px,py,pH,S,cam,shadow=null) {
      const ctx=this.ctx, W=this.canvas.width, charDef=p.charDef;
      const motion = this._computeSkillMotion(p, S);

      const margin=Math.ceil(4*S);
      motion.bounds={left:shadow?-Infinity:cam*W+margin,right:shadow?Infinity:(cam+1)*W-margin,top:margin,floor:py};
      if(shadow)motion.tint=shadow.tint;

      // 技能专属周身气场光晕
      if (!shadow && motion.aura) {
        ctx.save();
        const ag = ctx.createRadialGradient(px + motion.ox, py + motion.oy - pH * 0.48, 8 * S, px + motion.ox, py + motion.oy - pH * 0.48, pH * 0.72);
        ag.addColorStop(0, motion.aura);
        ag.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(px + motion.ox, py + motion.oy - pH * 0.48, pH * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (charDef.renderType === "rig") {
        this.drawRig(p.charId, px, py, pH, p.facing, charDef.nativeFacing, p.state, p.animTime, S, shadow?.alpha ?? 1, p.hitFlash > 0, motion);
      } else {
        const sh = this.resolveSheet(p.charId, p.state, p.lvbuTimer > 0);
        const frame = sh
          ? p.state==="super" ? Math.min(sh.frames-1, Math.floor(p.animTime/p.actionDur*sh.frames))
          : sh.loop === false
            ? Math.min(sh.frames - 1, Math.floor((p.animTime / Math.max(0.12, sh.duration)) * sh.frames))
            : Math.floor((p.animTime / Math.max(0.12, sh.duration)) * sh.frames)
          : 0;
        const flip = p.facing * charDef.nativeFacing < 0;
        const tint = p.hitFlash > 0 ? "brightness(2.2)" : null;
        const scH = this._sheetScaleH(p.charId, p.state, p.lvbuTimer > 0);
        this.drawSheetFrame(sh, frame, px, py, pH * scH, flip, shadow?.alpha ?? 1, shadow?.tint ?? tint, motion);
      }
  }

  renderWorld(world) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const S = H / 720;
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    if (world.shake > 0.2) {
      const sx = (Math.random() - 0.5) * world.shake * S;
      const sy = (Math.random() - 0.5) * world.shake * S;
      ctx.translate(sx, sy);
    }

    // 横版推进相机平移（支持 3 区卷轴）
    const camX = world.camX || 0;
    const zones = Math.max(1, Math.round(world.worldWidth || 1));
    ctx.translate(-camX * W, 0);

    // 1. 背景地图（3区无缝拼接，中区水平镜像使地板/墙体自然衔接）
    const mapAsset = window.PIG_ASSETS.maps[world.mapKey];
    const bgImg = mapAsset ? this.getImg(mapAsset.src) : null;
    for (let z = 0; z < zones; z++) {
      if (z + 1 < camX - 0.1 || z > camX + 1.1) continue;
      if (bgImg) {
        ctx.save();
        if (z % 2 === 1) {
          ctx.translate((z + 1) * W, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bgImg, 0, 0, W, H);
        } else {
          ctx.drawImage(bgImg, z * W, 0, W, H);
        }
        // 第 3 区 Boss 殿堂暗红氛围压边
        if (z === zones - 1 && zones > 1) {
          const bossTint = ctx.createLinearGradient(0, 0, 0, H);
          bossTint.addColorStop(0, "rgba(42, 6, 18, 0.22)");
          bossTint.addColorStop(0.65, "rgba(0, 0, 0, 0)");
          bossTint.addColorStop(1, "rgba(180, 28, 40, 0.18)");
          ctx.fillStyle = bossTint;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = "#221c38";
        ctx.fillRect(z * W, 0, W, H);
      }
    }

    // 分区界门光柱（清怪前锁闭红金光墙，清怪后化作开放青金通道）
    if (zones > 1) {
      for (let gate = 1; gate < zones; gate++) {
        const gx = gate * W;
        const locked = world.zoneIndex < gate && !world.zoneCleared && world.zoneIndex === gate - 1;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        if (locked) {
          const pulse = 0.55 + Math.sin(world.time * 7) * 0.22;
          const grad = ctx.createLinearGradient(gx - 28 * S, 0, gx + 28 * S, 0);
          grad.addColorStop(0, "rgba(255, 60, 80, 0)");
          grad.addColorStop(0.5, `rgba(255, 92, 110, ${pulse})`);
          grad.addColorStop(1, "rgba(255, 60, 80, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(gx - 28 * S, 0, 56 * S, H);
          ctx.strokeStyle = `rgba(255, 224, 120, ${pulse})`;
          ctx.lineWidth = 3 * S;
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, H);
          ctx.stroke();
        } else {
          const grad = ctx.createLinearGradient(gx - 12 * S, 0, gx + 12 * S, 0);
          grad.addColorStop(0, "rgba(58, 217, 255, 0)");
          grad.addColorStop(0.5, "rgba(58, 217, 255, 0.22)");
          grad.addColorStop(1, "rgba(58, 217, 255, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(gx - 12 * S, 0, 24 * S, H);
        }
        ctx.restore();
      }
    }

    if (world.mode === "hall") {
      this._renderHallDecor(world, W, H, S);
    }

    if (world.showDebugColliders) {
      const layout = window.PIG_ASSETS.layouts[world.mapKey];
      if (layout) {
        ctx.save();
        for (const p of layout.platforms) {
          ctx.strokeStyle = p.oneWay ? "rgba(58,209,195,0.6)" : "rgba(255,201,74,0.8)";
          ctx.lineWidth = 2 * S;
          ctx.strokeRect(p.x * W, p.y * H, p.w * W, p.h * H);
        }
        ctx.restore();
      }
    }

    // Keep incoming shots, warning markers and the player's feet visible
    // throughout the cut-in. The artwork is anchored to the viewport.
    if (world.cutin?.timer > 0 && !world.stageCleared && !world.playerDead) {
      ctx.save();
      ctx.translate(camX * W, 0);
      this._renderCutin(world.cutin, W, H, S);
      ctx.restore();
    }

    // 2. VFX 后景层 (地裂、蒸汽、尘土、火焰)
    if (window.PigVFX) window.PigVFX.render(ctx, world, W, H, "back");

    // 3. 掉落物
    for (const d of world.drops) {
      const img = this.getImg(window.PIG_ASSETS.ui.power?.src);
      const bob = Math.sin(world.time * 6 + d.x * 20) * 4 * S;
      const dx = d.x * W;
      const dy = d.y * H + bob;
      ctx.save();
      ctx.fillStyle = d.kind === "power" ? "rgba(255,140,66,0.32)" : "rgba(255,215,74,0.32)";
      ctx.beginPath();
      ctx.arc(dx, dy - 14 * S, 19 * S, 0, Math.PI * 2);
      ctx.fill();
      if(d.kind==="heal"){
        ctx.fillStyle="#159168";
        ctx.beginPath();ctx.arc(dx,dy-14*S,15*S,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#f1fff8";
        ctx.fillRect(dx-10*S,dy-17*S,20*S,6*S);
        ctx.fillRect(dx-3*S,dy-24*S,6*S,20*S);
      } else if (img) {
        const s = 36*S;
        ctx.drawImage(img, dx - s / 2, dy - s, s, s);
      }
      ctx.restore();
    }

    // 4. 通用残影队列
    for (const sh of world.shadows) {
      const charDef = window.PIG_DATA.characters.find((c) => c.id === sh.charId);
      const tint = sh.tint || "hue-rotate(-30deg) saturate(2.4)";
      if (!charDef) continue;
      const pose={...sh,charDef,lvbuTimer:sh.lvbuActive?1:0};
      const baseH=H*(sh.charId==="ZSQ" ? .145 : .185);
      this.drawPlayer(pose,sh.x*W,sh.y*H,baseH,S,camX,{alpha:sh.alpha*.55,tint});
    }

    // 5. 小怪
    const visibleEnemies=world.nextWave ? world.enemies.concat(world.nextWave) : world.enemies;
    for (const e of visibleEnemies) {
      if(e.x<camX-.15 || e.x>camX+1.15)continue;
      const ex = e.x * W;
      const ey = e.y * H;
      const eH = H * (e.elite ? 0.135 : 0.115);
      ctx.fillStyle = e.elite ? "rgba(255, 195, 50, 0.36)" : "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(ex, ey - 2 * S, eH * 0.38, 6 * S, 0, 0, Math.PI * 2);
      ctx.fill();

      if(e.rush>0 && !e.dead && !e.stunTimer) MobAttacks.rush(ctx,e,ex,ey,eH);
      if(e.kind==="shot" || !e.kind) {
        const clipKey = e.dead ? "dead" : e.moving ? "move" : "idle";
        const sh = window.PIG_ASSETS.sheets.Jiaozi?.[clipKey] || window.PIG_ASSETS.sheets.Jiaozi?.idle;
        const frame = Math.floor((e.animTime / (sh?.duration || 0.3)) * (sh?.frames || 1));
        const flip = e.facing > 0;
        const alpha = e.dead ? Math.max(0, 1 - e.deadTimer) : 1;
        const tint = e.stunTimer > 0
          ? "hue-rotate(170deg) brightness(1.3)"
          : e.hitFlash > 0
            ? "brightness(2.2)"
            : e.elite
              ? "sepia(0.55) saturate(2.2) hue-rotate(-10deg)"
              : null;
        this.drawSheetFrame(sh, frame, ex, ey, eH, flip, alpha, tint);
      } else {
        MobArt.draw(ctx,e,ex,ey,eH);
      }

      if (!e.dead) {
        this._enemyWarning(ctx,e,ex,ey,eH,world.player);
        const barY=ey-eH*(e.kind==="lob"?1.18:1)-12*S;
        const bw = 50 * S;
        const bh = 6 * S;
        const pct = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = "rgba(0,0,0,0.68)";
        ctx.fillRect(ex - bw / 2, barY, bw, bh);
        ctx.fillStyle = e.elite ? "#ffcf48" : "#ff5c7a";
        ctx.fillRect(ex - bw / 2 + S, barY + S, (bw - 2 * S) * pct, bh - 2 * S);
        if (e.stunTimer > 0) {
          this._drawStunStars(ctx, ex, barY - 8*S, 18 * S, world.time, S);
        }
      }
    }

    if (world.boss && !world.boss.dead) {
      const b=world.boss, bx=b.x*W, by=b.y*H, bH=H*.28;
      BossArt.draw(ctx,b,bx,by,H,this);
      if (b.stunTimer > 0) {
        this._drawStunStars(ctx, bx, by - bH - 12 * S, 36 * S, world.time, S);
      }
    }

    // 7. 猪大力挖掘机召唤阵 & 挖掘机本体
    if (world.callWajueji && world.callWajueji.timer > 0) {
      const cw = world.callWajueji;
      const sh = window.PIG_ASSETS.sheets.CallWajueji?.call;
      if (sh) {
        const prog = 1 - cw.timer / cw.maxTimer;
        const fr = Math.min(sh.frames - 1, Math.floor(prog * sh.frames));
        this.drawSheetFrame(sh, fr, cw.x * W, cw.y * H, H * 0.34, false, 0.95);
      }
    }
    if (world.excavator && world.excavator.timer > 0) {
      this.drawExcavator(world.excavator, W, H, S);
    }

    if (world.mark && !world.boss?.dead) {
      const {x,y,left}=world.mark;
      ctx.save();
      ctx.translate(x*W,y*H);
      ctx.fillStyle="rgba(255,43,42,0.24)";
      ctx.fillRect(-W*.092,-H*.16,W*.184,H*.16);
      ctx.strokeStyle="#ffdf90";
      ctx.lineWidth=4*S;
      ctx.beginPath();
      ctx.ellipse(0,0,W*.092,H*.028,0,0,Math.PI*2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle="#ff4936";
      ctx.fillRect(-W*.092,0,W*.184*(1-left/1.05),7*S);
      ctx.font="900 "+Math.round(44*S)+"px sans-serif";
      ctx.textAlign="center";
      ctx.strokeStyle="#6c141d";
      ctx.lineWidth=6*S;
      ctx.strokeText("!",0,-H*.18);
      ctx.fillStyle="#ffe694";
      ctx.fillText("!",0,-H*.18);
      ctx.restore();
    }
    // 8. 玩家角色
    const p = world.player;
    if (p) {
      const px = p.x * W;
      const py = p.y * H;
      const pH = p.charId === "ZSQ" ? H * 0.145 : H * 0.185;

      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.beginPath();
      ctx.ellipse(px, py - 2 * S, pH * 0.32, 7 * S, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.awakened || p.shields) {
        ctx.save();
        ctx.translate(px,py);
        ctx.strokeStyle=p.shields?"#75ecff":"#ffe197";
        ctx.shadowColor=ctx.strokeStyle;
        ctx.shadowBlur=10*S;
        ctx.lineWidth=3*S;
        ctx.beginPath();
        ctx.ellipse(0,0,pH*.49,pH*.09,0,0,2*Math.PI);
        ctx.stroke();
        if (p.awakened) {
          ctx.fillStyle="#ffdd75";
          ctx.translate(0,-pH*(1.13+0.025*Math.sin(world.time*4)));
          ctx.scale(pH*.12,pH*.12);
          ctx.beginPath();
          ctx.moveTo(-1,-.5);
          for (const [x,y] of [[-.4,0],[0,-.85],[.4,0],[1,-.5],[.76,.6],[-.76,.6]]) ctx.lineTo(x,y);
          ctx.fill();
        }
        ctx.restore();
      }
      if (p.cast) this._castAura(ctx, p.cast, world.time - p.cast.start, px, py, pH);

      // 吕布无双光环
      if (p.lvbuTimer > 0) {
        ctx.save();
        const grad = ctx.createRadialGradient(px, py - pH * 0.5, 10 * S, px, py - pH * 0.5, pH * 0.85);
        grad.addColorStop(0, "rgba(255, 200, 50, 0.52)");
        grad.addColorStop(0.55, "rgba(255, 70, 35, 0.25)");
        grad.addColorStop(1, "rgba(255, 60, 40, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py - pH * 0.5, pH * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 猪神奇暴走雷电光环
      if (p.berserkTimer > 0) {
        ctx.save();
        const grad = ctx.createRadialGradient(px, py - pH * 0.5, 8 * S, px, py - pH * 0.5, pH * 0.82);
        grad.addColorStop(0, "rgba(192, 132, 252, 0.52)");
        grad.addColorStop(1, "rgba(139, 92, 246, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py - pH * 0.5, pH * 0.82, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      this.drawPlayer(p,px,py,pH,S,world.camX||0);
    }

    // 9. 弹幕与投射物
    for (const proj of world.projectiles) {
      const bx = proj.x * W;
      const by = proj.y * H;
      ctx.save();
      ctx.translate(bx, by);
      if (proj.kind === "bossBullet") {
        BossArt.bullet(ctx,proj,world.boss?.form ?? 4,world.time,S);
      } else if (proj.kind === "mobShot") {
        MobAttacks.draw(ctx,proj,H/1080*(proj.mobKind==="fan" || proj.mobKind==="sniper" ? 1.35 : 1.12),world.time);
      } else if (proj.kind === "meatball") {
        const mImg = this.getImg(window.PIG_ASSETS.ui.meatball?.src);
        ctx.rotate(world.time * 8);
        if (mImg) ctx.drawImage(mImg, -17 * S, -17 * S, 34 * S, 34 * S);
      } else if (proj.kind === "zyd_wuqi") {
        // 旋转金光法典回旋镖 + 霓虹符文环
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(0, 0, 4 * S, 0, 0, 42 * S);
        g.addColorStop(0, proj.returning ? "rgba(255,250,190,0.88)" : "rgba(255,205,70,0.74)");
        g.addColorStop(1, "rgba(255,160,20,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 42 * S, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = proj.returning ? "#fff5b8" : "#ffd166";
        ctx.lineWidth = 3 * S;
        ctx.beginPath();
        ctx.arc(0, 0, 30 * S, world.time * 10, world.time * 10 + Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
        const wImg = this.getImg(window.PIG_ASSETS.ui.zyd_wuqi?.src);
        ctx.rotate(world.time * 18 * (proj.returning ? -1 : 1));
        if (wImg) ctx.drawImage(wImg, -24 * S, -24 * S, 48 * S, 48 * S);
      } else if (proj.kind === "power") {
        // 流星/弹跳大力丸：烈焰彗尾 + 发光光晕
        const sc = proj.isMeteor ? 1.6 : proj.bouncesLeft !== undefined ? 1.28 : 1.0;
        const ang = Math.atan2(proj.vy || 0, proj.vx || 1);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.rotate(ang);
        const tail = ctx.createLinearGradient(-72 * S * sc, 0, 12 * S * sc, 0);
        tail.addColorStop(0, "rgba(255, 80, 20, 0)");
        tail.addColorStop(0.6, "rgba(255, 165, 45, 0.76)");
        tail.addColorStop(1, "rgba(255, 250, 180, 0.94)");
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(14 * S * sc, 0);
        ctx.lineTo(-72 * S * sc, -18 * S * sc);
        ctx.lineTo(-56 * S * sc, 0);
        ctx.lineTo(-72 * S * sc, 18 * S * sc);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        const pImg = this.getImg(window.PIG_ASSETS.ui.power?.src);
        ctx.shadowColor = "#ff9e2c";
        ctx.shadowBlur = 18 * S;
        ctx.rotate(world.time * 14);
        const s = 42 * S * sc;
        if (pImg) ctx.drawImage(pImg, -s / 2, -s / 2, s, s);
      } else if (proj.kind === "plasma") {
        // 高能等离子雷电球
        ctx.globalCompositeOperation = "lighter";
        const pulse = 1 + Math.sin(world.time * 40) * 0.18;
        const r = 28 * S * pulse;
        const grad = ctx.createRadialGradient(0, 0, 3 * S, 0, 0, r * 1.85);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.28, "#7ef6ff");
        grad.addColorStop(0.62, "rgba(255, 130, 50, 0.65)");
        grad.addColorStop(1, "rgba(0, 210, 255, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e0ffff";
        ctx.lineWidth = 2.6 * S;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          const a0 = world.time * (k === 0 ? 14 : -11) + k * 2.2;
          ctx.arc(0, 0, r * (0.9 + k * 0.25), a0, a0 + Math.PI * 0.9);
          ctx.stroke();
        }
      } else if (proj.kind === "flameWave") {
        // 吕布烈焰月牙戟波
        ctx.globalCompositeOperation = "lighter";
        const dir = proj.vx >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        ctx.strokeStyle = "#ff4d2d";
        ctx.shadowColor = "#ff7b29";
        ctx.shadowBlur = 26 * S;
        ctx.lineWidth = 18 * S;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(-10 * S, 0, 44 * S, -1.08, 1.08);
        ctx.stroke();
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 9 * S;
        ctx.beginPath();
        ctx.arc(-8 * S, 0, 46 * S, -0.95, 0.95);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3.5 * S;
        ctx.beginPath();
        ctx.arc(-6 * S, 0, 47 * S, -0.78, 0.78);
        ctx.stroke();
      } else if (proj.kind === "salt") {
        ctx.globalCompositeOperation = "lighter";
        const dir = proj.vx >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        const sg = ctx.createLinearGradient(-34 * S, 0, 26 * S, 0);
        sg.addColorStop(0, "rgba(40, 210, 255, 0)");
        sg.addColorStop(0.6, "rgba(110, 240, 255, 0.94)");
        sg.addColorStop(1, "#ffffff");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(0, 0, 32 * S, 11 * S, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (proj.kind === "burp") {
        ctx.globalCompositeOperation = "lighter";
        const prog = 1 - proj.life / Math.max(0.01, proj.maxLife);
        const dir = proj.vx >= 0 ? 1 : -1;
        ctx.scale(dir, 1);
        const r = (24 + prog * 54) * S;
        ctx.strokeStyle = "#3ad1c3";
        ctx.shadowColor = "#4cc9f0";
        ctx.shadowBlur = 22 * S;
        ctx.lineWidth = Math.max(3.5 * S, (12 - prog * 5) * S);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, r, -0.95, 0.95);
        ctx.stroke();
        ctx.strokeStyle = "#e8ffff";
        ctx.lineWidth = 3.5 * S;
        ctx.beginPath();
        ctx.arc(-6 * S, 0, r * 0.84, -0.78, 0.78);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 10. VFX 前景层 (刀光、旋风、光束、气泡、花瓣、漫画文字、法槌)
    if (window.PigVFX) window.PigVFX.render(ctx, world, W, H, "front");

    // 11. 兼容旧粒子队列
    for (const pt of world.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / Math.max(0.001, pt.maxLife));
      if (pt.kind === "ring") {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = (pt.lineWidth || 6) * S;
        ctx.beginPath();
        ctx.arc(pt.x * W, pt.y * H, pt.r * S, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x * W, pt.y * H, pt.size * S, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 12. 伤害飘字
    for (const pop of world.popups) {
      const alpha = Math.min(1, pop.life / 0.45);
      ctx.save();
      ctx.globalAlpha = alpha;
      const fs = Math.round((pop.big ? 36 : 25) * S);
      ctx.font = `900 ${fs}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4.5 * S;
      ctx.strokeStyle = "rgba(15, 8, 22, 0.9)";
      ctx.strokeText(pop.text, pop.x * W, pop.y * H);
      ctx.fillStyle = pop.color || "#ff3b5c";
      ctx.fillText(pop.text, pop.x * W, pop.y * H);
      ctx.restore();
    }

    ctx.restore(); // end camera + shake

    // 13. VFX 全屏层 (一闪斩线、迪斯科灯柱、闪幕)
    if (window.PigVFX) window.PigVFX.render(ctx, world, W, H, "screen");

    // 13.5 造梦西游式右侧闪烁推进箭头 GO ➔
    if (world.zoneCleared && !world.stageCleared && !world.playerDead) {
      this._renderGoArrow(world.time, W, H, S, world.zoneIndex === 1);
    }

  }

  _renderGoArrow(time, W, H, S, isBossNext) {
    const ctx = this.ctx;
    const pulse = 0.65 + 0.35 * Math.sin(time * 8.5);
    const bounce = Math.sin(time * 9) * 12 * S;
    const x = W - 118 * S + bounce;
    const y = H * 0.42;

    ctx.save();
    ctx.globalAlpha = pulse;
    const mainCol = isBossNext ? "#ff5c7a" : "#ffd166";
    const glowCol = isBossNext ? "#ff2e55" : "#ff9b3d";

    // 霓虹箭头体
    ctx.fillStyle = mainCol;
    ctx.strokeStyle = "#1a0c26";
    ctx.lineWidth = 4.5 * S;
    ctx.shadowColor = glowCol;
    ctx.shadowBlur = 22 * S;
    ctx.beginPath();
    ctx.moveTo(x - 42 * S, y - 22 * S);
    ctx.lineTo(x + 6 * S, y - 22 * S);
    ctx.lineTo(x + 6 * S, y - 40 * S);
    ctx.lineTo(x + 56 * S, y);
    ctx.lineTo(x + 6 * S, y + 40 * S);
    ctx.lineTo(x + 6 * S, y + 22 * S);
    ctx.lineTo(x - 42 * S, y + 22 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.font = `900 ${Math.round(24 * S)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#1a0c26";
    ctx.fillText(isBossNext ? "BOSS" : "GO", x - 4 * S, y + 1 * S);
    ctx.restore();
  }

  _drawStunStars(ctx, cx, cy, rx, time, S) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + (i * Math.PI * 2) / 3;
      const sx = cx + Math.cos(a) * rx;
      const sy = cy + Math.sin(a) * rx * 0.32;
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#3a1d0d";
      ctx.lineWidth = 1.5 * S;
      ctx.font = `900 ${Math.round(16 * S)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("★", sx, sy);
    }
    ctx.restore();
  }

  _renderHallDecor(world, W, H, S) {
    const ctx = this.ctx;
    const spots = [
      { key: "spot4", x: 0.08, y: 0.04, phase: 0 },
      { key: "spot3", x: 0.28, y: 0.04, phase: 1.5 },
      { key: "spot1", x: 0.52, y: 0.05, phase: 3.1 },
      { key: "spot2", x: 0.78, y: 0.05, phase: 4.5 },
    ];
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.08 * Math.sin(world.time * 2.4);
    for (const sp of spots) {
      const img = this.getImg(window.PIG_ASSETS.maps[sp.key]?.src);
      if (!img) continue;
      ctx.save();
      ctx.translate(sp.x * W, sp.y * H);
      ctx.rotate(Math.sin(world.time * 1.1 + sp.phase) * 0.08);
      const dw = img.width * 0.7 * S;
      const dh = img.height * 0.7 * S;
      ctx.drawImage(img, -dw * 0.5, 0, dw, dh);
      ctx.restore();
    }
    ctx.restore();

    const portalSheet = window.PIG_ASSETS.sheets.Door?.portal;
    const frame = portalSheet ? Math.floor((world.time / portalSheet.duration) * portalSheet.frames) : 0;
    const hallDoors = [
      { id: "BackChooseDoor", label: "选人", x: 0.07, y: 0.77, color: "#66e6ff" },
      { id: "LevelModeDoor", label: "闯关", x: 0.93, y: 0.77, color: "#ffd56b" },
      { id: "EndlessModeDoor", label: "无尽", x: 0.92, y: 0.34, color: "#ff5c8a" },
    ];
    for (const d of hallDoors) {
      const dx = d.x * W;
      const dy = d.y * H;
      if (portalSheet) {
        this.drawSheetFrame(portalSheet, frame, dx, dy, H * 0.19, false, 0.92);
      }
      ctx.save();
      ctx.font = `800 ${Math.round(16 * S)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      const tw = ctx.measureText(d.label).width + 22 * S;
      const th = 28 * S;
      ctx.fillStyle = "rgba(18, 14, 34, 0.86)";
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 2 * S;
      ctx.beginPath();
      ctx.roundRect(dx - tw / 2, dy - H * 0.22 - th / 2, tw, th, th / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = d.color;
      ctx.fillText(d.label, dx, dy - H * 0.22 + 6 * S);
      ctx.restore();
    }
  }

  _renderCutin(cutin, W, H, S) {
    const ctx = this.ctx;
    const progress = 1 - cutin.timer / cutin.maxTimer;
    const rawSlide = Math.min(1, progress / 0.14);
    const slideIn = 1 - Math.pow(1 - rawSlide, 3);
    const fadeOut = cutin.timer < 0.30 ? cutin.timer / 0.30 : 1;

    ctx.save();
    ctx.globalAlpha = fadeOut * .78;
    ctx.fillStyle = "rgba(8, 6, 18, 0.56)";
    ctx.fillRect(0, 0, W, H);

    const img = cutin.imgKey ? this.getImg(window.PIG_ASSETS.ui[cutin.imgKey]?.src) : null;
    if (img) {
      // 全彩 1080p 斜切动漫必杀插画演出
      const topL = H * 0.13;
      const topR = H * 0.06;
      const botR = H * 0.87;
      const botL = H * 0.94;
      const offsetX = (1 - slideIn) * W * 0.32;
      const zoom = 1.0 + (1 - slideIn) * 0.07 + progress * 0.025;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-10, topL);
      ctx.lineTo(W + 10, topR);
      ctx.lineTo(W + 10, botR);
      ctx.lineTo(-10, botL);
      ctx.closePath();
      ctx.clip();

      ctx.translate(W * 0.5 - offsetX, H * 0.5);
      ctx.scale(zoom, zoom);
      ctx.drawImage(img, -W * 0.5, -H * 0.5, W, H);
      ctx.restore();

      // 上下斜切霓虹亮边
      const accent = cutin.color || "#ffc94a";
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18 * S;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7 * S;
      ctx.beginPath();
      ctx.moveTo(-10, topL);
      ctx.lineTo(W + 10, topR);
      ctx.moveTo(-10, botL);
      ctx.lineTo(W + 10, botR);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.lineWidth = 2.5 * S;
      ctx.beginPath();
      ctx.moveTo(-10, topL + 4 * S);
      ctx.lineTo(W + 10, topR + 4 * S);
      ctx.moveTo(-10, botL - 4 * S);
      ctx.lineTo(W + 10, botR - 4 * S);
      ctx.stroke();
      ctx.restore();
    } else {
      const bandH = H * 0.24;
      const bandY = H * 0.34;
      ctx.fillStyle = "rgba(22, 16, 40, 0.85)";
      ctx.fillRect(0, bandY, W, bandH);
      ctx.fillStyle = cutin.color || "#ffc94a";
      ctx.fillRect(0, bandY, W, 5 * S);
      ctx.fillRect(0, bandY + bandH - 5 * S, W, 5 * S);
      ctx.font = `900 ${Math.round(52 * S)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.strokeStyle = "#14081d";
      ctx.lineWidth = 8 * S;
      ctx.strokeText(cutin.title, W * 0.5, bandY + bandH * 0.58);
      ctx.fillStyle = "#ffe066";
      ctx.fillText(cutin.title, W * 0.5, bandY + bandH * 0.58);
    }

    if (cutin.danmuKey) {
      const dImg = this.getImg(window.PIG_ASSETS.ui[cutin.danmuKey]?.src);
      if (dImg) {
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = fadeOut * 0.7;
        const dx = W * 0.55 - progress * W * 1.1;
        ctx.drawImage(dImg, dx, H * 0.14, W * 0.72, H * 0.72);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

window.PigRenderer = PigRenderer;
