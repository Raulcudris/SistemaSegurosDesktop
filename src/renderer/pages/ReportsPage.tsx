import { useMemo, useState } from 'react';

import type { ClientTotal, ConceptTotal, MonthPoint, ReportSummary } from '../../shared/types';
import { Icon } from '../components/Icon';
import { TrendChart } from '../components/TrendChart';
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  InfoNote,
  KpiCard,
  PageHeader,
  Spinner,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, downloadCsv, money, moneyCompact, monthLabelLong, number, percent, todayISO } from '../lib/format';
import { useAsync } from '../lib/hooks';

type PresetKey = 'mes' | 'anterior' | 'anio' | 'anioAnterior' | 'personalizado';

const PRESETS: Array<{ key: PresetKey; label: string }> = [
  { key: 'mes', label: 'Este mes' },
  { key: 'anterior', label: 'Mes anterior' },
  { key: 'anio', label: 'Este año' },
  { key: 'anioAnterior', label: 'Año anterior' },
];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function rangeFor(key: PresetKey): { desde: string; hasta: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  if (key === 'anterior') {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);
    return {
      desde: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`,
      hasta: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`,
    };
  }
  if (key === 'anio') return { desde: `${year}-01-01`, hasta: todayISO() };
  if (key === 'anioAnterior') {
    return { desde: `${year - 1}-01-01`, hasta: `${year - 1}-12-31` };
  }
  return { desde: `${year}-${pad(month + 1)}-01`, hasta: todayISO() };
}

interface ReportsData {
  summary: ReportSummary;
  monthly: MonthPoint[];
  cobros: ConceptTotal[];
  egresos: ConceptTotal[];
  clientes: ClientTotal[];
}

export function ReportsPage() {
  const toast = useToast();
  const initial = rangeFor('mes');
  const [preset, setPreset] = useState<PresetKey>('mes');
  const [desde, setDesde] = useState(initial.desde);
  const [hasta, setHasta] = useState(initial.hasta);

  const { data, loading, error, reload } = useAsync<ReportsData>(async () => {
    const params = { desde, hasta };
    const [summary, monthly, cobros, egresos, clientes] = await Promise.all([
      api.reports.summary(params),
      api.reports.byMonth(params),
      api.reports.byConcept({ ...params, tipo: 'COBRO' }),
      api.reports.byConcept({ ...params, tipo: 'EGRESO' }),
      api.reports.byClient(params),
    ]);
    return { summary, monthly, cobros, egresos, clientes };
  }, [desde, hasta]);

  const applyPreset = (key: PresetKey) => {
    setPreset(key);
    if (key === 'personalizado') return;
    const range = rangeFor(key);
    setDesde(range.desde);
    setHasta(range.hasta);
  };

  const maxCobro = useMemo(() => Math.max(...(data?.cobros.map((item) => item.valor) ?? [0]), 1), [data]);
  const maxEgreso = useMemo(() => Math.max(...(data?.egresos.map((item) => item.valor) ?? [0]), 1), [data]);

  const exportCsv = () => {
    if (!data) return;
    const rows: Array<Array<string | number>> = [
      ['Reporte de gestión'],
      ['Desde', desde, 'Hasta', hasta],
      [],
      ['Resumen'],
      ['Operaciones', data.summary.operaciones],
      ['Ingresos', data.summary.ingresos],
      ['Egresos', data.summary.egresos],
      ['Utilidad', data.summary.utilidad],
      ['Recaudado', data.summary.recaudado],
      ['Ticket promedio', data.summary.ticketPromedio],
      ['Margen (%)', data.summary.margen],
      [],
      ['Mes', 'Ingresos', 'Egresos', 'Utilidad'],
      ...data.monthly.map((item) => [item.mes, item.ingresos, item.egresos, item.utilidad]),
      [],
      ['Conceptos de ingreso', 'Valor', 'Operaciones'],
      ...data.cobros.map((item) => [item.nombre, item.valor, item.operaciones]),
      [],
      ['Conceptos de egreso', 'Valor', 'Operaciones'],
      ...data.egresos.map((item) => [item.nombre, item.valor, item.operaciones]),
      [],
      ['Cliente', 'Operaciones', 'Ingresos', 'Saldo'],
      ...data.clientes.map((item) => [item.cliente, item.operaciones, item.ingresos, item.saldo]),
    ];
    downloadCsv(`reporte-${desde}-a-${hasta}.csv`, rows);
    toast.success('Reporte exportado', 'Archivo CSV descargado.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reportes"
        subtitle="Analiza ingresos, egresos, utilidad y clientes por periodo."
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload} disabled={loading}>
              Actualizar
            </Button>
            <Button variant="primary" size="sm" icon="download" onClick={exportCsv} disabled={!data}>
              Exportar CSV
            </Button>
          </>
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => applyPreset(item.key)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
                  preset === item.key
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <span className="label">Desde</span>
              <Input
                type="date"
                value={desde}
                onChange={(event) => {
                  setDesde(event.target.value);
                  setPreset('personalizado');
                }}
                max={hasta || undefined}
                className="w-[150px]"
              />
            </div>
            <div>
              <span className="label">Hasta</span>
              <Input
                type="date"
                value={hasta}
                onChange={(event) => {
                  setHasta(event.target.value);
                  setPreset('personalizado');
                }}
                min={desde || undefined}
                className="w-[150px]"
              />
            </div>
            {loading ? <Spinner size={16} className="mb-2 text-brand-500" /> : null}
          </div>
        </div>
      </Card>

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {!data && loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card p-5">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-3 h-8 w-40" />
            </div>
          ))}
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Ingresos" value={money(data.summary.ingresos)} icon="trend-up" tone="emerald" hint={`${number(data.summary.operaciones)} operaciones`} />
            <KpiCard label="Egresos" value={money(data.summary.egresos)} icon="expenses" tone="rose" hint="Costos del periodo" />
            <KpiCard
              label="Utilidad"
              value={money(data.summary.utilidad)}
              icon="wallet"
              tone={data.summary.utilidad >= 0 ? 'violet' : 'rose'}
              hint={`Margen ${percent(data.summary.margen)}`}
            />
            <KpiCard
              label="Recaudado"
              value={money(data.summary.recaudado)}
              icon="money"
              tone="brand"
              hint={`Ticket promedio ${moneyCompact(data.summary.ticketPromedio)}`}
            />
          </div>

          {data.summary.egresosIncompletos ? (
            <InfoNote tone="warning" title="Los egresos históricos están incompletos">
              En la base de datos los egresos comienzan en mayo de 2023. Para periodos anteriores, la utilidad y el margen
              están sobreestimados porque no hay gastos registrados. Tenlo en cuenta antes de tomar decisiones.
            </InfoNote>
          ) : null}

          <Card>
            <CardHeader
              title="Evolución mensual"
              subtitle={`${monthLabelLong(desde.slice(0, 7))} — ${monthLabelLong(hasta.slice(0, 7))}`}
            />
            <div className="p-4">
              {data.monthly.some((point) => point.ingresos > 0 || point.egresos > 0) ? (
                <TrendChart data={data.monthly} />
              ) : (
                <EmptyState
                  compact
                  icon="reports"
                  title="Sin movimientos en el periodo"
                  detail="No hay ingresos ni egresos registrados en las fechas seleccionadas."
                />
              )}
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-2">
            <ConceptTable
              title="Ingresos por concepto"
              subtitle="Cómo se compone la facturación"
              items={data.cobros}
              max={maxCobro}
              tone="emerald"
              empty="Sin ingresos en el periodo."
            />
            <ConceptTable
              title="Egresos por concepto"
              subtitle="En qué se gastó el dinero"
              items={data.egresos}
              max={maxEgreso}
              tone="rose"
              empty="Sin egresos en el periodo."
            />
          </div>

          <Card>
            <CardHeader title="Mejores clientes" subtitle="Ordenados por ingresos del periodo" />
            {data.clientes.length === 0 ? (
              <EmptyState compact icon="users" title="Sin clientes en el periodo" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/60">
                      <th className="th">#</th>
                      <th className="th">Cliente</th>
                      <th className="th text-right">Operaciones</th>
                      <th className="th text-right">Ingresos</th>
                      <th className="th text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.clientes.map((client, index) => (
                      <tr key={`${client.cliente}-${index}`} className="border-b border-slate-50 last:border-0">
                        <td className="td text-xs font-semibold text-slate-400">{index + 1}</td>
                        <td className="td">
                          <p className="max-w-[320px] truncate font-medium text-slate-800">{client.cliente}</p>
                        </td>
                        <td className="td text-right text-xs">{client.operaciones}</td>
                        <td className="td text-right font-semibold text-slate-800">{money(client.ingresos)}</td>
                        <td className={cn('td text-right', client.saldo > 0 ? 'text-amber-600' : 'text-slate-400')}>
                          {money(client.saldo)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}

      {!data && !loading && !error ? (
        <Card>
          <EmptyState icon="reports" title="Selecciona un periodo" detail="Elige un rango de fechas para generar el reporte." />
        </Card>
      ) : null}
    </div>
  );
}

function ConceptTable({
  title,
  subtitle,
  items,
  max,
  tone,
  empty,
}: {
  title: string;
  subtitle: string;
  items: ConceptTotal[];
  max: number;
  tone: 'emerald' | 'rose';
  empty: string;
}) {
  const bar = tone === 'emerald' ? 'bg-emerald-500' : 'bg-rose-500';
  const text = tone === 'emerald' ? 'text-emerald-600' : 'text-rose-600';

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      {items.length === 0 ? (
        <EmptyState compact icon="reports" title={empty} />
      ) : (
        <div className="space-y-3 p-4">
          {items.map((item) => (
            <div key={item.nombre}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-slate-700">{item.nombre}</span>
                <span className={cn('shrink-0 font-semibold', text)}>{money(item.valor)}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className={cn('h-full rounded-full', bar)} style={{ width: `${Math.max(3, (item.valor / max) * 100)}%` }} />
                </div>
                <span className="w-16 text-right text-[10px] text-slate-400">{item.operaciones} op.</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
