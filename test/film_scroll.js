/* v2.28.0 — menu bước tiếp (màng .film) với danh sách bài DÀI: vùng cuộn riêng, cụm Đã xong / Kết thúc đứng yên ở đáy.
   Chạy: NODE_PATH=/opt/node22/lib/node_modules node test/film_scroll.js   (BASE=<thư mục bản cũ> để so bố cục danh sách ngắn ±1px)
   F1 1:2 393×852 · 12 bài · đang ở bài 07: cuộn được, mọi thứ nằm trong nửa màn, bài đang tập + dòng trước nó hiện, chiều cao = trọn dòng
   F2 cuộn lên đầu: bài 01 hiện, mép trên hết mờ; chạm bài 01 → vào bài 01, menu đóng
   F3 cuộn xuống cuối: bài 12 hiện, mép dưới hết mờ
   F4 chạm khoảng trống phía trên danh sách → đóng; chạm khe giữa hai dòng → không đóng
   F5 lúc bay ra: dòng ngoài vùng nhìn thấy ẩn, không cắt; bay xong vị trí cuộn giữ nguyên
   F6 375×667 1:2 · 16 bài: cuộn được, cụm đáy trong nửa màn · F7 1:1 393×793 · 16 bài: bài 01 tới được
   F8 danh sách ngắn (2 bài, 1:1): không cuộn, không giới hạn chiều cao, bố cục y hệt bản cũ (BASE)
   Thoát 1 nếu FAIL hoặc pageerror. */
var {chromium}=require('playwright'); var serve=require('./serve'); var path=require('path'); var http=require('http'); var fs=require('fs');
var CHROME='/opt/pw-browsers/chromium-1194/chrome-linux/chrome', PORT=+process.env.PORT||19161;
var FAIL=0, ERR=[];
function ok(c, id, msg){ console.log((c?'PASS ':'FAIL ')+id+' '+msg); if(!c) FAIL++; }
function baseServer(dir, port){ var types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
  return new Promise(function(res){ var s=http.createServer(function(req,r){ var u=req.url.split('?')[0]; if(u==='/') u='/index.html'; var f=path.join(dir,u); fs.readFile(f,function(e,d){ if(e){ r.writeHead(404); r.end(); return; } r.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'}); r.end(d); }); }); s.listen(port,function(){ res(s); }); }); }

(async function(){
  var srv=await serve(PORT), bsrv=process.env.BASE ? await baseServer(path.resolve(process.env.BASE), PORT+1) : null;
  var browser=await chromium.launch({executablePath:CHROME});
  async function open(vp, names, n, cur, port){
    var ctx=await browser.newContext({viewport:vp, deviceScaleFactor:2, hasTouch:true, isMobile:true});
    await ctx.route(/fontshare|fonts\.googleapis|fonts\.gstatic/, function(r){ r.fulfill({status:200, contentType:'text/css', body:''}); });
    var page=await ctx.newPage(); page.on('pageerror', function(e){ ERR.push(String(e)); });
    var w=function(ms){ return page.waitForTimeout(ms); };
    await page.goto('http://localhost:'+(port||PORT)+'/?demo'); await page.waitForSelector('#p-pin.on'); await w(600);
    for(var k of ['1','2','3','4']) await page.click('#pin-pad button:has-text("'+k+'")');
    await page.waitForFunction(function(){ return state.screen==='p-home'; }); await w(1200);
    await page.click('#h-go'); await page.waitForFunction(function(){ return state.screen==='p-pick'; }); await w(500);
    for(var nm of names) await page.click('#pk-list .row:has-text("'+nm+'")');
    if(await page.evaluate(function(){ return state.screen; })!=='p-confirm') await page.click('#pk-go');
    await page.waitForFunction(function(){ return state.screen==='p-confirm'; }); await w(1300);
    await page.click('#cf-go'); await page.waitForFunction(function(){ return state.screen==='p-plan'; }); await page.waitForSelector('#lib.on'); await w(500);
    for(var i=1;i<=n;i++) await page.click('#lib-list .row:nth-of-type('+i+')');
    await page.click('#lib-go'); await w(500);
    await page.click('#pl-go'); await page.waitForFunction(function(){ return state.screen==='p-loop'; }); await w(1300);
    var L='#loop-host .loop:nth-child(1) ';
    if(cur) { await page.evaluate(function(c){ LOOPS[0].pick(c); }, cur); await w(900); }
    await page.click(L+'.c1'); await w(500); await page.click(L+'.c1'); await w(900); await page.click(L+'.c1'); await w(700);
    return {ctx:ctx, page:page, w:w, L:L};
  }
  /* đo trong nửa màn thứ nhất */
  function geo(page, L){ return page.evaluate(function(L){
    var lp=document.querySelector(L.trim()), f=lp.querySelector('.film'), x=f.querySelector('.exl'), b=[].slice.call(x.querySelectorAll('button'));
    var lr=lp.getBoundingClientRect(), xr=x.getBoundingClientRect(), fe=f.querySelector('.fend').getBoundingClientRect(), fd=f.querySelector('.fdone').getBoundingClientRect();
    var cs=getComputedStyle(x);
    return {on:f.classList.contains('on'), flying:x.classList.contains('flying'), lt:lr.top, lb:lr.bottom, xt:xr.top, xb:xr.bottom, sh:x.scrollHeight, ch:x.clientHeight, st:x.scrollTop,
      fgt:x.style.getPropertyValue('--fgt'), fgb:x.style.getPropertyValue('--fgb'), mh:x.style.maxHeight, ov:cs.overflowY,
      fe:{t:fe.top,b:fe.bottom,h:fe.height}, fd:{t:fd.top,b:fd.bottom,h:fd.height},
      rows:b.map(function(e){ var r=e.getBoundingClientRect(); return {t:r.top, b:r.bottom, l:r.left, r:r.right, off:e.classList.contains('off')}; }),
      cur:LOOPS[0].p.cur, phase:LOOPS[0].p.phase};
  }, L); }
  function inView(g, i){ var r=g.rows[i]; return r && r.t>=g.xt-1 && r.b<=g.xb+1; }
  function partly(g, i){ var r=g.rows[i]; return r && r.b>g.xt+1 && r.t<g.xb-1; }
  async function scrollTo(page, L, top){ await page.evaluate(function(a){ var x=document.querySelector(a.L+'.film .exl'); x.scrollTop=a.top==='max'?x.scrollHeight:a.top; x.dispatchEvent(new Event('scroll')); }, {L:L, top:top}); await page.waitForTimeout(120); }

  /* ---------- F1–F5: 1:2 393×852, 12 bài, đang ở bài 07 ---------- */
  var s=await open({width:393,height:852}, ['Doãn Quang','Quang Vinh'], 12, 6), page=s.page, L=s.L;
  await page.click(L+'.c1'); await s.w(90);
  var g5=await geo(page, L);
  ok(g5.flying && g5.rows.some(function(r){ return r.off; }) && !g5.rows[6].off, 'F5', 'lúc bay ra: vùng cuộn tạm mở (.flying), dòng ngoài vùng nhìn ẩn, bài đang tập không ẩn — off: '+g5.rows.map(function(r,i){ return r.off?i+1:''; }).filter(String).join(','));
  await s.w(1300);
  var g=await geo(page, L);
  ok(g.on && !g.flying && g.ov==='auto', 'F5', 'bay xong: vùng cuộn trở lại (overflow '+g.ov+'), scrollTop '+g.st);
  ok(g.sh>g.ch+1, 'F1', 'danh sách 12 bài cuộn được: scrollHeight '+g.sh+' > clientHeight '+g.ch);
  ok(g.xt>=g.lt-0.5 && g.fe.b<=g.lb-39 && g.fe.h>=18 && g.fd.h>=18, 'F1', 'danh sách + Đã xong + Kết thúc nằm trọn trong nửa màn, cụm đáy không bị ép (Kết thúc đáy '+g.fe.b.toFixed(1)+' / nửa '+g.lb+', cao '+g.fe.h+')');
  ok(inView(g, 6) && partly(g, 5), 'F1', 'mở menu: bài đang tập (07) hiện trọn, bài 06 ló ở mép trên');
  var pitch=g.rows[1].t-g.rows[0].t, row=g.rows[0].b-g.rows[0].t;
  ok(Math.abs(parseFloat(g.mh)-(Math.round((g.ch-row)/pitch)*pitch+row))<=1, 'F1', 'chiều cao vùng danh sách = trọn dòng: '+g.mh+' (dòng '+row+', bước '+pitch+')');
  ok(parseFloat(g.fgt)>0 && parseFloat(g.fgb)>0, 'F1', 'giữa danh sách: cả hai mép mờ ('+g.fgt+' / '+g.fgb+')');
  var stBefore=g.st;
  await scrollTo(page, L, 0); g=await geo(page, L);
  ok(inView(g, 0) && g.fgt==='0px' && parseFloat(g.fgb)>0, 'F2', 'cuộn lên đầu: bài 01 hiện, mép trên hết mờ ('+g.fgt+'), mép dưới mờ ('+g.fgb+')');
  await scrollTo(page, L, 'max'); g=await geo(page, L);
  ok(inView(g, 11) && g.fgb==='0px' && parseFloat(g.fgt)>0, 'F3', 'cuộn xuống cuối: bài 12 hiện, mép dưới hết mờ ('+g.fgb+')');
  /* F4: khe giữa hai dòng không đóng · khoảng trống trên danh sách đóng */
  var gap=await page.evaluate(function(L){ var b=document.querySelectorAll(L+'.film .exl button'), x=document.querySelector(L+'.film .exl').getBoundingClientRect(); for(var i=b.length-1;i>0;i--){ var r0=b[i-1].getBoundingClientRect(), r1=b[i].getBoundingClientRect(); if(r0.bottom>x.top && r1.top<x.bottom) return {x:x.left+8, y:(r0.bottom+r1.top)/2}; } return null; }, L);
  await page.mouse.click(gap.x, gap.y); await s.w(500); g=await geo(page, L);
  ok(g.on, 'F4', 'chạm khe giữa hai dòng: menu vẫn mở');
  await scrollTo(page, L, 0);
  await page.click(L+'.film .exl button:nth-child(1)'); await s.w(900); g=await geo(page, L);
  ok(g.cur===0 && g.phase==='setup' && !g.on, 'F2', 'chạm bài 01 sau khi cuộn → vào bài 01 (cur '+g.cur+', '+g.phase+'), menu đóng');
  /* mở lại ở bài 01: danh sách đứng ở đầu */
  await page.click(L+'.c1'); await s.w(500); await page.click(L+'.c1'); await s.w(900); await page.click(L+'.c1'); await s.w(700);
  await page.click(L+'.c1'); await s.w(1300); g=await geo(page, L);
  ok(g.st===0 && inView(g, 0), 'F1', 'đang ở bài 01: mở menu đứng ở đầu danh sách (scrollTop '+g.st+')');
  var lr=await page.evaluate(function(L){ var r=document.querySelector(L+'.film .inner').getBoundingClientRect(), x=document.querySelector(L+'.film .exl').getBoundingClientRect(); return {x:r.left+r.width/2, y:(r.top+x.top)/2, room:x.top-r.top}; }, L);
  if(lr.room<8){ var lr0=await page.evaluate(function(L){ var r=document.querySelector(L+'.film').getBoundingClientRect(); return {x:r.left+20, y:r.top+20}; }, L); lr.x=lr0.x; lr.y=lr0.y; }
  await page.mouse.click(lr.x, lr.y); await s.w(700); g=await geo(page, L);
  ok(!g.on, 'F4', 'chạm khoảng trống phía trên danh sách → menu đóng');
  await s.ctx.close();

  /* ---------- F6: 375×667 1:2, 16 bài ---------- */
  s=await open({width:375,height:667}, ['Doãn Quang','Quang Vinh'], 16, 0); page=s.page; L=s.L;
  await page.click(L+'.c1'); await s.w(1300); g=await geo(page, L);
  ok(g.sh>g.ch+1 && g.xt>=g.lt-0.5 && g.fe.b<=g.lb-39 && g.ch>=pitch, 'F6', '375×667 1:2 · 16 bài: cuộn được, cụm đáy trong nửa màn (vùng danh sách '+g.ch+' px)');
  await scrollTo(page, L, 'max'); g=await geo(page, L); ok(inView(g, 15), 'F6', 'bài 16 tới được');
  await s.ctx.close();

  /* ---------- F7: 1:1 393×793 (app cài), 16 bài, đang ở bài 10 ---------- */
  s=await open({width:393,height:793}, ['Châu Khang'], 16, 9); page=s.page; L=s.L;
  await page.click(L+'.c1'); await s.w(1300); g=await geo(page, L);
  ok(g.sh>g.ch+1 && inView(g, 9) && g.xt>=g.lt-0.5, 'F7', '1:1 · 16 bài: cuộn được, bài 10 đang tập hiện khi mở');
  await scrollTo(page, L, 0); g=await geo(page, L); ok(inView(g, 0), 'F7', 'bài 01 tới được');
  await s.ctx.close();

  /* ---------- F8: danh sách ngắn, 1:1 393×852, 2 bài ---------- */
  async function shortGeo(port){ var t=await open({width:393,height:852}, ['Châu Khang'], 2, 0, port); await t.page.click(t.L+'.c1'); await t.w(1300); var r=await geo(t.page, t.L); await t.ctx.close(); return r; }
  g=await shortGeo();
  ok(g.ov==='visible' && !g.mh && g.fgt==='0px' && g.fgb==='0px', 'F8', 'danh sách ngắn: như v2.27 — không là vùng cuộn, không giới hạn chiều cao, không mờ mép — '+JSON.stringify({ov:g.ov,mh:g.mh,fgt:g.fgt,fgb:g.fgb}));
  if(bsrv){
    var b=await shortGeo(PORT+1), same=b.rows.length===g.rows.length && b.rows.every(function(r,i){ var q=g.rows[i]; return Math.abs(r.t-q.t)<=1 && Math.abs(r.l-q.l)<=1 && Math.abs(r.r-q.r)<=1; }) && Math.abs(b.fe.t-g.fe.t)<=1 && Math.abs(b.fd.t-g.fd.t)<=1;
    ok(same, 'F8', 'danh sách ngắn: vị trí từng dòng + Đã xong + Kết thúc y hệt bản cũ (±1px) — '+g.rows.map(function(r){ return r.t.toFixed(1); }).join('/')+' vs '+b.rows.map(function(r){ return r.t.toFixed(1); }).join('/')+' · Đã xong '+g.fd.t+' vs '+b.fd.t+' · Kết thúc '+g.fe.t+' vs '+b.fe.t+' · trái '+g.rows.map(function(r){ return r.l.toFixed(1)+'-'+r.r.toFixed(1); }).join('/')+' vs '+b.rows.map(function(r){ return r.l.toFixed(1)+'-'+r.r.toFixed(1); }).join('/'));
  }
  await browser.close(); srv.close(); if(bsrv) bsrv.close();
  ok(!ERR.length, 'PAGEERR', ERR.length+(ERR.length?' — '+ERR.join(' | '):''));
  console.log(FAIL ? FAIL+' FAIL' : 'ALL PASS'); process.exit(FAIL||ERR.length ? 1 : 0);
})().catch(function(e){ console.error(e); process.exit(1); });
