import { useEffect, useMemo, useRef } from 'react';
import { buildDoc } from './SketchFrame.jsx';

// Runs inside the iframe before p5: window.dorinLens, the contract described in prompts/lens_build.system.md.
function bridgeScript(token, overlay) {
  return `(function(){
  var token=${JSON.stringify(token)};
  function post(type,data){ try{ parent.postMessage({__dorinLens:token,type:type,data:data},'*'); }catch(e){} }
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
  window.dorinLens=lens;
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
  window.addEventListener('message',function(e){
    var m=e.data; if(!m||m.__dorinLensIn!==token) return;
    if(m.type==='tool' && lens.tool!==m.value){ lens.tool=m.value; window.dispatchEvent(new Event('dorinlens:tool')); redrawIfStill(); }
    if(m.type==='overlay' && lens.overlay!==!!m.value){ lens.overlay=!!m.value; window.dispatchEvent(new Event('dorinlens:overlay')); redrawIfStill(); }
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
export default function LensFrame({ code, overlay, tool, onTools, onFocus, onError, captureRef, savedState, onState, className }) {
  const frame = useRef(null);
  const token = useMemo(() => Math.random().toString(36).slice(2), [code]);
  const initial = useRef({ overlay });
  const doc = useMemo(() => buildDoc(code, token, '#f4f3ef', bridgeScript(token, initial.current.overlay)), [code, token]);
  const pending = useRef(null);
  const handlers = useRef({});
  handlers.current = { onTools, onFocus, onError, onState, savedState };

  const send = (type, value) => frame.current?.contentWindow?.postMessage({ __dorinLensIn: token, type, value }, '*');

  useEffect(() => {
    const onMessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.__dorin === token) handlers.current.onError?.(m.message);
      if (m.__dorinLens !== token) return;
      if (m.type === 'tools') handlers.current.onTools?.(m.data.tools, m.data.tool);
      if (m.type === 'focus') handlers.current.onFocus?.(m.data.ids);
      if (m.type === 'autosave') handlers.current.onState?.(m.data, code);
      if (m.type === 'state' && pending.current?.id === m.data.id) pending.current.finish(m.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [token]);

  useEffect(() => send('overlay', overlay), [overlay, token]);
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
        if (tool) send('tool', tool);
      }}
    />
  );
}
