import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createGame} from "./harness.mjs";

test("Mobile startup loads one hero, shares in-flight images and retries a network failure",async()=>{
  const requests=new Map();
  class Image {
    set src(path) {
      requests.set(path,(requests.get(path)||0)+1);
      const fail=path==="assets/maps/map1.webp" && requests.get(path)===1;
      queueMicrotask(()=>fail?this.onerror():this.onload());
    }
  }
  const ctx=vm.createContext({window:{},Image,location:{protocol:"https:"}});
  for(const file of ["js/assets_manifest","assets/skins/manifest","js/renderer"]){
    vm.runInContext(fs.readFileSync(new URL("../"+file+".js",import.meta.url),"utf8"),ctx);
  }
  const r=vm.runInContext("new PigRenderer({getContext(){}})",ctx);
  assert.deepEqual(await Promise.all([r.prepareHero("ZYF",false),r.prepareHero("ZYF",false)]),[0,0]);
  assert.equal(requests.get("assets/maps/map1.webp"),2);
  assert.ok([...requests.keys()].every(path=>!path.includes("/skins/") && !path.includes("/ZXB_")));
  assert.ok([...requests].every(([path,n])=>n===(path==="assets/maps/map1.webp"?2:1)));
  assert.equal(await r.prepareHero("ZXB",true),0);
  assert.ok(r.images.has("assets/skins/sheets/ZXB_lvbu_super.webp"));
  assert.ok(!r.images.has("assets/skins/rigs/ZYF_0.webp"));
  assert.equal(r.pending.size,0);
});

test("Only the latest selection can unlock the battle buttons and update loading progress",async()=>{
  const {game,ctx}=createGame();
  const get=id=>ctx.document.getElementById(id);
  const jobs=new Map();
  game.renderer.prepareHero=(id,dressed,progress)=>new Promise(resolve=>{
    jobs.set(id,{resolve,progress});
  });
  const first=game._prepareSelection();
  game.selectedCharId="ZXB";
  const last=game._prepareSelection();
  jobs.get("ZXB").progress(1,4);
  game._storageNotice();
  assert.equal(get("loadBadge").textContent,"25%");
  jobs.get("ZYF").progress(2,2);
  jobs.get("ZYF").resolve(1);
  await first;
  assert.equal(get("loadBadge").textContent,"25%");
  assert.ok(get("btnStartGame").disabled && get("btnTower").disabled);
  jobs.get("ZXB").resolve(0);
  await last;
  assert.equal(get("loadBadge").textContent,"");
  assert.ok(!get("btnStartGame").disabled && !get("btnTower").disabled);
  assert.equal(game.renderer.failedCount,0);
});
