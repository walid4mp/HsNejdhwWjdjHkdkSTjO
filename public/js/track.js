(function(){var L=localStorage,S=sessionStorage;
function id(st,k){try{var v=st.getItem(k);if(!v){v=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now().toString(36);st.setItem(k,v)}return v}catch(e){return'x'}}
var v=id(L,'wv'),s=id(S,'ws'),k=Math.random().toString(36).slice(2,8),p=location.pathname;
try{document.cookie='wv='+v+';path=/;max-age=31536000;samesite=lax'}catch(e){}
function send(o){o.v=v;o.s=s;o.k=k;o.p=p;var b=JSON.stringify(o);try{if(navigator.sendBeacon&&navigator.sendBeacon('/api/t',new Blob([b],{type:'text/plain'})))return}catch(e){}try{fetch('/api/t',{method:'POST',body:b,keepalive:true,headers:{'Content-Type':'text/plain'}})}catch(e){}}
send({t:'pv',r:document.referrer});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a,button');if(!a)return;var h=a.getAttribute('href')||'';if(/^(https?:|mailto:|tel:|\/dl\/)/.test(h)||a.getAttribute('data-store'))send({t:'clk',h:h.slice(0,150),n:(a.textContent||'').trim().slice(0,40)})},true);
function vid(el){var sec=0,last=0,tm=0;function src(){return(el.currentSrc||(el.querySelector('source')||{}).src||'').replace(location.origin,'')}
function hb(){if(sec>=1)send({t:'vid',x:src(),c:Math.round(sec),d:Math.round(el.duration||0)})}
el.addEventListener('timeupdate',function(){var c=el.currentTime;if(!el.paused&&c>last&&c-last<2)sec+=c-last;last=c});
el.addEventListener('seeked',function(){last=el.currentTime});
el.addEventListener('play',function(){tm=tm||setInterval(hb,10000)});
el.addEventListener('pause',hb);el.addEventListener('ended',hb);addEventListener('pagehide',hb)}
function init(){var l=document.querySelectorAll('video');for(var i=0;i<l.length;i++)if(!l[i].__w){l[i].__w=1;vid(l[i])}}
init();if(window.MutationObserver)new MutationObserver(init).observe(document.documentElement,{childList:true,subtree:true})})();
