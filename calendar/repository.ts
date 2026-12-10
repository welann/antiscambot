import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  DEFAULT_CALENDAR_SOURCE,
  isCalendarSource,
  type CalendarDelivery,
  type CalendarDeliveryStatus,
  type CalendarSource,
  type CalendarTarget,
} from './types.js';

export class CalendarRepository {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS calendar_config (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        chat_id INTEGER NOT NULL, title TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS calendar_deliveries (
        chat_id INTEGER NOT NULL, local_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('rendering','sending','sent','failed','uncertain')),
        message_id INTEGER, error TEXT,
        PRIMARY KEY(chat_id, local_date)
      );
      CREATE TABLE IF NOT EXISTS calendar_settings (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        source TEXT NOT NULL DEFAULT 'hitokoto'
      );
      INSERT OR IGNORE INTO calendar_settings(singleton, source) VALUES(1, 'hitokoto');`);
    // A render can safely restart. A send interrupted after dispatch may have succeeded.
    this.db.exec(`UPDATE calendar_deliveries SET status='failed', error='生成图片时 Bot 重启，可重试'
      WHERE status='rendering';
      UPDATE calendar_deliveries SET status='uncertain', error='发送过程中 Bot 重启，请先检查频道'
      WHERE status='sending';`);
  }

  close(): void {
    this.db.close();
  }

  getTarget(): CalendarTarget | null {
    const row = this.db.prepare('SELECT chat_id, title FROM calendar_config WHERE singleton=1').get();
    return row ? { chatId: Number(row.chat_id), title: String(row.title) } : null;
  }

  setTarget(target: CalendarTarget): void {
    this.db.prepare(`INSERT INTO calendar_config VALUES(1,?,?)
      ON CONFLICT(singleton) DO UPDATE SET chat_id=excluded.chat_id,title=excluded.title`).run(target.chatId, target.title);
  }

  stop(): void {
    this.db.exec('DELETE FROM calendar_config');
  }

  getSource(): CalendarSource {
    const row = this.db.prepare('SELECT source FROM calendar_settings WHERE singleton=1').get();
    const source = row?.source;
    return isCalendarSource(source) ? source : DEFAULT_CALENDAR_SOURCE;
  }

  setSource(source: CalendarSource): void {
    this.db.prepare(`INSERT INTO calendar_settings(singleton, source) VALUES(1, ?)
      ON CONFLICT(singleton) DO UPDATE SET source=excluded.source`).run(source);
  }

  getDelivery(chatId: number, date: string): CalendarDelivery | null {
    return (this.db.prepare('SELECT * FROM calendar_deliveries WHERE chat_id=? AND local_date=?').get(chatId, date) as CalendarDelivery | undefined) ?? null;
  }

  claim(chatId: number, date: string, retryUncertain: boolean, force = false): boolean {
    // A forced resend takes over today's record whatever it holds, so the day gets a new photo.
    if (force) {
      this.db.prepare(`INSERT INTO calendar_deliveries(chat_id, local_date, status) VALUES(?,?,'rendering')
        ON CONFLICT(chat_id, local_date) DO UPDATE SET status='rendering',message_id=NULL,error=NULL`).run(chatId, date);
      return true;
    }
    const result = this.db.prepare(`INSERT INTO calendar_deliveries(chat_id, local_date, status) VALUES(?,?,'rendering')
      ON CONFLICT(chat_id, local_date) DO UPDATE SET status='rendering',error=NULL
      WHERE calendar_deliveries.status='failed' OR (?=1 AND calendar_deliveries.status='uncertain')`).run(chatId, date, Number(retryUncertain));
    return Number(result.changes) === 1;
  }

  mark(
    chatId: number,
    date: string,
    status: CalendarDeliveryStatus,
    messageId: number | null = null,
    error: string | null = null,
  ): void {
    this.db.prepare('UPDATE calendar_deliveries SET status=?, message_id=?, error=? WHERE chat_id=? AND local_date=?').run(status, messageId, error, chatId, date);
  }
}
