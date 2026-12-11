import {
  DEFAULT_CALENDAR_SOURCE,
  type CalendarContentFields,
  type CalendarSource,
} from './types.js';
import { fetchOneDaily, oneCalendarFields } from './sources.js';
import { existsSync } from 'node:fs';

export async function renderCalendarImage(
  date: string,
  source: CalendarSource = DEFAULT_CALENDAR_SOURCE,
): Promise<Uint8Array> {
  // Load only when configured, so the rest of the bot can boot without a browser.
  // Built output lives in dist/calendar, source lives in calendar/; resolve both.
  const moduleUrl = [
    new URL('../../calendar-studio/renderer.js', import.meta.url),
    new URL('../calendar-studio/renderer.js', import.meta.url),
  ].find((url) => existsSync(url));
  if (!moduleUrl) {
    throw new Error('找不到 calendar-studio/renderer.js，请确认部署包含 calendar-studio 目录');
  }
  const renderer = await import(moduleUrl.href) as {
    generateImage(input: {
      date: string;
      scale: number;
      hitokoto?: boolean;
      fields?: CalendarContentFields;
      hideFields?: string[];
    }): Promise<{ buffer: Uint8Array }>;
  };
  const input = source === 'one'
    ? { date, scale: 1, hitokoto: false, fields: oneCalendarFields(await fetchOneDaily()), hideFields: ['bookTitle'] }
    : { date, scale: 1 };
  const { buffer } = await renderer.generateImage(input);
  return buffer;
}
