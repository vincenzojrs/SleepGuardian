// SPDX-License-Identifier: GPL-3.0-or-later
// Il server: consegna la pagina e, solo a un dispositivo autorizzato, i file della copia cifrata.
import {handleAuth, session} from './auth.js';

const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff'
};
const refuse = status => new Response(null, {status});

async function api(request, env, path) {
  if (!path.startsWith('/api/archive/')) return handleAuth(request, env);
  if (!await session(request, env)) return refuse(401);
  return refuse(404);
}

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    const isApi = pathname.startsWith('/api/');
    const found = isApi ? await api(request, env, pathname)
      : pathname === '/' ? Response.redirect(new URL('/app/remote.html', request.url), 302)
      : await env.ASSETS.fetch(request);
    const response = new Response(found.body, found);
    for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
    // Dopo una revoca il browser non deve rispondere con una copia conservata.
    if (isApi) response.headers.set('Cache-Control', 'no-store');
    return response;
  }
};
