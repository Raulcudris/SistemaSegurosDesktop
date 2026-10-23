import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import type { Catalogos, EstadoOperacion, OperacionDetalle } from '../../shared/types';
import { Icon } from '../components/Icon';
import { SearchSelect, type SelectOption } from '../components/SearchSelect';
import {
  Button,
  Card,
  CardHeader,
  ErrorState,
  Field,
  InfoNote,
  Input,
  PageHeader,
  Select,
  Spinner,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { cn, todayISO } from '../lib/format';
import { useAsync } from '../lib/hooks';

interface FormState {
  fecha: string;
  clienteId: number | null;
  clienteLabel: string;
  vehiculoId: number | null;
  vehiculoLabel: string;
  organismoId: number | null;
  organismoLabel: string;
  recibo: string;
  estado: EstadoOperacion;
  observaciones: string;
  tramites: number[];
  compradorNombre: string;
  compradorDocumento: string;
  compradorTelefono: string;
}

const EMPTY_FORM: FormState = {
  fecha: todayISO(),
  clienteId: null,
  clienteLabel: '',
  vehiculoId: null,
  vehiculoLabel: '',
  organismoId: null,
  organismoLabel: '',
  recibo: '',
  estado: 'PENDIENTE',
  observaciones: '',
  tramites: [],
  compradorNombre: '',
  compradorDocumento: '',
  compradorTelefono: '',
};

export function OperationFormPage() {
  const { id } = useParams();
  const editingId = id ? Number(id) : null;
  const navigate = useNavigate();
  const toast = useToast();

  const { data, loading, error, reload } = useAsync<{ catalogs: Catalogos; operation: OperacionDetalle | null }>(
    async () => {
      const catalogs = await api.catalogs.all();
      const operation = editingId ? await api.operations.get(editingId) : null;
      return { catalogs, operation };
    },
    [editingId],
  );

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const initialized = useRef<string>('');

  useEffect(() => {
    if (!data) return;
    const key = editingId ? `edit-${editingId}` : 'new';
    if (initialized.current === key) return;
    initialized.current = key;

    const { operation } = data;
    if (!operation) {
      setForm({ ...EMPTY_FORM, fecha: todayISO() });
      return;
    }

    setForm({
      fecha: operation.fecha,
      clienteId: operation.clienteId,
      clienteLabel: operation.clienteNombre ?? '',
      vehiculoId: operation.vehiculoId,
      vehiculoLabel: operation.placa ?? '',
      organismoId: operation.organismoId,
      organismoLabel: operation.organismoNombre ?? '',
      recibo: operation.recibo ?? '',
      estado: operation.estado,
      observaciones: operation.observaciones ?? '',
      tramites: operation.tramitesLista.map((tramite) => tramite.tipoTramiteId),
      compradorNombre: operation.comprador?.nombre ?? '',
      compradorDocumento: operation.comprador?.documento ?? '',
      compradorTelefono: operation.comprador?.telefono ?? '',
    });
  }, [data, editingId]);

  const loadClients = useCallback(async (term: string): Promise<SelectOption[]> => {
    const result = await api.clients.list({ search: term, pageSize: 20 });
    return result.items.map((client) => ({
      id: client.id,
      label: client.nombre,
      sub: [client.documento ? `CC ${client.documento}` : null, client.ciudad, client.telefono]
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

  const loadOrganisms = useCallback(
    async (term: string): Promise<SelectOption[]> => {
      const normalized = term.trim().toLowerCase();
      const items = data?.catalogs.organismos ?? [];
      return items
        .filter((organism) => !normalized || organism.nombre.toLowerCase().includes(normalized))
        .slice(0, 30)
        .map((organism) => ({ id: organism.id, label: organism.nombre }));
    },
    [data],
  );

  const createClient = async (nombre: string): Promise<SelectOption> => {
    try {
      const client = await api.clients.create({
        nombre,
        documento: null,
        tipoDocumento: null,
        correo: null,
        telefono: null,
        direccion: null,
        ciudad: null,
        observaciones: null,
      });
      toast.success('Cliente creado', client.nombre);
      return { id: client.id, label: client.nombre };
    } catch (createError) {
      toast.error('No se pudo crear el cliente', createError instanceof Error ? createError.message : undefined);
      throw createError;
    }
  };

  const createVehicle = async (placa: string): Promise<SelectOption> => {
    try {
      const vehicle = await api.vehicles.create({
        placa,
        marca: null,
        linea: null,
        modelo: null,
        anio: null,
        vin: null,
        clase: null,
        servicio: null,
        observaciones: null,
      });
      toast.success('Vehículo creado', vehicle.placa);
      return { id: vehicle.id, label: vehicle.placa };
    } catch (createError) {
      toast.error('No se pudo crear el vehículo', createError instanceof Error ? createError.message : undefined);
      throw createError;
    }
  };

  const createOrganism = async (nombre: string): Promise<SelectOption> => {
    try {
      const organism = await api.catalogs.ensureOrganism(nombre);
      toast.success('Organismo creado', organism.nombre);
      return { id: organism.id, label: organism.nombre };
    } catch (createError) {
      toast.error('No se pudo crear el organismo', createError instanceof Error ? createError.message : undefined);
      throw createError;
    }
  };

  const toggleTramite = (tramiteId: number) => {
    setForm((current) => ({
      ...current,
      tramites: current.tramites.includes(tramiteId)
        ? current.tramites.filter((value) => value !== tramiteId)
        : [...current.tramites, tramiteId],
    }));
  };

  const submit = async () => {
    if (!form.fecha) {
      toast.error('La fecha es obligatoria');
      return;
    }

    setSaving(true);
    try {
      const input = {
        fecha: form.fecha,
        clienteId: form.clienteId,
        vehiculoId: form.vehiculoId,
        organismoId: form.organismoId,
        recibo: form.recibo || null,
        estado: form.estado,
        observaciones: form.observaciones || null,
        tramites: form.tramites,
        comprador:
          form.compradorNombre || form.compradorDocumento || form.compradorTelefono
            ? {
                nombre: form.compradorNombre || null,
                documento: form.compradorDocumento || null,
                telefono: form.compradorTelefono || null,
              }
            : null,
      };

      if (editingId) {
        await api.operations.update(editingId, input);
        toast.success('Operación actualizada');
        navigate(`/operaciones/${editingId}`);
      } else {
        const created = await api.operations.create(input);
        toast.success('Operación creada', created.numero);
        navigate(`/operaciones/${created.id}`);
      }
    } catch (saveError) {
      toast.error('No se pudo guardar la operación', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex h-[50vh] items-center justify-center gap-2 text-sm text-slate-400">
        <Spinner size={18} /> Cargando…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title={editingId ? 'Editar operación' : 'Nueva operación'} />
        <ErrorState message={error ?? 'No se pudo cargar la información.'} onRetry={reload} />
      </div>
    );
  }

  const estados = data.catalogs.estados.filter((estado) => estado !== 'ANULADO');

  return (
    <div className="space-y-5">
      <PageHeader
        title={editingId ? 'Editar operación' : 'Nueva operación'}
        subtitle={editingId ? 'Los cambios quedan registrados de inmediato.' : 'Completa los datos del trámite.'}
        back={
          <Button
            variant="ghost"
            size="sm"
            icon="arrow-left"
            onClick={() => navigate(editingId ? `/operaciones/${editingId}` : '/operaciones')}
          >
            Volver
          </Button>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" icon="check" loading={saving} onClick={submit}>
              {editingId ? 'Guardar cambios' : 'Crear operación'}
            </Button>
          </>
        }
      />

      {data.operation?.anulada ? (
        <InfoNote tone="danger" title="Esta operación está anulada">
          No se puede editar mientras permanezca anulada.
        </InfoNote>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Datos generales" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Fecha" required>
                <Input
                  type="date"
                  value={form.fecha}
                  onChange={(event) => setForm((current) => ({ ...current, fecha: event.target.value }))}
                />
              </Field>

              <Field label="Estado">
                <Select
                  value={form.estado}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, estado: event.target.value as EstadoOperacion }))
                  }
                >
                  {estados.map((estado) => (
                    <option key={estado} value={estado}>
                      {estado.replace('_', ' ')}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Cliente / vendedor" className="sm:col-span-2">
                <SearchSelect
                  value={form.clienteId}
                  valueLabel={form.clienteLabel}
                  placeholder="Buscar por nombre, documento o teléfono…"
                  load={loadClients}
                  onCreate={createClient}
                  createLabel={(term) => `Crear cliente «${term}»`}
                  onChange={(clienteId, option) =>
                    setForm((current) => ({
                      ...current,
                      clienteId,
                      clienteLabel: option?.label ?? '',
                    }))
                  }
                />
              </Field>

              <Field label="Vehículo (placa)">
                <SearchSelect
                  value={form.vehiculoId}
                  valueLabel={form.vehiculoLabel}
                  placeholder="Buscar o crear por placa…"
                  load={loadVehicles}
                  onCreate={createVehicle}
                  createLabel={(term) => `Crear vehículo «${term.toUpperCase()}»`}
                  onChange={(vehiculoId, option) =>
                    setForm((current) => ({
                      ...current,
                      vehiculoId,
                      vehiculoLabel: option?.label ?? '',
                    }))
                  }
                />
              </Field>

              <Field label="Organismo de tránsito">
                <SearchSelect
                  value={form.organismoId}
                  valueLabel={form.organismoLabel}
                  placeholder="Buscar o crear organismo…"
                  load={loadOrganisms}
                  onCreate={createOrganism}
                  createLabel={(term) => `Crear organismo «${term}»`}
                  onChange={(organismoId, option) =>
                    setForm((current) => ({
                      ...current,
                      organismoId,
                      organismoLabel: option?.label ?? '',
                    }))
                  }
                />
              </Field>

              <Field label="Recibo" hint="Número de recibo. Si el archivo histórico trae un medio de pago, se conserva igual.">
                <Input
                  value={form.recibo}
                  onChange={(event) => setForm((current) => ({ ...current, recibo: event.target.value }))}
                  placeholder="Ej. 1024"
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Comprador" subtitle="Datos opcionales del comprador del vehículo" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <Field label="Nombre">
                <Input
                  value={form.compradorNombre}
                  onChange={(event) => setForm((current) => ({ ...current, compradorNombre: event.target.value }))}
                />
              </Field>
              <Field label="Documento">
                <Input
                  value={form.compradorDocumento}
                  onChange={(event) => setForm((current) => ({ ...current, compradorDocumento: event.target.value }))}
                />
              </Field>
              <Field label="Teléfono">
                <Input
                  value={form.compradorTelefono}
                  onChange={(event) => setForm((current) => ({ ...current, compradorTelefono: event.target.value }))}
                />
              </Field>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Trámites" subtitle={`${form.tramites.length} seleccionados`} />
            <div className="grid max-h-[360px] gap-1 overflow-y-auto p-3">
              {data.catalogs.tiposTramite.map((tramite) => {
                const checked = form.tramites.includes(tramite.id);
                return (
                  <label
                    key={tramite.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition',
                      checked ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTramite(tramite.id)}
                      className="h-4 w-4 rounded border-slate-300 accent-brand-600"
                    />
                    <span className="font-medium">{tramite.nombre}</span>
                    {checked ? <Icon name="check" size={13} className="ml-auto text-brand-600" /> : null}
                  </label>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader title="Observaciones" />
            <div className="p-4">
              <Textarea
                value={form.observaciones}
                onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))}
                placeholder="Notas internas de la operación…"
                className="min-h-[140px]"
              />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
