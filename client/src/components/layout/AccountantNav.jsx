import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  Receipt,
  BookOpen,
  AlertTriangle,
  Gift,
  Trophy,
  FileBarChart,
  Settings,
  BarChart3,
  Megaphone,
} from 'lucide-react';

const financeNavSections = [
  {
    title: 'Operations',
    items: [
      { to: '/accountant/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true, color: '#2563eb' },
      { to: '/accountant/cycles', label: 'Payment Cycles', icon: CalendarDays, color: '#16a35d' },
      { to: '/accountant/collections', label: 'Collections', icon: Receipt, color: '#8b5cf6' },
      { to: '/accountant/ledger', label: 'Payments Ledger', icon: BookOpen, color: '#f59e0b' },
      { to: '/accountant/awards', label: 'Award Payments', icon: Trophy, color: '#0ea5e9' },
      { to: '/accountant/announcements', label: 'Announcements', icon: Megaphone, color: '#f43f5e' },
    ],
  },
  {
    title: 'Compliance & Holds',
    items: [
      { to: '/accountant/overdue', label: 'Overdue & Holds', icon: AlertTriangle, color: '#f43f5e' },
      { to: '/accountant/waivers', label: 'Waivers & Grants', icon: Gift, color: '#14b8a6' },
    ],
  },
  {
    title: 'Analytics & Admin',
    items: [
      { to: '/accountant/analytics', label: 'Finance Analytics', icon: BarChart3, color: '#8b5cf6' },
      { to: '/accountant/reports', label: 'Reports & 13-Months', icon: FileBarChart, color: '#0ea5e9' },
      { to: '/accountant/settings', label: 'Finance Settings', icon: Settings, color: '#64748b' },
    ],
  },
];

const itemClass = ({ isActive }, collapsed) =>
  `focus-ring group relative flex items-center rounded-[14px] text-[13.5px] font-semibold transition ${
    collapsed ? 'h-11 w-11 justify-center self-center px-0' : 'gap-3 px-3 py-2.5'
  } ${
    isActive
      ? 'brand-gradient text-white shadow-[0_12px_24px_-12px_rgba(37,99,235,0.9)]'
      : 'text-ink-soft hover:bg-brand-50/70 hover:text-ink'
  }`;

export default function AccountantNav({ onNavigate, collapsed }) {
  return (
    <div className="flex flex-col gap-5">
      {financeNavSections.map((section) => (
        <div key={section.title} className="flex flex-col gap-1">
          {collapsed ? null : (
            <p className="px-3.5 pb-1 text-[11px] font-semibold text-muted">
              {section.title}
            </p>
          )}
          {section.items.map((item) => (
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
                    style={isActive ? { color: '#fff' } : { color: item.color }}
                  />
                  {collapsed ? null : <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </div>
  );
}
