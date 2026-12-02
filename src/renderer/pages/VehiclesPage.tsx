import { useEffect, useState } from 'react';

import type { Paged, Vehiculo, VehicleInput } from '../../shared/types';
import {
  ANIO_MAX,
  ANIO_MIN,
  isValidPlate,
  isValidVin,
  isValidYear,
  normalizePlate,
  normalizeVin,
} from '../../shared/validation';
import { Icon } from '../components/Icon';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  TableSkeleton,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { number } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

const EMPTY_VEHICLE: VehicleInput = {
  placa: '',
  marca: null,
  linea: null,
  modelo: null,
  anio: null,
  vin: null,
  clase: null,
  servicio: null,
  observaciones: null,
};

export function VehiclesPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data, loading, error, reload } = useAsync<Paged<Vehiculo>>(
    () => api.vehicles.list({ search: debounced || undefined, page, pageSize: 20 }),
    [debounced, page],
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehiculo | null>(null);
  const [form, setForm] = useState<VehicleInput>(EMPTY_VEHICLE);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debounced]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_VEHICLE);
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (vehicle: Vehiculo) => {
    setEditing(vehicle);
    setForm({
      placa: vehicle.placa,
      marca: vehicle.marca,
      linea: vehicle.linea,
      modelo: vehicle.modelo,
      anio: vehicle.anio,
      vin: vehicle.vin,
      clase: vehicle.clase,
      servicio: vehicle.servicio,
      observaciones: vehicle.observaciones,
    });
    setErrors({});
    setModalOpen(true);
  };

  const update = (field: keyof VehicleInput, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const save = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    if (!form.placa.trim()) {
      nextErrors.placa = 'La placa es obligatoria.';
    } else if (!isValidPlate(form.placa)) {
      nextErrors.placa = 'Usa entre 5 y 8 caracteres alfanuméricos.';
    }
    if (form.anio !== null && !isValidYear(form.anio)) {
      nextErrors.anio = `El año debe estar entre ${ANIO_MIN} y ${ANIO_MAX}.`;
    }
    if ((form.marca ?? '').length > 80) nextErrors.marca = 'La marca no puede superar 80 caracteres.';
    if ((form.linea ?? '').length > 100) nextErrors.linea = 'La línea no puede superar 100 caracteres.';
    if ((form.modelo ?? '').length > 20) nextErrors.modelo = 'El modelo no puede superar 20 caracteres.';
    if (form.vin && !isValidVin(form.vin)) {
      nextErrors.vin = 'Usa entre 6 y 17 caracteres alfanuméricos, sin I, O ni Q.';
    }
    if ((form.clase ?? '').length > 60) nextErrors.clase = 'La clase no puede superar 60 caracteres.';
    if ((form.servicio ?? '').length > 60) nextErrors.servicio = 'El servicio no puede superar 60 caracteres.';
    if ((form.observaciones ?? '').length > 4000) {
      nextErrors.observaciones = 'Las observaciones no pueden superar 4000 caracteres.';
    }
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const input: VehicleInput = {
      ...form,
      placa: normalizePlate(form.placa),
      marca: form.marca?.trim() || null,
      linea: form.linea?.trim() || null,
      modelo: form.modelo?.trim() || null,
      vin: form.vin ? normalizeVin(form.vin) : null,
      clase: form.clase?.trim() || null,
      servicio: form.servicio?.trim() || null,
      observaciones: form.observaciones?.trim() || null,
    };

    setSaving(true);
    try {
      if (editing) {
        await api.vehicles.update(editing.id, input);
        toast.success('Vehículo actualizado');
      } else {
        await api.vehicles.create(input);
        toast.success('Vehículo creado');
      }
      setModalOpen(false);
      reload();
    } catch (saveError) {
      toast.error('No se pudo guardar el vehículo', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehículos"
        subtitle="Vehículos vinculados a las operaciones."
        actions={
          <Button variant="primary" icon="plus" onClick={openNew}>
            Nuevo vehículo
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="relative max-w-md">
          <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por placa, marca, línea o VIN…"
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 text-xs text-slate-500">
          {data ? (
            <span>
              <strong className="text-slate-800">{number(data.total)}</strong> vehículos registrados
            </span>
          ) : (
            'Cargando…'
          )}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <TableSkeleton rows={7} columns={5} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="car"
            title="No hay vehículos"
            detail="Crea un vehículo o impórtalo desde el archivo de Excel."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                Nuevo vehículo
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Placa</th>
                  <th className="th">Marca / Línea</th>
                  <th className="th">Año</th>
                  <th className="th">Clase</th>
                  <th className="th text-right">Operaciones</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((vehicle) => (
                  <tr key={vehicle.id} className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80">
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Icon name="car" size={15} />
                        </div>
                        <span className="font-mono text-sm font-bold uppercase text-slate-900">{vehicle.placa}</span>
                      </div>
                    </td>
                    <td className="td text-xs text-slate-600">
                      {[vehicle.marca, vehicle.linea].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="td text-xs text-slate-600">{vehicle.anio ?? '—'}</td>
                    <td className="td text-xs text-slate-600">{vehicle.clase ?? '—'}</td>
                    <td className="td text-right">
                      <span className="inline-flex min-w-6 justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {vehicle.operaciones}
                      </span>
                    </td>
                    <td className="td text-right">
                      <Button variant="ghost" size="sm" icon="edit" onClick={() => openEdit(vehicle)}>
                        Editar
                      </Button>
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
        title={editing ? 'Editar vehículo' : 'Nuevo vehículo'}
        subtitle={editing ? editing.placa : 'La placa es obligatoria.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              {editing ? 'Guardar cambios' : 'Crear vehículo'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Placa"
            required
            error={errors.placa}
            hint="Ej. ABC123. Se guarda sin espacios ni guiones."
          >
            <Input
              value={form.placa}
              onChange={(event) => update('placa', event.target.value.toUpperCase())}
              className="font-mono uppercase"
              autoFocus
              maxLength={8}
            />
          </Field>
          <Field label="Año" error={errors.anio}>
            <Input
              type="number"
              min={ANIO_MIN}
              max={ANIO_MAX}
              value={form.anio ?? ''}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  anio: event.target.value ? Number(event.target.value) : null,
                }));
                setErrors((current) => ({ ...current, anio: undefined }));
              }}
            />
          </Field>
          <Field label="Marca" error={errors.marca}>
            <Input
              value={form.marca ?? ''}
              onChange={(event) => update('marca', event.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Línea" error={errors.linea}>
            <Input
              value={form.linea ?? ''}
              onChange={(event) => update('linea', event.target.value)}
              maxLength={100}
            />
          </Field>
          <Field label="Modelo" error={errors.modelo}>
            <Input
              value={form.modelo ?? ''}
              onChange={(event) => update('modelo', event.target.value)}
              maxLength={20}
            />
          </Field>
          <Field label="VIN" error={errors.vin} hint="6 a 17 caracteres. Opcional.">
            <Input
              value={form.vin ?? ''}
              onChange={(event) => update('vin', event.target.value.toUpperCase())}
              maxLength={17}
              className="font-mono uppercase"
            />
          </Field>
          <Field label="Clase" error={errors.clase}>
            <Input
              value={form.clase ?? ''}
              onChange={(event) => update('clase', event.target.value)}
              maxLength={60}
            />
          </Field>
          <Field label="Servicio" error={errors.servicio}>
            <Input
              value={form.servicio ?? ''}
              onChange={(event) => update('servicio', event.target.value)}
              maxLength={60}
            />
          </Field>
          <Field label="Observaciones" error={errors.observaciones} className="sm:col-span-2">
            <Textarea
              value={form.observaciones ?? ''}
              onChange={(event) => update('observaciones', event.target.value)}
              maxLength={4000}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
