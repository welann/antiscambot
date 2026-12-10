import type { KeywordStore } from "../storage/keywords.js";
import type { AdminStore } from "../storage/admins.js";
import type { DigestRepository } from "../digest/repository.js";
import type { DigestService } from "../digest/service.js";
import type { CalendarService } from "../calendar/service.js";

export interface BotServices {
  keywords: KeywordStore;
  admins: AdminStore;
  digestRepository: DigestRepository;
  digestService: DigestService;
  calendarService: CalendarService;
}
