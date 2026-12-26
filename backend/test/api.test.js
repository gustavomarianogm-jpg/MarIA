const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { state, reset, server } = require('./fakes');

let api;
let ip = 0;
const originalError = console.error;

before(async () => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const fake = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, {
    NODE_ENV: 'production',
    SUPABASE_URL: fake,
    SUPABASE_SERVICE_KEY: 'sb_secret_teste',
    ANTHROPIC_BASE_URL: fake,
    ANTHROPIC_API_KEY: 'teste',
    RESEND_API_KEY: 'teste',
    FRONTEND_URL: 'https://site.teste/',
    GUEST_RELEASES_PER_DAY: '2',
  });
  delete process.env.ANTHROPIC_MODEL;
  console.error = () => {};
  const app = http.createServer(require('../dist/index.js').default);
  await new Promise((done) => app.listen(0, '127.0.0.1', done));
  api = app;
});
after(() => {
  console.error = originalError;
  api.close();
  server.close();
});
beforeEach(() => {
  reset();
  ip += 1;
});

async function call(path, input, { token, query, origin } = {}) {
  const url = new URL(`http://127.0.0.1:${api.address().port}/trpc/${path}`);
  if (query && input) url.searchParams.set('input', JSON.stringify(input));
  const res = await fetch(url, {
    method: query ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `10.0.0.${ip}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(origin ? { origin } : {}),
    },
    body: query ? undefined : JSON.stringify(input ?? {}),
  });
  const json = await res.json();
  return { status: res.status, headers: res.headers, data: json.result?.data, error: json.error?.message };
}

function login(email, extra = {}) {
  const user = { id: randomUUID(), email, email_confirmed_at: '2026-01-01', user_metadata: {}, ...extra };
  state.authUsers[email] = user;
  return user;
}
function addAdmin() {
  const user = login('admin@maria.com');
  state.tables.users.push({ id: randomUUID(), openId: user.id, name: 'Admin', email: user.email, role: 'admin' });
  return 'admin@maria.com';
}

const interview = [
  { role: 'assistant', content: 'Oi! Sou a MarIA.' },
  { role: 'user', content: 'Sou a Ana, da padaria.' },
  { role: 'assistant', content: '⚠️ Erro de conexão.' },
  { role: 'user', content: 'Abrimos a terceira loja.' },
];
const RELEASE = '# Padaria abre **terceira** loja\n\nTexto do release.';
const releaseReply = (tail = '\n\nEDITORIAS: Negócios, gastronomia, fintech') => () => ({
  content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: RELEASE + tail }],
  stop_reason: 'end_turn',
});

test('chat: lê o texto mesmo com bloco de raciocínio e limpa o histórico', async () => {
  state.ai = () => ({ content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'Que legal!' }], stop_reason: 'end_turn' });
  const res = await call('chat.sendMessage', { messages: interview });
  assert.equal(res.data.text, 'Que legal!');
  const sent = state.aiCalls[0];
  assert.equal(sent.messages[0].role, 'user');
  assert.ok(!JSON.stringify(sent.messages).includes('⚠️'));
  assert.notEqual(sent.model, 'claude-sonnet-4-5-20250929');
});

test('chat: falha da IA vira aviso simples, sem detalhe técnico', async () => {
  state.ai = () => ({ status: 404, body: { type: 'error', error: { type: 'not_found_error', message: 'model: xyz' } } });
  const res = await call('chat.sendMessage', { messages: interview });
  assert.equal(res.error, 'A MarIA não conseguiu responder agora. Tente de novo em alguns minutos.');
});

test('visitante: pauta é salva com editorias e aparece na curadoria', async () => {
  state.ai = releaseReply();
  const res = await call('chat.generateRelease', { messages: interview });
  assert.equal(res.data.title, 'Padaria abre terceira loja');
  assert.ok(!res.data.text.includes('EDITORIAS'));
  assert.deepEqual(state.tables.stories[0].tags, ['negócios', 'gastronomia']);

  const list = await call('admin.listStories', { status: 'review' }, { token: addAdmin(), query: true });
  assert.equal(list.data.length, 1);
  assert.equal(list.data[0].users, null);
});

test('visitante: o limite bloqueia antes de gastar com a IA', async () => {
  state.ai = releaseReply();
  await call('chat.generateRelease', { messages: interview });
  await call('chat.generateRelease', { messages: interview });
  const third = await call('chat.generateRelease', { messages: interview });
  assert.equal(third.status, 429);
  assert.equal(state.aiCalls.length, 2);
});

test('cliente: conta nova é "user", usa 1 crédito e não perde a pauta se o e-mail falhar', async () => {
  login('ana@padaria.com');
  state.ai = releaseReply();
  state.emailOk = false;
  const me = await call('user.me', undefined, { token: 'ana@padaria.com', query: true });
  assert.equal(me.data.role, 'user');
  assert.equal(me.data.credits, 3);

  const res = await call('chat.generateRelease', { messages: interview }, { token: 'ana@padaria.com' });
  assert.equal(res.status, 200);
  assert.equal(state.tables.credits[0].balance, 2);
  const mine = await call('stories.list', undefined, { token: 'ana@padaria.com', query: true });
  assert.deepEqual(mine.data[0].tags, ['negócios', 'gastronomia']);
});

test('cliente: sem crédito não chama a IA; release cortado não usa crédito', async () => {
  const user = login('ana@padaria.com');
  await call('user.me', undefined, { token: 'ana@padaria.com', query: true });
  state.ai = () => ({ content: [{ type: 'text', text: '# Pela met' }], stop_reason: 'max_tokens' });
  const cut = await call('chat.generateRelease', { messages: interview }, { token: 'ana@padaria.com' });
  assert.match(cut.error, /incompleto/);
  assert.equal(state.tables.credits[0].balance, 3);

  state.tables.credits.find((c) => c.userId === user.id).balance = 0;
  const calls = state.aiCalls.length;
  const res = await call('chat.generateRelease', { messages: interview }, { token: 'ana@padaria.com' });
  assert.equal(res.status, 403);
  assert.equal(state.aiCalls.length, calls);
});

test('login vencido não vira pauta de visitante', async () => {
  const res = await call('chat.generateRelease', { messages: interview }, { token: 'vencido' });
  assert.equal(res.status, 401);
  assert.equal(state.aiCalls.length, 0);
});

test('perfil: jornalista cadastrado antes do login é ligado à conta; admin não', async () => {
  await call('waitlist.registerJournalist', { name: 'Rui', email: 'Rui@Jornal.com', outlet: 'O Popular', tags: ['Negócios'] });
  const rui = login('rui@jornal.com');
  const me = await call('user.me', undefined, { token: 'rui@jornal.com', query: true });
  assert.equal(me.data.role, 'journalist');
  assert.equal(state.tables.users[0].openId, rui.id);

  state.tables.users.push({ id: randomUUID(), openId: null, name: 'Admin', email: 'chefe@maria.com', role: 'admin' });
  login('chefe@maria.com');
  const boss = await call('user.me', undefined, { token: 'chefe@maria.com', query: true });
  assert.equal(boss.status, 403);
  const panel = await call('admin.listStories', {}, { token: 'chefe@maria.com', query: true });
  assert.equal(panel.status, 403);
});

test('cadastro público não devolve os dados gravados', async () => {
  const input = { name: 'Rui', email: 'rui@jornal.com', outlet: 'O Popular', tags: ['Negócios'] };
  assert.deepEqual((await call('waitlist.registerJournalist', input)).data, { ok: true, duplicate: false });
  assert.deepEqual((await call('waitlist.registerJournalist', input)).data, { ok: true, duplicate: true });
  assert.equal((await call('waitlist.add', { name: 'Ana', email: 'x' })).error, 'E-mail inválido.');
});

test('matchmaking: encontra pela editoria, avisa com link certo e texto protegido', async () => {
  const token = addAdmin();
  const owner = { id: randomUUID(), name: 'Ana <b>', email: 'ana@padaria.com', role: 'user' };
  const rui = { id: randomUUID(), name: 'Rui', email: 'rui@jornal.com', role: 'journalist', outlet: 'O Popular', tags: ['negocios'] };
  const lia = { id: randomUUID(), name: 'Lia', email: 'lia@jornal.com', role: 'journalist', outlet: 'G1', tags: ['esporte'] };
  state.tables.users.push(owner, rui, lia);
  const story = { id: randomUUID(), userId: owner.id, title: '<script>x</script>', content: 'c', status: 'review', tags: ['negócios', 'gastronomia'] };
  state.tables.stories.push(story);

  assert.equal((await call('matchmaking.run', { storyId: story.id }, { token })).status, 412);
  assert.equal((await call('admin.approveStory', { storyId: story.id }, { token })).data.clientNotified, true);
  const res = await call('matchmaking.run', { storyId: story.id }, { token });
  assert.equal(res.data.matches, 1);

  const toRui = state.emails.find((e) => e.to[0] === rui.email);
  assert.ok(toRui.html.includes(`https://site.teste/pauta/${story.id}`));
  assert.ok(!state.emails.some((e) => e.html.includes('<script>')));
  assert.ok(!state.emails.some((e) => e.to[0] === lia.email));

  state.tables.matches[0].status = 'interested';
  await call('matchmaking.run', { storyId: story.id }, { token });
  assert.equal(state.tables.matches[0].status, 'interested');
});

test('contato da fonte vai só por e-mail e nunca de pauta não aprovada', async () => {
  const owner = { id: randomUUID(), name: 'Ana', email: 'ana@padaria.com', role: 'user' };
  const rui = { id: randomUUID(), name: 'Rui', email: 'rui@jornal.com', role: 'journalist', outlet: 'O Popular' };
  state.tables.users.push(owner, rui);
  const story = { id: randomUUID(), userId: owner.id, title: 'T', content: 'c', status: 'review' };
  state.tables.stories.push(story);
  const ask = (email) => call('journalist.acceptMatch', { storyId: story.id, email });

  assert.equal((await ask(rui.email)).status, 404);
  story.status = 'approved';
  const known = await ask('RUI@jornal.com');
  const unknown = await ask('ninguem@jornal.com');
  assert.deepEqual(known.data, unknown.data);
  assert.ok(!JSON.stringify(known.data).includes(owner.email));
  assert.ok(state.emails.find((e) => e.to[0] === rui.email).html.includes(owner.email));

  await ask(rui.email);
  assert.equal(state.emails.filter((e) => e.to[0] === owner.email).length, 1);
});

test('CORS: só o site e as prévias da própria conta', async () => {
  const allowed = async (origin) =>
    (await call('healthcheck', undefined, { query: true, origin })).headers.get('access-control-allow-origin');
  assert.equal(await allowed('https://mar-ia-mhjz.vercel.app'), 'https://mar-ia-mhjz.vercel.app');
  const preview = 'https://mar-ia-mhjz-git-main-gustavomarianogm-1800s-projects.vercel.app';
  assert.equal(await allowed(preview), preview);
  assert.equal(await allowed('https://golpe.vercel.app'), null);
});

test('healthcheck mostra o que falta sem revelar valores', async () => {
  const { data } = await call('healthcheck', undefined, { query: true });
  assert.equal(data.banco, 'ok');
  assert.equal(data.chaveDoBanco, 'ok');
  assert.equal(data.remetenteDeEmail, 'ausente');
  assert.ok(!JSON.stringify(data).includes('sb_secret_teste'));
});

test('netlify: a mesma API responde pela função, com login e limite por IP real', async () => {
  const { default: handler } = require('../dist/netlify.js');

  const run = async (path, input, { ip: visitor = `172.16.0.${ip}`, headers = {} } = {}) => {
    const res = await handler(
      new Request(`https://site.teste/trpc/${path}`, {
        method: input ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...headers },
        body: input ? JSON.stringify(input) : undefined,
      }),
      { ip: visitor, site: { url: 'https://maria.netlify.app' } }
    );
    const json = await res.json();
    return { status: res.status, headers: res.headers, data: json.result?.data, error: json.error };
  };

  const health = await run('healthcheck');
  assert.equal(health.data.banco, 'ok');
  assert.equal(health.data.chaveDoBanco, 'ok');

  const user = login('netlify@cliente.com');
  const me = await run('user.me', null, { headers: { authorization: `Bearer ${user.email}` } });
  assert.equal(me.status, 200);
  assert.equal((await run('user.me')).status, 401);

  // Trocar o x-forwarded-for não pode dar releases grátis sem fim (limite do teste: 2).
  state.ai = releaseReply();
  const statuses = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await run('chat.generateRelease', { messages: interview }, {
      headers: { 'x-forwarded-for': `9.9.9.${i}` },
    });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses, [200, 200, 429]);

  const big = await run('chat.generateRelease', { messages: interview }, {
    headers: { 'content-length': String(600 * 1024) },
  });
  assert.equal(big.status, 413);
});
