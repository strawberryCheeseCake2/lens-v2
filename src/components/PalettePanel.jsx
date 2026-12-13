import { Thumb } from './Nodes.jsx';
import { presetHas, findMaterial, canApply } from '../structure.js';

function Card({ plan, item, type, preset, selected, busy, onSelect, onAdd }) {
  const used = presetHas(preset, item.id);
  const alts = plan.palette.alternatives.filter((a) => a.replaces.includes(item.id)).length;
  return (
    <div
      className={`pal-card ${type} ${used ? 'used' : ''} ${selected ? 'selected' : ''}`}
      draggable={!used}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/dorin-material', item.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={() => onSelect(item.id)}
      title={used ? 'In this preset' : 'Drag onto the graph, or press +, to add it to this preset'}
    >
      <div className="pal-thumb">
        <Thumb code={item.thumbnail_code} busy={busy} />
      </div>
      <div className="pal-text">
        <div className="pal-name">{item.name || item.id}</div>
        <div className="pal-meta">
          {used ? <span className="pal-used">in preset</span> : <span className="muted">not used</span>}
          {item.forked_from && <span className="muted" title={`Forked from ${findMaterial(plan, item.forked_from)?.item.name || item.forked_from}`}>⑂ fork</span>}
          {alts > 0 && <span className="alt-badge">⇄ {alts}</span>}
        </div>
      </div>
      {!used && (
        <button
          className="pal-add"
          onClick={(e) => {
            e.stopPropagation();
            onAdd(item.id);
          }}
        >
          +
        </button>
      )}
    </div>
  );
}

export function AltSummary({ plan, alt }) {
  const name = (id) => findMaterial(plan, id)?.item.name || id;
  return (
    <span className="alt-summary">
      {alt.replaces.length ? alt.replaces.map(name).join(' + ') : <em>add</em>}
      <span className="arrow"> → </span>
      {alt.with.length ? alt.with.map(name).join(' + ') : <em>nothing</em>}
    </span>
  );
}

export default function PalettePanel({ plan, preset, selectedId, busyIds, onSelect, onAdd, onNew, onApplyAlt, onNewAlt }) {
  const section = (label, list, type) => (
    <div className="pal-section">
      <div className="pal-head">
        <span>{label}</span>
        <button className="pal-new" onClick={() => onNew(type)} title={`New ${type}`}>
          + new
        </button>
      </div>
      {list.map((item) => (
        <Card
          key={item.id}
          plan={plan}
          item={item}
          type={type}
          preset={preset}
          selected={selectedId === item.id}
          busy={busyIds.has(item.id)}
          onSelect={onSelect}
          onAdd={onAdd}
        />
      ))}
      {!list.length && <div className="muted small">empty</div>}
    </div>
  );
  return (
    <div className="palette">
      <div className="pal-title">Palette</div>
      {section('Entities', plan.palette.entities, 'entity')}
      {section('Behaviors', plan.palette.behaviors, 'behavior')}
      <div className="pal-section">
        <div className="pal-head">
          <span>Alternatives</span>
          <button className="pal-new" onClick={onNewAlt}>
            + new
          </button>
        </div>
        {plan.palette.alternatives.map((alt) => (
          <div key={alt.id} className={`alt-card ${selectedId === alt.id ? 'selected' : ''}`} onClick={() => onSelect(alt.id)} title={alt.description}>
            <AltSummary plan={plan} alt={alt} />
            {canApply(preset, alt) && (
              <button
                className="alt-apply"
                onClick={(e) => {
                  e.stopPropagation();
                  onApplyAlt(alt.id);
                }}
              >
                Apply
              </button>
            )}
          </div>
        ))}
        {!plan.palette.alternatives.length && <div className="muted small">none</div>}
      </div>
    </div>
  );
}
