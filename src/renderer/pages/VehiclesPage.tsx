import { useEffect, useState } from 'react';

import type { Paged, Vehiculo, VehicleInput } from '../../shared/types';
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debounced]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_VEHICLE);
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
    setModalOpen(true);
  };

  const update = (field: keyof VehicleInput, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const save = async () => {
    if (!form.placa.trim()) {
      toast.error('La placa es obligatoria');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.vehicles.update(editing.id, form);
        toast.success('Vehículo actualizado');
      } else {
        await api.vehicles.create(form);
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
          <Field label="Placa" required>
            <Input
              value={form.placa}
              onChange={(event) => update('placa', event.target.value.toUpperCase())}
              className="font-mono uppercase"
              autoFocus
              maxLength={10}
            />
          </Field>
          <Field label="Año">
            <Input
              type="number"
              min={1950}
              max={2100}
              value={form.anio ?? ''}
              onChange={(event) =>
                setForm((current) => ({ ...current, anio: event.target.value ? Number(event.target.value) : null }))
              }
            />
          </Field>
          <Field label="Marca">
            <Input value={form.marca ?? ''} onChange={(event) => update('marca', event.target.value)} />
          </Field>
          <Field label="Línea">
            <Input value={form.linea ?? ''} onChange={(event) => update('linea', event.target.value)} />
          </Field>
          <Field label="Modelo">
            <Input value={form.modelo ?? ''} onChange={(event) => update('modelo', event.target.value)} />
          </Field>
          <Field label="VIN">
            <Input value={form.vin ?? ''} onChange={(event) => update('vin', event.target.value)} />
          </Field>
          <Field label="Clase">
            <Input value={form.clase ?? ''} onChange={(event) => update('clase', event.target.value)} />
          </Field>
          <Field label="Servicio">
            <Input value={form.servicio ?? ''} onChange={(event) => update('servicio', event.target.value)} />
          </Field>
          <Field label="Observaciones" className="sm:col-span-2">
            <Textarea
              value={form.observaciones ?? ''}
              onChange={(event) => update('observaciones', event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
