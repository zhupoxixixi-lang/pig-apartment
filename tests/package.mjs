// Package only the files loaded by the offline entry page, plus player notes.
import {mkdir,readFile,readdir,stat} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const root=resolve(import.meta.dirname,"..");
const html=await readFile(resolve(root,"index.html"),"utf8");
const files=["index.html","PLAY.txt"];
for(const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"?]+)(?:\?[^"]*)?"/g)){
  const src=match[1];
  assert.ok(/^(js|css|assets)\/[\w./-]+$/.test(src) && !src.includes(".."),src);
  files.push(src);
}
for(const file of await readdir(resolve(root,"assets"),{recursive:true})){
  const src="assets/"+file.replaceAll("\\","/");
  if(/\.(webp|mp3)$/i.test(file) && !files.includes(src)) files.push(src);
}
assert.equal(new Set(files).size,files.length);
for(const file of files){
  const info=await stat(resolve(root,file));
  assert.ok(info.isFile() && info.size>0,file);
}
await mkdir(resolve(root,"dist"),{recursive:true});
const destination="dist/猪猪公寓-v21-离线版.zip";
const opts={cwd:root,windowsHide:true};
if(process.platform==="win32"){
  execFileSync("tar.exe",["-a","-cf",destination,...files],opts);
}else{
  execFileSync("zip",["-q","-FS",destination,...files],opts);
}
console.log("Packed",files.length,"files into",destination);
