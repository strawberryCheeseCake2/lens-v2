import { useEffect, useState } from 'react';
import { TAGS, findMaterial, presetHas, presetEntry, alternativesOf, canApply } from '../structure.js';
import SketchFrame from './SketchFrame.jsx';
import { lensesOf } from '../lens.js';
import { AltSummary } from './PalettePanel.jsx';

function Field({ label, children, note }) {
  return (
    <label className="field">
      <span>
        {label}
        {note}
      </span>
      {children}
    </label>
  );
}

function IdChecklist({ options, value, onChange, empty = 'none' }) {
  if (!options.length) return <div className="muted small">{empty}</div>;
  return (
    <div className="checklist">
      {options.map((e) => (
        <label key={e.id} className="check">
          <input
            type="checkbox"
            checked={value.includes(e.id)}
            onChange={(ev) => onChange(ev.target.checked ? [...value, e.id] : value.filter((x) => x !== e.id))}
          />
          {e.type && <span className={`dot-${e.type}`} />}
          {e.name || e.id}
        </label>
      ))}
    </div>
  );
}

function ThumbEditor({ item, busy, onApply, onRedraw, note }) {
  const [draft, setDraft] = useState(item.thumbnail_code);
  const [runKey, setRunKey] = useState(0);
  useEffect(() => setDraft(item.thumbnail_code), [item.id, item.thumbnail_code]);
  const dirty = draft !== item.thumbnail_code;
  return (
    <div className="section">
      <div className="thumb-large">
        <SketchFrame code={item.thumbnail_code} runKey={runKey} className="thumb-frame-large" title="thumbnail preview" />
      </div>
      <div className="row">
        <button onClick={onRedraw} disabled={busy}>
          {busy ? 'Drawing…' : 'Redraw with AI'}
        </button>
        <button onClick={() => setRunKey((k) => k + 1)}>Restart</button>
      </div>
      <Field label="Thumbnail code" note={note}>
        <textarea className="code" rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />
      </Field>
      {dirty && (
        <div className="row">
          <button className="primary" onClick={() => onApply(draft)}>
            Apply code
          </button>
          <button onClick={() => setDraft(item.thumbnail_code)}>Revert</button>
        </div>
      )}
    </div>
  );
}

function Overview({ plan, preset, onChangeMeta, onChangePreset, onDuplicatePreset, onDeletePreset }) {
  return (
    <div className="inspector">
      <h3>Artwork</h3>
      <Field label="Title">
        <input value={plan.title} onChange={(e) => onChangeMeta({ title: e.target.value })} />
      </Field>
      <Field label="Concept">
        <textarea rows={4} value={plan.concept} onChange={(e) => onChangeMeta({ concept: e.target.value })} />
      </Field>
      {preset && (
        <div className="section">
          <h3>Preset</h3>
          <Field label="Name">
            <input value={preset.name} onChange={(e) => onChangePreset({ name: e.target.value })} />
          </Field>
          <Field label="Concept">
            <textarea rows={4} value={preset.concept} onChange={(e) => onChangePreset({ concept: e.target.value })} />
          </Field>
          <div className="row">
            <button onClick={onDuplicatePreset}>Duplicate preset</button>
            <button className="danger" onClick={onDeletePreset} disabled={plan.presets.length < 2}>
              Delete preset
            </button>
          </div>
        </div>
      )}
      <p className="muted small">
        Click a node or a palette card to edit it. Drag a palette card onto the graph to add it to this preset. Drag from a behavior's
        right handle to an entity to make it a target; drag from an entity to another entity to make it a member of that collection.
        Select a node or edge and press Delete to remove it from this preset (the material stays in the palette). An alternative's Apply
        takes its “replaces” materials out of this preset and puts its “with” materials in, carrying links over.
      </p>
    </div>
  );
}

function AlternativeInspector({ plan, preset, alt, onChangeAlternative, onApplyAlt, onDeleteAlternative, onSelect }) {
  const all = [
    ...plan.palette.entities.map((e) => ({ ...e, type: 'entity' })),
    ...plan.palette.behaviors.map((b) => ({ ...b, type: 'behavior' })),
  ];
  const set = (patch) => onChangeAlternative(alt.id, patch);
  const nameOf = (id) => findMaterial(plan, id)?.item.name || id;
  return (
    <div className="inspector">
      <div className="inspector-head">
        <h3>
          <span className="badge badge-alt">alternative</span> {alt.id}
        </h3>
        <button onClick={() => onSelect(null)}>Close</button>
      </div>
      <div className="alt-big">
        <AltSummary plan={plan} alt={alt} />
      </div>
      <div className="row">
        <button className="primary" disabled={!canApply(preset, alt)} onClick={() => onApplyAlt(alt.id)}>
          Apply to “{preset?.name}”
        </button>
      </div>
      <Field label="Description">
        <textarea rows={4} value={alt.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field label="Replaces (empty = an addition)">
        <IdChecklist options={all} value={alt.replaces} onChange={(replaces) => set({ replaces })} />
      </Field>
      <Field label="With">
        <IdChecklist options={all} value={alt.with} onChange={(w) => set({ with: w })} />
      </Field>
      <Field label="Links made on apply (empty = carry over the replaced materials' links)">
        {!alt.links.length && <div className="muted small">none</div>}
        {alt.links.map((l, i) => (
          <div key={i} className="alt-row small">
            <span>
              {nameOf(l.from)} <span className="muted">{l.kind === 'target' ? 'acts on' : 'is a member of'}</span> {nameOf(l.to)}
            </span>
            <button type="button" onClick={() => set({ links: alt.links.filter((_, j) => j !== i) })}>
              ×
            </button>
          </div>
        ))}
      </Field>
      <div className="row">
        <button className="danger" onClick={() => onDeleteAlternative(alt.id)}>
          Delete alternative
        </button>
      </div>
    </div>
  );
}

export default function Inspector(props) {
  const { plan, preset, resolved, selectedId, busyIds, onSelect } = props;
  const [scope, setScope] = useState('palette');
  useEffect(() => setScope('palette'), [selectedId, preset?.id]);

  const alt = plan.palette.alternatives.find((a) => a.id === selectedId);
  if (alt) return <AlternativeInspector {...props} alt={alt} />;
  const found = selectedId ? findMaterial(plan, selectedId) : null;
  if (!found) return <Overview {...props} />;

  const { item, type } = found;
  const isEntity = type === 'entity';
  const inPreset = presetHas(preset, item.id);
  const entry = presetEntry(preset, item.id);
  const override = entry?.override || {};
  const linked = isEntity ? resolved.entities.find((e) => e.id === item.id) : resolved.behaviors.find((b) => b.id === item.id);
  const alts = alternativesOf(plan, item.id);

  // Content scope: the palette default (shared by every preset), or this preset's version.
  const local = scope === 'preset' && inPreset;
  const shown = local ? { ...item, ...override } : item;
  const set = (patch) => (local ? props.onOverride(item.id, patch) : props.onChangeMaterial(item.id, patch));
  const note = (key) => {
    if (!(key in override)) return null;
    return local ? (
      <span className="ovr-note">
        {' '}
        · changed here{' '}
        <button type="button" className="link" onClick={() => props.onOverride(item.id, { [key]: undefined })}>
          reset
        </button>
      </span>
    ) : (
      <span className="ovr-note"> · “{preset.name}” uses its own</span>
    );
  };

  return (
    <div className="inspector">
      <div className="inspector-head">
        <h3>
          <span className={`badge badge-${type}`}>{type}</span> {item.id}
        </h3>
        <button onClick={() => onSelect(null)}>Close</button>
      </div>

      {/* ---- this preset ---- */}
      <div className="section preset-box">
        <div className="row spread">
          <strong>In “{preset?.name}”</strong>
          {inPreset ? (
            <button onClick={() => props.onRemoveFromPreset(item.id)}>Remove from preset</button>
          ) : (
            <button className="primary" onClick={() => props.onAddToPreset(item.id)}>
              Add to preset
            </button>
          )}
        </div>
        {inPreset && isEntity && linked.kind === 'collection' && (
          <Field label="Members (this preset)">
            <IdChecklist
              options={resolved.entities.filter((e) => e.id !== item.id)}
              value={linked.members}
              onChange={(members) => props.onChangeLinks(item.id, { members })}
              empty="no other entities in this preset"
            />
          </Field>
        )}
        {inPreset && !isEntity && (
          <Field label="Targets (this preset)">
            <IdChecklist
              options={resolved.entities}
              value={linked.targets}
              onChange={(targets) => props.onChangeLinks(item.id, { targets })}
              empty="no entities in this preset"
            />
          </Field>
        )}
        {!inPreset && <div className="muted small">Not used in this preset.</div>}
      </div>

      {/* ---- alternatives ---- */}
      <div className="section">
        <div className="row spread">
          <strong>Alternatives</strong>
          <button className="pal-new" onClick={props.onNewAlt}>
            + new from this
          </button>
        </div>
        {!alts.length && <div className="muted small">none</div>}
        {alts.map((a) => (
          <div key={a.id} className="alt-row">
            <button className="link" onClick={() => onSelect(a.id)} title={a.description}>
              <AltSummary plan={plan} alt={a} />
            </button>
            {canApply(preset, a) && <button onClick={() => props.onApplyAlt(a.id)}>Apply</button>}
          </div>
        ))}
      </div>

      {/* ---- content ---- */}
      <div className="section">
        <div className="scope">
          <button className={!local ? 'on' : ''} onClick={() => setScope('palette')}>
            Palette default
          </button>
          <button className={local ? 'on' : ''} disabled={!inPreset} onClick={() => setScope('preset')} title={inPreset ? '' : 'Not in this preset'}>
            Only in “{preset?.name}”
          </button>
        </div>
        <div className="muted small">
          {local ? 'Edits here apply to this preset only; the palette default stays.' : 'Edits here change the default, used by every preset that does not change the field itself.'}
        </div>
        <Field label="Name" note={note('name')}>
          <input value={shown.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        {isEntity ? (
          <>
            <Field label="Kind" note={note('kind')}>
              <select value={shown.kind} onChange={(e) => props.onSetKind(item.id, e.target.value, local ? 'preset' : 'palette')}>
                <option value="primitive">primitive</option>
                <option value="collection">collection</option>
              </select>
            </Field>
            <Field label="Description" note={note('description')}>
              <textarea rows={4} value={shown.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <Field label="Appearance" note={note('appearance')}>
              <textarea rows={5} value={shown.appearance} onChange={(e) => set({ appearance: e.target.value })} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Tags" note={note('tags')}>
              <div className="tags">
                {TAGS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`tag tag-${t} ${shown.tags.includes(t) ? 'on' : 'off'}`}
                    onClick={() => set({ tags: shown.tags.includes(t) ? shown.tags.filter((x) => x !== t) : [...shown.tags, t] })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Description" note={note('description')}>
              <textarea rows={4} value={shown.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <Field label="Mechanism" note={note('mechanism')}>
              <textarea rows={6} value={shown.mechanism} onChange={(e) => set({ mechanism: e.target.value })} />
            </Field>
          </>
        )}
      </div>

      {lensesOf(item).length ? (
        <div className="section">
          <Field label={`Lenses (saved with this fork) · ${lensesOf(item).length}`}>
            {item.forked_from && <div className="muted small">Forked from {findMaterial(plan, item.forked_from)?.item.name || item.forked_from}</div>}
          </Field>
          <div className="saved-lenses">
            {lensesOf(item).map((l, i) => (
              <div key={`${l.saved_at}-${i}`} className="saved-lens">
                <div className="saved-lens-text">
                  <div className="small">{l.card.title}</div>
                  {l.shown && <div className="muted small">zoom: {l.shown}</div>}
                  {l.saved_at && <div className="muted small">{new Date(l.saved_at).toLocaleString()}</div>}
                </div>
                <button disabled={!props.onOpenLens} onClick={() => props.onOpenLens(item.id, i)} title={props.onOpenLens ? 'Open its tools again' : 'Run the sketch first'}>
                  ⑂ Open
                </button>
                <button
                  className="ghost"
                  onClick={() => window.confirm(`Delete the saved lens "${l.card.title}" from this node?`) && props.onDeleteLens(item.id, i)}
                  title="Delete this saved lens"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="muted small">Each opens on the artwork as it was when it was saved.</div>
        </div>
      ) : null}

      {shown.artist_data ? (
        <div className="section">
          <Field label="Hand-made data (from a lens)" note={note('artist_data')}>
            <pre className="artist-data">{shown.artist_data.length > 600 ? `${shown.artist_data.slice(0, 600)}…` : shown.artist_data}</pre>
          </Field>
          <button className="ghost small" onClick={() => set({ artist_data: '' })} title="Generate will no longer use this data">
            Remove data
          </button>
        </div>
      ) : null}

      <ThumbEditor
        item={shown}
        busy={busyIds.has(item.id)}
        note={note('thumbnail_code')}
        onApply={(code) => set({ thumbnail_code: code })}
        onRedraw={() => props.onRedraw(item.id, local ? 'preset' : 'palette')}
      />

      <div className="row">
        <button className="danger" onClick={() => props.onDeleteMaterial(item.id)}>
          Delete from palette
        </button>
      </div>
    </div>
  );
}
