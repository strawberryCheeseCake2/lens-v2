// Vite plugin that serves /api/* from the dev server.
// The API key is read here and never reaches the browser.
import { callLLM } from './llm.js';
import { readPrompt, readSchema, fill } from './prompts.js';
import { createLogger } from './logger.js';
import { listLogs, readLog } from './history.js';

// Each task = one system prompt, one user template, one output schema (all in /prompts).
const TASKS = {
  plan: { system: 'plan.system.md', user: 'plan.user.md', schema: 'plan.schema.json' },
  thumbnail: { system: 'thumbnail.system.md', user: 'thumbnail.user.md', schema: 'thumbnail.schema.json' },
  generate: { system: 'generate.system.md', user: 'generate.user.md', schema: 'generate.schema.json' },
  repair: { system: 'repair.system.md', user: 'repair.user.md', schema: 'repair.schema.json' },
  check: { system: 'check.system.md', user: 'check.user.md', schema: 'check.schema.json' },
  // Lens: cards for a concern, the lens program for one card, its repair, and applying it back to the nodes.
  lens_ideas: { system: 'lens_ideas.system.md', user: 'lens_ideas.user.md', schema: 'lens_ideas.schema.json' },
  lens_build: { system: 'lens_build.system.md', user: 'lens_build.user.md', schema: 'lens_build.schema.json' },
  lens_repair: { system: 'lens_repair.system.md', user: 'lens_repair.user.md', schema: 'lens_repair.schema.json' },
  lens_apply: { system: 'lens_apply.system.md', user: 'lens_apply.user.md', schema: 'lens_apply.schema.json' },
};

export function dorinApi(env) {
  const apiKey = env.OPENAI_API_KEY;
  const model = env.DORIN_MODEL || 'gpt-6.2-sol';
  const effort = env.DORIN_REASONING_EFFORT || 'medium';
  const writeLog = createLogger(env.DORIN_LOG_DIR || 'ai-logs');

  // app: { state, meta } sent by the browser — the app's state right before this call, so the log can restore it.
  // images: data URLs attached to the user message (the lens sends the artwork frame and the artist's annotations).
  async function run(task, vars, signal, app = {}, images = []) {
    const spec = TASKS[task];
    const system = fill(readPrompt(spec.system), vars);
    const user = fill(readPrompt(spec.user), vars);
    const schema = readSchema(spec.schema);
    const started = Date.now();
    const entry = { task, timestamp: new Date().toISOString(), model, reasoning_effort: effort, input_vars: vars, system, user };
    if (images.length) entry.input_images = images;
    // The app state goes last so the log still reads top-down: input, output, then the snapshot.
    const save = () => {
      if (app.meta) entry.app_meta = app.meta;
      if (app.state) entry.app_state = app.state;
      return writeLog(entry);
    };
    try {
      if (!apiKey) throw new Error('OPENAI_API_KEY is missing in .env');
      const out = await callLLM({ apiKey, model, effort, system, user, images, schemaName: task, schema, signal });
      entry.duration_ms = Date.now() - started;
      entry.usage = out.response.usage;
      entry.response_id = out.response.id;
      entry.output = out.parsed;
      entry.raw_response = out.response;
      const logFile = save();
      return { result: out.parsed, log: logFile };
    } catch (err) {
      entry.duration_ms = Date.now() - started;
      entry.cancelled = !!signal?.aborted;
      entry.error = entry.cancelled ? 'cancelled by user' : err.message;
      if (err.response) entry.raw_response = err.response;
      const logFile = save();
      err.logFile = logFile;
      throw err;
    }
  }

  return {
    name: 'dorin-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // History: GET /api/logs (summaries) and GET /api/logs/<file> (one entry, for restoring).
        const logMatch = req.method === 'GET' && req.url?.match(/^\/api\/logs(?:\/([^/?]+))?(?:\?.*)?$/);
        if (logMatch) {
          res.setHeader('Content-Type', 'application/json');
          try {
            const body = logMatch[1] ? readLog(writeLog.dir, decodeURIComponent(logMatch[1])) : listLogs(writeLog.dir);
            res.end(JSON.stringify(body));
          } catch (err) {
            res.statusCode = err.code === 'ENOENT' || err.status === 404 ? 404 : 500;
            res.end(JSON.stringify({ error: err.message }));
          }
          return;
        }
        const match = req.url?.match(/^\/api\/(\w+)$/);
        if (!match || req.method !== 'POST' || !TASKS[match[1]]) return next();
        res.setHeader('Content-Type', 'application/json');
        // The browser cancelled (closed the connection before we answered): stop the OpenAI request too.
        const controller = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) controller.abort();
        });
        try {
          const { _state, _meta, _images, ...vars } = await readJson(req);
          const images = (Array.isArray(_images) ? _images : []).filter((u) => typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(u));
          const out = await run(match[1], vars, controller.signal, { state: _state, meta: _meta }, images);
          res.end(JSON.stringify(out));
        } catch (err) {
          if (controller.signal.aborted) {
            console.log(`[dorin] /api/${match[1]} cancelled`);
            return;
          }
          console.error(`[dorin] /api/${match[1]} failed:`, err.message);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err.message, log: err.logFile }));
        }
      });
    },
  };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}
