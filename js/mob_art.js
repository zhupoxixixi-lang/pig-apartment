// The original dumpling sets the scale. Coordinates are relative to the feet.
const MobArt = (() => {
  const shapes=new Map();
  function draw(c,e,x,y,h) {
    const t=e.animTime, rush=e.rush>0, hurt=e.hitFlash>0, dazed=e.stunTimer>0;
    const wind=!e.moving&&!dazed&&!e.dead ? Math.max(0,1-e.shootCd/.52) : 0;
    const kick=Math.max(0,1-(t-(e.firedAt??-1))/.26);
    const walk=e.moving&&!dazed?Math.sin(t*(rush?32:14)):0;
    const drop=e.dead?Math.min(1,e.deadTimer/.65):0;
    const color={runner:"#a64836",lob:"#b08863",fan:"#549453",guard:"#c9af94",sniper:"#c3632e"}[e.kind];
    function path(data,fill,stroke,width=2) {
      if (!shapes.has(data)) shapes.set(data,new Path2D(data));
      const p=shapes.get(data);
      if(fill){c.fillStyle=fill;c.fill(p)}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
    }
    function oval(x,y,w,h,fill,angle=0) {
      c.fillStyle=fill;c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fill();
    }
    function group(x,y,r,fn) {
      c.save();c.translate(x,y);c.rotate(r);fn();c.restore();
    }
    function grad(a,b,top=-88,bottom=-15) {
      const g=c.createLinearGradient(0,top,0,bottom);
      g.addColorStop(0,a);g.addColorStop(1,b);return g;
    }
    function face(x,y,size,expression) {
      group(x,y,0,()=>{
        c.scale(size,size);
        for(const s of [-1,1]){
          oval(s*20,7,5,2.6,"#ee898578");
          if(hurt||e.dead){
            group(s*10,0,0,()=>{c.scale(s,1);path("M6 -5L-4 0L6 5",null,"#482e2b",3.5)});
          }else{
            oval(s*9,0,10,10,"#fffefe");
            oval(s*9+3,-1,2.1,2.6,"#301d22");
          }
        }
        if(expression==="stern")path("M-18 -12L-3 -7M3 -7L18 -12",null,"#663725",3);
        if(expression==="puff" || kick>.4){
          oval(1,14,5,5,"#702e33");oval(1,16,3,1.6,"#ec9196");
        }else{
          path("M-12 10Q0 14 12 10Q8 23 0 22Q-8 22 -12 10","#622939");
          oval(0,18,6,4,"#e87a86");
          path("M-10 11L-5 12L-7 17ZM10 11L5 12L7 17Z","#fffdf3");
        }
      });
    }
    c.save();
    c.translate(x,y);
    c.scale(h/100*e.facing,h/100);
    c.lineCap=c.lineJoin="round";
    if(drop){c.globalAlpha=1-drop;c.translate(0,-Math.sin(drop*Math.PI)*15);c.rotate(drop*1.1);c.scale(1,1-.6*drop)}
    if(hurt)c.filter="brightness(1.55)";
    const bob=3*Math.abs(walk)+1.5*Math.sin(t*5);
    for(const s of [-1,1]){
      c.beginPath();c.moveTo(s*13,e.kind==='runner'?-51:-32);
      c.lineTo(s*(19+walk*11),-2-Math.max(0,s*walk)*9);
      c.lineWidth=4;c.strokeStyle=color;c.stroke();
    }
    c.translate(-4*wind-3*kick,-bob);
    c.scale(1+.08*wind,1-.08*wind);
    if(e.kind==="runner"){
      group(0,-52,rush ? .36:.13+walk*.08,()=>{
        path("M-42 -8L-61 -23L-59 5Z","#cc6758","#a64836");
        path("M-48 -20C-45 -44 8 -50 37 -21C62 6 39 40 13 29Q-3 9 -31 14Q-56 14 -48 -20Z",grad("#ffae76","#db5848",-38,25),"#ae5141");
        path("M-33 -26L-21 -11M-20 -31L-10 -18M-7 -32L1 -22",null,"#bc513c",4);
        path("M-32 -31Q-17 -40 8 -33",null,"#ffdab4",4);
        face(18,-2,.91,"stern");
        path("M-39 -1L-70 -7L-58 2L-74 11L-43 8Z","#cf3c45");
        path("M-43 -17Q-4 -34 41 -16",null,"#9a3037",6);
        path("M-42 -19Q-4 -36 41 -18",null,"#f94d55",4);
      });
    }else if(e.kind==="lob"){
      path("M-19 -62Q-23 -43 -32 -30C-43 -3 39 -3 33 -29Q22 -49 20 -64Z",grad("#dfb488","#fff0c9",-57,-18),"#c89e79");
      face(4,-36,.91,"puff");
      group(0,-59,-.1-.18*wind+.16*kick,()=>{
        path("M-51 2C-56 -10 -33 -43 -6 -42Q30 -47 51 -8Q63 10 29 10L-32 11Q-51 11 -51 2Z",grad("#ff9283","#b8414d",-43,10),"#ab4042");
        oval(0,6,49,8,"#f3c593");oval(0,7,37,4,"#c18f63");
        oval(-24,-20,11,8,"#fff0ce",-.53);oval(11,-28,9,7,"#fff0ce",.27);oval(35,-11,6,8,"#ffdcbd",-.55);
        oval(-5,-37,9,2.5,"#ffffff82",-.1);
        if(wind>0){oval(0,-41,11*wind,11*wind,"#a64e36");oval(-2,-44,4*wind,3*wind,"#ffb481")}
      });
    }else if(e.kind==="fan"){
      group(0,-43,.04*walk,()=>{
        path("M-53 16Q-77 1 -68 -31Q-49 -17 -45 3M-55 9Q-72 3 -76 17Z","#4e9c5c");
        path("M-58 0Q-51 -30 -19 -22Q-1 -54 24 -22Q61 -24 60 1Q59 30 1 30Q-49 33 -58 0Z","#498d49","#34743e");
        for(const i of [-1,1,0]){
          group(i*34,i===0?-16:-4-kick*9,0,()=>{
            const r=i===0?24:18;
            oval(0,0,r,r,grad("#d6ed85","#7cbb48",-22,18));
            oval(-6,-r*.7,6,3,"#ffffff8c",-.3);
            face(2,-2,i===0 ? .81:.57,i?"puff":"smile");
          });
        }
        path("M-59 0Q-2 34 61 -1Q53 32 -4 30Q-52 28 -59 0Z",grad("#a0d557","#499b54",0,30),"#438440");
        path("M-49 9Q-7 32 48 10",null,"#ceec7f",3);
      });
    }else if(e.kind==="sniper"){
      group(0,-47,-.16+wind*.16,()=>{
        path("M-23 2C-72 13 -75 -14 -77 -22Q-57 -24 -40 -11Q-61 -42 -48 -47Q-32 -43 -23 -12Q-18 -28 -12 -20Z","#549d55","#40824e");
        path("M-39 -8Q-53 -21 -60 -18M-30 -13L-42 -34",null,"#a6cf64",3);
        path("M-33 -28Q-5 -46 58 -5Q72 3 56 9Q1 33 -31 23Q-56 16 -33 -28Z",grad("#ffbe53","#ec7133",-31,24),"#c76c34");
        path("M-24 -25L-22 -16M-9 -30L-7 -23M19 16L17 10M33 11L32 7",null,"#da692d",3);
        face(-14,-5,.88,"stern");
        group(11-kick*6,-7,0,()=>{
          path("M-8 -8H16V8H-8Z","#684739");
          oval(15,0,10,13,"#473736");oval(17,0,7,10,"#7ad0d6");oval(19,-4,3,4,"#ebffff");
        });
      });
    }else if(e.kind==="guard"){
      path("M-49 -37L-21 -87Q-4 -109 14 -85L45 -36Q55 -12 29 -12H-31Q-57 -12 -49 -37Z",grad("#fffdf0","#ecd7bc"),"#c7ad92");
      path("M-27 -27Q-8 -33 17 -27L19 -12H-28Z","#355650");
      for(const [a,b] of [[-20,-70],[-28,-59],[-35,-42],[9,-77],[-10,-85]])oval(a,b,2,4,"#d7b998",.5);
      face(-6,-55,1.02,"stern");
      group(37+(e.guard>0?7:0),-43,e.guard>0?0:.17,()=>{
        oval(0,0,23,35,"#254c47");oval(2,0,19,31,"#66956b");
        oval(4,0,15,27,"#3c6a54");oval(4,0,9,15,"#f2c770");oval(6,0,5,10,"#cf8144");
        if(e.guard>0)path("M7 -43Q49 -3 8 42",null,"#b5fff3",5);
      });
    }
    if(dazed) oval(0,-48,44,42,'#96e9ff66');
    c.restore();
  }
  return {draw};
})();
