// Banco (PostgREST), login (GoTrue), IA e e-mail falsos: os testes não usam rede nem chaves.
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const state = { tables: {}, authUsers: {}, ai: null, aiCalls: [], emails: [], emailOk: true, rpcDown: false };

function reset() {
  state.tables = { users: [], credits: [], conversations: [], messages: [], stories: [], matches: [], waitlist: [] };
  state.authUsers = {};
  state.ai = () => ({ content: [{ type: 'text', text: 'Oi!' }], stop_reason: 'end_turn' });
  state.aiCalls = [];
  state.emails = [];
  state.emailOk = true;
}

const UNIQUE = {
  users: [['id'], ['email'], ['openId']],
  credits: [['userId']],
  waitlist: [['email']],
  matches: [['storyId', 'journalistId']],
};

function matches(row, params) {
  const test = (column, filter) => {
    const [op, ...rest] = filter.split('.');
    const value = rest.join('.');
    if (op === 'eq') return String(row[column]) === value;
    if (op === 'is') return value === 'null' && row[column] == null;
    throw new Error(`Filtro não simulado: ${column}=${filter}`);
  };
  for (const [key, filter] of params) {
    if (['select', 'order', 'limit', 'columns', 'on_conflict'].includes(key)) continue;
    if (key === 'or') {
      const options = filter.slice(1, -1).split(',');
      if (!options.some((o) => test(o.slice(0, o.indexOf('.')), o.slice(o.indexOf('.') + 1)))) return false;
    } else if (!test(key, filter)) return false;
  }
  return true;
}

function embed(rows, select) {
  if (!/\busers\(/.test(select) && !select.includes('users!inner')) return rows;
  const joined = rows.map((r) => ({ ...r, users: state.tables.users.find((u) => u.id === r.userId) ?? null }));
  return select.includes('users!inner') ? joined.filter((r) => r.users) : joined;
}

function insert(table, input, params, prefer) {
  const rows = state.tables[table];
  const created = [];
  for (const item of [].concat(input)) {
    const clash = (UNIQUE[table] ?? [])
      .map((cols) => rows.find((r) => cols.every((c) => item[c] != null && r[c] === item[c])))
      .find(Boolean);
    if (clash) {
      if (prefer.includes('ignore-duplicates')) continue;
      if (prefer.includes('merge-duplicates')) {
        created.push(Object.assign(clash, item));
        continue;
      }
      return { status: 409, body: { code: '23505', message: 'duplicate key' } };
    }
    const row = { id: randomUUID(), createdAt: new Date().toISOString(), ...(table === 'credits' ? { balance: 3 } : {}), ...item };
    rows.push(row);
    created.push(row);
  }
  return { status: 201, body: created };
}

function rest(req, url, body) {
  const table = url.pathname.replace('/rest/v1/', '');
  const prefer = req.headers.prefer ?? '';
  if (table === 'rpc/create_story_with_credit') {
    const wallet = state.tables.credits.find((c) => c.userId === body.p_user_id);
    if (state.rpcDown || !wallet || wallet.balance <= 0) return { status: 400, body: { message: 'Saldo insuficiente' } };
    wallet.balance -= 1;
    const id = randomUUID();
    state.tables.stories.push({ id, userId: body.p_user_id, conversationId: body.p_conversation_id, title: body.p_title, content: body.p_content, status: 'review' });
    return { status: 200, body: id };
  }
  // Simula a migração ainda não aplicada: o backend precisa usar a reserva em memória.
  if (table.startsWith('rpc/')) return { status: 404, body: { code: 'PGRST202', message: 'function not found' } };

  let result;
  if (req.method === 'POST') {
    result = insert(table, body, url.searchParams, prefer);
    if (result.status >= 400) return result;
  } else {
    const found = state.tables[table].filter((r) => matches(r, url.searchParams));
    if (req.method === 'PATCH') found.forEach((r) => Object.assign(r, body));
    if (req.method === 'DELETE') state.tables[table] = state.tables[table].filter((r) => !found.includes(r));
    result = { status: 200, body: embed(found, url.searchParams.get('select') ?? '') };
  }
  if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) {
    if (result.body.length !== 1) return { status: 406, body: { code: 'PGRST116', message: 'not a single row', details: `${result.body.length} rows` } };
    result.body = result.body[0];
  }
  return result;
}

const server = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : undefined;
  const url = new URL(req.url, 'http://fake');
  let out;
  if (url.pathname === '/auth/v1/user') {
    const user = state.authUsers[(req.headers.authorization ?? '').replace('Bearer ', '')];
    out = user ? { status: 200, body: user } : { status: 401, body: { message: 'invalid token' } };
  } else if (url.pathname === '/v1/messages') {
    state.aiCalls.push(body);
    const reply = state.ai(body);
    out = reply.status ? reply : { status: 200, body: { id: 'msg', type: 'message', role: 'assistant', model: body.model, usage: {}, ...reply } };
  } else {
    out = rest(req, url, body);
  }
  res.writeHead(out.status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(out.body));
});

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith('https://api.resend.com/')) return realFetch(input, init);
  if (!state.emailOk) return new Response('domínio não verificado', { status: 403 });
  state.emails.push(...JSON.parse(init.body));
  return new Response('{}', { status: 200 });
};

module.exports = { state, reset, server };
