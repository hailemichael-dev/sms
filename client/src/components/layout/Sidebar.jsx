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
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['ADMIN'] },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, roles: ['ADMIN'] },
  { to: '/admin/sessions', label: 'Sessions', icon: ShieldCheck, roles: ['ADMIN'] },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: ['ADMIN'] },
  { to: '/admin/users', label: 'Users', icon: Users, roles: ['ADMIN'] },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone, roles: ['ADMIN'] },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell, roles: ['ADMIN'] },
  { to: '/admin/export', label: 'Export Center', icon: Download, roles: ['ADMIN'] },
  { to: '/admin/settings', label: 'System Settings', icon: Settings2, roles: ['ADMIN'] },
  { to: '/registrar', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['REGISTRAR'] },
  { to: '/teacher/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['TEACHER'] },
  { to: '/teacher/classes', label: 'Classes', icon: BookOpen, roles: ['TEACHER'] },
  { to: '/teacher/students', label: 'Students', icon: Users, roles: ['TEACHER'] },
  { to: '/teacher/attendance', label: 'Attendance', icon: ClipboardCheck, roles: ['TEACHER'] },
  { to: '/teacher/assessments', label: 'Assessments', icon: ClipboardList, roles: ['TEACHER'] },
  { to: '/teacher/quizzes', label: 'Quizzes & Exams', icon: FileQuestion, roles: ['TEACHER'] },
  { to: '/teacher/course-mark-policy', label: 'Course mark policy', icon: SlidersHorizontal, roles: ['TEACHER'] },
  { to: '/teacher/course-marks', label: 'Course marks', icon: Calculator, roles: ['TEACHER'] },
  { to: '/teacher/department-ranking', label: 'Department Ranking', icon: Trophy, roles: ['TEACHER'] },
  { to: '/teacher/materials', label: 'Materials', icon: FolderOpen, roles: ['TEACHER'] },
  { to: '/teacher/reports', label: 'Reports', icon: FileBarChart, roles: ['TEACHER'] },
  { to: '/notifications', label: 'Notifications', icon: Bell, roles: ['TEACHER'], showUnread: true },
  { to: '/accountant', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['ACCOUNTANT'] },
];

const itemClass = ({ isActive }, collapsed) =>
  `focus-ring group relative flex items-center rounded-[10px] text-sm font-medium transition-colors ${
    collapsed ? 'h-10 w-10 justify-center self-center px-0' : 'gap-3 px-3 py-2'
  } ${
    isActive
      ? 'bg-brand-600 text-white'
      : 'text-ink-soft hover:bg-paper hover:text-ink'
  }`;

const iconClass = ({ isActive }, collapsed) =>
  `${collapsed ? 'h-5 w-5' : 'h-4 w-4'} shrink-0 transition-colors ${isActive ? 'text-white' : 'text-muted group-hover:text-ink'}`;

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
            <item.icon className={iconClass({ isActive }, collapsed)} />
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
            className="focus-ring rounded-xl p-2 text-ink-soft transition hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
            title={collapsed ? 'Expand menu' : 'Collapse menu'}
            className="focus-ring rounded-xl p-2 text-ink-soft transition hover:bg-white hover:text-ink"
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

      <div className={`mt-auto rounded-[14px] border border-line bg-paper-2 ${collapsed ? 'p-2' : 'p-3'}`}>
        <div className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}>
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white"
            title={collapsed ? user?.name || user?.email : undefined}
          >
            {(user?.name || user?.email || 'U')
              .split(/[\s@._-]+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join('')
              .toUpperCase()}
          </span>
          {collapsed ? null : (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{user?.name || user?.email}</p>
                {user?.name ? <p className="truncate text-xs text-ink-soft">{user?.email}</p> : null}
              </div>
              <RoleBadge role={user?.role} />
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title={collapsed ? 'Sign out' : undefined}
          aria-label={collapsed ? 'Sign out' : undefined}
          className={`focus-ring mt-3 flex items-center justify-center gap-2 rounded-[10px] bg-ink text-sm font-semibold text-white transition-colors hover:bg-ink/85 ${
            collapsed ? 'h-10 w-full px-0' : 'w-full px-3 py-2.5'
          }`}
        >
          <LogOut className="h-4 w-4" />
          {collapsed ? null : 'Sign out'}
        </button>
      </div>
    </div>
  );
}
