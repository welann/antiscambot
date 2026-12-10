export const CALENDAR_SOURCES = ['hitokoto', 'one'] as const;
export type CalendarSource = (typeof CALENDAR_SOURCES)[number];
export const DEFAULT_CALENDAR_SOURCE: CalendarSource = 'hitokoto';

export function isCalendarSource(value: unknown): value is CalendarSource {
  return typeof value === 'string' && (CALENDAR_SOURCES as readonly string[]).includes(value);
}

export function calendarSourceLabel(source: CalendarSource): string {
  switch (source) {
    case 'one': return 'ONE 一个';
    case 'hitokoto': return '一言';
  }
}

export type OneDaily = {
  title: string;
  content: string;
  textAuthors: string | null;
  pictureAuthor: string | null;
};

export type CalendarContentFields = {
  quote: string;
  bookTitle: string;
  author: string;
  footer?: string;
};

export function oneCalendarFields(one: OneDaily): CalendarContentFields {
  const fields: CalendarContentFields = {
    quote: one.content,
    bookTitle: one.title ? `ONE · ${one.title}` : 'ONE · 一个',
    author: one.textAuthors ?? '佚名',
  };
  if (one.pictureAuthor) fields.footer = one.pictureAuthor;
  return fields;
}

const ONE_BASE = 'https://app.wufazhuce.com';
const ONE_TIMEOUT_MS = 20_000;
const ONE_USER_AGENT = 'Mozilla/5.0';

type OneFetchOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function sessionCookie(headers: Headers): string {
  const cookies = headers.getSetCookie?.() ?? [];
  const pairs = cookies
    .map((cookie) => cookie.split(';', 1)[0]?.trim() ?? '')
    .filter(Boolean);
  if (!pairs.length) {
    const raw = headers.get('set-cookie');
    const session = raw?.match(/PHPSESSID=[^;,\s]+/)?.[0];
    if (session) pairs.push(session);
  }
  return pairs.join('; ');
}

async function oneRequest(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error(`ONE 请求超时（${timeoutMs} ms）`);
    }
    throw new Error(`获取 ONE 失败：${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

export async function fetchOneDaily(options: OneFetchOptions = {}): Promise<OneDaily> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? ONE_TIMEOUT_MS;
  const page = await oneRequest(fetchImpl, `${ONE_BASE}/one`, { 'User-Agent': ONE_USER_AGENT }, timeoutMs);
  if (!page.ok) throw new Error(`ONE 页面返回 HTTP ${page.status}`);
  const html = await page.text();
  const token = /One\.token\s*=\s*['"]([^'"]+)['"]/.exec(html)?.[1];
  if (!token) throw new Error('ONE 页面缺少 token，接口可能已变更');
  // Cookie and token only work as a pair; both come from the same page load.
  const cookie = sessionCookie(page.headers);
  if (!cookie) throw new Error('ONE 页面未返回会话 Cookie，接口可能已变更');

  const list = await oneRequest(
    fetchImpl,
    `${ONE_BASE}/one/ajaxlist/0?_token=${encodeURIComponent(token)}`,
    { 'User-Agent': ONE_USER_AGENT, Cookie: cookie },
    timeoutMs,
  );
  if (!list.ok) throw new Error(`ONE 接口返回 HTTP ${list.status}`);
  const body = await list.text();
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('ONE 接口返回的不是有效 JSON，接口可能已变更');
  }
  const response = isObject(payload) ? payload : null;
  if (!response || response.res !== 0) {
    const reason = textValue(response?.msg) || '未知错误';
    throw new Error(`ONE 接口返回失败：${reason}`);
  }
  const entries = Array.isArray(response.data) ? response.data : [];
  const today = isObject(entries[0]) ? entries[0] : null;
  if (!today) throw new Error('ONE 接口没有返回今日内容');
  const content = textValue(today.content);
  if (!content) throw new Error('ONE 今日内容缺少正文');
  return {
    title: textValue(today.title),
    content,
    textAuthors: textValue(today.text_authors) || null,
    pictureAuthor: textValue(today.picture_author) || null,
  };
}
