import React from 'react';
import { BarChart2 } from 'lucide-react';

export const AnalyticsView: React.FC = () => {
  return (
    <div
      className="flex-1 flex flex-col h-full bg-neutral-50/70 overflow-hidden select-none font-sans"
      dir="rtl"
    >
      <header className="bg-white border-b border-neutral-200/80 relative z-10 px-4 sm:px-8 py-4 shrink-0">
        <div className="max-w-6xl mx-auto flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-neutral-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <BarChart2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-neutral-900 tracking-tight whitespace-nowrap">
              تحلیل عملکرد
            </h1>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-sm space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-white border border-neutral-200/80 shadow-xs text-neutral-400 flex items-center justify-center mx-auto">
            <BarChart2 className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-neutral-800">
            بخش تحلیل عملکرد خالی است
          </p>
          <p className="text-xs text-neutral-500 leading-relaxed">
            این بخش پاک‌سازی شده و آماده اضافه کردن امکانات جدید است.
          </p>
        </div>
      </main>
    </div>
  );
};
