'use strict';
/* ===== プロンプター / Prompter ===== */
(function(){
var $=function(id){return document.getElementById(id);};
var STORE='km1-prompter-v1';
var PAUSE_CHARS_SEC=2;      // [間] の長さ（秒）
var HEAD_WEIGHT=0;          // 見出しは読む時間に入れない（流れの重みは別に持つ）
var HEAD_FLOW_SEC=0.8;      // 見出しを通り過ぎるのにかける時間（秒）
var EMPTY_FLOW_SEC=0.4;

var DEFAULTS={mode:'scroll',unit:'sentence',pace:'speed',target:300,gap:0.5,cpm:300,size:64,lh:1.5,margin:10,line:35,scheme:'dark',countdown:3,mx:false,my:false,dim:true};
var UNIT_MIN_SEC=0.8;      // 「時間で送る」で 1 つの文を最低限出しておく時間（秒）
var SCHEMES={
  dark:{read:'#479ef5',track:'rgba(255,255,255,.16)',bg:'#000000',fg:'#ffffff',dim:'#8a8a8a',mark:'#479ef5',strong:'#faa06b',veil:'rgba(0,0,0,.55)',band:'rgba(255,255,255,.07)'},
  amber:{read:'#5ec8ff',track:'rgba(255,213,74,.2)',bg:'#000000',fg:'#ffd54a',dim:'#9c8a55',mark:'#ffffff',strong:'#ffffff',veil:'rgba(0,0,0,.55)',band:'rgba(255,213,74,.08)'},
  light:{read:'#0f6cbd',track:'rgba(0,0,0,.1)',bg:'#ffffff',fg:'#141414',dim:'#707070',mark:'#10218b',strong:'#b10e1c',veil:'rgba(255,255,255,.6)',band:'rgba(16,33,139,.06)'}
};
var SAMPLE=[
'# はじめに',
'本日はお集まりいただき、ありがとうございます。',
'これから **プロンプター** の使い方を、実際に流しながらご紹介します。[間]',
'',
'# 使い方',
'左の欄に原稿を書くか、テキストファイルを開きます。',
'右の「最初から読み上げを始める」を押すと、文字が下から上へ流れます。',
'',
'流れる速さは「1 分あたりの文字数」で決まります。',
'左右の矢印キーで、読みながら速さを変えられます。[間]',
'',
'右の「読み上げの形」で **時間で送る** を選ぶと、1 文ずつ大きく出して、時間が来たら自動で次へ送ります。',
'',
'# おわりに',
'青い印の高さに来た行を読めば、目線を前に向けたまま話せます。',
'ご清聴ありがとうございました。'
].join('\n');

/* ---------- 保存 ---------- */
var S=Object.assign({},DEFAULTS), doc={title:'',text:SAMPLE};
if(window.innerWidth<600)S.size=40; // 初めて開いたスマホでは文字を小さめから
try{var raw=localStorage.getItem(STORE);if(raw){var o=JSON.parse(raw);if(o.settings)Object.assign(S,o.settings);if(o.doc)doc=o.doc;}}catch(e){}
var saveT=null;
function persist(){clearTimeout(saveT);saveT=setTimeout(function(){
  try{localStorage.setItem(STORE,JSON.stringify({settings:S,doc:doc}));setStatus('ブラウザに保存しました');}catch(e){setStatus('このブラウザでは保存できません');}
},400);}
function setStatus(t){var el=$('saveStatus');el.textContent=t;}

/* ---------- アイコン（KM1 B 案） ---------- */
var gid=0;
function icon(name,size){var b=ICONS[name];if(!b)return '';size=size||20;var s='<svg class="km1-icon km1-icon--b" width="'+size+'" height="'+size+'" viewBox="0 0 20 20" aria-hidden="true" focusable="false">';
  if(b.t){var id='pt'+(++gid);s+='<defs><linearGradient id="'+id+'" gradientUnits="userSpaceOnUse" x1="0" y1="'+b.y[0]+'" x2="0" y2="'+b.y[1]+'"><stop class="km1-tint-a"/><stop class="km1-tint-b" offset="1"/></linearGradient></defs><path class="km1-tint" d="'+b.t+'" fill="url(#'+id+')"/>';}
  return s+'<path d="'+b.i+'" fill="currentColor"/></svg>';}
function paintIcons(root){(root||document).querySelectorAll('[data-icon]').forEach(function(el){el.innerHTML=icon(el.getAttribute('data-icon'));el.style.display='inline-flex';});}
function setIcon(el,name){el.setAttribute('data-icon',name);el.innerHTML=icon(name);}

/* ---------- 原稿の解析 ---------- */
function esc(s){return s.replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var PAUSE_RE=/\[間\]|［間］/g;
function inline(s){
  var h=esc(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
  return h.replace(/\[間\]|［間］/g,'<span class="pause">間</span>');
}
function countChars(s){return s.replace(PAUSE_RE,'').replace(/\*\*/g,'').replace(/\s/g,'').length;}
function countPauses(s){var m=s.match(PAUSE_RE);return m?m.length:0;}

/* 段落・見出しの並び: {type, html, chars, pauses, title} */
function parse(text){
  var lines=text.replace(/\r\n?/g,'\n').split('\n'),blocks=[],para=[];
  function flush(){if(!para.length)return;var raw=para.join('\n');
    blocks.push({type:'p',raw:raw,html:para.map(inline).join('<br>'),chars:countChars(raw),pauses:countPauses(raw)});para=[];}
  lines.forEach(function(l){
    var m=/^\s*#{1,6}\s*(.*)$/.exec(l);
    if(m){flush();var t=m[1].trim()||'（無題の区切り）';blocks.push({type:'h',html:esc(t),title:t,chars:0,pauses:0});}
    else if(!l.trim()){flush();}
    else para.push(l);
  });
  flush();
  return blocks;
}

/* 重み（文字数の単位）: 速さ cpm のときの「流れの長さ」 */
function weightOf(b,cpm){
  if(b.type==='h')return Math.max(1,cpm/60*HEAD_FLOW_SEC);
  var w=b.chars+b.pauses*cpm/60*PAUSE_CHARS_SEC;
  return Math.max(w,cpm/60*EMPTY_FLOW_SEC);
}
function totals(blocks,cpm){
  var chars=0,secs=0,heads=0;
  blocks.forEach(function(b){if(b.type==='h'){heads++;return;}chars+=b.chars;secs+=b.chars/cpm*60+b.pauses*PAUSE_CHARS_SEC;});
  return {chars:chars,secs:secs,heads:heads};
}
/* ---------- 「時間で送る」の単位（文・行・段落） ---------- */
var ENDERS=/[。！？!?．]/,CLOSERS=/[」』）)】〉》"’”]/;
function tokenize(raw){
  var t=[],st=false,i=0;
  while(i<raw.length){
    if(raw.substr(i,2)==='**'){st=!st;i+=2;continue;}
    var three=raw.substr(i,3);if(three==='[間]'||three==='［間］'){t.push({p:1});i+=3;continue;}
    var ch=raw[i];if(ch==='\n')t.push({br:1});else t.push({c:ch,s:st});i++;
  }
  return t;
}
function makeUnits(blocks,mode){
  var units=[],heads=[],sec='';
  blocks.forEach(function(b,bi){
    if(b.type==='h'){sec=b.title;heads.push({title:b.title,u:units.length,block:bi});return;}
    var toks=tokenize(b.raw),groups=[],cur=[];
    function push(){if(cur.length)groups.push(cur);cur=[];}
    for(var i=0;i<toks.length;i++){var t=toks[i];
      if(t.br){if(mode==='para')cur.push(t);else push();continue;}
      cur.push(t);
      if(mode==='sentence'&&t.c&&ENDERS.test(t.c)){
        while(i+1<toks.length&&toks[i+1].c&&(ENDERS.test(toks[i+1].c)||CLOSERS.test(toks[i+1].c))){cur.push(toks[++i]);}
        push();
      }
    }
    push();
    groups.forEach(function(g){
      while(g.length&&(g[0].br||(g[0].c&&!g[0].c.trim())))g.shift();
      while(g.length&&(g[g.length-1].br||(g[g.length-1].c&&!g[g.length-1].c.trim())))g.pop();
      var c=0,pz=0;g.forEach(function(t){if(t.p)pz++;else if(t.c&&t.c.trim())c++;});
      if(c||pz)units.push({toks:g,chars:c,pauses:pz,sec:sec,block:bi});
    });
  });
  return {units:units,heads:heads};
}
function unitW(u,cpm){return Math.max(u.chars+u.pauses*cpm/60*PAUSE_CHARS_SEC,cpm/60*UNIT_MIN_SEC);}   // 文字数の単位
function unitDur(u,cpm){return unitW(u,cpm)/cpm*60+S.gap;}                                              // 秒（送る前の間を含む）

/* 全体の時間と、区切りごとの開始時刻（いまの形・速さで） */
function plan(blocks,cpm){
  var r={secs:0,starts:{}};
  if(S.mode==='step'){
    var m=makeUnits(blocks,S.unit),acc=0,hi=0;
    m.units.forEach(function(u,i){while(hi<m.heads.length&&m.heads[hi].u===i){r.starts[m.heads[hi].block]=acc;hi++;}acc+=unitDur(u,cpm);});
    for(;hi<m.heads.length;hi++)r.starts[m.heads[hi].block]=acc;
    r.secs=acc;r.units=m.units.length;return r;
  }
  blocks.forEach(function(b,i){if(b.type==='h')r.starts[i]=r.secs;else r.secs+=b.chars/cpm*60+b.pauses*PAUSE_CHARS_SEC;});
  return r;
}
/* 「全体の時間で決める」: 決めた時間に収まる速さを逆算する */
function solveCpm(blocks){
  var C=0,Pz=0,n=0;
  if(S.mode==='step'){makeUnits(blocks,S.unit).units.forEach(function(u){C+=u.chars;Pz+=u.pauses;n++;});}
  else blocks.forEach(function(b){if(b.type==='p'){C+=b.chars;Pz+=b.pauses;}});
  var room=S.target-Pz*PAUSE_CHARS_SEC-n*S.gap;
  if(!C)return {cpm:S.cpm,ok:true};
  if(room<=0)return {cpm:1200,ok:false,why:'間と送る前の間だけで、決めた時間を超えています'};
  var c=Math.round(C*60/room);
  if(c>1200)return {cpm:1200,ok:false,why:'この時間に収めるには速すぎます（1 分あたり '+c.toLocaleString('ja-JP')+' 字）'};
  if(c<60)return {cpm:60,ok:false,why:'この時間だと遅すぎます（1 分あたり '+c+' 字）'};
  return {cpm:c,ok:true,warn:c>600?'かなり速めです':(c<150?'かなりゆっくりです':'')};
}

function fmt(sec){sec=Math.max(0,Math.round(sec));var m=Math.floor(sec/60),s=sec%60;
  if(m>=60){var h=Math.floor(m/60);m%=60;return h+':'+(m<10?'0':'')+m+':'+(s<10?'0':'')+s;}
  return m+':'+(s<10?'0':'')+s;}
function fmtJ(sec){sec=Math.max(0,Math.round(sec));var m=Math.floor(sec/60),s=sec%60;return m?(m+' 分 '+(s<10?'0':'')+s+' 秒'):(s+' 秒');}

/* ---------- 編集画面 ---------- */
var ta=$('script'),ti=$('title');
ta.value=doc.text;ti.value=doc.title||'';
ta.addEventListener('input',function(){doc.text=ta.value;resumePos=0;refreshEditor();persist();});
ti.addEventListener('input',function(){doc.title=ti.value;persist();});

function refreshEditor(){
  var blocks=parse(doc.text),t=totals(blocks,S.cpm);
  document.body.setAttribute('data-mode',S.mode);document.body.setAttribute('data-pace',S.pace);
  // 全体の時間から速さを決める
  var cpmInp=$('sCpm'),ph=$('paceHint');
  if(S.pace==='total'){
    var r=solveCpm(blocks);S.cpm=r.cpm;cpmInp.value=Math.max(120,Math.min(600,S.cpm));cpmInp.disabled=true;
    $('oCpm').textContent=S.cpm+' 字/分';sliderFill(cpmInp);
    ph.textContent=r.ok?('この原稿なら 1 分あたり '+S.cpm+' 字で読みます。'+(r.warn?r.warn+'。':'')):r.why+'。時間を延ばしてください。';
    ph.classList.toggle('km1-hint--error',!r.ok);
  }else{cpmInp.disabled=false;
    if(S.cpm<120||S.cpm>600){S.cpm=Math.max(120,Math.min(600,S.cpm));}
    cpmInp.value=S.cpm;$('oCpm').textContent=S.cpm+' 字/分';sliderFill(cpmInp);}
  var pl=plan(blocks,S.cpm);
  $('gChars').innerHTML=t.chars.toLocaleString('ja-JP')+'<span class="gauge__unit">字</span>';
  $('gSecs').innerHTML=t.heads+'<span class="gauge__unit">個</span>';
  $('gTime').textContent=fmt(pl.secs);
  $('gTime').setAttribute('aria-label','読む時間 '+fmtJ(pl.secs));
  $('gSpeed').innerHTML=S.cpm+'<span class="gauge__unit">字/分</span>';
  $('modeHint').textContent=S.mode==='step'
    ?('原稿を '+{sentence:'1 文',line:'1 行',para:'1 段落'}[S.unit]+'ずつ大きく出し、読んだところから色が変わります。読み終わる時間が来ると、自動で次へ送ります（いまの原稿で '+(pl.units||0)+' 回）。')
    :'原稿が下から上へ途切れずに流れます。カメラの前で、印の高さの行を読む使い方です。';
  // 区切りの一覧（時刻表）
  var ul=$('sections'),html='';
  blocks.forEach(function(b,i){
    if(b.type==='h')html+='<li><button type="button" data-block="'+i+'"><span class="t">'+fmt(pl.starts[i]||0)+'</span><span class="n">'+b.html+'</span><span class="go">ここから</span></button></li>';
  });
  ul.innerHTML=html;$('sectionsEmpty').hidden=!!html;ul.hidden=!html;
  $('startBtn').disabled=!blocks.some(function(b){return b.type==='p';});
  updateResume();
}
$('sections').addEventListener('click',function(e){var b=e.target.closest('button[data-block]');if(!b)return;openPlay({block:+b.getAttribute('data-block')});});

/* ファイル */
$('openBtn').addEventListener('click',function(){$('file').click();});
$('file').addEventListener('change',function(){
  var f=this.files&&this.files[0];if(!f)return;
  f.arrayBuffer().then(function(buf){
    var text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch(e){try{text=new TextDecoder('shift_jis').decode(buf);}catch(e2){text=new TextDecoder().decode(buf);}}
    text=text.replace(/^﻿/,'');
    doc.text=text;doc.title=f.name.replace(/\.[^.]+$/,'');ta.value=doc.text;ti.value=doc.title;resumePos=0;refreshEditor();persist();
    setStatus('「'+f.name+'」を開きました');
  });
  this.value='';
});
var dl=null;
if(window.claude&&typeof window.claude.use==='function'){window.claude.use('downloads').then(function(d){dl=d;if(!d)$('saveBtn').hidden=true;},function(){$('saveBtn').hidden=true;});}
$('saveBtn').addEventListener('click',function(){
  var name=(doc.title||'原稿').replace(/[\\/:*?"<>|]/g,'_')+'.txt';
  var body=doc.text.replace(/\r?\n/g,'\r\n');
  // claude.ai のアーティファクトの中では、ページから直接は保存できないので、用意された保存の窓口を使う
  if(dl){dl.save({filename:name,data:body}).then(function(){setStatus('「'+name+'」を保存しました');},function(){setStatus('保存しませんでした');});return;}
  var blob=new Blob([body],{type:'text/plain;charset=utf-8'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
});
$('clearBtn').addEventListener('click',function(){$('clearDlg').showModal();});
$('clearNo').addEventListener('click',function(){$('clearDlg').close();});
$('clearYes').addEventListener('click',function(){doc.text='';doc.title='';ta.value='';ti.value='';resumePos=0;refreshEditor();persist();$('clearDlg').close();ta.focus();});
$('helpBtn').addEventListener('click',function(){$('helpDlg').showModal();});
$('helpClose').addEventListener('click',function(){$('helpDlg').close();});

/* 設定の部品 */
function sliderFill(inp){var p=(inp.value-inp.min)/(inp.max-inp.min)*100;inp.style.setProperty('--km1-fill',p+'%');}
var SL=[
  ['sCpm','cpm','oCpm',function(v){return v+' 字/分';},function(v){return v+' 字/分';}],
  ['sSize','size','oSize',function(v){return v+' px';}],
  ['sLh','lh','oLh',function(v){return (+v).toFixed(1)+' 倍';}],
  ['sMargin','margin','oMargin',function(v){return v+' %';}],
  ['sLine','line','oLine',function(v){return v+' %';}],
  ['sGap','gap','oGap',function(v){return (+v).toFixed(1)+' 秒';}]
];
/* 全体の時間（分・秒） */
(function(){var mi=$('tMin'),se=$('tSec');
  function show(){mi.value=Math.floor(S.target/60);se.value=S.target%60;}
  function read(){var m=Math.max(0,parseInt(mi.value,10)||0),x=Math.max(0,Math.min(59,parseInt(se.value,10)||0));S.target=Math.max(10,m*60+x);refreshEditor();if(P.open){styleStage();relayout();}persist();}
  show();mi.addEventListener('input',read);se.addEventListener('input',read);
  mi.addEventListener('blur',show);se.addEventListener('blur',show);
})();
SL.forEach(function(d){var inp=$(d[0]);inp.value=S[d[1]];
  function show(){$(d[2]).textContent=d[3](inp.value);inp.setAttribute('aria-valuetext',d[3](inp.value));sliderFill(inp);}
  show();
  inp.addEventListener('input',function(){S[d[1]]=+inp.value;show();applySettings();persist();});
});
var segSync={};function syncSeg(k){if(segSync[k])segSync[k]();applySettings();persist();}
document.querySelectorAll('[data-seg]').forEach(function(g){
  var key=g.getAttribute('data-seg'),opts=[].slice.call(g.querySelectorAll('.km1-seg__opt'));
  segSync[key]=function(){sync();};
  function sync(){opts.forEach(function(o){var on=String(S[key])===o.getAttribute('data-v');o.classList.toggle('km1-seg__opt--on',on);o.setAttribute('aria-checked',on?'true':'false');o.tabIndex=on?0:-1;});}
  function pick(o){var v=o.getAttribute('data-v');S[key]=key==='countdown'?+v:v;if(key==='mode'||key==='unit')resumePos=0;sync();applySettings();persist();o.focus();}
  opts.forEach(function(o,i){
    o.addEventListener('click',function(){pick(o);});
    o.addEventListener('keydown',function(e){var n=opts.length,j=null;
      if(e.key==='ArrowRight'||e.key==='ArrowDown')j=(i+1)%n;else if(e.key==='ArrowLeft'||e.key==='ArrowUp')j=(i-1+n)%n;else if(e.key==='Home')j=0;else if(e.key==='End')j=n-1;
      if(j!=null){e.preventDefault();pick(opts[j]);}});
  });
  sync();
});
[['sMx','mx'],['sMy','my'],['sDim','dim']].forEach(function(d){var c=$(d[0]);c.checked=!!S[d[1]];
  c.addEventListener('change',function(){S[d[1]]=c.checked;applySettings();persist();});});

function applySettings(){
  var c=SCHEMES[S.scheme]||SCHEMES.dark,pv=$('preview'),pt=$('pvText');
  pv.style.background=c.bg;pv.style.color=c.fg;$('pvLine').style.borderColor=c.mark;
  pt.style.fontSize=Math.max(14,Math.min(40,S.size*0.4))+'px';
  pt.style.padding='0 '+S.margin+'%';
  pt.style.transform='translateY(-50%)'+(S.mx?' scaleX(-1)':'')+(S.my?' scaleY(-1)':'');
  refreshEditor();
  if(P.open){styleStage();relayout();}
}

/* ---------- 読み上げ画面 ---------- */
var P={open:false,playing:false,mode:'scroll',blocks:[],layout:[],total:0,pos:0,last:0,elapsed:0,raf:0,count:0,countT:0,lineY:0,lhPx:0,idleT:0,wake:null,
  units:[],heads:[],ui:0,up:0,hold:0,spans:[],lit:-1};
var resumePos=0,resumeBlocks=null;
var play=$('play'),stage=$('stage'),content=$('content');

function styleStage(){
  var c=SCHEMES[S.scheme]||SCHEMES.dark;
  play.style.setProperty('--pp-bg',c.bg);play.style.setProperty('--pp-fg',c.fg);play.style.setProperty('--pp-dim',c.dim);
  play.style.setProperty('--pp-mark',c.mark);play.style.setProperty('--pp-strong',c.strong);
  play.style.setProperty('--pp-veil',S.dim?c.veil:'transparent');play.style.setProperty('--pp-band',c.band);
  play.style.setProperty('--pp-hud-now',S.scheme==='light'?'var(--brand-ink)':'var(--blue-400)');
  play.style.setProperty('--pp-read',c.read);play.style.setProperty('--pp-track',c.track);
  var st=$('steps');st.style.fontSize=S.size+'px';st.style.lineHeight=S.lh;st.style.paddingLeft=st.style.paddingRight=Math.max(S.margin,3)+'%';
  play.classList.toggle('is-step',P.mode==='step');
  var stepLbl=P.mode==='step';
  $('bPrev').setAttribute('aria-label',stepLbl?'前の文へ':'前の区切りへ');$('bNext').setAttribute('aria-label',stepLbl?'次の文へ':'次の区切りへ');
  play.setAttribute('data-theme',S.scheme==='light'?'light':'dark');
  content.style.fontSize=S.size+'px';content.style.lineHeight=S.lh;
  content.style.padding='0 '+Math.max(S.margin,2)+'%';
  stage.classList.toggle('mx',!!S.mx);stage.classList.toggle('my',!!S.my);
  $('bMirror').setAttribute('aria-pressed',S.mx?'true':'false');
  $('bSpd').innerHTML=S.cpm+'<small>字/分</small>';$('bSize').innerHTML=S.size+'<small>px</small>';
  $('hSpd').textContent=S.cpm+' 字/分';
}

function build(){
  P.blocks=parse(doc.text);
  var html='<div id="padTop"></div>';
  P.blocks.forEach(function(b,i){html+=b.type==='h'?'<h3 data-i="'+i+'">'+b.html+'</h3>':'<p data-i="'+i+'">'+b.html+'</p>';});
  html+='<div class="end">— 原稿の終わり —</div><div id="padBot"></div>';
  content.innerHTML=html;
}
/* 各ブロックの縦位置を測り、文字位置 ↔ 縦位置の対応表を作る */
function relayout(){
  if(!P.open)return;
  if(P.mode==='step'){showUnit(true);return;}
  // 位置は「何番目のブロックの、どこまで」で覚えておき、測り直したあとに戻す
  var kOld=P.layout.length?blockAt(P.pos):-1,fOld=kOld>=0?(P.pos-P.layout[kOld].start)/P.layout[kOld].w:0;
  var H=play.clientHeight;P.lineY=Math.round(H*S.line/100);P.lhPx=S.size*S.lh;
  $('padTop').style.height='0px';$('padBot').style.height=H+'px';
  var els=content.querySelectorAll('[data-i]'),L=[],acc=0;
  for(var k=0;k<els.length;k++){var el=els[k],b=P.blocks[+el.getAttribute('data-i')],w=weightOf(b,S.cpm);
    L.push({i:+el.getAttribute('data-i'),start:acc,w:w,top:el.offsetTop,h:el.offsetHeight,type:b.type,title:b.title});acc+=w;}
  for(k=0;k<L.length;k++){L[k].ys=L[k].top;L[k].ye=k+1<L.length?L[k+1].top:L[k].top+L[k].h-P.lhPx;if(L[k].ye<L[k].ys)L[k].ye=L[k].ys;}
  P.layout=L;P.total=acc;
  P.pos=kOld>=0&&L[kOld]?L[kOld].start+Math.min(1,Math.max(0,fOld))*L[kOld].w:0;
  var m=$('marker'),band=$('band');m.style.top=P.lineY+'px';band.style.height=Math.round(P.lhPx*1.05)+'px';
  $('past').style.height=Math.max(0,P.lineY-P.lhPx*0.55)+'px';
  render();
}
function blockAt(pos){var L=P.layout,lo=0,hi=L.length-1;if(!L.length)return -1;
  while(lo<hi){var mid=(lo+hi+1)>>1;if(L[mid].start<=pos)lo=mid;else hi=mid-1;}return lo;}
function posToY(pos){var k=blockAt(pos);if(k<0)return 0;var b=P.layout[k],f=Math.min(1,Math.max(0,(pos-b.start)/b.w));return b.ys+f*(b.ye-b.ys);}
function yToPos(y){var L=P.layout;if(!L.length)return 0;if(y<=L[0].ys)return 0;
  for(var k=0;k<L.length;k++){var b=L[k];if(y<b.ye||k===L.length-1){var span=b.ye-b.ys;var f=span>0?(y-b.ys)/span:0;return Math.min(P.total,b.start+Math.max(0,Math.min(1,f))*b.w);}}
  return P.total;}

function render(){
  var y=posToY(P.pos);
  content.style.transform='translate3d(0,'+(P.lineY-P.lhPx/2-y)+'px,0)';
  // 計器
  var k=blockAt(P.pos),now='—',next='—';
  for(var j=k;j>=0;j--)if(P.layout[j].type==='h'){now=P.layout[j].title;break;}
  for(j=k+1;j<P.layout.length;j++)if(P.layout[j].type==='h'){next=P.layout[j].title;break;}
  if(now===undefined)now='—';
  setText('hNow',now);setTicker(next);
  var remain=0;for(j=Math.max(0,k);j<P.layout.length;j++){var b=P.blocks[P.layout[j].i];if(b.type!=='p')continue;var full=b.chars/S.cpm*60+b.pauses*PAUSE_CHARS_SEC;
    if(j===k){var f=(P.pos-P.layout[j].start)/P.layout[j].w;remain+=full*(1-Math.min(1,Math.max(0,f)));}else remain+=full;}
  setText('hRem',fmt(remain));setText('hEl',fmt(P.elapsed));
  var pct=P.total?Math.round(P.pos/P.total*100):0;$('hBar').style.width=pct+'%';$('hMeter').setAttribute('aria-valuenow',pct);
}
var lastText={};
function setText(id,t){if(lastText[id]===t)return;lastText[id]=t;$(id).textContent=t;}
function setTicker(t){if(lastText.hNext===t)return;lastText.hNext=t;var el=$('hNext');el.innerHTML='<span></span>';el.firstChild.textContent=t;
  el.classList.remove('is-moving');requestAnimationFrame(function(){if(el.firstChild.offsetWidth>el.clientWidth)el.classList.add('is-moving');});}

function tick(ts){
  P.raf=requestAnimationFrame(tick);
  var dt=P.last?Math.min(0.1,(ts-P.last)/1000):0;P.last=ts;
  if(P.mode==='step'){
    if(P.playing){P.elapsed+=dt;var u=P.units[P.ui],W=unitW(u,S.cpm);
      if(P.up<W)P.up=Math.min(W,P.up+S.cpm/60*dt);else{P.hold+=dt;
        if(P.hold>=S.gap){if(P.ui<P.units.length-1){P.ui++;P.up=0;P.hold=0;showUnit();}else{P.hold=S.gap;setPlaying(false);toast('原稿の終わりです');}}}}
    renderStep();return;
  }
  if(P.playing){P.pos+=S.cpm/60*dt;P.elapsed+=dt;
    if(P.pos>=P.total){P.pos=P.total;setPlaying(false);toast('原稿の終わりです');}}
  render();
}
function setPlaying(on){
  if(on&&P.mode==='scroll'&&P.pos>=P.total-0.01)P.pos=0;
  if(on&&P.mode==='step'&&P.ui>=P.units.length-1&&P.hold>=S.gap){P.ui=0;P.up=0;P.hold=0;showUnit();}
  P.playing=on;P.last=0;
  var go=P.mode==='step'?'送る':'流す';
  setIcon($('bPlayIcon'),on?'pause':'play');$('bPlayLbl').textContent=on?'止める':go;
  $('bPlay').setAttribute('aria-label',on?'止める':go);
  if(on){wake(true);armIdle();}else{wake(false);showChrome();}
}
function toggle(){if(P.count){finishCount();return;}setPlaying(!P.playing);}

/* 数え読み */
function startCount(){
  if(!S.countdown){setPlaying(true);return;}
  P.count=S.countdown;$('count').classList.add('is-on');$('countN').textContent=P.count;
  clearInterval(P.countT);P.countT=setInterval(function(){P.count--;if(P.count<=0)finishCount();else $('countN').textContent=P.count;},1000);
}
function finishCount(){clearInterval(P.countT);P.count=0;$('count').classList.remove('is-on');setPlaying(true);}

function openPlay(opt){
  opt=opt||{};
  P.open=true;play.classList.add('is-open');document.body.style.overflow='hidden';
  P.mode=S.mode;
  styleStage();build();P.layout=[];P.total=0;P.pos=0;P.elapsed=0;lastText={};
  if(P.mode==='step'){
    var mu=makeUnits(P.blocks,S.unit);P.units=mu.units;P.heads=mu.heads;P.ui=0;P.up=0;P.hold=0;
    if(opt.block!=null){mu.heads.forEach(function(h){if(h.block===opt.block)P.ui=Math.min(h.u,P.units.length-1);});}
    else if(opt.resume){P.ui=Math.min(resumeUi,P.units.length-1);P.elapsed=resumeElapsed;}
    showUnit(true);renderStep();
  }else{
    relayout();
    if(opt.block!=null){var L=P.layout;for(var k=0;k<L.length;k++)if(L[k].i===opt.block){P.pos=L[k].start;break;}}
    else if(opt.resume){P.pos=Math.min(resumePos,P.total);P.elapsed=resumeElapsed;}
    render();
  }
  cancelAnimationFrame(P.raf);P.raf=requestAnimationFrame(tick);
  showChrome();$('bPlay').focus({preventScroll:true});
  startCount();
}
var resumeElapsed=0,resumeUi=0,resumePct=0,resumeMode='';
function closePlay(){
  setPlaying(false);clearInterval(P.countT);P.count=0;$('count').classList.remove('is-on');
  cancelAnimationFrame(P.raf);
  resumeMode=P.mode;
  if(P.mode==='step'){var endStep=P.ui>=P.units.length-1&&P.hold>=S.gap;resumeUi=P.ui;resumePos=(!endStep&&(P.ui>0||P.up>0))?1:0;resumePct=P.units.length?Math.round(P.ui/P.units.length*100):0;}
  else{resumePos=P.pos<P.total-0.5?P.pos:0;resumePct=P.total?Math.round(resumePos/P.total*100):0;}
  resumeElapsed=resumePos?P.elapsed:0;
  P.open=false;play.classList.remove('is-open');document.body.style.overflow='';
  if(document.fullscreenElement)document.exitFullscreen().catch(function(){});
  updateResume();$('startBtn').focus();
}
function updateResume(){var b=$('resumeBtn');if(resumePos>0&&resumeMode===S.mode){b.hidden=false;$('resumeLbl').textContent='続きから始める（'+resumePct+' % の位置）';}else b.hidden=true;}

/* 移動 */
function nudgeLines(n){if(P.mode==='step'){goUnit(P.ui+n);return;}P.pos=yToPos(posToY(P.pos)+n*P.lhPx);render();}
function goUnit(i){if(!P.units.length)return;P.ui=Math.max(0,Math.min(P.units.length-1,i));P.up=0;P.hold=0;showUnit();renderStep();}
function jumpSection(dir){
  if(P.mode==='step'){
    var H=P.heads,j;
    if(dir<0){for(j=H.length-1;j>=0;j--){if(H[j].u<P.ui||(H[j].u===P.ui&&P.up>0.5)){goUnit(H[j].u);return;}}goUnit(0);return;}
    for(j=0;j<H.length;j++)if(H[j].u>P.ui){goUnit(H[j].u);return;}
    toast('この先に区切りはありません');return;
  }
  var L=P.layout,k=blockAt(P.pos),j;
  if(dir<0){ // 区切りの頭から少し進んでいれば、その区切りの頭へ
    for(j=k;j>=0;j--){if(L[j].type==='h'&&(j<k||P.pos-L[j].start>0.5)){P.pos=L[j].start;render();return;}}
    P.pos=0;render();return;}
  for(j=k+1;j<L.length;j++)if(L[j].type==='h'){P.pos=L[j].start;render();return;}
  toast('この先に区切りはありません');
}
function speed(d){if(S.pace==='total'){S.pace='speed';syncSeg('pace');toast('「速さで決める」に切り替えました');}S.cpm=Math.max(120,Math.min(600,S.cpm+d));$('sCpm').value=S.cpm;$('sCpm').dispatchEvent(new Event('input'));toast('速さ '+S.cpm+' 字/分');}
function size(d){S.size=Math.max(24,Math.min(160,S.size+d));$('sSize').value=S.size;$('sSize').dispatchEvent(new Event('input'));toast('文字 '+S.size+' px');}
function mirror(){S.mx=!S.mx;$('sMx').checked=S.mx;applySettings();persist();toast(S.mx?'左右を反転しました':'左右の反転を戻しました');}
function full(){
  if(!document.fullscreenEnabled){toast('この端末では全画面にできません');return;}
  if(document.fullscreenElement)document.exitFullscreen();else play.requestFullscreen().catch(function(){toast('全画面にできませんでした');});
}
document.addEventListener('fullscreenchange',function(){var on=!!document.fullscreenElement;setIcon($('bFullIcon'),on?'collapse':'expand');$('bFullLbl').textContent=on?'全画面を戻す':'全画面';setTimeout(relayout,50);});
if(!document.fullscreenEnabled)$('bFull').hidden=true;

/* ---------- 「時間で送る」の表示 ---------- */
function unitHTML(u,live){
  var h='',c=0,pz=0;P.spans=live?[]:P.spans;
  u.toks.forEach(function(t){
    if(t.br){h+='<br>';return;}
    if(t.p){pz++;h+='<span class="k pause" data-c="'+c+'" data-p="'+pz+'">間</span>';return;}
    if(t.c.trim())c++;
    h+=live?'<span class="k'+(t.s?' s':'')+'" data-c="'+c+'" data-p="'+pz+'">'+esc(t.c)+'</span>':(t.s?'<strong>'+esc(t.c)+'</strong>':esc(t.c));
  });
  return h;
}
function plainHTML(u){return u?unitHTML(u,false).replace(/<\/strong><strong>/g,''):'';}
function showUnit(refit){
  var u=P.units[P.ui],cur=$('stCur');if(!u){cur.textContent='';return;}
  $('stSecName').textContent=u.sec||'';$('stSec').hidden=!u.sec;
  $('stNum').textContent=(P.ui+1)+' / '+P.units.length;
  $('stPrev').innerHTML=plainHTML(P.units[P.ui-1]);
  $('stNext').innerHTML=plainHTML(P.units[P.ui+1]);
  cur.innerHTML=unitHTML(u,true);
  P.spans=[].map.call(cur.querySelectorAll('.k'),function(el){return {el:el,c:+el.getAttribute('data-c'),p:+el.getAttribute('data-p')};});
  P.lit=-1;
  // 長い段落は、画面に収まるまで文字を小さくする（設定の 45 % まで）
  var size=S.size;cur.style.fontSize='';
  var room=play.clientHeight*0.5;
  while(cur.scrollHeight>room&&size>S.size*0.45){size*=0.9;cur.style.fontSize=(size/S.size)+'em';}
  cur.classList.remove('is-enter');void cur.offsetWidth;cur.classList.add('is-enter');
}
function renderStep(){
  var u=P.units[P.ui];if(!u)return;
  var W=unitW(u,S.cpm),k=0,i;
  // 読んだ文字の数（間は、その時間が過ぎたら色が変わる）
  for(i=0;i<P.spans.length;i++){var sp=P.spans[i],end=sp.c+sp.p*S.cpm/60*PAUSE_CHARS_SEC;if(end<=P.up+0.35)k=i+1;else break;}
  if(k!==P.lit){for(i=0;i<P.spans.length;i++)P.spans[i].el.classList.toggle('on',i<k);P.lit=k;}
  var dur=unitDur(u,S.cpm),tIn=P.up/S.cpm*60+P.hold;
  $('stBar').style.width=Math.min(100,tIn/dur*100)+'%';
  // 計器
  var next='—';for(var j=0;j<P.heads.length;j++)if(P.heads[j].u>P.ui){next=P.heads[j].title;break;}
  setText('hNow',u.sec||'—');setTicker(next);
  var remain=Math.max(0,dur-tIn);for(j=P.ui+1;j<P.units.length;j++)remain+=unitDur(P.units[j],S.cpm);
  setText('hRem',fmt(remain));setText('hEl',fmt(P.elapsed));
  var pct=Math.round((P.ui+Math.min(1,tIn/dur))/P.units.length*100);$('hBar').style.width=pct+'%';$('hMeter').setAttribute('aria-valuenow',pct);
}

var toastT=0;function toast(t){var el=$('toast');el.textContent=t;el.classList.add('is-on');clearTimeout(toastT);toastT=setTimeout(function(){el.classList.remove('is-on');},1400);}

/* 操作の帯を隠す（流している間だけ） */
function showChrome(){play.classList.remove('is-idle');clearTimeout(P.idleT);}
function armIdle(){showChrome();if(P.playing)P.idleT=setTimeout(function(){if(P.playing&&!play.querySelector('.bar:hover'))play.classList.add('is-idle');},2500);}
play.addEventListener('pointermove',function(e){if(e.pointerType==='mouse')armIdle();});

/* ボタン */
$('bExit').onclick=closePlay;$('bPlay').onclick=toggle;
$('bPrev').onclick=function(){if(P.mode==='step')goUnit(P.ui-1);else jumpSection(-1);};
$('bNext').onclick=function(){if(P.mode==='step')goUnit(P.ui+1);else jumpSection(1);};
$('bSlow').onclick=function(){speed(-10);};$('bFast').onclick=function(){speed(10);};
$('bSmall').onclick=function(){size(-4);};$('bBig').onclick=function(){size(4);};
$('bMirror').onclick=mirror;$('bFull').onclick=full;
$('startBtn').onclick=function(){openPlay();};$('resumeBtn').onclick=function(){openPlay({resume:true});};

/* キー */
document.addEventListener('keydown',function(e){
  if(!P.open||e.altKey||e.ctrlKey||e.metaKey)return;
  var k=e.key,used=true;
  if(k===' '||k==='Spacebar'){toggle();}
  else if(k==='Escape'){if(document.fullscreenElement){used=false;}else closePlay();}
  else if(k==='ArrowUp')nudgeLines(-1);else if(k==='ArrowDown')nudgeLines(1);
  else if(k==='ArrowLeft')speed(-10);else if(k==='ArrowRight')speed(10);
  else if(k==='PageUp')jumpSection(-1);else if(k==='PageDown')jumpSection(1);
  else if(k==='Home'){if(P.mode==='step')goUnit(0);else{P.pos=0;render();}}
  else if(k==='End'){if(P.mode==='step')goUnit(P.units.length-1);else{P.pos=P.total;render();}}
  else if(k==='+'||k===';'||k==='=')size(4);else if(k==='-'||k==='_')size(-4);
  else if(k==='m'||k==='M')mirror();else if(k==='f'||k==='F')full();
  else used=false;
  if(used){e.preventDefault();if(P.playing&&k!==' ')armIdle();}
});

// Space は、どのボタンにフォーカスがあっても「流す・止める」にする（ボタンが押されないよう keyup も止める）
document.addEventListener('keyup',function(e){if(P.open&&(e.key===' '||e.key==='Spacebar'))e.preventDefault();});

/* ホイール・なぞる・押す */
var wheelAcc=0,wheelT=0;
stage.addEventListener('wheel',function(e){e.preventDefault();
  if(P.mode==='step'){var dd=e.deltaMode===1?e.deltaY*20:e.deltaY;if(S.my)dd=-dd;wheelAcc+=dd;clearTimeout(wheelT);wheelT=setTimeout(function(){wheelAcc=0;},200);
    if(Math.abs(wheelAcc)>=80){goUnit(P.ui+(wheelAcc>0?1:-1));wheelAcc=0;}return;}
  var d=e.deltaMode===1?e.deltaY*P.lhPx/3:e.deltaY;if(S.my)d=-d;P.pos=yToPos(posToY(P.pos)+d);render();},{passive:false});
var drag=null;
stage.addEventListener('pointerdown',function(e){drag={y:e.clientY,start:posToY(P.pos),moved:false,id:e.pointerId};});
stage.addEventListener('pointermove',function(e){if(!drag)return;var dy=e.clientY-drag.y;if(Math.abs(dy)>6){drag.moved=true;try{stage.setPointerCapture(drag.id);}catch(x){}}
  if(drag.moved&&P.mode==='scroll'){if(S.my)dy=-dy;P.pos=yToPos(drag.start-dy);render();}});
stage.addEventListener('pointerup',function(e){
  if(drag&&drag.moved&&P.mode==='step'){var dy=e.clientY-drag.y;if(S.my)dy=-dy;if(Math.abs(dy)>40)goUnit(P.ui+(dy<0?1:-1));}
  if(drag&&!drag.moved){toggle();if(e.pointerType!=='mouse')showChrome(),armIdle();}drag=null;});
stage.addEventListener('pointercancel',function(){drag=null;});

window.addEventListener('resize',function(){if(P.open)relayout();});

/* 画面が暗くならないように（対応する端末だけ） */
function wake(on){
  if(!('wakeLock' in navigator))return;
  if(on&&!P.wake){navigator.wakeLock.request('screen').then(function(l){P.wake=l;l.addEventListener('release',function(){P.wake=null;});}).catch(function(){});}
  else if(!on&&P.wake){P.wake.release().catch(function(){});P.wake=null;}
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&P.playing)wake(true);});

paintIcons();applySettings();
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){if(P.open)relayout();});
setStatus('');
})();
