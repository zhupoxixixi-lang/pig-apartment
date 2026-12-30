// 《猪猪公寓》Web 移植版 - 主引擎、物理、AI、存档与 8 角色差异化技能系统
// 忠实还原 REA 反编译自 Assembly-CSharp.dll 的核心玩法、数值与 5 场景流转

const SAVE_KEY = "pigpartment_web_save_v1";

class PigGameEngine {
  constructor() {
    this.canvas = document.getElementById("gameCanvas");
    this.renderer = new PigRenderer(this.canvas);
    this.audio = new PigAudio();

    this.scene = "Menu";
    this.gameMode = "LevelMode"; // LevelMode | EndlessMode
    this.selectedCharId = "ZYF";
    this.stageIndex = 0;
    this.paused = false;
    this.hiddenPaused = false;
    this.rafId = null;
    this.lastTs = 0;
    this.toastTimer = null;

    this.settings = {
      showDebugColliders: false,
    };

    this.saveData = this._loadSave();
    this.selectedCharId = this.saveData.lastChar || "ZYF";
    this.audio.muted = this.saveData.muted === true;
    this.audio.bgmMuted = this.saveData.bgmMuted === true;
    this._syncAudioControls();

    this.keys = {};
    this.touchInput = { left: false, right: false, down: false };
    this.world = this._emptyWorld();

    this._bindDom();
    this._bindInputs();
    this._bindVisibilityPause();
    this._installDialogFallback();
    this._bindOrientation();
  }

  _emptyWorld() {
    return {
      mode: "battle",
      mapKey: "map1",
      worldWidth: 3.0,
      camX: 0,
      camMinX: 0,
      camMaxX: 0,
      walkMinX: 0.04,
      walkMaxX: 0.96,
      zoneIndex: 0,
      zoneCleared: false,
      wavePending: 0,
      time: 0,
      shake: 0,
      hitstopTimer: 0,
      showDebugColliders: false,
      player: null,
      playerDead: false,
      enemies: [],
      boss: null,
      drops: [],
      projectiles: [],
      particles: [],
      vfx: [],
      events: [],
      popups: [],
      shadows: [],
      cutin: null,
      callWajueji: null,
      excavator: null,
      spawnTimer: 1.0,
      huntCount: 0,
      huntTimer: 0,
      bossSpawned: false,
      stageCleared: false,
      doorCooldown: 0,
    };
  }

  _schedule(delay, fn) {
    this.world.events.push({ delay, fn });
  }

  _hitstop(dur = 0.04) {
    this.world.hitstopTimer = Math.max(this.world.hitstopTimer || 0, Math.min(.016,dur*.3));
  }

  _emitShadow(p, tint = "hue-rotate(-30deg) saturate(2.4)", alpha = 0.78) {
    this.world.shadows.push({
      charId: p.charId,
      state: p.state,
      lvbuActive: p.lvbuTimer > 0,
      animTime: p.animTime,
      actionDur: p.actionDur,
      vy: p.vy,
      x: p.x,
      y: p.y,
      facing: p.facing,
      tint,
      alpha,
    });
  }

  _defaultCharSave(charDef) {
    return {
      level: 0,
      hpMax: charDef.stats.hpMax,
      ack: charDef.stats.ack,
      fang: charDef.stats.fang,
      money: 5,
      power: 1,
      mapNum: 0,
    };
  }

  _loadSave() {
    let data = {};
    this.storageReadFailed = false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed?.chars || typeof parsed.chars !== "object" || Array.isArray(parsed.chars)) {
            throw new Error("Invalid save");
          }
          data = parsed;
        } catch {
          // Keep an unreadable original intact before a later autosave replaces it.
          localStorage.setItem(SAVE_KEY + ".recovery", raw);
          this.recoveredSave = true;
        }
      }
    } catch {
      // A read or backup failure must never turn the next autosave into a reset.
      this.storageReadFailed = this.storageFailed = true;
    }
    return this._normalizeSave(data);
  }

  _normalizeSave(data) {
    const {characters, stages} = window.PIG_DATA;
    const count = value => {
      const n = typeof value === "string" ? Number(value) : value;
      return Number.isSafeInteger(n) && n > 0 ? n : 0;
    };
    const chars = {};
    for (const c of characters) {
      const record = data.chars?.[c.id];
      const valid = record && typeof record === "object" && !Array.isArray(record);
      const save = {...this._defaultCharSave(c), ...(valid ? record : {})};
      const stars = {}, times = {};
      for (const {index} of stages) {
        const n = count(save.bestStars?.[index]);
        if (n && n <= 3) stars[index] = n;
        const time = save.bestTimes?.[index];
        if (Number.isFinite(time) && time > 0) times[index] = time;
      }
      save.bestStars = stars;
      save.bestTimes = times;
      save.classicWins = count(save.classicWins) || Number(!!stars[stages.length - 1]);
      save.towerBest = count(save.towerBest);
      save.mapNum = Math.min(stages.length - 1, count(save.mapNum));
      // Older winners had no skin flag. A new run still needs a three-star stage.
      save.skinUnlocked = save.skinUnlocked === true || (save.skinUnlocked == null && save.classicWins > 0)
        || Object.values(stars).includes(3);
      save.skinEquipped = save.skinUnlocked && save.skinEquipped === true;
      chars[c.id] = save;
    }
    return {...data, lastChar: characters.some(c=>c.id===data.lastChar) ? data.lastChar : characters[0].id,
      openLevel: stages.length, chars};
  }

  _mergeProgress(backup) {
    if (this.run || backup?.game !== "PigApartment" || backup.version !== 1 ||
        !window.PIG_DATA.characters.some(c=>backup.chars?.[c.id] && typeof backup.chars[c.id] === "object")) {
      return false;
    }
    const {chars} = this._normalizeSave(backup);
    for (const [id,src] of Object.entries(chars)) {
      const dest = this.getCharSave(id);
      dest.bestStars ||= {};
      dest.bestTimes ||= {};
      for (const key of ["towerBest","classicWins","mapNum"]) dest[key] = Math.max(dest[key] || 0, src[key]);
      if (!this._hasSkin(dest) && src.skinEquipped) dest.skinEquipped = true;
      dest.skinUnlocked = this._hasSkin(dest) || src.skinUnlocked;
      for (const [index,stars] of Object.entries(src.bestStars)) {
        dest.bestStars[index] = Math.max(dest.bestStars[index] || 0, stars);
      }
      for (const [index,time] of Object.entries(src.bestTimes)) {
        dest.bestTimes[index] = Math.min(dest.bestTimes[index] || Infinity, time);
      }
    }
    return true;
  }

  saveNow(silent = false) {
    this.saveData.lastChar = this.selectedCharId;
    this.saveData.muted = this.audio.muted;
    this.saveData.bgmMuted = this.audio.bgmMuted;
    if (this.storageReadFailed) return false;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveData));
    } catch {
      this.storageFailed = true;
      this._storageNotice();
      return false;
    }
    this.storageFailed = false;
    this._storageNotice();
    if (!silent) this.showToast("已存档");
    return true;
  }

  _storageNotice() {
    const badge = document.getElementById("loadBadge");
    const note = this.storageFailed ? "存档不可写 · 进度仅本次有效" :
      this.recoveredSave ? "旧存档无法读取，已备份" :
      this.renderer.failedCount ? (location.protocol === "file:" ?
        "部分图片缺失，请确认已完整解压" : "部分图片加载失败，请刷新重试") : "";
    if (badge && !this.loading) badge.textContent = note;
    if (note && !this.storageWarned) {
      this.storageWarned = true;
      this.showToast(note);
    }
  }

  getCharSave(charId = this.selectedCharId) {
    const def = window.PIG_DATA.characters.find((c) => c.id === charId) || window.PIG_DATA.characters[0];
    if (!this.saveData.chars[def.id]) {
      this.saveData.chars[def.id] = this._defaultCharSave(def);
    }
    return this.saveData.chars[def.id];
  }

  init() {
    const ui = window.PIG_ASSETS.ui;
    const menuEl = document.getElementById("sceneMenu");
    if (ui.menu_bg && menuEl) menuEl.style.backgroundImage = `url('${ui.menu_bg.src}')`;
    const titleImg = document.getElementById("menuTitleImg");
    if (ui.menu_title && titleImg) titleImg.src = ui.menu_title.src;
    this.setScene("Menu");
    this._startLoop();
  }

  async _prepareSelection() {
    const selection = this.selectedCharId;
    const ticket = this.loading = {};
    const loadBadge = document.getElementById("loadBadge");
    const starts = ["btnStartGame","btnTower"].map(id => document.getElementById(id));
    for (const btn of starts) btn.disabled = true;
    loadBadge.textContent = "加载中";
    const failed = await this.renderer.prepareHero(selection, this.getCharSave().skinEquipped, (done, total) => {
      if (this.loading === ticket) loadBadge.textContent = Math.round(done * 100 / total) + "%";
    });
    // 快速切换角色时，仅允许最后一次选择解除开局按钮的禁用状态。
    if (this.loading !== ticket) return;
    this.loading = null;
    this.renderer.failedCount = failed;
    for (const btn of starts) btn.disabled = false;
    this._storageNotice();
  }

  _startLoop() {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const step=1000/120;
    let accumulated=0, hudElapsed=0, samples=0, measured=0;
    // Estimate display cadence from rAF, including idle menu frames.
    const intervals=[];
    let target=60;
    const tick = (ts) => {
      this.rafId=requestAnimationFrame(tick);
      const elapsed=Math.max(0,ts-this.lastTs);
      this.lastTs=ts;
      if(elapsed>0 && !this.hiddenPaused){
        intervals.push(elapsed);
        if(intervals.length===60){
          intervals.sort((a,b)=>a-b);
          const hz=Math.min(120,Math.round(1000/intervals[9]));
          target=Math.max(this.scene==="Menu"?0:target,hz);
          intervals.length=0;
        }
      }
      if(this.paused || this.hiddenPaused || this.portraitBlocked || this.scene!=="Game" || this.world.finalFrame){
        accumulated=hudElapsed=measured=samples=0;
        return;
      }
      measured+=elapsed;
      accumulated+=Math.min(66.67,elapsed);
      if(accumulated<step-.15)return;
      const w=this.world;
      let steps=0;
      while(accumulated>=step-.15 && steps<8){
        accumulated-=step;
        steps++;
        this._updateWorld(1/120);
        if(this.paused || w!==this.world || w.stageCleared || w.playerDead)break;
      }
      if(++samples>=30 || measured>=750){
        this.fps=Math.round(samples*1000/Math.max(measured,1));
        if(!w.stageCleared && !w.playerDead && !this.paused)this._adaptResolution(this.fps,target);
        measured=samples=0;
      }
      this.renderer.renderWorld(this.world);
      w.finalFrame=w.playerDead||w.stageCleared;
      hudElapsed+=steps*step;
      if(hudElapsed>=33 || w.finalFrame){this._updateHud();hudElapsed=0}
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _adaptResolution(fps,target) {
    // Lower only the backing resolution when rendering misses its budget.
    this.slowWindows=fps<target*.90 ? (this.slowWindows||0)+1 : 0;
    this.fastWindows=fps>=target*.97 ? (this.fastWindows||0)+1 : 0;
    const w=this.canvas.width;
    const next=this.slowWindows>=2 ? Math.max(1280,w-320) :
      this.fastWindows>=16 ? Math.min(1920,w+320) : w;
    if(next!==w){
      this.canvas.width=next;
      this.canvas.height=next*9/16;
      this.slowWindows=this.fastWindows=0;
    }
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _bindVisibilityPause() {
    let skipped = false;
    const syncVisibility = () => {
      this.hiddenPaused = document.hidden || skipped;
      if (this.hiddenPaused) {
        this._releaseInputs();
        this.audio.pauseBgm();
      } else {
        this.lastTs = performance.now();
        this.audio.resumeBgm();
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this._canPlay()) this._togglePause();
      syncVisibility();
    });
    const shell = document.querySelector(".stage-shell");
    if (shell) {
      shell.addEventListener("contentvisibilityautostatechange", (e) => {
        skipped = Boolean(e.skipped);
        syncVisibility();
      });
    }
  }

  _bindOrientation() {
    const hint = document.getElementById("rotateHint");
    const portrait = window.matchMedia("(orientation: portrait) and (pointer: coarse)");
    const sync = () => {
      if (portrait.matches) {
        if (this._canPlay()) this._togglePause();
        this.portraitBlocked = true;
        this._releaseInputs();
        // 在原生暂停和帮助弹窗之上显示提示。转回横屏后仍由玩家确认继续。
        if (!hint.open) hint.showModal();
      } else {
        this.portraitBlocked = false;
        if (hint.open) hint.close();
      }
    };
    hint.addEventListener("cancel", e => e.preventDefault());
    hint.addEventListener("close", () => {
      if (portrait.matches) sync();
    });
    portrait.addEventListener("change", sync);
    sync();
  }

  _installDialogFallback() {
    if (!("commandForElement" in HTMLButtonElement.prototype)) {
      for (const btn of document.querySelectorAll('button[command="show-modal"][commandfor]')) {
        btn.addEventListener("click", () => {
          const dlg = document.getElementById(btn.getAttribute("commandfor"));
          if (dlg && !dlg.open) dlg.showModal();
        });
      }
    }
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (e) => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }
  }

  startNewRun(endless = false) {
    this.run = new Challenge(this.selectedCharId,endless);
    const def = window.PIG_DATA.characters.find(c=>c.id===this.selectedCharId);
    this.run.statsBase = {...def.stats,level:1,xp:0,next:30};
    this.tower = endless ? new TowerRun() : null;
    this.stageIndex = 0;
    this.gameMode = endless ? "EndlessMode" : "LevelMode";
    this.saveNow(true);
    this.setScene("Game");
  }

  setScene(sceneName) {
    this.scene = sceneName;
    document.getElementById("toast").classList.remove("show");
    if (sceneName === "Menu") {
      this.run = null;
      this.tower = null;
      this.gameMode = "LevelMode";
    }
    document.getElementById("draft").hidden = true;
    document.getElementById("hudLayer").inert = false;
    document.getElementById("towerTrack").hidden = !this.tower;
    this._releaseInputs();
    this.paused = false;
    document.querySelectorAll(".overlay").forEach((el) => el.classList.remove("active"));
    document.getElementById("hudLayer")?.classList.remove("active");
    document.getElementById("stageClearBanner")?.classList.remove("active");
    document.getElementById("gameOverBanner")?.classList.remove("active");
    document.getElementById("bossBarWrap")?.classList.remove("visible");

    if (sceneName === "Menu") {
      this.world = this._emptyWorld();
      document.getElementById("sceneMenu")?.classList.add("active");
      this._renderMenuCharStrip();
      this.audio.playBgm("bgm_menu");
    } else if (sceneName === "Game") {
      document.getElementById("hudLayer")?.classList.add("active");
      this.audio.playBgm("bgm_game");
      this._enterBattle(this.tower ? this.tower.floor - 1 : this.stageIndex);
    }
  }

  _createPlayerEntity(charId, spawnPos) {
    const charDef = window.PIG_DATA.characters.find((c) => c.id === charId) || window.PIG_DATA.characters[0];
    const save = this.run.statsBase;
    return {
      charId: charDef.id,
      awakened: Boolean(this.getCharSave(charDef.id).classicWins),
      charDef,
      x: spawnPos.x,
      y: spawnPos.y,
      vx: 0,
      vy: 0,
      facing: 1,
      isGround: false,
      jumpCount: 2,
      dropThroughTimer: 0,
      hp: save.hpMax,
      hpMax: save.hpMax,
      ack: save.ack,
      fang: save.fang,
      mp: 3.0,
      state: "idle",
      animTime: 0,
      actionTimer: 0,
      actionDur: 0.4,
      actionKey: null,
      actionHitIds: new Set(),
      hitFlash: 0,
      hurtIframes: 0,
      landSquash: 0,
      wasGround: true,
      dashTimer: 0,
      dashSpeedMult: 2.9,
      dashTint: "hue-rotate(-30deg) saturate(2.4)",
      dashKind: "shadow", // shadow | crimson | steam | petal
      dashHitIds: new Set(),
      shadowEmitTimer: 0,
      lvbuTimer: 0,
      flameEmitTimer: 0,
      berserkTimer: 0,
      slamPending: false,
      slamMult: 0,
      objectionFlip: false,
      cds: { J: 0, U: 0, I: 0, O: 0, L: 0 },
    };
  }

  _clampX(x) {
    const w = this.world;
    return Math.max(w.walkMinX, Math.min(w.walkMaxX, x));
  }

  _screenCenterX() {
    return (this.world.camX || 0) + 0.5;
  }

  _zoneWaveTarget(zoneIdx) {
    return [6,7,7,8,9][this.stageIndex] + zoneIdx;
  }

  _prepareWave(zone,stage) {
    const w=this.world;
    const count=zone===2?2:this._zoneWaveTarget(zone);
    const pending=[];
    for(let i=0;i<count;i++){
      this._spawnEnemy(stage,zone,zone===2 ? i===1 : (zone===1 && i===0 || i===count-2));
      const e=w.enemies.pop();
      e.x=zone+(count===2 ? .4+.42*i : .32+.6*i/(count-1));
      e.minX=Math.max(e.zoneMinX,e.x-.2);
      e.maxX=Math.min(e.zoneMaxX,e.x+.2);
      pending.push(e);
    }
    return pending;
  }

  _startZoneWave(zoneIdx, stage) {
    const w = this.world;
    w.zoneIndex = zoneIdx;
    w.zoneCleared = false;
    w.camMinX = zoneIdx;
    w.camMaxX = zoneIdx;
    w.walkMinX = zoneIdx + 0.04;
    w.walkMaxX = zoneIdx + 0.96;

    if (!this.tower) {
      w.wavePending=0;
      // Leftover loot belongs to the previous room. Clamping it to the new
      // collision bounds would teleport every pickup directly onto the player.
      w.drops.length=0;
      w.enemies=w.nextWave??this._prepareWave(zoneIdx,stage);
      w.nextWave=null;
      document.getElementById("toast").classList.remove("show");
      if(zoneIdx===2)this._spawnBoss(stage,zoneIdx);
      return;
    }
    if (zoneIdx < 2) {
      const total = this.tower?.count ?? this._zoneWaveTarget(zoneIdx);
      const initial = Math.min(3, total);
      w.wavePending = total - initial;
      w.spawnTimer = 1.4;
      for (let i = 0; i < initial; i++) {
        this._spawnEnemy(stage, zoneIdx, (zoneIdx === 1 || this.tower?.elite) && i === 0);
      }
      if (zoneIdx === 1) this.showToast("第2波伏击!");
    } else {
      w.wavePending = 0;
      this._spawnBoss(stage, zoneIdx);
      // Boss 战附带 2 只护卫小怪增强推进压迫感
      this._spawnEnemy(stage, zoneIdx, false);
      this._spawnEnemy(stage, zoneIdx, true);
    }
  }

  _enterBattle(stageIdx) {
    if (!this.run?.alive || this.selectedCharId !== this.run.id ||
        (!this.tower && stageIdx !== this.run.cleared)) return;
    this._releaseInputs();
    document.getElementById("hudLayer").inert = false;
    document.getElementById("bossBarWrap").classList.remove("visible");
    document.getElementById("levelPulse").getAnimations?.().forEach(a => a.cancel());
    const previous = this.world.player;
    this.stageIndex = ((stageIdx % window.PIG_DATA.stages.length) + window.PIG_DATA.stages.length) % window.PIG_DATA.stages.length;
    const stage = window.PIG_DATA.stages[this.stageIndex];
    this.world = this._emptyWorld();
    this.world.mode = "battle";
    this.world.mapKey = stage.mapKey;
    const platforms = window.PIG_ASSETS.layouts[stage.mapKey].platforms;
    this.world.floorY = Math.max(...platforms.filter(p => !p.oneWay).map(p => p.y));
    this.world.showDebugColliders = this.settings.showDebugColliders;
    this.renderer.setSkin?.(this.getCharSave().skinEquipped ? this.selectedCharId : null);
    this.world.player = this._createPlayerEntity(this.selectedCharId, stage.playerSpawn);
    if (this.tower) {
      const t = this.tower, w = this.world, p = w.player;
      w.worldWidth = 1;
      t.apply(p, this.run.statsBase);
      p.hp = t.floor === 1 ? p.hpMax : Math.min(p.hpMax, previous.hp + p.hpMax - previous.hpMax + Math.round(p.hpMax*0.08*(t.ranks.feast||0)));
      p.mp = t.floor === 1 ? 3 : Math.max(1, previous.mp);
      if (t.boss) this._spawnBoss(stage, 0);
      else this._startZoneWave(0, stage);
      document.getElementById("towerTrack").innerHTML = Array.from({length:5}, (_, i) =>
        `<i class="${i === (t.floor-1)%5 ? "here" : i < (t.floor-1)%5 ? "done" : ""}">${i===4?"♛":i===2?"◆":"●"}</i>`).join("");
      document.getElementById("buildInfo").textContent = p.charDef.name + " · " + t.build;
    } else this._startZoneWave(0, stage);
    if (!this.tower) {
      const best = this.getCharSave().bestTimes?.[this.stageIndex];
      document.getElementById("buildInfo").textContent = `${stage.name} · ★★★ ${this._starLimit()} 秒内`
        + (best ? ` · 最快 ${best.toFixed(1)} 秒` : "");
    }
    this._syncSkillIcons();
    this._updateHud();
  }

  _syncSkillIcons() {
    const p = this.world.player;
    if (!p) return;
    const ui = window.PIG_ASSETS.ui;
    const charDef = p.charDef;
    const hudAvatar = document.getElementById("hudAvatar");
    if (ui[charDef.card] && hudAvatar) hudAvatar.src = this._cardSrc(charDef);

    for (const k of ["J", "U", "I", "O", "L"]) {
      const btn = document.getElementById(`btnSkill${k}`);
      if (!btn) continue;
      const sk = charDef.skills[k];
      if (!sk) {
        btn.classList.add("hidden");
        continue;
      }
      if (k === "L") {
        btn.classList.toggle("hidden", !(p.lvbuTimer > 0));
      } else {
        btn.classList.remove("hidden");
      }
      const imgEl = btn.querySelector("img");
      const iconKey = charDef.icons[k];
      if (imgEl && ui[iconKey]) imgEl.src = ui[iconKey].src;
      const tagEl = btn.querySelector(".s-tag");
      if (tagEl) tagEl.textContent = sk.short || sk.name.slice(0, 4);
      btn.title = `${k} · ${sk.name}`;
    }
  }

  _getMoveDir() {
    const right = this.keys.ArrowRight || this.keys.KeyD || this.touchInput.right;
    const left = this.keys.ArrowLeft || this.keys.KeyA || this.touchInput.left;
    return Number(!!right) - Number(!!left);
  }

  // ===== 主物理与战斗循环 =====
  _updateWorld(dt) {
    if (this.paused) return;
    const w = this.world;
    const p = w.player;
    if (!p) return;

    if (w.playerDead || w.stageCleared) {
      w.shake = 0;
      return;
    }
    if (w.shake > 0) w.shake = Math.max(0, w.shake - dt * 42);
    if (w.hitstopTimer > 0) {
      w.hitstopTimer = Math.max(0, w.hitstopTimer - dt);
      dt*=.65;
    }

    w.time += dt;
    if (w.doorCooldown > 0) w.doorCooldown -= dt;
    if (w.cutin && w.cutin.timer > 0) w.cutin.timer -= dt;

    // 定时技能事件队列
    for (let i = w.events.length - 1; i >= 0; i--) {
      const ev = w.events[i];
      ev.delay -= dt;
      if (ev.delay <= 0) {
        w.events.splice(i, 1);
        ev.fn();
      }
    }

    // 冷却与计时器
    for (const k of Object.keys(p.cds)) {
      if (p.cds[k] > 0) p.cds[k] = Math.max(0, p.cds[k] - dt);
    }
    if (p.swordTime > 0) p.swordTime -= dt;
    if (p.tideTime > 0) p.tideTime -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    if (p.hurtIframes > 0) p.hurtIframes -= dt;
    if (p.dropThroughTimer > 0) p.dropThroughTimer -= dt;
    if (p.landSquash > 0) p.landSquash = Math.max(0, p.landSquash - dt);
    if(p.queuedSkill){
      const key=p.queuedSkill;
      if(w.time>p.queueUntil)p.queuedSkill=null;
      else if((key==="I" || p.actionTimer<=.08) && p.cds[key]<=0 && p.mp+1e-6>=p.charDef.skills[key].mp){
        p.queuedSkill=null;
        this.triggerSkill(key);
      }
    }
    const buildingEnergy = p.queuedSkill === "O" && p.mp+1e-6 < p.charDef.skills.O.mp;
    if ((!p.queuedSkill || buildingEnergy) && (this.keys.KeyJ || this.touchInput.attack) && !p.cds.J && p.actionTimer <= 0) this.triggerSkill("J");

    // 吕布无双变身 + 常驻升腾火焰
    if (p.lvbuTimer > 0) {
      p.lvbuTimer -= dt;
      if (p.state==="super" && p.actionTimer>dt) p.lvbuTimer=Math.max(p.lvbuTimer,p.actionTimer-dt);
      p.cds.O = Math.max(p.cds.O,p.lvbuTimer);
      p.flameEmitTimer -= dt;
      if (p.flameEmitTimer <= 0 && window.PigVFX) {
        p.flameEmitTimer = 0.08;
        window.PigVFX.spawnFlame(w, p.x, p.y - 0.04, 2, "#ff4d2d");
      }
      if (p.lvbuTimer <= 0) {
        p.lvbuTimer = 0;
        this._syncSkillIcons();
        this.showToast("无双结束");
      }
    }
    if (p.berserkTimer > 0) {
      p.berserkTimer -= dt;
      if (p.berserkTimer <= 0) p.berserkTimer = 0;
    }

    const moveDir = this._getMoveDir();

    const baseSpeed = 0.30 * p.charDef.stats.speed * (p.lvbuTimer > 0 ? 1.15 : 1.0);

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.facing * baseSpeed * p.dashSpeedMult;
      p.vy = 0;
      p.shadowEmitTimer -= dt;
      if (p.shadowEmitTimer <= 0) {
        p.shadowEmitTimer = 0.04;
        this._emitShadow(p, p.dashTint, 0.82);
        if (window.PigVFX) {
          if (p.dashKind === "steam") {
            window.PigVFX.spawnSteamPuff(w, p.x - p.facing * 0.02, p.y - 0.14, 2);
            window.PigVFX.spawnFlame(w, p.x + p.facing * 0.04, p.y - 0.06, 2, "#ff922b");
          } else if (p.dashKind === "petal") {
            window.PigVFX.spawnPetals(w, p.x, p.y - 0.07, 2, "#ff85b3");
          } else if (p.dashKind === "crimson") {
            window.PigVFX.spawnGroundCrack(w, {
              x: p.x,
              y: p.y,
              color: "#ff3b5c",
              pillarHeight: 0.10,
              pillarWidth: 0.03,
              width: 0.06,
              shards: 3,
              life: 0.28,
            });
          }
        }
      }
      if (p.dashKind === "steam" || p.dashKind === "crimson") {
        const hitMult = p.dashKind === "steam" ? p.charDef.skills.I.mult * 0.55 : p.charDef.skills.I.mult * 0.65;
        for (const e of w.enemies) {
          if (e.dead || p.dashHitIds.has(e.id)) continue;
          if (Math.abs(e.x - p.x) < 0.08 && Math.abs(e.y - p.y) < 0.14) {
            p.dashHitIds.add(e.id);
            this._hitEnemy(e, hitMult, 2.2, 0.4, p.dashKind === "steam" ? "#ff9e2c" : "#ff3b5c");
          }
        }
        if (w.boss && !w.boss.dead && !p.dashHitIds.has(w.boss.id) && Math.abs(w.boss.x - p.x) < 0.11 && Math.abs(w.boss.y - p.y) < 0.22) {
          p.dashHitIds.add(w.boss.id);
          this._hitBoss(hitMult, 0, p.dashKind === "steam" ? "#ff9e2c" : "#ff3b5c");
        }
      }
    } else {
      p.vx = moveDir * baseSpeed;
      // A committed swing keeps its facing. Movement and the next attack still accept reversal.
      if (moveDir !== 0 && p.actionTimer<=0) {
        p.facing = moveDir > 0 ? 1 : -1;
      }
      if (p.charId === "ZDL" && p.state === "dazhao" && p.actionTimer > 2.4) {
        p.vy = -0.16;
      } else {
        p.vy += 1.95 * dt;
      }
    }

    if (p.actionTimer > 0) {
      p.actionTimer -= dt;
      if (p.actionKey) this._applyMeleeHitbox(p.actionKey);
      if (p.actionTimer <= 0) {
        p.actionTimer = 0;
        p.actionKey = null;
        p.actionHitIds.clear();
      }
    }

    const wasGround = p.isGround;
    this._stepPhysics(p, dt, true);

    // 落地尘土 & 猪神奇极速下砸震爆
    if (!wasGround && p.isGround) {
      if (p.slamPending) {
        p.slamPending = false;
        w.shake = 18;
        this._hitstop(0.05);
        this.audio.sfx("rock");
        this.audio.sfx("explosion");
        if (window.PigVFX) {
          window.PigVFX.spawnGroundCrack(w, {
            x: p.x,
            y: p.y,
            color: "#a855f7",
            pillarHeight: 0.26,
            pillarWidth: 0.08,
            width: 0.18,
            shards: 16,
            life: 0.62,
          });
          window.PigVFX.spawnSonicRing(w, {
            x: p.x,
            y: p.y - 0.03,
            fullCircle: true,
            startR: 20,
            endR: 220,
            rings: 2,
            color: "#c084fc",
            life: 0.38,
          });
          window.PigVFX.spawnComicPop(w, {
            x: p.x,
            y: p.y - 0.15,
            text: "轰!",
            color: "#f5d0fe",
            bgColor: "#7e22ce",
            scale: 0.9,
          });
        }
        this._damageArea(p.x, p.y - 0.06, 0.24, 0.18, p.slamMult || 6.5, 0.6, "#c084fc");
      } else if (window.PigVFX) {
        window.PigVFX.spawnDust(w, p.x, p.y, 4, 0);
      }
    }

    const prevState = p.state;
    if (p.actionTimer <= 0) {
      if (!p.isGround) p.state = "jump";
      else if (Math.abs(p.vx) > 0.01) p.state = "run";
      else p.state = "idle";
    }
    if (p.state !== prevState) p.animTime = 0;
    else p.animTime += dt;

    for (let i = w.shadows.length - 1; i >= 0; i--) {
      w.shadows[i].alpha -= dt * 3.0;
      if (w.shadows[i].alpha <= 0) w.shadows.splice(i, 1);
    }

    if (window.PigVFX) window.PigVFX.update(w, dt);

    // ===== 造梦西游式 3 区推进逻辑 =====
    if (w.huntCount > 0 && !w.stageCleared) w.huntTimer += dt;

    // 相机平滑跟随玩家推进
    const targetCam = Math.max(w.camMinX, Math.min(w.camMaxX, p.x - 0.38));
    w.camX += (targetCam - w.camX) * Math.min(1, dt * 8.5);

    const stage = window.PIG_DATA.stages[this.stageIndex];
    if (!w.stageCleared) {
      const aliveCount = w.enemies.filter((e) => !e.dead).length;
      if (w.zoneIndex < 2 && !w.bossSpawned) {
        // 当前分区补兵直到该波全员登场
        if (this.tower && !w.zoneCleared && w.wavePending > 0 && aliveCount < 5) {
          w.spawnTimer -= dt;
          if (w.spawnTimer <= 0) {
            w.spawnTimer = 1.35;
            w.wavePending--;
            const makeElite = w.zoneIndex === 1 && w.wavePending === 1;
            this._spawnEnemy(stage, w.zoneIndex, makeElite);
          }
        }
        // 本区清完 -> 解锁向右推进 GO ➔
        if (!this.tower && !w.zoneCleared && w.wavePending <= 0 && aliveCount === 0) {
          w.nextWave=this._prepareWave(w.zoneIndex+1,stage);
          w.projectiles=w.projectiles.filter(pr=>pr.from==="player");
          w.zoneCleared = true;
          w.camMaxX = w.zoneIndex + 1;
          w.walkMaxX = w.zoneIndex + 1.96;
          this.audio.sfx("clear");
          this.showToast(w.zoneIndex === 0 ? "前进 ➔" : "BOSS 前方 ➔");
        }
        // 玩家踏入下一区 -> 锁屏开战
        if (w.zoneCleared && p.x >= w.zoneIndex + 1.04) {
          this._startZoneWave(w.zoneIndex + 1, stage);
        }
      }
    }

    // 猪大力挖掘机召唤与重砸碾压
    if (w.callWajueji && w.callWajueji.timer > 0) {
      w.callWajueji.timer -= dt;
      if (w.callWajueji.timer <= 0) {
        w.callWajueji = null;
        w.excavator = {
          x: p.facing > 0 ? w.camX + 0.10 : w.camX + 0.90,
          y: w.floorY,
          dir: p.facing,
          timer: 5.0,
          time: 0,
          hitTick: 0,
        };
        w.shake = 16;
        this.audio.sfx("ultimate");
        this.audio.sfx("explosion");
        if (window.PigVFX) {
          window.PigVFX.spawnGroundCrack(w, {
            x: w.excavator.x,
            y: w.excavator.y,
            color: "#ff922b",
            pillarHeight: 0.25,
            pillarWidth: 0.09,
            width: 0.16,
            shards: 14,
          });
        }
      }
    }
    if (w.excavator && w.excavator.timer > 0) {
      const ex = w.excavator;
      ex.timer -= dt;
      ex.time += dt;
      ex.x += ex.dir * 0.24 * dt;
      if (ex.x > w.camX + 0.90) ex.dir = -1;
      if (ex.x < w.camX + 0.10) ex.dir = 1;
      ex.x = Math.max(w.camX + 0.08, Math.min(w.camX + 0.92, ex.x));
      ex.hitTick -= dt;
      if (ex.hitTick <= 0) {
        ex.hitTick = 0.35;
        w.shake = 10;
        this.audio.sfx("rock");
        const impactX = this._clampX(ex.x + ex.dir * 0.09);
        if (window.PigVFX) {
          window.PigVFX.spawnGroundCrack(w, {
            x: impactX,
            y: ex.y,
            color: "#ff922b",
            pillarHeight: 0.16,
            pillarWidth: 0.05,
            width: 0.12,
            shards: 10,
            life: 0.45,
          });
          window.PigVFX.spawnDust(w, impactX, ex.y, 5, ex.dir);
          window.PigVFX.spawnSteamPuff(w, ex.x - ex.dir * 0.04, ex.y - 0.18, 1);
        }
        this._damageArea(ex.x + ex.dir * 0.06, ex.y - 0.12, 0.22, 0.28, p.charDef.skills.O.mult * 0.72, 0.25, "#ff922b");
      }
    }

    if (!w.stageCleared && !w.boss?.dead) {
      this._updateEnemies(dt);
      this._updateBoss(dt);
      this._updateProjectiles(dt);
      if (p.isGround && p.dashTimer<=0 && p.berserkTimer<=0 && !w.stageCleared) {
        // Preserve intentional passes. Separate grounded bodies without moving the player into a wall.
        for (const other of [...w.enemies,w.boss]) {
          if(!other || other.dead || other.rush>0 || Math.abs(other.y-p.y)>.05)continue;
          const gap=other===w.boss ? .065 : .046;
          const dx=other.x-p.x;
          if(Math.abs(dx)>=gap)continue;
          const dir=Math.sign(dx)||p.facing;
          const min=other.zoneMinX??w.walkMinX, max=other.zoneMaxX??w.walkMaxX;
          const target=p.x+gap*dir;
          other.x=Math.max(min,Math.min(max,target));
          if(other.x!==target){
            p.x=this._clampX(other.x-gap*dir);
            p.physicsX=p.x;
          }
        }
      }
    }
    if (this.tower && !w.wavePending && !w.enemies.some(e => !e.dead) && (!w.boss || w.boss.dead) && p.hp > 0) {
      w.cutin = null;
      this.tower.draft(this);
      return;
    }
    if (p.hp>0) this._updateDrops(dt);
    this._updateParticlesAndPopups(dt);

    if (p.hp <= 0 && !w.playerDead) {
      p.hp = 0;
      w.playerDead = true;
      this.audio.sfx("hurt");
      this._showRunResult(false);
    }
  }

  _showRunResult(retired) {
    const w = this.world, t = this.tower;
    if (!this.run?.alive || (retired && !t?.offers.length)) return;
    this.run.alive = false;
    this._releaseInputs();
    document.getElementById("hudLayer").inert = true;
    document.getElementById("toast").classList.remove("show");
    document.getElementById("draft").hidden = true;
    if (t) t.offers = [];
    document.getElementById("gameOverTitle").textContent = retired ? "本局完成" : "阵亡";
    document.getElementById("gameOverBanner").classList.toggle("retired",retired);
    const summary = t
      ? (retired ? `通过 ${t.floor} 层` : `止步第 ${t.floor} 层`) +
        ` · 击杀 ${t.kills + (retired ? 0 : w.huntCount)} · 最高通过 ${this.getCharSave().towerBest || 0} 层`
      : `第 ${this.stageIndex + 1} 关 · 击杀 ${w.huntCount} · 本局 ★ ${this.run.stars}/15`;
    document.getElementById("gameOverDesc").textContent = summary +
      (this.storageFailed ? " · 未能写入存档" : "");
    document.getElementById("gameOverBanner").classList.add("active");
    this._focusResult(document.getElementById(retired ? "btnDeadMenu" : "btnRetryRun"));
  }

  _focusResult(button) {
    // Don't let an ongoing Space jump activate the newly focused choice.
    this.ignoreJumpUntil = Date.now() + 350;
    button.focus({preventScroll:true});
  }

  _stepPhysics(ent, dt, isPlayer = false) {
    const w = this.world;
    const layout = window.PIG_ASSETS.layouts[w.mapKey];
    const prevY = ent.y;
    const prevX = ent.physicsX ?? ent.x;
    ent.x += ent.vx * dt;
    ent.y += ent.vy * dt;

    // 3 区横版边界约束（移除中间过渡墙体，仅保留当前活动区左右边界）
    const minX = isPlayer ? w.walkMinX : Math.max(w.walkMinX, (ent.zoneMinX !== undefined ? ent.zoneMinX : w.walkMinX));
    const maxX = isPlayer ? w.walkMaxX : Math.min(w.walkMaxX, (ent.zoneMaxX !== undefined ? ent.zoneMaxX : w.walkMaxX));
    ent.x = Math.max(minX, Math.min(maxX, ent.x));

    // 多区无缝平台碰撞（奇数区水平镜像对应镜像地图画面）
    const tileIdx = Math.max(0, Math.min(2, Math.floor(ent.x)));
    let localX = tileIdx % 2 === 1 ? 1 - (ent.x - tileIdx) : ent.x - tileIdx;

    let stepTop = Infinity;
    if(isPlayer && layout){
      // Solid ledges only. Zone boundaries remain passable after the wave clears.
      const height=ent.charId==="ZSQ" ? .13 : .16;
      const half=.018;
      for(const ledge of layout.platforms){
        if(ledge.oneWay || ledge.y>.76)continue;
        const left=tileIdx+(tileIdx%2 ? 1-ledge.x-ledge.w : ledge.x)-half;
        const right=left+ledge.w+2*half;
        const bottom=ledge.y+ledge.h;
        if(ent.x<=left || ent.x>=right)continue;
        // The living room stairs have tiny gaps between neighbouring treads.
        // Step up only from a supporting platform, never from below in midair.
        const rise = prevY - ledge.y;
        if (rise > .028 && rise <= .072 && (prevX <= left || prevX >= right) &&
            ent.vy >= 0 && ent.vy < .06 && ent.dropThroughTimer <= 0 &&
            (ent.isGround || layout.platforms.some(p =>
              Math.abs(prevY-p.y)<.001 && localX>=p.x-.033 && localX<=p.x+p.w+.033))) {
          stepTop = Math.min(stepTop, ledge.y);
        } else if(prevY-height>=bottom-.001 && ent.y-height<bottom && ent.vy<0){
          ent.y=bottom+height;
          ent.vy=0;
        } else if(prevY>ledge.y+.028 && ent.y-height<bottom-.001 && ent.y>ledge.y){
          if(prevX<=left)ent.x=Math.max(minX,left);
          else if(prevX>=right)ent.x=Math.min(maxX,right);
          else if(ent.berserkTimer>0 || prevY<bottom+height-.001){
            // A teleport can start inside a ledge. Resolve to the nearest free surface.
            ent.y=ent.y-ledge.y<bottom+height-ent.y ? ledge.y : bottom+height;
            ent.vy=0;
          }
        }
      }
      localX=tileIdx%2 ? 1-(ent.x-tileIdx) : ent.x-tileIdx;
    }
    ent.isGround = false;
    if (layout && layout.platforms && ent.vy >= 0) {
      let landing=stepTop;
      for (const plat of layout.platforms) {
        if (localX < plat.x - 0.018 || localX > plat.x + plat.w + 0.018) continue;
        if (plat.oneWay && isPlayer && ent.dropThroughTimer > 0) continue;
        const topY = plat.y;
        if (ent.dropTo && topY < ent.dropTo - 0.08) continue;
        if (prevY <= topY + 0.028 && ent.y >= topY - 0.005) {
          landing=Math.min(landing,topY);
        }
      }
      if(Number.isFinite(landing)){
        ent.dropTo=0;
        ent.y=landing;
        ent.vy=0;
        ent.isGround=true;
        if(isPlayer)ent.jumpCount=2;
      }
    }

    if (ent.y > 0.95) {
      ent.dropTo = 0;
      ent.y = 0.95;
      ent.vy = 0;
      ent.isGround = true;
      if (isPlayer) ent.jumpCount = 2;
    }
    if (ent.y < 0.10) {
      ent.y = 0.10;
      if (ent.vy < 0) ent.vy = 0;
    }
    if (isPlayer) {
      if (!ent.wasGround && ent.isGround) {
        ent.landSquash = 0.14;
        if (window.PigVFX) window.PigVFX.spawnDust(this.world, ent.x, ent.y, 4, 0);
      }
      ent.wasGround = ent.isGround;
      ent.physicsX=ent.x;
    }
  }

  _spawnEnemy(stage, zoneIdx = this.world.zoneIndex || 0, elite = false) {
    const pt = stage.spawnPoints[Math.floor(Math.random() * stage.spawnPoints.length)];
    const st = this.tower?.stats(false) ?? this.run.stats(this.stageIndex,false);
    // 避开出生贴脸：尽量刷在区域中后段
    const localX = Math.max(0.36, Math.min(0.92, zoneIdx % 2 === 1 ? 1 - pt.x : pt.x));
    const wx = zoneIdx + localX + (Math.random() - 0.5) * 0.04;
    const packs = [
      ["runner","shot","lob"], ["fan","runner","sniper","shot"],
      ["lob","fan","guard","runner"], ["sniper","guard","lob","fan","runner"],
      ["guard","sniper","fan","runner","lob","shot"]
    ];
    const pack=packs[this.stageIndex];
    const kind=pack[(this.world.spawnSerial||0)%pack.length];
    this.world.spawnSerial=(this.world.spawnSerial||0)+1;
    const hpMult = (this.tower?1:.92) * (elite ? 1.4 : 1) * (kind==="guard"?1.28:kind==="sniper"?0.8:0.94);
    this.world.enemies.push({
      id: Math.random().toString(36).slice(2),
      elite,kind,
      zoneMinX: zoneIdx + 0.04,
      zoneMaxX: zoneIdx + 0.96,
      x: Math.max(zoneIdx + 0.08, Math.min(zoneIdx + 0.94, wx)),
      y: pt.y,
      vx: 0,
      vy: 0,
      minX: Math.max(zoneIdx + 0.06, wx - 0.22),
      maxX: Math.min(zoneIdx + 0.94, wx + 0.22),
      facing: -1,
      speed: kind==="guard"?0.072:elite?0.13:0.10,
      hp: Math.round(st.hp * hpMult),
      maxHp: Math.round(st.hp * hpMult),
      ack: +(st.ack * (elite ? 1.2 : 1.0)).toFixed(1),
      fang: st.fang,
      animTime: Math.random(),
      moving: true,
      shootCd: 1.4 + Math.random() * 1.4,
      hitFlash: 0,
      stunTimer: 0,
      dead: false,
      deadTimer: 0,
    });
  }

  _spawnBoss(stage, zoneIdx = 2) {
    const st = this.tower?.stats(true) ?? this.run.stats(this.stageIndex,true);
    const bx = zoneIdx + stage.bossSpawn.x;
    const form=this.tower ? (this.tower.floor/5-1)%5 : this.stageIndex;
    const name=["爆椒拳王","青芥双枪","紫苏术士","冰盐统领","辣酱大魔王"][form];
    document.getElementById("toast").classList.remove("show");
    document.getElementById("bossName").textContent=name;
    this.world.bossSpawned = true;
    this.world.boss = {
      id: "boss_lajiang",form,name,
      zoneMinX: zoneIdx + 0.06,
      zoneMaxX: zoneIdx + 0.94,
      x: bx,
      y: stage.bossSpawn.y,
      vx: 0,
      vy: 0,
      zuoX: zoneIdx + 0.16,
      youX: zoneIdx + 0.88,
      facing: -1,
      speed: 0.11,
      hp: st.hp,
      maxHp: st.hp,
      ack: st.ack,
      fang: st.fang,
      animTime: 0,
      isSkilling: false,
      skillTimer: 2.0,
      burstQueue: [],
      hitFlash: 0,
      stunTimer: 0,
      dead: false,
    };
    this.world.shake = 18;
    this.audio.sfx("boss");
    this.audio.playBgm("bgm_boss");
    if (window.PigVFX) {
      window.PigVFX.spawnFlash(this.world, "#ff3b30", 0.34, 0.28);
      window.PigVFX.spawnGroundCrack(this.world, {
        x: bx,
        y: stage.bossSpawn.y,
        color: "#ff3b30",
        pillarHeight: 0.38,
        pillarWidth: 0.11,
        width: 0.20,
        shards: 18,
      });
    }
    document.getElementById("bossBarWrap")?.classList.add("visible");

  }

  _enemyAttack(e,p) {
    e.firedAt=e.animTime;
    const w=this.world;
    const fire=(vx,vy,gravity=0)=>w.projectiles.push({
      from:"enemy",kind:e.kind==="shot"?"meatball":"mobShot",mobKind:e.kind,x:e.x,y:e.y-0.055,vx,vy,gravity,
      ack:e.ack,life:2.2,maxLife:2.2
    });
    const dir=e.facing;
    switch(e.kind) {
      case "runner": e.rush=0.36; e.rushDir=dir; break;
      case "lob": fire((p.x-e.x)/0.7,(p.y-e.y-0.02)/0.7-0.56,1.6); break;
      case "fan": for(const angle of [-0.19,0,0.19]) fire(dir*0.24,angle); break;
      case "sniper": {
        const time=Math.max(0.18,Math.abs(p.x-e.x)/0.52);
        fire((p.x-e.x)/time,(p.y-e.y-0.015)/time);
        break;
      }
      case "guard": e.guard=1.1; fire(dir*0.18,0); break;
      default: fire(dir*0.26,0);
    }
    if(e.elite) this._schedule(0.4,()=>{
      if(!e.dead && !w.stageCleared && e.stunTimer<=0) fire(dir*0.29,0);
    });
  }

  _updateEnemies(dt) {
    const w = this.world;
    const p = w.player;
    for (let i = w.enemies.length - 1; i >= 0; i--) {
      const e = w.enemies[i];
      e.animTime += dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      if (e.dead) {
        e.deadTimer += dt;
        if (e.deadTimer >= 0.7) w.enemies.splice(i, 1);
        continue;
      }

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.vx = 0;
        e.moving = false;
        e.vy += 1.95 * dt;
        this._stepPhysics(e, dt, false);
        continue;
      }

      // 近战角色走到高台下方时，引怪跳下，避免空能量卡在最后一只。
      if (e.isGround && p.y - e.y > 0.14 && Math.abs(p.x - e.x) < 0.32) {
        e.chaseTime = (e.chaseTime || 0) + dt;
        if (e.chaseTime > 1.15) {
          e.dropTo = p.y;
          e.y += 0.035;
          e.vy = 0.2;
          e.chaseTime = 0;
        }
      } else e.chaseTime = 0;
      const dist = Math.hypot(e.x - p.x, e.y - p.y);
      const range=e.kind==="sniper"?0.48:e.kind==="lob"?0.36:this.tower?Math.min(0.4,0.24+this.tower.floor*0.004):0.24;
      if(e.guard>0) e.guard-=dt;
      if(e.rush>0) {
        e.rush-=dt;
        e.vx=e.rushDir*0.68;
        e.moving=true;
      } else if (dist<range && Math.abs(e.y-p.y)<0.21) {
        e.moving=false;
        e.vx=0;
        e.facing=p.x<e.x?-1:1;
        e.shootCd-=dt;
        if(e.shootCd<=0) {
          e.shootCd=this.tower?Math.max(1.35,2.1-this.tower.floor*0.015):2.1;
          this._enemyAttack(e,p);
        }
      } else {
        e.moving = true;
        e.vx = e.facing * e.speed;
        if (e.x <= e.minX) e.facing = 1;
        if (e.x >= e.maxX) e.facing = -1;
      }

      e.vy += 1.95 * dt;
      this._stepPhysics(e, dt, false);

      if (dist < 0.055 && (e.rush>0 || p.actionTimer <= 0) && p.dashTimer <= 0 && p.hurtIframes <= 0) {
        if(e.rush>0)window.PigVFX?.spawnHitSparks(w,p.x,p.y-.055,"#ff8048",6,e.rushDir);
        this._hurtPlayer(Math.max(1, Math.round(e.ack)));
      }
    }
  }

  _updateBoss(dt) {
    const w = this.world;
    const b = w.boss;
    const p = w.player;
    if (!b || b.dead) return;

    if (this.tower ? this.tower.floor>=10 : this.stageIndex>=2) {
      b.markTimer = (b.markTimer ?? (this.tower ? 2.2 : 3.2)) - dt;
      if (b.markTimer<=0) {
        b.markTimer = this.tower ? Math.max(2.3,4.5-this.tower.floor*0.06) : 5.2-this.stageIndex*0.45;
        w.mark = {x:p.x,y:p.y,left:1.05};
      }
      if (w.mark && (w.mark.left-=dt)<=0) {
        const {x,y} = w.mark;
        w.mark = null;
        window.PigVFX?.spawnGroundCrack(w,{x,y,color:"#ff453d",width:0.17,pillarHeight:0.22,pillarWidth:0.08,shards:9});
        if (Math.abs(p.x-x)<0.092 && Math.abs(p.y-y)<0.16 && p.hurtIframes<=0 && p.dashTimer<=0)
          this._hurtPlayer(Math.round(p.hpMax*(this.tower ? 0.14 : 0.10)));
      }
    }
    b.animTime += dt;
    if (b.hitFlash > 0) b.hitFlash -= dt;

    if (b.stunTimer > 0) {
      b.stunTimer -= dt;
      b.vx = 0;
      b.vy += 1.95 * dt;
      this._stepPhysics(b, dt, false);
      return;
    }

    for (let i = b.burstQueue.length - 1; i >= 0; i--) {
      const ev = b.burstQueue[i];
      ev.delay -= dt;
      if (ev.delay <= 0) {
        ev.fn();
        b.burstQueue.splice(i, 1);
      }
    }

    b.skillTimer -= dt;
    if (b.skillTimer <= 0 && !b.isSkilling) {
      b.isSkilling = true;
      const ratio = b.hp / b.maxHp;
      const phase=ratio<0.35?2:ratio<0.7?1:0;
      const queue=(delay,fn)=>b.burstQueue.push({delay,fn:()=>{
        b.firedAt=b.animTime;
        fn();
      }});
      const ring=(n,speed,spin=0,split=false)=>this._bossFireRound(b.x,b.y-0.13,n,12,speed,split,spin);
      const fan=(count,gap,speed)=>{
        const aim=Math.atan2((p.y-b.y+0.06)*9/16,p.x-b.x)*180/Math.PI;
        for(let i=0;i<count;i++) this._bossFireSingle(b.x,b.y-0.13,aim+(i-(count-1)/2)*gap,speed);
      };
      switch(b.form) {
        case 0:
          queue(0,()=>ring(10,0.20));
          queue(1.15,()=>fan(3+phase*2,15,0.28));
          break;
        case 1:
          for(let i=0;i<3+phase;i++) queue(i*0.52,()=>fan(3,12,0.31));
          queue(2.7,()=>ring(8,0.20));
          break;
        case 2:
          queue(0,()=>ring(6+phase,0.18,0,true));
          queue(1.8,()=>ring(12,0.22,0.85));
          break;
        case 3:
          for(let k=0;k<14+4*phase;k++) queue(k*0.12,()=>{
            this._bossFireSingle(b.x,b.y-0.13,k*23,0.25);
            this._bossFireSingle(b.x,b.y-0.13,k*23+180,0.25);
          });
          break;
        case 4:
          queue(0,()=>ring(16,0.23));
          queue(0.85,()=>fan(5,12,0.34));
          queue(1.65,()=>ring(12,0.24,0.95));
          if(phase>=1) queue(2.3,()=>ring(6,0.19,0,true));
          if(phase===2) queue(3.2,()=>fan(7,10,0.32));
          break;
      }
      b.burstQueue.push({
        delay: 4.2,
        fn: () => {
          b.isSkilling = false;
          b.skillTimer = 2.6;
        },
      });
    }

    if (!b.isSkilling) {
      b.vx = b.facing * b.speed;
      if (b.x <= b.zuoX) b.facing = 1;
      if (b.x >= b.youX) b.facing = -1;
    } else {
      b.vx = 0;
    }

    b.vy += 1.95 * dt;
    this._stepPhysics(b, dt, false);

    if (Math.hypot(b.x - p.x, b.y - p.y) < 0.085 && p.actionTimer <= 0 && p.dashTimer <= 0 && p.hurtIframes <= 0) {
      this._hurtPlayer(Math.max(1, Math.round(b.ack * (this.tower ? Math.min(0.64,0.43+this.tower.floor*0.006) : 0.55))));
    }
  }

  _bossFireSingle(x, y, deg, speed, curveRate = 0) {
    const rad = (deg * Math.PI) / 180;
    this.world.projectiles.push({
      from: "boss",
      kind: "bossBullet",
      x,
      y,
      vx: Math.cos(rad) * speed,
      vy: Math.sin(rad) * speed * (16 / 9),
      curveRate,
      life: 4.2,
      maxLife: 4.2,
    });
  }

  _bossFireRound(x, y, count, offsetDeg, speed, split = false, curveRate = 0) {
    const step = 360 / count;
    for (let i = 0; i < count; i++) {
      const rad = ((i * step + offsetDeg) * Math.PI) / 180;
      this.world.projectiles.push({
        from: "boss",
        kind: "bossBullet",
        x,
        y,
        vx: Math.cos(rad) * speed,
        vy: Math.sin(rad) * speed * (16 / 9),
        split,
        splitTimer: split ? 0.9 : 0,
        curveRate,
        life: 4.2,
        maxLife: 4.2,
      });
    }
  }

  _detonatePlasma(x, y, mult) {
    this.audio.sfx("explosion");
    this.world.shake = Math.max(this.world.shake, 11);
    this._hitstop(0.032);
    if (window.PigVFX) {
      window.PigVFX.spawnSonicRing(this.world, {
        x,
        y,
        fullCircle: true,
        startR: 16,
        endR: 190,
        rings: 3,
        color: "#3ad9ff",
        life: 0.42,
      });
      window.PigVFX.spawnHitSparks(this.world, x, y, "#ff922b", 12);
    }
    this._damageArea(x, y, 0.16, 0.18, mult, 0.3, "#3ad9ff");
  }

  _detonatePowerPill(x, y, mult, isFinal = true) {
    this.audio.sfx(isFinal ? "explosion" : "bounce");
    this.world.shake = Math.max(this.world.shake, isFinal ? 10 : 6);
    if (window.PigVFX) {
      window.PigVFX.spawnSonicRing(this.world, {
        x,
        y,
        fullCircle: true,
        startR: 14,
        endR: isFinal ? 150 : 95,
        rings: 2,
        color: "#ff9e2c",
        life: 0.34,
      });
      window.PigVFX.spawnHitSparks(this.world, x, y, "#ffd166", isFinal ? 10 : 6);
    }
    this._damageArea(x, y, isFinal ? 0.14 : 0.10, isFinal ? 0.16 : 0.12, mult, 0.2, "#ff9e2c");
  }

  _impactPowerPill(pr) {
    const {floorY, enemies, boss} = this.world;
    const grounded = pr.y >= floorY - .02;
    if (!grounded) {
      // A bounce must leave its contact before it can trigger a new explosion.
      if (pr.bounced && pr.vy < 0) return false;
      const hitBoss = boss && !boss.dead && Math.hypot(boss.x-pr.x, boss.y-.12-pr.y)<.095;
      if (!hitBoss && !enemies.some(e=>!e.dead && Math.hypot(e.x-pr.x,e.y-.05-pr.y)<.06)) return false;
    } else {
      pr.y = floorY - .02;
    }
    const final = pr.isMeteor || !pr.bouncesLeft;
    const mult = pr.mult || (pr.isMeteor ? 3.5 : 5.5);
    this._detonatePowerPill(pr.x, grounded ? pr.y-.03 : pr.y,
      mult * (final ? 1 : grounded ? .65 : .7), final);
    if (pr.isMeteor && grounded) window.PigVFX?.spawnGroundCrack(this.world, {
      x:pr.x, y:pr.y, color:"#ff9e2c", pillarHeight:.18, pillarWidth:.05, width:.11, shards:8, life:.42
    });
    if (!final) {
      pr.bounced = true;
      pr.bouncesLeft--;
      pr.vy = grounded ? -.58 : -.50;
      if (!grounded) pr.vx *= .85;
    }
    return final;
  }

  _updateProjectiles(dt) {
    const w = this.world;
    const p = w.player;
    for (let i = w.projectiles.length - 1; i >= 0 && !w.boss?.dead && p.hp > 0; i--) {
      const pr = w.projectiles[i];
      pr.life -= dt;

      // 猪益达法典回旋镖逻辑
      if (pr.isBoomerang) {
        if (!pr.returning && pr.pauseTimer > 0) {
          pr.pauseTimer -= dt;
          if (pr.pauseTimer <= 0) {
            pr.returning = true;
            pr.hitIds = new Set();
            if (window.PigVFX) window.PigVFX.spawnStarBurst(w, pr.x, pr.y, "#ffe066", 6);
          }
          continue;
        }
        if (!pr.returning && Math.hypot(pr.x - pr.originX, pr.y - pr.originY) >= pr.maxDist) {
          pr.pauseTimer = 0.14;
          pr.vx = 0;
          pr.vy = 0;
          continue;
        }
        if (pr.returning && p) {
          const dx = p.x - pr.x;
          const dy = (p.y - 0.07) - pr.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.055) {
            w.projectiles.splice(i, 1);
            continue;
          }
          pr.vx = (dx / dist) * 0.72;
          pr.vy = (dy / dist) * 0.72;
        }
      }

      if (pr.gravity) {
        pr.vy += pr.gravity * dt;
      }

      if (pr.curveRate) {
        const ang = pr.curveRate * dt;
        const nvx = pr.vx * Math.cos(ang) - pr.vy * Math.sin(ang);
        const nvy = pr.vx * Math.sin(ang) + pr.vy * Math.cos(ang);
        pr.vx = nvx;
        pr.vy = nvy;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // 猪小咸长嗝波泡末尾迹
      if (pr.kind === "burp" && Math.random() < 0.35 && window.PigVFX) {
        window.PigVFX.spawnDust(w, pr.x, pr.y + (Math.random() - 0.5) * 0.04, 1, 0);
      }

      if (pr.split && pr.splitTimer > 0) {
        pr.splitTimer -= dt;
        if (pr.splitTimer <= 0) {
          pr.split = false;
          this._bossFireRound(pr.x, pr.y, 6, 15, 0.22);
          window.PigVFX?.spawnStarBurst(w,pr.x,pr.y,w.boss?.form===2?"#ed97ff":"#ff945b",5);
          w.projectiles.splice(i, 1);
          continue;
        }
      }

      if (pr.life <= 0 || pr.x < w.camX - 0.14 || pr.x > w.camX + 1.14 || pr.y < -0.18 || pr.y > 1.08) {
        if (pr.kind === "plasma") {
          this._detonatePlasma(this._clampX(pr.x), Math.max(0.1, Math.min(0.9, pr.y)), pr.mult || 6.0);
        }
        w.projectiles.splice(i, 1);
        continue;
      }

      if (pr.from === "player") {
        if (pr.kind === "power") {
          if (this._impactPowerPill(pr)) w.projectiles.splice(i,1);
          continue;
        }
        let hitSomething = false;
        const hitRadius = pr.kind === "burp" ? 0.075 : pr.kind === "flameWave" ? 0.075 : 0.06;
        for (const e of w.enemies) {
          if (e.dead) continue;
          if (pr.hitIds && pr.hitIds.has(e.id)) continue;
          if (Math.hypot(e.x - pr.x, e.y - 0.05 - pr.y) < hitRadius) {
            if (pr.kind === "plasma") {
              this._detonatePlasma(pr.x, pr.y, pr.mult || 6.0);
              hitSomething = true;
              break;
            }
            if (pr.hitIds) pr.hitIds.add(e.id);
            this._hitEnemy(e, pr.mult || 4.0, pr.knockback || 1, pr.stun || 0, pr.sparkColor || "#ffd56b");
            hitSomething = true;
            if (!pr.pierce) break;
          }
        }
        if ((!hitSomething || pr.pierce) && w.boss && !w.boss.dead && (!pr.hitIds || !pr.hitIds.has(w.boss.id)) && Math.hypot(w.boss.x - pr.x, w.boss.y - 0.12 - pr.y) < 0.095) {
          if (pr.kind === "plasma") {
            this._detonatePlasma(pr.x, pr.y, pr.mult || 6.0);
            hitSomething = true;
          } else {
            if (pr.hitIds) pr.hitIds.add(w.boss.id);
            this._hitBoss(pr.mult || 4.0, pr.stun || 0, pr.sparkColor || "#ffd56b");
            hitSomething = true;
          }
        }
        if (hitSomething && (!pr.pierce || pr.kind === "plasma")) {
          w.projectiles.splice(i, 1);
        }
      } else {
        if (Math.hypot(p.x - pr.x, p.y - 0.07 - pr.y) < 0.042) {
          if (p.dashTimer <= 0 && p.hurtIframes <= 0) {
            const dmg =
              pr.kind === "bossBullet"
                ? Math.max(3, Math.round(3 + (this.tower ? this.tower.floor - 1 : this.stageIndex) * 2))
                : window.PIG_DATA.formulas.calcBulletDamage(pr.ack || 8, p.fang);
            const fx=window.PigVFX;
            if(fx && pr.mobKind){
              switch(pr.mobKind){
                case "lob": fx.spawnSteamPuff(w,pr.x,pr.y,4,"#edb7fa");break;
                case "fan": fx.spawnPetals(w,pr.x,pr.y,5,"#a7df4e");break;
                case "sniper": fx.spawnHitSparks(w,pr.x,pr.y,"#ffaf36",7,Math.sign(pr.vx));break;
                case "guard": fx.spawnStarBurst(w,pr.x,pr.y,"#83f5ce",5);break;
                default: fx.spawnDust(w,pr.x,pr.y,4,Math.sign(pr.vx));
              }
            }
            this._hurtPlayer(dmg);
          }
          w.projectiles.splice(i, 1);
        }
      }
    }
  }

  _updateDrops(dt) {
    const w = this.world;
    const p = w.player;
    for (let i = w.drops.length - 1; i >= 0; i--) {
      const d = w.drops[i];
      const dist = Math.hypot(d.x - p.x, d.y - p.y);
      // 磁吸拾取，战斗不漏资源
      if (dist < 0.22) {
        const pull = 1.45 * dt;
        d.x += ((p.x - d.x) / Math.max(0.01, dist)) * pull;
        d.y += ((p.y - 0.04 - d.y) / Math.max(0.01, dist)) * pull;
        d.vx = 0;
        d.vy = 0;
      } else {
        d.vy += 1.9 * dt;
        d.vx *= 0.96;
        this._stepPhysics(d, dt, false);
      }
      d.life -= dt;
      if (d.life <= 0) {
        w.drops.splice(i, 1);
        continue;
      }
      if (Math.hypot(d.x - p.x, d.y - p.y) < 0.075) {
        if (d.kind==="heal") {
          this.audio.sfx("coin");
          const heal=Math.min(p.hpMax-p.hp,Math.round(p.hpMax*(this.tower?0.055:0.1)));
          p.hp+=heal;
          if(heal>0)this._spawnPopup(p.x,p.y-0.14,"+"+heal,"#4ade80",false);
        } else {
          p.mp=Math.min(3,p.mp+0.4);
          this.audio.sfx("power");
        }
        w.drops.splice(i, 1);
      }
    }
  }

  _updateParticlesAndPopups(dt) {
    const w = this.world;
    for (let i = w.particles.length - 1; i >= 0; i--) {
      const pt = w.particles[i];
      pt.life -= dt;
      if (pt.kind === "ring") pt.r += pt.dr * dt;
      else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 0.6 * dt;
      }
      if (pt.life <= 0) w.particles.splice(i, 1);
    }
    for (let i = w.popups.length - 1; i >= 0; i--) {
      const pop = w.popups[i];
      pop.life -= dt;
      pop.y -= 0.07 * dt;
      if (pop.life <= 0) w.popups.splice(i, 1);
    }
  }

  // ===== 玩家动作与 8 角色差异化技能触发 =====
  jump(drop = false) {
    const p = this.world.player;
    if (!this._canPlay()) return;
    this.audio.unlock();
    if (drop || this.keys["KeyS"] || this.keys["ArrowDown"] || this.touchInput.down) {
      if (!p.isGround) return;
      const tile=Math.floor(p.x);
      const localX=tile%2===1 ? 1-(p.x-tile) : p.x-tile;
      const support=window.PIG_ASSETS.layouts[this.world.mapKey].platforms.filter(plat=>
        localX>=plat.x-.018 && localX<=plat.x+plat.w+.018 && Math.abs(p.y-plat.y)<.005);
      if (!support.length || support.some(plat=>!plat.oneWay)) return;
      p.dropThroughTimer = 0.23;
      p.isGround=false;
      p.y += 0.015;
      p.vy=Math.max(0.12,p.vy);
      return;
    }
    if (p.isGround) p.jumpCount = 2;
    if (p.jumpCount > 0) {
      p.vy = -0.66 * (p.charDef.stats.jumpForce / 3.0);
      p.jumpCount--;
      p.isGround = false;
      this.audio.sfx("jump");
      if (window.PigVFX) window.PigVFX.spawnDust(this.world, p.x, p.y, 5, 0);
    }
  }

  triggerSkill(key) {
    const w = this.world;
    const p = w.player;
    if (!this._canPlay()) return;
    this.audio.unlock();

    const sk = p.charDef.skills[key];
    if (!sk) return;
    if (sk.lvbuOnly && p.lvbuTimer <= 0) return;
    if (key==="O" && p.lvbuTimer>0) return;
    const lowEnergy = p.mp+1e-6 < sk.mp;
    // The last hit of a held combo may fill the third orb after the keydown.
    const chargingUlt = key==="O" && lowEnergy && p.mp>=2.5 &&
      (p.actionTimer>0 || this.keys.KeyJ || this.touchInput.attack);
    if (key!=="J" && (p.cds[key]>(key==="O" ? .75 : .15) || (lowEnergy && !chargingUlt))) {
      if(lowEnergy)this.showToast("能量不足");
      return;
    }
    const keepUlt = p.queuedSkill==="O" && key==="J" && p.mp+1e-6<p.charDef.skills.O.mp;
    if (p.queuedSkill==="O" && key!=="O" && key!=="I" && !keepUlt) return;
    if(key!=="J" && (chargingUlt || p.cds[key]>0 || (key!=="I" && p.actionTimer>.08))){
      p.queuedSkill=key;
      p.queueUntil=w.time+(key==="O" ? .8 : .32);
      return;
    }
    if (p.cds[key]>0) return;

    if (key !== "I" && p.actionTimer > 0.08) return;
    if (!keepUlt) p.queuedSkill=null;

    // 出招瞬间同步当前移动输入方向
    const moveDir = this._getMoveDir();
    if (moveDir !== 0) p.facing = moveDir > 0 ? 1 : -1;

    if (sk.mp > 0) p.mp = Math.max(0, p.mp - sk.mp);
    if (key === "O" && this.tower?.ranks.flow) {
      for (const slot of ["U","I"]) p.cds[slot] = Math.max(0,p.cds[slot]-2*this.tower.ranks.flow);
    }
    if (key === "O" && p.awakened) {
      Challenge.awaken(p);
      this._spawnPopup(p.x,p.y-0.19,Challenge.awakenings[p.charId][0],"#ffde82",true);
    }
    p.cds[key] = sk.cd * (key === "J" ? 1 : 0.85 ** (this.tower?.ranks.tempo || 0));
    if (key !== "J") p.cast = {key, start:w.time, color:p.charDef.color, dir:p.facing};

    const stateMap = { J: "attack", U: "skill1", I: "skill2", O: "dazhao", L: "super" };
    p.state = stateMap[key] || "attack";
    p.animTime = 0;
    p.actionDur = sk.isTransform ? 0.52 : sk.dur;
    p.actionTimer = p.actionDur;
    p.actionKey = key;
    p.actionHitIds.clear();

    const fx = window.PigVFX;
    const cid = p.charId;

    // ---------- 1. 猪一飞 ZYF ----------
    if (cid === "ZYF") {
      if (key === "J") {
        this.audio.sfx("slash");
        if (fx) {
          fx.spawnSlashArc(w, {
            x: p.x + p.facing * 0.02,
            y: p.y - 0.08,
            facing: p.facing,
            radius: 0.09,
            thickness: 26,
            color: "#ff3b5c",
            edgeColor: "#ffd166",
            doubleSlash: true,
            life: 0.24,
          });
        }
        return;
      }
      if (key === "U") {
        // 旋风斩：3段吸附陀螺连击
        this.audio.sfx("whirlwind");
        w.shake = 7;
        if (fx) {
          fx.spawnWhirlwind(w, {
            x: p.x,
            y: p.y,
            followPlayer: true,
            radiusX: 0.13,
            radiusY: 0.06,
            height: 0.16,
            rings: 4,
            color: "#ff3b5c",
            edgeColor: "#ffd166",
            life: 0.66,
          });
        }
        for (let t = 0; t < 3; t++) {
          this._schedule(t * 0.20, () => {
            if (!w.player) return;
            for (const e of w.enemies) {
              if (!e.dead && Math.abs(e.x - p.x) < 0.22 && Math.abs(e.y - p.y) < 0.18) {
                e.x += (p.x - e.x) * 0.25;
                this._hitEnemy(e, sk.mult * 0.42, 0.3, 0, "#ffd166");
              }
            }
            if (w.boss && !w.boss.dead && Math.abs(w.boss.x - p.x) < 0.25 && Math.abs(w.boss.y - p.y) < 0.24) {
              this._hitBoss(sk.mult * 0.42, 0, "#ffd166");
            }
          });
        }
        p.actionKey = null;
        return;
      }
      if (key === "I") {
        // 裂地突刺：无敌前冲 + 绯红残影 + 突刺光枪 + 地裂
        p.dashTimer = 0.28;
        p.dashSpeedMult = 3.2;
        p.dashKind = "crimson";
        p.dashTint = "hue-rotate(-10deg) saturate(3.2) brightness(1.1)";
        p.dashHitIds.clear();
        p.shadowEmitTimer = 0;
        this.audio.sfx("dash");
        this.audio.sfx("rock");
        w.shake = 11;
        if (fx) {
          fx.spawnBeam(w, {
            kind: "lanceBeam",
            x: p.x,
            y: p.y - 0.08,
            facing: p.facing,
            length: 0.28,
            width: 46,
            color: "#ff3b5c",
            outerColor: "#ffd166",
            followPlayer: true,
            offsetY: -0.08,
            life: 0.30,
          });
        }
        p.actionKey = null;
        return;
      }
      if (key === "O") {
        // 弹一闪：瞬暗定格 + 5 道全屏交错一闪 + 落雷 + 高清立绘
        this.audio.sfx("ultimate");
        this.audio.sfx("thunder");
        this._hitstop(0.055);
        w.shake = 22;
        this._showCutin(p, sk, 1.9);
        fx?.spawnFlash(w, "#0a0414", 0.72, 0.36);
        const angles = [-0.55, 0.42, -0.18, 0.88, -0.82];
        angles.forEach((ang, idx) => {
          this._schedule(idx * 0.09, () => {
              fx?.spawnScreenSlash(w, {
                x: 0.5 + (Math.random() - 0.5) * 0.25,
                y: 0.48 + (Math.random() - 0.5) * 0.25,
                angle: ang,
                length: 1.4,
                thickness: 22,
                color: idx % 2 === 0 ? "#ff3b5c" : "#ffd166",
                edgeColor: "#ffffff",
                life: 0.34,
              });
              fx?.spawnLightning(w, {
                x: w.camX + 0.18 + idx * 0.16,
                y: 0.86,
                color: "#ffd166",
                pillar: idx === 2,
                width: 12,
                life: 0.26,
              });
              this.audio.sfx("slash");
              this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.36, 0.3, "#ffd166");
          });
        });
        this._schedule(0.52, () => {
          this.audio.sfx("explosion");
          fx?.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 30, endR: 580, rings: 3, color: "#ff3b5c", life: 0.5 });
          this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.8, 0.6, "#ff3b5c");
        });
        p.actionKey = null;
        return;
      }
    }

    // ---------- 2. 猪小咸 ZXX ----------
    if (cid === "ZXX") {
      if (key === "J") {
        this.audio.sfx("slap");
        if (fx) {
          fx.spawnComicPop(w, {
            x: p.x + p.facing * 0.09,
            y: p.y - 0.10,
            text: "啪!",
            color: "#ffe066",
            bgColor: "#3b82f6",
            scale: 0.88,
            life: 0.38,
          });
        }
        return;
      }
      if (key === "U") {
        // 长嗝冲击：3道青绿扩散声波
        p.actionKey = null;
        for (let i = 0; i < 3; i++) {
          this._schedule(i * 0.15, () => {
            this.audio.sfx("water");
            w.projectiles.push({
              from: "player",
              kind: "burp",
              x: p.x + p.facing * 0.04,
              y: p.y - 0.09 + (i - 1) * 0.02,
              vx: p.facing * (0.48 + i * 0.06),
              vy: 0,
              mult: sk.mult * 0.55,
              knockback: sk.knockback || 2.4,
              stun: 0.35,
              pierce: true,
              hitIds: new Set(),
              sparkColor: "#5ce1e6",
              life: 0.95,
              maxLife: 0.95,
            });
            if (fx) {
              fx.spawnSonicRing(w, {
                x: p.x + p.facing * 0.05,
                y: p.y - 0.09,
                facing: p.facing,
                startR: 20,
                endR: 135,
                rings: 2,
                color: "#5ce1e6",
                life: 0.30,
              });
            }
          });
        }
        return;
      }
      if (key === "I") {
        // 滑步挑衅：左右魔性滑步 + 音符 + 范围眩晕
        p.actionKey = null;
        this.audio.sfx("note");
        if (fx) {
          fx.spawnDiscoLight(w, { fullScreen: false, x: p.x - w.camX, y: p.y, notes: 6, life: 1.0 });
          fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 24, endR: 230, rings: 2, color: "#4cc9f0", life: 0.45 });
        }
        const origDir = p.facing;
        this._schedule(0.10, () => { p.x = this._clampX(p.x + origDir * 0.06); });
        this._schedule(0.28, () => { p.x = this._clampX(p.x - origDir * 0.08); this.audio.sfx("note"); });
        this._schedule(0.46, () => { p.x = this._clampX(p.x + origDir * 0.05); });
        this._damageArea(p.x, p.y - 0.08, 0.24, 0.20, sk.mult, sk.stun || 1.5, "#4cc9f0");
        return;
      }
      if (key === "O") {
        // 眉毛舞：迪斯科灯柱 + 碎弹幕星花 + 3段节奏震波 + 全场眩晕3秒
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("note");
        w.shake = 16;
        this._showCutin(p, sk, 1.9);
        for (const pr of w.projectiles) {
          if (pr.from !== "player" && fx) {
            fx.spawnStarBurst(w, pr.x, pr.y, "#ffe066", 4);
          }
        }
        w.projectiles = w.projectiles.filter((pr) => pr.from === "player");
        if (fx) fx.spawnDiscoLight(w, { fullScreen: true, notes: 14, life: 2.2 });
        for (let b = 0; b < 3; b++) {
          this._schedule(b * 0.55, () => {
            this.audio.sfx("note");
            if (fx) {
              fx.spawnSonicRing(w, {
                x: p.x,
                y: p.y - 0.08,
                fullCircle: true,
                startR: 30,
                endR: 520,
                rings: 2,
                color: ["#ff5c8a", "#4cc9f0", "#ffe066"][b],
                life: 0.45,
              });
            }
            this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.52, b === 0 ? 3.0 : 0.5, "#4cc9f0");
          });
        }
        return;
      }
    }

    // ---------- 3. 猪益达 ZYD ----------
    if (cid === "ZYD") {
      if (key === "J") {
        this.audio.sfx("slash");
        if (fx) {
          fx.spawnSlashArc(w, {
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            radius: 0.075,
            thickness: 20,
            color: "#f5a623",
            edgeColor: "#fff2a8",
            cross: true,
            life: 0.20,
          });
        }
        return;
      }
      if (key === "U") {
        // 法典投掷：回旋镖二次打击
        p.actionKey = null;
        this.audio.sfx("skill");
        w.projectiles.push({
          from: "player",
          kind: "zyd_wuqi",
          x: p.x + p.facing * 0.04,
          y: p.y - 0.08,
          originX: p.x,
          originY: p.y - 0.08,
          maxDist: 0.38,
          vx: p.facing * 0.68,
          vy: 0,
          isBoomerang: true,
          returning: false,
          pauseTimer: 0,
          hitIds: new Set(),
          mult: sk.mult * 0.72,
          knockback: 1.0,
          pierce: true,
          sparkColor: "#ffd166",
          life: 2.4,
          maxLife: 2.4,
        });
        return;
      }
      if (key === "I") {
        // 抗议冲击：漫画气泡 "抗议!" / "异议!" + 扇形音波
        this.audio.sfx("slap");
        this.audio.sfx("gavel");
        p.x = this._clampX(p.x + p.facing * 0.08);
        p.objectionFlip = !p.objectionFlip;
        if (fx) {
          fx.spawnComicPop(w, {
            x: p.x + p.facing * 0.11,
            y: p.y - 0.14,
            text: p.objectionFlip ? "异议!" : "抗议!",
            color: "#fff5b8",
            bgColor: "#e63946",
            scale: 1.05,
            life: 0.52,
          });
          fx.spawnSonicRing(w, {
            x: p.x + p.facing * 0.04,
            y: p.y - 0.09,
            facing: p.facing,
            startR: 20,
            endR: 185,
            rings: 3,
            color: "#f5a623",
            life: 0.36,
          });
        }
        return;
      }
      if (key === "O") {
        // 律政先锋：3波扇形法典齐射 + 金色巨型法槌从天砸下
        p.actionKey = null;
        this.audio.sfx("ultimate");
        w.shake = 18;
        this._showCutin(p, sk, 2.0);
        for (let wave = 0; wave < 3; wave++) {
          this._schedule(wave * 0.34, () => {
            this.audio.sfx("skill");
            for (let i = -2; i <= 2; i++) {
              const ang = (i * 11 * Math.PI) / 180;
              w.projectiles.push({
                from: "player",
                kind: "zyd_wuqi",
                x: p.x + p.facing * 0.04,
                y: p.y - 0.09,
                vx: p.facing * Math.cos(ang) * 0.66,
                vy: Math.sin(ang) * 0.34,
                mult: sk.mult * 0.42,
                knockback: 1.3,
                pierce: true,
                hitIds: new Set(),
                sparkColor: "#f5a623",
                life: 1.6,
                maxLife: 1.6,
              });
            }
          });
        }
        const gavelX = Math.max(w.camX + 0.16, Math.min(w.camX + 0.84, p.x + p.facing * 0.24));
        this._schedule(0.75, () => {
          if (fx) fx.spawnGavelSlam(w, { x: gavelX, y: p.y, facing: p.facing, scale: 1.25, color: "#ffd166", life: 0.85 });
          this._schedule(0.22, () => {
            this.audio.sfx("gavel");
            this.audio.sfx("explosion");
            this._hitstop(0.05);
            w.shake = 22;
            if (fx) {
              fx.spawnGroundCrack(w, { x: gavelX, y: p.y, color: "#ffd166", pillarHeight: 0.26, pillarWidth: 0.09, width: 0.18, shards: 14 });
            }
            this._damageArea(gavelX, p.y - 0.08, 0.28, 0.28, sk.mult * 1.1, 1.4, "#ffd166");
          });
        });
        return;
      }
    }

    // ---------- 4. 猪小布 ZXB ----------
    if (cid === "ZXB") {
      const isLvbu = p.lvbuTimer > 0;
      if (key === "J") {
        this.audio.sfx("slash");
        if (fx) {
          fx.spawnSlashArc(w, {
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            radius: isLvbu ? 0.11 : 0.08,
            thickness: isLvbu ? 30 : 20,
            color: isLvbu ? "#ff4d2d" : "#e5d5b7",
            edgeColor: isLvbu ? "#ffd166" : "#ffffff",
            life: 0.22,
          });
          if (!isLvbu) fx.spawnDust(w, p.x + p.facing * 0.06, p.y, 4, p.facing);
        }
        if (isLvbu) {
          w.projectiles.push({
            from: "player",
            kind: "flameWave",
            x: p.x + p.facing * 0.05,
            y: p.y - 0.08,
            vx: p.facing * 0.62,
            vy: 0,
            mult: sk.mult * 0.7,
            pierce: true,
            hitIds: new Set(),
            sparkColor: "#ff9e2c",
            life: 0.42,
            maxLife: 0.42,
          });
        }
        return;
      }
      if (key === "U") {
        // 策马连斩：3段突刺连招
        p.actionKey = null;
        for (let i = 0; i < 3; i++) {
          this._schedule(i * 0.14, () => {
            this.audio.sfx("slash");
            p.x = this._clampX(p.x + p.facing * 0.038);
            if (fx) {
              fx.spawnBeam(w, {
                kind: "lanceBeam",
                x: p.x,
                y: p.y - 0.075 + (i - 1) * 0.025,
                facing: p.facing,
                length: isLvbu ? 0.26 : 0.19,
                width: isLvbu ? 40 : 28,
                color: isLvbu ? "#ff4d2d" : "#ff5c8a",
                outerColor: "#ffd166",
                life: 0.20,
              });
            }
            if (isLvbu) {
              w.projectiles.push({
                from: "player",
                kind: "flameWave",
                x: p.x + p.facing * 0.05,
                y: p.y - 0.08,
                vx: p.facing * 0.65,
                vy: 0,
                mult: sk.mult * 0.5,
                pierce: true,
                hitIds: new Set(),
                sparkColor: "#ffd166",
                life: 0.36,
                maxLife: 0.36,
              });
            }
            this._damageArea(p.x + p.facing * 0.11, p.y - 0.08, 0.14, 0.14, sk.mult * 0.52, 0.15, "#ffd166");
          });
        }
        return;
      }
      if (key === "I") {
        // 残影瞬步：无消耗留下 6 道残影
        p.actionKey = null;
        p.dashTimer = 0.24;
        p.dashSpeedMult = 3.5;
        p.dashKind = "shadow";
        p.dashTint = isLvbu ? "sepia(1) saturate(4) hue-rotate(-15deg)" : "hue-rotate(-30deg) saturate(2.8)";
        p.shadowEmitTimer = 0;
        this.audio.sfx("dash");
        if (fx) fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 12, endR: 90, rings: 1, color: isLvbu ? "#ffd166" : "#ff5c8a", life: 0.24 });
        return;
      }
      if (key === "O") {
        // 吕布无双：血红天雷变身15秒
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("thunder");
        this._hitstop(0.05);
        w.shake = 20;
        p.lvbuTimer = 15.0;
        this._syncSkillIcons();
        this._showCutin(p, sk, 1.85);
        if (fx) {
          fx.spawnFlash(w, "#ff1e2d", 0.45, 0.32);
          fx.spawnLightning(w, { x: p.x, y: p.y, color: "#ff3b30", pillar: true, width: 16, life: 0.38 });
          fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 20, endR: 320, rings: 3, color: "#ffd166", life: 0.52 });
        }
        this._damageArea(p.x, p.y - 0.08, 0.34, 0.30, sk.mult, 0.6, "#ffd166");
        return;
      }
      if (key === "L") {
        // 无双终结斩：79帧 Lvbu_superHunt + 暗红雷暴 + 6次全屏雷电斩击 + 巨爆
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("thunder");
        w.shake = 24;
        if (fx) fx.spawnFlash(w, "#240308", 0.68, 2.1);
        for (let i = 0; i < 6; i++) {
          this._schedule(0.18 + i * 0.30, () => {
            this.audio.sfx("thunder");
            if (fx) {
              fx.spawnLightning(w, { x: w.camX + 0.14 + Math.random() * 0.72, y: 0.88, color: i % 2 === 0 ? "#ff3b30" : "#ffd166", pillar: true, width: 14, life: 0.28 });
              fx.spawnScreenSlash(w, {
                x: 0.5 + (Math.random() - 0.5) * 0.3,
                y: 0.5 + (Math.random() - 0.5) * 0.25,
                angle: -0.9 + Math.random() * 1.8,
                length: 1.4,
                thickness: 20,
                color: "#ff3b30",
                edgeColor: "#ffd166",
                life: 0.28,
              });
            }
            this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.32, 0.25, "#ffd166");
          });
        }
        this._schedule(2.1, () => {
          this.audio.sfx("explosion");
          this._hitstop(0.055);
          w.shake = 26;
          if (fx) {
            fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.10, fullCircle: true, startR: 30, endR: 620, rings: 3, color: "#ffd166", life: 0.55 });
            fx.spawnGroundCrack(w, { x: p.x, y: p.y, color: "#ff3b30", pillarHeight: 0.42, pillarWidth: 0.14, width: 0.24, shards: 20 });
          }
          this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.85, 0.8, "#ff3b30");
        });
        return;
      }
    }

    // ---------- 5. 猪大力 ZDL ----------
    if (cid === "ZDL") {
      if (key === "J") {
        this.audio.sfx("slash");
        if (fx) {
          fx.spawnSlashArc(w, {
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            radius: 0.095,
            thickness: 22,
            color: "#3ad9ff",
            edgeColor: "#ff922b",
            doubleSlash: true,
            life: 0.26,
          });
        }
        return;
      }
      if (key === "U") {
        // 科学爆破：抛出等离子能量球引发范围爆破
        p.actionKey = null;
        this.audio.sfx("laser");
        w.projectiles.push({
          from: "player",
          kind: "plasma",
          x: p.x + p.facing * 0.05,
          y: p.y - 0.09,
          vx: p.facing * 0.52,
          vy: 0,
          mult: sk.mult,
          sparkColor: "#3ad9ff",
          life: 0.72,
          maxLife: 0.72,
        });
        return;
      }
      if (key === "I") {
        // 超频疾斩：高压激光电弧光束横贯半屏
        p.actionKey = null;
        this.audio.sfx("laser");
        w.shake = 12;
        if (fx) {
          fx.spawnBeam(w, {
            kind: "laserBeam",
            followPlayer: true, offsetX: .03, offsetY: -.08,
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            length: 0.54,
            width: 48,
            color: "#3ad9ff",
            outerColor: "#ff7b54",
            life: 0.52,
          });
        }
        const laserDir=p.facing;
        for (let t = 0; t < 3; t++) {
          this._schedule(t * 0.14, () => {
            this._damageArea(p.x + laserDir * .30, p.y - 0.08, 0.27, 0.14, sk.mult * 0.48, 0.2, "#3ad9ff");
            if (fx) {
              fx.spawnLightning(w, {
                followPlayer: true,
                x1: p.x + laserDir * 0.03,
                y1: p.y - 0.08,
                x2: p.x + laserDir * 0.57,
                y2: p.y - 0.08 + (Math.random() - 0.5) * 0.05,
                color: "#3ad9ff",
                width: 6,
                segments: 8,
                life: 0.16,
              });
            }
          });
        }
        return;
      }
      if (key === "O") {
        // 科学就是力量：浮空聚能 + 召唤挖掘机全屏碾压
        p.actionKey = null;
        this.audio.sfx("ultimate");
        w.shake = 16;
        this._showCutin(p, sk, 1.9);
        if (fx) {
          fx.spawnLightning(w, { x: p.x, y: p.y, color: "#3ad9ff", pillar: true, width: 14, life: 0.65 });
          fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 20, endR: 280, rings: 2, color: "#ff922b", life: 0.55 });
        }
        w.callWajueji = { x: p.x, y: p.y, timer: 0.85, maxTimer: 0.85 };
        return;
      }
    }

    // ---------- 6. 猪咖喱 ZGL ----------
    if (cid === "ZGL") {
      if (key === "J") {
        this.audio.sfx("slap");
        if (fx) {
          fx.spawnSlashArc(w, {
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            radius: 0.09,
            thickness: 26,
            color: "#f59e0b",
            edgeColor: "#fde68a",
            life: 0.26,
          });
        }
        return;
      }
      if (key === "U") {
        // 大力丸投掷：抛物线弹跳炸弹（弹地2次）
        p.actionKey = null;
        this.audio.sfx("bounce");
        w.projectiles.push({
          from: "player",
          kind: "power",
          x: p.x + p.facing * 0.04,
          y: p.y - 0.11,
          vx: p.facing * 0.42,
          vy: -0.58,
          gravity: 1.55,
          bouncesLeft: 2,
          mult: sk.mult,
          sparkColor: "#ff9e2c",
          life: 3.0,
          maxLife: 3.0,
        });
        return;
      }
      if (key === "I") {
        // 逛吃冲锋：蒸汽火车头霸体前冲
        p.actionKey = null;
        p.dashTimer = 0.46;
        p.dashSpeedMult = 2.4;
        p.dashKind = "steam";
        p.dashTint = "sepia(0.8) saturate(2.5) hue-rotate(-10deg)";
        p.dashHitIds.clear();
        p.shadowEmitTimer = 0;
        this.audio.sfx("steam");
        w.shake = 10;
        return;
      }
      if (key === "O") {
        // 美食狂欢：12颗大力丸流星雨 + 20% 治愈光环
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("heal");
        this._showCutin(p, sk, 1.8);
        const heal = Math.min(p.hpMax - p.hp, Math.round(p.hpMax * (sk.healPct || 0.2)));
        p.hp += heal;
        if (heal > 0) this._spawnPopup(p.x, p.y - 0.18, `+${heal}`, "#4ade80", true);
        if (fx) {
          fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 16, endR: 200, rings: 2, color: "#4ade80", life: 0.55 });
        }
        for (let m = 0; m < 12; m++) {
          this._schedule(m * 0.12, () => {
            const aim=w.boss && !w.boss.dead ? w.boss : w.enemies.find(e=>!e.dead);
            const mx = m%3===0 && aim ? aim.x : w.camX + 0.08 + Math.random() * 0.84;
            w.projectiles.push({
              from: "player",
              kind: "power",
              isMeteor: true,
              x: mx - 0.08,
              y: -0.05,
              vx: 0.16,
              vy: 0.85,
              gravity: 1.2,
              mult: sk.mult * 0.48,
              sparkColor: "#ff9e2c",
              life: 2.0,
              maxLife: 2.0,
            });
          });
        }
        return;
      }
    }

    // ---------- 7. 猪貂蝉 ZDC ----------
    if (cid === "ZDC") {
      if (key === "J") {
        this.audio.sfx("slash");
        if (fx) {
          fx.spawnPetals(w, p.x + p.facing * 0.06, p.y - 0.08, 7, "#ff6fa5");
          fx.spawnStarBurst(w, p.x + p.facing * 0.07, p.y - 0.08, "#ffd6e7", 4);
        }
        return;
      }
      if (key === "U") {
        // 盐汽水喷射：持续高压冰蓝气泡水柱
        p.actionKey = null;
        this.audio.sfx("water");
        if (fx) {
          fx.spawnBeam(w, {
            kind: "hydroBeam",
            x: p.x + p.facing * 0.03,
            y: p.y - 0.08,
            facing: p.facing,
            length: 0.40,
            width: 46,
            followPlayer: true, offsetX: .03, offsetY: -.08,
            life: 0.52,
          });
        }
        const waterDir=p.facing;
        for (let t = 0; t < 3; t++) {
          this._schedule(t * 0.14, () => {
            this._damageArea(p.x + waterDir * .23, p.y - 0.08, .20, 0.12, sk.mult * 0.44, 0.1, "#66e6ff", 2.2);
          });
        }
        return;
      }
      if (key === "I") {
        // 闪避步：樱花瞬步 + 反手花瓣爆裂环
        p.actionKey = null;
        p.dashTimer = 0.24;
        p.dashSpeedMult = 3.2;
        p.dashKind = "petal";
        p.dashTint = "hue-rotate(-30deg) saturate(2.5) brightness(1.15)";
        p.shadowEmitTimer = 0;
        this.audio.sfx("dash");
        if (fx) {
          fx.spawnPetals(w, p.x, p.y - 0.08, 12, "#ff85b3");
          fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 16, endR: 120, rings: 2, color: "#ff85b3", life: 0.34 });
        }
        this._schedule(0.24, () => {
          if (fx) fx.spawnPetals(w, p.x, p.y - 0.08, 14, "#ff6fa5");
          this._damageArea(p.x, p.y - 0.08, 0.18, 0.16, sk.mult, 0.2, "#ff85b3");
        });
        return;
      }
      if (key === "O") {
        // 一口盐汽水喷死你：全屏超高压洪流巨炮 1.2s
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("water");
        w.shake = 18;
        this._showCutin(p, sk, 1.5);
        if (fx) {
          fx.spawnBeam(w, {
            kind: "hydroBeam",
            x: p.x + p.facing * 0.03,
            y: p.y - 0.085,
            facing: p.facing,
            length: 0.92,
            width: 96,
            followPlayer: true, offsetX: .03, offsetY: -.085,
            life: 1.22,
          });
        }
        const waterDir=p.facing;
        for (let t = 0; t < 5; t++) {
          this._schedule(t * 0.22, () => {
            this.audio.sfx("water");
            this._damageArea(p.x + waterDir * .49, p.y - 0.085, .46, 0.22, sk.mult * 0.36, 0.25, "#66e6ff", 2.8);
          });
        }
        return;
      }
    }

    // ---------- 8. 猪神奇 ZSQ ----------
    if (cid === "ZSQ") {
      if (key === "J") {
        this.audio.sfx("slash");
        p.x = this._clampX(p.x + p.facing * 0.07);
        if (fx) {
          fx.spawnBeam(w, {
            kind: "lanceBeam",
            x: p.x - p.facing * 0.04,
            y: p.y - 0.06,
            facing: p.facing,
            length: 0.20,
            width: 30,
            color: "#a855f7",
            outerColor: "#e879f9",
            life: 0.22,
          });
        }
        return;
      }
      if (key === "U") {
        // 扫堂腿：地面紫色旋风尘暴 2段击飞
        p.actionKey = null;
        this.audio.sfx("whirlwind");
        if (fx) {
          fx.spawnWhirlwind(w, {
            x: p.x,
            y: p.y,
            followPlayer: true,
            radiusX: 0.14,
            radiusY: 0.045,
            height: 0.09,
            rings: 3,
            color: "#a855f7",
            edgeColor: "#e879f9",
            life: 0.40,
          });
        }
        this._schedule(0.04, () => this._damageArea(p.x, p.y - 0.05, 0.20, 0.12, sk.mult * 0.55, 0.3, "#c084fc"));
        this._schedule(0.20, () => this._damageArea(p.x, p.y - 0.05, 0.22, 0.12, sk.mult * 0.65, 0.4, "#e879f9"));
        return;
      }
      if (key === "I") {
        // 极速下砸：先短跳再流星下砸引发紫雷地裂
        p.actionKey = null;
        this.audio.sfx("jump");
        p.vy = -0.52;
        p.isGround = false;
        this._schedule(0.18, () => {
          p.vy = 1.65;
          p.slamPending = true;
          p.slamMult = sk.mult;
          this.audio.sfx("dash");
        });
        return;
      }
      if (key === "O") {
        // 暴走连踢：5段瞬移锁敌闪现连踢 + 紫雷斜斩 + 扣10%血梗
        p.actionKey = null;
        this.audio.sfx("ultimate");
        this.audio.sfx("thunder");
        p.berserkTimer = 1.8;
        this._showCutin(p, sk, 1.5);
        const selfDmg = p.awakened ? 0 : Math.min(p.hp-1, Math.round(p.hpMax * 0.1));
        p.hp = Math.max(1, p.hp - selfDmg);
        if (selfDmg) this._spawnPopup(p.x, p.y - 0.16, `-${selfDmg}`, "#c084fc", false);
        if (fx) fx.spawnFlash(w, "#2e0854", 0.55, 1.4);

        for (let step = 0; step < 5; step++) {
          this._schedule(0.16 + step * 0.24, () => {
            const alive = w.enemies.filter((e) => !e.dead);
            let tx = p.x + (Math.random() - 0.5) * 0.35;
            let ty = p.y;
            if (alive.length) {
              const target = alive[step % alive.length];
              tx = target.x + (step % 2 === 0 ? -0.05 : 0.05);
              ty = target.y;
            } else if (w.boss && !w.boss.dead) {
              tx = w.boss.x + (step % 2 === 0 ? -0.08 : 0.08);
              ty = w.boss.y;
            }
            this._emitShadow(p, "hue-rotate(250deg) saturate(3.2) brightness(1.15)", 0.85);
            p.x = this._clampX(tx);
            p.y = Math.max(0.20, Math.min(0.92, ty));
            p.physicsX=p.x;
            p.vy=0;
            p.facing = step % 2 === 0 ? 1 : -1;
            this.audio.sfx("teleport");
            w.shake = 14;
            if (fx) {
              fx.spawnScreenSlash(w, {
                x: Math.max(0.08, Math.min(0.92, p.x - w.camX)),
                y: p.y - 0.07,
                angle: -0.7 + step * 0.36,
                length: 0.72,
                thickness: 16,
                color: "#a855f7",
                edgeColor: "#ffffff",
                life: 0.24,
              });
              fx.spawnLightning(w, { x: p.x, y: p.y, color: "#c084fc", width: 8, life: 0.20 });
            }
            this._damageArea(p.x, p.y - 0.06, 0.26, 0.20, sk.mult * 0.36, 0.35, "#c084fc");
          });
        }
        this._schedule(1.42, () => {
          this.audio.sfx("explosion");
          this._hitstop(0.05);
          w.shake = 24;
          if (fx) {
            fx.spawnGroundCrack(w, { x: p.x, y: p.y, color: "#a855f7", pillarHeight: 0.38, pillarWidth: 0.12, width: 0.22, shards: 18 });
            fx.spawnSonicRing(w, { x: p.x, y: p.y - 0.08, fullCircle: true, startR: 25, endR: 520, rings: 3, color: "#c084fc", life: 0.48 });
          }
          this._damageArea(this._screenCenterX(), 0.5, 0.75, 1.2, sk.mult * 0.72, 0.6, "#c084fc");
        });
        return;
      }
    }

    // 默认兜底近战反馈
    this.audio.sfx(key === "J" ? "slash" : "skill");
  }

  _showCutin(p, sk, duration = 1.8) {
    this.world.cutin = {
      title: `${p.charDef.name} · ${sk.short || sk.name}`,
      imgKey: p.charDef.cutin,
      danmuKey: p.charDef.danmu || null,
      color: p.charDef.color,
      timer: Math.min(duration, 1),
      maxTimer: Math.min(duration, 1),
    };
  }

  _applyMeleeHitbox(key) {
    const w = this.world;
    const p = w.player;
    const sk = p.charDef.skills[key];
    if (!sk || sk.mult <= 0 || sk.projectile || sk.screenClear || sk.clearBullets || sk.summonExcavator) return;

    const rangeX = sk.range || 0.15;
    const cx = p.x + p.facing * (rangeX * 0.5);
    const cy = p.y - 0.07;

    for (const e of w.enemies) {
      if (e.dead || p.actionHitIds.has(e.id)) continue;
      if (Math.abs(e.x - cx) < rangeX * 0.75 && Math.abs(e.y - 0.05 - cy) < 0.16) {
        p.actionHitIds.add(e.id);
        this._hitEnemy(e, sk.mult, sk.knockback || 1, sk.stun || 0, p.charDef.color);
      }
    }
    if (w.boss && !w.boss.dead && !p.actionHitIds.has(w.boss.id)) {
      if (Math.abs(w.boss.x - cx) < rangeX * 0.85 + 0.05 && Math.abs(w.boss.y - 0.12 - cy) < 0.22) {
        p.actionHitIds.add(w.boss.id);
        this._hitBoss(sk.mult, sk.stun || 0, p.charDef.color);
      }
    }
  }

  _damageArea(cx, cy, rx, ry, mult, stun = 0, sparkColor = "#ffd56b", knockback = 1.6) {
    const w = this.world;
    for (const e of w.enemies) {
      if (e.dead) continue;
      if (Math.abs(e.x - cx) <= rx && Math.abs(e.y - cy) <= ry) {
        this._hitEnemy(e, mult, knockback, stun, sparkColor);
      }
    }
    if (w.boss && !w.boss.dead && Math.abs(w.boss.x - cx) <= rx + 0.06 && Math.abs(w.boss.y - cy) <= ry + 0.1) {
      this._hitBoss(mult, stun, sparkColor);
    }
  }

  _modifyDamage(p,dmg,target) {
    const scale = {ZYF:1.17,ZXX:1.52,ZYD:0.94,ZXB:0.76,ZDL:1.23,ZGL:1.39,ZDC:1.12,ZSQ:0.88};
    dmg = Math.max(1,Math.round(dmg * scale[p.charId] * (p.swordTime>0 ? 1.22 : 1)));
    if (p.charId==="ZXB" && p.lvbuTimer>0 && target.id==="boss_lajiang")
      dmg = Math.max(1,Math.round(dmg*0.76));
    return this.tower ? this.tower.damage(p,dmg,target) : dmg;
  }

  _starLimit() {
    return 32 + this.stageIndex * 6;
  }

  _hitEnemy(e, mult, knockback = 1, stun = 0, sparkColor = "#ffd56b") {
    if (e.dead || this.world.playerDead || this.world.stageCleared || this.world.player.hp <= 0) return;
    const p = this.world.player;
    let dmg = window.PIG_DATA.formulas.calcPlayerDamage(
      mult,
      p.ack,
      p.charDef.stats.ackBase,
      e.fang,
      p.charId === "ZXB" && p.lvbuTimer > 0
    );
    dmg = this._modifyDamage(p,dmg,e);
    if(e.guard>0 && (p.x-e.x)*e.facing>0) dmg=Math.ceil(dmg*0.55);
    e.hp -= dmg;
    e.hitFlash = 0.14;
    if (stun > 0) e.stunTimer = Math.max(e.stunTimer, stun);

    const dir = e.x >= p.x ? 1 : -1;
    e.x = this._clampX(e.x + dir * 0.032 * knockback);
    p.mp = Math.min(3.0, p.mp + 0.18 + (this.tower?.ranks.charge || 0) * 0.12 + (p.tideTime>0 ? 0.15 : 0));

    this.audio.sfx("hit");
    if (dmg >= 90) this._hitstop(0.032);
    if (window.PigVFX) window.PigVFX.spawnHitSparks(this.world, e.x, e.y - 0.06, sparkColor, 7, dir);
    this._spawnPopup(e.x, e.y - 0.11, `-${dmg}`, "#ff3b5c", dmg >= 60);

    if (e.hp <= 0) {
      e.hp = 0;
      e.dead = true;
      this.world.huntCount++;
      this.checkAutoLevelUp(this.tower ? (e.elite?18:10) : (e.elite?13:7));
      this.tower?.healOnKill(p);
      if(Math.random()<(this.tower?0.32:0.48)) this._spawnDrop("heal", e.x, e.y - 0.05);
      if (e.elite || Math.random() <= 0.65) this._spawnDrop("power", e.x, e.y - 0.05);
    }
  }

  _hitBoss(mult, stun = 0, sparkColor = "#ff7b54") {
    const w = this.world;
    const b = w.boss;
    const p = w.player;
    if (!b || b.dead || p.hp<=0) return;
    let dmg = window.PIG_DATA.formulas.calcPlayerDamage(
      mult,
      p.ack,
      p.charDef.stats.ackBase,
      b.fang,
      p.charId === "ZXB" && p.lvbuTimer > 0
    );
    dmg = this._modifyDamage(p,dmg,b);
    b.hp -= dmg;
    b.hitFlash = 0.14;
    if (stun > 0) b.stunTimer = Math.max(b.stunTimer, stun * 0.7);
    p.mp = Math.min(3.0, p.mp + 0.22 + (this.tower?.ranks.charge || 0) * 0.12 + (p.tideTime>0 ? 0.15 : 0));

    this.audio.sfx("hit");
    if (dmg >= 120) this._hitstop(0.035);
    if (window.PigVFX) window.PigVFX.spawnHitSparks(w, b.x, b.y - 0.14, sparkColor, 10, b.x >= p.x ? 1 : -1);
    this._spawnPopup(b.x + (Math.random() - 0.5) * 0.04, b.y - 0.24, `-${dmg}`, "#ff3b5c", true);

    if (b.hp <= 0) {
      b.hp = 0;
      b.dead = true;
      w.stageCleared = !this.tower;
      w.projectiles = [];
      w.shake = 22;
      this._hitstop(0.055);
      if (window.PigVFX) {
        window.PigVFX.spawnSonicRing(w, { x: b.x, y: b.y - 0.12, fullCircle: true, startR: 30, endR: 520, rings: 3, color: "#ffd166", life: 0.6 });
        window.PigVFX.spawnStarBurst(w, b.x, b.y - 0.12, "#ffe066", 12);
      }
      this.checkAutoLevelUp(40);
      const save = this.getCharSave();
      if (this.tower) {
        this.tower.healOnKill(p);
        return;
      }
      const limit = this._starLimit();
      const stars = w.time<=limit ? 3 : w.time<=limit*1.5 ? 2 : 1;
      this.run.stars+=stars;
      const earnedSkin = stars===3 && !this._hasSkin(save);
      save.skinUnlocked=this._hasSkin(save)||stars===3;
      save.bestStars ||= {};
      save.bestStars[this.stageIndex] = Math.max(stars, save.bestStars[this.stageIndex]||0);
      save.bestTimes ||= {};
      const previousBest = save.bestTimes[this.stageIndex];
      if (w.time > 0 && (!previousBest || w.time < previousBest)) save.bestTimes[this.stageIndex] = w.time;
      w.drops.length=0;
      save.mapNum = Math.max(save.mapNum || 0, Math.min(4, this.stageIndex + 1));
      const won = this.run.clear(this.stageIndex,p,save);

      this.saveNow(true);

      this.audio.sfx("clear");
      this.audio.playBgm("bgm_game");
      document.getElementById("bossBarWrap").classList.remove("visible");
      this._releaseInputs();
      document.getElementById("hudLayer").inert = true;
      document.getElementById("toast").classList.remove("show");
      const displayTime = (Math.ceil(w.time * 10 - 1e-8) / 10).toFixed(1);
      document.getElementById("stageStars").textContent = "★".repeat(stars)+"☆".repeat(3-stars)+`　${displayTime} 秒 · ${this.run.stars}/15`;
      const banner = document.getElementById("stageClearBanner");
      const isFinal = this.stageIndex >= window.PIG_DATA.stages.length - 1;
      const clearTitle = document.getElementById("clearTitle");
      const clearDesc = document.getElementById("clearDesc");
      const nextBtn = document.getElementById("btnNextStage");
      if (clearTitle) clearTitle.textContent = isFinal ? "全通关!" : `第 ${this.stageIndex + 1} 关通过`;
      const [name,effect] = Challenge.awakenings[p.charId];
      if (clearDesc) clearDesc.textContent = [
        previousBest && w.time < previousBest && "打破个人纪录",
        stars < 3 && `三星目标 ${limit} 秒`,
        won && `觉醒「${name}」${effect}`,
        earnedSkin && `新装「${window.PIG_SKINS?.[p.charId]?.name}」`,
        this.storageFailed && "存档不可写，进度仅本次有效"
      ].filter(Boolean).join(" · ");
      if (nextBtn) nextBtn.textContent = isFinal ? "↻ 再来一局" : "下一关 ▶";
      banner?.classList.add("active");
      if (nextBtn) this._focusResult(nextBtn);
    }
  }

  _hurtPlayer(dmg) {
    const p = this.world.player;
    if (this.world.stageCleared || this.world.boss?.dead || p.hp<=0 || p.hurtIframes>0 || p.dashTimer>0) return;
    if (p.shields>0) {
      p.shields--;
      p.hurtIframes=0.8;
      this._spawnPopup(p.x,p.y-0.15,"格挡","#74eeff",true);
      return;
    }

    if (this.tower?.ranks.armor) dmg = Math.max(1, Math.round(dmg * 0.85 ** this.tower.ranks.armor));
    // 降低同一次贴身碰撞对低基础生命角色的惩罚。
    if (p.charDef.stats.hpMax<=230) {
      const reduction=!this.tower && p.charId==="ZDC" ? .82 : .88;
      dmg=Math.max(1,Math.round(dmg*reduction));
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.hitFlash = 0.22;
    p.hurtIframes = 0.72;
    this.world.shake = 8;
    this.audio.sfx("hurt");
    this._spawnPopup(p.x, p.y - 0.15, `-${dmg}`, "#ff9e44", false);
  }

  _spawnDrop(kind, x, y) {
    this.world.drops.push({
      kind,
      x,
      y,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -0.32,
      life: 14,
    });
  }

  _spawnPopup(x, y, text, color, big) {
    this.world.popups.push({ x, y, text, color, big, life: 1.2 });
  }

  // 只有敌人首次阵亡时发放经验，局外存档不参与计算。
  checkAutoLevelUp(xp) {
    const save=this.run.statsBase, charId=this.run.id, def=this.world.player.charDef;
    if(!Number.isFinite(xp) || xp<=0 || save.level>=15 || this.world.player.hp<=0) return 0;
    save.xp+=xp;

    let gained=0;
    while(save.level<15 && save.xp>=save.next) {
      save.xp-=save.next;
      save.next+=12;
      save.level += 1;
      save.hpMax = +(save.hpMax + 30 * def.stats.hpBase).toFixed(1);
      save.ack = +(save.ack + 5 * def.stats.ackBase).toFixed(1);
      save.fang = +(save.fang + 5 * def.stats.fangBase).toFixed(1);
      gained++;
    }
    if (gained === 0) return 0;
    if(save.level===15) save.xp=0;

    const p = this.world.player;
    if (p && p.charId === charId) {
      // 升级补满全状态：满血、满 3 格能量、清空技能冷却、短暂无敌护盾
      p.hpMax = save.hpMax;
      p.ack = save.ack;
      this.tower?.apply(p, save);
      p.hp = p.hpMax;
      p.mp = 3.0;
      p.hurtIframes = Math.max(p.hurtIframes || 0, 1.0);
      for (const k of Object.keys(p.cds)) p.cds[k] = 0;
      p.fang = save.fang;
      if (window.PigVFX) {
          window.PigVFX.spawnSonicRing(this.world, {
            x: p.x,
            y: p.y - 0.09,
            fullCircle: true,
            startR: 16,
            endR: 210,
            rings: 2,
            color: "#ffd166",
            life: 0.48,
          });
          window.PigVFX.spawnSonicRing(this.world, {
            x: p.x,
            y: p.y - 0.09,
            fullCircle: true,
            startR: 10,
            endR: 160,
            rings: 1,
            color: "#4cc9f0",
            life: 0.42,
          });
          window.PigVFX.spawnStarBurst(this.world, p.x, p.y - 0.10, "#ffe066", 12);
      }
    }
    this.audio.sfx("levelup");
    const pulse=document.getElementById("levelPulse");
    pulse.textContent=`Lv.${save.level} ↑ 满血`;
    pulse.animate?.([{opacity:1},{opacity:1,offset:0.75},{opacity:0}],1500);
    return gained;
  }

  // ===== HUD & UI 渲染 =====
  _updateHud() {
    const w = this.world;
    const p = w.player;
    if (!p) return;
    const save = this.run.statsBase;

    const screenX = p.x - w.camX;
    this.controlBar.classList.toggle("player-left", screenX < 0.18 && p.y > 0.48);
    this.controlBar.classList.toggle("player-right", screenX > 0.74 && p.y > 0.55);

    const lvEl = document.getElementById("hudCharLv");
    if (lvEl) lvEl.textContent = `Lv.${save.level}`;
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.hpMax) * 100));
    const hpFill = document.getElementById("hpFill");
    if (hpFill) hpFill.style.width = `${hpPct}%`;
    const hpText = document.getElementById("hpText");
    if (hpText) hpText.textContent = `${Math.ceil(p.hp)} / ${Math.ceil(p.hpMax)}` + (p.shields ? "　盾×"+p.shields : "");

    for (let i = 0; i < 3; i++) {
      const fill = Math.max(0, Math.min(1, p.mp - i));
      const orb = document.getElementById(`mpOrb${i}`);
      if (orb) orb.style.width = `${fill * 100}%`;
    }

    const full=save.level>=15;
    document.getElementById("xpFill").style.width=(full?100:100*save.xp/save.next)+"%";
    document.getElementById("xpText").textContent=full?"MAX":`EXP ${save.xp}/${save.next}`;
    const stageBadge = document.getElementById("stageBadge");
    const killBadge = document.getElementById("killBadge");
    if (stageBadge) stageBadge.textContent = this.tower ? `第 ${this.tower.floor} 层` :
      `${this.stageIndex + 1}/${window.PIG_DATA.stages.length} · ${Math.floor(w.time)}s`;
    if (killBadge) {
      if (w.bossSpawned) {
        killBadge.textContent = "👹 BOSS";
      } else if (w.zoneCleared) {
        killBadge.textContent = w.zoneIndex === 0 ? "GO ➔ 2区" : "GO ➔ BOSS";
      } else {
        const remain = w.enemies.filter((e) => !e.dead).length + (w.wavePending || 0);
        killBadge.textContent = this.tower ? `${this.tower.elite ? "精英" : "围攻"} · 剩${remain}` : `${w.zoneIndex + 1}区 · 剩${remain}`;
      }
    }

    if (w.boss && !w.boss.dead) {
      const bpct = Math.max(0, (w.boss.hp / w.boss.maxHp) * 100);
      const bFill = document.getElementById("bossHpFill");
      if (bFill) bFill.style.width = `${bpct}%`;
      const bText = document.getElementById("bossHpText");
      if (bText) bText.textContent = `${Math.ceil(w.boss.hp)}`;
    }

    for (const k of ["J", "U", "I", "O", "L"]) {
      const btn = document.getElementById(`btnSkill${k}`);
      if (!btn || btn.classList.contains("hidden")) continue;
      const sk = p.charDef.skills[k];
      const mask = btn.querySelector(".cd-mask");
      if (mask && sk && sk.cd > 0) {
        const duration = sk.cd * (k === "J" ? 1 : 0.85 ** (this.tower?.ranks.tempo || 0));
        mask.style.height = `${Math.min(100, (p.cds[k] / duration) * 100)}%`;
        if (k !== "J" && p.cds[k] > 0) btn.dataset.cd = p.cds[k] > 1 ? Math.ceil(p.cds[k]) : p.cds[k].toFixed(1);
        else delete btn.dataset.cd;
        btn.classList.toggle("low-energy", p.mp+1e-6 < sk.mp);
        btn.classList.toggle("buffered",p.queuedSkill===k);
      }
      if (k === "O") {
        btn.classList.toggle("ult-ready", p.mp+1e-6 >= 3 && p.cds.O <= 0 && p.lvbuTimer<=0);
      }
    }
  }

  _hasSkin(save) {
    return !!save.skinUnlocked || Object.values(save.bestStars||{}).includes(3);
  }

  _cardSrc(c) {
    const src=window.PIG_ASSETS.ui[c.card]?.src||"";
    return this.getCharSave(c.id).skinEquipped ? src.replace("assets/","assets/skins/") : src;
  }

  _renderMenuCharStrip() {
    this._prepareSelection();
    const save = this.getCharSave();
    const [name, effect] = Challenge.awakenings[this.selectedCharId];
    const skin=window.PIG_SKINS[this.selectedCharId];
    const toggle=document.getElementById("skinToggle");
    toggle.disabled=!this._hasSkin(save);
    toggle.title=skin.theme;
    toggle.setAttribute("aria-pressed",String(!!save.skinEquipped));
    toggle.textContent=toggle.disabled ? "单关三星解锁新装" : save.skinEquipped ? "✓ "+skin.name+" · 换回" : "换装 · "+skin.name;
    document.getElementById("mastery").textContent = (save.classicWins ? "♛ 已觉醒 ×" + save.classicWins : "一命通关解锁") + `「${name}」 · ${effect}`;
    document.getElementById("classicStars").textContent="★ "+Object.values(save.bestStars||{}).reduce((sum,n)=>sum+n,0)+"/15";
    document.getElementById("bestFloor").textContent = "最高 " + (this.getCharSave().towerBest || 0) + " 层";
    const strip = document.getElementById("menuCharStrip");
    if (!strip) return;
    strip.innerHTML = "";
    for (const c of window.PIG_DATA.characters) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role","option");
      btn.setAttribute("aria-selected",String(c.id === this.selectedCharId));
      btn.className = `menu-pig-btn${c.id === this.selectedCharId ? " selected" : ""}`;
      btn.title = c.name;
      if (this.getCharSave(c.id).classicWins) btn.classList.add("champion");
      btn.tabIndex = c.id === this.selectedCharId ? 0 : -1;
      btn.innerHTML = `<img src="${this._cardSrc(c)}" alt=""><span>${c.name}</span>`;
      btn.addEventListener("click", () => {
        this.audio.sfx("click");
        if (this.run) return;
        this.selectedCharId = c.id;
        this.saveNow(true);
        this._renderMenuCharStrip();
        strip.querySelector(".selected")?.focus({preventScroll:true});
      });
      strip.appendChild(btn);
    }
  }

  showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  // ===== DOM 与按键绑定 =====
  _canPlay() {
    return this.scene === "Game" && this.run?.alive && !this.paused && !this.hiddenPaused && !this.portraitBlocked &&
      !this.world.stageCleared && !this.world.playerDead && this.world.player?.hp > 0;
  }

  _bindBattleControls() {
    this.controlBar = document.querySelector(".hud-bottom");
    this.heldPointers = new Map();
    const buttons = new Map();
    const bind = (id, action, prop) => {
      const el = document.getElementById(id);
      const pad = el.classList.contains("dpad-btn");
      const button = {el, action, prop, pad};
      buttons.set(el, button);
      el.addEventListener("pointerdown", e => {
        if (e.button !== 0 || !this._canPlay()) return;
        e.preventDefault();
        // 全局抬起监听也能处理不支持指针捕获的内嵌浏览器。
        try { el.setPointerCapture?.(e.pointerId); } catch {}
        press(e.pointerId, button);
      });
      if (action) el.addEventListener("click", e => {
        if (e.detail === 0 && this._canPlay()) action();
      });
    };
    const sync = () => {
      const active = new Set();
      for (const {button, carry} of this.heldPointers.values()) {
        active.add(button);
        if (carry) active.add(carry);
      }
      for (const key of buttons.values()) {
        key.el.classList.toggle("pressed", active.has(key));
        if (key.prop) this.touchInput[key.prop] = active.has(key);
      }
    };
    const press = (id, button) => {
      const old = this.heldPointers.get(id)?.button;
      const carry = button.el.id === "btnJump" && old?.prop ? old : null;
      this.heldPointers.set(id, {button, carry});
      sync();
      button.action?.();
    };
    for (const k of ["J","U","I","O","L"]) {
      bind("btnSkill"+k, () => this.triggerSkill(k), k === "J" ? "attack" : null);
    }
    bind("btnMoveLeft", null, "left");
    bind("btnMoveRight", null, "right");
    bind("btnJump", () => this.jump());
    bind("btnDrop", () => this.jump(true));

    // 按住方向键滑到另一方向可换向，滑至上键可带着水平速度起跳。
    window.addEventListener("pointermove", e => {
      const old = this.heldPointers.get(e.pointerId)?.button;
      if (!old?.pad || e.pointerType === "mouse") return;
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest(".dpad-btn");
      const next = buttons.get(hit);
      if (!next || next === old) return;
      press(e.pointerId, next);
    });
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      window.addEventListener(type, e => {
        if (this.heldPointers.delete(e.pointerId)) sync();
      }, true);
    }
    window.addEventListener("resize", () => {
      if (this.heldPointers.size) this._releaseInputs();
    });
  }

  _releaseInputs() {
    this.keys = {};
    this.touchInput = {};
    this.heldPointers?.clear();
    if (this.world.player) this.world.player.queuedSkill = null;
    document.querySelectorAll(".pressed").forEach(el => el.classList.remove("pressed"));
  }

  _togglePause() {
    const dlg = document.getElementById("pauseDialog");
    if (dlg.open) {
      dlg.close();
    } else if (this._canPlay()) {
      this._releaseInputs();
      this.paused = true;
      dlg.showModal();
    }
  }

  _syncAudioControls() {
    const mute = document.getElementById("btnMute");
    mute.textContent = this.audio.muted ? "🔇" : "🔊";
    mute.setAttribute("aria-pressed",String(this.audio.muted));
    const bgm = document.getElementById("toggleBgm");
    bgm.disabled = this.audio.muted;
    bgm.checked = this.audio.bgmMuted || this.audio.muted;
    bgm.nextElementSibling.textContent = this.audio.muted ? "全局静音中" : "关闭音乐";
  }

  _toggleMute() {
    this.audio.toggleMute();
    this._syncAudioControls();
    this.saveNow(true);
  }

  _bindDom() {
    const unlock = () => this.audio.unlock();
    document.addEventListener("pointerdown", unlock, { once: true });
    document.getElementById("menuCharStrip").addEventListener("keydown",e=>{
      const keys = ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"];
      if (!keys.includes(e.code) || this.run || !e.target.matches(".menu-pig-btn")) return;
      e.preventDefault();
      const buttons = [...e.currentTarget.children];
      const row = buttons.filter(b => b.offsetTop === buttons[0].offsetTop).length;
      const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-row,ArrowDown:row}[e.code];
      const next = e.code==="Home" ? 0 : e.code==="End" ? buttons.length-1 :
        (buttons.indexOf(e.target)+step+buttons.length)%buttons.length;
      buttons[next]?.click();
    });

    document.getElementById("skinToggle").onclick=()=>{
      const save=this.getCharSave();
      if(this.run || !this._hasSkin(save))return;
      save.skinEquipped=!save.skinEquipped;
      this.saveNow(true);
      this._renderMenuCharStrip();
    };
    document.getElementById("btnTower").onclick = () => {
      this.audio.sfx("click");
      this.startNewRun(true);
    };
    document.getElementById("leaveTower").onclick = () => this._showRunResult(true);
    document.getElementById("btnStartGame")?.addEventListener("click", () => {
      this.audio.sfx("click");
      this.startNewRun();
    });
    document.getElementById("btnResetSave")?.addEventListener("click", () => {
      if (!confirm("永久清空所有角色的觉醒、新装、星数和爬塔纪录？")) return;
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch {
        this.showToast("无法重置，当前进度已保留");
        return;
      }
      this.recoveredSave = this.storageFailed = false;
      this.saveData = this._loadSave();
      this.selectedCharId = this.saveData.lastChar;
      this._storageNotice();
      this._renderMenuCharStrip();

      this.showToast("已重置");
    });

    const pauseDlg = document.getElementById("pauseDialog");
    const bindHudAction = (id, action) => {
      const el = document.getElementById(id);
      el.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        e.preventDefault();
        action();
      });
      el.addEventListener("click", e => {
        if (e.detail === 0 || !("PointerEvent" in window)) action();
      });
    };
    bindHudAction("btnPause", () => this._togglePause());
    pauseDlg?.addEventListener("close", () => {
      if (pauseDlg.open || this.tower?.offers.length || !this.run?.alive) return;
      this._releaseInputs();
      this.paused = false;
      this.lastTs = performance.now();
    });
    document.getElementById("btnPauseResume")?.addEventListener("click", () => pauseDlg?.close());
    bindHudAction("btnMute", () => this._toggleMute());

    // 重开 / 阵亡重来：一律从第1关开始
    document.getElementById("btnPauseRestart")?.addEventListener("click", () => {
      pauseDlg?.close();
      this.startNewRun(Boolean(this.tower));
    });
    document.getElementById("btnPauseMenu")?.addEventListener("click", () => {
      pauseDlg?.close();
      this.setScene("Menu");
    });
    document.getElementById("toggleBgm")?.addEventListener("change", () => {
      this.audio.toggleBgm();
      this._syncAudioControls();
      this.saveNow(true);
    });

    document.getElementById("btnRetryRun")?.addEventListener("click", () => {
      this.audio.sfx("click");
      this.startNewRun(Boolean(this.tower));
    });
    document.getElementById("btnDeadMenu")?.addEventListener("click", () => {
      this.audio.sfx("click");
      this.setScene("Menu");
    });

    document.getElementById("btnNextStage")?.addEventListener("click", () => {
      if (!this.world.stageCleared || this.tower || !this.run?.alive || this.run.cleared!==this.stageIndex+1) return;
      document.getElementById("stageClearBanner")?.classList.remove("active");
      if (this.stageIndex >= window.PIG_DATA.stages.length - 1) {
        this.startNewRun(Boolean(this.tower));
      } else {
        this._enterBattle(this.stageIndex + 1);
      }
    });
    document.getElementById("btnClearMenu")?.addEventListener("click", () => {
      document.getElementById("stageClearBanner")?.classList.remove("active");
      this.setScene("Menu");
    });

    this._bindBattleControls();
  }

  _bindInputs() {
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || this.hiddenPaused || this.portraitBlocked) return;
      const result = this.scene==="Game" && (this.world.stageCleared || this.world.playerDead);
      if (result && e.code==="Space" && (e.repeat || Date.now()<this.ignoreJumpUntil)) {
        e.preventDefault();
        return;
      }
      if (this._canPlay() && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Space"].includes(e.code)) e.preventDefault();
      if (e.repeat || this.keys[e.code]) return;
      if (e.code === "KeyM") {
        this._toggleMute();
        return;
      }
      if (this.scene !== "Game") return;
      if (this.tower?.offers.length) {
        if (/^(Digit|Numpad)[123]$/.test(e.code)) this.tower.pick(this, Number(e.code.slice(-1))-1);
        return;
      }
      if (e.code === "KeyP") {
        this._togglePause();
        return;
      }
      if (!this._canPlay()) return;
      this.keys[e.code] = true;

      if (e.code === "KeyK" || e.code === "KeyW" || e.code === "ArrowUp" || e.code === "Space") this.jump();
      else if (e.code === "KeyJ") this.triggerSkill("J");
      else if (e.code === "KeyU") this.triggerSkill("U");
      else if (e.code === "KeyI") this.triggerSkill("I");
      else if (e.code === "KeyO") this.triggerSkill("O");
      else if (e.code === "KeyL") this.triggerSkill("L");
    });

    window.addEventListener("blur", () => this._releaseInputs());
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.pigGame = new PigGameEngine();
  window.pigGame.init();
});
