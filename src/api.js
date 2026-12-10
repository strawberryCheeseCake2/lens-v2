// POST /api/<task>. Pass an AbortSignal to cancel; the server then aborts its OpenAI request too.
export async function callTask(task, body, signal) {
  const res = await fetch(`/api/${task}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const json = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(json.error + (json.log ? `\n(log: ${json.log})` : ''));
  return json.result;
}

// History (ai-logs): summaries newest first, and one full entry.
export async function listLogs() {
  const res = await fetch('/api/logs');
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

export async function readLog(file) {
  const res = await fetch(`/api/logs/${encodeURIComponent(file)}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}
