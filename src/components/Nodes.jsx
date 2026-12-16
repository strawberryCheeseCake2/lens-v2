import { memo, useCallback, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import SketchFrame from './SketchFrame.jsx';

export function Thumb({ code, busy }) {
  const [error, setError] = useState(null);
  const onError = useCallback((m) => setError((prev) => prev || m), []);
  return (
    <div className="node-thumb">
      <SketchFrame key={code} code={code} onError={onError} className="thumb-frame" title="thumbnail" />
      {busy && <div className="thumb-busy">drawing…</div>}
      {error && !busy && (
        <div className="thumb-error" title={error}>
          !
        </div>
      )}
    </div>
  );
}

function Badges({ alts }) {
  return (
    <>
      {alts > 0 && (
        <span className="alt-badge" title={`${alts} alternative(s) can replace this`}>
          ⇄ {alts}
        </span>
      )}
    </>
  );
}

// Temporary warning from "Check conflicts": pulsing outline + badge listing the issues.
function Warn({ warn }) {
  if (!warn) return null;
  const worst = warn.some((w) => w.severity === 'contradiction') ? 'contradiction' : 'tension';
  return (
    <div className={`warn-pop sev-${worst}`} title={warn.map((w) => `${w.severity}: ${w.title}`).join('\n')}>
      ⚠ {warn.length > 1 ? `${warn.length} issues` : warn[0].title}
    </div>
  );
}

const warnClass = (warn) => (warn ? (warn.some((w) => w.severity === 'contradiction') ? 'warn warn-contradiction' : 'warn warn-tension') : '');

export const EntityNode = memo(function EntityNode({ data, selected }) {
  const { item, busy, alts, warn, flashKey, lens } = data;
  return (
    <div key={warn ? flashKey : 'n'} className={`node entity ${selected ? 'selected' : ''} ${warnClass(warn)} ${lens ? `lens-${lens}` : ''}`}>
      <Warn warn={warn} />
      <Handle id="member" type="target" position={Position.Right} style={{ top: '60%' }} />
      <Handle id="behavior" type="target" position={Position.Right} style={{ top: '40%' }} />
      <div className="node-kind">
        {item.kind === 'collection' ? 'collection' : 'entity'}
        <Badges alts={alts} />
      </div>
      <Thumb code={item.thumbnail_code} busy={busy} />
      <div className="node-name">{item.name || item.id}</div>
      {item.kind === 'collection' && <div className="node-sub">{item.members.length} member {item.members.length === 1 ? 'type' : 'types'}</div>}
      <Handle type="source" position={Position.Left} />
    </div>
  );
});

export const BehaviorNode = memo(function BehaviorNode({ data, selected }) {
  const { item, busy, alts, warn, flashKey, lens } = data;
  return (
    <div key={warn ? flashKey : 'n'} className={`node behavior ${selected ? 'selected' : ''} ${warnClass(warn)} ${lens ? `lens-${lens}` : ''}`}>
      <Warn warn={warn} />
      <div className="node-kind">
        behavior
        <Badges alts={alts} />
      </div>
      <Thumb code={item.thumbnail_code} busy={busy} />
      <div className="node-name">{item.name || item.id}</div>
      <div className="tags">
        {item.tags.map((t) => (
          <span key={t} className={`tag tag-${t}`}>
            {t}
          </span>
        ))}
      </div>
      <Handle type="source" position={Position.Left} />
    </div>
  );
});

// A node a lens card would add: shown faintly until the lens is applied.
export const GhostNode = memo(function GhostNode({ data }) {
  const { item, lens } = data;
  return (
    <div className={`node ghost ${item.type} ${lens === 'on' ? 'ghost-on' : ''}`} title="Proposed by this lens; added only if you apply it">
      {item.type === 'entity' && (
        <>
          <Handle id="member" type="target" position={Position.Right} style={{ top: '60%' }} isConnectable={false} />
          <Handle id="behavior" type="target" position={Position.Right} style={{ top: '40%' }} isConnectable={false} />
        </>
      )}
      <div className="node-kind">+ new {item.type}</div>
      <div className="node-name">{item.name}</div>
      {item.summary && <div className="node-sub">{item.summary}</div>}
      <Handle type="source" position={Position.Left} isConnectable={false} />
    </div>
  );
});

export const nodeTypes = { entity: EntityNode, behavior: BehaviorNode, ghost: GhostNode };
