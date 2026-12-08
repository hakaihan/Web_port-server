/*
  포트폴리오 서버 (Cloudflare Pages Functions)
  - KV 바인딩 이름: PORTFOLIO
      data        : 포트폴리오 전체 JSON (accounts 포함)
      sess:<토큰> : 로그인한 관리자 아이디 (7일 뒤 자동 만료)
  - 비밀번호: accounts[].hash = SHA-256(salt + ':' + 비밀번호) 16진수 (index.html의 hashPw와 같은 방식)

  GET  /api/data    → { data, admin? }   (로그인하지 않으면 accounts는 빼고 보냄)
  PUT  /api/data    → { savedAt }        (로그인 필요)
  POST /api/login   → { token, admin, data }
  POST /api/logout  → { ok }
*/

const SESSION_TTL = 60 * 60 * 24 * 7; // 7일

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function newToken() {
  return [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
}

// 길이가 달라도 시간이 일정하게 걸리는 문자열 비교
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function loadData(env) {
  const raw = await env.PORTFOLIO.get('data');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

async function whoIs(request, env) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!/^[0-9a-f]{16,128}$/i.test(token)) return null;
  const id = await env.PORTFOLIO.get('sess:' + token);
  return id ? { id, token } : null;
}

const publicView = d => { const c = { ...d }; delete c.accounts; return c; };

export async function onRequest({ request, env, params }) {
  if (!env.PORTFOLIO) return json({ error: 'KV 바인딩(PORTFOLIO)이 설정되지 않았어요.' }, 500);

  const path = [].concat(params.path || []).join('/');
  const method = request.method.toUpperCase();

  try {
    /* ---------- 데이터 ---------- */
    if (path === 'data' && method === 'GET') {
      const d = await loadData(env);
      if (!d) return json({ error: '저장된 데이터가 없어요.' }, 404);
      const me = await whoIs(request, env);
      // 계정이 지워졌으면 로그인도 무효
      if (me && Array.isArray(d.accounts) && d.accounts.some(a => a.id === me.id)) {
        return json({ data: d, admin: me.id });
      }
      return json({ data: publicView(d) });
    }

    if (path === 'data' && method === 'PUT') {
      const me = await whoIs(request, env);
      if (!me) return json({ error: '로그인이 필요해요.' }, 401);
      const cur = await loadData(env) || {};
      if (Array.isArray(cur.accounts) && cur.accounts.length && !cur.accounts.some(a => a.id === me.id)) {
        return json({ error: '로그인이 필요해요.' }, 401);
      }
      let next;
      try { next = await request.json(); } catch (e) { return json({ error: '데이터 형식이 올바르지 않아요.' }, 400); }
      if (!next || typeof next !== 'object' || Array.isArray(next)) return json({ error: '데이터 형식이 올바르지 않아요.' }, 400);

      // 계정 목록이 비어서 오면 기존 계정 유지 (관리자 계정이 실수로 사라지지 않게)
      const valid = a => a && typeof a.id === 'string' && a.id && typeof a.salt === 'string' && typeof a.hash === 'string' && a.hash;
      if (!Array.isArray(next.accounts) || !next.accounts.filter(valid).length) next.accounts = cur.accounts || [];
      else next.accounts = next.accounts.filter(valid);

      next.savedAt = Date.now();
      await env.PORTFOLIO.put('data', JSON.stringify(next));
      return json({ savedAt: next.savedAt });
    }

    /* ---------- 로그인 / 로그아웃 ---------- */
    if (path === 'login' && method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      const id = String(body.id || '').trim(), pw = String(body.pw || '');
      const d = await loadData(env);
      const acc = d && Array.isArray(d.accounts) ? d.accounts.find(a => a.id === id) : null;
      const ok = acc ? safeEqual(await sha256(acc.salt + ':' + pw), acc.hash) : (await sha256('x:' + pw), false);
      if (!ok) return json({ error: '아이디 또는 비밀번호가 올바르지 않아요.' }, 401);
      const token = newToken();
      await env.PORTFOLIO.put('sess:' + token, acc.id, { expirationTtl: SESSION_TTL });
      return json({ token, admin: acc.id, data: d });
    }

    if (path === 'logout' && method === 'POST') {
      const me = await whoIs(request, env);
      if (me) await env.PORTFOLIO.delete('sess:' + me.token);
      return json({ ok: true });
    }

    return json({ error: '없는 주소예요.' }, 404);
  } catch (e) {
    return json({ error: '서버 오류: ' + (e && e.message || e) }, 500);
  }
}
