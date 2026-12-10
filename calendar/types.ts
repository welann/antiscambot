const CALENDAR_SOURCES = ['hitokoto', 'one'] as const;
export type CalendarSource = (typeof CALENDAR_SOURCES)[number];
export const DEFAULT_CALENDAR_SOURCE: CalendarSource = 'hitokoto';

export function isCalendarSource(value: unknown): value is CalendarSource {
  return typeof value === 'string' && (CALENDAR_SOURCES as readonly string[]).includes(value);
}

export const CALENDAR_CRON = '0 8 * * *';
export const CALENDAR_TIMEZONE = 'Asia/Shanghai';
export const CALENDAR_CAPTION = '#布告栏';

export type CalendarTarget = { chatId: number; title: string };

export type CalendarDeliveryStatus = 'rendering' | 'sending' | 'sent' | 'failed' | 'uncertain';

export type CalendarDelivery = {
  chat_id: number;
  local_date: string;
  status: CalendarDeliveryStatus;
  message_id: number | null;
  error: string | null;
};

export type CalendarResult = {
  status: 'sent' | 'already-sent' | 'not-configured' | 'busy' | 'failed' | 'uncertain';
  error?: string;
};

// Telegram returned an explicit rejection: the request did not create a message.
export class CalendarSendRejectedError extends Error {}

export type CalendarRunOptions = {
  // Manual retry of a send whose outcome is unknown (the bot never retries those on its own).
  retryUncertain?: boolean;
  // Manual resend: send a fresh photo even if today's edition already went out.
  force?: boolean;
};

export type OneDaily = {
  content: string;
  textAuthors: string | null;
};

export type CalendarContentFields = {
  quote: string;
  author: string;
};
