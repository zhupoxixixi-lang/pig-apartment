import fs from "node:fs";
import vm from "node:vm";

export function createGame(seed=42) {
const elements = new Map();
const element = () => ({
  classList:{remove(){},add(){},toggle(){}}, replaceChildren(){},append(){},firstChild:{focus(){}},
  style:{setProperty(){}}, animate(){}, focus(){}, closest(){return this}
});
const ctx = vm.createContext({
  window:{addEventListener(){}}, Math:Object.assign(Object.create(Math),{random:()=> ((seed = Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}),
  document:{getElementById(id){
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  },createElement:element,querySelectorAll:()=>[]}
});
for (const file of ["assets_manifest","game_data","challenge","tower","engine"]) {
  vm.runInContext(fs.readFileSync(new URL("../js/"+file+".js",import.meta.url),"utf8"),ctx);
}
const game = vm.runInContext("Object.create(PigGameEngine.prototype)",ctx);
Object.assign(game,{
  selectedCharId:"ZYF", settings:{}, saveData:{chars:{}}, world:game._emptyWorld(),
  renderer:{resolveSheet(){}},audio:{unlock(){},sfx(){},playBgm(){}}, saveNow(){}, _syncSkillIcons(){}, showToast(){},
  _updateHud(){}, _renderMenuCharStrip(){}
});
return {game,ctx,stages:ctx.window.PIG_DATA.stages,characters:ctx.window.PIG_DATA.characters};
}
