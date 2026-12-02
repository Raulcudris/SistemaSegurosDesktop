import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import type {
  AlertasResumen,
  Paged,
  Vencimiento,
  VencimientoInput,
  VencimientoVista,
} from '../../shared/types';
import { isValidISODate, isValidPhone } from '../../shared/validation';
import { Icon } from '../components/Icon';
import { ReasonDialog } from '../components/ReasonDialog';
import { ReminderDialog } from '../components/ReminderDialog';
import { SearchSelect, type SelectOption } from '../components/SearchSelect';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  InfoNote,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Pagination,
  Select,
  TableSkeleton,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, dateLong, dateShort, initials, number, todayISO } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';
import {
  addYears,
  dueMeta,
  estadoVencimientoMeta,
  nextAnnualDateAfterToday,
  SERVICIOS,
} from '../lib/vencimientos';

interface FormState {
  clienteId: number | null;
  clienteLabel: string;
  vehiculoId: number | null;
  vehiculoLabel: string;
  tipoServicio: string;
  descripcion: string;
  fechaVencimiento: string;
  diasAviso: number;
  telefono: string;
  notas: string;
}

function emptyForm(): FormState {
  return {
    clienteId: null,
    clienteLabel: '',
    vehiculoId: null,
    vehiculoLabel: '',
    tipoServicio: 'SOAT',
    descripcion: '',
    fechaVencimiento: addYears(todayISO(), 1),
    diasAviso: 30,
    telefono: '',
    notas: '',
  };
}

function countLabel(value: number, singular: string, plural: string): string {
  return `${number(value)} ${value === 1 ? singular : plural}`;
}

const TABS: Array<{ value: VencimientoVista; label: string }> = [
  { value: 'ACTIVOS', label: 'Activos' },
  { value: 'VENCIDOS', label: 'Vencidos' },
  { value: 'HOY', label: 'Vencen hoy' },
  { value: 'PROXIMOS7', label: 'Próximos 7 días' },
  { value: 'PROXIMOS30', label: 'Próximos 30 días' },
  { value: 'CONTACTADOS', label: 'Contactados' },
  { value: 'RENOVADOS', label: 'Renovados' },
  { value: 'DESCARTADOS', label: 'Descartados' },
  { value: 'TODOS', label: 'Todos' },
];

export function AlertsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [vista, setVista] = useState<VencimientoVista>('ACTIVOS');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data, loading, error, reload } = useAsync<Paged<Vencimiento>>(
    () =>
      api.alerts.list({
        search: debounced || undefined,
        vista,
        page,
        pageSize: 20,
      }),
    [debounced, vista, page],
  );

  const summaryState = useAsync<AlertasResumen>(() => api.alerts.summary(), []);
  const summary = summaryState.data;

  useEffect(() => {
    setPage(1);
  }, [debounced, vista]);

  const refreshAll = useCallback(() => {
    reload();
    summaryState.reload();
    window.dispatchEvent(new Event('alertas:actualizadas'));
  }, [reload, summaryState.reload]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Vencimiento | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [reminder, setReminder] = useState<Vencimiento | null>(null);
  const [renewing, setRenewing] = useState<Vencimiento | null>(null);
  const [renewForm, setRenewForm] = useState({ programar: true, fecha: '', notas: '' });
  const [renewBusy, setRenewBusy] = useState(false);
  const [dismissing, setDismissing] = useState<Vencimiento | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [reopeningId, setReopeningId] = useState<number | null>(null);

  const clientPhones = useRef<Map<number, string | null>>(new Map());
  const prefillDone = useRef(false);

  const loadClients = useCallback(async (term: string): Promise<SelectOption[]> => {
    const result = await api.clients.list({ search: term, pageSize: 20 });
    result.items.forEach((client) => clientPhones.current.set(client.id, client.telefono));
    return result.items.map((client) => ({
      id: client.id,
      label: client.nombre,
      sub: [
        client.documento ? `CC ${client.documento}` : null,
        client.ciudad,
        client.telefono,
      ]
        .filter(Boolean)
        .join(' · '),
    }));
  }, []);

  const loadVehicles = useCallback(async (term: string): Promise<SelectOption[]> => {
    const result = await api.vehicles.list({ search: term, pageSize: 20 });
    return result.items.map((vehicle) => ({
      id: vehicle.id,
      label: vehicle.placa,
      sub: [vehicle.marca, vehicle.linea, vehicle.anio].filter(Boolean).join(' · '),
    }));
  }, []);

  useEffect(() => {
    if (prefillDone.current || searchParams.get('nuevo') !== '1') return;
    prefillDone.current = true;

    const clienteId = Number(searchParams.get('clienteId')) || null;
    const vehiculoId = Number(searchParams.get('vehiculoId')) || null;
    const servicio = searchParams.get('servicio') || 'SOAT';
    const fechaBase = searchParams.get('fechaBase') || todayISO();

    setEditing(null);
    setErrors({});
    setForm({
      ...emptyForm(),
      clienteId,
      clienteLabel: searchParams.get('cliente') ?? '',
      vehiculoId,
      vehiculoLabel: searchParams.get('placa') ?? '',
      tipoServicio: servicio,
      fechaVencimiento: addYears(fechaBase, 1),
    });
    setFormOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const openNew = () => {
    setEditing(null);
    setErrors({});
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = (vencimiento: Vencimiento) => {
    if (vencimiento.telefonoCliente) {
      clientPhones.current.set(vencimiento.clienteId, vencimiento.telefonoCliente);
    }
    setEditing(vencimiento);
    setErrors({});
    setForm({
      clienteId: vencimiento.clienteId,
      clienteLabel: vencimiento.clienteNombre,
      vehiculoId: vencimiento.vehiculoId,
      vehiculoLabel: vencimiento.placa ?? '',
      tipoServicio: vencimiento.tipoServicio,
      descripcion: vencimiento.descripcion ?? '',
      fechaVencimiento: vencimiento.fechaVencimiento,
      diasAviso: vencimiento.diasAviso,
      telefono: vencimiento.telefonoAlterno ?? '',
      notas: vencimiento.notas ?? '',
    });
    setFormOpen(true);
  };

  const openRenew = (vencimiento: Vencimiento) => {
    setRenewing(vencimiento);
    setRenewForm({
      programar: true,
      fecha: nextAnnualDateAfterToday(vencimiento.fechaVencimiento),
      notas: '',
    });
  };

  const handleClientChange = (clienteId: number | null, option: SelectOption | null) => {
    setForm((current) => ({
      ...current,
      clienteId,
      clienteLabel: option?.label ?? '',
      // Se deja vacío para usar dinámicamente el teléfono registrado del cliente.
      telefono: '',
    }));
  };

  const save = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    const diasAviso = Number(form.diasAviso);
    if (!form.clienteId) {
      nextErrors.clienteId = 'Selecciona el cliente.';
    }
    if (!form.tipoServicio.trim()) {
      nextErrors.tipoServicio = 'Selecciona el servicio.';
    } else if (form.tipoServicio.trim().length > 60) {
      nextErrors.tipoServicio = 'El servicio no puede superar 60 caracteres.';
    }
    if (!form.fechaVencimiento) {
      nextErrors.fechaVencimiento = 'Selecciona la fecha de vencimiento.';
    } else if (!isValidISODate(form.fechaVencimiento)) {
      nextErrors.fechaVencimiento = 'Selecciona una fecha válida.';
    }
    if (!Number.isInteger(diasAviso) || diasAviso < 0 || diasAviso > 365) {
      nextErrors.diasAviso = 'La anticipación debe estar entre 0 y 365 días.';
    }
    if (form.descripcion.length > 200) {
      nextErrors.descripcion = 'El detalle no puede superar 200 caracteres.';
    }
    if (form.telefono && !isValidPhone(form.telefono)) {
      nextErrors.telefono = 'Escribe un teléfono de 7 a 15 dígitos.';
    }
    if (form.notas.length > 4000) {
      nextErrors.notas = 'Las notas no pueden superar 4000 caracteres.';
    }
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean) || form.clienteId === null) return;

    const input: VencimientoInput = {
      clienteId: form.clienteId,
      vehiculoId: form.vehiculoId,
      tipoServicio: form.tipoServicio.trim(),
      descripcion: form.descripcion.trim() || null,
      fechaVencimiento: form.fechaVencimiento,
      diasAviso,
      telefono: form.telefono.trim() || null,
      notas: form.notas.trim() || null,
    };

    setSaving(true);
    try {
      if (editing) {
        await api.alerts.update(editing.id, input);
        toast.success('Vencimiento actualizado');
      } else {
        await api.alerts.create(input);
        toast.success('Vencimiento programado');
      }
      setFormOpen(false);
      refreshAll();
    } catch (saveError) {
      toast.error('No se pudo guardar el vencimiento', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const submitRenew = async () => {
    if (!renewing) return;
    if (renewForm.programar && !renewForm.fecha) {
      toast.error('Selecciona la fecha del próximo vencimiento');
      return;
    }
    if (renewForm.programar && !isValidISODate(renewForm.fecha)) {
      toast.error('La fecha del próximo vencimiento no es válida');
      return;
    }
    if (renewForm.notas.length > 4000) {
      toast.error('Las notas no pueden superar 4000 caracteres');
      return;
    }

    setRenewBusy(true);
    try {
      const result = await api.alerts.renew(renewing.id, {
        proximaFecha: renewForm.programar ? renewForm.fecha : null,
        notas: renewForm.notas.trim() || null,
      });
      toast.success(
        'Servicio renovado',
        result.proximoId
          ? `Se programó una nueva alerta para el ${dateLong(renewForm.fecha)}.`
          : 'La alerta quedó marcada como renovada.',
      );
      setRenewing(null);
      refreshAll();
    } catch (renewError) {
      toast.error('No se pudo renovar el servicio', renewError instanceof Error ? renewError.message : undefined);
    } finally {
      setRenewBusy(false);
    }
  };

  const submitDismiss = async (motivo: string) => {
    if (!dismissing) return;
    setActionBusy(true);
    try {
      await api.alerts.dismiss(dismissing.id, motivo);
      toast.success('Alerta descartada');
      setDismissing(null);
      refreshAll();
    } catch (dismissError) {
      toast.error('No se pudo descartar la alerta', dismissError instanceof Error ? dismissError.message : undefined);
    } finally {
      setActionBusy(false);
    }
  };

  const reopen = async (vencimiento: Vencimiento) => {
    setReopeningId(vencimiento.id);
    try {
      await api.alerts.reopen(vencimiento.id);
      toast.success(vencimiento.estado === 'DESCARTADO' ? 'Alerta reabierta' : 'Alerta marcada como pendiente');
      refreshAll();
    } catch (reopenError) {
      toast.error('No se pudo reabrir la alerta', reopenError instanceof Error ? reopenError.message : undefined);
    } finally {
      setReopeningId(null);
    }
  };

  const countFor = (value: VencimientoVista): number | undefined => {
    if (!summary) return undefined;
    switch (value) {
      case 'ACTIVOS':
        return summary.activos;
      case 'VENCIDOS':
        return summary.vencidos;
      case 'HOY':
        return summary.hoy;
      case 'PROXIMOS7':
        return summary.proximos7;
      case 'PROXIMOS30':
        return summary.proximos30;
      case 'CONTACTADOS':
        return summary.contactados;
      case 'RENOVADOS':
        return summary.renovados;
      case 'DESCARTADOS':
        return summary.descartados;
      case 'TODOS':
        return summary.total;
      default:
        return undefined;
    }
  };

  const serviceOptions = Array.from(new Set<string>([...SERVICIOS, form.tipoServicio].filter(Boolean)));
  const currentClientPhone = form.clienteId ? clientPhones.current.get(form.clienteId) : null;
  const hasFilters = Boolean(search) || vista !== 'ACTIVOS';

  return (
    <div>
      <PageHeader
        title="Alertas de vencimiento"
        subtitle="Programa los servicios que vencen y contacta al cliente a tiempo."
        actions={
          <>
            <Button variant="secondary" icon="refresh" onClick={refreshAll} disabled={loading}>
              Actualizar
            </Button>
            <Button variant="primary" icon="plus" onClick={openNew}>
              Nuevo vencimiento
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Vencidos"
          value={summary ? number(summary.vencidos) : '—'}
          icon="alert"
          tone="rose"
          hint="Requieren atención inmediata"
        />
        <KpiCard
          label="Vencen hoy"
          value={summary ? number(summary.hoy) : '—'}
          icon="clock"
          tone="amber"
          hint="Contactar hoy"
        />
        <KpiCard
          label="Próximos 7 días"
          value={summary ? number(summary.proximos7) : '—'}
          icon="calendar"
          tone="amber"
          hint="Agenda de la semana"
        />
        <KpiCard
          label="Próximos 30 días"
          value={summary ? number(summary.proximos30) : '—'}
          icon="calendar"
          tone="brand"
          hint={
            summary
              ? `${countLabel(summary.contactados, 'contactado', 'contactados')} · ${countLabel(
                  summary.renovadosMes,
                  'renovado este mes',
                  'renovados este mes',
                )}`
              : 'Seguimiento del mes'
          }
        />
      </div>

      {summary && summary.vencidos > 0 ? (
        <InfoNote
          tone="danger"
          title={countLabel(summary.vencidos, 'servicio vencido', 'servicios vencidos')}
          action={
            <Button variant="secondary" size="sm" onClick={() => setVista('VENCIDOS')}>
              Ver vencidos
            </Button>
          }
        >
          Envía un recordatorio por WhatsApp y marca la alerta como contactada para llevar el seguimiento.
        </InfoNote>
      ) : summary && summary.criticos > 0 ? (
        <InfoNote
          tone="warning"
          title={`${countLabel(summary.criticos, 'servicio requiere', 'servicios requieren')} seguimiento esta semana`}
          action={
            <Button variant="secondary" size="sm" onClick={() => setVista('PROXIMOS7')}>
              Ver agenda
            </Button>
          }
        >
          Es un buen momento para contactar a los clientes y ofrecerles la renovación.
        </InfoNote>
      ) : null}

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = vista === tab.value;
            const count = countFor(tab.value);
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setVista(tab.value)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                  active
                    ? 'border-brand-600 bg-brand-600 text-white shadow-sm shadow-brand-600/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                {tab.label}
                {count !== undefined ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] leading-none',
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {number(count)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar cliente, placa, servicio o teléfono…"
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="filter" size={14} />
            {data ? (
              <span>
                <strong className="text-slate-800">{number(data.total)}</strong>{' '}
                {data.total === 1 ? 'vencimiento' : 'vencimientos'}
              </span>
            ) : (
              <span>Cargando…</span>
            )}
            {hasFilters ? <Badge className="bg-brand-50 text-brand-700">Filtros activos</Badge> : null}
          </div>
          <div className="flex items-center gap-3">
            {summary ? (
              <span className="hidden items-center gap-1.5 sm:flex">
                <Icon name="check" size={13} className="text-emerald-600" />
                {countLabel(summary.contactados, 'contactado', 'contactados')} ·{' '}
                {countLabel(summary.renovadosMes, 'renovado este mes', 'renovados este mes')}
              </span>
            ) : null}
            <Button variant="ghost" size="sm" icon="refresh" onClick={refreshAll} disabled={loading}>
              Actualizar
            </Button>
          </div>
        </div>

        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <TableSkeleton rows={8} columns={7} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="bell"
            title={hasFilters ? 'No hay alertas en este filtro' : 'Sin vencimientos programados'}
            detail={
              hasFilters
                ? 'Prueba con otra vista o limpia la búsqueda.'
                : 'Programa el primer servicio para avisar al cliente antes de que venza. También puedes crearlo desde una operación.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="refresh"
                  onClick={() => {
                    setVista('ACTIVOS');
                    setSearch('');
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : (
                <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                  Nuevo vencimiento
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Cliente</th>
                  <th className="th">Vehículo</th>
                  <th className="th">Servicio</th>
                  <th className="th">Vencimiento</th>
                  <th className="th">Contacto</th>
                  <th className="th">Estado</th>
                  <th className="th text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((vencimiento) => {
                  const estadoInfo = estadoVencimientoMeta(vencimiento.estado);
                  const due = dueMeta(vencimiento.diasRestantes);
                  const active = vencimiento.estado === 'PENDIENTE' || vencimiento.estado === 'CONTACTADO';

                  return (
                    <tr
                      key={vencimiento.id}
                      className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80"
                    >
                      <td className="td">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">
                            {initials(vencimiento.clienteNombre)}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate font-semibold text-slate-900">
                              {vencimiento.clienteNombre}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {vencimiento.clienteDocumento ? `CC ${vencimiento.clienteDocumento}` : 'Sin documento'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="td">
                        <p className="font-mono text-xs font-semibold uppercase text-slate-700">
                          {vencimiento.placa ?? '—'}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">{vencimiento.marca ?? 'Sin marca'}</p>
                      </td>
                      <td className="td">
                        <p className="max-w-[190px] truncate font-medium text-slate-800">{vencimiento.tipoServicio}</p>
                        {vencimiento.descripcion ? (
                          <p className="max-w-[190px] truncate text-[11px] text-slate-500">{vencimiento.descripcion}</p>
                        ) : null}
                      </td>
                      <td className="td">
                        <p className="font-semibold text-slate-800">{dateShort(vencimiento.fechaVencimiento)}</p>
                        {vencimiento.estado === 'RENOVADO' ? (
                          <p className="text-[11px] font-semibold text-emerald-600">
                            Renovado {dateShort(vencimiento.fechaRenovacion)}
                          </p>
                        ) : (
                          <Badge className={due.className} dot={due.dot}>
                            {due.label}
                          </Badge>
                        )}
                      </td>
                      <td className="td">
                        <p className="text-xs text-slate-600">{vencimiento.telefono ?? '—'}</p>
                        {vencimiento.telefonoAlterno ? (
                          <p className="text-[10px] text-slate-400">Teléfono alterno</p>
                        ) : null}
                      </td>
                      <td className="td">
                        <Badge className={estadoInfo.className} dot={estadoInfo.dot}>
                          {estadoInfo.label}
                        </Badge>
                        {vencimiento.ultimoContacto ? (
                          <p className="mt-1 text-[10px] text-slate-400">
                            Último contacto {dateShort(vencimiento.ultimoContacto)}
                          </p>
                        ) : null}
                        {vencimiento.motivoDescarte ? (
                          <p className="mt-1 max-w-[170px] truncate text-[10px] text-slate-400">
                            {vencimiento.motivoDescarte}
                          </p>
                        ) : null}
                      </td>
                      <td className="td text-right">
                        <div className="flex justify-end gap-0.5">
                          {active ? (
                            <>
                              <IconButton
                                icon="message"
                                label="Enviar recordatorio"
                                onClick={() => setReminder(vencimiento)}
                              />
                              <IconButton
                                icon="check"
                                label="Marcar renovado"
                                onClick={() => openRenew(vencimiento)}
                              />
                              <IconButton icon="edit" label="Editar" onClick={() => openEdit(vencimiento)} />
                              <IconButton
                                icon="close"
                                label="Descartar"
                                onClick={() => setDismissing(vencimiento)}
                              />
                            </>
                          ) : null}

                          {vencimiento.estado === 'CONTACTADO' ? (
                            <IconButton
                              icon="refresh"
                              label="Marcar pendiente"
                              disabled={reopeningId === vencimiento.id}
                              onClick={() => void reopen(vencimiento)}
                            />
                          ) : null}

                          {vencimiento.estado === 'DESCARTADO' ? (
                            <>
                              <IconButton
                                icon="edit"
                                label="Editar"
                                onClick={() => openEdit(vencimiento)}
                              />
                              <IconButton
                                icon="refresh"
                                label="Reabrir"
                                disabled={reopeningId === vencimiento.id}
                                onClick={() => void reopen(vencimiento)}
                              />
                            </>
                          ) : null}
                        </div>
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

      <p className="mt-3 flex items-center gap-1.5 px-1 text-[11px] text-slate-400">
        <Icon name="bell" size={12} />
        Recibirás un aviso de escritorio una vez al día cuando haya servicios vencidos o próximos a vencer.
      </p>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar vencimiento' : 'Nuevo vencimiento'}
        subtitle={
          editing
            ? `${editing.clienteNombre} · ${editing.tipoServicio}`
            : 'Programa un servicio para avisar al cliente a tiempo.'
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              {editing ? 'Guardar cambios' : 'Programar vencimiento'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cliente" required error={errors.clienteId} className="sm:col-span-2">
            <SearchSelect
              value={form.clienteId}
              valueLabel={form.clienteLabel}
              placeholder="Buscar por nombre, documento o teléfono…"
              load={loadClients}
              onChange={(clienteId, option) => {
                handleClientChange(clienteId, option);
                setErrors((current) => ({ ...current, clienteId: undefined }));
              }}
            />
          </Field>

          <Field label="Vehículo">
            <SearchSelect
              value={form.vehiculoId}
              valueLabel={form.vehiculoLabel}
              placeholder="Buscar por placa…"
              load={loadVehicles}
              onChange={(vehiculoId, option) =>
                setForm((current) => ({
                  ...current,
                  vehiculoId,
                  vehiculoLabel: option?.label ?? '',
                }))
              }
            />
          </Field>

          <Field label="Servicio" required error={errors.tipoServicio}>
            <Select
              value={form.tipoServicio}
              onChange={(event) => {
                setForm((current) => ({ ...current, tipoServicio: event.target.value }));
                setErrors((current) => ({ ...current, tipoServicio: undefined }));
              }}
            >
              {serviceOptions.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Detalle" error={errors.descripcion} hint="Ej. SOAT todo riesgo, renovación anual…">
            <Input
              value={form.descripcion}
              onChange={(event) => {
                setForm((current) => ({ ...current, descripcion: event.target.value }));
                setErrors((current) => ({ ...current, descripcion: undefined }));
              }}
              placeholder="Opcional"
              maxLength={200}
            />
          </Field>

          <Field label="Fecha de vencimiento" required error={errors.fechaVencimiento}>
            <Input
              type="date"
              value={form.fechaVencimiento}
              onChange={(event) => {
                setForm((current) => ({ ...current, fechaVencimiento: event.target.value }));
                setErrors((current) => ({ ...current, fechaVencimiento: undefined }));
              }}
            />
          </Field>

          <Field
            label="Avisar con anticipación"
            error={errors.diasAviso}
            hint={`Aparecerá en el aviso de escritorio desde ${form.diasAviso || 0} días antes.`}
          >
            <div className="relative">
              <Input
                type="number"
                min={0}
                max={365}
                step={1}
                inputMode="numeric"
                value={form.diasAviso}
                onChange={(event) => {
                  setForm((current) => ({ ...current, diasAviso: Number(event.target.value) }));
                  setErrors((current) => ({ ...current, diasAviso: undefined }));
                }}
                className="pr-14"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                días
              </span>
            </div>
          </Field>

          <Field
            label="Teléfono de contacto"
            error={errors.telefono}
            hint={
              currentClientPhone
                ? `Cliente: ${currentClientPhone}. Déjalo vacío para usar ese número.`
                : 'Si lo dejas vacío se usa el teléfono registrado del cliente.'
            }
          >
            <Input
              value={form.telefono}
              onChange={(event) => {
                setForm((current) => ({ ...current, telefono: event.target.value }));
                setErrors((current) => ({ ...current, telefono: undefined }));
              }}
              placeholder="Opcional"
              maxLength={30}
              inputMode="tel"
            />
          </Field>

          <Field label="Notas" error={errors.notas} className="sm:col-span-2">
            <Textarea
              value={form.notas}
              onChange={(event) => {
                setForm((current) => ({ ...current, notas: event.target.value }));
                setErrors((current) => ({ ...current, notas: undefined }));
              }}
              placeholder="Información adicional para el seguimiento…"
              maxLength={4000}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(renewing)}
        onClose={() => setRenewing(null)}
        title="Renovar servicio"
        subtitle={renewing ? `${renewing.clienteNombre} · ${renewing.tipoServicio}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenewing(null)} disabled={renewBusy}>
              Cancelar
            </Button>
            <Button variant="primary" icon="check" loading={renewBusy} onClick={submitRenew}>
              Marcar renovado
            </Button>
          </>
        }
      >
        {renewing ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
              <p>
                <span className="font-semibold text-slate-800">Vencimiento actual:</span>{' '}
                {dateLong(renewing.fechaVencimiento)}
              </p>
              <p className="mt-1">
                <span className="font-semibold text-slate-800">Cliente:</span> {renewing.clienteNombre}
                {renewing.placa ? ` · ${renewing.placa}` : ''}
              </p>
            </div>

            <label className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={renewForm.programar}
                onChange={(event) => setRenewForm((current) => ({ ...current, programar: event.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-600"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-800">Programar el próximo vencimiento</span>
                <span className="block text-xs text-slate-500">
                  Se creará una nueva alerta pendiente para el mismo cliente, vehículo y servicio.
                </span>
              </span>
            </label>

            {renewForm.programar ? (
              <Field label="Próxima fecha de vencimiento" required>
                <Input
                  type="date"
                  value={renewForm.fecha}
                  onChange={(event) => setRenewForm((current) => ({ ...current, fecha: event.target.value }))}
                />
              </Field>
            ) : null}

            <Field label="Notas del próximo vencimiento">
              <Textarea
                value={renewForm.notas}
                onChange={(event) => setRenewForm((current) => ({ ...current, notas: event.target.value }))}
                placeholder="Opcional…"
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      <ReasonDialog
        open={Boolean(dismissing)}
        title="Descartar alerta"
        subtitle={
          dismissing
            ? `${dismissing.clienteNombre} · ${dismissing.tipoServicio}. Dejará de aparecer en las alertas activas.`
            : undefined
        }
        confirmLabel="Descartar alerta"
        busy={actionBusy}
        maxLength={300}
        onClose={() => setDismissing(null)}
        onConfirm={submitDismiss}
      />

      <ReminderDialog vencimiento={reminder} onClose={() => setReminder(null)} onChanged={refreshAll} />
    </div>
  );
}
