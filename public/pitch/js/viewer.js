(function(){
var secs=[].slice.call(document.querySelectorAll('#stage>section')),N=secs.length,cur=0;
var stage=document.getElementById('stage'),vp=document.getElementById('viewport'),count=document.getElementById('count');
function fit(){var s=Math.min(vp.clientWidth/1920,vp.clientHeight/1080);stage.style.setProperty('--s',s);}
function show(i,push){
  cur=Math.max(0,Math.min(N-1,i));
  secs.forEach(function(s,k){s.classList.toggle('on',k===cur);});
  count.textContent=(cur+1)+' / '+N;
  if(push!==false){try{history.replaceState(null,'','#'+(cur+1));}catch(e){}}
}
function fromHash(){var n=parseInt((location.hash||'').slice(1),10);return n>=1&&n<=N?n-1:0;}
document.getElementById('prev').onclick=function(){show(cur-1)};
document.getElementById('next').onclick=function(){show(cur+1)};
document.getElementById('fs').onclick=function(){
  if(document.fullscreenElement)document.exitFullscreen();
  else{var e=document.documentElement;(e.requestFullscreen||e.webkitRequestFullscreen||function(){}).call(e);}
};
document.addEventListener('keydown',function(e){
  var k=e.key;
  if(k==='ArrowRight'||k==='PageDown'||k===' '){e.preventDefault();show(cur+1)}
  else if(k==='ArrowLeft'||k==='PageUp'){e.preventDefault();show(cur-1)}
  else if(k==='Home')show(0);else if(k==='End')show(N-1);
  else if(k==='f'||k==='F')document.getElementById('fs').click();
});
var x0=null,y0=0;
vp.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;y0=e.touches[0].clientY},{passive:true});
vp.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;x0=null;
  if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))show(cur+(dx<0?1:-1));},{passive:true});
window.addEventListener('resize',fit);window.addEventListener('hashchange',function(){show(fromHash(),false)});
fit();show(fromHash(),false);
})();
