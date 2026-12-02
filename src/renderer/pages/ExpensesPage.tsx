import { useEffect, useState } from 'react';

import type { Catalogos, Egreso, ExpensePaged } from '../../shared/types';
import { isValidISODate, isValidMoney } from '../../shared/validation';
import { Icon } from '../components/Icon';
import { ReasonDialog } from '../components/ReasonDialog';
import { SearchSelect, type SelectOption } from '../components/SearchSelect';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  TableSkeleton,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, dateShort, money, number, todayISO } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

export function ExpensesPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [conceptoId, setConceptoId] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data: catalogs } = useAsync<Catalogos>(() => api.catalogs.all(), []);
  const { data, loading, error, reload } = useAsync<ExpensePaged>(
    () =>
      api.expenses.list({
        search: debounced || undefined,
        conceptoId: conceptoId ? Number(conceptoId) : null,
        desde: desde || undefined,
        hasta: hasta || undefined,
        page,
        pageSize: 20,
      }),
    [debounced, conceptoId, desde, hasta, page],
  );

  useEffect(() => {
    setPage(1);
  }, [debounced, conceptoId, desde, hasta]);

  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [form, setForm] = useState({
    operacionId: null as number | null,
    operacionLabel: '',
    conceptoId: 0,
    fecha: todayISO(),
    valor: '',
    beneficiario: '',
    referencia: '',
    observacion: '',
  });

  const openNew = () => {
    setErrors({});
    setForm({
      operacionId: null,
      operacionLabel: '',
      conceptoId: catalogs?.conceptosEgreso[0]?.id ?? 0,
      fecha: todayISO(),
      valor: '',
      beneficiario: '',
      referencia: '',
      observacion: '',
    });
    setModalOpen(true);
  };

  const loadOperations = async (term: string): Promise<SelectOption[]> => {
    const result = await api.operations.list({ search: term, pageSize: 15 });
    return result.items.map((operation) => ({
      id: operation.id,
      label: `${operation.numero} · ${operation.clienteNombre ?? 'Sin cliente'}`,
      sub: `${dateShort(operation.fecha)} · ${operation.placa ?? 'Sin placa'}`,
    }));
  };

  const save = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    if (!form.conceptoId) {
      nextErrors.conceptoId = 'Selecciona el concepto del egreso.';
    }
    if (!form.fecha) {
      nextErrors.fecha = 'La fecha es obligatoria.';
    } else if (!isValidISODate(form.fecha)) {
      nextErrors.fecha = 'Selecciona una fecha válida.';
    }
    if (!isValidMoney(form.valor)) {
      nextErrors.valor = 'El valor debe ser mayor que cero.';
    }
    if (form.beneficiario.length > 200) {
      nextErrors.beneficiario = 'El beneficiario no puede superar 200 caracteres.';
    }
    if (form.referencia.length > 120) {
      nextErrors.referencia = 'La referencia no puede superar 120 caracteres.';
    }
    if (form.observacion.length > 2000) {
      nextErrors.observacion = 'La observación no puede superar 2000 caracteres.';
    }
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);
    try {
      await api.expenses.create({
        operacionId: form.operacionId,
        conceptoId: form.conceptoId,
        fecha: form.fecha,
        valor: Number(form.valor),
        beneficiario: form.beneficiario.trim() || null,
        referencia: form.referencia.trim() || null,
        observacion: form.observacion.trim() || null,
      });
      toast.success('Egreso registrado');
      setModalOpen(false);
      reload();
    } catch (saveError) {
      toast.error('No se pudo registrar el egreso', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const cancelExpense = async (motivo: string) => {
    if (!cancelId) return;
    setCancelling(true);
    try {
      await api.expenses.cancel(cancelId, motivo);
      toast.success('Egreso anulado');
      setCancelId(null);
      reload();
    } catch (cancelError) {
      toast.error('No se pudo anular el egreso', cancelError instanceof Error ? cancelError.message : undefined);
    } finally {
      setCancelling(false);
    }
  };

  const hasFilters = Boolean(search || conceptoId || desde || hasta);

  return (
    <div>
      <PageHeader
        title="Egresos"
        subtitle="Gastos operativos, impuestos y pagos a gestores."
        actions={
          <Button variant="primary" icon="plus" onClick={openNew}>
            Nuevo egreso
          </Button>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">Total filtrado</p>
          <p className="mt-1 text-xl font-bold text-rose-600">{money(data?.totalValor ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">Registros</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{number(data?.total ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">Promedio</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {money(data && data.total > 0 ? data.totalValor / data.total : 0)}
          </p>
        </Card>
      </div>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_200px_160px_160px_auto]">
          <div className="relative">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Concepto, beneficiario, referencia, operación o placa…"
              className="pl-9"
              maxLength={200}
            />
          </div>
          <Select value={conceptoId} onChange={(event) => setConceptoId(event.target.value)}>
            <option value="">Todos los conceptos</option>
            {(catalogs?.conceptosEgreso ?? []).map((concept) => (
              <option key={concept.id} value={concept.id}>
                {concept.nombre}
              </option>
            ))}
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
          <Button
            variant="secondary"
            icon="refresh"
            disabled={!hasFilters}
            onClick={() => {
              setSearch('');
              setConceptoId('');
              setDesde('');
              setHasta('');
            }}
          >
            Limpiar
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <TableSkeleton rows={8} columns={6} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="expenses"
            title="No hay egresos"
            detail="Registra un gasto o ajusta los filtros."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                Nuevo egreso
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Fecha</th>
                  <th className="th">Concepto</th>
                  <th className="th">Operación</th>
                  <th className="th">Beneficiario</th>
                  <th className="th">Detalle</th>
                  <th className="th text-right">Valor</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((expense) => (
                  <tr
                    key={expense.id}
                    className={cn('border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80', expense.anulado && 'opacity-55')}
                  >
                    <td className="td whitespace-nowrap text-xs">{dateShort(expense.fecha)}</td>
                    <td className="td">
                      <span className="font-medium text-slate-800">{expense.concepto}</span>
                      {expense.anulado ? <Badge className="ml-2 bg-rose-50 text-rose-600">Anulado</Badge> : null}
                    </td>
                    <td className="td">
                      {expense.operacionNumero ? (
                        <>
                          <p className="text-xs font-semibold text-slate-700">{expense.operacionNumero}</p>
                          <p className="text-[11px] text-slate-500">
                            {expense.clienteNombre ?? '—'} {expense.placa ? `· ${expense.placa}` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">Sin operación</span>
                      )}
                    </td>
                    <td className="td text-xs">{expense.beneficiario ?? '—'}</td>
                    <td className="td max-w-[240px]">
                      <p className="truncate text-xs text-slate-600">{expense.observacion ?? '—'}</p>
                      {expense.referencia ? <p className="truncate text-[11px] text-slate-400">Ref. {expense.referencia}</p> : null}
                    </td>
                    <td className="td text-right font-semibold text-slate-800">{money(expense.valor)}</td>
                    <td className="td text-right">
                      {!expense.anulado ? (
                        <Button variant="ghost" size="sm" icon="trash" onClick={() => setCancelId(expense.id)}>
                          Anular
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.items.length > 0 ? (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        ) : null}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nuevo egreso"
        subtitle="Puede asociarse a una operación o quedar como gasto general."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              Guardar egreso
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Concepto" required error={errors.conceptoId}>
            <Select
              value={form.conceptoId}
              onChange={(event) => {
                setForm((current) => ({ ...current, conceptoId: Number(event.target.value) }));
                setErrors((current) => ({ ...current, conceptoId: undefined }));
              }}
            >
              {(catalogs?.conceptosEgreso ?? []).map((concept) => (
                <option key={concept.id} value={concept.id}>
                  {concept.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Valor" required error={errors.valor}>
            <Input
              type="number"
              min={1}
              step="0.01"
              inputMode="decimal"
              value={form.valor}
              onChange={(event) => {
                setForm((current) => ({ ...current, valor: event.target.value }));
                setErrors((current) => ({ ...current, valor: undefined }));
              }}
            />
          </Field>
          <Field label="Fecha" required error={errors.fecha}>
            <Input
              type="date"
              value={form.fecha}
              onChange={(event) => {
                setForm((current) => ({ ...current, fecha: event.target.value }));
                setErrors((current) => ({ ...current, fecha: undefined }));
              }}
            />
          </Field>
          <Field label="Beneficiario" error={errors.beneficiario}>
            <Input
              value={form.beneficiario}
              onChange={(event) => {
                setForm((current) => ({ ...current, beneficiario: event.target.value }));
                setErrors((current) => ({ ...current, beneficiario: undefined }));
              }}
              maxLength={200}
            />
          </Field>
          <Field label="Operación asociada" className="sm:col-span-2">
            <SearchSelect
              value={form.operacionId}
              valueLabel={form.operacionLabel}
              placeholder="Buscar operación por número, cliente o placa…"
              load={loadOperations}
              onChange={(operacionId, option) =>
                setForm((current) => ({ ...current, operacionId, operacionLabel: option?.label ?? '' }))
              }
            />
          </Field>
          <Field label="Referencia" error={errors.referencia}>
            <Input
              value={form.referencia}
              onChange={(event) => {
                setForm((current) => ({ ...current, referencia: event.target.value }));
                setErrors((current) => ({ ...current, referencia: undefined }));
              }}
              maxLength={120}
            />
          </Field>
          <Field label="Observación" error={errors.observacion} className="sm:col-span-2">
            <Textarea
              value={form.observacion}
              onChange={(event) => {
                setForm((current) => ({ ...current, observacion: event.target.value }));
                setErrors((current) => ({ ...current, observacion: undefined }));
              }}
              maxLength={2000}
            />
          </Field>
        </div>
      </Modal>

      <ReasonDialog
        open={cancelId !== null}
        title="Anular egreso"
        subtitle="Dejará de contar en la utilidad y en los reportes."
        confirmLabel="Anular egreso"
        busy={cancelling}
        onClose={() => setCancelId(null)}
        onConfirm={cancelExpense}
      />
    </div>
  );
}
