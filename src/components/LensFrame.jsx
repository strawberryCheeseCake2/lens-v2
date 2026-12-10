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
  window.addEventListener('message',function(e){
    var m=e.data; if(!m||m.__dorinLensIn!==token) return;
    if(m.type==='tool' && lens.tool!==m.value){ lens.tool=m.value; window.dispatchEvent(new Event('dorinlens:tool')); redrawIfStill(); }
    if(m.type==='overlay' && lens.overlay!==!!m.value){ lens.overlay=!!m.value; window.dispatchEvent(new Event('dorinlens:overlay')); redrawIfStill(); }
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
export default function LensFrame({ code, overlay, tool, onTools, onFocus, onError, captureRef, className }) {
  const frame = useRef(null);
  const token = useMemo(() => Math.random().toString(36).slice(2), [code]);
  const initial = useRef({ overlay });
  const doc = useMemo(() => buildDoc(code, token, '#f4f3ef', bridgeScript(token, initial.current.overlay)), [code, token]);
  const pending = useRef(null);
  const handlers = useRef({});
  handlers.current = { onTools, onFocus, onError };

  const send = (type, value) => frame.current?.contentWindow?.postMessage({ __dorinLensIn: token, type, value }, '*');

  useEffect(() => {
    const onMessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.__dorin === token) handlers.current.onError?.(m.message);
      if (m.__dorinLens !== token) return;
      if (m.type === 'tools') handlers.current.onTools?.(m.data.tools, m.data.tool);
      if (m.type === 'focus') handlers.current.onFocus?.(m.data.ids);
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
        send('overlay', overlay);
        if (tool) send('tool', tool);
      }}
    />
  );
}
