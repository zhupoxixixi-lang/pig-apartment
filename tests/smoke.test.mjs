import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

// Load assets_manifest.js, rig_anims.js (if present), game_data.js, and vfx.js into a clean VM sandbox
const sandbox = { window: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/assets_manifest.js"), "utf8"), sandbox);
const rigAnimPath = path.join(ROOT, "js/rig_anims.js");
const hasRigAnims = fs.existsSync(rigAnimPath);
if (hasRigAnims) {
  vm.runInNewContext(fs.readFileSync(rigAnimPath, "utf8"), sandbox);
}
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/game_data.js"), "utf8"), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/vfx.js"), "utf8"), sandbox);

const ASSETS = sandbox.window.PIG_ASSETS;
const DATA = sandbox.window.PIG_DATA;
const VFX = sandbox.window.PigVFX;
const RIG_ANIMS = sandbox.window.PIG_RIG_ANIMS;

assert.ok(ASSETS && DATA && VFX, "PIG_ASSETS, PIG_DATA, and PigVFX must load cleanly");

// 1. Verify every declared asset file exists on disk and is non-empty
const checkedFiles = [];
function walkAssets(obj) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) return obj.forEach(walkAssets);
  if (typeof obj.src === "string") {
    const full = path.join(ROOT, obj.src);
    assert.ok(fs.existsSync(full), `Missing asset: ${obj.src}`);
    const sz = fs.statSync(full).size;
    assert.ok(sz > 0, `Empty asset: ${obj.src}`);
    checkedFiles.push(obj.src);
  }
  for (const v of Object.values(obj)) walkAssets(v);
}
walkAssets(ASSETS.maps);
walkAssets(ASSETS.ui);
walkAssets(ASSETS.sheets);
walkAssets(ASSETS.rigs);
walkAssets(ASSETS.audio);
vm.runInNewContext(fs.readFileSync(path.join(ROOT,"assets/skins/manifest.js"),"utf8"),sandbox);
for(const c of DATA.characters){
  const skin=sandbox.window.PIG_SKINS[c.id];
  assert.ok(skin.files.includes(ASSETS.ui[c.card].src),c.id);
  for(const src of skin.files)walkAssets({src:src.replace("assets/","assets/skins/")});
}
assert.ok(checkedFiles.length >= 100, `Expected >=100 assets, got ${checkedFiles.length}`);

// 2. Verify all 8 characters have valid cards, stats, skills, and visual assets
assert.equal(DATA.characters.length, 8, "Must have all 8 characters");
const expectedIds = ["ZYF", "ZXX", "ZYD", "ZXB", "ZDL", "ZGL", "ZDC", "ZSQ"];
assert.deepEqual([...DATA.characters.map((c) => c.id)], expectedIds);

let skillCount = 0;
for (const c of DATA.characters) {
  assert.ok(ASSETS.ui[c.card], `Missing card sprite for ${c.id}`);
  assert.ok(c.stats.hpMax > 0 && c.stats.ack > 0 && c.stats.fang > 0);
  assert.ok(c.skills.J && c.skills.U && c.skills.I && c.skills.O, `Missing core skills for ${c.id}`);
  for (const sk of Object.values(c.skills)) {
    assert.ok(sk.short && sk.short.length <= 5, `Skill ${c.id}.${sk.name} needs short label`);
    skillCount++;
  }
  if (c.renderType === "rig") {
    assert.ok(ASSETS.rigs[c.id] && ASSETS.rigs[c.id].length >= 8, `Missing rig parts for ${c.id}`);
  } else {
    assert.ok(ASSETS.sheets[c.id] && ASSETS.sheets[c.id].idle, `Missing idle sheet for ${c.id}`);
  }
}
assert.equal(skillCount, 33, `Expected 33 total skills, got ${skillCount}`);

// 3. Verify all 6 map layouts have valid platforms
for (const mk of ["map1", "map2", "map3", "map4", "map5", "map6"]) {
  assert.ok(ASSETS.maps[mk], `Missing map image ${mk}`);
  const layout = ASSETS.layouts[mk];
  assert.ok(layout && layout.platforms.length >= 5, `Map ${mk} missing platforms`);
}

// 4. Verify 1080p canvas and script order in index.html
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
assert.ok(html.includes('width="1920"') && html.includes('height="1080"'), "Canvas must be 1920x1080");
assert.ok(html.includes("js/rig_anims.js"), "index.html must load js/rig_anims.js");
assert.ok(html.includes("js/vfx.js"), "index.html must load js/vfx.js");

// 5. Verify rig_anims.js schema when present
let rigClipCount = 0;
if (hasRigAnims) {
  assert.ok(RIG_ANIMS && typeof RIG_ANIMS === "object", "PIG_RIG_ANIMS must be an object");
  for (const rigKey of ["ZYF", "ZXX", "ZGL", "Wajueji"]) {
    assert.ok(RIG_ANIMS[rigKey], `Missing rig_anims entry for ${rigKey}`);
    for (const [clipName, clip] of Object.entries(RIG_ANIMS[rigKey])) {
      assert.ok(clip.duration > 0 && Array.isArray(clip.frames) && clip.frames.length > 0, `Invalid clip ${rigKey}.${clipName}`);
      rigClipCount++;
    }
  }
}

// 6. Verify exact REA-recovered formulas from Assembly-CSharp.dll
assert.deepEqual({ ...DATA.formulas.enemyStats(0) }, { hp: 120, ack: 8.4, fang: 7.7 });
assert.deepEqual({ ...DATA.formulas.bossStats(0) }, { hp: 900, ack: 21.0, fang: 12.0 });
assert.deepEqual({ ...DATA.formulas.bossStats(4) }, { hp: 4500, ack: 105.0, fang: 60.0 });
assert.deepEqual({ ...DATA.formulas.upgradeCost(0) }, { power: 3, money: 10 });
assert.deepEqual({ ...DATA.formulas.upgradeCost(14) }, { power: 31, money: 122 });

const dmgNormal = DATA.formulas.calcPlayerDamage(10, 5, 1.2, 10, false, () => 0.5);
const dmgLvbu = DATA.formulas.calcPlayerDamage(10, 5, 1.2, 10, true, () => 0.5);
assert.ok(dmgLvbu > dmgNormal, "Lvbu dazhao must apply 1.5x multiplier");

// 7. Verify VFX helper API exists and updates cleanly
const testWorld = { time: 0, vfx: [], player: { x: 0.5, y: 0.8 } };
VFX.spawnSlashArc(testWorld, { x: 0.5, y: 0.7, facing: 1 });
VFX.spawnWhirlwind(testWorld, { x: 0.5, y: 0.8, followPlayer: true });
VFX.spawnBeam(testWorld, { kind: "laserBeam", x: 0.5, y: 0.7, facing: 1 });
VFX.spawnGroundCrack(testWorld, { x: 0.5, y: 0.8 });
VFX.spawnSonicRing(testWorld, { x: 0.5, y: 0.7, facing: 1 });
VFX.spawnComicPop(testWorld, { x: 0.5, y: 0.6, text: "啪!" });
VFX.spawnLightning(testWorld, { x: 0.5, y: 0.8 });
VFX.spawnScreenSlash(testWorld, { x: 0.5, y: 0.5 });
VFX.spawnDiscoLight(testWorld, { fullScreen: true });
VFX.spawnGavelSlam(testWorld, { x: 0.5, y: 0.8 });
VFX.spawnSteamPuff(testWorld, 0.5, 0.7);
VFX.spawnPetals(testWorld, 0.5, 0.7);
VFX.spawnDust(testWorld, 0.5, 0.8);
assert.ok(testWorld.vfx.length >= 13, "All VFX primitives must spawn into world.vfx");
VFX.update(testWorld, 0.05);

// 8. Verify streamlined UI, Stage-1 run restart, auto-level-up & JS syntax
assert.ok(!html.includes("btnDoUpgrade") && !html.includes("btnOpenStats"), "Manual upgrade controls should be removed");
assert.ok(html.includes("menuCharStrip") && html.includes("gameOverBanner"), "Menu 1-click char strip and Game Over banner must exist");
for (const jsFile of ["js/outlines.js","js/mob_attacks.js","js/mob_art.js","js/boss_art.js","js/challenge.js", "js/tower.js", "js/vfx.js", "js/game_data.js", "js/audio.js", "js/renderer.js", "js/engine.js", "js/guide.js"]) {
  const src = fs.readFileSync(path.join(ROOT, jsFile), "utf8");
  new vm.Script(src, { filename: jsFile });
  if (jsFile === "js/engine.js") {
    assert.ok(src.includes("checkAutoLevelUp(") && src.includes("startNewRun("), "engine.js must implement checkAutoLevelUp and startNewRun");
  }
  if (jsFile === "js/renderer.js") {
    assert.ok(src.includes("_computeSkillMotion("), "renderer.js must implement per-character skill choreography");
  }
}

console.log(
  `PASS: Verified ${checkedFiles.length} assets, 8 chars (${skillCount} skills), 6 maps, 1080p canvas, VFX engine, ${hasRigAnims ? `${rigClipCount} rig clips` : "rig_anims pending"}, REA formulas, and JS syntax.`
);
