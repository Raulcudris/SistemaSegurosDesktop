import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { isValidISODate } from '../../shared/validation';
import type { ImportHistoryItem, ImportPreviewResult, ImportResult, ImportPreviewRow } from '../../shared/types';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  InfoNote,
  Input,
  Modal,
  PageHeader,
  TableSkeleton,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, dateShort, dateTimeShort, money, number } from '../lib/format';
import { useAsync } from '../lib/hooks';

type FilterKey = 'todas' | 'validas' | 'advertencias' | 'errores' | 'duplicadas';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'todas', label: 'Todas' },
  { key: 'validas', label: 'Listas' },
  { key: 'advertencias', label: 'Con advertencias' },
  { key: 'errores', label: 'Con errores' },
  { key: 'duplicadas', label: 'Duplicadas' },
];

const EXPECTED_COLUMNS = [
  'ID',
  'RECIBO',
  'FECHA',
  'PLACAS',
  'TRÁMITE',
  'CLIENTE / VENDEDOR',
  'TELÉFONO VENDEDOR',
  'COMPRADOR',
  'CÉDULA COMPRADOR',
  'TELÉFONO COMPRADOR',
  'TRÁNSITO',
  'ENVÍO COBRADO',
  'OTROS COBRADOS',
  'DPTAL.',
  'MPAL.',
  'LEVANTE',
  'TRASPASO',
  'RETENCIÓN',
  'SERVICIO / HONORARIO',
  'ENVÍO PAGADO',
  'IMPRONTAS PAGADAS',
  'GESTOR PAGADO',
  'DEVOLUCIÓN',
  'IMPUESTOS / PAGOS',
  'OBSERVACIONES',
  'TOTAL INGRESOS',
  'TOTAL EGRESOS',
  'UTILIDAD',
];

export function ImportPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('todas');

  const [incluirAdvertencias, setIncluirAdvertencias] = useState(false);
  const [fechaEstimada, setFechaEstimada] = useState('');
  const [conciliar, setConciliar] = useState(true);

  const history = useAsync<ImportHistoryItem[]>(() => api.import.history(), []);

  const rows = useMemo<ImportPreviewRow[]>(() => {
    if (!preview) return [];
    return preview.filas.filter((row) => {
      if (filter === 'validas') return row.status === 'VALID' && !row.duplicada;
      if (filter === 'advertencias') return row.status === 'WARNING' && !row.duplicada;
      if (filter === 'errores') return row.status === 'ERROR';
      if (filter === 'duplicadas') return row.duplicada;
      return true;
    });
  }, [preview, filter]);

  const visibleRows = rows.slice(0, 200);
  const importables = preview
    ? preview.summary.validas + (incluirAdvertencias ? preview.summary.advertencias : 0)
    : 0;
  const needsEstimatedDate = Boolean(
    preview && incluirAdvertencias && preview.summary.sinFecha > 0 && !fechaEstimada,
  );

  const selectFile = async () => {
    setLoading(true);
    try {
      const data = await api.import.preview();
      if (!data) return;
      setPreview(data);
      setResult(null);
      setFilter('todas');
      setIncluirAdvertencias(false);
      setFechaEstimada('');
      setConciliar(true);
    } catch (previewError) {
      toast.error('No se pudo leer el archivo', previewError instanceof Error ? previewError.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const runImport = async () => {
    if (!preview) return;
    if (needsEstimatedDate) {
      toast.error('Indica una fecha estimada', 'Hay filas sin fecha y decidiste incluirlas.');
      return;
    }
    if (fechaEstimada && !isValidISODate(fechaEstimada)) {
      toast.error('La fecha estimada no es válida', 'Selecciona una fecha correcta.');
      return;
    }

    setConfirmOpen(false);
    setExecuting(true);
    try {
      const importResult = await api.import.execute({
        sessionId: preview.sessionId,
        incluirAdvertencias,
        fechaEstimada: fechaEstimada || null,
        conciliar,
      });
      setResult(importResult);
      setPreview(null);
      history.reload();
      toast.success('Importación completada', `${importResult.importadas} operaciones importadas.`);
    } catch (importError) {
      toast.error('La importación falló', importError instanceof Error ? importError.message : undefined);
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Importar Excel"
        subtitle="Carga el histórico sin duplicar y con revisión previa."
        actions={
          <>
            {preview ? (
              <Button variant="secondary" size="sm" icon="file" onClick={selectFile} disabled={loading}>
                Cambiar archivo
              </Button>
            ) : null}
            <Button variant="primary" size="sm" icon="import" loading={loading} onClick={selectFile}>
              Seleccionar archivo
            </Button>
          </>
        }
      />

      <InfoNote tone="info" title="Importación segura">
        Nada se guarda hasta que revises la previsualización. Las filas ya importadas se detectan por el <strong>ID histórico</strong>, por
        la observación original y, como respaldo, por fecha + placa + recibo. Las filas con errores nunca se importan.
      </InfoNote>

      {!preview ? (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <span className="text-sm font-bold">1</span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900">Selecciona el archivo</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Usa el exporte estándar de 28 columnas (<code className="rounded bg-slate-100 px-1">reporte_tramites.xlsx</code>). Se leen
                fechas como <code className="rounded bg-slate-100 px-1">10/04/2025</code> o <code className="rounded bg-slate-100 px-1">2026-05-21</code>.
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <span className="text-sm font-bold">2</span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900">Revisa la previsualización</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Verás cuántas filas están listas, cuántas tienen advertencias, cuáles son duplicadas y cuáles tienen errores de dinero o fecha.
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <span className="text-sm font-bold">3</span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900">Confirma la importación</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Todo se guarda en una sola transacción. Si algo falla, la base queda exactamente como estaba.
              </p>
            </Card>
          </div>

          <Card>
            <CardHeader title="Columnas esperadas" subtitle="El encabezado se busca en las primeras filas del archivo" />
            <div className="flex flex-wrap gap-1.5 p-4">
              {EXPECTED_COLUMNS.map((column) => (
                <span key={column} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                  {column}
                </span>
              ))}
            </div>
          </Card>
        </>
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Icon name="file" size={18} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">{preview.archivo}</p>
                <p className="text-xs text-slate-500">
                  Hoja «{preview.hoja}» · {number(preview.summary.totalFilas)} filas · {preview.encabezados.length} columnas
                </p>
              </div>
              <div className="ml-auto flex flex-wrap gap-1.5">
                <Badge className="bg-emerald-50 text-emerald-700">{number(preview.summary.validas)} listas</Badge>
                <Badge className="bg-amber-50 text-amber-700">{number(preview.summary.advertencias)} advertencias</Badge>
                <Badge className="bg-violet-50 text-violet-700">{number(preview.summary.duplicadas)} duplicadas</Badge>
                <Badge className="bg-rose-50 text-rose-700">{number(preview.summary.errores)} errores</Badge>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat label="Se importarían" value={number(importables)} tone="brand" />
            <MiniStat label="Duplicadas (se omiten)" value={number(preview.summary.duplicadas)} tone="violet" />
            <MiniStat label="Ingresos a importar" value={money(preview.summary.ingresos)} tone="emerald" />
            <MiniStat label="Egresos a importar" value={money(preview.summary.egresos)} tone="rose" />
          </div>

          <Card>
            <CardHeader title="Opciones de importación" subtitle="Ajusta el comportamiento antes de confirmar" />
            <div className="grid gap-4 p-5 lg:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300">
                <input
                  type="checkbox"
                  checked={incluirAdvertencias}
                  onChange={(event) => setIncluirAdvertencias(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-600"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-800">Incluir filas con advertencias</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    Son filas con datos incompletos o fechas futuras. Se importan con una nota en las observaciones. Las filas con errores
                    nunca se incluyen.
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300">
                <input
                  type="checkbox"
                  checked={conciliar}
                  onChange={(event) => setConciliar(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-600"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-800">Marcar como históricas conciliadas</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    No suman a la cartera pendiente porque no tienen pagos registrados. Puedes revertirlo en Mantenimiento.
                  </p>
                </div>
              </label>

              <Field
                label="Fecha estimada para filas sin fecha"
                hint={
                  preview.summary.sinFecha > 0
                    ? `${preview.summary.sinFecha} filas no tienen fecha. Solo se importan si indicas una fecha estimada.`
                    : 'Todas las filas tienen fecha.'
                }
                className="lg:col-span-2"
              >
                <Input
                  type="date"
                  value={fechaEstimada}
                  onChange={(event) => setFechaEstimada(event.target.value)}
                  disabled={preview.summary.sinFecha === 0}
                  className="max-w-[220px]"
                />
              </Field>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div className="flex flex-wrap gap-1.5">
                {FILTERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
                      filter === item.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <Button
                variant="primary"
                size="sm"
                icon="import"
                disabled={executing || importables === 0}
                onClick={() => setConfirmOpen(true)}
              >
                Importar {number(importables)}
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70">
                    <th className="th">Fila</th>
                    <th className="th">Estado</th>
                    <th className="th">Fecha</th>
                    <th className="th">ID histórico</th>
                    <th className="th">Placa</th>
                    <th className="th">Cliente</th>
                    <th className="th">Trámite</th>
                    <th className="th text-right">Ingresos</th>
                    <th className="th text-right">Egresos</th>
                    <th className="th">Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr key={`${row.rowNumber}-${row.idOrigen ?? 'x'}`} className="border-b border-slate-50 last:border-0">
                      <td className="td text-xs text-slate-400">{row.rowNumber}</td>
                      <td className="td">
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            className={
                              row.status === 'ERROR'
                                ? 'bg-rose-50 text-rose-700'
                                : row.status === 'WARNING'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }
                          >
                            {row.status === 'ERROR' ? 'Error' : row.status === 'WARNING' ? 'Advertencia' : 'Lista'}
                          </Badge>
                          {row.duplicada ? <Badge className="bg-violet-50 text-violet-700">Duplicada</Badge> : null}
                          {row.anulado ? <Badge className="bg-slate-100 text-slate-600">Anulada</Badge> : null}
                        </div>
                      </td>
                      <td className="td whitespace-nowrap text-xs">
                        {row.fecha ? (
                          dateShort(row.fecha)
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600">
                            <Icon name="alert" size={12} /> Sin fecha
                          </span>
                        )}
                      </td>
                      <td className="td text-xs text-slate-500">{row.idOrigen ?? '—'}</td>
                      <td className="td font-mono text-xs uppercase">{row.placa ?? '—'}</td>
                      <td className="td max-w-[180px] truncate text-xs">{row.cliente ?? '—'}</td>
                      <td className="td max-w-[170px] truncate text-xs">{row.tramite ?? '—'}</td>
                      <td className="td text-right text-xs font-semibold text-slate-800">{money(row.totalIngresos)}</td>
                      <td className="td text-right text-xs text-slate-600">{money(row.totalEgresos)}</td>
                      <td className="td max-w-[260px]">
                        {row.issues.length ? (
                          <p className="truncate text-[11px] text-amber-700" title={row.issues.map((issue) => issue.message).join(' | ')}>
                            {row.issues.map((issue) => issue.message).join(' · ')}
                          </p>
                        ) : (
                          <span className="text-[11px] text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {rows.length === 0 ? <EmptyState compact icon="filter" title="No hay filas con este filtro" /> : null}
            {rows.length > visibleRows.length ? (
              <div className="border-t border-slate-100 px-4 py-2 text-center text-[11px] text-slate-400">
                Mostrando las primeras {visibleRows.length} de {number(rows.length)} filas de este filtro.
              </div>
            ) : null}
          </Card>
        </>
      )}

      <Card>
        <CardHeader
          title="Historial de importaciones"
          subtitle="Últimas cargas realizadas"
          action={
            <Button variant="ghost" size="sm" icon="refresh" onClick={history.reload} disabled={history.loading}>
              Actualizar
            </Button>
          }
        />
        {history.error ? (
          <ErrorState message={history.error} onRetry={history.reload} />
        ) : history.loading && !history.data ? (
          <TableSkeleton rows={3} columns={6} />
        ) : !history.data || history.data.length === 0 ? (
          <EmptyState compact icon="import" title="Todavía no hay importaciones" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="th">Archivo</th>
                  <th className="th">Fecha</th>
                  <th className="th text-right">Filas</th>
                  <th className="th text-right">Importadas</th>
                  <th className="th text-right">Duplicadas</th>
                  <th className="th text-right">Omitidas</th>
                  <th className="th">Estado</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((item) => (
                  <tr key={item.id} className="border-b border-slate-50 last:border-0">
                    <td className="td">
                      <p className="max-w-[240px] truncate text-xs font-semibold text-slate-800">{item.archivo}</p>
                      <p className="text-[11px] text-slate-400">Hoja {item.hoja}</p>
                    </td>
                    <td className="td whitespace-nowrap text-xs">{dateTimeShort(item.createdAt)}</td>
                    <td className="td text-right text-xs">{number(item.totalFilas)}</td>
                    <td className="td text-right text-xs font-semibold text-emerald-600">{number(item.importadas)}</td>
                    <td className="td text-right text-xs text-violet-600">{number(item.duplicadas)}</td>
                    <td className="td text-right text-xs text-slate-500">{number(item.omitidas)}</td>
                    <td className="td">
                      <Badge className={item.estado === 'COMPLETADA' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}>
                        {item.estado}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmar importación"
        subtitle="Revisa el resumen antes de escribir en la base de datos."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={executing}>
              Cancelar
            </Button>
            <Button variant="primary" loading={executing} icon="import" onClick={runImport}>
              Importar ahora
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          <Row label="Filas del archivo" value={number(preview?.summary.totalFilas ?? 0)} />
          <Row label="Se importarán" value={number(importables)} strong />
          <Row label="Duplicadas (omitidas)" value={number(preview?.summary.duplicadas ?? 0)} />
          <Row label="Con errores (omitidas)" value={number(preview?.summary.errores ?? 0)} />
          <Row label="Sin fecha (omitidas)" value={number(preview?.summary.sinFecha ?? 0)} />
          <div className="border-t border-slate-100 pt-2">
            <Row label="Ingresos" value={money(preview?.summary.ingresos ?? 0)} />
            <Row label="Egresos" value={money(preview?.summary.egresos ?? 0)} />
          </div>
          {needsEstimatedDate ? (
            <div className="pt-2">
              <InfoNote tone="warning">Falta la fecha estimada para las filas sin fecha.</InfoNote>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={result !== null}
        onClose={() => setResult(null)}
        title="Importación completada"
        subtitle={result ? `${result.importadas} de ${result.totalFilas} filas importadas` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResult(null)}>
              Cerrar
            </Button>
            <Button variant="primary" icon="operations" onClick={() => navigate('/operaciones')}>
              Ver operaciones
            </Button>
          </>
        }
      >
        {result ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <ResultStat label="Operaciones importadas" value={result.importadas} tone="emerald" />
            <ResultStat label="Duplicadas omitidas" value={result.duplicadas} tone="violet" />
            <ResultStat label="Errores omitidos" value={result.errores} tone="rose" />
            <ResultStat label="Sin fecha omitidas" value={result.omitidas} tone="amber" />
            <ResultStat label="Clientes creados" value={result.clientesCreados} tone="slate" />
            <ResultStat label="Vehículos creados" value={result.vehiculosCreados} tone="slate" />
            <ResultStat label="Cobros creados" value={result.cobrosCreados} tone="slate" />
            <ResultStat label="Egresos creados" value={result.egresosCreados} tone="slate" />
            <ResultStat label="Trámites vinculados" value={result.tramitesVinculados} tone="brand" />
            <ResultStat label="Trámites sin vincular" value={result.tramitesSinVincular} tone="amber" />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: 'brand' | 'violet' | 'emerald' | 'rose' }) {
  const tones = {
    brand: 'text-brand-600',
    violet: 'text-violet-600',
    emerald: 'text-emerald-600',
    rose: 'text-rose-600',
  } as const;

  return (
    <Card className="p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">{label}</p>
      <p className={cn('mt-1 text-xl font-bold tracking-tight', tones[tone])}>{value}</p>
    </Card>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={strong ? 'text-sm font-bold text-slate-900' : 'text-xs font-medium text-slate-700'}>{value}</span>
    </div>
  );
}

function ResultStat({ label, value, tone }: { label: string; value: number; tone: 'emerald' | 'violet' | 'rose' | 'amber' | 'slate' | 'brand' }) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700',
    violet: 'bg-violet-50 text-violet-700',
    rose: 'bg-rose-50 text-rose-700',
    amber: 'bg-amber-50 text-amber-700',
    slate: 'bg-slate-100 text-slate-600',
    brand: 'bg-brand-50 text-brand-700',
  } as const;

  return (
    <div className={cn('rounded-xl px-3 py-2.5', tones[tone])}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="text-lg font-bold">{number(value)}</p>
    </div>
  );
}
