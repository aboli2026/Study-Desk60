import {
  FileCategory,
  PomodoroSession,
  StickyNoteItem,
  StudyFile,
  extractTimestampFromAny,
  formatDisplayDate,
  toEnglishDigits,
} from '../types';
import { normalizeFileName } from './fileStorage';
import { htmlToCleanPlainText } from './richPaste';
import {
  cleanLessonTitle,
  getSessionTimestampMs,
  isStudySession,
  startOfLocalDay,
  toLocalDayKey,
} from './studyStatsEngine';

export const STICKY_REVIEW_STORAGE_KEY = 'study_sticky_review_schedule_v2';

export const REVIEW_FOLLOWUP_DAYS = [1, 3, 7] as const;
export const MAX_REVIEWS_PER_NOTE = 4; // Initial in New -> +1d (1st) -> +3d (2nd) -> +7d (3rd/final)

export type StickySectionBucket = 'today' | 'new' | 'upcoming';

export interface StickyReviewRecord {
  reviewCount: number; // 0 = new, 1 = +1d scheduled, 2 = +3d scheduled, 3 = +7d scheduled, >=4 = completed
  nextReviewDayKey: string; // YYYY-MM-DD (local)
  lastReviewedDayKey?: string;
  needsRepeat?: boolean;
}

export interface StickyPlanItem {
  key: string;
  stickyId: string;
  fileId: string;
  fileName: string;
  categoryName?: string;
  pageNumber: number;
  title: string;
  previewText: string;
  fullText: string;
  color: string;
  createdDateLabel: string;
  nextReviewDayKey: string;
  nextReviewDateLabel: string;
  reviewStepNumber: number; // 1 = initial, 2 = 1-day review, 3 = 3-day review, 4 = 1-week final review
  reviewCount: number;
  overdueDays: number;
  bucket: StickySectionBucket;
  needsRepeat: boolean;
  lastFileStudyMs: number;
  sticky: StickyNoteItem;
  file: StudyFile;
}

export interface UpcomingWeekDayGroup {
  dayKey: string;
  offsetDays: number; // 1..7
  relativeLabel: string;
  dateLabel: string;
  items: StickyPlanItem[];
}

export interface StickyReviewPlanSnapshot {
  todayDue: StickyPlanItem[];
  newItems: StickyPlanItem[];
  upcomingDays: UpcomingWeekDayGroup[];
  upcomingTotalCount: number;
  completedCount: number;
  totalNotesCount: number;
}

const PERSIAN_FULL_DAY_FMT =
  typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    : null;

const PERSIAN_SHORT_DAY_FMT =
  typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
        month: 'long',
        day: 'numeric',
      })
    : null;

export function addCalendarDays(baseDate: Date, deltaDays: number): Date {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + deltaDays
  );
}

export function parseLocalDayKey(dayKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dayKey || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  return Number.isNaN(d.getTime()) ? null : d;
}

function diffCalendarDays(fromDayStart: Date, toDayStart: Date): number {
  const utcFrom = Date.UTC(
    fromDayStart.getFullYear(),
    fromDayStart.getMonth(),
    fromDayStart.getDate()
  );
  const utcTo = Date.UTC(
    toDayStart.getFullYear(),
    toDayStart.getMonth(),
    toDayStart.getDate()
  );
  return Math.round((utcTo - utcFrom) / 86400000);
}

function formatPersianShortDay(date: Date): string {
  return PERSIAN_SHORT_DAY_FMT
    ? toEnglishDigits(PERSIAN_SHORT_DAY_FMT.format(date))
    : toEnglishDigits(date.toLocaleDateString('fa-IR-u-nu-latn'));
}

function formatPersianWeekdayAndDate(date: Date): string {
  return PERSIAN_FULL_DAY_FMT
    ? toEnglishDigits(PERSIAN_FULL_DAY_FMT.format(date))
    : toEnglishDigits(date.toLocaleDateString('fa-IR-u-nu-latn'));
}

export function formatNextReviewLabel(targetDayKey: string, todayStart: Date): string {
  const target = parseLocalDayKey(targetDayKey);
  if (!target) return 'امروز';
  const offset = diffCalendarDays(todayStart, target);
  if (offset < 0) {
    const overdue = Math.abs(offset);
    return `امروز (${overdue} روز عقب‌افتاده)`;
  }
  if (offset === 0) return `امروز (${formatPersianShortDay(target)})`;
  if (offset === 1) return `فردا (${formatPersianShortDay(target)})`;
  if (offset === 2) return `پس‌فردا (${formatPersianShortDay(target)})`;
  if (offset === 7) return `یک هفته دیگر (${formatPersianShortDay(target)})`;
  return `${offset} روز دیگر (${formatPersianShortDay(target)})`;
}

export function loadStickyReviewRecords(): Record<string, StickyReviewRecord> {
  try {
    const raw = localStorage.getItem(STICKY_REVIEW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, StickyReviewRecord>;
  } catch {
    return {};
  }
}

export function saveStickyReviewRecords(
  records: Record<string, StickyReviewRecord>
): void {
  try {
    localStorage.setItem(STICKY_REVIEW_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Marks a sticky note as reviewed:
 * - From New (0 -> 1) -> schedules 1st follow-up review in 1 day (tomorrow)
 * - 1st review done (1 -> 2) -> schedules 2nd review in 3 days
 * - 2nd review done (2 -> 3) -> schedules 3rd (final) review in 1 week (7 days)
 * - 3rd review done (3 -> 4) -> completes and removes from queue
 */
export function markStickyReviewed(
  records: Record<string, StickyReviewRecord>,
  key: string,
  now: Date = new Date()
): {
  nextRecords: Record<string, StickyReviewRecord>;
  isCompleted: boolean;
  scheduledDays: number;
} {
  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDayKey(todayStart);
  const existing = records[key];

  const nextCount = Math.min(MAX_REVIEWS_PER_NOTE, (existing?.reviewCount || 0) + 1);
  const isCompleted = nextCount >= MAX_REVIEWS_PER_NOTE;
  const scheduledDays = isCompleted ? 0 : REVIEW_FOLLOWUP_DAYS[nextCount - 1];
  const nextDayKey = isCompleted
    ? todayKey
    : toLocalDayKey(addCalendarDays(todayStart, scheduledDays));

  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      reviewCount: nextCount,
      nextReviewDayKey: nextDayKey,
      lastReviewedDayKey: todayKey,
      needsRepeat: false,
    },
  };

  return { nextRecords, isCompleted, scheduledDays };
}

/**
 * Postpones a sticky note's next review by +1 day (tomorrow if today/new, +1 day if upcoming),
 * keeping its review count unchanged.
 */
export function postponeStickyReview(
  records: Record<string, StickyReviewRecord>,
  key: string,
  now: Date = new Date()
): { nextRecords: Record<string, StickyReviewRecord>; targetLabel: string } {
  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDayKey(todayStart);
  const existing = records[key];

  const existingDate =
    existing?.nextReviewDayKey && existing.nextReviewDayKey > todayKey
      ? parseLocalDayKey(existing.nextReviewDayKey) || todayStart
      : todayStart;

  const maxDate = addCalendarDays(todayStart, 7);
  const rawTargetDate = addCalendarDays(existingDate, 1);
  const targetDate =
    diffCalendarDays(todayStart, rawTargetDate) > 7 ? maxDate : rawTargetDate;
  const targetDayKey = toLocalDayKey(targetDate);
  const offset = diffCalendarDays(todayStart, targetDate);

  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      reviewCount: Math.min(existing?.reviewCount || 0, MAX_REVIEWS_PER_NOTE - 1),
      nextReviewDayKey: targetDayKey,
      lastReviewedDayKey: existing?.lastReviewedDayKey,
      needsRepeat: false,
    },
  };

  const targetLabel = offset === 1 ? 'فردا' : formatPersianShortDay(targetDate);

  return { nextRecords, targetLabel };
}

/**
 * Flags a sticky note as needing another review:
 * - If currently in New or Upcoming -> brings it into Today's due queue
 * - If already in Today -> keeps it in the queue for tomorrow (+1 day) without finishing it
 */
export function requestStickyRepeat(
  records: Record<string, StickyReviewRecord>,
  key: string,
  currentBucket: StickySectionBucket,
  now: Date = new Date()
): { nextRecords: Record<string, StickyReviewRecord>; movedTo: 'today' | 'tomorrow' } {
  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDayKey(todayStart);
  const existing = records[key];
  const keptCount = Math.min(existing?.reviewCount || 0, MAX_REVIEWS_PER_NOTE - 1);

  if (currentBucket === 'today') {
    const tomorrowKey = toLocalDayKey(addCalendarDays(todayStart, 1));
    const nextRecords: Record<string, StickyReviewRecord> = {
      ...records,
      [key]: {
        reviewCount: keptCount,
        nextReviewDayKey: tomorrowKey,
        lastReviewedDayKey: existing?.lastReviewedDayKey,
        needsRepeat: true,
      },
    };
    return { nextRecords, movedTo: 'tomorrow' };
  }

  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      reviewCount: keptCount,
      nextReviewDayKey: todayKey,
      lastReviewedDayKey: existing?.lastReviewedDayKey,
      needsRepeat: true,
    },
  };
  return { nextRecords, movedTo: 'today' };
}

/**
 * Lightweight sticky-note review planner (max 2 reviews per note).
 * Completely independent of Pomodoro; uses only sticky notes and non-Pomodoro study sessions.
 */
export function computeStickyReviewPlan(
  sessions: PomodoroSession[],
  files: StudyFile[],
  categories: FileCategory[],
  records: Record<string, StickyReviewRecord>,
  now: Date = new Date()
): StickyReviewPlanSnapshot {
  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDayKey(todayStart);

  // Non-Pomodoro study session activity map per normalized file name
  const lastStudyByFileNorm = new Map<string, number>();
  for (const s of sessions) {
    if (!isStudySession(s)) continue;
    const rawName = (s.fileName || '').trim();
    if (!rawName) continue;
    const ms = getSessionTimestampMs(s);
    if (ms <= 0) continue;
    const norm = normalizeFileName(rawName);
    const prev = lastStudyByFileNorm.get(norm) || 0;
    if (ms > prev) {
      lastStudyByFileNorm.set(norm, ms);
    }
  }

  const categoryById = new Map<string, FileCategory>();
  for (const c of categories) {
    categoryById.set(c.id, c);
  }

  const todayDue: StickyPlanItem[] = [];
  const newItems: StickyPlanItem[] = [];
  const upcomingBuckets = new Map<number, StickyPlanItem[]>();
  for (let d = 1; d <= 7; d += 1) {
    upcomingBuckets.set(d, []);
  }

  let completedCount = 0;
  let totalNotesCount = 0;

  for (const file of files) {
    const stickyNotes = file.stickyNotes || [];
    if (stickyNotes.length === 0) continue;

    const fileNorm = normalizeFileName(file.name);
    const lastFileStudyMs = lastStudyByFileNorm.get(fileNorm) || 0;
    const categoryName = file.category ? categoryById.get(file.category)?.name : undefined;
    const cleanName = cleanLessonTitle(file.name);

    for (const st of stickyNotes) {
      totalNotesCount += 1;
      const key = `sticky::${file.id}::${st.id}`;
      const rec = records[key];
      const reviewCount = rec?.reviewCount || 0;

      // Once a note reaches its 2nd review, its review cycle is finished
      if (reviewCount >= MAX_REVIEWS_PER_NOTE) {
        completedCount += 1;
        continue;
      }

      const needsRepeat = Boolean(rec?.needsRepeat);
      const nextReviewDayKey = rec?.nextReviewDayKey || todayKey;
      const nextReviewDate = parseLocalDayKey(nextReviewDayKey) || todayStart;
      const offsetDays = diffCalendarDays(todayStart, nextReviewDate);

      let bucket: StickySectionBucket;
      if (offsetDays >= 1) {
        bucket = 'upcoming';
      } else if (reviewCount > 0 || needsRepeat) {
        bucket = 'today';
      } else {
        bucket = 'new';
      }

      const plain = htmlToCleanPlainText(st.content || '');
      const title =
        (st.title || '').trim() ||
        plain.split('\n')[0]?.trim().slice(0, 56) ||
        'یادداشت بدون عنوان';
      const previewText = plain || 'بدون متن';

      const createdMs = extractTimestampFromAny(st.id, st.createdAt);
      const createdDateLabel =
        formatDisplayDate(st.createdAt) ||
        (createdMs > 0 ? formatPersianShortDay(new Date(createdMs)) : '');

      const item: StickyPlanItem = {
        key,
        stickyId: st.id,
        fileId: file.id,
        fileName: cleanName,
        categoryName,
        pageNumber: st.pageNumber || 1,
        title,
        previewText,
        fullText: plain,
        color: st.color || '#fef08a',
        createdDateLabel,
        nextReviewDayKey,
        nextReviewDateLabel: formatNextReviewLabel(nextReviewDayKey, todayStart),
        reviewStepNumber: reviewCount + 1,
        reviewCount,
        overdueDays: offsetDays < 0 ? Math.abs(offsetDays) : 0,
        bucket,
        needsRepeat,
        lastFileStudyMs,
        sticky: st,
        file,
      };

      if (bucket === 'today') {
        todayDue.push(item);
      } else if (bucket === 'new') {
        newItems.push(item);
      } else {
        // Clamp any postponed >7 day item into day 7 or show only within 7-day window
        if (offsetDays <= 7) {
          upcomingBuckets.get(offsetDays)?.push(item);
        }
      }
    }
  }

  todayDue.sort((a, b) => {
    if (a.needsRepeat !== b.needsRepeat) return a.needsRepeat ? -1 : 1;
    if (a.overdueDays !== b.overdueDays) return b.overdueDays - a.overdueDays;
    return b.lastFileStudyMs - a.lastFileStudyMs;
  });

  newItems.sort((a, b) => {
    if (a.lastFileStudyMs !== b.lastFileStudyMs) return b.lastFileStudyMs - a.lastFileStudyMs;
    const aMs = extractTimestampFromAny(a.stickyId, a.sticky.createdAt);
    const bMs = extractTimestampFromAny(b.stickyId, b.sticky.createdAt);
    return bMs - aMs;
  });

  const upcomingDays: UpcomingWeekDayGroup[] = [];
  let upcomingTotalCount = 0;

  for (let d = 1; d <= 7; d += 1) {
    const items = upcomingBuckets.get(d) || [];
    if (items.length === 0) continue;
    items.sort((a, b) => b.lastFileStudyMs - a.lastFileStudyMs);
    upcomingTotalCount += items.length;

    const targetDate = addCalendarDays(todayStart, d);
    upcomingDays.push({
      dayKey: toLocalDayKey(targetDate),
      offsetDays: d,
      relativeLabel:
        d === 1
          ? 'فردا'
          : d === 2
          ? 'پس‌فردا'
          : d === 7
          ? 'یک هفته دیگر'
          : `${d} روز دیگر`,
      dateLabel: formatPersianWeekdayAndDate(targetDate),
      items,
    });
  }

  return {
    todayDue,
    newItems,
    upcomingDays,
    upcomingTotalCount,
    completedCount,
    totalNotesCount,
  };
}
