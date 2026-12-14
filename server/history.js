// Reads the ai-logs folder back so the app can restore an earlier state.
import fs from 'node:fs';
import path from 'node:path';

const cache = new Map(); // file -> { mtimeMs, summary }

function summarize(file, entry) {
  const vars = entry.input_vars || {};
  return {
    file,
    task: entry.task,
    timestamp: entry.timestamp,
    duration_ms: entry.duration_ms,
    ok: !entry.error && entry.output != null,
    error: entry.error || null,
    cancelled: !!entry.cancelled,
    prompt: typeof vars.prompt === 'string' ? vars.prompt.slice(0, 300) : '',
    title: entry.output?.title || null,
    label: entry.app_meta?.label || null,
    // Only snapshots of the canvas model can be restored.
    restorable: !!entry.app_state?.plan?.canvas,
  };
}

// Newest first. Unreadable files are listed with an error rather than hidden.
export function listLogs(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const out = [];
  for (const file of files) {
    const full = path.join(dir, file);
    const { mtimeMs } = fs.statSync(full);
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === mtimeMs) {
      out.push(hit.summary);
      continue;
    }
    let summary;
    try {
      summary = summarize(file, JSON.parse(fs.readFileSync(full, 'utf8')));
    } catch (e) {
      summary = { file, task: '?', timestamp: null, ok: false, error: `unreadable: ${e.message}` };
    }
    cache.set(file, { mtimeMs, summary });
    out.push(summary);
  }
  return out.sort((a, b) => (b.timestamp || b.file).localeCompare(a.timestamp || a.file));
}

// One entry, without the bulky prompt text and raw API response (not needed to restore).
export function readLog(dir, file) {
  if (!/^[\w.-]+\.json$/.test(file) || file.includes('..')) {
    const err = new Error('bad log name');
    err.status = 404;
    throw err;
  }
  const { system, user, raw_response, ...entry } = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  return { file, ...entry };
}
