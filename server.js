'use strict';
const express=require('express'),fs=require('fs'),path=require('path'),crypto=require('crypto'),multer=require('multer'),cheerio=require('cheerio');
let geo=null;try{geo=require('geoip-lite')}catch(e){}
const PUB=path.join(__dirname,'public'),DATA=process.env.DATA_DIR||path.join(__dirname,'data'),UP=path.join(DATA,'uploads');
fs.mkdirSync(UP,{recursive:true});
const PASS=process.env.ADMIN_PASSWORD||'',sha=s=>crypto.createHash('sha256').update(s).digest('hex'),SECRET=process.env.SESSION_SECRET||sha('whsto|'+PASS);
const F=n=>path.join(DATA,n),str=(v,n=150)=>typeof v==='string'?v.slice(0,n):'',esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let C=null;
function content(){if(C)return C;try{C=JSON.parse(fs.readFileSync(F('content.json'),'utf8'))}catch(e){const w={};new Function('window',fs.readFileSync(path.join(PUB,'js/config.js'),'utf8'))(w);C={config:w.WHSTO_CONFIG,pages:{}}}return C}
const save=()=>fs.writeFileSync(F('content.json'),JSON.stringify(C,null,1));
/* ---- auth ---- */
const sign=x=>crypto.createHmac('sha256',SECRET).update(x).digest('hex');
const ck=(q,k)=>{const m=(q.headers.cookie||'').split(/;\s*/).map(c=>c.split('=')).find(c=>c[0]===k);return m?m[1]:''};
const authed=q=>{const[a,b]=ck(q,'wa').split('.');return !!(PASS&&a&&b&&b.length===64&&+a>Date.now()&&crypto.timingSafeEqual(Buffer.from(b),Buffer.from(sign(a))))};
const auth=(q,r,n)=>authed(q)?n():r.status(401).json({error:'auth'});
const hits=new Map(),BOT=/bot|crawl|spider|slurp|headless|lighthouse|preview/i;
const rl=(k,max,win)=>{const n=Date.now(),h=hits.get(k)||{n:0,t:n};if(n-h.t>win){h.n=0;h.t=n}h.n++;hits.set(k,h);if(hits.size>5e3)hits.clear();return h.n<=max};
/* ---- events (لا يُخزَّن عنوان IP، فقط الدولة والمدينة) ---- */
function log(e,q){const ip=String(q.headers['cf-connecting-ip']||q.ip||'').replace('::ffff:',''),g=(geo&&geo.lookup(ip))||{};e.ts=Date.now();e.cc=g.country||q.get('cf-ipcountry')||'';e.ct=g.city||'';fs.appendFile(F('events.jsonl'),JSON.stringify(e)+'\n',()=>{})}
function stats(days,host){
 const since=days?Date.now()-days*864e5:0,E=[];
 try{for(const l of fs.readFileSync(F('events.jsonl'),'utf8').split('\n')){if(!l)continue;try{const e=JSON.parse(l);if(e.ts>=since)E.push(e)}catch(_){}}}catch(_){}
 const V=new Set,S=new Set,U={},last={},g={},dur={},who={},R={pages:{},entry:{},flow:{},countries:{},cities:{},refs:{},devices:{},clicks:{},days:{},dl:{},videos:{},pv:0,clkTotal:0,dlTotal:0};
 const inc=(o,k)=>o[k]=(o[k]||0)+1,uc=(n,k,v)=>((U[n]=U[n]||{})[k]=U[n][k]||new Set).add(v);
 for(const e of E){if(e.v)V.add(e.v);if(e.s)S.add(e.s);if(e.v&&!who[e.v])who[e.v]={cc:e.cc,ct:e.ct};
  if(e.t==='pv'){R.pv++;inc(R.pages,e.p);inc(R.days,new Date(e.ts).toISOString().slice(0,10));uc('countries',e.cc||'؟',e.v);if(e.ct)uc('cities',e.ct,e.v);uc('devices',e.m==='m'?'جوال':'كمبيوتر',e.v);
   if(!last[e.s]){inc(R.entry,e.p);inc(R.refs,e.r&&e.r!==host?e.r:'مباشر / بدون مصدر')}else if(last[e.s]!==e.p)inc(R.flow,'من '+last[e.s]+' إلى '+e.p);
   last[e.s]=e.p}
  else if(e.t==='clk'){R.clkTotal++;inc(R.clicks,(e.n?e.n+' ← ':'')+e.h)}
  else if(e.t==='dl'){R.dlTotal++;(R.dl[e.x]=R.dl[e.x]||{n:0,u:0}).n++;uc('dl',e.x,e.v)}
  else if(e.t==='vid'&&e.x){const k=[e.x,e.v,e.s,e.k].join('|');g[k]=Math.max(g[k]||0,e.c);dur[e.x]=Math.max(dur[e.x]||0,e.d)}}
 for(const n of['countries','cities','devices'])for(const k in U[n]||{})R[n][k]=U[n][k].size;
 for(const k in R.dl)R.dl[k].u=(U.dl[k]||new Set).size;
 const per={};for(const k in g){const[x,v]=k.split('|');if(g[k]<1)continue;(per[x]=per[x]||{})[v]=(per[x][v]||0)+g[k]}
 const vv=new Set;for(const x in per){const a=Object.entries(per[x]).map(([v,sec])=>({v,sec,cc:(who[v]||{}).cc,ct:(who[v]||{}).ct})).sort((a,b)=>b.sec-a.sec),t=a.reduce((s,p)=>s+p.sec,0);a.forEach(p=>vv.add(p.v));R.videos[x]={viewers:a.length,total:t,avg:t/a.length,dur:dur[x]||0,per:a.slice(0,50)}}
 return Object.assign(R,{visitors:V.size,sessions:S.size,vidViewers:vv.size})}
/* ---- تحرير الصفحات: كل نص/رابط/صورة قابل للتعديل + إضافات (أزرار، فيديو، صور، نص) ---- */
const SEL='h1,h2,h3,h4,p,li,a,button,span,b,strong,img,source,video',MEDIA=/^(img|source|video)$/;
const fp=$e=>String($e.text().trim()||$e.attr('src')||$e.attr('href')||'').slice(0,40);
function items($){const o=[];$('body').find(SEL).each((i,e)=>{const $e=$(e);if($e.closest('script,style,noscript').length)return;if(MEDIA.test(e.tagName)||(!$e.children().length&&$e.text().trim()))o.push($e)});return o}
function render(p,html){
 const $=cheerio.load(html),pg=content().pages[p]||{},ov=pg.items||{},ex=pg.extra||{};
 items($).forEach(($e,i)=>{const o=ov[i];if(!o||o.o!==fp($e))return;const t=$e.get(0).tagName;if(o.text!=null)$e.text(o.text);if(o.href!=null)$e.attr('href',o.href);if(o.src!=null)$e.attr(t==='video'?'poster':'src',o.src)});
 const B=(ex.buttons||[]).filter(b=>b.u).map(b=>`<a class="btn pri" href="${esc(b.u)}"${b.u[0]==='/'?'':' target="_blank" rel="noopener"'}>${esc(b.l||b.u)}</a>`).join('');
 if(B){const t=$('.ctas').first();t.length?t.append(B):$('main').length?$('main').first().append('<div class="ctas">'+B+'</div>'):$('body').append('<div class="ctas">'+B+'</div>')}
 const X=(ex.videos||[]).filter(v=>v.u).map(v=>`<video controls playsinline preload="none" src="${esc(v.u)}"${v.poster?` poster="${esc(v.poster)}"`:''} style="width:100%;border-radius:16px"></video>`).join('')+(ex.images||[]).filter(i=>i.u).map(i=>`<img loading="lazy" src="${esc(i.u)}" alt="" style="width:100%;border-radius:16px">`).join('')+String(ex.text||'').split('\n').filter(Boolean).map(l=>`<p>${esc(l)}</p>`).join('');
 if(X){const s=`<section style="max-width:900px;margin:32px auto;padding:0 16px;display:grid;gap:16px">${X}</section>`,f=$('footer').first();f.length?f.before(s):$('body').append(s)}
 $('body').append('<script src="/js/track.js" defer></script>');return $.html()}
function pages(d='',o=[]){for(const f of fs.readdirSync(path.join(PUB,d),{withFileTypes:true})){if(f.isDirectory()){if(!/^(assets|css|js)$/.test(f.name))pages(d+'/'+f.name,o)}else if(f.name==='index.html')o.push((d||'')+'/')}return o}
/* ---- app ---- */
const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use((q,r,n)=>{r.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'strict-origin-when-cross-origin'});n()});
app.get('/health',(q,r)=>r.send('ok'));
app.get('/js/config.js',(q,r)=>{const c=JSON.parse(JSON.stringify(content().config)),s=c.stores||{};for(const k in s)if(s[k]&&s[k].apk)s[k].apk='/dl/'+k;r.type('js').set('Cache-Control','no-cache').send('window.WHSTO_CONFIG='+JSON.stringify(c)+';')});
app.post('/api/t',express.text({type:'*/*',limit:'4kb'}),(q,r)=>{r.sendStatus(204);try{const ua=q.get('user-agent')||'';if(!rl('t'+q.ip,240,6e4)||BOT.test(ua))return;const b=JSON.parse(q.body);if(!/^(pv|clk|vid)$/.test(b.t))return;let h='';try{h=new URL(b.r).host}catch(e){}log({t:b.t,v:str(b.v,40),s:str(b.s,40),k:str(b.k,12),p:str(b.p),r:h.slice(0,80),h:str(b.h),n:str(b.n,40),x:str(b.x),c:Math.max(0,+b.c||0),d:Math.max(0,+b.d||0),m:/mobi|android|iphone|ipad/i.test(ua)?'m':'d'},q)}catch(e){}});
app.get('/dl/:slug',(q,r,n)=>{const u=((content().config.stores||{})[q.params.slug]||{}).apk;if(!u)return n();if(!BOT.test(q.get('user-agent')||''))log({t:'dl',x:str(q.params.slug,40),v:ck(q,'wv'),s:'',p:str(q.get('referer'))},q);if(u.startsWith('/uploads/'))return r.download(path.join(UP,path.basename(u)),q.params.slug+'.apk');r.redirect(u)});
/* admin */
app.get('/admin',(q,r)=>r.set('X-Robots-Tag','noindex').sendFile(path.join(__dirname,'admin.html')));
app.post('/api/admin/login',express.json(),(q,r)=>{if(!PASS)return r.status(503).json({error:'اضبط ADMIN_PASSWORD في إعدادات Render'});if(!rl('l'+q.ip,8,6e5))return r.status(429).json({error:'محاولات كثيرة، انتظر قليلًا'});if(!crypto.timingSafeEqual(Buffer.from(sha(str(q.body&&q.body.password,200))),Buffer.from(sha(PASS))))return r.status(403).json({error:'كلمة المرور خاطئة'});const e=Date.now()+6048e5;r.cookie('wa',e+'.'+sign(''+e),{httpOnly:true,sameSite:'lax',secure:q.secure,maxAge:6048e5});r.json({ok:1})});
app.get('/api/admin/stats',auth,(q,r)=>r.json(stats(Math.max(0,+q.query.days||0),q.get('host'))));
app.get('/api/admin/content',auth,(q,r)=>r.json({config:content().config}));
app.put('/api/admin/content',auth,express.json({limit:'1mb'}),(q,r)=>{if(!q.body||typeof q.body.config!=='object')return r.status(400).json({error:'bad'});content().config=q.body.config;save();r.json({ok:1})});
app.get('/api/admin/pages',auth,(q,r)=>r.json(pages()));
app.get('/api/admin/page',auth,(q,r)=>{const p=str(q.query.path,200),f=path.join(PUB,path.normalize(p),'index.html');if(!f.startsWith(PUB+path.sep)||!fs.existsSync(f))return r.status(404).json({error:'الصفحة غير موجودة'});const $=cheerio.load(fs.readFileSync(f,'utf8'));r.json({items:items($).map(($e,i)=>{const a=$e.attr(),t=$e.get(0).tagName;return{i,tag:t,o:fp($e),text:MEDIA.test(t)?'':$e.text().trim(),href:a.href||'',src:(t==='video'?a.poster:a.src)||''}}),pg:content().pages[p]||{}})});
app.put('/api/admin/page',auth,express.json({limit:'1mb'}),(q,r)=>{const b=q.body||{},p=str(b.path,200);if(!pages().includes(p))return r.status(400).json({error:'bad path'});content().pages[p]={items:b.items||{},extra:b.extra||{}};save();r.json({ok:1})});
const up=multer({storage:multer.diskStorage({destination:UP,filename:(q,f,cb)=>cb(null,Date.now().toString(36)+'-'+f.originalname.replace(/[^\w.\-]/g,'_').slice(-60))}),limits:{fileSize:500*1048576},fileFilter:(q,f,cb)=>cb(null,/\.(jpe?g|png|webp|gif|mp4|webm|apk)$/i.test(f.originalname))});
app.post('/api/admin/upload',auth,up.single('file'),(q,r)=>{if(!q.file)return r.status(400).json({error:'النوع غير مسموح (صور / فيديو / APK فقط)'});const o={url:'/uploads/'+q.file.filename};if(/\.apk$/i.test(q.file.filename))o.sha256=crypto.createHash('sha256').update(fs.readFileSync(q.file.path)).digest('hex');r.json(o)});
/* public */
app.use('/uploads',express.static(UP,{maxAge:'30d',setHeaders:(r,f)=>{r.set('Content-Security-Policy','sandbox');if(/\.apk$/i.test(f))r.set('Content-Disposition','attachment')}}));
app.use('/assets',express.static(path.join(PUB,'assets'),{maxAge:'365d',immutable:true}));
app.get(/^\/([^.]*)$/,(q,r,n)=>{const p=q.path,f=path.join(PUB,path.normalize(p),'index.html');if(!f.startsWith(PUB+path.sep)||!fs.existsSync(f))return n();if(!p.endsWith('/'))return r.redirect(301,p+'/');r.set('Cache-Control','no-cache').type('html').send(render(p,fs.readFileSync(f,'utf8')))});
app.use(express.static(PUB,{index:false,maxAge:'1d'}));
app.use((q,r)=>r.status(404).sendFile(path.join(PUB,'404.html')));
app.use((e,q,r,n)=>r.status(e.status||500).json({error:e.message}));
app.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('WHSTO site is up'));
