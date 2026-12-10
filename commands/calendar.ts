import type { Bot } from "grammy";
import type { BotServices } from "../app/services.js";
import type { Permissions } from "../app/permissions.js";
import { calendarDate } from "../calendar/service.js";
import { CALENDAR_DELIVERY_STATUS_LABELS, formatCalendarResult } from "../calendar/formatting.js";
import { calendarSourceLabel } from "../calendar/sources.js";
import { isCalendarSource, type CalendarSource } from "../calendar/types.js";
import { createChannelResolver } from "../app/channels.js";
import { errorMessage } from "../shared/errors.js";

const SOURCE_CALLBACK_PREFIX = "calendar-source:";

function sourceSelectionText(current: CalendarSource, hasTarget: boolean): string {
  return [
    "每日布告栏内容来源",
    `当前：${calendarSourceLabel(current)}`,
    "",
    "- 一言：随机摘句",
    "- ONE 一个：wufazhuce.com 当天内容，取正文与作者填入原模板",
    "",
    "点击按钮切换，下一次发送生效。",
    ...(hasTarget ? [] : ["", "布告栏频道尚未设置，请先使用 /setcalendartarget。"]),
  ].join("\n");
}

function sourceSelectionKeyboard(current: CalendarSource) {
  return {
    inline_keyboard: [[
      { text: `${current === "hitokoto" ? "✅ " : ""}一言`, callback_data: `${SOURCE_CALLBACK_PREFIX}hitokoto` },
      { text: `${current === "one" ? "✅ " : ""}ONE 一个`, callback_data: `${SOURCE_CALLBACK_PREFIX}one` },
    ]],
  };
}

export function registerCalendarCommands(bot: Bot, services: Pick<BotServices, "calendarService">, permissions: Permissions): void {
  const resolveManagedChannel = createChannelResolver(bot);

  bot.command("setcalendartarget", async (ctx) => {
    if (await permissions.rejectUnauthorizedChannelCommand(ctx)) return;
    const links = ctx.match.trim().split(/\s+/).filter(Boolean);
    if (links.length !== 1) return ctx.reply("用法：/setcalendartarget <目标频道任意帖子链接>");
    try {
      const channel = await resolveManagedChannel(links[0]!, true);
      const task = services.calendarService.configureAndSend({ chatId: channel.chatId, title: channel.title });
      const result = await task;
      return ctx.reply(`已设置布告栏频道：${channel.title} (${channel.chatId})\n${formatCalendarResult(result)}\n当前内容来源：${calendarSourceLabel(services.calendarService.repository.getSource())}（可用 /calendarsource 切换）\n此后每天北京时间 08:00 发送新日历。`);
    } catch (error) {
      return ctx.reply(`设置布告栏频道失败：${errorMessage(error)}`);
    }
  });

  bot.command("calendarstatus", async (ctx) => {
    if (await permissions.rejectUnauthorizedChannelCommand(ctx)) return;
    const repository = services.calendarService.repository;
    const target = repository.getTarget();
    if (!target) return ctx.reply("未设置布告栏频道。使用 /setcalendartarget <频道帖子链接> 开启。");
    const delivery = repository.getDelivery(target.chatId, calendarDate());
    const status = delivery ? CALENDAR_DELIVERY_STATUS_LABELS[delivery.status] : "尚未发送";
    return ctx.reply(`布告栏频道：${target.title} (${target.chatId})\n内容来源：${calendarSourceLabel(repository.getSource())}（/calendarsource 切换）\n时间：每天北京时间 08:00\n图片说明：#布告栏\n今日状态：${status}${delivery?.error ? `\n原因：${delivery.error}` : ""}`);
  });

  bot.command("calendarnow", async (ctx) => {
    if (await permissions.rejectUnauthorizedChannelCommand(ctx)) return;
    const result = await services.calendarService.run(new Date(), { retryUncertain: true, force: true });
    return ctx.reply(formatCalendarResult(result, true));
  });

  bot.command("stopcalendar", async (ctx) => {
    if (await permissions.rejectUnauthorizedChannelCommand(ctx)) return;
    try {
      services.calendarService.stop();
      return ctx.reply("已停用自动日历发送。历史记录和内容来源设置保留，可用 /setcalendartarget 重新开启。");
    } catch (error) {
      return ctx.reply(errorMessage(error));
    }
  });

  bot.command("calendarsource", async (ctx) => {
    if (await permissions.rejectUnauthorizedChannelCommand(ctx)) return;
    const repository = services.calendarService.repository;
    const current = repository.getSource();
    return ctx.reply(sourceSelectionText(current, repository.getTarget() !== null), {
      reply_markup: sourceSelectionKeyboard(current),
    });
  });

  bot.callbackQuery(/^calendar-source:(hitokoto|one)$/, async (ctx) => {
    if (!permissions.canManageChannels(ctx)) {
      await ctx.answerCallbackQuery({ text: "无权限：内容来源只能由全局管理员在 Bot 私聊中设置。", show_alert: true });
      return;
    }
    const source = ctx.match?.[1];
    if (!isCalendarSource(source)) {
      await ctx.answerCallbackQuery({ text: "未知的内容来源。", show_alert: true });
      return;
    }
    const repository = services.calendarService.repository;
    if (repository.getSource() === source) {
      await ctx.answerCallbackQuery({ text: `当前已是 ${calendarSourceLabel(source)}` });
      return;
    }
    try {
      services.calendarService.setSource(source);
    } catch (error) {
      await ctx.answerCallbackQuery({
        text: errorMessage(error),
        show_alert: true,
      });
      return;
    }
    await ctx.answerCallbackQuery({ text: `已切换为 ${calendarSourceLabel(source)}` });
    try {
      await ctx.editMessageText(sourceSelectionText(source, repository.getTarget() !== null), {
        reply_markup: sourceSelectionKeyboard(source),
      });
    } catch (error) {
      console.error("[calendar] 更新内容来源按钮失败：", error);
    }
  });
}
