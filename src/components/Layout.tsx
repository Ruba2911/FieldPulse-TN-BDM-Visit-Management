import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BarChart3,
  CheckSquare,
  ClipboardList,
  Compass,
  FileCheck2,
  ListChecks,
  Menu,
  Play,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { useBdm } from '../context/BdmContext.tsx';
import { EASE_ENTER, SPRING_CONTROL } from './motion/MotionPrimitives.tsx';
import { buttonClasses } from './ui/button.tsx';

const FIELD_NAV = [
  { to: '/', label: 'BDM Dashboard', icon: Compass, end: true },
  { to: '/visit/new', label: 'Start Visit', icon: ClipboardList, end: false },
  { to: '/outlets', label: 'Outlets', icon: Store, end: false },
  { to: '/visits', label: 'Visit Log', icon: FileCheck2, end: false },
  { to: '/actions', label: 'Action Items', icon: CheckSquare, end: false },
];

const MGMT_NAV = [
  { to: '/management', label: 'Management Overview', icon: BarChart3, end: false },
  { to: '/data-quality', label: 'Data Quality Review', icon: ShieldAlert, end: false },
  { to: '/checklists', label: 'Checklist Templates', icon: ListChecks, end: false },
];

function getBreadcrumbTitle(pathname: string): string {
  if (pathname === '/') return 'BDM Dashboard';
  if (pathname === '/visit/new') return 'New Field Visit';
  if (pathname.startsWith('/visit/')) return 'Active Field Visit';
  if (pathname.startsWith('/outlets/')) return 'Outlet Profile';
  if (pathname === '/outlets') return 'Outlets Directory';
  if (pathname === '/visits') return 'Visit Log';
  if (pathname === '/actions') return 'Action Items';
  if (pathname === '/management') return 'Management Overview';
  if (pathname === '/data-quality') return 'Data Quality Review';
  if (pathname === '/checklists') return 'Checklist Templates';
  return 'FieldPulse TN';
}

function getInitials(name: string | undefined): string {
  if (!name) return 'TN';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const { bdms, activeBdm, activeBdmCode, setActiveBdmCode, activeDraftVisit } = useBdm();
  const reduced = useReducedMotion();

  const breadcrumb = getBreadcrumbTitle(pathname);

  const renderNavLinks = (
    items: typeof FIELD_NAV,
    indicatorId: string,
    onNavigate?: () => void,
  ) =>
    items.map(({ to, label, icon: Icon, end }) => (
      <NavLink
        key={to}
        to={to}
        end={end}
        onClick={onNavigate}
        className={({ isActive }) =>
          `relative flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            isActive ? 'text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                className="absolute inset-0 bg-indigo-600/20 border border-indigo-500/30 rounded-lg"
                aria-hidden="true"
              >
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-indigo-400" />
              </motion.span>
            )}
            <Icon className={`relative z-10 w-4 h-4 shrink-0 ${isActive ? 'text-indigo-300' : ''}`} />
            <span className="relative z-10 truncate">{label}</span>
          </>
        )}
      </NavLink>
    ));

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0B1120] text-white border-r border-slate-800/80 z-30">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-slate-800/70">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-[17px] font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            <span className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center shadow-xs">
              <Compass className="w-4 h-4 text-white" />
            </span>
            FieldPulse TN
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Primary navigation">
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Field Workspace
            </p>
            <div className="space-y-1">{renderNavLinks(FIELD_NAV, 'sidebarActive')}</div>
          </div>

          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Management
            </p>
            <div className="space-y-1">{renderNavLinks(MGMT_NAV, 'sidebarActive')}</div>
          </div>
        </nav>

        <div className="p-4 m-3 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs space-y-1">
          <p className="font-semibold text-slate-200">Tamil Nadu Distribution</p>
          <p className="text-slate-400 tabular-nums">820 retail outlets · 12 BDMs</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={reduced ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.26, ease: EASE_ENTER }}
              className="relative w-72 max-w-[85vw] bg-[#0B1120] text-white flex flex-col h-full shadow-2xl"
            >
              <div className="h-14 flex items-center justify-between px-4 border-b border-slate-800/80">
                <span className="flex items-center gap-2 font-display text-base font-bold whitespace-nowrap">
                  <span className="w-6 h-6 rounded-md bg-indigo-600 flex items-center justify-center">
                    <Compass className="w-3.5 h-3.5 text-white" />
                  </span>
                  FieldPulse TN
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-md active:scale-95 transition-transform"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
                <div>
                  <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Field Workspace
                  </p>
                  <div className="space-y-1">
                    {renderNavLinks(FIELD_NAV, 'sidebarMobileActive', () => setMobileOpen(false))}
                  </div>
                </div>
                <div>
                  <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Management
                  </p>
                  <div className="space-y-1">
                    {renderNavLinks(MGMT_NAV, 'sidebarMobileActive', () => setMobileOpen(false))}
                  </div>
                </div>
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md active:scale-95 transition-transform"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
                FieldPulse TN
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <motion.span
                key={breadcrumb}
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: EASE_ENTER }}
                className="font-display font-semibold text-slate-900 truncate"
              >
                {breadcrumb}
              </motion.span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {bdms.length > 0 && (
              <div className="hidden md:flex items-center gap-2.5 pl-2.5 pr-1 py-1 bg-slate-50 border border-slate-200/90 rounded-lg">
                <span
                  className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {getInitials(activeBdm?.name)}
                </span>
                <select
                  value={activeBdmCode}
                  onChange={(e) => setActiveBdmCode(e.target.value)}
                  className="bg-transparent pr-2 py-0.5 text-xs font-medium text-slate-900 focus:outline-none cursor-pointer"
                  aria-label="Select active BDM profile"
                >
                  {bdms.map((b) => (
                    <option key={b.bdm_code} value={b.bdm_code}>
                      {b.name} · {b.territory}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Link
              to={activeDraftVisit ? `/visit/${activeDraftVisit.id}` : '/visit/new'}
              className={buttonClasses({
                variant: activeDraftVisit ? 'secondary' : 'primary',
                size: 'md',
              })}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {activeDraftVisit ? 'Resume Visit' : 'Start Visit'}
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_ENTER }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
