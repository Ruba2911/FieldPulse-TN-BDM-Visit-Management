import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useReducedMotion,
} from 'framer-motion';
import { CheckCircle2, Info, MapPin, X, XCircle } from 'lucide-react';

// Consistent enterprise easing & spring presets
export const EASE_ENTER = [0.16, 1, 0.3, 1] as const;

export const SPRING_CONTROL = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.7,
};

export const SPRING_CHECK = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 28,
};

/** Subtle fade-in and slide-up entrance for cards and sections */
export function FadeInUp({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: EASE_ENTER }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Smooth count-up animation driven strictly by real API values */
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en-IN'),
  duration = 0.7,
  className = '',
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState<string>(() => format(reduced ? value : 0));
  const prevRef = useRef<number>(0);

  useEffect(() => {
    if (reduced) {
      setDisplay(format(value));
      prevRef.current = value;
      return;
    }

    const from = prevRef.current;
    const controls = animate(from, value, {
      duration,
      ease: EASE_ENTER,
      onUpdate: (latest) => {
        setDisplay(format(latest));
      },
      onComplete: () => {
        setDisplay(format(value));
      },
    });
    prevRef.current = value;
    return () => controls.stop();
  }, [value, duration, reduced, format]);

  return <span className={`tabular-nums ${className}`}>{display}</span>;
}

/** Accessible animated checkbox with crisp SVG stroke draw */
export function AnimatedCheckbox({
  checked,
  onToggle,
  ariaLabel,
  size = 'md',
  variant = 'primary',
}: {
  checked: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'success';
}) {
  const reduced = useReducedMotion();
  const dim = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  const activeBg =
    variant === 'success'
      ? 'bg-emerald-700 border-emerald-700'
      : 'bg-indigo-700 border-indigo-700';

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      whileTap={reduced ? undefined : { scale: 0.9 }}
      animate={reduced ? undefined : { scale: checked ? [1, 1.08, 1] : 1 }}
      transition={{ duration: 0.2, ease: EASE_ENTER }}
      className={`${dim} rounded border flex items-center justify-center shrink-0 transition-colors duration-150 ${
        checked ? `${activeBg} text-white` : 'bg-white border-slate-300 hover:border-slate-500'
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'}
        fill="none"
        aria-hidden="true"
      >
        <motion.path
          d="M3.2 8.4L6.4 11.6L12.8 4.8"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{
            pathLength: checked ? 1 : 0,
            opacity: checked ? 1 : 0,
          }}
          transition={{ duration: reduced ? 0 : 0.22, ease: EASE_ENTER }}
        />
      </svg>
    </motion.button>
  );
}

/** Pulsing GPS ring shown ONLY while actively capturing device location */
export function GpsPulseIcon({ className = 'w-4 h-4' }: { className?: string }) {
  const reduced = useReducedMotion();
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {!reduced && (
        <motion.span
          className="absolute inset-0 rounded-full bg-current opacity-40"
          initial={{ scale: 0.9, opacity: 0.55 }}
          animate={{ scale: 2.0, opacity: 0 }}
          transition={{ duration: 1.25, repeat: Infinity, ease: 'easeOut' }}
          aria-hidden="true"
        />
      )}
      <MapPin className="relative w-full h-full" />
    </span>
  );
}

/** Elegant animated circle + checkmark stamp for check-in / check-out confirmations */
export function SuccessStamp({ size = 44 }: { size?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING_CHECK}
      style={{ width: size, height: size }}
      className="rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0"
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28" className="w-2/3 h-2/3" fill="none">
        <motion.circle
          cx="14"
          cy="14"
          r="11.5"
          stroke="currentColor"
          strokeWidth={1.75}
          initial={reduced ? false : { pathLength: 0, opacity: 0.3 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: EASE_ENTER }}
        />
        <motion.path
          d="M8.8 14.4L12.4 18L19.4 10.6"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.3, delay: 0.18, ease: EASE_ENTER }}
        />
      </svg>
    </motion.div>
  );
}

/** Subtle shimmer skeleton block for loading states */
export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`skeleton-shimmer rounded bg-slate-200/80 ${className}`} aria-hidden="true" />;
}

/** 4-card KPI skeleton grid matching the dashboard layout */
export function KpiSkeletonGrid() {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Loading metrics">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-2.5">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-20" />
          <SkeletonBlock className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

/** Table skeleton rows matching compact table row geometry */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-100 p-2" aria-label="Loading rows">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="py-3 px-3 flex items-center gap-4">
          {Array.from({ length: cols }).map((__, c) => (
            <SkeletonBlock
              key={c}
              className={`h-3.5 ${c === 0 ? 'flex-1 max-w-[200px]' : 'w-20 shrink-0'}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// --- Toast Notification System ---
export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const reduced = useReducedMotion();

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 4000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const border =
              t.kind === 'success'
                ? 'border-emerald-200 bg-white'
                : t.kind === 'error'
                ? 'border-red-200 bg-white'
                : 'border-slate-200 bg-white';
            const Icon =
              t.kind === 'success'
                ? CheckCircle2
                : t.kind === 'error'
                ? XCircle
                : Info;
            const iconColor =
              t.kind === 'success'
                ? 'text-emerald-700'
                : t.kind === 'error'
                ? 'text-red-700'
                : 'text-indigo-700';

            return (
              <motion.div
                key={t.id}
                role="status"
                layout
                initial={reduced ? false : { opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.22, ease: EASE_ENTER }}
                className={`pointer-events-auto border ${border} rounded-lg shadow-md px-4 py-3 flex items-start gap-3`}
              >
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-900">{t.title}</p>
                  {t.description && (
                    <p className="text-xs text-slate-600">{t.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { showToast: () => undefined };
  }
  return ctx;
}
