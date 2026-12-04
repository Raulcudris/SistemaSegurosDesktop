import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import logoDescar from '../assets/logo-descar.png';
import { api } from '../lib/api';
import { useAppInfo } from '../lib/app-context';
import { useAuth } from '../lib/auth-context';
import { cn, initials } from '../lib/format';
import { Icon, type IconName } from './Icon';
import { Button } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  adminOnly?: boolean;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Principal',
    items: [
      { to: '/', label: 'Tablero', icon: 'dashboard', end: true },
      { to: '/operaciones', label: 'Operaciones', icon: 'operations' },
      { to: '/clientes', label: 'Clientes', icon: 'users' },
      { to: '/vehiculos', label: 'Vehículos', icon: 'car' },
      { to: '/alertas', label: 'Alertas', icon: 'bell' },
    ],
  },
  {
    title: 'Finanzas',
    items: [
      { to: '/pagos', label: 'Pagos', icon: 'money' },
      { to: '/egresos', label: 'Egresos', icon: 'expenses' },
      { to: '/reportes', label: 'Reportes', icon: 'reports' },
    ],
  },
  {
    title: 'Herramientas',
    items: [
      { to: '/importar', label: 'Importar Excel', icon: 'import' },
      { to: '/mantenimiento', label: 'Mantenimiento', icon: 'wrench' },
      { to: '/usuarios', label: 'Usuarios', icon: 'user', adminOnly: true },
      { to: '/configuracion', label: 'Configuración', icon: 'settings' },
    ],
  },
];

const TITLES: Array<{ match: RegExp; title: string; subtitle: string }> = [
  { match: /^\/$/, title: 'Tablero', subtitle: 'Resumen general del negocio' },
  { match: /^\/operaciones\/nueva$/, title: 'Nueva operación', subtitle: 'Registra un trámite' },
  { match: /^\/operaciones\/\d+\/editar$/, title: 'Editar operación', subtitle: 'Actualiza los datos del trámite' },
  { match: /^\/operaciones\/\d+$/, title: 'Detalle de operación', subtitle: 'Liquidación, pagos y egresos' },
  { match: /^\/operaciones$/, title: 'Operaciones', subtitle: 'Historial y gestión de trámites' },
  { match: /^\/clientes$/, title: 'Clientes', subtitle: 'Directorio de personas' },
  { match: /^\/vehiculos$/, title: 'Vehículos', subtitle: 'Vehículos registrados' },
  { match: /^\/alertas$/, title: 'Alertas', subtitle: 'Vencimientos y recordatorios' },
  { match: /^\/pagos$/, title: 'Pagos', subtitle: 'Recaudo, abonos e historial' },
  { match: /^\/egresos$/, title: 'Egresos', subtitle: 'Gastos y pagos operativos' },
  { match: /^\/reportes$/, title: 'Reportes', subtitle: 'Ingresos, egresos y utilidad' },
  { match: /^\/importar$/, title: 'Importar Excel', subtitle: 'Carga controlada del histórico' },
  { match: /^\/mantenimiento$/, title: 'Mantenimiento', subtitle: 'Duplicados y conciliación de datos' },
  { match: /^\/usuarios$/, title: 'Usuarios', subtitle: 'Cuentas de acceso y permisos' },
  { match: /^\/configuracion$/, title: 'Configuración', subtitle: 'Conexión y preferencias' },
];

function Sidebar({ onNavigate, alertCount }: { onNavigate?: () => void; alertCount: number }) {
  const { info } = useAppInfo();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.adminOnly || user?.rol === 'ADMIN'),
  }));

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#0b1220] via-[#0d1728] to-[#0b1220]">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full ring-2 ring-white/10 shadow-lg shadow-black/30">
          <img src={logoDescar} alt="DESCAR" className="h-full w-full object-cover" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-white">DESCAR</p>
          <p className="truncate text-[11px] text-slate-400">Seguros y gestiones</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {navGroups.map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition',
                      isActive
                        ? 'bg-white/10 text-white shadow-inner shadow-white/5'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        name={item.icon}
                        size={17}
                        className={isActive ? 'text-brand-300' : 'text-slate-500 group-hover:text-slate-300'}
                      />
                      <span className="flex-1">{item.label}</span>
                      {item.to === '/alertas' && alertCount > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-sm shadow-rose-900/30">
                          {alertCount > 99 ? '99+' : alertCount}
                        </span>
                      ) : isActive ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
                      ) : null}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/5 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-300">
            <Icon name="database" size={15} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold text-slate-200">MySQL</p>
            <p className="truncate text-[10px] text-slate-500">
              {info?.db.connected ? info.db.version ?? 'Conectado' : 'Sin conexión'}
            </p>
          </div>
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              info?.db.connected ? 'bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.15)]' : 'bg-rose-500',
            )}
          />
        </div>
        <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-2.5 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-bold text-brand-200">
            {initials(user?.nombre ?? 'Administrador')}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold text-slate-200">
              {user?.nombre ?? 'Administrador'}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {user?.rol === 'ADMIN' ? 'Administrador' : 'Operador'}
              {user?.usuario ? ` · @${user.usuario}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <Icon name="logout" size={14} />
          </button>
        </div>
        <p className="mt-3 text-center text-[10px] text-slate-600">v{info?.version ?? '1.0.0'}</p>
      </div>
    </div>
  );
}

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { info } = useAppInfo();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [alertCount, setAlertCount] = useState(0);

  const refreshAlertCount = useCallback(() => {
    api.alerts
      .summary()
      .then((summary) => setAlertCount(summary.criticos))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshAlertCount();
    const interval = window.setInterval(refreshAlertCount, 60_000);
    const handler = () => refreshAlertCount();
    window.addEventListener('alertas:actualizadas', handler);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('alertas:actualizadas', handler);
    };
  }, [refreshAlertCount]);

  useEffect(() => window.api.app.onNavigate((path) => navigate(path)), [navigate]);

  const meta = TITLES.find((item) => item.match.test(location.pathname)) ?? {
    title: 'DESCAR',
    subtitle: 'Seguros y gestiones',
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const query = term.trim();
    navigate(query ? `/operaciones?q=${encodeURIComponent(query)}` : '/operaciones');
  };

  const today = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen">
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setMobileOpen(false)} />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 transition-transform duration-200 lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Sidebar onNavigate={() => setMobileOpen(false)} alertCount={alertCount} />
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
          <div className="flex h-16 items-center gap-3 px-4 lg:px-7">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menú"
            >
              <Icon name="dashboard" size={18} />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-bold tracking-tight text-slate-900">{meta.title}</h1>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block">{meta.subtitle}</p>
            </div>

            <form onSubmit={submitSearch} className="relative ml-auto hidden w-full max-w-[330px] md:block">
              <Icon
                name="search"
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Buscar número, recibo, cliente o placa…"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/10"
              />
            </form>

            <div className="ml-auto flex items-center gap-2 md:ml-2">
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-500 xl:flex">
                <Icon name="calendar" size={13} />
                {today}
              </span>
              <span
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold',
                  info?.db.connected ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
                )}
              >
                <span
                  className={cn('h-1.5 w-1.5 rounded-full', info?.db.connected ? 'bg-emerald-500' : 'bg-rose-500')}
                />
                {info?.db.connected ? 'Base conectada' : 'Sin base'}
              </span>
            </div>
          </div>

          {info && !info.db.connected ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-700 lg:px-7">
              <Icon name="alert" size={14} />
              <span className="font-semibold">No hay conexión con MySQL.</span>
              <span className="min-w-0 flex-1 truncate">{info.db.error}</span>
              <Link to="/configuracion" className="shrink-0">
                <Button variant="secondary" size="sm" icon="settings">
                  Revisar conexión
                </Button>
              </Link>
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-7">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
