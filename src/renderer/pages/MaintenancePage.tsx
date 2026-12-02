import { useState } from 'react';

import type { MaintenanceStatus } from '../../shared/types';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  InfoNote,
  Input,
  KpiCard,
  PageHeader,
  Spinner,
  TableSkeleton,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, dateShort, money, number } from '../lib/format';
import { useAsync } from '../lib/hooks';

export function MaintenancePage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync<MaintenanceStatus>(() => api.maintenance.status(), []);

  const [confirmCleanup, setConfirmCleanup] = useState('');
  const [confirmSettle, setConfirmSettle] = useState('');
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [settleBusy, setSettleBusy] = useState(false);

  const runCleanup = async () => {
    setCleanupBusy(true);
    try {
      const result = await api.maintenance.cleanupDuplicates(confirmCleanup);
      toast.success('Duplicados eliminados', `${number(result.deleted)} operaciones SISTEMA eliminadas.`);
      setConfirmCleanup('');
      reload();
    } catch (cleanupError) {
      toast.error('No se pudieron eliminar los duplicados', cleanupError instanceof Error ? cleanupError.message : undefined);
    } finally {
      setCleanupBusy(false);
    }
  };

  const runSettle = async () => {
    setSettleBusy(true);
    try {
      const result = await api.maintenance.markHistoricalSettled(confirmSettle);
      toast.success('Históricos conciliados', `${number(result.updated)} operaciones marcadas como conciliadas.`);
      setConfirmSettle('');
      reload();
    } catch (settleError) {
      toast.error('No se pudieron conciliar los históricos', settleError instanceof Error ? settleError.message : undefined);
    } finally {
      setSettleBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card p-5">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-3 h-8 w-28" />
            </div>
          ))}
        </div>
        <Card>
          <TableSkeleton rows={5} columns={5} />
        </Card>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Spinner size={14} /> Revisando integridad de los datos…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Mantenimiento" subtitle="Duplicados y conciliación de datos" />
        <ErrorState message={error ?? 'No se pudo leer el estado.'} onRetry={reload} />
      </div>
    );
  }

  const utility = data.totalCobros - data.totalEgresos;
  const hasDuplicates = data.duplicadosTotal > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mantenimiento"
        subtitle="Limpieza controlada del histórico y conciliación de cartera."
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={reload} disabled={loading}>
            Actualizar
          </Button>
        }
      />

      <InfoNote tone="warning" title="Acciones delicadas">
        Las dos acciones de esta pantalla modifican datos de forma masiva. Ambas exigen escribir una palabra de confirmación y quedan
        registradas en las observaciones. Ninguna se ejecuta sin tu confirmación explícita.
      </InfoNote>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Operaciones totales" value={number(data.totalOperaciones)} icon="operations" tone="brand" />
        <KpiCard label="Operaciones SISTEMA" value={number(data.operacionesSistema)} icon="database" tone="amber" hint="Histórico heredado" />
        <KpiCard label="Importadas de Excel" value={number(data.operacionesExcel)} icon="import" tone="violet" hint="Histórico real" />
        <KpiCard label="Duplicados detectados" value={number(data.duplicadosTotal)} icon="alert" tone={hasDuplicates ? 'rose' : 'emerald'} hint="Misma fecha y vehículo" />
      </div>

      <Card className={cn(hasDuplicates && 'border-rose-200')}>
        <CardHeader
          title="1. Duplicados SISTEMA / EXCEL"
          subtitle="Operaciones vacías creadas por la app anterior que repiten una operación histórica"
          action={
            <Badge className={hasDuplicates ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}>
              {hasDuplicates ? `${number(data.duplicadosTotal)} por eliminar` : 'Todo limpio'}
            </Badge>
          }
        />

        {data.operacionesSistema > data.operacionesPrueba ? (
          <div className="px-5 pt-4">
            <InfoNote tone="info">
              Quedan {number(data.operacionesSistema - data.operacionesPrueba)} operaciones con origen SISTEMA que no coinciden por
              fecha y vehículo con una operación EXCEL. No tienen movimientos de dinero; revísalas en Operaciones antes de
              eliminarlas.
            </InfoNote>
          </div>
        ) : null}

        {!hasDuplicates ? (
          <EmptyState
            compact
            icon="check"
            title="No hay duplicados"
            detail="No se encontraron operaciones SISTEMA vacías que coincidan con una operación importada de Excel."
          />
        ) : (
          <>
            <div className="px-5 pt-4">
              <InfoNote tone="info">
                Se eliminarán únicamente operaciones <strong>SISTEMA</strong> que no tienen cobros, egresos ni pagos, y que coinciden en
                fecha y vehículo con una operación <strong>EXCEL</strong>. Las operaciones de prueba (IDs 1 y 2) y todo el histórico
                financiero se conservan intactos.
              </InfoNote>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70">
                    <th className="th">Se elimina (SISTEMA)</th>
                    <th className="th">Se conserva (EXCEL)</th>
                    <th className="th">Fecha</th>
                    <th className="th">Placa</th>
                    <th className="th">Cliente</th>
                  </tr>
                </thead>
                <tbody>
                  {data.duplicados.slice(0, 50).map((group) => (
                    <tr key={group.sistemaId} className="border-b border-slate-50 last:border-0">
                      <td className="td">
                        <span className="font-mono text-xs font-semibold text-rose-600">{group.sistemaNumero}</span>
                        <span className="ml-1 text-[10px] text-slate-400">#{group.sistemaId}</span>
                      </td>
                      <td className="td">
                        <span className="font-mono text-xs font-semibold text-emerald-600">{group.excelNumero}</span>
                        <span className="ml-1 text-[10px] text-slate-400">#{group.excelId}</span>
                      </td>
                      <td className="td text-xs">{dateShort(group.fecha)}</td>
                      <td className="td font-mono text-xs uppercase">{group.placa ?? '—'}</td>
                      <td className="td max-w-[240px] truncate text-xs">{group.cliente ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-2 border-t border-slate-100 bg-slate-50/50 p-4">
              {data.duplicadosTotal > data.duplicados.length ? (
                <p className="mb-2 text-[11px] text-slate-400">
                  Se muestran {data.duplicados.length} de {number(data.duplicadosTotal)} duplicados.
                </p>
              ) : null}
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full max-w-[220px]">
                  <span className="label">Escribe ELIMINAR</span>
                  <Input
                    value={confirmCleanup}
                    onChange={(event) => setConfirmCleanup(event.target.value.toUpperCase())}
                    placeholder="ELIMINAR"
                    className="font-mono uppercase"
                    maxLength={9}
                  />
                </div>
                <Button
                  variant="danger"
                  icon="trash"
                  disabled={confirmCleanup !== 'ELIMINAR' || cleanupBusy}
                  loading={cleanupBusy}
                  onClick={runCleanup}
                >
                  Eliminar {number(data.duplicadosTotal)} duplicados
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className={cn('xl:col-span-2', data.historicosSinConciliar > 0 && 'border-amber-200')}>
          <CardHeader
            title="2. Conciliación de históricos"
            subtitle="Operaciones importadas que nunca tuvieron pagos registrados"
            action={
              <Badge className={data.historicosSinConciliar > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}>
                {number(data.historicosSinConciliar)} pendientes
              </Badge>
            }
          />

          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-amber-50/70 p-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-amber-700">Monto histórico sin conciliar</p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{money(data.montoSinConciliar)}</p>
              </div>
              <p className="max-w-[320px] text-xs leading-relaxed text-amber-800">
                Si se marcan como conciliadas, dejan de aparecer como cartera pendiente. El dinero y los reportes no cambian.
              </p>
            </div>

            <InfoNote tone="info">
              Marca esta opción si el histórico de Excel ya estaba cobrado en su totalidad y no quieres que infle la cartera. Si prefieres
              registrar los pagos reales, no ejecutes esta acción: crea los pagos en cada operación.
            </InfoNote>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full max-w-[220px]">
                <span className="label">Escribe CONCILIAR</span>
                <Input
                  value={confirmSettle}
                  onChange={(event) => setConfirmSettle(event.target.value.toUpperCase())}
                  placeholder="CONCILIAR"
                  className="font-mono uppercase"
                  maxLength={9}
                  disabled={data.historicosSinConciliar === 0}
                />
              </div>
              <Button
                variant="primary"
                icon="check"
                disabled={confirmSettle !== 'CONCILIAR' || settleBusy || data.historicosSinConciliar === 0}
                loading={settleBusy}
                onClick={runSettle}
              >
                Conciliar {number(data.historicosSinConciliar)} operaciones
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Integridad financiera" subtitle="Sumas actuales en la base" />
          <div className="space-y-3 p-5 text-sm">
            <MoneyRow label="Total cobros" value={data.totalCobros} tone="text-slate-900" />
            <MoneyRow label="Total egresos" value={data.totalEgresos} tone="text-slate-900" />
            <MoneyRow label="Total pagos" value={data.totalPagos} tone="text-brand-600" />
            <div className="border-t border-slate-100 pt-3">
              <MoneyRow label="Utilidad (cobros − egresos)" value={utility} tone={utility >= 0 ? 'text-emerald-600' : 'text-rose-600'} strong />
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
              Incluye operaciones anuladas y con fecha futura. Solo hay <strong>{number(data.operacionesPrueba)}</strong>{' '}
              operaciones de prueba. Los pagos registrados pertenecen a esas operaciones; el resto del histórico se importó sin pagos,
              por eso los cobros y los pagos no coinciden.
            </div>
          </div>
        </Card>
      </div>

      <div className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-400">
        <Icon name="shield" size={14} className="mt-0.5 shrink-0" />
        <p>
          Consejo: antes de ejecutar cualquiera de estas acciones, haz un respaldo de la base de datos. La aplicación no elimina ni modifica
          información fuera de lo que se describe en cada tarjeta.
        </p>
      </div>
    </div>
  );
}

function MoneyRow({ label, value, tone, strong }: { label: string; value: number; tone: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn('text-xs', strong ? 'font-semibold text-slate-700' : 'text-slate-500')}>{label}</span>
      <span className={cn('text-right', strong ? 'text-base font-bold' : 'text-sm font-semibold', tone)}>{money(value)}</span>
    </div>
  );
}
