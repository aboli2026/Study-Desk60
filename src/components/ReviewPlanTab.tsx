import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Clock,
  Copy,
  Image as ImageIcon,
  RotateCcw,
  X,
  ZoomIn,
} from 'lucide-react';
import { FileCategory, PomodoroSession, StudyFile } from '../types';
import {
  StickyPlanItem,
  StickyReviewRecord,
  computeStickyReviewPlan,
  loadStickyReviewRecords,
  markStickyReviewed,
  postponeStickyReview,
  requestStickyRepeat,
  saveStickyReviewRecords,
} from '../utils/reviewPlanEngine';
import { htmlToCleanPlainText, normalizeStickyContentToHtml } from '../utils/richPaste';
import { playMinimalDingSound } from '../utils/pomodoroAudio';
import { ImageZoomLightbox } from './ImageZoomLightbox';

interface ReviewPlanTabProps {
  sessions: PomodoroSession[];
  files: StudyFile[];
  categories: FileCategory[];
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
}

export const ReviewPlanTab: React.FC<ReviewPlanTabProps> = ({
  sessions,
  files,
  categories,
  onOpenFileAtPage,
}) => {
  const [records, setRecords] = useState<Record<string, StickyReviewRecord>>(() =>
    loadStickyReviewRecords()
  );
  const [viewingItemKey, setViewingItemKey] = useState<string | null>(null);
  const [readerFontSize, setReaderFontSize] = useState<'normal' | 'large' | 'huge'>('large');
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
    title?: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [animatingKeys, setAnimatingKeys] = useState<Record<string, boolean>>({});
  const animationTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      animationTimersRef.current.forEach((id) => window.clearTimeout(id));
      animationTimersRef.current = [];
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const syncRecords = () => setRecords(loadStickyReviewRecords());
    window.addEventListener('study_workspace_data_restored', syncRecords);
    window.addEventListener('storage', syncRecords);
    return () => {
      window.removeEventListener('study_workspace_data_restored', syncRecords);
      window.removeEventListener('storage', syncRecords);
    };
  }, []);

  const plan = useMemo(
    () => computeStickyReviewPlan(sessions, files, categories, records, new Date()),
    [sessions, files, categories, records]
  );

  const allVisibleItems = useMemo(() => {
    const map = new Map<string, StickyPlanItem>();
    for (const item of plan.todayDue) map.set(item.key, item);
    for (const item of plan.newItems) map.set(item.key, item);
    for (const day of plan.upcomingDays) {
      for (const item of day.items) map.set(item.key, item);
    }
    return map;
  }, [plan]);

  const viewingItem = viewingItemKey ? allVisibleItems.get(viewingItemKey) || null : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxState) {
        setLightboxState(null);
      } else if (viewingItemKey) {
        setViewingItemKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState, viewingItemKey]);

  const handleReviewed = (item: StickyPlanItem) => {
    if (animatingKeys[item.key]) return;

    playMinimalDingSound(0.6);

    if (viewingItemKey === item.key) {
      setViewingItemKey(null);
    }

    setAnimatingKeys((prev) => ({ ...prev, [item.key]: true }));

    const timerId = window.setTimeout(() => {
      setRecords((prevRecords) => {
        const { nextRecords, isCompleted, scheduledDays } = markStickyReviewed(
          prevRecords,
          item.key,
          new Date()
        );
        saveStickyReviewRecords(nextRecords);
        showToast(
          isCompleted
            ? 'مرور یک‌هفته‌ای کامل شد و این یادداشت از صف مرور خارج گردید'
            : scheduledDays === 1
            ? 'ثبت شد · مرور اول برای 1 روز بعد (فردا) تنظیم شد'
            : scheduledDays === 3
            ? 'مرور اول انجام شد · مرور دوم برای 3 روز دیگر تنظیم شد'
            : 'مرور دوم انجام شد · مرور سوم (نهایی) برای یک هفته بعد تنظیم شد'
        );
        return nextRecords;
      });
      setAnimatingKeys((prev) => {
        const next = { ...prev };
        delete next[item.key];
        return next;
      });
    }, 480);

    animationTimersRef.current.push(timerId);
  };

  const handlePostpone = (item: StickyPlanItem) => {
    const { nextRecords, targetLabel } = postponeStickyReview(records, item.key, new Date());
    setRecords(nextRecords);
    saveStickyReviewRecords(nextRecords);
    if (viewingItemKey === item.key) setViewingItemKey(null);
    showToast(`به ${targetLabel} منتقل شد`);
  };

  const handleNeedsRepeat = (item: StickyPlanItem) => {
    const { nextRecords, movedTo } = requestStickyRepeat(
      records,
      item.key,
      item.bucket,
      new Date()
    );
    setRecords(nextRecords);
    saveStickyReviewRecords(nextRecords);
    if (viewingItemKey === item.key) setViewingItemKey(null);
    showToast(
      movedTo === 'today'
        ? 'به «امروز باید مرور کنی» اضافه شد'
        : 'مرور نهایی برای فردا نگه داشته شد'
    );
  };

  const handleCopyText = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      showToast('متن یادداشت کپی شد');
    });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (plan.totalNotesCount === 0) {
    return (
      <section className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] p-8 sm:p-10 text-center">
        <h2 className="text-sm font-bold text-neutral-900">
          هنوز یادداشت چسبانی ثبت نشده است
        </h2>
        <p className="text-xs text-neutral-500 mt-1.5 max-w-md mx-auto leading-relaxed">
          با افزودن یادداشت چسبان روی صفحات کتاب‌ها، برنامه مرور سبک (1 روز بعد، 3 روز بعد و 1 هفته بعد) اینجا آماده می‌شود.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Instant At-a-Glance Overview of the 3 Sections */}
      <nav
        aria-label="خلاصه بخش‌های برنامه دوره"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
      >
        <button
          type="button"
          onClick={() => scrollToSection('review-section-today')}
          className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 block">
            1. امروز باید مرور کنی
          </span>
          <div className="text-xl font-extrabold text-neutral-900 tabular-nums mt-1">
            {plan.todayDue.length} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 block mt-0.5">
            یادداشت‌های سررسیدشده
          </span>
        </button>

        <button
          type="button"
          onClick={() => scrollToSection('review-section-new')}
          className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 block">
            2. مطالب جدید
          </span>
          <div className="text-xl font-extrabold text-neutral-900 tabular-nums mt-1">
            {plan.newItems.length} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 block mt-0.5">
            در انتظار اولین مرور
          </span>
        </button>

        <button
          type="button"
          onClick={() => scrollToSection('review-section-upcoming')}
          className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 block">
            3. پیش‌نمای هفته آینده
          </span>
          <div className="text-xl font-extrabold text-neutral-900 tabular-nums mt-1">
            {plan.upcomingTotalCount} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 block mt-0.5">
            برنامه 7 روز آینده
          </span>
        </button>
      </nav>

      {/* SECTION 1: امروز باید مرور کنی */}
      <section
        id="review-section-today"
        aria-labelledby="heading-review-today"
        className="space-y-3"
      >
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <div>
            <h2 id="heading-review-today" className="text-sm sm:text-base font-extrabold text-neutral-900">
              امروز باید مرور کنی
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              یادداشت‌هایی که تاریخ مرورشان رسیده است
            </p>
          </div>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums shrink-0">
            {plan.todayDue.length} مورد
          </span>
        </div>

        {plan.todayDue.length === 0 ? (
          <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.08),0_3px_10px_-2px_rgba(0,0,0,0.04)] px-5 py-6 text-center text-xs text-neutral-500">
            امروز یادداشت سررسیدشده‌ای برای مرور نداری.
          </div>
        ) : (
          <div className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] divide-y divide-neutral-100/80 overflow-hidden">
            {plan.todayDue.map((item) => (
              <StickyPlanRow
                key={item.key}
                item={item}
                isAnimating={Boolean(animatingKeys[item.key])}
                onOpen={() => setViewingItemKey(item.key)}
                onReviewed={() => handleReviewed(item)}
                onPostpone={() => handlePostpone(item)}
                onNeedsRepeat={() => handleNeedsRepeat(item)}
              />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: مطالب جدید */}
      <section
        id="review-section-new"
        aria-labelledby="heading-review-new"
        className="space-y-3"
      >
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <div>
            <h2 id="heading-review-new" className="text-sm sm:text-base font-extrabold text-neutral-900">
              مطالب جدید
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              یادداشت‌هایی که هنوز اولین مرورشان انجام نشده است
            </p>
          </div>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums shrink-0">
            {plan.newItems.length} مورد
          </span>
        </div>

        {plan.newItems.length === 0 ? (
          <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.08),0_3px_10px_-2px_rgba(0,0,0,0.04)] px-5 py-6 text-center text-xs text-neutral-500">
            همه یادداشت‌های چسبان دست‌کم یک بار مرور یا زمان‌بندی شده‌اند.
          </div>
        ) : (
          <div className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] divide-y divide-neutral-100/80 overflow-hidden">
            {plan.newItems.map((item) => (
              <StickyPlanRow
                key={item.key}
                item={item}
                isAnimating={Boolean(animatingKeys[item.key])}
                onOpen={() => setViewingItemKey(item.key)}
                onReviewed={() => handleReviewed(item)}
                onPostpone={() => handlePostpone(item)}
                onNeedsRepeat={() => handleNeedsRepeat(item)}
              />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 3: پیش‌نمای هفته آینده */}
      <section
        id="review-section-upcoming"
        aria-labelledby="heading-review-upcoming"
        className="space-y-3"
      >
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <div>
            <h2 id="heading-review-upcoming" className="text-sm sm:text-base font-extrabold text-neutral-900">
              پیش‌نمای هفته آینده
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              یادداشت‌هایی که در 7 روز آینده باید مرور شوند، گروه‌بندی‌شده بر اساس روز
            </p>
          </div>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums shrink-0">
            {plan.upcomingTotalCount} مورد
          </span>
        </div>

        {plan.upcomingDays.length === 0 ? (
          <div className="bg-white rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.08),0_3px_10px_-2px_rgba(0,0,0,0.04)] px-5 py-6 text-center text-xs text-neutral-500">
            در 7 روز آینده یادداشتی زمان‌بندی نشده است. با زدن «مرور کردم» یا «به تعویق بنداز»، برنامه روزهای آینده اینجا شکل می‌گیرد.
          </div>
        ) : (
          <div className="space-y-3.5">
            {plan.upcomingDays.map((day) => (
              <div
                key={day.dayKey}
                className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] overflow-hidden"
              >
                <div className="px-5 py-3 bg-neutral-100/65 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="font-extrabold text-neutral-900 whitespace-nowrap">
                      {day.relativeLabel}
                    </span>
                    <span className="text-neutral-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-neutral-500 truncate">{day.dateLabel}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-neutral-500 tabular-nums shrink-0">
                    {day.items.length} یادداشت
                  </span>
                </div>

                <div className="divide-y divide-neutral-100/80">
                  {day.items.map((item) => (
                    <StickyPlanRow
                      key={item.key}
                      item={item}
                      isAnimating={Boolean(animatingKeys[item.key])}
                      onOpen={() => setViewingItemKey(item.key)}
                      onReviewed={() => handleReviewed(item)}
                      onPostpone={() => handlePostpone(item)}
                      onNeedsRepeat={() => handleNeedsRepeat(item)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {plan.completedCount > 0 && (
          <p className="text-[11px] text-neutral-400 text-center pt-1 tabular-nums">
            {plan.completedCount} یادداشت دوره 1 روزه، 3 روزه و 1 هفته‌ای خود را کامل کرده‌اند.
          </p>
        )}
      </section>

      {/* Clean Sticky Note Reader Modal */}
      {viewingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-2xs flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto animate-in fade-in duration-150"
            onClick={() => setViewingItemKey(null)}
            dir="rtl"
          >
            <div
              className="bg-white rounded-3xl max-w-xl w-full p-4 sm:p-5 shadow-[0_24px_60px_-8px_rgba(0,0,0,0.28)] flex flex-col max-h-[min(85vh,700px)] overflow-hidden my-auto shrink-0 animate-ios-modal select-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 shrink-0 gap-3">
                <div className="flex items-center gap-2 min-w-0 text-xs text-neutral-600">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0 shadow-2xs"
                    style={{ backgroundColor: viewingItem.color }}
                  />
                  <span className="font-bold text-neutral-900 truncate">
                    {viewingItem.fileName}
                  </span>
                  <span aria-hidden="true" className="text-neutral-300">
                    ·
                  </span>
                  <span className="shrink-0 tabular-nums">
                    صفحه {viewingItem.pageNumber}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-0.5 bg-neutral-100 p-1 rounded-xl text-xs font-bold text-neutral-600">
                    {(['normal', 'large', 'huge'] as const).map((sz, i) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setReaderFontSize(sz)}
                        className={`px-2 py-1 rounded-lg transition-colors cursor-pointer text-xs ${
                          readerFontSize === sz
                            ? 'bg-white text-neutral-900 shadow-2xs font-extrabold'
                            : 'hover:text-neutral-900'
                        }`}
                      >
                        {i === 0 ? 'A' : i === 1 ? 'A+' : 'A++'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewingItemKey(null)}
                    className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-700 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    title="بستن (Esc)"
                    aria-label="بستن"
                  >
                    <X className="w-4 h-4 stroke-[2.25]" />
                  </button>
                </div>
              </div>

              <div
                className="overflow-y-auto flex-1 min-h-0 space-y-3 pl-1 pr-0.5 custom-column-scroll select-text mt-2"
                dir="rtl"
              >
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-black text-neutral-950 leading-snug text-right">
                    {viewingItem.title}
                  </h3>
                  <div className="text-[11px] text-neutral-500 flex flex-wrap items-center gap-x-1.5">
                    <span>مرور بعدی: {viewingItem.nextReviewDateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {viewingItem.reviewStepNumber === 1
                        ? 'ثبت اولیه (بعدی: 1 روز بعد)'
                        : viewingItem.reviewStepNumber === 2
                        ? 'مرور اول (1 روزه)'
                        : viewingItem.reviewStepNumber === 3
                        ? 'مرور دوم (3 روزه)'
                        : 'مرور سوم (1 هفته‌ای · نهایی)'}
                    </span>
                    {viewingItem.createdDateLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>ساخته‌شده در {viewingItem.createdDateLabel}</span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  className="px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl select-text flex flex-col justify-start items-start text-right w-full shadow-[0_8px_22px_-4px_rgba(0,0,0,0.10)]"
                  style={{ backgroundColor: viewingItem.color, color: '#000000' }}
                  dir="rtl"
                >
                  {(() => {
                    const rawHtml = normalizeStickyContentToHtml(viewingItem.sticky.content || '');
                    const images =
                      viewingItem.sticky.images && viewingItem.sticky.images.length > 0
                        ? viewingItem.sticky.images
                        : viewingItem.sticky.imageUrl
                        ? [viewingItem.sticky.imageUrl]
                        : [];

                    return (
                      <>
                        {rawHtml ? (
                          <div
                            dangerouslySetInnerHTML={{ __html: rawHtml }}
                            className={`study-rich-content font-sans text-right w-full break-words text-neutral-950 ${
                              viewingItem.sticky.isBold ? 'font-bold' : 'font-medium'
                            } ${
                              readerFontSize === 'normal'
                                ? 'text-[14px] sm:text-[15px] leading-[1.8]'
                                : readerFontSize === 'large'
                                ? 'text-[16px] sm:text-[17px] leading-[2.0]'
                                : 'text-[18px] sm:text-[20px] leading-[2.2]'
                            }`}
                            dir="rtl"
                            style={{ color: '#000000' }}
                          />
                        ) : (
                          <div
                            className={`whitespace-pre-wrap font-sans text-right w-full break-words text-neutral-950 ${
                              viewingItem.sticky.isBold ? 'font-bold' : 'font-medium'
                            } ${
                              readerFontSize === 'normal'
                                ? 'text-[14px] sm:text-[15px] leading-[1.8]'
                                : readerFontSize === 'large'
                                ? 'text-[16px] sm:text-[17px] leading-[2.0]'
                                : 'text-[18px] sm:text-[20px] leading-[2.2]'
                            }`}
                            dir="rtl"
                            style={{ color: '#000000' }}
                          >
                            {viewingItem.fullText || (
                              <span className="text-neutral-500 italic">بدون متن</span>
                            )}
                          </div>
                        )}

                        {images.length > 0 && (
                          <div className="mt-4 pt-3.5 w-full">
                            <div className="text-xs font-bold mb-2 opacity-80 flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>تصاویر ضمیمه ({images.length})</span>
                            </div>
                            <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 custom-column-scroll">
                              {images.map((img, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxState({
                                      images,
                                      index: idx,
                                      title: viewingItem.title,
                                    });
                                  }}
                                  className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-white/80 group shadow-xs shrink-0 cursor-pointer hover:ring-2 hover:ring-black/40 transition-all select-none"
                                >
                                  <img
                                    src={img}
                                    alt={`تصویر ${idx + 1}`}
                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 pointer-events-none"
                                    loading="lazy"
                                  />
                                  <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <ZoomIn className="w-4 h-4 drop-shadow-xs" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="pt-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0 mt-3">
                <div className="flex items-center gap-1.5">
                  {onOpenFileAtPage && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetFile = viewingItem.file;
                        const targetPage = viewingItem.pageNumber;
                        setViewingItemKey(null);
                        onOpenFileAtPage(targetFile, targetPage);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-spring-btn"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-neutral-600" />
                      <span>مشاهده در کتاب</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        htmlToCleanPlainText(viewingItem.sticky.content || '') ||
                          viewingItem.fullText
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>کپی</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleNeedsRepeat(viewingItem)}
                    className="px-3 py-1.5 text-xs font-bold text-neutral-700 bg-neutral-50 hover:bg-neutral-100 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    دوباره لازم است
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePostpone(viewingItem)}
                    className="px-3 py-1.5 text-xs font-bold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    به تعویق بنداز
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewed(viewingItem)}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-neutral-900 hover:bg-neutral-800 rounded-xl cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>مرور کردم</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {lightboxState && (
        <ImageZoomLightbox
          isOpen={Boolean(lightboxState)}
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          title={lightboxState.title}
          onClose={() => setLightboxState(null)}
        />
      )}

      {toastMessage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[10000] px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-bold shadow-lg whitespace-nowrap">
            {toastMessage}
          </div>,
          document.body
        )}
    </div>
  );
};

interface StickyPlanRowProps {
  item: StickyPlanItem;
  isAnimating: boolean;
  onOpen: () => void;
  onReviewed: () => void;
  onPostpone: () => void;
  onNeedsRepeat: () => void;
}

const StickyPlanRow: React.FC<StickyPlanRowProps> = ({
  item,
  isAnimating,
  onOpen,
  onReviewed,
  onPostpone,
  onNeedsRepeat,
}) => {
  return (
    <article
      className={`relative overflow-hidden px-4 sm:px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition-[transform,background-color] duration-200 ${
        isAnimating ? 'bg-neutral-900 scale-[0.99]' : 'hover:bg-neutral-50/60'
      }`}
    >
      {/* Sliding Black Overlay Animation (matches Tasks completion sweep) */}
      <div
        className={`absolute inset-0 bg-neutral-900 transition-transform duration-500 ease-out pointer-events-none z-0 ${
          isAnimating ? 'translate-x-0' : 'translate-x-full'
        }`}
      />

      {/* Clickable Note Summary */}
      <button
        type="button"
        disabled={isAnimating}
        onClick={onOpen}
        className="relative z-10 flex-1 min-w-0 text-right cursor-pointer group focus-visible:outline-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-sm shrink-0 shadow-2xs"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          <h3
            className={`text-sm font-bold truncate transition-colors duration-300 ${
              isAnimating
                ? 'text-white line-through opacity-90'
                : 'text-neutral-900 group-hover:underline'
            }`}
          >
            {item.title}
          </h3>
        </div>

        <p
          className={`text-xs mt-1 line-clamp-2 leading-relaxed transition-colors duration-300 ${
            isAnimating ? 'text-neutral-300 opacity-80' : 'text-neutral-600'
          }`}
        >
          {item.previewText}
        </p>

        <div
          className={`mt-2 text-[11px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums transition-colors duration-300 ${
            isAnimating ? 'text-neutral-400' : 'text-neutral-500'
          }`}
        >
          <span>{item.fileName}</span>
          <span aria-hidden="true">·</span>
          <span>صفحه {item.pageNumber}</span>
          <span aria-hidden="true">·</span>
          <span
            className={`font-semibold transition-colors duration-300 ${
              isAnimating ? 'text-neutral-200' : 'text-neutral-700'
            }`}
          >
            مرور بعدی: {item.nextReviewDateLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {item.reviewStepNumber === 1
              ? 'جدید (بعدی: 1 روز بعد)'
              : item.reviewStepNumber === 2
              ? 'مرور اول · 1 روزه'
              : item.reviewStepNumber === 3
              ? 'مرور دوم · 3 روزه'
              : 'مرور سوم · 1 هفته‌ای (نهایی)'}
          </span>
        </div>
      </button>

      {/* Three Clear Actions: مرور کردم | به تعویق بنداز | دوباره لازم است */}
      <div className="relative z-10 flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
        <button
          type="button"
          disabled={isAnimating}
          onClick={onReviewed}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 ${
            isAnimating
              ? 'bg-white text-neutral-900'
              : 'bg-neutral-900 hover:bg-neutral-800 text-white'
          }`}
        >
          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>مرور کردم</span>
        </button>

        <button
          type="button"
          disabled={isAnimating}
          onClick={onPostpone}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 ${
            isAnimating
              ? 'bg-neutral-800 text-neutral-400'
              : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
          }`}
        >
          <Clock
            className={`w-3.5 h-3.5 ${
              isAnimating ? 'text-neutral-400' : 'text-neutral-500'
            }`}
          />
          <span>به تعویق بنداز</span>
        </button>

        <button
          type="button"
          disabled={isAnimating}
          onClick={onNeedsRepeat}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 ${
            isAnimating
              ? 'bg-neutral-800 text-neutral-400'
              : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700'
          }`}
        >
          <RotateCcw
            className={`w-3.5 h-3.5 ${
              isAnimating ? 'text-neutral-400' : 'text-neutral-500'
            }`}
          />
          <span>دوباره لازم است</span>
        </button>
      </div>
    </article>
  );
};
