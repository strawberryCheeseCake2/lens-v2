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
