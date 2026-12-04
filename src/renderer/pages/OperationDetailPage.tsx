import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import type {
  Catalogos,
  OperacionDetalle,
  Pago,
} from '../../shared/types';
import {
  MAX_DINERO,
  isValidDateTime,
  isValidMoney,
  isValidNonNegativeMoney,
} from '../../shared/validation';
import { Icon, type IconName } from '../components/Icon';
import { ReasonDialog } from '../components/ReasonDialog';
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
  Select,
  Spinner,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import {
  cn,
  dateLong,
  dateShort,
  dateTimeShort,
  estadoMeta,
  money,
  nowInput,
  origenMeta,
  todayISO,
} from '../lib/format';
import { useAsync } from '../lib/hooks';
import { sugerirServicio } from '../lib/vencimientos';

interface ChargeRow {
  id: number;
  nombre: string;
}

export function OperationDetailPage() {
  const { id } = useParams();
  const operationId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();

  const { data, loading, error, reload } = useAsync<[OperacionDetalle, Catalogos]>(
    () => Promise.all([api.operations.get(operationId), api.catalogs.all()]),
    [operationId],
  );

  const [chargeRows, setChargeRows] = useState<ChargeRow[]>([]);
  const [charges, setCharges] = useState<Record<number, number>>({});
  const [chargeError, setChargeError] = useState<string | null>(null);
  const [savingCharges, setSavingCharges] = useState(false);
  const initialized = useRef<number | null>(null);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    medioPagoId: 0,
    fecha: nowInput(),
    valor: '',
    referencia: '',
    observacion: '',
  });
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string | undefined>>({});
  const [paymentSaving, setPaymentSaving] = useState(false);

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    conceptoId: 0,
    fecha: todayISO(),
    valor: '',
    beneficiario: '',
    referencia: '',
    observacion: '',
  });
  const [expenseErrors, setExpenseErrors] = useState<Record<string, string | undefined>>({});
  const [expenseSaving, setExpenseSaving] = useState(false);

  const [cancelPaymentId, setCancelPaymentId] = useState<number | null>(null);
  const [cancelExpenseId, setCancelExpenseId] = useState<number | null>(null);
  const [annulOpen, setAnnulOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const [operation, catalogs] = data;
    if (initialized.current === operation.id) return;
    initialized.current = operation.id;

    const rows: ChargeRow[] = catalogs.conceptosCobro.map((concept) => ({ id: concept.id, nombre: concept.nombre }));
    for (const cobro of operation.cobros) {
      if (!rows.some((row) => row.id === cobro.conceptoId)) {
        rows.push({ id: cobro.conceptoId, nombre: cobro.concepto });
      }
    }

    const values: Record<number, number> = {};
    for (const row of rows) values[row.id] = 0;
    for (const cobro of operation.cobros) values[cobro.conceptoId] = cobro.valor;

    setChargeRows(rows);
    setCharges(values);
  }, [data]);

  if (loading && !data) {
    return (
      <div className="flex h-[60vh] items-center justify-center gap-2 text-sm text-slate-400">
        <Spinner size={18} /> Cargando operación…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Operación"
          back={
            <Button variant="ghost" size="sm" icon="arrow-left" onClick={() => navigate('/operaciones')}>
              Volver
            </Button>
          }
        />
        <ErrorState message={error ?? 'No se encontró la operación.'} onRetry={reload} />
      </div>
    );
  }

  const [operation, catalogs] = data;
  const estado = estadoMeta(operation.estado, operation.anulada);
  const origen = origenMeta(operation.origen);
  const chargeTotal = chargeRows.reduce((total, row) => total + (Number(charges[row.id]) || 0), 0);
  const utility = operation.totalCobros - operation.totalEgresos;
  const activePayments = operation.pagos.filter((payment) => !payment.anulado);
  const activeExpenses = operation.egresos.filter((expense) => !expense.anulado);

  const saveCharges = async () => {
    const invalid = chargeRows.find((row) => !isValidNonNegativeMoney(charges[row.id] ?? 0));
    if (invalid) {
      setChargeError(
        `El valor de «${invalid.nombre}» debe ser un número entre 0 y ${MAX_DINERO.toLocaleString('es-CO')}.`,
      );
      return;
    }
    setChargeError(null);
    setSavingCharges(true);
    try {
      await api.operations.saveCharges(
        operation.id,
        chargeRows.map((row) => ({ conceptoId: row.id, valor: Number(charges[row.id]) || 0 })),
      );
      toast.success('Liquidación guardada');
      reload();
    } catch (saveError) {
      toast.error('No se pudo guardar la liquidación', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSavingCharges(false);
    }
  };

  const openPayment = () => {
    setPaymentErrors({});
    setPaymentForm({
      medioPagoId: catalogs.mediosPago[0]?.id ?? 0,
      fecha: nowInput(),
      valor: operation.saldo > 0 ? String(operation.saldo) : '',
      referencia: '',
      observacion: '',
    });
    setPaymentOpen(true);
  };

  const submitPayment = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    const valor = Number(paymentForm.valor);
    if (!paymentForm.medioPagoId) {
      nextErrors.medioPagoId = 'Selecciona el medio de pago.';
    }
    if (!paymentForm.fecha) {
      nextErrors.fecha = 'La fecha y hora son obligatorias.';
    } else if (!isValidDateTime(paymentForm.fecha)) {
      nextErrors.fecha = 'Selecciona una fecha y hora válidas.';
    }
    if (!isValidMoney(valor)) {
      nextErrors.valor = 'El valor debe ser mayor que cero.';
    } else if (valor > operation.saldo) {
      nextErrors.valor = `El pago no puede superar el saldo pendiente (${money(operation.saldo)}).`;
    }
    if (paymentForm.referencia.length > 120) {
      nextErrors.referencia = 'La referencia no puede superar 120 caracteres.';
    }
    if (paymentForm.observacion.length > 2000) {
      nextErrors.observacion = 'La observación no puede superar 2000 caracteres.';
    }
    setPaymentErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setPaymentSaving(true);
    try {
      await api.payments.create({
        operacionId: operation.id,
        medioPagoId: Number(paymentForm.medioPagoId),
        fecha: paymentForm.fecha,
        valor,
        referencia: paymentForm.referencia.trim() || null,
        observacion: paymentForm.observacion.trim() || null,
      });
      toast.success('Pago registrado correctamente');
      setPaymentOpen(false);
      reload();
    } catch (saveError) {
      toast.error('No se pudo registrar el pago', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setPaymentSaving(false);
    }
  };

  const openExpense = () => {
    setExpenseErrors({});
    setExpenseForm({
      conceptoId: catalogs.conceptosEgreso[0]?.id ?? 0,
      fecha: todayISO(),
      valor: '',
      beneficiario: '',
      referencia: '',
      observacion: '',
    });
    setExpenseOpen(true);
  };

  const submitExpense = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    const valor = Number(expenseForm.valor);
    if (!expenseForm.conceptoId) {
      nextErrors.conceptoId = 'Selecciona el concepto.';
    }
    if (!expenseForm.fecha) {
      nextErrors.fecha = 'La fecha es obligatoria.';
    }
    if (!isValidMoney(valor)) {
      nextErrors.valor = 'El valor debe ser mayor que cero.';
    }
    if (expenseForm.beneficiario.length > 200) {
      nextErrors.beneficiario = 'El beneficiario no puede superar 200 caracteres.';
    }
    if (expenseForm.referencia.length > 120) {
      nextErrors.referencia = 'La referencia no puede superar 120 caracteres.';
    }
    if (expenseForm.observacion.length > 2000) {
      nextErrors.observacion = 'La observación no puede superar 2000 caracteres.';
    }
    setExpenseErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setExpenseSaving(true);
    try {
      await api.expenses.create({
        operacionId: operation.id,
        conceptoId: Number(expenseForm.conceptoId),
        fecha: expenseForm.fecha,
        valor,
        beneficiario: expenseForm.beneficiario.trim() || null,
        referencia: expenseForm.referencia.trim() || null,
        observacion: expenseForm.observacion.trim() || null,
      });
      toast.success('Egreso registrado');
      setExpenseOpen(false);
      reload();
    } catch (saveError) {
      toast.error('No se pudo registrar el egreso', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setExpenseSaving(false);
    }
  };

  const cancelPayment = async (motivo: string) => {
    if (!cancelPaymentId) return;
    setActionBusy(true);
    try {
      await api.payments.cancel(cancelPaymentId, motivo);
      toast.success('Pago anulado');
      setCancelPaymentId(null);
      reload();
    } catch (actionError) {
      toast.error('No se pudo anular el pago', actionError instanceof Error ? actionError.message : undefined);
    } finally {
      setActionBusy(false);
    }
  };

  const cancelExpense = async (motivo: string) => {
    if (!cancelExpenseId) return;
    setActionBusy(true);
    try {
      await api.expenses.cancel(cancelExpenseId, motivo);
      toast.success('Egreso anulado');
      setCancelExpenseId(null);
      reload();
    } catch (actionError) {
      toast.error('No se pudo anular el egreso', actionError instanceof Error ? actionError.message : undefined);
    } finally {
      setActionBusy(false);
    }
  };

  const annulOperation = async (motivo: string) => {
    setActionBusy(true);
    try {
      await api.operations.annul(operation.id, motivo);
      toast.success('Operación anulada');
      setAnnulOpen(false);
      reload();
    } catch (actionError) {
      toast.error('No se pudo anular la operación', actionError instanceof Error ? actionError.message : undefined);
    } finally {
      setActionBusy(false);
    }
  };

  const scheduleExpiration = () => {
    const params = new URLSearchParams({
      nuevo: '1',
      servicio: sugerirServicio(operation.tramitesLista),
      fechaBase: operation.fecha,
      cliente: operation.clienteNombre ?? '',
    });

    if (operation.clienteId) params.set('clienteId', String(operation.clienteId));
    if (operation.vehiculoId) params.set('vehiculoId', String(operation.vehiculoId));
    if (operation.placa) params.set('placa', operation.placa);

    navigate(`/alertas?${params.toString()}`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={operation.numero}
        subtitle={`${dateLong(operation.fecha)} · ${operation.clienteNombre ?? 'Sin cliente'}`}
        back={
          <Button variant="ghost" size="sm" icon="arrow-left" onClick={() => navigate('/operaciones')}>
            Volver
          </Button>
        }
        actions={
          <>
            {!operation.anulada && operation.clienteId ? (
              <Button variant="secondary" size="sm" icon="bell" onClick={scheduleExpiration}>
                Programar vencimiento
              </Button>
            ) : null}
            {!operation.anulada ? (
              <Button
                variant="secondary"
                size="sm"
                icon="edit"
                onClick={() => navigate(`/operaciones/${operation.id}/editar`)}
              >
                Editar
              </Button>
            ) : null}
            {!operation.anulada ? (
              <Button variant="secondary" size="sm" icon="trash" onClick={() => setAnnulOpen(true)}>
                Anular
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Actualizar
            </Button>
          </>
        }
      />

      {operation.anulada ? (
        <InfoNote tone="danger" title="Operación anulada">
          {operation.motivoAnulacion ?? 'Sin motivo registrado.'}
        </InfoNote>
      ) : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={estado.className} dot={estado.dot}>
            {estado.label}
          </Badge>
          <Badge className={origen.className}>{origen.label}</Badge>
          {operation.cobroConciliado ? (
            <Badge className="bg-emerald-50 text-emerald-700">
              <Icon name="check" size={11} /> Conciliada
            </Badge>
          ) : null}
          {operation.fechaEstimada ? (
            <Badge className="bg-amber-50 text-amber-700">
              <Icon name="clock" size={11} /> Fecha estimada
            </Badge>
          ) : null}
          {operation.recibo ? <span className="text-xs text-slate-500">Recibo {operation.recibo}</span> : null}
        </div>

        <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <InfoBlock label="Cliente" value={operation.clienteNombre ?? '—'} />
          <InfoBlock label="Vehículo" value={operation.placa ?? '—'} mono />
          <InfoBlock label="Organismo de tránsito" value={operation.organismoNombre ?? '—'} />
          <InfoBlock label="Trámites" value={operation.tramites || '—'} />
        </div>

        {operation.comprador ? (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Comprador: </span>
            {operation.comprador.nombre ?? 'Sin nombre'}
            {operation.comprador.documento ? ` · CC ${operation.comprador.documento}` : ''}
            {operation.comprador.telefono ? ` · ${operation.comprador.telefono}` : ''}
          </div>
        ) : null}

        {operation.observaciones ? (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            {operation.observaciones}
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MoneyStat label="Cobros" value={operation.totalCobros} icon="trend-up" tone="emerald" />
        <MoneyStat label="Pagos" value={operation.totalPagos} icon="money" tone="brand" />
        <MoneyStat
          label="Saldo"
          value={operation.saldo}
          icon="wallet"
          tone={operation.saldo > 0 ? 'amber' : 'slate'}
          hint={operation.cobroConciliado ? 'Conciliada' : undefined}
        />
        <MoneyStat label="Egresos" value={operation.totalEgresos} icon="expenses" tone="rose" />
        <MoneyStat label="Utilidad" value={utility} icon="reports" tone={utility >= 0 ? 'violet' : 'rose'} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Liquidación"
            subtitle="Valores cobrados por concepto"
            action={
              <Button
                variant="primary"
                size="sm"
                icon="check"
                loading={savingCharges}
                onClick={saveCharges}
                disabled={operation.anulada}
              >
                Guardar
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="th">Concepto</th>
                  <th className="th w-[180px] text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {chargeRows.map((row) => (
                  <tr key={row.id} className="border-b border-slate-50 last:border-0">
                    <td className="td font-medium text-slate-700">{row.nombre}</td>
                    <td className="td">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">$</span>
                        <Input
                          type="number"
                          min={0}
                          max={MAX_DINERO}
                          step="0.01"
                          inputMode="decimal"
                          value={charges[row.id] ?? ''}
                          onChange={(event) =>
                            setCharges((current) => ({ ...current, [row.id]: Number(event.target.value) || 0 }))
                          }
                          disabled={operation.anulada}
                          className="pl-7 text-right"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/80">
                  <td className="px-4 py-3 text-sm font-semibold text-slate-700">Total liquidado</td>
                  <td className="px-4 py-3 text-right text-base font-bold text-slate-900">{money(chargeTotal)}</td>
                </tr>
              </tfoot>
            </table>
            {chargeError ? (
              <p className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700">
                {chargeError}
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="Pagos"
            subtitle={`${activePayments.length} registrados`}
            action={
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                onClick={openPayment}
                disabled={operation.anulada || operation.saldo <= 0}
              >
                Registrar
              </Button>
            }
          />
          <div className="max-h-[360px] flex-1 overflow-y-auto">
            {operation.pagos.length === 0 ? (
              <EmptyState
                compact
                icon="money"
                title="Sin pagos registrados"
                detail={
                  operation.cobroConciliado
                    ? 'Operación histórica conciliada. Al registrar un pago pasará a gestionarse en el sistema.'
                    : `Saldo pendiente: ${money(operation.saldo)}`
                }
              />
            ) : (
              <div className="divide-y divide-slate-50">
                {operation.pagos.map((payment) => (
                  <PaymentRow key={payment.id} payment={payment} onCancel={() => setCancelPaymentId(payment.id)} />
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Egresos de la operación"
          subtitle={`${activeExpenses.length} activos`}
          action={
            <Button variant="secondary" size="sm" icon="plus" onClick={openExpense} disabled={operation.anulada}>
              Registrar egreso
            </Button>
          }
        />
        <div className="overflow-x-auto">
          {operation.egresos.length === 0 ? (
            <EmptyState compact icon="expenses" title="Sin egresos" detail="Los gastos asociados a esta operación aparecerán aquí." />
          ) : (
            <table className="w-full min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="th">Fecha</th>
                  <th className="th">Concepto</th>
                  <th className="th">Beneficiario</th>
                  <th className="th">Observación</th>
                  <th className="th text-right">Valor</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {operation.egresos.map((expense) => (
                  <tr key={expense.id} className={cn('border-b border-slate-50 last:border-0', expense.anulado && 'opacity-55')}>
                    <td className="td whitespace-nowrap">{dateShort(expense.fecha)}</td>
                    <td className="td font-medium text-slate-800">
                      {expense.concepto}
                      {expense.anulado ? <Badge className="ml-2 bg-rose-50 text-rose-600">Anulado</Badge> : null}
                    </td>
                    <td className="td">{expense.beneficiario ?? '—'}</td>
                    <td className="td max-w-[260px] truncate text-xs text-slate-500">{expense.observacion ?? '—'}</td>
                    <td className="td text-right font-semibold text-slate-800">{money(expense.valor)}</td>
                    <td className="td text-right">
                      {!expense.anulado ? (
                        <Button variant="ghost" size="sm" icon="trash" onClick={() => setCancelExpenseId(expense.id)}>
                          Anular
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="Registrar pago"
        subtitle={`${operation.numero} · Saldo ${money(operation.saldo)}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaymentOpen(false)} disabled={paymentSaving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={paymentSaving} onClick={submitPayment}>
              Guardar pago
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor" required error={paymentErrors.valor}>
            <Input
              type="number"
              min={1}
              max={operation.saldo}
              step="0.01"
              inputMode="decimal"
              value={paymentForm.valor}
              onChange={(event) => {
                setPaymentForm((current) => ({ ...current, valor: event.target.value }));
                setPaymentErrors((current) => ({ ...current, valor: undefined }));
              }}
            />
          </Field>
          <Field label="Medio de pago" required error={paymentErrors.medioPagoId}>
            <Select
              value={paymentForm.medioPagoId}
              onChange={(event) => {
                setPaymentForm((current) => ({ ...current, medioPagoId: Number(event.target.value) }));
                setPaymentErrors((current) => ({ ...current, medioPagoId: undefined }));
              }}
            >
              {catalogs.mediosPago.map((medio) => (
                <option key={medio.id} value={medio.id}>
                  {medio.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha" required error={paymentErrors.fecha}>
            <Input
              type="datetime-local"
              value={paymentForm.fecha}
              onChange={(event) => {
                setPaymentForm((current) => ({ ...current, fecha: event.target.value }));
                setPaymentErrors((current) => ({ ...current, fecha: undefined }));
              }}
            />
          </Field>
          <Field label="Referencia" error={paymentErrors.referencia}>
            <Input
              value={paymentForm.referencia}
              onChange={(event) => {
                setPaymentForm((current) => ({ ...current, referencia: event.target.value }));
                setPaymentErrors((current) => ({ ...current, referencia: undefined }));
              }}
              placeholder="Número de transferencia, etc."
              maxLength={120}
            />
          </Field>
          <Field label="Observación" error={paymentErrors.observacion} className="sm:col-span-2">
            <Textarea
              value={paymentForm.observacion}
              onChange={(event) => {
                setPaymentForm((current) => ({ ...current, observacion: event.target.value }));
                setPaymentErrors((current) => ({ ...current, observacion: undefined }));
              }}
              placeholder="Detalle opcional del pago…"
              maxLength={2000}
            />
          </Field>
        </div>
        <div className="mt-4">
          <InfoNote tone="info">
            El pago no puede superar el saldo pendiente. Si la operación estaba conciliada, quedará marcada como activa.
          </InfoNote>
        </div>
      </Modal>

      <Modal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title="Registrar egreso"
        subtitle={operation.numero}
        footer={
          <>
            <Button variant="secondary" onClick={() => setExpenseOpen(false)} disabled={expenseSaving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={expenseSaving} onClick={submitExpense}>
              Guardar egreso
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Concepto" required error={expenseErrors.conceptoId}>
            <Select
              value={expenseForm.conceptoId}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, conceptoId: Number(event.target.value) }));
                setExpenseErrors((current) => ({ ...current, conceptoId: undefined }));
              }}
            >
              {catalogs.conceptosEgreso.map((concept) => (
                <option key={concept.id} value={concept.id}>
                  {concept.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Valor" required error={expenseErrors.valor}>
            <Input
              type="number"
              min={1}
              step="0.01"
              inputMode="decimal"
              value={expenseForm.valor}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, valor: event.target.value }));
                setExpenseErrors((current) => ({ ...current, valor: undefined }));
              }}
            />
          </Field>
          <Field label="Fecha" required error={expenseErrors.fecha}>
            <Input
              type="date"
              value={expenseForm.fecha}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, fecha: event.target.value }));
                setExpenseErrors((current) => ({ ...current, fecha: undefined }));
              }}
            />
          </Field>
          <Field label="Beneficiario" error={expenseErrors.beneficiario}>
            <Input
              value={expenseForm.beneficiario}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, beneficiario: event.target.value }));
                setExpenseErrors((current) => ({ ...current, beneficiario: undefined }));
              }}
              maxLength={200}
            />
          </Field>
          <Field label="Referencia" error={expenseErrors.referencia}>
            <Input
              value={expenseForm.referencia}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, referencia: event.target.value }));
                setExpenseErrors((current) => ({ ...current, referencia: undefined }));
              }}
              maxLength={120}
            />
          </Field>
          <Field label="Observación" error={expenseErrors.observacion} className="sm:col-span-2">
            <Textarea
              value={expenseForm.observacion}
              onChange={(event) => {
                setExpenseForm((current) => ({ ...current, observacion: event.target.value }));
                setExpenseErrors((current) => ({ ...current, observacion: undefined }));
              }}
              maxLength={2000}
            />
          </Field>
        </div>
      </Modal>

      <ReasonDialog
        open={cancelPaymentId !== null}
        title="Anular pago"
        subtitle="El pago dejará de sumar al recaudo y volverá al saldo de la operación."
        confirmLabel="Anular pago"
        busy={actionBusy}
        onClose={() => setCancelPaymentId(null)}
        onConfirm={cancelPayment}
      />

      <ReasonDialog
        open={cancelExpenseId !== null}
        title="Anular egreso"
        subtitle="El egreso dejará de contar en la utilidad y en los reportes."
        confirmLabel="Anular egreso"
        busy={actionBusy}
        onClose={() => setCancelExpenseId(null)}
        onConfirm={cancelExpense}
      />

      <ReasonDialog
        open={annulOpen}
        title="Anular operación"
        subtitle="La operación se conserva en el historial pero deja de sumar en todos los indicadores."
        confirmLabel="Anular operación"
        busy={actionBusy}
        onClose={() => setAnnulOpen(false)}
        onConfirm={annulOperation}
      />
    </div>
  );
}

function InfoBlock({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">{label}</p>
      <p className={cn('mt-1 truncate text-sm font-medium text-slate-800', mono && 'font-mono uppercase')}>{value}</p>
    </div>
  );
}

const MONEY_TONES = {
  emerald: 'bg-emerald-50 text-emerald-600',
  brand: 'bg-brand-50 text-brand-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  violet: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-600',
} as const;

function MoneyStat({
  label,
  value,
  icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  icon: IconName;
  tone: keyof typeof MONEY_TONES;
  hint?: string;
}) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', MONEY_TONES[tone])}>
        <Icon name={icon} size={18} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">{label}</p>
        <p className="truncate text-lg font-bold tracking-tight text-slate-900">{money(value)}</p>
        {hint ? <p className="text-[10px] font-semibold text-emerald-600">{hint}</p> : null}
      </div>
    </div>
  );
}

function PaymentRow({ payment, onCancel }: { payment: Pago; onCancel: () => void }) {
  return (
    <div className={cn('flex items-start gap-3 px-4 py-3', payment.anulado && 'opacity-55')}>
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <Icon name="money" size={14} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-900">{money(payment.valor)}</p>
          {payment.anulado ? <Badge className="bg-rose-50 text-rose-600">Anulado</Badge> : null}
        </div>
        <p className="text-[11px] text-slate-500">
          {dateTimeShort(payment.fecha)} · {payment.medioPago}
        </p>
        {payment.referencia ? <p className="truncate text-[11px] text-slate-400">Ref. {payment.referencia}</p> : null}
        {payment.observacion ? <p className="truncate text-[11px] text-slate-400">{payment.observacion}</p> : null}
        {payment.anulado && payment.motivoAnulacion ? (
          <p className="truncate text-[11px] text-rose-500">Motivo: {payment.motivoAnulacion}</p>
        ) : null}
      </div>
      {!payment.anulado ? (
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          title="Anular pago"
        >
          <Icon name="trash" size={14} />
        </button>
      ) : null}
    </div>
  );
}
