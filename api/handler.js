import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApiHandler } from '../server/api.js';

const handleApi = createApiHandler(process.env, { logDir: join(tmpdir(), 'lens-v3-history') });

export default function handler(req, res) {
  const { path } = req.query;
  return handleApi(req, res, () => {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Unknown API route' }));
  }, `/api/${path ?? ''}`);
}
