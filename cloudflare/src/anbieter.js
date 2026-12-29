/* Eiland – Anmeldung über Google und GitHub mit Auth.js (@auth/core).

   Auth.js führt nur die Anmeldung beim Anbieter durch (alles unter /api/auth/) und legt danach ein verschlüsseltes Cookie ab.
   Dieses Cookie ist bloß die Übergabe ans Spiel: Die Seite löst es mit POST /api/me/extern gegen das Eiland-Konto ein, danach wird es gelöscht.
   Ab dann gilt wie bei Name und Passwort der Schlüssel aus tische.js. Gespeichert wird vom Anbieter nur die Kennung des Kontos.

   Ein Anbieter ist eingeschaltet, sobald seine zwei Geheimnisse am Worker hinterlegt sind (Anleitung in README.md):
     AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, AUTH_GITHUB_ID, AUTH_GITHUB_SECRET
   Rücksprungadressen beim Anbieter: https://…/api/auth/callback/google und https://…/api/auth/callback/github */
import { Auth } from '@auth/core';
import { getToken } from '@auth/core/jwt';
import Google from '@auth/core/providers/google';
import GitHub from '@auth/core/providers/github';

const FRIST = 15 * 60;      // Sekunden, um nach der Rückkehr einen Namen zu wählen
const KENNUNG = /^[\w.-]{1,255}$/;

/** Eingerichtete Anbieter in der Reihenfolge der Knöpfe. */
export const anbieter = env => ['google', 'github'].filter(a => env[`AUTH_${a.toUpperCase()}_ID`] && env[`AUTH_${a.toUpperCase()}_SECRET`]);

/** Schlüssel für die Cookies. Wie der Push-Schlüssel entsteht er beim ersten Bedarf und bleibt in der Ablage. */
function geheimnis(db) {
  let s = db.geheim('auth');
  if (!s) { s = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''); db.setzeGeheim('auth', s); }
  return s;
}
function profil(id, vorschlag) {
  if (!KENNUNG.test(String(id ?? ''))) throw new Error('Der Anbieter hat keine Kennung geliefert.');      // sonst teilten sich alle ein Konto
  return { id: String(id), name: vorschlag };
}
const checks = ['pkce', 'state'];      // die Rückkehr gilt nur in dem Browser, der die Anmeldung begonnen hat
const BAU = {
  // Nur die Kennung und der Vorname als Vorschlag, keine E-Mail-Adresse.
  google: env => Google({ clientId: env.AUTH_GOOGLE_ID, clientSecret: env.AUTH_GOOGLE_SECRET, checks, authorization: { params: { scope: 'openid profile', prompt: 'select_account' } }, profile: p => profil(p.sub, p.given_name || p.name) }),
  // Ohne Rechte: GitHub gibt dann nur das öffentliche Profil heraus. Die Vorgabe von Auth.js würde auch die E-Mail-Adressen abfragen.
  github: env => GitHub({
    clientId: env.AUTH_GITHUB_ID, clientSecret: env.AUTH_GITHUB_SECRET, checks, authorization: { url: 'https://github.com/login/oauth/authorize', params: { scope: '' } },
    userinfo: { url: 'https://api.github.com/user', request: async ({ tokens }) => {
      const r = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tokens.access_token}`, 'user-agent': 'eiland' } });
      if (!r.ok) throw new Error('GitHub antwortet mit ' + r.status);
      return r.json();
    } },
    profile: p => profil(p.id, p.login),
  }),
};

/** Alles unter /api/auth/. */
export function anmelden(request, env, db) {
  return Auth(request, {
    basePath: '/api/auth', secret: geheimnis(db), trustHost: true,      // die Adresse der Anfrage bestimmt Cloudflare, nicht der Aufrufer
    providers: anbieter(env).map(a => BAU[a](env)),
    pages: { signIn: '/', error: '/' },      // Fehler kommen als /?error=… zur Seite zurück
    session: { strategy: 'jwt', maxAge: FRIST },
    callbacks: { jwt: ({ token, account, user }) => (account ? { art: account.provider, kennung: account.providerAccountId, vorschlag: String((user && user.name) || '').slice(0, 40) } : token) },
  });
}

const sicher = request => new URL(request.url).protocol === 'https:';
/** Wer sich gerade bei einem Anbieter angemeldet hat: { art, id, vorschlag } oder null. */
export async function ausweis(request, env, db) {
  const t = await getToken({ req: { headers: new Headers({ cookie: request.headers.get('cookie') || '' }) }, secret: geheimnis(db), secureCookie: sicher(request) });
  return t && anbieter(env).includes(t.art) && KENNUNG.test(t.kennung) ? { art: t.art, id: t.kennung, vorschlag: t.vorschlag } : null;
}
/** Kopfzeile, die das Übergabe-Cookie löscht. */
export const eingeloest = request => `${sicher(request) ? '__Secure-' : ''}authjs.session-token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${sicher(request) ? '; Secure' : ''}`;
