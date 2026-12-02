import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import type { EstadoOperacion, OperacionListItem, Paged } from '../../shared/types';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
  TableSkeleton,
} from '../components/ui';
import { api } from '../lib/api';
import { cn, dateShort, estadoMeta, money, origenMeta } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

export function OperationsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';

  const [search, setSearch] = useState(q);
  const [estado, setEstado] = useState<EstadoOperacion | ''>('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  useEffect(() => {
    setSearch(q);
    setPage(1);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debounced, estado, desde, hasta]);

  const { data, loading, error, reload } = useAsync<Paged<OperacionListItem>>(
    () =>
      api.operations.list({
        search: debounced || undefined,
        estado: estado || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
        page,
        pageSize: 20,
      }),
    [debounced, estado, desde, hasta, page],
  );

  const clearFilters = () => {
    setSearch('');
    setEstado('');
    setDesde('');
    setHasta('');
    setPage(1);
  };

  const hasFilters = Boolean(search || estado || desde || hasta);

  return (
    <div>
      <PageHeader
        title="Operaciones"
        subtitle="Historial completo de trámites, liquidaciones y saldos."
        actions={
          <Button variant="primary" icon="plus" onClick={() => navigate('/operaciones/nueva')}>
            Nueva operación
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_190px_160px_160px_auto]">
          <div className="relative">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Número, recibo, cliente o placa…"
              className="pl-9"
            />
          </div>

          <Select value={estado} onChange={(event) => setEstado(event.target.value as EstadoOperacion | '')}>
            <option value="">Todos los estados</option>
            <option value="PENDIENTE">Pendiente</option>
            <option value="EN_PROCESO">En proceso</option>
            <option value="FINALIZADO">Finalizado</option>
            <option value="ANULADO">Anulado</option>
            <option value="BORRADOR">Borrador</option>
          </Select>

          <Input
            type="date"
            value={desde}
            onChange={(event) => setDesde(event.target.value)}
            title="Desde"
            max={hasta || undefined}
          />
          <Input
            type="date"
            value={hasta}
            onChange={(event) => setHasta(event.target.value)}
            title="Hasta"
            min={desde || undefined}
          />

          <Button variant="secondary" icon="refresh" onClick={clearFilters} disabled={!hasFilters}>
            Limpiar
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Icon name="filter" size={14} />
            {data ? (
              <span>
                <strong className="text-slate-800">{data.total.toLocaleString('es-CO')}</strong> operaciones
              </span>
            ) : (
              <span>Cargando…</span>
            )}
            {hasFilters ? <Badge className="bg-brand-50 text-brand-700">Filtros activos</Badge> : null}
          </div>
          <Button variant="ghost" size="sm" icon="refresh" onClick={reload} disabled={loading}>
            Actualizar
          </Button>
        </div>

        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <TableSkeleton rows={8} columns={7} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="operations"
            title="No hay operaciones"
            detail={hasFilters ? 'Prueba con otros filtros o limpia la búsqueda.' : 'Registra la primera operación para comenzar.'}
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={() => navigate('/operaciones/nueva')}>
                Nueva operación
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Operación</th>
                  <th className="th">Cliente</th>
                  <th className="th">Placa</th>
                  <th className="th">Trámites</th>
                  <th className="th text-right">Cobros</th>
                  <th className="th text-right">Saldo</th>
                  <th className="th">Estado</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((operation) => {
                  const estadoInfo = estadoMeta(operation.estado, operation.anulada);
                  const origen = origenMeta(operation.origen);

                  return (
                    <tr
                      key={operation.id}
                      onClick={() => navigate(`/operaciones/${operation.id}`)}
                      className="cursor-pointer border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80"
                    >
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-slate-900">{operation.numero}</p>
                          {operation.fechaEstimada ? (
                            <span title="Fecha estimada">
                              <Icon name="clock" size={13} className="text-amber-500" />
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-slate-500">{dateShort(operation.fecha)}</p>
                      </td>
                      <td className="td">
                        <p className="max-w-[220px] truncate font-medium text-slate-800">{operation.clienteNombre ?? '—'}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <Badge className={origen.className}>{origen.label}</Badge>
                          {operation.recibo ? (
                            <span className="text-[11px] text-slate-400">Recibo {operation.recibo}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="td">
                        <span className="font-mono text-xs font-semibold uppercase text-slate-700">
                          {operation.placa ?? '—'}
                        </span>
                      </td>
                      <td className="td">
                        <p className="max-w-[200px] truncate text-xs text-slate-600">{operation.tramites || '—'}</p>
                      </td>
                      <td className="td text-right font-semibold text-slate-800">{money(operation.totalCobros)}</td>
                      <td className="td text-right">
                        {operation.cobroConciliado ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                            <Icon name="check" size={12} /> Conciliada
                          </span>
                        ) : operation.saldo > 0 ? (
                          <span className="font-semibold text-amber-600">{money(operation.saldo)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="td">
                        <Badge className={estadoInfo.className} dot={estadoInfo.dot}>
                          {estadoInfo.label}
                        </Badge>
                      </td>
                      <td className="td text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600">
                          Ver <Icon name="arrow-right" size={13} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && data.items.length > 0 ? (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        ) : null}
      </Card>

      <p className={cn('mt-3 flex items-center gap-1.5 px-1 text-[11px] text-slate-400')}>
        <Icon name="info" size={12} />
        Las operaciones históricas conciliadas no suman a la cartera pendiente.
      </p>
    </div>
  );
}
