// Local coordinates are centred on the attack origin. One unit = 1/720 screen height.
const BossArt = (() => {
  const ink="#532739", white="#fff8df", gold="#ffc344";
  const colors=["#ff7829","#a2ed38","#db87ff","#52ecff","#ff445a"];
  const paths=new Map();
  function brush(c) {
    function paint(path,fill,line=ink,width=3){
      if(fill){c.fillStyle=fill;c.fill(path)}
      if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke(path)}
    }
    function path(data,...args){
      if(!paths.has(data))paths.set(data,new Path2D(data));
      paint(paths.get(data),...args);
    }
    function oval(x,y,rx,ry,...args){
      const p=new Path2D();p.ellipse(x,y,rx,ry,0,0,Math.PI*2);paint(p,...args);
    }
    function group(x,y,angle,scale,fn){
      c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,1);fn();c.restore();
    }
    function pair(fn){for(const side of [-1,1])group(0,0,0,side,()=>fn(side))}
    function shade(top,bottom,y1=-50,y2=50){
      const g=c.createLinearGradient(0,y1,0,y2);
      g.addColorStop(0,top);g.addColorStop(1,bottom);return g;
    }
    return {c,path,oval,group,pair,shade};
  }

  function pepper({c,path,oval,group,pair,shade,hurt},t,k,q) {
    const step=Math.sin(t*10);
    pair(s=>group(25,78-Math.max(0,s*step)*8,0,1,()=>{
      path("M-12 -26L11 -26L12 -9Q32 -8 29 8L-15 8Z","#681d38");
      path("M-13 4H26",null,gold,5);
    }));
    c.translate(-5*k,Math.abs(step)*5+q*7);
    // A crooked chilli with a stalk, a split brow and a toothy underbite.
    group(0,-54,Math.sin(t*10)*.09,1,()=>{
      path("M-10 0Q-19 -39 13 -49Q26 -50 21 -38Q-3 -34 5 -5Z",shade("#92b254","#476336",-45,-4),"#556139",2);
      path("M-6 -10Q-8 -32 9 -39",null,"#c4d67a",3);
    });
    path("M-39 -44C-64 -11 -46 41 -23 59Q-2 76 35 53Q64 32 57 -2Q41 14 38 -7C40 -44 25 -71 -3 -62Q-25 -66 -39 -44Z",
      shade("#f96b42","#ab3437",-56,63),"#933934",2);
    path("M-43 -21Q-41 -49 -20 -51",null,"#ffad83",6);
    path("M-34 -49Q-34 -65 -9 -63Q1 -73 25 -57L13 -55L21 -43Q1 -45 -6 -55Q-11 -45 -34 -43L-24 -54Z","#759444","#526737",2);
    group(-6,-22,-.09,1,()=>{
      pair(()=>{
        if(hurt) path("M23 -6L5 2L23 8",null,"#5b2023",5);
        else {
          oval(15,0,15,15,"#fff8ef",null);
          oval(9,6,3.1,7,"#391e23",null);
          path("M0 1Q2 -20 18 -18Q31 -17 31 -8Q16 -1 0 1","#912830",null);
        }
      });
    });
    group(-6,12,0,1,()=>{
      c.scale(1,1+.32*k);
      path("M-28 -1Q-34 -13 -16 -9Q9 -3 24 -13Q36 -6 20 10Q-12 24 -28 -1Z","#68242b","#a63e39",5);
      path("M-23 -6Q0 2 24 -9L18 1L-16 3Z",white,null);
      path("M-21 4L-23 -9L-13 6Q2 13 14 5L21 -8L19 6Q1 18 -21 4","#ffedcf",null);
    });
    path("M-43 36Q0 46 43 36L43 48Q0 58 -43 48Z","#752638");
    oval(0,45,12,9,gold,"#8b4024",2);
    path("M0 39L6 45L0 51L-6 45Z","#d43822",null);
    pair(s=>group(62+(s===-1?32*k:0),16+10*s-14*k,.18*s,1,()=>{
      path("M-18 14H16V36H-18Z",white);
      oval(0,0,30,28,shade("#ff5446","#a20d30",-27,19));
      oval(-18,11,13,12,"#d72833",ink,3);
      path("M-11 -17Q2 -26 13 -14",null,"#ffb482",5);
      path("M-15 29H14",null,"#8d5373",3);
    }));
  }

  function tank({c,path,oval,group,pair,shade,hurt},t,k,q){
    path("M-63 31H57C101 31 100 88 57 88H-61C-100 88 -102 31 -63 31Z","#253343");
    for(let i=-2;i<=2;i++)group(i*30,60,t*4,1,()=>{
      oval(0,0,16,16,"#6b8292",ink,3);
      path("M-9 0H9M0 -9V9",null,"#24374a",5);oval(0,0,4,4,gold,null);
    });
    c.translate(0,Math.sin(12*t)*1.5+6*k);
    // Wasabi toad: protruding eye turrets and an inflatable throat.
    group(0,-44,Math.sin(t*5)*.06,1,()=>{
      path("M0 0Q-38 -20 -31 -38Q-12 -38 0 -16Q1 -57 23 -54Q30 -32 13 -18Q37 -35 42 -24Q36 -4 0 0",shade("#bad777","#4a8545",-46,0),"#406746",2);
      path("M4 -8L17 -43M1 -5L-23 -31",null,"#d5e686",2);
    });
    pair(()=>{
      oval(32,-41,25,26,"#75a952","#426840",2);
      oval(32,-42,19,19,white,null);
      if(hurt) path("M20 -51L43 -39L23 -34",null,"#32392a",5);
      else {
        oval(28,-40,8,13,"#35452c",null);
        oval(25,-46,3,4,white,null);
        path("M12 -38Q10 -69 38 -63Q55 -58 52 -45Z","#66913e",null);
      }
    });
    path("M-59 -16Q-59 -37 -24 -33Q0 -45 25 -32Q63 -36 61 -8Q76 26 33 32H-31Q-73 25 -59 -16Z",
      shade("#a5c85d","#60823c",-30,29),"#49643a",2);
    oval(-2,10,45,18+6*q,"#e7d58b",null);
    pair(()=>{
      oval(8,-23,3,4,"#4a6539",null);
      oval(45,-14,8,4,"#c2df81",null);
    });
    path("M-49 -8Q-4 9 49 -10Q32 17 0 12Q-34 17 -49 -8Z","#4d4332",null);
    path("M-31 -2L-24 7L-17 1M16 1L23 8L30 -3",white,null);
    path("M-21 17Q-8 22 5 19",null,"#fff2bd",3);
    path("M-62 24Q0 34 62 24L78 43H-78Z",shade("#c1d962","#517340",24,43));
    for(let i=-1;i<=1;i++)oval(i*12,36,3,4,gold,null);
    pair(s=>group(56-9*k,9+s*6,-.22+q*.2,1,()=>{
      oval(-2,4,19,20,"#65828a");
      path("M0 -12H49V14H0Z","#364e55");
      path("M10 -10H40",null,"#9cb4b1",5);
      path("M28 -16H50V17H28Z","#92cc40");
      oval(51,0,8,17,"#203047");oval(51,0,4,11,"#cbff68",null);
      if(k>.18){c.globalAlpha=k;path("M55 -8L70 -18L67 -6L98 0L68 7L74 20L55 8Z",white,"#96ff42",3)}
    }));
  }

  function witch({c,path,oval,group,pair,shade,hurt},t,k,q){
    c.translate(0,Math.sin(t*3)*6-9*q);
    path("M-31 -8Q-20 35 -68 59Q-35 79 -12 59Q6 87 33 61L62 68Q34 35 32 -8Z",shade("#ad54eb","#341c68"));
    // A floating aubergine spirit, with a hooked nose and asymmetric grin.
    path("M-18 -61Q-25 -28 -42 -19C-67 12 -37 50 6 47C53 46 59 2 36 -21Q19 -39 25 -65Z",
      shade("#8b64a9","#43294f",-40,40),"#492947",2);
    path("M-42 -3Q-48 12 -33 24",null,"#b490bf",5);
    group(-3,-24,.08,1,()=>{
      pair(s=>{
        if(hurt)path("M21 -6L6 0L21 6",null,"#251733",4);
        else {
          oval(13,0,13,14,"#ffeab4",null);
          oval(9,5,2.6,7,"#39203c",null);
          path("M0 1Q2 -19 17 -15Q26 -13 27 -5Z","#4b285a",null);
        }
      });
      path("M0 0Q-2 11 -21 13Q-14 25 4 13Z","#b58bbc","#633864",1.8);
    });
    path("M-17 2Q2 10 28 -6Q16 21 -17 2Z","#281c31",null);
    path("M10 4L16 12L21 0Z",white,null);
    oval(0,28,10,11,gold,"#76455d",2);
    oval(-1,26,6,7,"#f5a6bf",null);
    pair(()=>path("M29 -9Q31 24 11 54L53 56L36 4Z","#663394","#41204e",2));
    pair(s=>group(46,21-18*k,Math.sin(t*4+s)*.22,1,()=>{
      path("M-19 -14L12 -21L34 12L-18 15Z","#7835ba");
      oval(22,-7,10,11,"#262040");oval(20,-31,10+q*5,10+q*5,"#e983ff",white,2);
    }));
    group(0,-22,.07,1,()=>{
      c.scale(.94,.91);
    path("M-76 -19Q-56 -36 -38 -39Q-19 -113 55 -84L26 -67L43 -39Q99 -4 38 -14Q-9 -33 -76 -10Z",shade("#af6adf","#442375",-83,-21));
    path("M-37 -45Q-3 -37 34 -48L41 -34Q-4 -27 -41 -34Z","#ff83a3");
    path("M-6 -58L7 -41L-6 -24L-19 -41Z",gold);
    path("M-8 -51L-2 -41L-8 -33L-13 -41Z",white,null);
    });
    group(0,71,0,1,()=>{c.scale(1,.19);c.rotate(t);oval(0,0,69,69,null,"#f9afff",4);path("M0 -68L40 55L-65 -18L66 -18L-40 55Z",null,"#f9afff",3)});
  }

  function crab({c,path,oval,group,pair,shade,hurt},t,k,q){
    pair(s=>{
      for(let i=0;i<3;i++)group(24+i*10,49-i*8,.1*Math.sin(t*9+i*2+s),1,()=>{
        path("M-10 0L24 -13L37 35L11 6L0 15Z","#508fc9");
        path("M12 -6L22 -9L29 14Z","#d8fdff",null);
      });
      path("M22 13L43 -44L59 -2L79 -18L58 31Z","#5fcde6");
    });
    // Rock salt shell, independently swaying eye stalks and a serrated jaw.
    c.translate(0,3*Math.sin(t*6));
    pair(s=>group(21,-14,s*.08*Math.sin(t*6),1,()=>{
      path("M-9 0L-4 -32L9 -33L9 1Z","#447489","#30516a",2);
      oval(3,-36,18,18,"#325679",null);
      oval(3,-36,15,15,"#f5ffff",null);
      if(hurt)path("M-6 -42L10 -35L-6 -29",null,"#2f3658",4);
      else {
        oval(-1,-31,4,9,"#26304a",null);
        path("M-12 -33Q-13 -57 6 -55Q21 -52 20 -46Z","#3b728b",null);
      }
    }));
    path("M-64 0L-47 -21L-22 -16L0 -26L27 -16L49 -23L64 0Q60 51 0 52Q-58 51 -64 0Z",
      shade("#9bdadf","#357693",-21,40),"#345b7d",2);
    path("M-50 0L-42 -11L-25 -10M30 -10L46 -13L49 -6",null,"#d2f3ee",4);
    path("M-36 2Q0 14 36 2Q28 34 0 31Q-31 33 -36 2Z","#29344c","#477894",4);
    path("M-29 6L-21 18L-13 9L-5 20L4 9L13 18L21 8L25 14L31 5Q0 14 -29 6",white,null);
    path("M-18 26L-10 20L-3 28L5 21L15 26Q1 32 -18 26",white,null);
    path("M-52 26L-30 40L0 34L30 40L52 26L37 57L0 65L-37 57Z",shade("#84ecfa","#386bb3",28,65));
    pair(s=>group(79,4-10*q+6*Math.sin(4*t+s),s*.16-.2*k,1,()=>{
      oval(-10,13,19,17,"#2962a0");
      group(0,0,-.15-q*.4+k*.24,1,()=>{
        path("M-12 7Q-49 -8 -18 -60L-11 -32L1 -34L6 -3Z","#88efff");
        path("M-20 -46L-16 -11L-29 -23Z",white,null);
      });
      group(0,0,q*.35-k*.22,1,()=>{
        path("M-3 4L4 -24L17 -20L26 -64Q59 -9 15 9Z",shade("#caffff","#239ace",-50,10));
        path("M28 -46L17 -4L34 -18Z",white,null);
      });
    }));
    group(0,49,t*(k?6:2),1,()=>{for(let j=0;j<6;j++){c.rotate(Math.PI/3);path("M0 0V16M-5 7L0 11L5 7",null,"#bfffff",3)}});
  }

  // The original opening lid is wider on its hinge side. Keep the jar centred.
  function king({jar},t,k,q){
    const open=k>.16;
    jar(94,195,open?1.35:1,open?"skill":"move");
  }

  const models=[pepper,tank,witch,crab,king];
  function draw(c,b,x,y,H,renderer){
    const unit=H/720, n=b.form, t=b.animTime;
    const k=Math.max(0,1-(t-(b.firedAt??-1))/.32);
    const q=b.isSkilling?0:Math.max(0,1-b.skillTimer/.6);
    c.save();c.translate(x,y);c.scale(unit,unit);
    c.lineJoin="round";c.lineCap="round";
    const pen=brush(c);
    pen.oval(0,-3,n===3?88:64,10,"#17112755",null);
    c.translate(0,-92);
    if(q>0 || k>0){
      const a=colors[n],r=q>0?156-64*q:86+74*(1-k);
      c.save();
      c.globalAlpha=.9*Math.max(q,k);
      const {path,oval,group}=pen;
      switch(n){
        case 0:
          for(const s of [-1,1]) group(0,0,0,s,()=>{
            c.scale(r/100,r/100);
            path("M-57 -83Q-144 -8 -55 82Q-115 -2 -57 -83Z",a,white,2);
            path("M-86 -38L-121 -51L-96 -25M-95 8L-135 2L-96 22",gold,null);
          });
          break;
        case 1:
          for(const s of [-1,1]) group(0,0,0,s,()=>{
            for(let j=0;j<4;j++) {
              oval(r-13*j,-24-11*j-19*(1-k),6+j*2,6+j*2,"#f3ffe0aa",null);
            }
            path("M80 32L114 21M85 43L122 39M80 55L106 64",null,a,4);
          });
          break;
        case 2:
          c.rotate(t*1.6);
          oval(0,0,r,r,null,a,5);
          oval(0,0,r-9,r-9,null,white,1.5);
          for(let j=0;j<6;j++){
            c.rotate(Math.PI/3);
            group(r,0,0,1,()=>path("M-11 0L0 -7L15 0L0 7Z",a,white,2));
            c.beginPath();c.moveTo(r,0);c.lineTo(-r/2,r*.866);
            c.strokeStyle=a;c.lineWidth=2;c.stroke();
          }
          break;
        case 3:
          for(let j=0;j<2;j++)group(0,0,t*4+j*Math.PI,1,()=>{
            for(let i=0;i<8;i++)group(0,0,-i*.21,1,()=>{
              c.globalAlpha*=1-i*.1;
              c.translate(104-6*i,0);
              path("M0 17L-7 0L0 -14L7 0Z",a,white,1.7);
            });
          });
          break;
        case 4:
          for(let j=0;j<9;j++)group((j-4)*24,79,0,1,()=>{
            c.scale(1,(.5+.4*Math.cos(t*23+j))*(1+k));
            path("M-18 0Q-25 -35 -3 -54L-7 -21Q9 -31 6 -83Q33 -42 17 0Z","#fe3a25",null);
            path("M-10 0L-1 -34L4 -19L12 -42L10 0Z",gold,null);
          });
          break;
      }
      c.restore();
    }
    c.scale(b.facing===1?-1:1,1);
    if(b.hitFlash>.07)c.rotate(.045);
    pen.hurt=b.hitFlash>.065;
    pen.jar=(base,height,scaleX,clip="move")=>{
      const hurt=b.hitFlash>.065;
      const sheet=window.PIG_ASSETS.sheets.LajiangKing[hurt?"hunt":clip];
      const frame=hurt?1:Math.floor(t*sheet.frames/sheet.duration);
      const offset=!hurt && clip==="skill" ? height*0.05*scaleX : 0;
      renderer.drawSheetFrame(sheet,frame,offset,base,height,false,1,null,{sx:scaleX});
    };
    models[n](pen,t,k,q);
    c.restore();
  }

  function bullet(c,p,form,t,S){
    const a=colors[form];
    c.scale(S,S);c.rotate(Math.atan2(p.vy,p.vx));
    const {path,oval}=brush(c);
    c.lineJoin="round";
    c.globalAlpha=.52;
    path("M-45 0L-7 -9L3 0L-8 9Z",a,null);
    c.globalAlpha=1;
    if(form===0){
      path("M-31 -8L-16 -6L-24 -17L5 -12Q24 0 5 12L-22 14L-14 6Z","#ff582d",ink,2);
      oval(2,0,10,8,"#ffed82",null);
    }else if(form===1){
      path("M-18 -8L6 -8L21 0L6 8H-18Z",a,ink,3);
      path("M-9 0H9",null,white,5);
    }else if(form===2){
      c.rotate(t*4);
      const r=p.split?17+3*Math.sin(17*t):12;
      oval(0,0,r,r,"#8d39d2",ink,3);
      if(p.split)oval(0,0,r+5,r+5,null,a,3);
      path("M0 -13L5 -4L12 0L4 4L0 13L-4 4L-12 0L-4 -4Z",white,null);
    }else if(form===3){
      path("M-18 0L-4 -11L21 0L-4 11Z",a,ink,3);
      path("M-17 0L-4 -8L16 0Z",white,null);
    }else{
      c.rotate(t*6);
      path("M-18 0L-7 -6L0 -18L7 -6L18 0L7 7L0 18L-7 6Z",a,ink,3);
      oval(0,0,7,7,gold,white,2);
    }
  }
  return {draw,bullet};
})();
