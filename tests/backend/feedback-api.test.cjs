// Run: node --test tests/backend/feedback-api.test.cjs
// TypeScript is already a project dependency; load route modules without another test runner.
const fs = require('node:fs')
const ts = require('typescript')
const assert = require('node:assert/strict')
const { test } = require('node:test')
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename)
const { NextRequest } = require('next/server')
const { POST, GET } = require('../../app/api/feedback/route.ts')
const detail = require('../../app/api/feedback/[id]/route.ts')
const access = require('../../app/api/feedback/access/route.ts')
const auth = require('../../app/api/auth/[action]/route.ts')

const userId = '11111111-1111-4111-8111-111111111111'
const id = '22222222-2222-4222-8222-222222222222'
const clientRequestId = '33333333-3333-4333-8333-333333333333'
const user = { id: userId, email: 'qa@example.invalid', user_metadata: { first_name: 'Feedback', last_name: 'QA' } }
const receipt = { id, createdAt: '2026-12-31T12:00:00Z' }
const payload = { clientRequestId, categories: ['tools', 'bugs'], message: 'First line.\nSecond line.  ', pageName: 'Start / Sit', pagePath: '/', leagueContext: { provider: 'espn', leagueId: '123' } }
const row = { id, sender_name: 'Feedback QA', sender_email: 'qa@example.invalid', categories: ['bugs', 'tools'], message: payload.message, page_name: 'Start / Sit', page_path: '/', league_context: payload.leagueContext, created_at: receipt.createdAt, read_at: null, status: 'open' }
function request(path = '/api/feedback', method = 'GET', body, signedIn = true, extra = {}) {
  return new NextRequest('http://localhost:3000' + path, { method, headers: { ...(signedIn ? { Cookie: 'shiva-access-token=unit-test-session' } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) })
}
function json(body, status = 200, headers = {}) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } }) }
async function withFetch(handler, task) {
  const original = global.fetch
  global.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/auth/v1/user')) return json(user)
    return handler(String(url), init)
  }
  try { await task() } finally { global.fetch = original }
}

test('signed-out visitors cannot submit or read feedback', async () => {
  await withFetch(() => { throw new Error('No upstream call is expected') }, async () => {
    assert.equal((await GET(request('/api/feedback', 'GET', undefined, false))).status, 401)
    assert.equal((await POST(request('/api/feedback', 'POST', payload, false))).status, 401)
  })
})

test('non-owners cannot list, open guessed IDs, or update an inbox item', async () => {
  await withFetch(url => {
    assert.ok(url.includes('/feedback_owners?'))
    return json([])
  }, async () => {
    assert.equal((await GET(request())).status, 403)
    assert.equal((await detail.GET(request('/api/feedback/' + id), { params: Promise.resolve({ id }) })).status, 403)
    assert.equal((await detail.PATCH(request('/api/feedback/' + id, 'PATCH', { isRead: true }), { params: Promise.resolve({ id }) })).status, 403)
  })
})

test('a draft cannot be submitted under a replacement account after cookies change', async () => {
  await withFetch(() => { throw new Error('No database write may happen on account mismatch') }, async () => {
    const response = await POST(request('/api/feedback', 'POST', { ...payload, expectedUserId: '44444444-4444-4444-8444-444444444444' }))
    assert.equal(response.status, 409)
    assert.match((await response.json()).error, /account changed/)
  })
})

test('inline name collection cannot update a replacement account, including after session renewal', async () => {
  const original = global.fetch
  try {
    for (const renew of [false, true]) {
      let updates = 0
      global.fetch = async (url, init = {}) => {
        if (init.method === 'PUT') { updates++; throw new Error('A mismatched profile must never be updated') }
        if (String(url).includes('/token?grant_type=refresh_token')) return json({ user, access_token: 'renewed-unit-token', refresh_token: 'renewed-unit-refresh', expires_in: 3600 })
        return renew ? json({ error: 'Expired' }, 401) : json(user)
      }
      const response = await auth.POST(request('/api/auth/profile', 'POST', { name: 'Draft Owner', username: 'keep-name', expectedUserId: '44444444-4444-4444-8444-444444444444' }, true,
        { Cookie: 'shiva-access-token=unit-test-session; shiva-refresh-token=unit-test-refresh' }), { params: Promise.resolve({ action: 'profile' }) })
      assert.equal(response.status, 409)
      assert.match((await response.json()).error, /account changed/)
      assert.equal(updates, 0)
    }
  } finally { global.fetch = original }
})

test('full multiline message is forwarded unchanged; spoofed identity is never forwarded', async () => {
  const message = '  First line\n' + 'Detailed feedback. '.repeat(800) + '\nLast line.  '
  let calls = 0
  await withFetch((url, init) => {
    assert.ok(url.endsWith('/rpc/submit_feedback'))
    const submitted = JSON.parse(init.body)
    assert.equal(submitted.p_message, message)
    assert.deepEqual(submitted.p_categories, ['tools', 'bugs'])
    assert.equal(submitted.p_page_path, '/')
    assert.equal(submitted.p_client_request_id, clientRequestId)
    assert.ok(!Object.keys(submitted).some(key => /sender|email|user_id|status|read/i.test(key)))
    calls++
    return json(receipt)
  }, async () => {
    const response = await POST(request('/api/feedback', 'POST', { ...payload, message, pagePath: '/?access_token=do-not-capture#secret', senderEmail: 'spoofed@example.invalid', senderName: 'Admin', userId: 'owner', status: 'resolved' }))
    assert.equal(response.status, 201)
    assert.deepEqual(await response.json(), receipt)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.equal(calls, 1)
  })
})

test('failed persistence never returns success or sensitive database details', async () => {
  await withFetch(() => json({ code: 'XX000', message: 'database internal secret details' }, 500), async () => {
    const response = await POST(request('/api/feedback', 'POST', payload))
    assert.equal(response.status, 503)
    const body = await response.json()
    assert.ok(body.error)
    assert.ok(!body.id)
    assert.ok(!body.error.includes('internal secret'))
  })
})

test('an uncertain-delivery retry conflict is explicit and does not discard the draft', async () => {
  await withFetch(() => json({ code: '23505' }, 409), async () => {
    const response = await POST(request('/api/feedback', 'POST', payload))
    assert.equal(response.status, 409)
    assert.match((await response.json()).error, /already sent/)
  })
})

test('cross-site writes and invalid categories are rejected before database writes', async () => {
  await withFetch(() => { throw new Error('No DB write expected') }, async () => {
    assert.equal((await POST(request('/api/feedback', 'POST', payload, true, { Origin: 'https://unrelated.invalid' }))).status, 403)
    assert.equal((await POST(request('/api/feedback', 'POST', { ...payload, categories: ['owner'] }))).status, 400)
    assert.equal((await POST(request('/api/feedback', 'POST', { ...payload, message: ' ' }))).status, 400)
    assert.equal((await POST(request('/api/feedback', 'POST', { ...payload, message: 'x'.repeat(20001) }))).status, 400)
    assert.equal((await POST(request('/api/feedback', 'POST', { ...payload, pagePath: '/\\evil.invalid' }))).status, 400)
  })
})

test('owner updates only read/status fields even when content or identity fields are sent', async () => {
  await withFetch((url, init) => {
    if (url.includes('/feedback_owners?')) return json([{ user_id: userId }])
    assert.equal(init.method, 'PATCH')
    const update = JSON.parse(init.body)
    assert.deepEqual(Object.keys(update).sort(), ['read_at', 'status'])
    assert.ok(!Number.isNaN(Date.parse(update.read_at)))
    assert.equal(update.status, 'in_review')
    return json([{ ...row, read_at: update.read_at, status: update.status }])
  }, async () => {
    const response = await detail.PATCH(request('/api/feedback/' + id, 'PATCH', { isRead: true, status: 'in_review', message: 'rewritten', senderEmail: 'fake' }), { params: Promise.resolve({ id }) })
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.message.message, payload.message)
    assert.equal(result.message.senderEmail, user.email)
  })
})

test('access endpoint gets owner membership from the database and never exposes a token', async () => {
  await withFetch(url => {
    if (url.includes('/feedback_owners?')) return json([{ user_id: userId }])
    return new Response(null, { status: 200, headers: { 'Content-Range': '0-0/2' } })
  }, async () => {
    const response = await access.GET(request('/api/feedback/access'))
    assert.deepEqual(await response.json(), { isOwner: true, unreadCount: 2, user: { id: userId, name: 'Feedback QA', email: user.email } })
  })
})
