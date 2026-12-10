import type { Context } from "grammy";
import type { AdminStore } from "../storage/admins.js";

export interface Permissions {
  canManageKeywords(ctx: Context): Promise<boolean>;
  canManageChannels(ctx: Context): boolean;
  rejectUnauthorizedChannelCommand(ctx: Context): Promise<boolean>;
}

export function createPermissions(admins: Pick<AdminStore, "isGlobal">): Permissions {
  async function canManageKeywords(ctx: Context): Promise<boolean> {
    const from = ctx.from;
    if (!from) return false;
    if (admins.isGlobal(from.id)) return true;

    const chat = ctx.chat;
    if (!chat) return false;
    if (chat.type !== "group" && chat.type !== "supergroup") return false;

    try {
      const chatAdmins = await ctx.api.getChatAdministrators(chat.id);
      return chatAdmins.some((member) => member.user.id === from.id);
    } catch {
      return false;
    }
  }

  function canManageChannels(ctx: Context): boolean {
    return (
      ctx.chat?.type === "private" &&
      !!ctx.from &&
      admins.isGlobal(ctx.from.id)
    );
  }

  async function rejectUnauthorizedChannelCommand(ctx: Context): Promise<boolean> {
    if (canManageChannels(ctx)) return false;
    await ctx.reply("无权限：频道配置只能由全局管理员在 Bot 私聊中操作。");
    return true;
  }

  return { canManageKeywords, canManageChannels, rejectUnauthorizedChannelCommand };
}
