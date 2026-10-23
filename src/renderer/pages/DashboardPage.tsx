import { Link, useNavigate } from 'react-router-dom';

import type { DashboardData } from '../../shared/types';
import { Icon } from '../components/Icon';
import { TrendChart } from '../components/TrendChart';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  InfoNote,
  KpiCard,
  PageHeader,
  Spinner,
} from '../components/ui';
import { api } from '../lib/api';
import {
  cn,
  dateShort,
  estadoMeta,
  initials,
  money,
  moneyCompact,
  monthLabelLong,
  pctChange,
  todayISO,
} from '../lib/format';
import { useAsync } from '../lib/hooks';
import { dueMeta } from '../lib/vencimientos';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync<DashboardData>(() => api.dashboard.get(), []);

  const monthKey = todayISO().slice(0, 7);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card p-5">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-3 h-8 w-40" />
              <div className="skeleton mt-4 h-3 w-28" />
            </div>
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-3">
          <div className="card h-[380px] xl:col-span-2" />
          <div className="card h-[380px]" />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Spinner size={14} /> Cargando información de la base de datos…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Tablero" subtitle="Resumen general del negocio" />
        <ErrorState message={error ?? 'No se recibieron datos.'} onRetry={reload} />
      </div>
    );
  }

  const { kpiMes, kpiMesAnterior, kpiHistorico, cartera } = data;
  const maxConcepto = Math.max(...data.topConceptos.map((item) => item.valor), 1);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Resumen de ${monthLabelLong(monthKey)}`}
        subtitle="Indicadores del mes, cartera y actividad reciente."
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload} disabled={loading}>
              Actualizar
            </Button>
            <Button variant="primary" size="sm" icon="plus" onClick={() => navigate('/operaciones/nueva')}>
              Nueva operación
            </Button>
          </>
        }
      />

      {data.alertas.length ? (
        <div className="space-y-2">
          {data.alertas.map((alert, index) => (
            <InfoNote
              key={index}
              tone={alert.tipo === 'DANGER' ? 'danger' : alert.tipo === 'WARNING' ? 'warning' : 'info'}
              title={alert.titulo}
              action={
                alert.accion === 'MANTENIMIENTO' ? (
                  <Button variant="secondary" size="sm" onClick={() => navigate('/mantenimiento')}>
                    Revisar
                  </Button>
                ) : alert.accion === 'ALERTAS' ? (
                  <Button variant="secondary" size="sm" icon="bell" onClick={() => navigate('/alertas')}>
                    Ver alertas
                  </Button>
                ) : null
              }
            >
              {alert.detalle}
            </InfoNote>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Operaciones del mes"
          value={kpiMes.operaciones.toLocaleString('es-CO')}
          icon="operations"
          tone="brand"
          delta={pctChange(kpiMes.operaciones, kpiMesAnterior.operaciones)}
          hint="vs. mes anterior"
        />
        <KpiCard
          label="Ingresos del mes"
          value={money(kpiMes.ingresos)}
          icon="trend-up"
          tone="emerald"
          delta={pctChange(kpiMes.ingresos, kpiMesAnterior.ingresos)}
          hint="vs. mes anterior"
        />
        <KpiCard
          label="Egresos del mes"
          value={money(kpiMes.egresos)}
          icon="expenses"
          tone="rose"
          delta={pctChange(kpiMes.egresos, kpiMesAnterior.egresos)}
          hint="vs. mes anterior"
        />
        <KpiCard
          label="Utilidad del mes"
          value={money(kpiMes.utilidad)}
          icon="wallet"
          tone={kpiMes.utilidad >= 0 ? 'violet' : 'rose'}
          delta={pctChange(kpiMes.utilidad, kpiMesAnterior.utilidad)}
          hint="ingresos − egresos"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Ingresos y egresos"
            subtitle="Últimos 12 meses"
            action={
              <Link to="/reportes">
                <Button variant="ghost" size="sm">
                  Ver reportes <Icon name="arrow-right" size={13} />
                </Button>
              </Link>
            }
          />
          <div className="p-4">
            <TrendChart data={data.serie} />
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader title="Cartera pendiente" subtitle="Operaciones activas sin conciliar" />
          <div className="flex flex-1 flex-col justify-between p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500">Saldo por cobrar</p>
              <p className={cn('mt-1 text-3xl font-bold tracking-tight', cartera.pendiente > 0 ? 'text-slate-900' : 'text-emerald-600')}>
                {money(cartera.pendiente)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {cartera.operaciones.toLocaleString('es-CO')} operaciones con saldo
              </p>
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Icon name="check" size={14} className="text-emerald-600" />
                  Históricas conciliadas
                </span>
                <span className="text-sm font-bold text-slate-900">{cartera.conciliado.toLocaleString('es-CO')}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Icon name="money" size={14} className="text-brand-600" />
                  Recaudado del mes
                </span>
                <span className="text-sm font-bold text-slate-900">{moneyCompact(kpiMes.recaudado)}</span>
              </div>
              <Link to="/mantenimiento" className="block">
                <Button variant="secondary" size="sm" className="w-full" icon="wrench">
                  Conciliar históricos
                </Button>
              </Link>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Últimas operaciones"
            subtitle="Movimientos más recientes"
            action={
              <Link to="/operaciones">
                <Button variant="ghost" size="sm">
                  Ver todas <Icon name="arrow-right" size={13} />
                </Button>
              </Link>
            }
          />
          <div className="overflow-x-auto">
            {data.ultimasOperaciones.length === 0 ? (
              <EmptyState
                compact
                icon="operations"
                title="Todavía no hay operaciones"
                detail="Crea la primera operación o importa el histórico desde Excel."
              />
            ) : (
              <table className="w-full min-w-[620px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60">
                    <th className="th">Operación</th>
                    <th className="th">Cliente / Placa</th>
                    <th className="th text-right">Ingresos</th>
                    <th className="th text-right">Saldo</th>
                    <th className="th">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ultimasOperaciones.map((operation) => {
                    const estado = estadoMeta(operation.estado, operation.anulada);
                    return (
                      <tr
                        key={operation.id}
                        onClick={() => navigate(`/operaciones/${operation.id}`)}
                        className="cursor-pointer border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80"
                      >
                        <td className="td">
                          <p className="font-semibold text-slate-900">{operation.numero}</p>
                          <p className="text-[11px] text-slate-500">{dateShort(operation.fecha)}</p>
                        </td>
                        <td className="td">
                          <p className="max-w-[210px] truncate font-medium text-slate-800">{operation.clienteNombre ?? '—'}</p>
                          <p className="text-[11px] uppercase tracking-wide text-slate-500">{operation.placa ?? 'Sin placa'}</p>
                        </td>
                        <td className="td text-right font-semibold text-slate-800">{money(operation.totalCobros)}</td>
                        <td className="td text-right">
                          {operation.cobroConciliado ? (
                            <span className="text-[11px] font-semibold text-slate-400">Conciliada</span>
                          ) : (
                            <span className={operation.saldo > 0 ? 'font-semibold text-amber-600' : 'text-slate-400'}>
                              {money(operation.saldo)}
                            </span>
                          )}
                        </td>
                        <td className="td">
                          <Badge className={estado.className} dot={estado.dot}>
                            {estado.label}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Vencimientos"
              subtitle="Servicios por vencer"
              action={
                <Link to="/alertas">
                  <Button variant="ghost" size="sm">
                    Ver alertas <Icon name="arrow-right" size={13} />
                  </Button>
                </Link>
              }
            />
            <div className="p-4">
              <div className="grid grid-cols-3 gap-2">
                <VencimientoStat label="Vencidos" value={data.vencimientos.resumen.vencidos} tone="rose" />
                <VencimientoStat
                  label="7 días"
                  value={data.vencimientos.resumen.hoy + data.vencimientos.resumen.proximos7}
                  tone="amber"
                />
                <VencimientoStat label="30 días" value={data.vencimientos.resumen.proximos30} tone="brand" />
              </div>

              <div className="mt-4 space-y-1.5">
                {data.vencimientos.proximos.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-400">
                    No hay servicios próximos a vencer.
                  </p>
                ) : (
                  data.vencimientos.proximos.slice(0, 4).map((vencimiento) => {
                    const due = dueMeta(vencimiento.diasRestantes);
                    return (
                      <Link
                        key={vencimiento.id}
                        to="/alertas"
                        className="flex items-center gap-2 rounded-xl border border-slate-100 px-2.5 py-2 transition hover:border-slate-200 hover:bg-slate-50"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                          <Icon name="calendar" size={13} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-800">{vencimiento.clienteNombre}</p>
                          <p className="truncate text-[10px] text-slate-500">
                            {vencimiento.tipoServicio}
                            {vencimiento.placa ? ` · ${vencimiento.placa}` : ''}
                          </p>
                        </div>
                        <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold', due.className)}>
                          {due.label}
                        </span>
                      </Link>
                    );
                  })
                )}
              </div>

              {data.vencimientos.resumen.activos === 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="plus"
                  className="mt-3 w-full"
                  onClick={() => navigate('/alertas')}
                >
                  Programar vencimiento
                </Button>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Top conceptos" subtitle="Ingresos del año" />
            <div className="space-y-3 p-4">
              {data.topConceptos.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Sin ingresos registrados este año.</p>
              ) : (
                data.topConceptos.map((concept) => (
                  <div key={concept.nombre}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-600">{concept.nombre}</span>
                      <span className="shrink-0 font-semibold text-slate-800">{moneyCompact(concept.valor)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600"
                        style={{ width: `${Math.max(4, (concept.valor / maxConcepto) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Últimos pagos" subtitle="Recaudo registrado" />
            <div className="divide-y divide-slate-50">
              {data.ultimosPagos.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-400">Aún no hay pagos registrados.</p>
              ) : (
                data.ultimosPagos.map((payment) => (
                  <div key={payment.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">
                      {initials(payment.clienteNombre)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{payment.clienteNombre ?? payment.operacionNumero}</p>
                      <p className="text-[11px] text-slate-500">
                        {dateShort(payment.fecha)} · {payment.medioPago}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-emerald-600">{money(payment.valor)}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="Histórico acumulado" subtitle="Toda la base de datos (operaciones no anuladas)" />
        <div className="grid divide-y divide-slate-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Ingresos</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{money(kpiHistorico.ingresos)}</p>
          </div>
          <div className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Egresos</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{money(kpiHistorico.egresos)}</p>
          </div>
          <div className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Utilidad</p>
            <p className={cn('mt-1 text-xl font-bold', kpiHistorico.utilidad >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
              {money(kpiHistorico.utilidad)}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

const VENCIMIENTO_TONES = {
  rose: 'bg-rose-50 text-rose-700',
  amber: 'bg-amber-50 text-amber-700',
  brand: 'bg-brand-50 text-brand-700',
} as const;

function VencimientoStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: keyof typeof VENCIMIENTO_TONES;
}) {
  return (
    <div className={cn('rounded-xl px-2 py-2 text-center', VENCIMIENTO_TONES[tone])}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.06em]">{label}</p>
      <p className="mt-0.5 text-lg font-bold leading-none">{value.toLocaleString('es-CO')}</p>
    </div>
  );
}
