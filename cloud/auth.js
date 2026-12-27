// SPDX-License-Identifier: GPL-3.0-or-later
// Chi può entrare: codice monouso, passkey, sessioni, dispositivi e revoca (ADR 0010).
import {generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse} from '@simplewebauthn/server';

const SESSION = 12 * 3600, CHALLENGE = 5 * 60 * 1000;
const now = () => Date.now();
const refuse = status => new Response(null, {status});
const cookie = (value, age) => `sg=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const sha = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const token = request => /(?:^|;\s*)sg=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('Cookie') ?? '')?.[1];

// La sessione vale solo finché il dispositivo non è revocato: lo dice la stessa lettura.
export async function session(request, env) {
  const value = token(request);
  if (!value) return null;
  return env.DB.prepare('SELECT s.device_id AS deviceId FROM sessions s JOIN devices d ON d.id=s.device_id WHERE s.token_hash=? AND s.expires>? AND d.revoked IS NULL')
    .bind(await sha(value), now()).first();
}

// La riga della sessione nuova e il cookie che la porta. In D1 resta solo l'impronta.
async function open(env, deviceId) {
  const value = hex(crypto.getRandomValues(new Uint8Array(32)));
  return {
    row: env.DB.prepare('INSERT INTO sessions(token_hash,device_id,expires) VALUES(?,?,?)').bind(await sha(value), deviceId, now() + SESSION * 1000),
    response: () => Response.json({}, {headers: {'Set-Cookie': cookie(value, SESSION)}})
  };
}

async function remember(env, challenge, purpose) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE expires<=?').bind(now()),
    env.DB.prepare('INSERT INTO challenges(challenge,purpose,expires) VALUES(?,?,?)').bind(challenge, purpose, now() + CHALLENGE)
  ]);
}
// Una sfida vale una volta sola: si cancella nel controllarla.
const spend = (env, purpose) => async challenge => !!await env.DB
  .prepare('DELETE FROM challenges WHERE challenge=? AND purpose=? AND expires>? RETURNING challenge').bind(challenge, purpose, now()).first();

// L'impronta del codice, se è quello del segreto e non è ancora servito.
async function usable(env, code) {
  if (!(env.SETUP_CODE?.length >= 32) || typeof code !== 'string') return null;
  // Si confrontano le impronte: il tempo del confronto non rivela il codice.
  const hash = await sha(code);
  if (hash !== await sha(env.SETUP_CODE)) return null;
  return await env.DB.prepare('SELECT hash FROM used_codes WHERE hash=?').bind(hash).first() ? null : hash;
}
const nameOf = name => typeof name === 'string' && name.trim().slice(0, 60);
const expected = env => ({expectedOrigin: env.ORIGIN, expectedRPID: env.RP_ID, requireUserVerification: true});

const POSTS = {
  async '/api/register/options'(body, env) {
    const name = nameOf(body.name);
    if (!name || !await usable(env, body.code)) return refuse(403);
    // Un utente nuovo per ogni passkey: con lo stesso, un portachiavi sincronizzato sostituirebbe la precedente.
    const options = await generateRegistrationOptions({rpName: 'Sleep Guardian', rpID: env.RP_ID, userName: name, attestationType: 'none',
      authenticatorSelection: {residentKey: 'required', userVerification: 'required'}});
    await remember(env, options.challenge, 'register');
    return Response.json(options);
  },

  async '/api/register/verify'(body, env) {
    const name = nameOf(body.name), hash = name && await usable(env, body.code);
    if (!hash) return refuse(403);
    let found;
    try {
      found = await verifyRegistrationResponse({response: body.response, expectedChallenge: spend(env, 'register'), ...expected(env)});
    } catch { return refuse(403); }
    if (!found.verified) return refuse(403);
    const {id, publicKey, counter} = found.registrationInfo.credential;
    const opened = await open(env, id);
    try {
      // Una sola transazione: se il codice è appena servito, non resta né dispositivo né sessione.
      await env.DB.batch([
        env.DB.prepare('INSERT INTO used_codes(hash,used) VALUES(?,?)').bind(hash, now()),
        env.DB.prepare('INSERT INTO devices(id,public_key,counter,name,created) VALUES(?,?,?,?,?)').bind(id, publicKey, counter, name, now()),
        opened.row
      ]);
    } catch (error) {
      if (/UNIQUE/.test(error.message)) return refuse(403);
      throw error;
    }
    return opened.response();
  },

  async '/api/login/options'(body, env) {
    const options = await generateAuthenticationOptions({rpID: env.RP_ID, userVerification: 'required'});
    await remember(env, options.challenge, 'login');
    return Response.json(options);
  },

  async '/api/login/verify'(body, env) {
    const id = body.response?.id;
    const device = typeof id === 'string' && await env.DB.prepare('SELECT id,public_key,counter FROM devices WHERE id=? AND revoked IS NULL').bind(id).first();
    if (!device) return refuse(403);
    let found;
    try {
      found = await verifyAuthenticationResponse({response: body.response, expectedChallenge: spend(env, 'login'), ...expected(env),
        credential: {id: device.id, publicKey: new Uint8Array(device.public_key), counter: device.counter}});
    } catch { return refuse(403); }
    if (!found.verified) return refuse(403);
    const opened = await open(env, id);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires<=?').bind(now()),
      env.DB.prepare('UPDATE devices SET counter=? WHERE id=?').bind(found.authenticationInfo.newCounter, id),
      opened.row
    ]);
    return opened.response();
  },

  async '/api/logout'(body, env, request) {
    const value = token(request);
    if (value) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(value)).run();
    return Response.json({}, {headers: {'Set-Cookie': cookie('', 0)}});
  }
};

// La revoca e la fine delle sue sessioni, in una sola transazione. Chiunque sia dentro può revocare, anche se stesso.
async function revoke(env, id) {
  const [known] = await env.DB.batch([
    env.DB.prepare('SELECT id FROM devices WHERE id=?').bind(id),
    env.DB.prepare('UPDATE devices SET revoked=? WHERE id=? AND revoked IS NULL').bind(now(), id),
    env.DB.prepare('DELETE FROM sessions WHERE device_id=?').bind(id)
  ]);
  return known.results.length ? Response.json({}) : refuse(404);
}

export async function handleAuth(request, env) {
  const {pathname} = new URL(request.url);
  if (request.method === 'POST') {
    // Un altro sito non può mettere l'intestazione senza il permesso del server, che non lo dà.
    if (request.headers.get('X-Sleep-Guardian') !== '1' || request.headers.get('Origin') !== env.ORIGIN) return refuse(403);
    const [, revoked] = /^\/api\/devices\/([A-Za-z0-9_-]+)\/revoke$/.exec(pathname) ?? [];
    if (revoked) return await session(request, env) ? revoke(env, revoked) : refuse(401);
    if (!Object.hasOwn(POSTS, pathname)) return refuse(404);
    const body = await request.json().catch(() => null);
    return POSTS[pathname](body ?? {}, env, request);
  }
  if (pathname !== '/api/devices' || request.method !== 'GET') return refuse(404);
  const current = await session(request, env);
  if (!current) return refuse(401);
  const {results} = await env.DB.prepare('SELECT id,name,created,revoked FROM devices ORDER BY created').all();
  return Response.json(results.map(device => ({...device, current: device.id === current.deviceId})));
}
