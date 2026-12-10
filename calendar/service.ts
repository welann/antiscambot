import { getLocalDate, shouldRunDailyCatchUp } from '../shared/time.js';
import { errorMessage } from '../shared/errors.js';
import type { CalendarRepository } from './repository.js';
import {
  CALENDAR_CAPTION,
  CALENDAR_CRON,
  CALENDAR_TIMEZONE,
  CalendarSendRejectedError,
  type CalendarDeliveryStatus,
  type CalendarResult,
  type CalendarRunOptions,
  type CalendarSource,
  type CalendarTarget,
} from './types.js';

export class CalendarService {
  private running: Promise<CalendarResult> | null = null;

  constructor(
    readonly repository: CalendarRepository,
    private readonly render: (date: string, source: CalendarSource) => Promise<Uint8Array>,
    private readonly send: (target: number, image: Uint8Array, caption: string) => Promise<number>,
  ) {}

  configureAndSend(target: CalendarTarget, now = new Date()): Promise<CalendarResult> {
    if (this.running) throw new Error('日历图片正在发送，请完成后再修改目标频道');
    this.repository.setTarget(target);
    return this.run(now);
  }

  stop(): void {
    if (this.running) throw new Error('日历图片正在发送，请完成后再停用');
    this.repository.stop();
  }

  setSource(source: CalendarSource): void {
    if (this.running) throw new Error('日历图片正在发送，请完成后再修改内容来源');
    this.repository.setSource(source);
  }

  async idle(): Promise<void> {
    await this.running;
  }

  run(now = new Date(), options: CalendarRunOptions = {}): Promise<CalendarResult> {
    if (this.running) return Promise.resolve({ status: 'busy' });
    const { retryUncertain = false, force = false } = options;
    this.running = this.deliver(now, retryUncertain, force).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async deliver(now: Date, retryUncertain: boolean, force: boolean): Promise<CalendarResult> {
    const target = this.repository.getTarget();
    if (!target) return { status: 'not-configured' };
    const date = calendarDate(now);
    const source = this.repository.getSource();
    if (!this.repository.claim(target.chatId, date, retryUncertain, force)) {
      const previous = this.repository.getDelivery(target.chatId, date);
      return {
        status: previous?.status === 'sent' ? 'already-sent' : previous?.status === 'uncertain' ? 'uncertain' : 'busy',
      };
    }

    let sending = false;
    let sentMessageId: number | null = null;
    try {
      const image = await this.render(date, source);
      this.repository.mark(target.chatId, date, 'sending');
      sending = true;
      sentMessageId = await this.send(target.chatId, image, CALENDAR_CAPTION);
      this.repository.mark(target.chatId, date, 'sent', sentMessageId);
      return { status: 'sent' };
    } catch (error) {
      const reason = errorMessage(error);
      const status: CalendarDeliveryStatus = sending && !(error instanceof CalendarSendRejectedError) ? 'uncertain' : 'failed';
      this.repository.mark(target.chatId, date, status, sentMessageId, reason);
      return { status, error: reason };
    }
  }
}

export function calendarDate(now = new Date()): string {
  return getLocalDate(now, CALENDAR_TIMEZONE);
}

export function calendarIsDue(now = new Date()): boolean {
  return shouldRunDailyCatchUp(CALENDAR_CRON, CALENDAR_TIMEZONE, now);
}
