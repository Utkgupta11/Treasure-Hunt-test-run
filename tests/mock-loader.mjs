import { pathToFileURL } from 'node:url';
import path from 'node:path';
const mock = pathToFileURL(path.resolve('tests/mock-progress-db.mjs')).href;
export async function resolve(specifier, context, nextResolve) {
  if ((specifier === '../lib/progress-db.mjs' || specifier === './progress-db.mjs') && (context.parentURL?.includes('/api/') || context.parentURL?.endsWith('/tests/run.mjs') || context.parentURL?.endsWith('/lib/session.mjs'))) {
    return { url: mock, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
