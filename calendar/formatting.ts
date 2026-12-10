import type { CalendarDeliveryStatus, CalendarResult } from './types.js';

export const CALENDAR_DELIVERY_STATUS_LABELS: Record<CalendarDeliveryStatus, string> = {
  rendering: '生成中',
  sending: '发送中',
  sent: '已发送',
  failed: '失败，可手动补发',
  uncertain: '结果不明，请检查频道后再手动补发',
};

export function formatCalendarResult(result: CalendarResult, forced = false): string {
  switch (result.status) {
    case 'sent':
      return forced
        ? '已重新发送今日日历，图片说明为 #布告栏。频道里若已有今日日历会出现重复。'
        : '今日日历已发送，图片说明为 #布告栏。';
    case 'already-sent':
      return '该频道今天已发送日历，不重复发送。';
    case 'not-configured':
      return '尚未设置布告栏频道，请先使用 /setcalendartarget <频道帖子链接>。';
    case 'busy':
      return '日历图片正在生成或发送，请稍后查看。';
    case 'failed':
      return `日历发送失败：${result.error ?? '未知错误'}。配置已保留，可用 /calendarnow 重试。`;
    case 'uncertain':
      return `上次发送结果不明，请先检查频道。确认未收到后，可用 /calendarnow 手动补发。${result.error ? `\n原因：${result.error}` : ''}`;
  }
}
