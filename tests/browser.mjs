// Run in an isolated Chromium profile. Never use a player's persistent profile.
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const {chromium} = createRequire(import.meta.url)("playwright");
const entry = process.argv[2] || new URL("../index.html",import.meta.url).href;
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  page.setDefaultTimeout(entry.startsWith("file:") ? 6000 : 60000);
  page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",r=>{if(!r.url().endsWith(".mp3")) errors.push(r.url());});
  const ready = async () => {
    await page.waitForFunction(()=>window.pigGame && !pigGame.loading && !document.getElementById("btnStartGame").disabled);
    assert.equal(await page.evaluate(()=>pigGame.renderer.failedCount),0);
  };
  await page.addInitScript(()=>{
    let seed=362;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  });
  await page.goto(entry);
  await ready();
  const initialImages=await page.evaluate(()=>Array.from(pigGame.renderer.images.keys()));
  assert.ok(initialImages.length>0 && !initialImages.some(s=>s.startsWith("assets/skins/") || s.includes("/ZXB_")));
  const click = id=>page.locator("#"+id).click();
  const key = k=>page.keyboard.press(k);
  const visible = id=>page.locator("#"+id).waitFor({state:"visible"});
  const onScreen = async selector => {
    const clipped=await page.locator(selector).evaluateAll(els=>els.filter(el=>{
      const r=el.getBoundingClientRect();
      return !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }).map(el=>el.id||el.textContent));
    assert.deepEqual(clipped,[],selector);
  };
  await onScreen("#menuCharStrip button,#btnStartGame,#btnTower");
  for(let i=0;i<8;i++){
    await page.locator(".menu-pig-btn").nth(i).click();
    assert.ok(await page.evaluate(()=>{
      const hero=PIG_DATA.characters.find(c=>c.id===pigGame.selectedCharId);
      return document.querySelector("#heroBriefName").textContent===hero.name &&
        document.querySelectorAll("#heroBriefSkills button").length===Object.keys(hero.skills).length;
    }));
  }
  await click("btnHeroDetails");
  await visible("guidePanelHero");
  await click("tabGuideRules");
  await visible("guidePanelRules");
  await key("Escape");
  await click("btnOpenAbout");
  await visible("guidePanelControls");
  await key("Escape");
  await page.locator(".menu-pig-btn").nth(3).click();
  await click("btnStartGame");
  await page.keyboard.down("d");
  await page.keyboard.down("j");
  await key("o");
  await page.waitForFunction(()=>pigGame.world.player.lvbuTimer>0 && pigGame.world.player.x>.15);
  await page.keyboard.up("j");
  await page.keyboard.up("d");
  await key("p");
  await visible("pauseDialog");
  const time=await page.evaluate(()=>pigGame.world.time);
  await click("btnPauseGuide");
  await visible("guidePanelHero");
  await key("Escape");
  assert.equal(await page.evaluate(()=>pigGame.world.time),time);
  await key("p");
  await page.waitForFunction(t=>pigGame.world.time>t,time);
  await page.waitForFunction(()=>pigGame.world.player.actionTimer===0);
  await key("l");
  await page.waitForFunction(()=>pigGame.world.player.state==="super");
  await key("p");
  await click("btnPauseRestart");
  await page.waitForFunction(()=>!pigGame.paused && pigGame.world.player.lvbuTimer===0);
  await key("p");
  await click("btnPauseMenu");
  await visible("sceneMenu");
  await page.locator(".menu-pig-btn").first().click();
  await click("btnStartGame");
  await key("m");
  assert.ok(await page.evaluate(()=>pigGame.audio.muted));
  // Accelerate simulation only. Fight with movement and skills, leaving all
  // enemy HP, XP, drops, room gates, clocks, and rewards to the real engine.
  await page.evaluate(()=>{
    pigGame._stopLoop();
    let seed=42;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  });
  const battle = async () => page.evaluate(()=>{
    const g=pigGame,w=g.world,p=w.player;
    const send=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code}));
    const hold=(code,on)=>{if(!!g.keys[code]!==on)send(code,on);};
    const tap=code=>{send(code,true);send(code,false);};
    for(let i=0;i<120*120&&!w.stageCleared&&!w.playerDead;i++){
      if(i%18===0){
        const dist=e=>Math.hypot(e.x-p.x,e.y-p.y);
        const e=[...w.enemies,w.boss].filter(e=>e&&!e.dead).sort((a,b)=>dist(a)-dist(b))[0];
        const x=e?e.x-p.x:0, y=e?e.y-p.y:0;
        const dir=w.zoneCleared ? 1 : (Math.abs(x)>.085||Math.abs(y)>.2||p.facing*x<0 ? Math.sign(x):0);
        hold("KeyD",dir>0);
        hold("KeyA",dir<0);
        if(Math.abs(x)<.22 && y>.115 && p.isGround){
          hold("KeyS",true);tap("KeyW");hold("KeyS",false);
        }
        if(y<-.06 && Math.abs(x)<.32 && p.isGround && i%108===0)tap("KeyW");
        if(y<-.22 && p.jumpCount===1 && p.vy>=-.1 && !p.isGround)tap("KeyW");
        const near=!!e && Math.abs(x)<.25 && Math.abs(y)<.22;
        if(near && p.actionTimer<.08){
          const k=["O","U","I"].find(k=>p.cds[k]<=0&&p.mp>=p.charDef.skills[k].mp);
          if(k)tap("Key"+k);
        }
        hold("KeyJ",near);
      }
      g._updateWorld(1/120);
      if(i%120===0){ g._updateHud(); g.renderer.renderWorld(w); }
    }
    g.renderer.renderWorld(w);
    g._updateHud();
    return {cleared:w.stageCleared,zone:w.zoneIndex,hp:p.hp,seconds:Math.round(w.time),kills:w.huntCount};
  });
  const classic=[];
  for(let i=0;i<5;i++){
    const result=await battle();
    assert.ok(result.cleared,JSON.stringify(result));
    assert.equal(result.zone,2);
    classic.push(result.seconds);
    await visible("stageClearBanner");
    await onScreen("#btnNextStage,#btnClearMenu");
    await click(i===4?"btnClearMenu":"btnNextStage");
  }
  await click("skinToggle");
  await ready();
  assert.ok(await page.evaluate(()=>PIG_SKINS.ZYF.files.every(src=>
    pigGame.renderer.images.has(src.replace("assets/","assets/skins/")))));
  await page.reload();
  await ready();
  assert.ok(await page.evaluate(()=>{
    const s=pigGame.getCharSave();
    return s.classicWins===1 && s.skinEquipped && Object.keys(s.bestTimes).length===5;
  }));
  await click("btnTower");
  await page.evaluate(()=>{pigGame._stopLoop();pigGame.audio.muted=true;});
  for(let floor=1;floor<=6;floor++){
    const result=await battle();
    assert.ok(result.cleared,JSON.stringify(result));
    await visible("draft");
    assert.equal(await page.evaluate(()=>pigGame.getCharSave().towerBest),floor);
    await onScreen("#draftCards button,#leaveTower");
    if(floor===1){
      const cards=await page.locator("#draftCards strong").allTextContents();
      await click("reroll");
      const fresh=await page.locator("#draftCards strong").allTextContents();
      assert.equal(new Set([...cards,...fresh]).size,6);
    }
    if(floor===6) await click("leaveTower");
    else if(floor%2===0) await page.locator("#draftCards button").first().click();
    else await key("2");
  }
  await visible("gameOverBanner");
  assert.match(await page.innerText("#gameOverDesc"),/通过 6 层/);
  await click("btnRetryRun");
  assert.equal(await page.evaluate(()=>pigGame.tower.floor),1);
  // An idle character must eventually die, with a clean retry in the same mode.
  await page.evaluate(()=>{
    for(let i=0;i<120*240&&!pigGame.world.playerDead;i++)pigGame._updateWorld(1/120);
  });
  await visible("gameOverBanner");
  assert.equal(await page.innerText("#gameOverTitle"),"阵亡");
  await click("btnDeadMenu");
  assert.match(await page.innerText("#bestFloor"),/6/);
  await page.reload();
  await ready();
  await click("btnOpenAbout");
  await click("tabGuideRules");
  const downloaded = page.waitForEvent("download");
  await click("exportSave");
  const bytes = await readFile(await (await downloaded).path());
  const backup = JSON.parse(bytes);
  assert.equal(backup.chars.ZYF.towerBest,6);
  assert.equal(backup.chars.ZYF.classicWins,1);
  await key("Escape");
  // Only this temporary test profile is reset.
  page.once("dialog",dlg=>dlg.accept());
  await click("btnResetSave");
  assert.ok(!await page.evaluate(()=>pigGame.getCharSave().classicWins));
  await click("btnOpenAbout");
  await click("tabGuideRules");
  const upload=buffer=>page.locator("#saveFile").setInputFiles({name:"save.json",mimeType:"application/json",buffer});
  await upload(Buffer.from("{"));
  await page.waitForFunction(()=>document.querySelector("#saveStatus").textContent.includes("无法读取"));
  await upload(bytes);
  await page.waitForFunction(()=>pigGame.getCharSave().towerBest===6);
  await ready();
  await page.reload();
  await ready();
  assert.ok(await page.evaluate(()=>pigGame.getCharSave().skinEquipped && pigGame.getCharSave().classicWins===1));
  const sizes = [[480,320],[568,320],[640,360],[667,375],[740,360],[812,375],[844,390],[896,414],[932,430],[960,600],[1024,768],[1280,720]];
  const checkSizes=async (selector,checkControls=false)=>{
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await onScreen(selector);
      if(checkControls){
        const circles=await page.locator(selector).evaluateAll(els=>els.map(el=>{
          const r=el.getBoundingClientRect();
          return {id:el.id,x:r.left+r.width/2,y:r.top+r.height/2,r:r.width/2};
        }));
        assert.equal(circles.length,11);
        const byId=Object.fromEntries(circles.map(c=>[c.id,c]));
        const {btnJump:up,btnDrop:down,btnMoveLeft:l,btnMoveRight:r}=byId;
        assert.ok(Math.abs(up.x-down.x)<1 && Math.abs(l.y-r.y)<1 &&
          Math.abs(l.x+r.x-2*up.x)<1 && Math.abs(up.y+down.y-2*l.y)<1 &&
          Math.abs((r.x-l.x)-(down.y-up.y))<1, width+" asymmetric D-pad");
        const {btnSkillJ:j,btnSkillU:u,btnSkillI:i,btnSkillO:o,btnSkillL:fin}=byId;
        const radius=c=>Math.hypot(c.x-j.x,c.y-j.y);
        assert.ok(j.r>u.r && u.x<i.x && i.x<o.x && u.y>i.y && i.y>o.y &&
          Math.abs(radius(i)-radius(u))<2 && Math.abs(radius(o)-radius(u))<2 &&
          radius(fin)>radius(u), width+" skill arc");
        for(const [i,c] of circles.entries()){
          assert.ok(c.r>=15 && c.x>=c.r && c.x+c.r<=width && c.y>=c.r && c.y+c.r<=height,
            width+"x"+height+" clipped "+c.id);
          for(const d of circles.slice(i+1)){
            assert.ok(Math.hypot(c.x-d.x,c.y-d.y) >= c.r+d.r, width+"x"+height+" overlap "+c.id+" "+d.id);
          }
        }
      }
    }
  };
  await page.locator(".menu-pig-btn").nth(3).click();
  await checkSizes(".menu-pig-btn,#btnStartGame,#btnTower,#btnHeroDetails,#btnOpenAbout");
  await page.setViewportSize({width:844,height:390});
  await page.tap("#btnTower");
  // CDP sends simultaneous touch points through Chromium's native input path.
  const driver=await page.context().newCDPSession(page);
  const point=async (id,n)=>{
    const r=await page.locator("#"+id).boundingBox();
    return {id:n,x:r.x+r.width/2,y:r.y+r.height/2};
  };
  const touch=(type,...touchPoints)=>driver.send("Input.dispatchTouchEvent",{type,touchPoints});
  const right=await point("btnMoveRight",1), left=await point("btnMoveLeft",1);
  const attack=await point("btnSkillJ",2), jump=await point("btnJump",1);
  const idle=()=>page.waitForFunction(()=>pigGame._getMoveDir()===0 && !pigGame.touchInput.attack &&
    !document.querySelector(".hud-bottom .pressed") && !pigGame.heldPointers.size);
  await touch("touchStart",right);
  await page.waitForFunction(()=>pigGame._getMoveDir()===1 && pigGame.world.player.x>.15);
  await touch("touchMove",jump);
  await page.waitForFunction(()=>pigGame._getMoveDir()===1 && pigGame.world.player.vy<0 &&
    !!document.querySelector("#btnJump.pressed"));
  await touch("touchMove",left);
  await page.waitForFunction(()=>pigGame._getMoveDir()===-1);
  await touch("touchCancel");
  await idle();
  await touch("touchStart",right,attack);
  await page.waitForFunction(()=>pigGame._getMoveDir()===1 && pigGame.touchInput.attack);
  await touch("touchMove",left,attack);
  await page.waitForFunction(()=>pigGame._getMoveDir()===-1 && pigGame.touchInput.attack);
  await touch("touchMove",right,attack);
  await touch("touchStart",right,attack,await point("btnSkillO",3));
  await page.waitForFunction(()=>pigGame.world.player.lvbuTimer>0 && document.querySelector("#btnSkillO.pressed"));
  await touch("touchEnd");
  await idle();

  const before=await page.evaluate(()=>pigGame.audio.muted);
  await touch("touchStart",right,await point("btnMute",2));
  await page.waitForFunction(m=>pigGame.audio.muted!==m,before);
  await touch("touchEnd");
  await page.tap("#btnMute");
  assert.equal(await page.evaluate(()=>pigGame.audio.muted),before);
  await touch("touchStart",right,attack,await point("btnPause",3));
  await visible("pauseDialog");
  await idle();
  await touch("touchEnd");
  await page.tap("#btnPauseResume");
  await page.waitForFunction(()=>!pigGame.paused);
  await touch("touchStart",right,attack);
  await page.setViewportSize({width:390,height:844});
  await visible("rotateHint");
  await idle();
  await touch("touchEnd");
  await key("p");
  await key("Escape");
  await key("Escape");
  await page.waitForFunction(()=>document.querySelector("#rotateHint:modal"));
  // Simulate a host forcing a native close even if cancel was prevented.
  await page.evaluate(()=>document.getElementById("rotateHint").close());
  await page.waitForFunction(()=>document.querySelector("#rotateHint:modal"));
  const frozen=await page.evaluate(()=>pigGame.world.time);
  for(const [width,height] of [[320,568],[390,844],[768,1024]]){
    await page.setViewportSize({width,height});
    await onScreen("#rotateHint");
    assert.ok(await page.evaluate(()=>pigGame.paused && document.querySelector("#rotateHint:modal")));
  }
  assert.equal(await page.evaluate(()=>pigGame.world.time),frozen);
  await page.setViewportSize({width:844,height:390});
  await page.locator("#rotateHint").waitFor({state:"hidden"});
  await visible("pauseDialog");
  await page.tap("#btnPauseResume");
  await page.waitForFunction(()=>!pigGame.paused);
  await page.tap("#btnPause");
  await visible("pauseDialog");
  await page.tap("#btnPauseResume");
  await page.waitForFunction(()=>!pigGame.paused);
  await page.evaluate(()=>{
    const g=pigGame;
    g._stopLoop();
    Object.assign(g.world.player,{x:.32,physicsX:.32,y:.4681,isGround:true,vy:0});
  });
  await page.tap("#btnDrop");
  assert.ok(await page.evaluate(()=>pigGame.world.player.dropThroughTimer>0));
  await checkSizes(".dpad-btn,.skill-btn,#btnPause,#btnMute",true);
  await driver.send("Emulation.setTouchEmulationEnabled",{enabled:false});
  for (const width of [901,920,960,1280]) {
    await page.setViewportSize({width,height:600});
    await onScreen(".dpad-btn,.skill-btn,#btnPause,#btnMute");
    assert.equal((await point("btnMoveLeft",1)).y,(await point("btnMoveRight",1)).y);
  }
  const arrow=await point("btnMoveLeft",1);
  await page.mouse.move(arrow.x,arrow.y);
  await page.mouse.down();
  assert.equal(await page.evaluate(()=>pigGame._getMoveDir()),-1);
  await page.mouse.up();
  await idle();
  const muted=await page.evaluate(()=>pigGame.audio.muted);
  await click("btnMute");
  assert.equal(await page.evaluate(()=>pigGame.audio.muted),!muted);
  await click("btnMute");
  await click("btnPause");
  await visible("pauseDialog");
  await click("btnPauseResume");
  await page.waitForFunction(()=>!pigGame.paused);
  await driver.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await page.evaluate(()=>{
    const g=pigGame;
    g.tower.ranks={power:1,shield:3,charge:2,duel:1,crit:2,leech:1};
    for (const enemy of g.world.enemies) g._hitEnemy(enemy,10000);
    g._updateWorld(1/120);
  });
  await key("Space");
  assert.equal(await page.evaluate(()=>pigGame.tower.floor),1);
  await checkSizes("#draftCards button,#reroll,#leaveTower");
  await click("leaveTower");
  await checkSizes("#btnRetryRun,#btnDeadMenu");
  await click("btnDeadMenu");
  await click("btnStartGame");
  await page.evaluate(()=>{
    Object.defineProperty(document,"hidden",{configurable:true,value:true});
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await visible("pauseDialog");
  await click("btnPauseGuide");
  await key("p");
  await page.waitForFunction(()=>!pigGame.paused&&!document.querySelector("dialog[open]"));
  // Sample the full browser renderer, including procedural effects and HUD,
  // for all 33 moves with and without the alternate costume.
  const rendered=await page.evaluate(async ()=>{
    const g=pigGame;
    g._stopLoop();
    g.audio.muted=true;
    let casts=0;
    for(const hero of PIG_DATA.characters) for(const dressed of [false,true]) {
      g.setScene("Menu");
      g.selectedCharId=hero.id;
      const save=g.getCharSave();
      save.skinUnlocked=save.skinEquipped=dressed;
      if(await g.renderer.prepareHero(hero.id,dressed)) throw new Error(hero.id+" missing images");
      for(const k of Object.keys(hero.skills)){
        g.startNewRun();
        const w=g.world,p=w.player;
        if(k==="L")p.lvbuTimer=.5;
        g.keys.KeyD=true;
        g.jump();
        g.triggerSkill(k);
        if(p.actionTimer<=0)throw new Error(hero.id+" "+k+" not cast");
        casts++;
        for(let frame=0;frame<480;frame++){
          if(frame===22)g.keys={KeyA:true};
          g._updateWorld(1/120);
          if(frame%24===0){
            g.renderer.renderWorld(w);
            g._updateHud();
            if (![p.x,p.y,p.hp,p.mp,...w.projectiles.flatMap(pr=>[pr.x,pr.y])].every(Number.isFinite)){
              throw new Error(hero.id+" "+k+" non-finite player or projectile");
            }
          }
        }
      }
    }
    return casts;
  });
  assert.equal(rendered,66);
  assert.equal(await page.evaluate(()=>pigGame.renderer.images.size),197);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium",entry.startsWith("file:")?"offline":"online","eight guides, moving combo, pause, ultimate, classic",classic,
    "seconds, rewards on reload, six tower floors, reroll, retirement, retry, death, backup and restore, simultaneous touches,",sizes.length,"landscape sizes, rotation, desktop,",initialImages.length,"initial images,",rendered,"rendered actions");
} finally {
  await browser.close();
}
