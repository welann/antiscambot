import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchOneDaily, oneCalendarFields } from '../calendar.js';

const onePage = '<script>One.token = \'token-123\';</script>';
const onePayload = {
  res: 0,
  data: [{
    id: '5320',
    date: '2026 / 12 / 10',
    title: 'VOL.5178',
    content: '经历了种种人生沉浮之后，我认识到，没有他救，只有自救。',
    text_authors: '李小龙',
    picture_author: '摄影 | Jjuxnpi',
  }],
};

function fakeResponse(body: string, status = 200, setCookies: string[] = []): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    headers: {
      getSetCookie: () => setCookies,
      get: () => null,
    },
  } as unknown as Response;
}

function fakeFetch(page: Response, list?: Response): typeof fetch {
  return (async (input: string | URL | Request) => {
    return String(input).endsWith('/one') ? page : list ?? fakeResponse('');
  }) as typeof fetch;
}

test('ONE source pairs the page token with its session cookie', async () => {
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    return url.endsWith('/one')
      ? fakeResponse(onePage, 200, ['PHPSESSID=session-id; path=/; HttpOnly'])
      : fakeResponse(JSON.stringify(onePayload));
  }) as typeof fetch;

  const one = await fetchOneDaily({ fetchImpl, timeoutMs: 1_000 });

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.url, 'https://app.wufazhuce.com/one');
  assert.equal(new Headers(requests[0]?.init?.headers).get('user-agent'), 'Mozilla/5.0');
  assert.equal(requests[1]?.url, 'https://app.wufazhuce.com/one/ajaxlist/0?_token=token-123');
  assert.equal(new Headers(requests[1]?.init?.headers).get('cookie'), 'PHPSESSID=session-id');
  assert.ok(requests.every(({ init }) => init?.signal instanceof AbortSignal));
  assert.deepEqual(one, {
    title: 'VOL.5178',
    content: '经历了种种人生沉浮之后，我认识到，没有他救，只有自救。',
    textAuthors: '李小龙',
    pictureAuthor: '摄影 | Jjuxnpi',
  });
  assert.deepEqual(oneCalendarFields(one), {
    quote: one.content,
    bookTitle: 'ONE · VOL.5178',
    author: '李小龙',
    footer: '摄影 | Jjuxnpi',
  });
});

test('ONE source reports missing token, cookie, HTTP, JSON and content errors', async () => {
  await assert.rejects(fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse('<html></html>')) }), /token/);
  await assert.rejects(fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse(onePage)) }), /Cookie/);
  await assert.rejects(fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse('', 500)) }), /HTTP 500/);
  await assert.rejects(
    fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse(onePage, 200, ['PHPSESSID=x']), fakeResponse('', 503)) }),
    /HTTP 503/,
  );
  await assert.rejects(
    fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse(onePage, 200, ['PHPSESSID=x']), fakeResponse('{"res":-99,"msg":"page error"}')) }),
    /page error/,
  );
  await assert.rejects(
    fetchOneDaily({ fetchImpl: fakeFetch(fakeResponse(onePage, 200, ['PHPSESSID=x']), fakeResponse('not json')) }),
    /JSON/,
  );
  await assert.rejects(
    fetchOneDaily({
      fetchImpl: fakeFetch(
        fakeResponse(onePage, 200, ['PHPSESSID=x']),
        fakeResponse(JSON.stringify({ res: 0, data: [{ content: '   ' }] })),
      ),
    }),
    /正文/,
  );
  await assert.rejects(
    fetchOneDaily({
      fetchImpl: (async () => { throw new DOMException('timeout', 'TimeoutError'); }) as typeof fetch,
      timeoutMs: 100,
    }),
    /超时/,
  );
  assert.deepEqual(oneCalendarFields({ title: '', content: '一句话。', textAuthors: null, pictureAuthor: null }), {
    quote: '一句话。',
    bookTitle: 'ONE · 一个',
    author: '佚名',
  });
});
