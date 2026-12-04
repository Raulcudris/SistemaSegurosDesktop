import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Catalogos, OperacionDetalle, PaymentPaged } from '../../shared/types';
import { isValidDateTime, isValidMoney } from '../../shared/validation';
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
  InfoNote,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  TableSkeleton,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, dateShort, dateTimeShort, money, nowInput, number } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

export function PaymentsPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data: catalogs } = useAsync<Catalogos>(() => api.catalogs.all(), []);
  const { data, loading, error, reload } = useAsync<PaymentPaged>(
    () =>
      api.payments.history({
        search: debounced || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
        page,
        pageSize: 20,
      }),
    [debounced, desde, hasta, page],
  );

  useEffect(() => {
    setPage(1);
  }, [debounced, desde, hasta]);

  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [loadingOperation, setLoadingOperation] = useState(false);
  const [selectedOperation, setSelectedOperation] = useState<OperacionDetalle | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const operationRequest = useRef(0);
  const [form, setForm] = useState({
    operacionId: null as number | null,
    operacionLabel: '',
    medioPagoId: 0,
    fecha: nowInput(),
    valor: '',
    referencia: '',
    observacion: '',
  });

  const openNew = () => {
    operationRequest.current += 1;
    setErrors({});
    setSelectedOperation(null);
    setLoadingOperation(false);
    setForm({
      operacionId: null,
      operacionLabel: '',
      medioPagoId: catalogs?.mediosPago[0]?.id ?? 0,
      fecha: nowInput(),
      valor: '',
      referencia: '',
      observacion: '',
    });
    setModalOpen(true);
  };

  const loadPendingOperations = useCallback(async (term: string): Promise<SelectOption[]> => {
    const result = await api.operations.list({
      search: term,
      soloConSaldo: true,
      pageSize: 15,
    });

    return result.items.map((operation) => ({
      id: operation.id,
      label: `${operation.numero} · ${operation.clienteNombre ?? 'Sin cliente'}`,
      sub: `${dateShort(operation.fecha)} · ${operation.placa ?? 'Sin placa'} · Saldo ${money(operation.saldo)}`,
    }));
  }, []);

  const changeOperation = async (id: number | null, option: SelectOption | null) => {
    const request = operationRequest.current + 1;
    operationRequest.current = request;

    setForm((current) => ({
      ...current,
      operacionId: id,
      operacionLabel: option?.label ?? '',
      valor: '',
    }));
    setErrors((current) => ({ ...current, operacionId: undefined, valor: undefined }));
    setSelectedOperation(null);
    setLoadingOperation(Boolean(id));

    if (!id) return;

    try {
      const detail = await api.operations.get(id);
      if (request !== operationRequest.current) return;

      setSelectedOperation(detail);
      setForm((current) => ({
        ...current,
        valor: detail.saldo > 0 ? String(detail.saldo) : '',
      }));

      if (detail.saldo <= 0) {
        setErrors((current) => ({
          ...current,
          operacionId: 'La operación seleccionada no tiene saldo pendiente.',
        }));
      }
    } catch (loadError) {
      if (request !== operationRequest.current) return;
      toast.error(
        'No se pudo cargar la operación',
        loadError instanceof Error ? loadError.message : undefined,
      );
    } finally {
      if (request === operationRequest.current) setLoadingOperation(false);
    }
  };

  const save = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    const valor = Number(form.valor);

    if (!form.operacionId) {
      nextErrors.operacionId = 'Selecciona la operación que va a pagar.';
    } else if (!selectedOperation) {
      nextErrors.operacionId = 'Espera a que se cargue la operación seleccionada.';
    }

    if (!form.medioPagoId) {
      nextErrors.medioPagoId = 'Selecciona el medio de pago.';
    }

    if (!form.fecha) {
      nextErrors.fecha = 'La fecha y hora son obligatorias.';
    } else if (!isValidDateTime(form.fecha)) {
      nextErrors.fecha = 'Selecciona una fecha y hora válidas.';
    }

    if (!isValidMoney(valor)) {
      nextErrors.valor = 'El valor debe ser mayor que cero.';
    } else if (selectedOperation && valor > selectedOperation.saldo) {
      nextErrors.valor = `El pago no puede superar el saldo pendiente (${money(selectedOperation.saldo)}).`;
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
      await api.payments.create({
        operacionId: Number(form.operacionId),
        medioPagoId: Number(form.medioPagoId),
        fecha: form.fecha,
        valor,
        referencia: form.referencia.trim() || null,
        observacion: form.observacion.trim() || null,
      });
      toast.success('Pago o abono registrado');
      setModalOpen(false);
      setPage(1);
      reload();
    } catch (saveError) {
      toast.error(
        'No se pudo registrar el pago',
        saveError instanceof Error ? saveError.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  const cancelPayment = async (motivo: string) => {
    if (!cancelId) return;
    setCancelling(true);
    try {
      await api.payments.cancel(cancelId, motivo);
      toast.success('Pago anulado');
      setCancelId(null);
      reload();
    } catch (cancelError) {
      toast.error(
        'No se pudo anular el pago',
        cancelError instanceof Error ? cancelError.message : undefined,
      );
    } finally {
      setCancelling(false);
    }
  };

  const hasFilters = Boolean(search || desde || hasta);

  return (
    <div>
      <PageHeader
        title="Pagos"
        subtitle="Registra pagos y abonos, consulta el recaudo y anula movimientos con auditoría."
        actions={
          <Button variant="primary" icon="plus" onClick={openNew}>
            Registrar pago
          </Button>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">
            Total recaudado
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{money(data?.totalValor ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">
            Pagos registrados
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900">{number(data?.total ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">
            Pagos anulados
          </p>
          <p className="mt-1 text-xl font-bold text-rose-600">{number(data?.totalAnulados ?? 0)}</p>
        </Card>
      </div>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_160px_160px_auto]">
          <div className="relative">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Operación, cliente, placa, referencia o medio de pago…"
              className="pl-9"
              maxLength={200}
            />
          </div>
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
          <TableSkeleton rows={8} columns={7} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="money"
            title="No hay pagos registrados"
            detail="Registra un pago o abono sobre una operación con saldo pendiente."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                Registrar pago
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Fecha</th>
                  <th className="th">Operación</th>
                  <th className="th">Medio</th>
                  <th className="th">Detalle</th>
                  <th className="th text-right">Valor</th>
                  <th className="th">Estado</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((payment) => (
                  <tr
                    key={payment.id}
                    className={cn(
                      'border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80',
                      payment.anulado && 'opacity-55',
                    )}
                  >
                    <td className="td whitespace-nowrap text-xs">{dateTimeShort(payment.fecha)}</td>
                    <td className="td">
                      <Link
                        to={`/operaciones/${payment.operacionId}`}
                        className="text-xs font-semibold text-brand-700 hover:underline"
                      >
                        {payment.operacionNumero}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {payment.clienteNombre ?? 'Sin cliente'}
                        {payment.placa ? ` · ${payment.placa}` : ''}
                      </p>
                    </td>
                    <td className="td">
                      <p className="text-xs font-medium text-slate-700">{payment.medioPago}</p>
                      {payment.referencia ? (
                        <p className="truncate text-[11px] text-slate-400">Ref. {payment.referencia}</p>
                      ) : null}
                    </td>
                    <td className="td max-w-[260px]">
                      <p className="truncate text-xs text-slate-600">{payment.observacion ?? '—'}</p>
                      {payment.anulado && payment.motivoAnulacion ? (
                        <p className="truncate text-[11px] text-rose-500">
                          Motivo: {payment.motivoAnulacion}
                        </p>
                      ) : null}
                    </td>
                    <td
                      className={cn(
                        'td text-right font-semibold text-slate-800',
                        payment.anulado && 'text-slate-400 line-through',
                      )}
                    >
                      {money(payment.valor)}
                    </td>
                    <td className="td">
                      <Badge
                        className={
                          payment.anulado
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-emerald-50 text-emerald-700'
                        }
                        dot={payment.anulado ? 'bg-rose-500' : 'bg-emerald-500'}
                      >
                        {payment.anulado ? 'Anulado' : 'Activo'}
                      </Badge>
                    </td>
                    <td className="td text-right">
                      {!payment.anulado ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="trash"
                          onClick={() => setCancelId(payment.id)}
                        >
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
        title="Registrar pago o abono"
        subtitle={
          selectedOperation
            ? `${selectedOperation.numero} · Saldo ${money(selectedOperation.saldo)}`
            : 'Selecciona una operación con saldo pendiente.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={!form.operacionId || !selectedOperation || loadingOperation}
              onClick={save}
            >
              Guardar pago
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Operación" required error={errors.operacionId} className="sm:col-span-2">
            <SearchSelect
              value={form.operacionId}
              valueLabel={form.operacionLabel}
              placeholder="Buscar por número, cliente o placa…"
              load={loadPendingOperations}
              onChange={(id, option) => void changeOperation(id, option)}
            />
          </Field>

          {loadingOperation ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 sm:col-span-2">
              <Spinner size={16} />
              Cargando saldo de la operación…
            </div>
          ) : selectedOperation ? (
            <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4 sm:col-span-2">
              <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Cliente</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedOperation.clienteNombre ?? 'Sin cliente'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Vehículo</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedOperation.placa ?? 'Sin placa'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Total cobrado</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {money(selectedOperation.totalCobros)}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Saldo pendiente</p>
                  <p className="mt-1 text-sm font-bold text-brand-700">
                    {money(selectedOperation.saldo)}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <Field label="Valor" required error={errors.valor}>
            <Input
              type="number"
              min={1}
              max={selectedOperation?.saldo || undefined}
              step="0.01"
              inputMode="decimal"
              value={form.valor}
              disabled={!selectedOperation}
              onChange={(event) => {
                setForm((current) => ({ ...current, valor: event.target.value }));
                setErrors((current) => ({ ...current, valor: undefined }));
              }}
            />
          </Field>

          <Field label="Medio de pago" required error={errors.medioPagoId}>
            <Select
              value={form.medioPagoId}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  medioPagoId: Number(event.target.value),
                }));
                setErrors((current) => ({ ...current, medioPagoId: undefined }));
              }}
            >
              {(catalogs?.mediosPago ?? []).map((medio) => (
                <option key={medio.id} value={medio.id}>
                  {medio.nombre}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Fecha y hora" required error={errors.fecha}>
            <Input
              type="datetime-local"
              value={form.fecha}
              onChange={(event) => {
                setForm((current) => ({ ...current, fecha: event.target.value }));
                setErrors((current) => ({ ...current, fecha: undefined }));
              }}
            />
          </Field>

          <Field label="Referencia" error={errors.referencia}>
            <Input
              value={form.referencia}
              onChange={(event) => {
                setForm((current) => ({ ...current, referencia: event.target.value }));
                setErrors((current) => ({ ...current, referencia: undefined }));
              }}
              placeholder="Número de transferencia, comprobante, etc."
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
              placeholder="Detalle opcional del pago o abono…"
              maxLength={2000}
            />
          </Field>
        </div>

        <div className="mt-4">
          <InfoNote tone="info">
            Puedes registrar el pago total o un abono parcial. El sistema no permite superar el saldo
            pendiente de la operación.
          </InfoNote>
        </div>
      </Modal>

      <ReasonDialog
        open={cancelId !== null}
        title="Anular pago"
        subtitle="El pago dejará de sumar al recaudo y volverá al saldo de la operación. El motivo quedará registrado."
        confirmLabel="Anular pago"
        busy={cancelling}
        onClose={() => setCancelId(null)}
        onConfirm={cancelPayment}
      />
    </div>
  );
}
