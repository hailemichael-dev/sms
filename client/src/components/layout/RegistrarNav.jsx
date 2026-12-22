import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Contact,
  CreditCard,
  FileBarChart,
  FileCheck2,
  FileText,
  Fingerprint,
  Globe,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Megaphone,
  ScrollText,
  UserRound,
  Users,
  UserSquare2,
} from 'lucide-react';

const GROUPS = [
  {
    id: 'people',
    label: 'People',
    icon: Users,
    color: '#2563eb',
    items: [
      { to: '/registrar/registration-portals', label: 'Registration Portals', icon: Globe },
      { to: '/registrar/applications', label: 'Admissions Queue', icon: Inbox },
      { to: '/registrar/students', label: 'Students', icon: Users },
      { to: '/registrar/batches', label: 'Batches', icon: UserSquare2 },
      { to: '/registrar/graduated', label: 'Graduated', icon: GraduationCap },
    ],
  },
  {
    id: 'planning',
    label: 'Academic planning',
    icon: BookOpen,
    color: '#16a35d',
    items: [
      { to: '/registrar/academic-structure', label: 'Academic structure', icon: BookOpen },
      { to: '/registrar/academic-calendar', label: 'Academic calendar', icon: CalendarDays },
      { to: '/registrar/curriculum', label: 'Curriculum', icon: ScrollText },
      { to: '/registrar/course-registration', label: 'Course registration', icon: ClipboardCheck },
    ],
  },
  {
    id: 'records',
    label: 'Records & documents',
    icon: FileText,
    color: '#8b5cf6',
    items: [
      { to: '/registrar/results', label: 'Results', icon: FileCheck2 },
      { to: '/registrar/gpa-cgpa', label: 'GPA & CGPA', icon: CreditCard },
      { to: '/registrar/grading-policy', label: 'Grading policy', icon: FileBarChart },
      { to: '/registrar/transcripts', label: 'Transcripts', icon: FileText },
      { to: '/registrar/certificates', label: 'Certificates', icon: GraduationCap },
      { to: '/registrar/issue-id', label: 'Student ID Cards', icon: Contact },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    icon: Megaphone,
    color: '#f59e0b',
    items: [
      { to: '/registrar/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/registrar/reports', label: 'Reports & exports', icon: FileBarChart },
    ],
  },
  {
    id: 'account',
    label: 'My account',
    icon: UserRound,
    color: '#0ea5e9',
    items: [
      { to: '/registrar/my-account', label: 'My account', icon: UserRound },
      { to: '/registrar/my-devices', label: 'My devices', icon: Fingerprint },
    ],
  },
];

const childClass = ({ isActive }) =>
  `focus-ring group flex items-center gap-2.5 rounded-[11px] py-2 pl-9 pr-3 text-[12.5px] font-medium transition ${
    isActive
      ? 'bg-brand-50 font-semibold text-brand-700 ring-1 ring-brand-100'
      : 'text-ink-soft hover:bg-brand-50/60 hover:text-ink'
  }`;

function matches(pathname, to) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export default function RegistrarNav({ onNavigate, collapsed = false, onExpand }) {
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const root = useRef(null);
  const activeGroup = GROUPS.find((group) => group.items.some((item) => matches(pathname, item.to)));
  const activeId = activeGroup?.id;

  // The group that holds the current page is always open; the rest open on demand.
  const isExpanded = (id) => openGroups.has(id) || id === activeId;

  useEffect(() => {
    const keepActive = () => new Set();
    const onPointerDown = (event) => {
      if (!root.current?.contains(event.target)) setOpenGroups(keepActive());
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpenGroups(keepActive());
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggle = (id) => {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        if (id === activeId) return current;
        next.delete(id);
      } else next.add(id);
      return next;
    });
  };

  if (collapsed) {
    const railClass = 'focus-ring group flex h-11 w-11 items-center justify-center rounded-[13px] transition';
    return (
      <div className="flex flex-col items-center gap-1.5">
        <NavLink
          to="/registrar/dashboard"
          end
          onClick={onNavigate}
          title="Dashboard"
          className={({ isActive }) =>
            `${railClass} ${
              isActive
                ? 'brand-gradient text-white shadow-[0_10px_22px_-12px_rgba(37,99,235,0.9)]'
                : 'text-ink-soft hover:bg-brand-50'
            }`
          }
        >
          {({ isActive }) => <LayoutDashboard className="h-5 w-5" style={isActive ? { color: '#fff' } : { color: '#2563eb' }} />}
        </NavLink>
        <NavLink
          to="/registrar/analytics"
          onClick={onNavigate}
          title="Analytics"
          className={({ isActive }) =>
            `${railClass} ${
              isActive ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100' : 'text-ink-soft hover:bg-brand-50'
            }`
          }
        >
          {({ isActive }) => <BarChart3 className="h-5 w-5" style={{ color: isActive ? '#1d4ed8' : '#8b5cf6' }} />}
        </NavLink>
        {GROUPS.map((group) => (
          <button
            key={group.id}
            type="button"
            title={group.label}
            aria-label={group.label}
            onClick={() => {
              onExpand?.();
              setOpenGroups((current) => new Set(current).add(group.id));
            }}
            className={`${railClass} ${
              group.id === activeId
                ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
                : 'text-ink-soft hover:bg-brand-50'
            }`}
          >
            <group.icon className="h-5 w-5" style={{ color: group.color }} />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div ref={root} className="space-y-1.5" data-registrar-nav>
      <NavLink
        to="/registrar/dashboard"
        end
        onClick={onNavigate}
        className={({ isActive }) =>
          `focus-ring group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[13.5px] font-semibold transition ${
            isActive
              ? 'brand-gradient text-white shadow-[0_12px_24px_-12px_rgba(37,99,235,0.9)]'
              : 'text-ink-soft hover:bg-brand-50/70 hover:text-ink'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <LayoutDashboard className="h-[18px] w-[18px] shrink-0" style={isActive ? { color: '#fff' } : { color: '#2563eb' }} />
            Dashboard
          </>
        )}
      </NavLink>

      <NavLink
        to="/registrar/analytics"
        onClick={onNavigate}
        className={({ isActive }) =>
          `focus-ring group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[13.5px] font-semibold transition ${
            isActive
              ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
              : 'text-ink-soft hover:bg-brand-50/70 hover:text-ink'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <BarChart3 className="h-[18px] w-[18px] shrink-0" style={{ color: isActive ? '#1d4ed8' : '#8b5cf6' }} />
            Analytics
          </>
        )}
      </NavLink>

      {GROUPS.map((group) => {
        const expanded = isExpanded(group.id);
        const active = group.items.some((item) => matches(pathname, item.to));
        return (
          <div key={group.id} className="rounded-[14px]">
            <button
              type="button"
              onClick={() => toggle(group.id)}
              aria-expanded={expanded}
              aria-controls={`registrar-group-${group.id}`}
              className={`focus-ring flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[13.5px] font-semibold transition ${
                active && !expanded
                  ? 'bg-brand-50/70 text-brand-800'
                  : 'text-ink-soft hover:bg-brand-50/70 hover:text-ink'
              }`}
            >
              <group.icon className="h-[18px] w-[18px] shrink-0" style={{ color: group.color }} />
              <span className="min-w-0 flex-1 truncate">{group.label}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-muted transition-transform ${expanded ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {expanded ? (
              <div id={`registrar-group-${group.id}`} className="mt-1 space-y-0.5">
                {group.items.map((item) => (
                  <NavLink key={item.to} to={item.to} onClick={onNavigate} className={childClass}>
                    {({ isActive }) => (
                      <>
                        <item.icon
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: isActive ? '#1d4ed8' : group.color, opacity: isActive ? 1 : 0.8 }}
                        />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {isActive ? <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-label="Current page" /> : null}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
