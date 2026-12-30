// 《猪猪公寓》辅助 UI：主页角色招式速览 + 招式与玩法指引弹窗（兼容 file://）
(() => {
  "use strict";

  const SKILL_KEYS = ["J", "U", "I", "O", "L"];
  let currentCharId = null;
  let activeBriefSkill = "O";

  function getCharacters() {
    return (window.PIG_DATA && Array.isArray(window.PIG_DATA.characters))
      ? window.PIG_DATA.characters
      : [];
  }

  function getAwakening(charId) {
    if (typeof Challenge !== "undefined" && Challenge && Challenge.awakenings && Challenge.awakenings[charId]) {
      return Challenge.awakenings[charId];
    }
    return null;
  }

  function resolveCharId() {
    const game = window.pigGame;
    if (game) {
      if (game.scene === "Game" && game.world && game.world.player && game.world.player.charId) {
        return game.world.player.charId;
      }
      if (game.selectedCharId) return game.selectedCharId;
    }
    const selectedName = document.querySelector("#menuCharStrip .menu-pig-btn.selected span")?.textContent?.trim();
    if (selectedName) {
      const matched = getCharacters().find((c) => c.name === selectedName);
      if (matched) return matched.id;
    }
    return getCharacters()[0]?.id || "ZYF";
  }

  function getCharDef(charId) {
    const list = getCharacters();
    return list.find((c) => c.id === charId) || list[0] || null;
  }

  function getCharSave(charId) {
    const game = window.pigGame;
    if (game && typeof game.getCharSave === "function") {
      return game.getCharSave(charId) || {};
    }
    return {};
  }

  function hasSkinUnlocked(save) {
    const game = window.pigGame;
    if (game && typeof game._hasSkin === "function") return Boolean(game._hasSkin(save));
    return Boolean(save.skinUnlocked) || Object.values(save.bestStars || {}).includes(3);
  }

  function getCardSrc(charDef) {
    const game = window.pigGame;
    if (game && typeof game._cardSrc === "function") return game._cardSrc(charDef);
    return window.PIG_ASSETS?.ui?.[charDef.card]?.src || "";
  }

  function formatCost(sk) {
    if (sk.lvbuOnly) return "变身限定";
    if (!sk.mp) return "0 能";
    return `${sk.mp} 能`;
  }

  function formatCd(key, sk) {
    const rank = key === "J" ? 0 : window.pigGame?.tower?.ranks.tempo || 0;
    const cd = sk.cd * .85 ** rank;
    return `冷却 ${Number(cd.toFixed(2))} 秒`;
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function updateBriefTip(charDef, key) {
    const tipEl = document.getElementById("heroBriefTip");
    if (!tipEl || !charDef) return;
    const sk = charDef.skills[key] || charDef.skills.O || charDef.skills.J;
    if (!sk) {
      tipEl.textContent = "";
      return;
    }
    const cost = formatCost(sk);
    const cd = formatCd(key, sk);
    tipEl.textContent = "";
    tipEl.append(
      createEl("kbd", "tip-key", key),
      createEl("strong", "tip-name", sk.name),
      createEl("span", "tip-meta", `（${cost} · ${cd}）`),
      document.createTextNode(sk.desc || "")
    );
  }

  function renderHeroBrief() {
    const brief = document.getElementById("heroBrief");
    if (!brief) return;
    const charId = window.pigGame?.selectedCharId || resolveCharId();
    const charDef = getCharDef(charId);
    if (!charDef) return;

    if (currentCharId !== charDef.id) {
      currentCharId = charDef.id;
      activeBriefSkill = charDef.skills.O ? "O" : "J";
    }
    if (!charDef.skills[activeBriefSkill]) {
      activeBriefSkill = charDef.skills.O ? "O" : "J";
    }

    brief.style.setProperty("--hero-accent", charDef.color || "#ff5c8a");
    const nameEl = document.getElementById("heroBriefName");
    const roleEl = document.getElementById("heroBriefRole");
    const statsEl = document.getElementById("heroBriefStats");
    if (nameEl) nameEl.textContent = charDef.name;
    if (roleEl) roleEl.textContent = charDef.role;
    if (statsEl) {
      const s = charDef.stats;
      statsEl.textContent = `生命 ${s.hpMax} · 攻 ${s.ack} · 防 ${s.fang}`;
    }

    const strip = document.getElementById("heroBriefSkills");
    if (!strip) return;
    strip.replaceChildren();

    for (const key of SKILL_KEYS) {
      const sk = charDef.skills[key];
      if (!sk) continue;
      const chip = createEl("button", `hero-skill-chip${key === activeBriefSkill ? " active" : ""}`);
      chip.type = "button";
      chip.dataset.skillKey = key;
      chip.setAttribute("aria-pressed", String(key === activeBriefSkill));
      chip.title = `${key} · ${sk.name}（${formatCost(sk)}）${sk.desc}`;

      chip.append(
        createEl("kbd", "", key),
        createEl("span", "chip-name", sk.short || sk.name),
        createEl("em", `chip-cost${sk.mp >= 3 ? " is-ult" : sk.lvbuOnly ? " is-lvbu" : ""}`, formatCost(sk))
      );

      const activate = () => {
        if (activeBriefSkill === key) return;
        activeBriefSkill = key;
        for (const btn of strip.querySelectorAll(".hero-skill-chip")) {
          const on = btn.dataset.skillKey === key;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", String(on));
        }
        updateBriefTip(charDef, key);
      };
      chip.addEventListener("click", activate);
      chip.addEventListener("focus", activate);
      chip.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") activate();
      });
      strip.append(chip);
    }

    updateBriefTip(charDef, activeBriefSkill);
  }

  function renderHeroDialog() {
    const panel = document.getElementById("guidePanelHero");
    if (!panel) return;
    const charId = resolveCharId();
    const charDef = getCharDef(charId);
    if (!charDef) return;

    const save = getCharSave(charDef.id);
    const aw = getAwakening(charDef.id);
    const skin = window.PIG_SKINS?.[charDef.id] || null;
    const skinUnlocked = hasSkinUnlocked(save);
    const game = window.pigGame;
    const inRun = Boolean(game && game.scene === "Game" && game.run && game.run.statsBase);
    const runStats = inRun ? game.run.statsBase : null;

    panel.replaceChildren();
    panel.style.setProperty("--hero-accent", charDef.color || "#ff5c8a");

    // 1. 头部档案
    const head = createEl("div", "guide-hero-head");
    const avatarSrc = getCardSrc(charDef);
    if (avatarSrc) {
      const img = createEl("img", "guide-hero-avatar");
      img.src = avatarSrc;
      img.alt = charDef.name;
      head.append(img);
    }
    const meta = createEl("div", "guide-hero-meta");
    const titleRow = createEl("div", "guide-hero-title-row");
    titleRow.append(
      createEl("h2", "guide-hero-name", charDef.name),
      createEl("span", "hero-role-pill", charDef.role)
    );
    if (charDef.title) titleRow.append(createEl("span", "guide-hero-sub", charDef.title));
    meta.append(titleRow);
    if (charDef.quote) meta.append(createEl("p", "guide-hero-quote", `“${charDef.quote}”`));
    head.append(meta);
    panel.append(head);

    // 2. 属性概览
    const statsGrid = createEl("div", "guide-stat-grid");
    const base = charDef.stats;
    const statItems = [
      ["基础生命", String(base.hpMax)],
      ["基础攻击", String(base.ack)],
      ["基础防御", String(base.fang)],
      ["移动速度", `${Math.round(base.speed * 100)}%`],
    ];
    if (runStats) {
      statItems.push(["本局等级", `Lv.${runStats.level}`]);
    }
    for (const [label, val] of statItems) {
      const cell = createEl("div", "guide-stat-cell");
      cell.append(createEl("span", "", label), createEl("strong", "", val));
      statsGrid.append(cell);
    }
    panel.append(statsGrid);

    // 3. 大招觉醒
    if (aw) {
      const awakened = Boolean(save.classicWins);
      const awCard = createEl("div", `guide-awaken-card${awakened ? " unlocked" : ""}`);
      const awHead = createEl("div", "guide-awaken-head");
      awHead.append(
        createEl("strong", "", `♛ 大招觉醒 · ${aw[0]}`),
        createEl("span", "guide-status-pill", awakened ? `已觉醒 ×${save.classicWins}` : "一命连过经典 5 关解锁")
      );
      awCard.append(awHead, createEl("p", "", aw[1]));
      panel.append(awCard);
    }

    // 4. 新装信息
    if (skin) {
      const skinRow = createEl("div", "guide-skin-row");
      const statusText = save.skinEquipped ? "已穿戴" : skinUnlocked ? "已解锁（主页可换装）" : "任意单关三星解锁";
      skinRow.append(
        createEl("strong", "", `新装 · ${skin.name}`),
        createEl("span", "guide-skin-status", statusText),
        createEl("p", "", skin.theme || "")
      );
      panel.append(skinRow);
    }

    const records = createEl("div", "guide-records");
    records.setAttribute("aria-label", "经典闯关个人纪录");
    for (const {index} of window.PIG_DATA.stages) {
      const item = createEl("div");
      const stars = save.bestStars?.[index] || 0;
      const best = save.bestTimes?.[index];
      item.append(
        createEl("span", "", `第 ${index + 1} 关`),
        createEl("strong", "", "★".repeat(stars) + "☆".repeat(3 - stars)),
        createEl("small", "", best ? best.toFixed(1) + " 秒" : "—")
      );
      records.append(item);
    }
    panel.append(records);

    // 5. 完整招式表
    const skList = createEl("div", "guide-skill-list");
    for (const key of SKILL_KEYS) {
      const sk = charDef.skills[key];
      if (!sk) continue;
      const item = createEl("div", "guide-skill-card");
      const top = createEl("div", "guide-skill-top");
      const left = createEl("div", "guide-skill-left");
      left.append(createEl("kbd", "", key), createEl("strong", "", sk.name));
      const badges = createEl("div", "guide-skill-badges");
      badges.append(
        createEl("span", `guide-badge${sk.mp >= 3 ? " is-ult" : sk.lvbuOnly ? " is-lvbu" : ""}`, formatCost(sk)),
        createEl("span", "guide-badge is-cd", formatCd(key, sk))
      );
      top.append(left, badges);
      item.append(top, createEl("p", "", sk.desc || ""));
      skList.append(item);
    }
    panel.append(skList);
  }

  function setGuideTab(tabName) {
    const dlg = document.getElementById("aboutDialog");
    if (!dlg) return;
    document.getElementById("savePanel").hidden = !!window.pigGame?.run;
    const tabMap = {
      hero: "guidePanelHero",
      controls: "guidePanelControls",
      rules: "guidePanelRules",
    };
    for (const btn of dlg.querySelectorAll(".guide-tab")) {
      const on = btn.dataset.guideTab === tabName;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", String(on));
    }
    for (const [name, panelId] of Object.entries(tabMap)) {
      const panel = document.getElementById(panelId);
      if (panel) panel.hidden = name !== tabName;
    }
    const body = dlg.querySelector(".dlg-body");
    if (body) body.scrollTop = 0;
  }

  function openGuide(tabName) {
    const dlg = document.getElementById("aboutDialog");
    if (!dlg) return;
    renderHeroDialog();
    setGuideTab(tabName || "hero");
    if (!dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    }
  }

  function syncAll() {
    renderHeroBrief();
    const dlg = document.getElementById("aboutDialog");
    if (dlg && dlg.open) renderHeroDialog();
  }

  function initGuide() {
    const dlg = document.getElementById("aboutDialog");
    const pauseDlg = document.getElementById("pauseDialog");
    const charStrip = document.getElementById("menuCharStrip");
    const fileInput = document.getElementById("saveFile");
    const status = document.getElementById("saveStatus");
    document.getElementById("exportSave").onclick = () => {
      const game=window.pigGame;
      if (game.run) return;
      const data = {game:"PigApartment", version:1, chars:game.saveData.chars};
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
      a.download = "猪猪公寓-进度.json";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    };
    document.getElementById("importSave").onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file=fileInput.files[0];
      fileInput.value="";
      if (!file) return;
      const game=window.pigGame;
      try {
        if(file.size>1024*1024 || !game._mergeProgress(JSON.parse(await file.text()))) {
          throw new Error("Invalid backup");
        }
      } catch {
        status.textContent="无法读取，请选择本游戏导出的进度文件。";
        return;
      }
      status.textContent=game.saveNow(true) ? "已合并并保存八名角色的进度。" : "已合并，浏览器无法保存。请重新导出备份。";
      game._renderMenuCharStrip();
    };
    dlg.addEventListener("close",()=>{status.textContent="";});

    // 绑定指引页签切换与方向键导航
    if (dlg) {
      const tabs = Array.from(dlg.querySelectorAll(".guide-tab"));
      tabs.forEach((btn, idx) => {
        btn.addEventListener("click", () => {
          const tab = btn.dataset.guideTab;
          if (tab === "hero") renderHeroDialog();
          setGuideTab(tab);
        });
        btn.addEventListener("keydown", (e) => {
          if (e.code !== "ArrowRight" && e.code !== "ArrowLeft") return;
          e.preventDefault();
          const next = tabs[(idx + (e.code === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
          next.focus();
          if (next.dataset.guideTab === "hero") renderHeroDialog();
          setGuideTab(next.dataset.guideTab);
        });
      });

      new MutationObserver(() => {
        if (dlg.open) renderHeroDialog();
      }).observe(dlg, { attributes: true, attributeFilter: ["open"] });
    }

    // 主页 ? 按钮默认切到「按键与触控」（由原生 commandfor 或 engine 回退打开弹窗）
    document.getElementById("btnOpenAbout")?.addEventListener("click", () => {
      renderHeroDialog();
      setGuideTab("controls");
    });

    // 主页「招式与玩法 ▸」直达当前角色招式页
    document.getElementById("btnHeroDetails")?.addEventListener("click", () => {
      window.pigGame?.audio?.sfx?.("click");
      openGuide("hero");
    });

    // 暂停弹窗内「招式与按键」入口
    document.getElementById("btnPauseGuide")?.addEventListener("click", () => {
      window.pigGame?.audio?.sfx?.("click");
      openGuide("hero");
    });

    // 暂停弹窗被关闭（如按 P 继续）时同步关闭叠加的指引弹窗
    pauseDlg?.addEventListener("close", () => {
      if (dlg && dlg.open && window.pigGame?.scene === "Game") {
        dlg.close();
      }
    });

    // 监听角色条重绘，实时同步当前选中角色、觉醒与换装
    if (charStrip) {
      new MutationObserver(() => syncAll()).observe(charStrip, { childList: true });
    }

    syncAll();
    requestAnimationFrame(syncAll);
  }

  window.PigGuide = { sync: syncAll, open: openGuide };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGuide);
  } else {
    initGuide();
  }
})();
