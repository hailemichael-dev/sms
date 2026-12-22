import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileBarChart,
  FileQuestion,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import Brand from '../ui/Brand';
import { RoleBadge } from '../ui/Badge';
import { formatEthiopian } from '../../lib/ethiopianDate';
import { useUnread } from '../../lib/notifications';
import RegistrarNav from './RegistrarNav';
import AccountantNav from './AccountantNav';

// The first entry is the role's own front door, so it is the same page for everybody but
// under a different address. Personal pages (notices, profile, devices, signing out) live
// in the avatar menu, so they are not repeated here.
const navItems = () => [
  // The admin workspace is ordered the way it is used: watch the college, then people,
  // then communication, then the levers that change the platform.
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['ADMIN'], color: '#2563eb' },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, roles: ['ADMIN'], color: '#8b5cf6' },
  { to: '/admin/sessions', label: 'Sessions', icon: ShieldCheck, roles: ['ADMIN'], color: '#16a35d' },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: ['ADMIN'], color: '#f59e0b' },
  { to: '/admin/users', label: 'Users', icon: Users, roles: ['ADMIN'], color: '#0ea5e9' },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone, roles: ['ADMIN'], color: '#f43f5e' },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell, roles: ['ADMIN'], color: '#14b8a6' },
  { to: '/admin/export', label: 'Export Center', icon: Download, roles: ['ADMIN'], color: '#6366f1' },
  { to: '/admin/settings', label: 'System Settings', icon: Settings2, roles: ['ADMIN'], color: '#64748b' },
  { to: '/registrar', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['REGISTRAR'], color: '#2563eb' },
  { to: '/teacher/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['TEACHER'], color: '#2563eb' },
  { to: '/teacher/classes', label: 'Classes', icon: BookOpen, roles: ['TEACHER'], color: '#16a35d' },
  { to: '/teacher/students', label: 'Students', icon: Users, roles: ['TEACHER'], color: '#8b5cf6' },
  { to: '/teacher/attendance', label: 'Attendance', icon: ClipboardCheck, roles: ['TEACHER'], color: '#f59e0b' },
  { to: '/teacher/assessments', label: 'Assessments', icon: ClipboardList, roles: ['TEACHER'], color: '#0ea5e9' },
  { to: '/teacher/quizzes', label: 'Quizzes & Exams', icon: FileQuestion, roles: ['TEACHER'], color: '#f43f5e' },
  { to: '/teacher/course-mark-policy', label: 'Course mark policy', icon: SlidersHorizontal, roles: ['TEACHER'], color: '#14b8a6' },
  { to: '/teacher/course-marks', label: 'Course marks', icon: Calculator, roles: ['TEACHER'], color: '#6366f1' },
  { to: '/teacher/department-ranking', label: 'Department Ranking', icon: Trophy, roles: ['TEACHER'], color: '#f59e0b' },
  { to: '/teacher/materials', label: 'Materials', icon: FolderOpen, roles: ['TEACHER'], color: '#16a35d' },
  { to: '/teacher/reports', label: 'Reports', icon: FileBarChart, roles: ['TEACHER'], color: '#2563eb' },
  { to: '/notifications', label: 'Notifications', icon: Bell, roles: ['TEACHER'], showUnread: true, color: '#f43f5e' },
  { to: '/accountant', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['ACCOUNTANT'], color: '#2563eb' },
];

const itemClass = ({ isActive }, collapsed) =>
  `focus-ring group relative flex items-center rounded-[14px] text-[13.5px] font-semibold transition ${
    collapsed ? 'h-11 w-11 justify-center self-center px-0' : 'gap-3 px-3 py-2.5'
  } ${
    isActive
      ? 'brand-gradient text-white shadow-[0_12px_24px_-12px_rgba(37,99,235,0.9)]'
      : 'text-ink-soft hover:bg-brand-50/70 hover:text-ink'
  }`;

function NavItems({ role, onNavigate, collapsed }) {
  const unread = useUnread({ enabled: role === 'TEACHER' });
  const unreadCount = unread.data?.unread ?? 0;

  return navItems()
    .filter((item) => !item.roles || item.roles.includes(role))
    .map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={(state) => itemClass(state, collapsed)}
      >
        {({ isActive }) => (
          <>
            <item.icon
              className={`${collapsed ? 'h-5 w-5' : 'h-[18px] w-[18px]'} shrink-0 transition`}
              style={isActive ? { color: '#ffffff' } : { color: item.color }}
            />
            {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
            {item.showUnread && unreadCount > 0 ? (
              <span
                className={`tabular inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  collapsed
                    ? 'absolute right-1 top-1 bg-coral text-white'
                    : isActive
                      ? 'bg-white/25 text-white'
                      : 'bg-coral text-white'
                }`}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : null}
          </>
        )}
      </NavLink>
    ));
}

function SidebarWaves() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 top-0 h-16 w-full"
      viewBox="0 0 240 64"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 42 C 38 42 44 14 78 14 C 112 14 116 38 146 38 C 176 38 186 8 240 8 L240 64 L0 64 Z" fill="#bfdbfe" opacity="0.65" />
      <path d="M0 54 C 42 54 54 30 88 30 C 122 30 134 50 166 50 C 198 50 214 28 240 24 L240 64 L0 64 Z" fill="#c4b5fd" opacity="0.5" />
    </svg>
  );
}

// A fixed column on a wide screen, and the same content inside the drawer on a phone, so
// the two can never drift apart.
export default function Sidebar({ role, user, onNavigate, onClose, onSignOut, collapsed = false, onToggleCollapse }) {
  return (
    <div className={`flex h-full flex-col gap-6 overflow-y-auto py-5 thin-scroll ${collapsed ? 'px-2' : 'px-4'}`}>
      <div className={`flex items-center gap-2 ${collapsed ? 'flex-col' : 'justify-between'}`}>
        <Brand size="sm" subtitle={collapsed ? '' : formatEthiopian(new Date())} compact={collapsed} />

        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="focus-ring rounded-full border border-line bg-paper-2 p-2 text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
            title={collapsed ? 'Expand menu' : 'Collapse menu'}
            className="focus-ring rounded-full border border-line bg-paper-2 p-2 text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"
          >
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
        )}
      </div>

      <nav className="flex flex-col gap-1.5">
        {collapsed ? null : (
          <p className="px-3.5 pb-1 text-[11px] font-semibold text-muted">Menu</p>
        )}
        {role === 'REGISTRAR' ? (
          <RegistrarNav onNavigate={onNavigate} collapsed={collapsed} onExpand={onToggleCollapse} />
        ) : role === 'ACCOUNTANT' ? (
          <AccountantNav onNavigate={onNavigate} collapsed={collapsed} />
        ) : (
          <NavItems role={role} onNavigate={onNavigate} collapsed={collapsed} />
        )}
      </nav>

      <div className="mt-auto">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2 rounded-[16px] border border-line bg-white p-2 shadow-[0_12px_28px_-22px_rgba(37,99,235,0.5)]">
            <span
              className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              title={user?.name || user?.email}
            >
              {(user?.name || user?.email || 'U')
                .split(/[\s@._-]+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')
                .toUpperCase()}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="focus-ring flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="sidebar-waves relative overflow-hidden rounded-[22px] px-2.5 pb-2.5 pt-10">
            <SidebarWaves />
            <div className="relative rounded-[16px] border border-white/90 bg-white p-3 shadow-[0_16px_34px_-24px_rgba(37,99,235,0.55)]">
              <div className="flex items-center gap-3">
                <span className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">
                  {(user?.name || user?.email || 'U')
                    .split(/[\s@._-]+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{user?.name || user?.email}</p>
                  {user?.name && user?.email ? <p className="truncate text-[11px] text-ink-soft">{user?.email}</p> : null}
                </div>
              </div>
              <div className="mt-2.5">
                <RoleBadge role={user?.role} />
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="focus-ring brand-gradient mt-3 flex w-full items-center justify-center gap-2 rounded-[11px] px-3 py-2.5 text-sm font-semibold text-white shadow-[0_10px_20px_-12px_rgba(37,99,235,0.9)] transition hover:brightness-105"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
