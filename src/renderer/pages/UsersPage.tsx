import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type {
  CreateUserInput,
  Paged,
  UpdateUserInput,
  UsuarioListItem,
  UsuarioRol,
} from '../../shared/types';
import { MAX_PASSWORD } from '../../shared/validation';
import { Icon } from '../components/Icon';
import { PasswordInput, passwordChecks } from '../components/PasswordInput';
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  InfoNote,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  TableSkeleton,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { cn, dateTimeShort, initials, number } from '../lib/format';
import { useAsync, useDebounced } from '../lib/hooks';

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,59}$/;

interface UserFormState {
  nombre: string;
  usuario: string;
  rol: UsuarioRol;
  activo: boolean;
  password: string;
  confirmar: string;
}

const EMPTY_FORM: UserFormState = {
  nombre: '',
  usuario: '',
  rol: 'OPERADOR',
  activo: true,
  password: '',
  confirmar: '',
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/^[._-]+/, '')
    .replace(/[._-]+$/, '')
    .slice(0, 60);
}

function validatePassword(password: string, confirmar: string) {
  const checks = passwordChecks(password);
  const errors: { password?: string; confirmar?: string } = {};

  if (!checks.length || !checks.letter || !checks.number) {
    errors.password = 'Usa al menos 8 caracteres, una letra y un número.';
  } else if (password.length > MAX_PASSWORD) {
    errors.password = `La contraseña no puede superar ${MAX_PASSWORD} caracteres.`;
  }
  if (password !== confirmar) {
    errors.confirmar = 'Las contraseñas no coinciden.';
  }

  return errors;
}

export function UsersPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const isAdmin = user?.rol === 'ADMIN';

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search, 350);

  const { data, loading, error, reload } = useAsync<Paged<UsuarioListItem>>(
    () =>
      isAdmin
        ? api.users.list({ search: debounced || undefined, page, pageSize: 20 })
        : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 20 }),
    [debounced, page, isAdmin],
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UsuarioListItem | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState<UsuarioListItem | null>(null);
  const [resetForm, setResetForm] = useState({ nueva: '', confirmar: '' });
  const [resetErrors, setResetErrors] = useState<Record<string, string | undefined>>({});
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debounced]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setUsernameTouched(false);
    setFormOpen(true);
  };

  const openEdit = (target: UsuarioListItem) => {
    setEditing(target);
    setForm({
      nombre: target.nombre,
      usuario: target.usuario,
      rol: target.rol,
      activo: target.activo,
      password: '',
      confirmar: '',
    });
    setErrors({});
    setUsernameTouched(true);
    setFormOpen(true);
  };

  const updateForm = <K extends keyof UserFormState>(field: K, value: UserFormState[K]) => {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === 'nombre' && !editing && !usernameTouched) {
        next.usuario = slugify(String(value));
      }
      return next;
    });
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const save = async () => {
    const nextErrors: Record<string, string | undefined> = {};

    if (form.nombre.trim().length < 2) {
      nextErrors.nombre = 'Escribe el nombre completo (mínimo 2 caracteres).';
    } else if (form.nombre.trim().length > 200) {
      nextErrors.nombre = 'El nombre no puede superar 200 caracteres.';
    }
    if (!USERNAME_PATTERN.test(form.usuario.trim())) {
      nextErrors.usuario = 'Entre 3 y 60 caracteres: letras sin tildes, números, punto, guion o guion bajo.';
    }

    if (!editing) {
      Object.assign(nextErrors, validatePassword(form.password, form.confirmar));
    }

    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);
    try {
      const input: UpdateUserInput = {
        nombre: form.nombre.trim(),
        usuario: form.usuario.trim().toLowerCase(),
        rol: form.rol,
        activo: form.activo,
      };

      if (editing) {
        await api.users.update(editing.id, input);
        if (editing.id === user?.id) await refresh();
        toast.success('Usuario actualizado', `@${input.usuario}`);
      } else {
        const createInput: CreateUserInput = { ...input, password: form.password };
        await api.users.create(createInput);
        toast.success('Usuario creado', `@${input.usuario} ya puede ingresar a la plataforma.`);
      }

      setFormOpen(false);
      reload();
    } catch (saveError) {
      toast.error(
        editing ? 'No se pudo actualizar el usuario' : 'No se pudo crear el usuario',
        saveError instanceof Error ? saveError.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  const openReset = (target: UsuarioListItem) => {
    setResetTarget(target);
    setResetForm({ nueva: '', confirmar: '' });
    setResetErrors({});
  };

  const submitReset = async () => {
    if (!resetTarget) return;

    const nextErrors: Record<string, string | undefined> = {
      ...validatePassword(resetForm.nueva, resetForm.confirmar),
    };
    setResetErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setResetting(true);
    try {
      await api.users.resetPassword(resetTarget.id, { nueva: resetForm.nueva });
      toast.success('Contraseña restablecida', `@${resetTarget.usuario} puede ingresar con la nueva clave.`);
      setResetTarget(null);
    } catch (resetError) {
      toast.error(
        'No se pudo restablecer la contraseña',
        resetError instanceof Error ? resetError.message : undefined,
      );
    } finally {
      setResetting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Usuarios" subtitle="Administración de cuentas de acceso." />
        <Card>
          <EmptyState
            icon="lock"
            title="Acceso restringido"
            detail="Solo un administrador puede crear y administrar las cuentas de ingreso a la plataforma."
            action={
              <Button variant="secondary" icon="dashboard" onClick={() => navigate('/')}>
                Volver al tablero
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Usuarios"
        subtitle="Crea cuentas de acceso, cambia nombres, roles y contraseñas."
        actions={
          <Button variant="primary" icon="plus" onClick={openNew}>
            Nuevo usuario
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-md">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre o usuario…"
              className="pl-9"
              spellCheck={false}
            />
          </div>
          {search ? (
            <Button variant="ghost" size="sm" icon="close" onClick={() => setSearch('')}>
              Limpiar
            </Button>
          ) : null}
        </div>
      </Card>

      <Card className="mb-4 p-4">
        <InfoNote tone="info" title="Permisos de las cuentas">
          Los usuarios <strong>Operador</strong> pueden usar la plataforma pero no administrar cuentas.
          Los <strong>Administrador</strong> pueden crear usuarios, asignar roles y restablecer contraseñas.
          Siempre debe quedar al menos un administrador activo.
        </InfoNote>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 text-xs text-slate-500">
          {data ? (
            <span>
              <strong className="text-slate-800">{number(data.total)}</strong>{' '}
              {data.total === 1 ? 'cuenta registrada' : 'cuentas registradas'}
            </span>
          ) : (
            'Cargando…'
          )}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <TableSkeleton rows={5} columns={6} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon="users"
            title={search ? 'Sin resultados' : 'Aún no hay usuarios'}
            detail={
              search
                ? 'No encontramos cuentas con ese nombre o usuario.'
                : 'Crea la primera cuenta para que tu equipo pueda ingresar.'
            }
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openNew}>
                Nuevo usuario
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="th">Usuario</th>
                  <th className="th">Rol</th>
                  <th className="th">Estado</th>
                  <th className="th">Último acceso</th>
                  <th className="th">Creado</th>
                  <th className="th text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80"
                  >
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                            item.rol === 'ADMIN'
                              ? 'bg-violet-50 text-violet-700'
                              : 'bg-brand-50 text-brand-700',
                          )}
                        >
                          {initials(item.nombre)}
                        </div>
                        <div className="min-w-0">
                          <p className="max-w-[240px] truncate font-semibold text-slate-900">
                            {item.nombre}
                            {item.id === user?.id ? (
                              <span className="ml-1.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                                Tú
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">@{item.usuario}</p>
                        </div>
                      </div>
                    </td>
                    <td className="td">
                      <span
                        className={cn(
                          'badge',
                          item.rol === 'ADMIN'
                            ? 'bg-violet-50 text-violet-700'
                            : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        {item.rol === 'ADMIN' ? 'Administrador' : 'Operador'}
                      </span>
                    </td>
                    <td className="td">
                      <span
                        className={cn(
                          'badge',
                          item.activo ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
                        )}
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            item.activo ? 'bg-emerald-500' : 'bg-rose-500',
                          )}
                        />
                        {item.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="td text-xs text-slate-600">{dateTimeShort(item.ultimoAcceso)}</td>
                    <td className="td text-xs text-slate-600">{dateTimeShort(item.createdAt)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" icon="edit" onClick={() => openEdit(item)}>
                          Editar
                        </Button>
                        <Button variant="ghost" size="sm" icon="lock" onClick={() => openReset(item)}>
                          Contraseña
                        </Button>
                      </div>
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
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        title={editing ? 'Editar usuario' : 'Nuevo usuario'}
        subtitle={
          editing
            ? `Cuenta de @${editing.usuario}`
            : 'Crea la cuenta con la que una persona ingresará a la plataforma.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="user-form" variant="primary" loading={saving}>
              {editing ? 'Guardar cambios' : 'Crear usuario'}
            </Button>
          </>
        }
      >
        <form
          id="user-form"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Nombre completo" required error={errors.nombre} className="sm:col-span-2">
            <Input
              value={form.nombre}
              onChange={(event) => updateForm('nombre', event.target.value)}
              placeholder="Ej. María Fernanda López"
              autoComplete="off"
              autoFocus
              maxLength={200}
            />
          </Field>

          <Field
            label="Usuario de acceso"
            required
            error={errors.usuario}
            hint="Letras sin tildes, números, punto, guion o guion bajo."
          >
            <Input
              value={form.usuario}
              onChange={(event) => {
                setUsernameTouched(true);
                updateForm('usuario', event.target.value.toLowerCase());
              }}
              placeholder="Ej. maria.lopez"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={60}
            />
          </Field>

          <Field label="Rol" required hint="El administrador puede gestionar cuentas.">
            <Select
              value={form.rol}
              onChange={(event) => updateForm('rol', event.target.value as UsuarioRol)}
            >
              <option value="OPERADOR">Operador</option>
              <option value="ADMIN">Administrador</option>
            </Select>
          </Field>

          <Checkbox
            className="sm:col-span-2"
            checked={form.activo}
            onChange={(checked) => updateForm('activo', checked)}
            disabled={editing?.id === user?.id}
            label="Permitir el ingreso a la plataforma"
            description={
              editing?.id === user?.id
                ? 'No puedes desactivar tu propia cuenta.'
                : 'Si lo desactivas, la cuenta quedará creada pero no podrá iniciar sesión.'
            }
          />

          {!editing ? (
            <>
              <Field
                label="Contraseña"
                required
                error={errors.password}
                hint="Mínimo 8 caracteres, una letra y un número."
                className="sm:col-span-2"
              >
                <PasswordInput
                  value={form.password}
                  onChange={(value) => updateForm('password', value)}
                  placeholder="Crea una contraseña segura"
                  autoComplete="new-password"
                  showStrength
                  maxLength={MAX_PASSWORD}
                />
              </Field>

              <Field
                label="Confirmar contraseña"
                required
                error={errors.confirmar}
                className="sm:col-span-2"
              >
                <PasswordInput
                  value={form.confirmar}
                  onChange={(value) => updateForm('confirmar', value)}
                  placeholder="Repite la contraseña"
                  autoComplete="new-password"
                  maxLength={MAX_PASSWORD}
                />
              </Field>
            </>
          ) : (
            <div className="sm:col-span-2">
              <InfoNote tone="warning" title="Cambio de contraseña">
                Por seguridad, la contraseña no se muestra ni se edita aquí. Usa la acción{' '}
                <strong>Contraseña</strong> en la lista para asignar una nueva.
              </InfoNote>
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        onClose={() => {
          if (!resetting) setResetTarget(null);
        }}
        title="Restablecer contraseña"
        subtitle={
          resetTarget
            ? `Asigna una nueva contraseña para ${resetTarget.nombre} (@${resetTarget.usuario}).`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetTarget(null)} disabled={resetting}>
              Cancelar
            </Button>
            <Button type="submit" form="reset-password-form" variant="primary" loading={resetting}>
              Restablecer
            </Button>
          </>
        }
      >
        <form
          id="reset-password-form"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submitReset();
          }}
        >
          <Field
            label="Nueva contraseña"
            required
            error={resetErrors.password}
            hint="Mínimo 8 caracteres, una letra y un número."
          >
            <PasswordInput
              value={resetForm.nueva}
              onChange={(value) => {
                setResetForm((current) => ({ ...current, nueva: value }));
                setResetErrors((current) => ({ ...current, password: undefined }));
              }}
              placeholder="Nueva contraseña"
              autoComplete="new-password"
              showStrength
              autoFocus
              maxLength={MAX_PASSWORD}
            />
          </Field>
          <Field label="Confirmar contraseña" required error={resetErrors.confirmar}>
            <PasswordInput
              value={resetForm.confirmar}
              onChange={(value) => {
                setResetForm((current) => ({ ...current, confirmar: value }));
                setResetErrors((current) => ({ ...current, confirmar: undefined }));
              }}
              placeholder="Repite la nueva contraseña"
              autoComplete="new-password"
              maxLength={MAX_PASSWORD}
            />
          </Field>

          {resetTarget?.id === user?.id ? (
            <InfoNote tone="warning">
              Estás restableciendo tu propia contraseña. La nueva clave se aplicará de inmediato.
            </InfoNote>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}
