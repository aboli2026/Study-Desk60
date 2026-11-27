import { FileCategory, PomodoroSession, StudyFile, toEnglishDigits } from '../types';
import { normalizeFileName } from './fileStorage';

export interface SubjectShareItem {
  key: string;
  title: string;
  categoryName?: string;
  minutes: number;
  sessionCount: number;
  sharePercent: number;
  file?: StudyFile;
}

export interface DailyStudyStats {
  dateLabel: string;
  totalMinutes: number;
  sessionCount: number;
  averageSessionMinutes: number;
  subjectShares: SubjectShareItem[];
}

export interface WeeklyDayPoint {
  dayKey: string;
  weekdayShort: string;
  weekdayLabel: string;
  dateLabel: string;
  minutes: number;
  sessionCount: number;
  isToday: boolean;
}

export interface WeeklyComparison {
  previousMinutes: number;
  previousSessions: number;
  deltaMinutes: number;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat' | 'insufficient';
  summaryLabel: string;
}

export interface WeeklyStudyStats {
  dateRangeLabel: string;
  totalMinutes: number;
  sessionCount: number;
  dailyPoints: WeeklyDayPoint[];
  subjectShares: SubjectShareItem[];
  comparison: WeeklyComparison;
}

export interface StudyStreakStats {
  currentStreak: number;
  studiedToday: boolean;
}

const PERSIAN_WEEKDAYS = [
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
  'شنبه',
];

const PERSIAN_SHORT_DATE =
  typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('fa-IR-u-nu-latn', { month: 'long', day: 'numeric' })
    : null;

const PERSIAN_FULL_DATE =
  typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    : null;

export function toEnDigits(value: number | string): string {
  return toEnglishDigits(value);
}

export function formatDurationPersian(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe === 0) return '0 دقیقه';
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} دقیقه`;
  if (mins === 0) return `${hours} ساعت`;
  return `${hours} ساعت و ${mins} دقیقه`;
}

export function formatCompactMinutesPersian(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe === 0) return '0';
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}د`;
  if (mins === 0) return `${hours}س`;
  return `${hours}س ${mins}د`;
}

export function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function cleanLessonTitle(name: string): string {
  const cleaned = (name || '')
    .replace(/\.(pdf|txt|md|json)$/i, '')
    .trim();
  return cleaned || 'مطالعه آزاد';
}

/**
 * Strictly includes ONLY study sessions (file-study / app-usage)
 * and excludes all Pomodoro timer sessions (focus / short-break / long-break).
 */
export function isStudySession(session: PomodoroSession): boolean {
  if (!session || typeof session.durationMinutes !== 'number' || session.durationMinutes <= 0) {
    return false;
  }
  if (session.source === 'pomodoro') return false;
  const t = String(session.type || '').toLowerCase();
  if (t === 'focus' || t === 'short-break' || t === 'long-break') return false;
  return (
    t === 'file-study' ||
    t === 'app-usage' ||
    session.source === 'file' ||
    session.source === 'app'
  );
}

export function getSessionTimestampMs(session: PomodoroSession): number {
  if (typeof session.createdAt === 'number' && Number.isFinite(session.createdAt) && session.createdAt > 0) {
    return session.createdAt;
  }
  if (session.timestamp) {
    const parsed = Date.parse(session.timestamp);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  const idNum = Number(String(session.id || '').replace(/^study-/, ''));
  if (Number.isFinite(idNum) && idNum > 1000000000000) return idNum;
  return 0;
}

function formatShortDate(date: Date): string {
  if (PERSIAN_SHORT_DATE) {
    return toEnglishDigits(PERSIAN_SHORT_DATE.format(date));
  }
  return toEnglishDigits(date.toLocaleDateString('fa-IR-u-nu-latn'));
}

function formatFullDate(date: Date): string {
  if (PERSIAN_FULL_DATE) {
    return toEnglishDigits(PERSIAN_FULL_DATE.format(date));
  }
  return toEnglishDigits(date.toLocaleDateString('fa-IR-u-nu-latn'));
}

function buildSubjectShares(
  studySessions: PomodoroSession[],
  files: StudyFile[],
  categories: FileCategory[],
  totalMinutes: number
): SubjectShareItem[] {
  if (studySessions.length === 0 || totalMinutes <= 0) return [];

  const fileByNormalizedName = new Map<string, StudyFile>();
  for (const f of files) {
    fileByNormalizedName.set(normalizeFileName(f.name), f);
  }

  const categoryById = new Map<string, FileCategory>();
  for (const c of categories) {
    categoryById.set(c.id, c);
  }

  const grouped = new Map<
    string,
    {
      title: string;
      categoryName?: string;
      minutes: number;
      sessionCount: number;
      file?: StudyFile;
    }
  >();

  for (const s of studySessions) {
    const rawFileName = (s.fileName || '').trim();
    const key = rawFileName ? `file::${normalizeFileName(rawFileName)}` : 'general::study';
    const matchedFile = rawFileName ? fileByNormalizedName.get(normalizeFileName(rawFileName)) : undefined;
    const categoryName = matchedFile?.category
      ? categoryById.get(matchedFile.category)?.name
      : undefined;
    const title = rawFileName ? cleanLessonTitle(rawFileName) : 'مطالعه آزاد و یادداشت';

    const existing = grouped.get(key);
    if (existing) {
      existing.minutes += Math.max(0, s.durationMinutes);
      existing.sessionCount += 1;
      if (!existing.file && matchedFile) existing.file = matchedFile;
      if (!existing.categoryName && categoryName) existing.categoryName = categoryName;
    } else {
      grouped.set(key, {
        title,
        categoryName,
        minutes: Math.max(0, s.durationMinutes),
        sessionCount: 1,
        file: matchedFile,
      });
    }
  }

  return Array.from(grouped.entries())
    .map(([key, item]) => ({
      key,
      title: item.title,
      categoryName: item.categoryName,
      minutes: Math.round(item.minutes),
      sessionCount: item.sessionCount,
      sharePercent: Math.max(1, Math.round((item.minutes / totalMinutes) * 100)),
      file: item.file,
    }))
    .filter((item) => item.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes || b.sessionCount - a.sessionCount);
}

export function computeDailyStudyStats(
  sessions: PomodoroSession[],
  files: StudyFile[],
  categories: FileCategory[],
  now: Date = new Date()
): DailyStudyStats {
  const todayKey = toLocalDayKey(now);
  const todaySessions = sessions.filter((s) => {
    if (!isStudySession(s)) return false;
    const ms = getSessionTimestampMs(s);
    if (ms <= 0) return false;
    return toLocalDayKey(new Date(ms)) === todayKey;
  });

  const totalMinutes = Math.round(
    todaySessions.reduce((acc, s) => acc + Math.max(0, s.durationMinutes), 0)
  );
  const sessionCount = todaySessions.length;
  const averageSessionMinutes = sessionCount > 0 ? Math.round(totalMinutes / sessionCount) : 0;

  return {
    dateLabel: formatFullDate(now),
    totalMinutes,
    sessionCount,
    averageSessionMinutes,
    subjectShares: buildSubjectShares(todaySessions, files, categories, totalMinutes),
  };
}

export function computeWeeklyStudyStats(
  sessions: PomodoroSession[],
  files: StudyFile[],
  categories: FileCategory[],
  now: Date = new Date()
): WeeklyStudyStats {
  const todayStart = startOfLocalDay(now);
  const y = todayStart.getFullYear();
  const m = todayStart.getMonth();
  const d0 = todayStart.getDate();

  const currentWindowStart = new Date(y, m, d0 - 6);
  const prevWindowStart = new Date(y, m, d0 - 13);
  const tomorrowStart = new Date(y, m, d0 + 1);

  const dayBuckets = new Map<string, { minutes: number; sessionCount: number }>();
  const dailyPoints: WeeklyDayPoint[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(y, m, d0 - offset);
    const key = toLocalDayKey(d);
    dayBuckets.set(key, { minutes: 0, sessionCount: 0 });
    const weekday = PERSIAN_WEEKDAYS[d.getDay()];
    dailyPoints.push({
      dayKey: key,
      weekdayShort: offset === 0 ? 'امروز' : weekday,
      weekdayLabel: weekday,
      dateLabel: formatShortDate(d),
      minutes: 0,
      sessionCount: 0,
      isToday: offset === 0,
    });
  }

  const currentWeekSessions: PomodoroSession[] = [];
  let previousMinutes = 0;
  let previousSessions = 0;

  const currentStartMs = currentWindowStart.getTime();
  const prevStartMs = prevWindowStart.getTime();
  const tomorrowStartMs = tomorrowStart.getTime();

  for (const s of sessions) {
    if (!isStudySession(s)) continue;
    const ms = getSessionTimestampMs(s);
    if (ms <= 0 || ms >= tomorrowStartMs) continue;

    if (ms >= currentStartMs) {
      currentWeekSessions.push(s);
      const key = toLocalDayKey(new Date(ms));
      const bucket = dayBuckets.get(key);
      if (bucket) {
        bucket.minutes += Math.max(0, s.durationMinutes);
        bucket.sessionCount += 1;
      }
    } else if (ms >= prevStartMs) {
      previousMinutes += Math.max(0, s.durationMinutes);
      previousSessions += 1;
    }
  }

  for (const pt of dailyPoints) {
    const bucket = dayBuckets.get(pt.dayKey);
    if (bucket) {
      pt.minutes = Math.round(bucket.minutes);
      pt.sessionCount = bucket.sessionCount;
    }
  }

  const totalMinutes = Math.round(
    currentWeekSessions.reduce((acc, s) => acc + Math.max(0, s.durationMinutes), 0)
  );
  const sessionCount = currentWeekSessions.length;
  previousMinutes = Math.round(previousMinutes);

  let direction: WeeklyComparison['direction'] = 'insufficient';
  let deltaPercent: number | null = null;
  const deltaMinutes = totalMinutes - previousMinutes;
  let summaryLabel = 'هفته قبل نشستی ثبت نشده است';

  if (previousMinutes > 0) {
    deltaPercent = Math.round((Math.abs(deltaMinutes) / previousMinutes) * 100);
    if (deltaMinutes > 0) {
      direction = 'up';
      summaryLabel = `${deltaPercent}% بیشتر از هفته قبل`;
    } else if (deltaMinutes < 0) {
      direction = 'down';
      summaryLabel = `${deltaPercent}% کمتر از هفته قبل`;
    } else {
      direction = 'flat';
      summaryLabel = 'برابر با هفته قبل';
    }
  } else if (totalMinutes > 0) {
    direction = 'insufficient';
    summaryLabel = 'نخستین هفته دارای نشست مطالعه';
  }

  return {
    dateRangeLabel: `${formatShortDate(currentWindowStart)} تا ${formatShortDate(todayStart)}`,
    totalMinutes,
    sessionCount,
    dailyPoints,
    subjectShares: buildSubjectShares(currentWeekSessions, files, categories, totalMinutes),
    comparison: {
      previousMinutes,
      previousSessions,
      deltaMinutes,
      deltaPercent,
      direction,
      summaryLabel,
    },
  };
}

export function computeStudyStreak(
  sessions: PomodoroSession[],
  now: Date = new Date()
): StudyStreakStats {
  const studiedDays = new Set<string>();

  for (const s of sessions) {
    if (!isStudySession(s)) continue;
    const ms = getSessionTimestampMs(s);
    if (ms <= 0) continue;
    studiedDays.add(toLocalDayKey(new Date(ms)));
  }

  const todayStart = startOfLocalDay(now);
  const y = todayStart.getFullYear();
  const m = todayStart.getMonth();
  const d0 = todayStart.getDate();

  const todayKey = toLocalDayKey(todayStart);
  const studiedToday = studiedDays.has(todayKey);

  const yesterdayKey = toLocalDayKey(new Date(y, m, d0 - 1));
  if (!studiedToday && !studiedDays.has(yesterdayKey)) {
    return { currentStreak: 0, studiedToday: false };
  }

  let offset = studiedToday ? 0 : 1;
  let currentStreak = 0;

  while (studiedDays.has(toLocalDayKey(new Date(y, m, d0 - offset)))) {
    currentStreak += 1;
    offset += 1;
  }

  return { currentStreak, studiedToday };
}
