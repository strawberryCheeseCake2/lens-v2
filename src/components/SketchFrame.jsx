import { useEffect, useMemo } from 'react';
import p5Url from 'p5/lib/p5.min.js?url';

const P5_SRC = new URL(p5Url, window.location.href).href;

// Runs a global-mode p5 sketch in a sandboxed iframe and scales the canvas to fit,
// keeping CSS size consistent so p5's mouse coordinates stay correct.
// `bridge` is extra script that runs before p5 (the lens bridge uses it).
export function buildDoc(code, token, background, bridge = '') {
  const safe = code.replace(/<\/script/gi, '<\\/script');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${background};display:flex;align-items:center;justify-content:center}
canvas{display:block}
</style>
<script>
(function(){
  var token=${JSON.stringify(token)};
  function report(msg){ try{ parent.postMessage({__dorin:token,message:String(msg)},'*'); }catch(e){} }
  window.addEventListener('error',function(e){ report((e.message||'Error')+(e.lineno?' (line '+e.lineno+')':'')); });
  window.addEventListener('unhandledrejection',function(e){ report('Unhandled promise rejection: '+(e.reason&&e.reason.message||e.reason)); });
  function fit(){
    var c=document.querySelector('canvas');
    if(c && typeof window.width==='number' && window.width>0 && window.height>0){
      var s=Math.min(innerWidth/window.width, innerHeight/window.height);
      var w=Math.floor(window.width*s)+'px', h=Math.floor(window.height*s)+'px';
      if(c.style.width!==w) c.style.width=w;
      if(c.style.height!==h) c.style.height=h;
    }
    requestAnimationFrame(fit);
  }
  requestAnimationFrame(fit);
})();
</script>
${bridge ? `<script>${bridge.replace(/<\/script/gi, '<\\/script')}</script>` : ''}
<script src="${P5_SRC}" crossorigin="anonymous"></script>
</head><body>
<script>
${safe}
</script>
</body></html>`;
}

export default function SketchFrame({ code, onError, background = '#ffffff', className, title, runKey = 0 }) {
  const token = useMemo(() => Math.random().toString(36).slice(2), [code, runKey]);
  const doc = useMemo(() => (code ? buildDoc(code, token, background) : ''), [code, token, background]);

  useEffect(() => {
    if (!onError) return;
    const handler = (e) => {
      if (e.data && e.data.__dorin === token) onError(e.data.message);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [token, onError]);

  if (!code) return <div className={`sketch-empty ${className || ''}`}>no code</div>;
  return <iframe key={token} title={title || 'sketch'} className={className} sandbox="allow-scripts" srcDoc={doc} />;
}
