// Loads prompt templates and JSON schemas from /prompts on every call,
// so edits to those files take effect without restarting the server.
import fs from 'node:fs';
import path from 'node:path';

const PROMPT_DIR = path.resolve(process.cwd(), 'prompts');

export function readPrompt(name) {
  return fs.readFileSync(path.join(PROMPT_DIR, name), 'utf8');
}

export function readSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(PROMPT_DIR, 'schemas', name), 'utf8'));
}

// {{include:file.md}} inserts another prompt file (shared fragments).
// {{key}} is replaced with vars[key]; objects are inserted as pretty JSON.
export function fill(template, vars) {
  const expanded = template.replace(/\{\{\s*include:([\w.-]+)\s*\}\}/g, (m, file) => readPrompt(file).trim());
  return expanded.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => {
    if (!(key in vars)) throw new Error(`Prompt variable "${key}" was not provided`);
    const v = vars[key];
    return typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  });
}
