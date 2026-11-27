import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart2,
  CalendarCheck,
  Clock,
  Flame,
  Layers,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { FileCategory, PomodoroSession, StudyFile } from '../types';
import {
  SubjectShareItem,
  computeDailyStudyStats,
  computeStudyStreak,
  computeWeeklyStudyStats,
  formatDurationPersian,
} from '../utils/studyStatsEngine';
import { StudyLineChart } from './StudyLineChart';
import { ReviewPlanTab } from './ReviewPlanTab';

interface AnalyticsViewProps {
  sessions: PomodoroSession[];
  files: StudyFile[];
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
}

type MainAnalyticsTab = 'stats' | 'plan';
type StatsPeriod = 'daily' | 'weekly';

const DAILY_GOAL_STORAGE_KEY = 'study_daily_goal_minutes';
const DEFAULT_DAILY_GOAL_MINUTES = 240; // 4 hours
const DAILY_GOAL_PRESETS = [120, 180, 240, 360, 480];

function loadDailyGoalMinutes(): number {
  try {
    const raw = localStorage.getItem(DAILY_GOAL_STORAGE_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL_MINUTES;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 1440) {
      return Math.round(parsed);
    }
    return DEFAULT_DAILY_GOAL_MINUTES;
  } catch {
    return DEFAULT_DAILY_GOAL_MINUTES;
  }
}

function loadCategoriesFromStorage(): FileCategory[] {
  try {
    const raw = localStorage.getItem('study_file_categories');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const SubjectShareList: React.FC<{
  title: string;
  items: SubjectShareItem[];
  emptyMessage: string;
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
}> = ({ title, items, emptyMessage, onOpenFileAtPage }) => {
  return (
    <section className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-neutral-900">{title}</h2>
        {items.length > 0 && (
          <span className="text-xs font-medium text-neutral-500 tabular-nums">
            {items.length} درس
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-neutral-500 bg-neutral-100/70 rounded-2xl">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs sm:text-[13px]">
                <div className="flex items-center gap-2 min-w-0">
                  {onOpenFileAtPage && item.file ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenFileAtPage(item.file!, item.file!.currentPage || 1)
                      }
                      className="font-bold text-neutral-900 hover:underline truncate cursor-pointer text-right"
                    >
                      {item.title}
                    </button>
                  ) : (
                    <span className="font-bold text-neutral-900 truncate">{item.title}</span>
                  )}
                  {item.categoryName && (
                    <span className="text-[11px] text-neutral-400 shrink-0 hidden sm:inline">
                      · {item.categoryName}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums text-xs">
                  <span className="font-bold text-neutral-900">
                    {formatDurationPersian(item.minutes)}
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-semibold text-neutral-600 w-9 text-left">
                    {item.sharePercent}%
                  </span>
                </div>
              </div>

              <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-neutral-900 rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(3, item.sharePercent))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  sessions,
  files,
  onOpenFileAtPage,
}) => {
  const [activeTab, setActiveTab] = useState<MainAnalyticsTab>('stats');
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('daily');
  const [categories, setCategories] = useState<FileCategory[]>(() =>
    loadCategoriesFromStorage()
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(() =>
    loadDailyGoalMinutes()
  );
  const [isEditingGoal, setIsEditingGoal] = useState(false);

  useEffect(() => {
    const syncCategories = () => {
      setCategories(loadCategoriesFromStorage());
      setDailyGoalMinutes(loadDailyGoalMinutes());
    };
    window.addEventListener('study_files_updated', syncCategories);
    window.addEventListener('study_workspace_data_restored', syncCategories);
    window.addEventListener('storage', syncCategories);
    return () => {
      window.removeEventListener('study_files_updated', syncCategories);
      window.removeEventListener('study_workspace_data_restored', syncCategories);
      window.removeEventListener('storage', syncCategories);
    };
  }, []);

  const updateDailyGoal = (nextMinutes: number) => {
    const clamped = Math.max(30, Math.min(960, Math.round(nextMinutes)));
    setDailyGoalMinutes(clamped);
    try {
      localStorage.setItem(DAILY_GOAL_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  };

  const dailyStats = useMemo(
    () => computeDailyStudyStats(sessions, files, categories, new Date()),
    [sessions, files, categories]
  );

  const weeklyStats = useMemo(
    () => computeWeeklyStudyStats(sessions, files, categories, new Date()),
    [sessions, files, categories]
  );

  const studyStreak = useMemo(
    () => computeStudyStreak(sessions, new Date()),
    [sessions]
  );

  const dailyGoalPercent = useMemo(() => {
    if (dailyGoalMinutes <= 0) return 0;
    return Math.min(100, Math.round((dailyStats.totalMinutes / dailyGoalMinutes) * 100));
  }, [dailyStats.totalMinutes, dailyGoalMinutes]);

  return (
    <div
      className="flex-1 flex flex-col h-full bg-neutral-100/80 overflow-hidden select-none font-sans"
      dir="rtl"
    >
      {/* Top Bar with Clear, Immediately Recognizable Main Tabs */}
      <header className="bg-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.08),0_2px_8px_-2px_rgba(0,0,0,0.05)] relative z-10 px-4 sm:px-8 py-4 shrink-0">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-neutral-900 text-white flex items-center justify-center shadow-md shrink-0">
              <BarChart2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-neutral-900 tracking-tight whitespace-nowrap">
                تحلیل عملکرد
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5 whitespace-nowrap truncate">
                {activeTab === 'stats'
                  ? statsPeriod === 'daily'
                    ? dailyStats.dateLabel
                    : weeklyStats.dateRangeLabel
                  : 'مرور یادداشت‌های چسبان (1 روز، 3 روز و 1 هفته بعد)'}
              </p>
            </div>
          </div>

          {/* Primary Top-Level Tabs: آمار مطالعه | برنامه دوره */}
          <nav
            role="tablist"
            aria-label="بخش‌های تحلیل عملکرد"
            className="flex items-center gap-1.5 p-1.5 bg-neutral-100/90 rounded-2xl w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stats'}
              onClick={() => setActiveTab('stats')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 ${
                activeTab === 'stats'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-950 hover:bg-white/80'
              }`}
            >
              <BarChart2 className="w-4 h-4 shrink-0" />
              <span>آمار مطالعه</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'plan'}
              onClick={() => setActiveTab('plan')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 ${
                activeTab === 'plan'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-950 hover:bg-white/80'
              }`}
            >
              <CalendarCheck className="w-4 h-4 shrink-0" />
              <span>برنامه دوره</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-column-scroll">
        <div className="max-w-5xl mx-auto space-y-5">
          {activeTab === 'stats' && (
            <>
              {/* Clean Daily / Weekly Toggle Bar + Study Streak */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="بازه زمانی آمار مطالعه"
                  className="inline-flex items-center gap-1 p-1.5 bg-white rounded-2xl shadow-[0_8px_22px_-4px_rgba(0,0,0,0.09),0_2px_6px_-2px_rgba(0,0,0,0.05)]"
                >
                  <button
                    type="button"
                    aria-pressed={statsPeriod === 'daily'}
                    onClick={() => setStatsPeriod('daily')}
                    className={`px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn ${
                      statsPeriod === 'daily'
                        ? 'bg-neutral-900 text-white shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100'
                    }`}
                  >
                    روزانه
                  </button>
                  <button
                    type="button"
                    aria-pressed={statsPeriod === 'weekly'}
                    onClick={() => setStatsPeriod('weekly')}
                    className={`px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn ${
                      statsPeriod === 'weekly'
                        ? 'bg-neutral-900 text-white shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100'
                    }`}
                  >
                    هفتگی
                  </button>
                </div>

                <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white rounded-2xl shadow-[0_8px_22px_-4px_rgba(0,0,0,0.09),0_2px_6px_-2px_rgba(0,0,0,0.05)] tabular-nums">
                  <Flame
                    className={`w-4 h-4 shrink-0 ${
                      studyStreak.currentStreak > 0
                        ? studyStreak.studiedToday
                          ? 'text-amber-500'
                          : 'text-neutral-500'
                        : 'text-neutral-300'
                    }`}
                  />
                  <span className="text-xs font-bold text-neutral-900 whitespace-nowrap">
                    {studyStreak.currentStreak} روز مطالعه پیاپی
                  </span>
                </div>
              </div>

              {/* DAILY VIEW */}
              {statsPeriod === 'daily' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] p-5 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-neutral-500 block">
                            کل زمان مطالعه امروز
                          </span>
                          <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 tabular-nums mt-1.5">
                            {formatDurationPersian(dailyStats.totalMinutes)}
                          </div>
                        </div>
                        <div className="w-11 h-11 rounded-2xl bg-neutral-100 text-neutral-800 flex items-center justify-center shrink-0">
                          <Clock className="w-5 h-5" />
                        </div>
                      </div>

                      {/* Capsule Daily Goal Progress Bar */}
                      <div className="space-y-2">
                        <div
                          className="w-full h-3.5 p-0.5 bg-neutral-100 rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] overflow-hidden"
                          role="progressbar"
                          aria-label="پیشرفت هدف مطالعه روزانه"
                          aria-valuenow={dailyGoalPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              dailyGoalPercent >= 100 ? 'bg-emerald-600' : 'bg-neutral-900'
                            }`}
                            style={{
                              width:
                                dailyStats.totalMinutes > 0
                                  ? `${Math.max(4, dailyGoalPercent)}%`
                                  : '0%',
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span className="text-neutral-500 truncate">
                            {formatDurationPersian(dailyStats.totalMinutes)} از{' '}
                            {formatDurationPersian(dailyGoalMinutes)} هدف روزانه
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-bold ${
                                dailyGoalPercent >= 100
                                  ? 'text-emerald-600'
                                  : 'text-neutral-700'
                              }`}
                            >
                              {dailyGoalPercent}%
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsEditingGoal((prev) => !prev)}
                              className="text-neutral-400 hover:text-neutral-900 font-medium cursor-pointer transition-colors"
                            >
                              {isEditingGoal ? 'بستن' : 'تغییر هدف'}
                            </button>
                          </div>
                        </div>

                        {isEditingGoal && (
                          <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                            {DAILY_GOAL_PRESETS.map((presetMins) => {
                              const isSelected = dailyGoalMinutes === presetMins;
                              const hrs = presetMins / 60;
                              return (
                                <button
                                  key={presetMins}
                                  type="button"
                                  onClick={() => {
                                    updateDailyGoal(presetMins);
                                    setIsEditingGoal(false);
                                  }}
                                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold tabular-nums cursor-pointer ios-spring-btn ${
                                    isSelected
                                      ? 'bg-neutral-900 text-white'
                                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                                  }`}
                                >
                                  {hrs} ساعت
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => updateDailyGoal(dailyGoalMinutes - 30)}
                              className="px-2 py-1 rounded-xl text-[11px] font-bold bg-neutral-100 text-neutral-600 hover:bg-neutral-200 tabular-nums cursor-pointer"
                              title="30 دقیقه کمتر"
                            >
                              -30د
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDailyGoal(dailyGoalMinutes + 30)}
                              className="px-2 py-1 rounded-xl text-[11px] font-bold bg-neutral-100 text-neutral-600 hover:bg-neutral-200 tabular-nums cursor-pointer"
                              title="30 دقیقه بیشتر"
                            >
                              +30د
                            </button>
                          </div>
                        )}

                        {!isEditingGoal && (
                          <span className="text-[11px] text-neutral-400 block">
                            {dailyStats.sessionCount > 0
                              ? `میانگین هر نشست: ${formatDurationPersian(dailyStats.averageSessionMinutes)}`
                              : 'امروز نشست مطالعه‌ای ثبت نشده است'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] p-5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-500 block">
                          تعداد نشست‌های امروز
                        </span>
                        <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 tabular-nums mt-1.5">
                          {dailyStats.sessionCount} نشست
                        </div>
                        <span className="text-[11px] text-neutral-400 block mt-1">
                          فقط نشست‌های مطالعه فایل و مرور
                        </span>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-neutral-100 text-neutral-800 flex items-center justify-center shrink-0">
                        <Layers className="w-5 h-5" />
                      </div>
                    </div>
                  </div>

                  <SubjectShareList
                    title="سهم هر درس از زمان مطالعه امروز"
                    items={dailyStats.subjectShares}
                    emptyMessage="با باز کردن و مطالعه فایل‌ها در امروز، سهم هر درس در اینجا نمایش داده می‌شود."
                    onOpenFileAtPage={onOpenFileAtPage}
                  />
                </div>
              )}

              {/* WEEKLY VIEW */}
              {statsPeriod === 'weekly' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] p-5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-500 block">
                          کل زمان مطالعه 7 روز اخیر
                        </span>
                        <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 tabular-nums mt-1.5">
                          {formatDurationPersian(weeklyStats.totalMinutes)}
                        </div>
                        <span className="text-[11px] text-neutral-400 block mt-1 tabular-nums">
                          در {weeklyStats.sessionCount} نشست مطالعه
                        </span>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-neutral-100 text-neutral-800 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5" />
                      </div>
                    </div>

                    <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] p-5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-500 block">
                          مقایسه با هفته قبل
                        </span>
                        <div className="text-lg sm:text-xl font-extrabold text-neutral-900 tabular-nums mt-1.5 flex items-center gap-1.5">
                          <span>{weeklyStats.comparison.summaryLabel}</span>
                        </div>
                        <span className="text-[11px] text-neutral-400 block mt-1 tabular-nums">
                          هفته قبل: {formatDurationPersian(weeklyStats.comparison.previousMinutes)}
                        </span>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-neutral-100 text-neutral-800 flex items-center justify-center shrink-0">
                        {weeklyStats.comparison.direction === 'up' ? (
                          <TrendingUp className="w-5 h-5" />
                        ) : weeklyStats.comparison.direction === 'down' ? (
                          <TrendingDown className="w-5 h-5" />
                        ) : (
                          <Minus className="w-5 h-5" />
                        )}
                      </div>
                    </div>
                  </div>

                  <StudyLineChart points={weeklyStats.dailyPoints} />

                  <SubjectShareList
                    title="سهم هر درس در این هفته"
                    items={weeklyStats.subjectShares}
                    emptyMessage="در 7 روز اخیر هنوز نشست مطالعه‌ای برای درس‌ها ثبت نشده است."
                    onOpenFileAtPage={onOpenFileAtPage}
                  />
                </div>
              )}
            </>
          )}

          {activeTab === 'plan' && (
            <ReviewPlanTab
              sessions={sessions}
              files={files}
              categories={categories}
              onOpenFileAtPage={onOpenFileAtPage}
            />
          )}
        </div>
      </main>
    </div>
  );
};
