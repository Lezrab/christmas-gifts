// Tests de la fonction Netlify « notify », sans envoyer de vrai mail (npm run test:functions)
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import notify from '../functions/notify.js';
import dailyRecap from '../functions/daily-recap.js';
import notifyClaim from '../functions/notify-claim.js';

let calls;
let reply;
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  reply = () => new Response('{}');
  globalThis.fetch = async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return reply();
  };
  Object.assign(process.env, {
    WEBHOOK_SECRET: 'secret',
    RESEND_API_KEY: 're_test',
    ADMIN_EMAIL: 'admin@example.test',
    MAIL_FROM: 'Idées <n@example.test>',
    URL: 'https://site.test',
    SUPABASE_URL: 'https://base.test',
    SUPABASE_KEY: 'anon',
  });
});
afterEach(() => (globalThis.fetch = realFetch));

const send = (record, { secret = 'secret', table = 'notifications' } = {}) =>
  notify(
    new Request('https://site.test/.netlify/functions/notify', {
      method: 'POST',
      headers: { 'x-webhook-secret': secret },
      body: JSON.stringify({ type: 'INSERT', table, record }),
    }),
  );

const item = (kind, extra) => ({
  kind,
  member_id: 'p1',
  member_name: 'Hugo',
  actor_name: 'Zoé',
  gift_title: '<b>Vélo</b>',
  content: null,
  ...extra,
});
const digest = {
  id: 7,
  kind: 'digest',
  recipients: ['a@example.test', 'b@example.test'],
  data: {
    mails: [
      {
        email: 'a@example.test',
        items: [
          item('gift_created'),
          item('purchased'),
          item('contribution'),
          item('comment', { content: '<script>x</script>' }),
          item('gift_created', { member_id: 'p2', member_name: 'Lucie' }),
          item('units', { member_id: 'p2', member_name: 'Lucie', content: '2' }),
          item('inconnu', { member_id: 'p2', member_name: 'Lucie' }), // Base plus récente que le site : ignorée
        ],
      },
      { email: 'b@example.test', items: [item('gift_created')] },
    ],
  },
};

test('refuse un appel sans le bon secret', async () => {
  assert.equal((await send(digest, { secret: 'faux' })).status, 401);
  assert.equal(calls.length, 0);
});

test('récapitulatif : un mail par abonné, avec ses listes et un texte échappé', async () => {
  assert.equal((await send(digest)).status, 200);
  assert.equal(calls.length, 1);
  const { body, headers } = calls[0];
  assert.deepEqual(body.map((m) => m.to), [['a@example.test'], ['b@example.test']]);
  assert.equal(body[0].subject, 'Idées cadeaux : 6 nouveautés sur 2 listes');
  assert.equal(body[1].subject, 'Idées cadeaux : 1 nouveauté sur 1 liste');
  assert.ok(body[0].html.includes('&lt;script&gt;x'));
  for (const tag of ['<script', '<b>Vélo']) assert.ok(!body[0].html.includes(tag), tag);
  assert.equal(body[0].html.match(/<li /g).length, 6);
  assert.match(body[0].html, /<strong>Zoé<\/strong> a acheté 2 exemplaires de « &lt;b&gt;Vélo/);
  assert.match(body[0].html, /https:\/\/site\.test\/list\/p1/);
  assert.match(body[0].html, /https:\/\/site\.test\/list\/p2/);
  assert.match(body[0].html, /https:\/\/site\.test\/account/);
  assert.doesNotMatch(body[1].html, /Lucie/);
  assert.equal(headers['Idempotency-Key'], 'notification-7-0');
});

test('SITE_URL remplace le domaine principal dans tous les liens', async () => {
  process.env.SITE_URL = 'https://ancien.test/';
  try {
    await send(digest);
  } finally {
    delete process.env.SITE_URL;
  }
  for (const { html } of calls[0].body) {
    const links = [...html.matchAll(/https:\/\/[^\s"'<>]+/g)].map((m) => m[0]);
    assert.ok(links.some((u) => new URL(u).hostname === 'ancien.test'));
    assert.ok(!links.some((u) => new URL(u).hostname === 'site.test'));
  }
});

test('un nouveau profil ne prévient que l’admin', async () => {
  await send({ id: 8, kind: 'profile_created', recipients: [], data: { actor_name: 'Zoé', member_name: 'Léo' } });
  assert.deepEqual(calls[0].body.map((m) => m.to), [['admin@example.test']]);
});

test('ignore les autres tables, les types inconnus et les listes sans abonné', async () => {
  await send(digest, { table: 'gifts' });
  await send({ ...digest, kind: 'toString' });
  await send({ ...digest, data: { mails: [] } });
  assert.equal(calls.length, 0);
});

test('demande acceptée : prévient la personne, sans lien de désabonnement', async () => {
  await send({ id: 9, kind: 'claim_approved', recipients: ['zoe@example.test'], data: { member_name: 'Zoé', member_id: 'p2' } });
  const [mail] = calls[0].body;
  assert.deepEqual(mail.to, ['zoe@example.test']);
  assert.doesNotMatch(mail.html, /abonné/);
  assert.equal(mail.headers, undefined);
});

const birthday = (extra) => ({
  member_id: 'p1',
  member_name: '<i>Hugo</i>',
  birthday: '2027-03-01',
  days: 14,
  count: 10,
  gifts: [{ title: '<b>Gants</b>', price: 18.5 }, { title: 'Livre', price: null }],
  ...extra,
});
const sendBirthdays = async (items, birthdays) => {
  await send({ ...digest, data: { mails: [{ email: 'a@example.test', items, birthdays }] } });
  return calls.at(-1).body[0];
};

test('rappel d’anniversaire : date, idées restantes, texte échappé', async () => {
  const mail = await sendBirthdays([], [birthday({ member_name: 'Hugo' })]);
  assert.equal(mail.subject, '🎂 Anniversaire de Hugo dans 14 jours');
  assert.match(mail.html, /le 1(er)? mars, dans 14 jours/);
  assert.match(mail.html, /\(18,50 €\)/);
  assert.match(mail.html, /et 8 autres sur sa liste/);
  assert.doesNotMatch(mail.html, /<b>Gants|a bougé/);
  assert.doesNotMatch((await sendBirthdays([], [birthday()])).html, /<i>/);
});

test('rappel d’anniversaire : avec des nouveautés, à plusieurs, sans idée restante', async () => {
  const both = await sendBirthdays([item('purchased')], [birthday({ member_name: 'Hugo', days: 1 })]);
  assert.equal(both.subject, '🎂 Anniversaire de Hugo dans 1 jour, et 1 nouveauté sur 1 liste');
  assert.match(both.html, /a bougé/);
  const two = await sendBirthdays([], [birthday(), birthday({ member_id: 'p2', count: 0, gifts: [] })]);
  assert.equal(two.subject, '🎂 2 anniversaires approchent');
  assert.match(two.html, /aucune idée à acheter/);
});

test('tâche planifiée : demande le récapitulatif à la base', async (t) => {
  assert.equal((await dailyRecap()).status, 200);
  assert.equal(calls[0].url, 'https://base.test/rest/v1/rpc/send_daily_recap');
  t.mock.method(console, 'error', () => {});
  reply = () => new Response('panne', { status: 500 });
  assert.equal((await dailyRecap()).status, 500);
});

test('note l’envoi dans l’historique', async () => {
  await send({ ...digest, mail_token: 't1' });
  assert.equal(calls[1].url, 'https://base.test/rest/v1/rpc/confirm_mail');
  assert.deepEqual(calls[1].body, { p_token: 't1', p_ok: true, p_error: null });
});

test('note l’échec dans l’historique', async (t) => {
  t.mock.method(console, 'error', () => {});
  reply = () => new Response('quota', { status: 429 });
  assert.equal((await send({ ...digest, mail_token: 't1' })).status, 502);
  assert.deepEqual(calls[1].body, { p_token: 't1', p_ok: false, p_error: 'Resend 429 : quota' });
});

test('historique injoignable : le mail est quand même parti', async (t) => {
  t.mock.method(console, 'error', () => {});
  reply = () => {
    if (calls.length > 1) throw new Error('réseau');
    return new Response('{}');
  };
  assert.equal((await send({ ...digest, mail_token: 't1' })).status, 200);
});

test('demande de profil : mail à l’admin, noté dans l’historique', async () => {
  const res = await notifyClaim(
    new Request('https://site.test/.netlify/functions/notify-claim', {
      method: 'POST',
      headers: { 'x-webhook-secret': 'secret' },
      body: JSON.stringify({
        type: 'INSERT',
        table: 'profile_claims',
        record: { id: 'c1', profile_name: 'Zoé', email: 'zoe@example.test', mail_token: 't2' },
      }),
    }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(calls[0].body.to, ['admin@example.test']);
  assert.equal(calls[0].headers['Idempotency-Key'], 'profile-claim-c1', 'rejoué : pas de second mail');
  assert.deepEqual(calls[1].body, { p_token: 't2', p_ok: true, p_error: null });
});

test('signale un refus de Resend', async (t) => {
  t.mock.method(console, 'error', () => {});
  reply = () => new Response('quota', { status: 429 });
  assert.equal((await send(digest)).status, 502);
});
