'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  BellRinging,
  CalendarBlank,
  CalendarCheck,
  ChartLineUp,
  CheckCircle,
  Clock,
  FloppyDisk,
  MagnifyingGlass,
  MapTrifold,
  PaperPlaneTilt,
  Plus,
  Prohibit,
  ShieldCheck,
  SidebarSimple,
  SignOut,
  SlidersHorizontal,
  Trash,
  Users,
  UsersThree,
  WarningCircle,
} from '@phosphor-icons/react';
import type { AdminSessionUser } from '@/lib/auth/session';
import {
  AdminTrendChart,
  AdminZoneOccupancyChart,
  type TrendPoint,
  type ZoneOccupancyPoint,
} from './AdminCharts';
import { AdminFloorPlanTab } from './AdminFloorPlanTab';

type TabKey =
  | 'overview'
  | 'reservations'
  | 'floorplan'
  | 'config'
  | 'customers'
  | 'notifications'
  | 'audit';

interface StatsData {
  date: string;
  time: string;
  timezone: string;
  todayReservations: number;
  expectedGuests: number;
  upcomingBookings: number;
  cancelledReservations: number;
  slotSummary: { total: number; available: number; reserved: number; unavailable: number };
  trendsByDate: TrendPoint[];
  occupancyByZone: ZoneOccupancyPoint[];
}

interface AdminReservationRow {
  id: string;
  bookingReference: string;
  status: string;
  source: string;
  tableId: number;
  tableNumber: string;
  zone: string;
  zoneName: string;
  guests: number;
  date: string;
  time: string;
  specialRequests: string | null;
  internalNotes: string | null;
  cancellationReason: string | null;
  customer: { id: number; name: string; email: string; phone: string | null } | null;
}

interface ConfigData {
  settings: {
    timezone: string;
    durationMinutes: number;
    slotIntervalMinutes: number;
    minLeadMinutes: number;
    maxAdvanceDays: number;
  };
  operatingHours: Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }>;
  holidays: Array<{
    id: number;
    date: string;
    name: string;
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }>;
}

interface CustomerRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  totalReservations: number;
  recentReservations: Array<{
    bookingReference: string;
    status: string;
    guests: number;
    tableNumber: string;
    date: string;
    time: string;
  }>;
}

interface NotificationRow {
  id: string;
  reservationId: string | null;
  type: string;
  recipientEmail: string;
  subject: string;
  status: string;
  providerName: string | null;
  providerMessageId: string | null;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface AuditRow {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: unknown;
  createdAt: string;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SERVICE_HOURS = ['18:00', '19:00', '20:00', '21:00', '22:00'];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'AD';
}

export function AdminShell({ user }: { user: AdminSessionUser }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [date, setDate] = useState(todayIso);
  const [time, setTime] = useState('19:00');
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null);

  const [stats, setStats] = useState<StatsData | null>(null);
  const [dayTimelineReservations, setDayTimelineReservations] = useState<AdminReservationRow[]>([]);

  const [reservations, setReservations] = useState<AdminReservationRow[]>([]);
  const [resPage, setResPage] = useState(1);
  const [resTotalPages, setResTotalPages] = useState(1);
  const [resSearch, setResSearch] = useState('');
  const [resStatus, setResStatus] = useState('');
  const [resZone, setResZone] = useState('');
  const [resDateFilter, setResDateFilter] = useState('');

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualTableId, setManualTableId] = useState(1);
  const [manualForm, setManualForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    guests: 2,
    source: 'PHONE',
    date: todayIso(),
    time: '19:00',
    specialRequests: '',
  });

  const [rescheduleTarget, setRescheduleTarget] = useState<AdminReservationRow | null>(null);
  const [rescheduleForm, setRescheduleForm] = useState({
    tableId: 1,
    date: todayIso(),
    time: '19:00',
    guests: 2,
  });

  const [config, setConfig] = useState<ConfigData | null>(null);
  const [holidayForm, setHolidayForm] = useState({
    date: todayIso(),
    name: '',
    isClosed: true,
    openTime: '18:00',
    closeTime: '23:00',
  });

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [custSearch, setCustSearch] = useState('');
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [notifSummary, setNotifSummary] = useState<Record<string, number>>({});
  const [notifStatusFilter, setNotifStatusFilter] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);

  const loadStats = useCallback(async () => {
    const [statsRes, dayRes] = await Promise.all([
      fetch(`/api/admin/stats?date=${date}&time=${time}`, { cache: 'no-store' }),
      fetch(`/api/admin/reservations?date=${date}&page=1&pageSize=50`, { cache: 'no-store' }),
    ]);
    const statsJson = (await statsRes.json()) as { data?: StatsData };
    const dayJson = (await dayRes.json()) as { data?: AdminReservationRow[] };
    if (statsRes.ok && statsJson.data) setStats(statsJson.data);
    if (dayRes.ok && dayJson.data) setDayTimelineReservations(dayJson.data);
  }, [date, time]);

  const loadReservations = useCallback(async () => {
    const qs = new URLSearchParams({
      page: String(resPage),
      pageSize: '15',
      ...(resSearch ? { search: resSearch } : {}),
      ...(resStatus ? { status: resStatus } : {}),
      ...(resZone ? { zone: resZone } : {}),
      ...(resDateFilter ? { date: resDateFilter } : {}),
    });
    const res = await fetch(`/api/admin/reservations?${qs.toString()}`, { cache: 'no-store' });
    const json = (await res.json()) as {
      data?: AdminReservationRow[];
      pagination?: { totalPages: number };
    };
    if (res.ok && json.data) {
      setReservations(json.data);
      setResTotalPages(json.pagination?.totalPages ?? 1);
    }
  }, [resPage, resSearch, resStatus, resZone, resDateFilter]);

  const loadConfig = useCallback(async () => {
    const res = await fetch('/api/admin/config', { cache: 'no-store' });
    const json = (await res.json()) as { data?: ConfigData };
    if (res.ok && json.data) setConfig(json.data);
  }, []);

  const loadCustomers = useCallback(async () => {
    const qs = new URLSearchParams({
      page: '1',
      pageSize: '30',
      ...(custSearch ? { search: custSearch } : {}),
    });
    const res = await fetch(`/api/admin/customers?${qs.toString()}`, { cache: 'no-store' });
    const json = (await res.json()) as { data?: CustomerRow[] };
    if (res.ok && json.data) setCustomers(json.data);
  }, [custSearch]);

  const loadNotifications = useCallback(async () => {
    const qs = new URLSearchParams({
      page: '1',
      pageSize: '40',
      ...(notifStatusFilter ? { status: notifStatusFilter } : {}),
    });
    const res = await fetch(`/api/admin/notifications?${qs.toString()}`, { cache: 'no-store' });
    const json = (await res.json()) as {
      data?: NotificationRow[];
      summary?: Record<string, number>;
    };
    if (res.ok && json.data) {
      setNotifications(json.data);
      if (json.summary) setNotifSummary(json.summary);
    }
  }, [notifStatusFilter]);

  const loadAudit = useCallback(async () => {
    if (user.role !== 'ADMIN') return;
    const res = await fetch('/api/admin/audit-logs?page=1&pageSize=40', { cache: 'no-store' });
    const json = (await res.json()) as { data?: AuditRow[] };
    if (res.ok && json.data) setAuditLogs(json.data);
  }, [user.role]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      if (tab === 'overview') await loadStats();
      if (tab === 'reservations') await loadReservations();
      if (tab === 'config') await loadConfig();
      if (tab === 'customers') await loadCustomers();
      if (tab === 'notifications') await loadNotifications();
      if (tab === 'audit') await loadAudit();
    };
    void run();
    return () => {
      active = false;
    };
  }, [tab, loadStats, loadReservations, loadConfig, loadCustomers, loadNotifications, loadAudit]);

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', { method: 'POST' });
    router.replace('/admin/login');
    router.refresh();
  };

  const handleCreateManual = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await fetch('/api/admin/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...manualForm,
        tableId: manualTableId,
      }),
    });
    const json = (await res.json()) as { data?: { bookingReference: string }; error?: string };
    if (!res.ok) {
      setBanner({ type: 'error', msg: json.error || 'Failed to create reservation.' });
      return;
    }
    setManualModalOpen(false);
    setBanner({
      type: 'ok',
      msg: `Created reservation ${json.data?.bookingReference ?? ''}.`,
    });
    void loadReservations();
    void loadStats();
  };

  const handleStatusChange = async (id: string, status: string) => {
    setBanner(null);
    const cancellationReason =
      status === 'CANCELLED'
        ? window.prompt('Optional cancellation reason:') ?? undefined
        : undefined;
    const res = await fetch(`/api/admin/reservations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', status, cancellationReason }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({ type: 'error', msg: json.error || 'Status update failed.' });
      return;
    }
    setBanner({ type: 'ok', msg: `Reservation updated to ${status}.` });
    void loadReservations();
    void loadStats();
  };

  const handleRescheduleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBanner(null);
    const res = await fetch(`/api/admin/reservations/${rescheduleTarget.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reschedule',
        ...rescheduleForm,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({ type: 'error', msg: json.error || 'Reschedule failed.' });
      return;
    }
    setRescheduleTarget(null);
    setBanner({ type: 'ok', msg: 'Reservation rescheduled atomically.' });
    void loadReservations();
    void loadStats();
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setBanner(null);
    const res = await fetch('/api/admin/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: config.settings,
        operatingHours: config.operatingHours,
      }),
    });
    const json = (await res.json()) as { data?: ConfigData; error?: string };
    if (!res.ok) {
      setBanner({ type: 'error', msg: json.error || 'Failed to save configuration.' });
      return;
    }
    if (json.data) setConfig(json.data);
    setBanner({ type: 'ok', msg: 'Restaurant configuration saved.' });
  };

  const handleAddHoliday = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await fetch('/api/admin/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upsertHoliday: holidayForm }),
    });
    const json = (await res.json()) as { data?: ConfigData; error?: string };
    if (!res.ok) {
      setBanner({ type: 'error', msg: json.error || 'Failed to save holiday.' });
      return;
    }
    if (json.data) setConfig(json.data);
    setHolidayForm((f) => ({ ...f, name: '' }));
    setBanner({ type: 'ok', msg: 'Special holiday saved.' });
  };

  const navItems: Array<{ key: TabKey; label: string; icon: ReactNode }> = [
    { key: 'overview', label: 'Overview', icon: <ChartLineUp size={18} /> },
    { key: 'reservations', label: 'Reservations', icon: <CalendarCheck size={18} /> },
    { key: 'floorplan', label: 'Live Floor Plan', icon: <MapTrifold size={18} /> },
    { key: 'config', label: 'Configuration', icon: <SlidersHorizontal size={18} /> },
    { key: 'customers', label: 'Customers', icon: <Users size={18} /> },
    { key: 'notifications', label: 'Notifications', icon: <BellRinging size={18} /> },
    ...(user.role === 'ADMIN'
      ? [{ key: 'audit' as TabKey, label: 'Audit Logs', icon: <ShieldCheck size={18} /> }]
      : []),
  ];

  const occupancyPct =
    stats && stats.slotSummary.total > 0
      ? Math.round((stats.slotSummary.reserved / stats.slotSummary.total) * 100)
      : 0;

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`}>
        <div className="admin-sidebar-top">
          {!sidebarCollapsed && (
            <div>
              <p className="admin-eyebrow">THE ASTHETICS</p>
              <div style={{ fontSize: '15px', fontWeight: 600, color: '#101512' }}>
                Hospitality Console
              </div>
            </div>
          )}
          <button
            type="button"
            className="admin-collapse-btn"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            <SidebarSimple size={16} />
          </button>
        </div>

        <nav className="admin-nav" aria-label="Admin sections">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              title={item.label}
              className={tab === item.key ? 'is-active' : ''}
              onClick={() => setTab(item.key)}
            >
              {item.icon}
              {!sidebarCollapsed && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        <div className="admin-user-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div className="admin-avatar">{getInitials(user.name)}</div>
            {!sidebarCollapsed && (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user.name}
                </div>
                <div style={{ fontSize: '11.5px', color: '#4A534D' }}>{user.role}</div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="admin-collapse-btn"
            title="Sign Out"
            aria-label="Sign Out"
            onClick={() => void handleLogout()}
          >
            <SignOut size={16} />
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>
              Sign Out
            </span>
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-header">
          <div>
            <p className="admin-eyebrow">OPERATIONS · {tab.toUpperCase()}</p>
            <h2 className="admin-title">
              {tab === 'overview' && 'Live Service Overview'}
              {tab === 'reservations' && 'Reservation Management'}
              {tab === 'floorplan' && '36-Table Live Floor Plan'}
              {tab === 'config' && 'Restaurant Configuration'}
              {tab === 'customers' && 'Customer Directory'}
              {tab === 'notifications' && 'Notification Outbox & Delivery'}
              {tab === 'audit' && 'Administrative Audit Log'}
            </h2>
          </div>
          <div className="admin-toolbar">
            {tab === 'overview' && (
              <>
                <input
                  className="admin-input"
                  type="date"
                  aria-label="Overview date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
                <input
                  className="admin-input"
                  type="time"
                  aria-label="Overview time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </>
            )}
            <button
              type="button"
              className="admin-btn"
              onClick={() => {
                setManualTableId(1);
                setManualModalOpen(true);
              }}
            >
              <Plus size={15} />
              <span>New Booking</span>
            </button>
          </div>
        </header>

        {banner && (
          <div className={banner.type === 'error' ? 'admin-alert-error' : 'admin-alert-ok'}>
            {banner.msg}
          </div>
        )}

        {tab === 'overview' && stats && (
          <>
            <div className="admin-kpi-grid">
              <div className="admin-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Today&apos;s Reservations</span>
                  <span className="admin-kpi-icon">
                    <CalendarCheck size={18} weight="duotone" />
                  </span>
                </div>
                <span className="admin-kpi-value">{stats.todayReservations}</span>
                <span className="admin-kpi-sub">
                  {stats.cancelledReservations} cancelled on {stats.date}
                </span>
              </div>

              <div className="admin-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Expected Covers</span>
                  <span className="admin-kpi-icon">
                    <UsersThree size={18} weight="duotone" />
                  </span>
                </div>
                <span className="admin-kpi-value">{stats.expectedGuests}</span>
                <span className="admin-kpi-sub">Confirmed &amp; seated guests</span>
              </div>

              <div className="admin-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Slot Occupancy ({time})</span>
                  <span className="admin-kpi-icon">
                    <MapTrifold size={18} weight="duotone" />
                  </span>
                </div>
                <span className="admin-kpi-value">{occupancyPct}%</span>
                <span className="admin-kpi-sub">
                  {stats.slotSummary.reserved} reserved · {stats.slotSummary.available} open
                </span>
              </div>

              <div className="admin-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Upcoming Queue</span>
                  <span className="admin-kpi-icon">
                    <Clock size={18} weight="duotone" />
                  </span>
                </div>
                <span className="admin-kpi-value">{stats.upcomingBookings}</span>
                <span className="admin-kpi-sub">Active future bookings</span>
              </div>
            </div>

            <div className="admin-charts-grid">
              <div className="admin-card">
                <div className="admin-kpi-top">
                  <div>
                    <p className="admin-eyebrow">7-DAY RESERVATION &amp; COVER TREND</p>
                    <div style={{ fontSize: '13px', color: '#4A534D' }}>
                      Live database bookings &amp; expected guests around {stats.date}
                    </div>
                  </div>
                </div>
                <AdminTrendChart data={stats.trendsByDate} />
              </div>

              <div className="admin-card">
                <div>
                  <p className="admin-eyebrow">OCCUPANCY BY DINING ZONE ({time})</p>
                  <div style={{ fontSize: '13px', color: '#4A534D' }}>
                    Percentage of tables reserved per zone
                  </div>
                </div>
                <AdminZoneOccupancyChart data={stats.occupancyByZone} />
              </div>
            </div>

            <div className="admin-card">
              <div className="admin-kpi-top">
                <div>
                  <p className="admin-eyebrow">SERVICE TIMELINE · {stats.date}</p>
                  <div style={{ fontSize: '13px', color: '#4A534D' }}>
                    Hourly seating schedule across all 36 tables
                  </div>
                </div>
              </div>
              <div className="admin-timeline">
                {SERVICE_HOURS.map((hour) => {
                  const hourPrefix = hour.slice(0, 2);
                  const matching = dayTimelineReservations.filter((r) =>
                    r.time.startsWith(hourPrefix)
                  );
                  return (
                    <div key={hour} className="admin-timeline-row">
                      <span className="admin-mono" style={{ color: '#4A534D', paddingTop: '4px' }}>
                        {hour}
                      </span>
                      <div className="admin-timeline-slots">
                        {matching.length === 0 ? (
                          <span style={{ fontSize: '12px', color: '#4A534D', paddingTop: '4px' }}>
                            Open seating
                          </span>
                        ) : (
                          matching.map((r) => (
                            <span key={r.id} className="admin-slot-chip">
                              <strong className="admin-mono">{r.tableNumber}</strong>
                              <span>{r.customer?.name ?? 'Guest'}</span>
                              <span style={{ color: '#4A534D' }}>({r.guests})</span>
                              <span className={`admin-badge ${r.status}`}>{r.status}</span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {tab === 'reservations' && (
          <>
            <div className="admin-toolbar">
              <div className="admin-search-wrap">
                <MagnifyingGlass size={15} />
                <input
                  className="admin-input"
                  placeholder="Search ref, name, email, phone…"
                  value={resSearch}
                  onChange={(e) => {
                    setResSearch(e.target.value);
                    setResPage(1);
                  }}
                />
              </div>
              <input
                className="admin-input"
                type="date"
                aria-label="Filter by date"
                value={resDateFilter}
                onChange={(e) => {
                  setResDateFilter(e.target.value);
                  setResPage(1);
                }}
              />
              <select
                className="admin-select"
                aria-label="Filter by zone"
                value={resZone}
                onChange={(e) => {
                  setResZone(e.target.value);
                  setResPage(1);
                }}
              >
                <option value="">All zones</option>
                <option value="Window">Window</option>
                <option value="Dining">Main Dining</option>
                <option value="Terrace">Terrace</option>
                <option value="Sunset">Sunset Lounge</option>
              </select>
              <select
                className="admin-select"
                aria-label="Filter by status"
                value={resStatus}
                onChange={(e) => {
                  setResStatus(e.target.value);
                  setResPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="SEATED">Seated</option>
                <option value="COMPLETED">Completed</option>
                <option value="NO_SHOW">No Show</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Guest</th>
                    <th>Table</th>
                    <th>Date &amp; Time</th>
                    <th>Party</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reservations.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ color: '#4A534D', textAlign: 'center', padding: '28px' }}>
                        No reservations match the current filters.
                      </td>
                    </tr>
                  ) : (
                    reservations.map((r) => (
                      <tr key={r.id}>
                        <td className="admin-mono">
                          <strong>{r.bookingReference}</strong>
                        </td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{r.customer?.name ?? 'Guest'}</div>
                          <div style={{ fontSize: '11.5px', color: '#4A534D' }}>
                            {r.customer?.email}
                          </div>
                        </td>
                        <td>
                          {r.tableNumber} · {r.zoneName}
                        </td>
                        <td className="admin-mono">
                          {r.date} {r.time}
                        </td>
                        <td>{r.guests}</td>
                        <td>{r.source}</td>
                        <td>
                          <span className={`admin-badge ${r.status}`}>{r.status}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {r.status === 'CONFIRMED' && (
                              <button
                                className="admin-btn-ghost"
                                type="button"
                                onClick={() => void handleStatusChange(r.id, 'SEATED')}
                              >
                                Seat
                              </button>
                            )}
                            {(r.status === 'CONFIRMED' || r.status === 'SEATED') && (
                              <>
                                <button
                                  className="admin-btn-ghost"
                                  type="button"
                                  onClick={() => void handleStatusChange(r.id, 'COMPLETED')}
                                >
                                  Complete
                                </button>
                                <button
                                  className="admin-btn-ghost"
                                  type="button"
                                  onClick={() => {
                                    setRescheduleTarget(r);
                                    setRescheduleForm({
                                      tableId: r.tableId,
                                      date: r.date,
                                      time: r.time,
                                      guests: r.guests,
                                    });
                                  }}
                                >
                                  Reschedule
                                </button>
                              </>
                            )}
                            {r.status === 'CONFIRMED' && (
                              <button
                                className="admin-btn-ghost"
                                type="button"
                                onClick={() => void handleStatusChange(r.id, 'NO_SHOW')}
                              >
                                No-show
                              </button>
                            )}
                            {r.status !== 'CANCELLED' && r.status !== 'COMPLETED' && (
                              <button
                                className="admin-btn-danger"
                                type="button"
                                onClick={() => void handleStatusChange(r.id, 'CANCELLED')}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-toolbar">
              <button
                className="admin-btn-ghost"
                type="button"
                disabled={resPage <= 1}
                onClick={() => setResPage((p) => p - 1)}
              >
                Previous
              </button>
              <span style={{ fontSize: '12.5px', color: '#4A534D' }}>
                Page {resPage} of {resTotalPages}
              </span>
              <button
                className="admin-btn-ghost"
                type="button"
                disabled={resPage >= resTotalPages}
                onClick={() => setResPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}

        {tab === 'floorplan' && (
          <AdminFloorPlanTab
            date={date}
            time={time}
            onDateChange={setDate}
            onTimeChange={setTime}
            userRole={user.role}
            onOpenManualBooking={(tableId) => {
              setManualTableId(tableId);
              setManualForm((f) => ({ ...f, date, time }));
              setManualModalOpen(true);
            }}
          />
        )}

        {tab === 'config' && config && (
          <div className="admin-grid-2">
            <form className="admin-card" onSubmit={handleSaveConfig}>
              <p className="admin-eyebrow">SCHEDULING &amp; OPERATING HOURS</p>
              <label className="admin-field">
                Timezone (IANA)
                <input
                  className="admin-input"
                  value={config.settings.timezone}
                  disabled={user.role !== 'ADMIN'}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      settings: { ...config.settings, timezone: e.target.value },
                    })
                  }
                />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label className="admin-field">
                  Duration (min)
                  <input
                    className="admin-input"
                    type="number"
                    value={config.settings.durationMinutes}
                    disabled={user.role !== 'ADMIN'}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        settings: {
                          ...config.settings,
                          durationMinutes: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
                <label className="admin-field">
                  Slot interval (min)
                  <input
                    className="admin-input"
                    type="number"
                    value={config.settings.slotIntervalMinutes}
                    disabled={user.role !== 'ADMIN'}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        settings: {
                          ...config.settings,
                          slotIntervalMinutes: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
                <label className="admin-field">
                  Min lead time (min)
                  <input
                    className="admin-input"
                    type="number"
                    value={config.settings.minLeadMinutes}
                    disabled={user.role !== 'ADMIN'}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        settings: {
                          ...config.settings,
                          minLeadMinutes: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
                <label className="admin-field">
                  Max advance (days)
                  <input
                    className="admin-input"
                    type="number"
                    value={config.settings.maxAdvanceDays}
                    disabled={user.role !== 'ADMIN'}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        settings: {
                          ...config.settings,
                          maxAdvanceDays: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              </div>

              {config.operatingHours.map((oh, idx) => (
                <div
                  key={oh.dayOfWeek}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto auto auto',
                    gap: '8px',
                    alignItems: 'center',
                    fontSize: '13px',
                  }}
                >
                  <span>{DAY_NAMES[oh.dayOfWeek]}</span>
                  <input
                    className="admin-input"
                    type="time"
                    value={oh.openTime}
                    disabled={user.role !== 'ADMIN' || oh.isClosed}
                    onChange={(e) => {
                      const next = [...config.operatingHours];
                      next[idx] = { ...oh, openTime: e.target.value };
                      setConfig({ ...config, operatingHours: next });
                    }}
                  />
                  <input
                    className="admin-input"
                    type="time"
                    value={oh.closeTime}
                    disabled={user.role !== 'ADMIN' || oh.isClosed}
                    onChange={(e) => {
                      const next = [...config.operatingHours];
                      next[idx] = { ...oh, closeTime: e.target.value };
                      setConfig({ ...config, operatingHours: next });
                    }}
                  />
                  <label style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={oh.isClosed}
                      disabled={user.role !== 'ADMIN'}
                      onChange={(e) => {
                        const next = [...config.operatingHours];
                        next[idx] = { ...oh, isClosed: e.target.checked };
                        setConfig({ ...config, operatingHours: next });
                      }}
                    />
                    Closed
                  </label>
                </div>
              ))}

              {user.role === 'ADMIN' ? (
                <button className="admin-btn" type="submit">
                  <FloppyDisk size={15} />
                  <span>Save Configuration</span>
                </button>
              ) : (
                <p style={{ margin: 0, fontSize: '12.5px', color: '#4A534D' }}>
                  Only ADMIN users may modify restaurant configuration.
                </p>
              )}
            </form>

            <div className="admin-card" style={{ alignContent: 'start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CalendarBlank size={15} color="#243B30" />
                <p className="admin-eyebrow" style={{ margin: 0 }}>SPECIAL HOLIDAYS &amp; CLOSURES</p>
              </div>
              {user.role === 'ADMIN' && (
                <form onSubmit={handleAddHoliday} style={{ display: 'grid', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <input
                      className="admin-input"
                      type="date"
                      value={holidayForm.date}
                      onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                      required
                    />
                    <input
                      className="admin-input"
                      placeholder="Holiday name"
                      value={holidayForm.name}
                      onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <label style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '13px' }}>
                    <input
                      type="checkbox"
                      checked={holidayForm.isClosed}
                      onChange={(e) =>
                        setHolidayForm({ ...holidayForm, isClosed: e.target.checked })
                      }
                    />
                    Closed all day
                  </label>
                  <button className="admin-btn-ghost" type="submit">
                    Add / Update Holiday
                  </button>
                </form>
              )}

              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Event</th>
                      <th>Status</th>
                      {user.role === 'ADMIN' && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {config.holidays.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ color: '#4A534D' }}>
                          No special holidays configured.
                        </td>
                      </tr>
                    ) : (
                      config.holidays.map((h) => (
                        <tr key={h.id}>
                          <td className="admin-mono">{h.date}</td>
                          <td>{h.name}</td>
                          <td>{h.isClosed ? 'Closed' : `${h.openTime}–${h.closeTime}`}</td>
                          {user.role === 'ADMIN' && (
                            <td>
                              <button
                                className="admin-btn-danger"
                                type="button"
                                onClick={async () => {
                                  const res = await fetch('/api/admin/config', {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ deleteHolidayDate: h.date }),
                                  });
                                  const json = (await res.json()) as { data?: ConfigData };
                                  if (res.ok && json.data) setConfig(json.data);
                                }}
                              >
                                <Trash size={13} />
                                <span>Remove</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'customers' && (
          <>
            <div className="admin-toolbar">
              <div className="admin-search-wrap">
                <MagnifyingGlass size={15} />
                <input
                  className="admin-input"
                  placeholder="Search customer name, email, phone…"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Bookings</th>
                    <th>Recent History</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: '#4A534D', textAlign: 'center', padding: '28px' }}>
                        No customer records found.
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span className="admin-avatar" style={{ width: '28px', height: '28px', fontSize: '11px' }}>
                              {getInitials(c.name)}
                            </span>
                            <span style={{ fontWeight: 500 }}>{c.name}</span>
                          </div>
                        </td>
                        <td>{c.email}</td>
                        <td>{c.phone || '—'}</td>
                        <td>{c.totalReservations}</td>
                        <td>
                          {c.recentReservations.map((r) => (
                            <div key={r.bookingReference} style={{ fontSize: '12px' }}>
                              <span className="admin-mono">{r.bookingReference}</span> · {r.tableNumber} ·{' '}
                              {r.date} ({r.status})
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'notifications' && (
          <>
            <div className="admin-kpi-grid">
              {(['PENDING', 'SENT', 'FAILED', 'CANCELLED'] as const).map((st) => {
                const Icon =
                  st === 'SENT'
                    ? CheckCircle
                    : st === 'FAILED'
                      ? WarningCircle
                      : st === 'CANCELLED'
                        ? Prohibit
                        : Clock;
                return (
                  <div key={st} className="admin-card">
                    <div className="admin-kpi-head">
                      <span className="admin-kpi-label">{st}</span>
                      <span className="admin-kpi-icon" aria-hidden="true">
                        <Icon size={16} />
                      </span>
                    </div>
                    <span className="admin-kpi-value">{notifSummary[st] ?? 0}</span>
                  </div>
                );
              })}
            </div>

            <div className="admin-toolbar">
              <select
                className="admin-select"
                value={notifStatusFilter}
                onChange={(e) => setNotifStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="SENT">Sent</option>
                <option value="FAILED">Failed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              {user.role === 'ADMIN' && (
                <button
                  type="button"
                  className="admin-btn"
                  onClick={async () => {
                    setBanner(null);
                    const res = await fetch('/api/admin/notifications', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'process' }),
                    });
                    const json = (await res.json()) as {
                      data?: { claimed: number; sent: number; failed: number };
                      error?: string;
                    };
                    if (!res.ok) {
                      setBanner({ type: 'error', msg: json.error || 'Outbox processing failed.' });
                    } else {
                      setBanner({
                        type: 'ok',
                        msg: `Processed ${json.data?.claimed ?? 0} notifications (sent: ${json.data?.sent ?? 0}, failed: ${json.data?.failed ?? 0}).`,
                      });
                      void loadNotifications();
                    }
                  }}
                >
                  <PaperPlaneTilt size={15} />
                  <span>Process Due Outbox</span>
                </button>
              )}
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Recipient</th>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Attempts</th>
                    <th>Provider / Error</th>
                    {user.role === 'ADMIN' && <th />}
                  </tr>
                </thead>
                <tbody>
                  {notifications.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ color: '#4A534D', textAlign: 'center', padding: '28px' }}>
                        No notification events recorded.
                      </td>
                    </tr>
                  ) : (
                    notifications.map((n) => (
                      <tr key={n.id}>
                        <td style={{ fontSize: '12px', fontWeight: 500 }}>{n.type}</td>
                        <td>{n.recipientEmail}</td>
                        <td>{n.subject}</td>
                        <td>
                          <span
                            className={`admin-badge ${
                              n.status === 'SENT'
                                ? 'CONFIRMED'
                                : n.status === 'FAILED'
                                  ? 'CANCELLED'
                                  : 'COMPLETED'
                            }`}
                          >
                            {n.status}
                          </span>
                        </td>
                        <td className="admin-mono">
                          {n.attempts}/{n.maxAttempts}
                        </td>
                        <td style={{ fontSize: '12px', color: n.lastError ? '#9F3A32' : '#4A534D' }}>
                          {n.lastError || n.providerName || '—'}
                        </td>
                        {user.role === 'ADMIN' && (
                          <td>
                            {n.status === 'FAILED' && (
                              <button
                                type="button"
                                className="admin-btn-ghost"
                                onClick={async () => {
                                  const res = await fetch('/api/admin/notifications', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ action: 'retry', notificationId: n.id }),
                                  });
                                  if (res.ok) {
                                    setBanner({ type: 'ok', msg: 'Notification retried.' });
                                    void loadNotifications();
                                  }
                                }}
                              >
                                Retry
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'audit' && user.role === 'ADMIN' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td>
                      {l.actorEmail} ({l.actorRole})
                    </td>
                    <td className="admin-mono">{l.action}</td>
                    <td className="admin-mono">
                      {l.targetType}:{l.targetId}
                    </td>
                    <td style={{ fontSize: '11.5px', color: '#4A534D' }}>
                      {l.metadata ? JSON.stringify(l.metadata) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {manualModalOpen && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={handleCreateManual}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>New Manual Reservation</h3>
              <button
                type="button"
                className="admin-btn-ghost"
                onClick={() => setManualModalOpen(false)}
              >
                Close
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="admin-field">
                Table (1–36)
                <input
                  className="admin-input"
                  type="number"
                  min={1}
                  max={36}
                  value={manualTableId}
                  onChange={(e) => setManualTableId(Number(e.target.value))}
                  required
                />
              </label>
              <label className="admin-field">
                Source
                <select
                  className="admin-select"
                  value={manualForm.source}
                  onChange={(e) => setManualForm({ ...manualForm, source: e.target.value })}
                >
                  <option value="PHONE">Phone</option>
                  <option value="WALK_IN">Walk-in</option>
                  <option value="ONLINE">Online</option>
                </select>
              </label>
              <label className="admin-field">
                Date
                <input
                  className="admin-input"
                  type="date"
                  value={manualForm.date}
                  onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                  required
                />
              </label>
              <label className="admin-field">
                Time
                <input
                  className="admin-input"
                  type="time"
                  value={manualForm.time}
                  onChange={(e) => setManualForm({ ...manualForm, time: e.target.value })}
                  required
                />
              </label>
              <label className="admin-field">
                First name
                <input
                  className="admin-input"
                  value={manualForm.firstName}
                  onChange={(e) => setManualForm({ ...manualForm, firstName: e.target.value })}
                  required
                />
              </label>
              <label className="admin-field">
                Last name
                <input
                  className="admin-input"
                  value={manualForm.lastName}
                  onChange={(e) => setManualForm({ ...manualForm, lastName: e.target.value })}
                  required
                />
              </label>
              <label className="admin-field">
                Email
                <input
                  className="admin-input"
                  type="email"
                  value={manualForm.email}
                  onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                  required
                />
              </label>
              <label className="admin-field">
                Guests (1–4)
                <input
                  className="admin-input"
                  type="number"
                  min={1}
                  max={4}
                  value={manualForm.guests}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, guests: Number(e.target.value) })
                  }
                  required
                />
              </label>
            </div>
            <button className="admin-btn" type="submit">
              Confirm Manual Booking
            </button>
          </form>
        </div>
      )}

      {rescheduleTarget && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={handleRescheduleSubmit}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>
                Reschedule {rescheduleTarget.bookingReference}
              </h3>
              <button
                type="button"
                className="admin-btn-ghost"
                onClick={() => setRescheduleTarget(null)}
              >
                Close
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="admin-field">
                Table (1–36)
                <input
                  className="admin-input"
                  type="number"
                  min={1}
                  max={36}
                  value={rescheduleForm.tableId}
                  onChange={(e) =>
                    setRescheduleForm({ ...rescheduleForm, tableId: Number(e.target.value) })
                  }
                  required
                />
              </label>
              <label className="admin-field">
                Guests (1–4)
                <input
                  className="admin-input"
                  type="number"
                  min={1}
                  max={4}
                  value={rescheduleForm.guests}
                  onChange={(e) =>
                    setRescheduleForm({ ...rescheduleForm, guests: Number(e.target.value) })
                  }
                  required
                />
              </label>
              <label className="admin-field">
                New Date
                <input
                  className="admin-input"
                  type="date"
                  value={rescheduleForm.date}
                  onChange={(e) =>
                    setRescheduleForm({ ...rescheduleForm, date: e.target.value })
                  }
                  required
                />
              </label>
              <label className="admin-field">
                New Time
                <input
                  className="admin-input"
                  type="time"
                  value={rescheduleForm.time}
                  onChange={(e) =>
                    setRescheduleForm({ ...rescheduleForm, time: e.target.value })
                  }
                  required
                />
              </label>
            </div>
            <button className="admin-btn" type="submit">
              Save Reschedule
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
