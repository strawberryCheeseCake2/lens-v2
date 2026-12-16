import { useEffect, useMemo, useRef } from 'react';
import { buildDoc, useFrameSnap } from './SketchFrame.jsx';

// Runs inside the iframe before p5: window.lensV3, the contract described in prompts/lens_build.system.md.
function bridgeScript(token, overlay) {
  return `(function(){
  var token=${JSON.stringify(token)};
  function post(type,data){ try{ parent.postMessage({__lensV3Lens:token,type:type,data:data},'*'); }catch(e){} }
  function redrawIfStill(){ try{ if(typeof isLooping==='function' && window._renderer && !isLooping()) redraw(); }catch(e){} }
  var lens={
    overlay:${overlay ? 'true' : 'false'}, tool:null, tools:[], capture:null,
    setTools:function(list){
      lens.tools=(Array.isArray(list)?list:[]).map(function(t){ return {
        id:String(t&&t.id), name:String((t&&(t.name||t.id))||''), hint:String((t&&t.hint)||''),
        node_ids:Array.isArray(t&&t.node_ids)?t.node_ids.map(String):[] }; });
      if(!lens.tools.some(function(t){return t.id===lens.tool;})) lens.tool=lens.tools.length?lens.tools[0].id:null;
      post('tools',{tools:lens.tools,tool:lens.tool});
    },
    focus:function(ids){ post('focus',{ids:Array.isArray(ids)?ids.map(String):[]}); }
  };
  window.lensV3=lens;
  // Programs restored from history can still use the previous bridge name and events.
  window.lensV2=lens;
  function notifyChange(name){
    window.dispatchEvent(new Event('lensv3:'+name));
    window.dispatchEvent(new Event('lensv2:'+name));
    redrawIfStill();
  }
  // What the artist sets is reported as it changes (autosave), but only after the app's restore, so the program's
  // starting values never overwrite a saved state. restore waits for setup() to assign lens.restore.
  var last=null, saving=false;
  function autosave(){
    if(!saving || typeof lens.capture!=='function') return;
    try{ var s=lens.capture(); var t=s===undefined?null:JSON.stringify(s); if(t!==last){ last=t; post('autosave',t); } }catch(e){}
  }
  function restore(text){
    var tries=0;
    (function attempt(){
      if(text && typeof lens.restore!=='function' && tries++<50) return setTimeout(attempt,100);
      if(text && typeof lens.restore==='function'){ try{ lens.restore(JSON.parse(text)); redrawIfStill(); }catch(e){} }
      // Only changes from here on are reported: a program without restore keeps the saved state until the artist changes something.
      if(!saving){ try{ var s0=typeof lens.capture==='function'?lens.capture():undefined; last=s0===undefined?null:JSON.stringify(s0); }catch(e){} saving=true; setInterval(autosave,700); }
    })();
  }
  // Play / pause for animated programs. "Animated" means the canvas changes while nobody touches it; the app's button
  // calls noLoop()/loop(). While paused, input still draws one frame so the tools keep working.
  var paused=false, animated=false, lastInput=0, lastSig=null, sigInput=0;
  function reportAnim(){ post('anim',{animated:animated,playing:!paused}); }
  // A pause asked before the program is seen to move waits for that (a still program never shows the button).
  var wantPause=false;
  function setPlaying(on){
    wantPause=!on;
    if(!on && !animated){ reportAnim(); return; }
    paused=!on;
    try{ if(window._renderer && typeof draw==='function'){ if(on){ if(!isLooping()) loop(); } else if(isLooping()) noLoop(); } }catch(e){}
    reportAnim();
  }
  function signature(){
    var c=document.querySelector('canvas'); if(!c) return null;
    try{ var t=document.createElement('canvas'); t.width=t.height=12; var g=t.getContext('2d'); g.drawImage(c,0,0,12,12);
      return Array.prototype.join.call(g.getImageData(0,0,12,12).data,','); }catch(e){ return null; }
  }
  ['pointerdown','pointermove','pointerup','wheel','keydown','keyup'].forEach(function(ev){
    window.addEventListener(ev,function(){ lastInput=Date.now(); if(paused){ setTimeout(function(){ try{ if(window._renderer && !isLooping()) redraw(); }catch(e){} },0); } },true);
  });
  setInterval(function(){
    if(!window._renderer || typeof draw!=='function') return;
    if(paused){ try{ if(isLooping()) noLoop(); }catch(e){} return; }
    if(animated) return;
    var looping=false; try{ looping=isLooping(); }catch(e){}
    if(!looping){ lastSig=null; return; }
    var sig=signature(), quiet=Date.now()-lastInput>500 && sigInput===lastInput;
    if(sig && lastSig && sig!==lastSig && quiet){ animated=true; if(wantPause) setPlaying(false); else reportAnim(); }
    lastSig=sig; sigInput=lastInput;
  },400);
  window.addEventListener('message',function(e){
    var m=e.data; if(!m||m.__lensV3LensIn!==token) return;
    if(m.type==='play') setPlaying(!!m.value);
    if(m.type==='tool' && lens.tool!==m.value){ lens.tool=m.value; notifyChange('tool'); }
    if(m.type==='overlay' && lens.overlay!==!!m.value){ lens.overlay=!!m.value; notifyChange('overlay'); }
    if(m.type==='restore') restore(m.value);
    if(m.type==='capture'){
      var reply;
      try{ var s=typeof lens.capture==='function'?lens.capture():undefined; reply={id:m.value,state:s===undefined?null:JSON.stringify(s)}; }
      catch(err){ reply={id:m.value,error:String((err&&err.message)||err)}; }
      post('state',reply);
    }
  });
})();`;
}

// A lens program in a sandboxed iframe. The app owns the tool buttons and the lens-layer toggle;
// the program reports its tools, what it is pointing at (node ids) and, on request, its captured state.
// savedState: capture() JSON text to restore when the program runs (null: its starting values); onState(text): the state as it changes.
// playing: false pauses an animated program; onAnim(animated, playing): whether it moves on its own, reported once seen.
// onSize / snapRef: as for SketchFrame (the artist can annotate the lens).
export default function LensFrame({ code, overlay, tool, playing = true, onAnim, onTools, onFocus, onError, captureRef, savedState, onState, onSize, snapRef, className }) {
  const frame = useRef(null);
  const token = useMemo(() => Math.random().toString(36).slice(2), [code]);
  const initial = useRef({ overlay });
  const doc = useMemo(() => buildDoc(code, token, '#f4f3ef', bridgeScript(token, initial.current.overlay)), [code, token]);
  const pending = useRef(null);
  const handlers = useRef({});
  handlers.current = { onTools, onFocus, onError, onState, onAnim, savedState };
  useFrameSnap(token, frame, onSize, snapRef);

  const send = (type, value) => frame.current?.contentWindow?.postMessage({ __lensV3LensIn: token, type, value }, '*');

  useEffect(() => {
    const onMessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.__lensV3 === token) handlers.current.onError?.(m.message);
      if (m.__lensV3Lens !== token) return;
      if (m.type === 'tools') handlers.current.onTools?.(m.data.tools, m.data.tool);
      if (m.type === 'focus') handlers.current.onFocus?.(m.data.ids);
      if (m.type === 'anim') handlers.current.onAnim?.(m.data.animated, m.data.playing);
      if (m.type === 'autosave') handlers.current.onState?.(m.data, code);
      if (m.type === 'state' && pending.current?.id === m.data.id) pending.current.finish(m.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [token]);

  useEffect(() => send('overlay', overlay), [overlay, token]);
  useEffect(() => send('play', playing), [playing, token]);
  useEffect(() => handlers.current.onAnim?.(false, playing), [token]);
  useEffect(() => {
    if (tool) send('tool', tool);
  }, [tool, token]);

  // Asks the running program for what the artist set with its tools.
  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = () =>
      new Promise((resolve) => {
        pending.current?.finish({ error: 'replaced by a newer capture' });
        const id = Math.random().toString(36).slice(2);
        const timer = setTimeout(() => finish({ error: 'the lens did not respond in 5 s' }), 5000);
        function finish(result) {
          clearTimeout(timer);
          if (pending.current?.id === id) pending.current = null;
          resolve(result);
        }
        pending.current = { id, finish };
        send('capture', id);
      });
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, token]);

  return (
    <iframe
      key={token}
      ref={frame}
      title="lens"
      className={className}
      sandbox="allow-scripts"
      srcDoc={doc}
      onLoad={() => {
        send('restore', handlers.current.savedState ?? null);
        send('overlay', overlay);
        if (!playing) send('play', false);
        if (tool) send('tool', tool);
      }}
    />
  );
}
