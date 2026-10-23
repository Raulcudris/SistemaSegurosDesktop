import { useEffect, useState } from 'react';

import type { Cliente, ClientInput, Paged } from '../../shared/types';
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
  Select,
  TableSkeleton,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { initials, number } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

const EMPTY_CLIENT: ClientInput = {
  nombre: '',
  documento: null,
  tipoDocumento: null,
  correo: null,
  telefono: null,
  direccion: null,
  ciudad: null,
  observaciones: null,
};

export function ClientsPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data, loading, error, reload } = useAsync<Paged<Cliente>>(
    () => api.clients.list({ search: debounced || undefined, page, pageSize: 20 }),
    [debounced, page],
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Cliente | null>(null);
  const [form, setForm] = useState<ClientInput>(EMPTY_CLIENT);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debounced]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_CLIENT);
    setModalOpen(true);
  };

  const openEdit = (client: Cliente) => {
    setEditing(client);
    setForm({
      nombre: client.nombre,
      documento: client.documento,
      tipoDocumento: client.tipoDocumento,
      correo: client.correo,
      telefono: client.telefono,
      direccion: client.direccion,
      ciudad: client.ciudad,
      observaciones: client.observaciones,
    });
    setModalOpen(true);
  };

  const update = (field: keyof ClientInput, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const save = async () => {
    if (!form.nombre.trim()) {
      toast.error('El nombre es obligatorio');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.clients.update(editing.id, form);
        toast.success('Cliente actualizado');
      } else {
        await api.clients.create(form);
        toast.success('Cliente creado');
      }
      setModalOpen(false);
      reload();
    } catch (saveError) {
      toast.error('No se pudo guardar el cliente', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Clientes"
        subtitle="Directorio de clientes y vendedores."
        actions={
          <Button variant="primary" icon="plus" onClick={openNew}>
            Nuevo cliente
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="relative max-w-md">
          <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre, documento, correo o teléfono…"
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 text-xs text-slate-500">
          {data ? (
            <span>
              <strong className="text-slate-800">{number(data.total)}</strong> clientes registrados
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
            icon="users"
            title="No hay clientes"
            detail="Crea un cliente o impórtalo desde el archivo de Excel."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                Nuevo cliente
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Cliente</th>
                  <th className="th">Documento</th>
                  <th className="th">Teléfono</th>
                  <th className="th">Ciudad</th>
                  <th className="th text-right">Operaciones</th>
                  <th className="th text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((client) => (
                  <tr key={client.id} className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80">
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">
                          {initials(client.nombre)}
                        </div>
                        <div className="min-w-0">
                          <p className="max-w-[260px] truncate font-semibold text-slate-900">{client.nombre}</p>
                          {client.correo ? <p className="truncate text-[11px] text-slate-500">{client.correo}</p> : null}
                        </div>
                      </div>
                    </td>
                    <td className="td text-xs text-slate-600">
                      {client.documento ? `${client.tipoDocumento ?? 'CC'} ${client.documento}` : '—'}
                    </td>
                    <td className="td text-xs text-slate-600">{client.telefono ?? '—'}</td>
                    <td className="td text-xs text-slate-600">{client.ciudad ?? '—'}</td>
                    <td className="td text-right">
                      <span className="inline-flex min-w-6 justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {client.operaciones}
                      </span>
                    </td>
                    <td className="td text-right">
                      <Button variant="ghost" size="sm" icon="edit" onClick={() => openEdit(client)}>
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
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        subtitle={editing ? editing.nombre : 'Los campos con * son obligatorios.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              {editing ? 'Guardar cambios' : 'Crear cliente'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" required className="sm:col-span-2">
            <Input value={form.nombre} onChange={(event) => update('nombre', event.target.value)} autoFocus />
          </Field>
          <Field label="Tipo de documento">
            <Select
              value={form.tipoDocumento ?? ''}
              onChange={(event) => update('tipoDocumento', event.target.value)}
            >
              <option value="">Sin especificar</option>
              <option value="CC">Cédula de ciudadanía</option>
              <option value="NIT">NIT</option>
              <option value="CE">Cédula de extranjería</option>
              <option value="PASAPORTE">Pasaporte</option>
              <option value="TI">Tarjeta de identidad</option>
            </Select>
          </Field>
          <Field label="Documento">
            <Input value={form.documento ?? ''} onChange={(event) => update('documento', event.target.value)} />
          </Field>
          <Field label="Teléfono">
            <Input value={form.telefono ?? ''} onChange={(event) => update('telefono', event.target.value)} />
          </Field>
          <Field label="Correo">
            <Input type="email" value={form.correo ?? ''} onChange={(event) => update('correo', event.target.value)} />
          </Field>
          <Field label="Ciudad">
            <Input value={form.ciudad ?? ''} onChange={(event) => update('ciudad', event.target.value)} />
          </Field>
          <Field label="Dirección">
            <Input value={form.direccion ?? ''} onChange={(event) => update('direccion', event.target.value)} />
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
