import {
  DEFAULT_CALENDAR_SOURCE,
  type CalendarContentFields,
  type CalendarSource,
} from './types.js';
import { fetchOneDaily, oneCalendarFields } from './sources.js';

export async function renderCalendarImage(
  date: string,
  source: CalendarSource = DEFAULT_CALENDAR_SOURCE,
): Promise<Uint8Array> {
  // Load only when configured, so the rest of the bot can boot without a browser.
  const moduleUrl = new URL('../../calendar-studio/renderer.js', import.meta.url).href;
  const renderer = await import(moduleUrl) as {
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
