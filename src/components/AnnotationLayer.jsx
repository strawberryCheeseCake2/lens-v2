import { useEffect, useRef, useState } from 'react';
import { drawMarks, fitRect } from '../annotate.js';

// A transparent layer over the artwork stage. It lines up with the sketch canvas (same fit as the iframe),
// so marks are stored in sketch pixels. With `active` off it only shows the marks and lets the artwork get the mouse.
export default function AnnotationLayer({ size, marks, onChange, active, mode, color }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const [dims, setDims] = useState({ W: 0, H: 0 });
  const [drawing, setDrawing] = useState(null);
  const [draft, setDraft] = useState(null); // text note being typed: { x, y, text } in sketch px

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDims({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rect = size && dims.W ? fitRect(dims.W, dims.H, size[0], size[1]) : null;

  useEffect(() => {
    const c = canvas.current;
    if (!c || !rect) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(dims.W * dpr);
    c.height = Math.round(dims.H * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dims.W, dims.H);
    ctx.translate(rect.x, rect.y);
    ctx.scale(rect.s, rect.s);
    drawMarks(ctx, drawing ? [...marks, drawing] : marks);
  }, [marks, drawing, dims, size]);

  useEffect(() => {
    if (!active) setDraft(null);
  }, [active]);

  const toSketch = (e) => {
    const b = box.current.getBoundingClientRect();
    return [(e.clientX - b.left - rect.x) / rect.s, (e.clientY - b.top - rect.y) / rect.s];
  };

  const commitDraft = () => {
    if (draft?.text.trim()) onChange([...marks, { kind: 'text', color, size: 15 / rect.s, x: draft.x, y: draft.y, text: draft.text.trim() }]);
    setDraft(null);
  };

  const onPointerDown = (e) => {
    if (!active || !rect || e.button !== 0) return;
    const p = toSketch(e);
    if (mode === 'text') {
      // Keep the click's default focus change from blurring (and so closing) the note input that opens now.
      e.preventDefault();
      if (draft) commitDraft();
      else setDraft({ x: p[0], y: p[1], text: '' });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawing({ kind: 'pen', color, w: 3 / rect.s, points: [p] });
  };
  const onPointerMove = (e) => {
    if (!drawing || !rect) return;
    const p = toSketch(e);
    // Pointer moves can arrive faster than renders: extend the latest stroke, not the one this render saw.
    setDrawing((d) => {
      if (!d) return d;
      const last = d.points[d.points.length - 1];
      return Math.hypot(p[0] - last[0], p[1] - last[1]) * rect.s < 2 ? d : { ...d, points: [...d.points, p] };
    });
  };
  const onPointerUp = () => {
    if (!drawing) return;
    onChange([...marks, { ...drawing, points: drawing.points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) }]);
    setDrawing(null);
  };

  return (
    <div
      ref={box}
      className={`annot-layer ${active && rect ? 'on' : ''} ${mode === 'text' ? 'text' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas ref={canvas} style={{ width: dims.W, height: dims.H }} />
      {draft && rect && (
        <input
          autoFocus
          className="annot-input"
          style={{ left: rect.x + draft.x * rect.s, top: rect.y + draft.y * rect.s, color }}
          value={draft.text}
          placeholder="note…"
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitDraft();
            if (e.key === 'Escape') setDraft(null);
          }}
          onBlur={commitDraft}
        />
      )}
    </div>
  );
}
