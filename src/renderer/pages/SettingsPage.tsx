import { useEffect, useRef, useState } from 'react';

import type { DbConfig } from '../../shared/types';
import { MAX_PASSWORD } from '../../shared/validation';
import { Icon } from '../components/Icon';
import { PasswordInput, passwordChecks } from '../components/PasswordInput';
import {
  Button,
  Card,
  CardHeader,
  Field,
  InfoNote,
  Input,
  PageHeader,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { useAppInfo } from '../lib/app-context';
import { useAuth } from '../lib/auth-context';
import { cn, dateTimeShort } from '../lib/format';

const DEFAULTS: DbConfig = {
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: 'root',
  database: 'sistema_oficina',
};

export function SettingsPage() {
  const toast = useToast();
  const { info, refresh } = useAppInfo();
  const { user, refresh: refreshAuth, updateProfile } = useAuth();

  const [form, setForm] = useState<DbConfig>(DEFAULTS);
  const [dbErrors, setDbErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; version: string | null; error: string | null } | null>(null);
  const [profileForm, setProfileForm] = useState({ nombre: '', usuario: '' });
  const [profileErrors, setProfileErrors] = useState<Record<string, string | undefined>>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ actual: '', nueva: '', confirmar: '' });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string | undefined>>({});
  const [changingPassword, setChangingPassword] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    if (!info || initialized.current) return;
    initialized.current = true;
    setForm({
      host: info.db.host,
      port: info.db.port,
      user: info.db.user,
      password: '',
      database: info.db.database,
    });
  }, [info]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({ nombre: user.nombre, usuario: user.usuario });
  }, [user]);

  const update = (field: keyof DbConfig, value: string | number) => {
    setForm((current) => ({ ...current, [field]: value }));
    setDbErrors((current) => ({ ...current, [field]: undefined }));
    setTest(null);
  };

  const validateDb = (): boolean => {
    const nextErrors: Record<string, string | undefined> = {};
    const port = Number(form.port);
    if (!form.host.trim()) nextErrors.host = 'El servidor es obligatorio.';
    else if (form.host.trim().length > 255) nextErrors.host = 'El servidor no puede superar 255 caracteres.';
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      nextErrors.port = 'El puerto debe ser un número entero entre 1 y 65535.';
    }
    if (!form.user.trim()) nextErrors.user = 'El usuario es obligatorio.';
    else if (form.user.trim().length > 100) nextErrors.user = 'El usuario no puede superar 100 caracteres.';
    if (!form.database.trim()) nextErrors.database = 'La base de datos es obligatoria.';
    else if (form.database.trim().length > 100) nextErrors.database = 'La base de datos no puede superar 100 caracteres.';
    if (form.password.length > 200) nextErrors.password = 'La contraseña no puede superar 200 caracteres.';
    setDbErrors(nextErrors);
    return !Object.values(nextErrors).some(Boolean);
  };

  const testConnection = async () => {
    if (!validateDb()) return;
    setTesting(true);
    setTest(null);
    try {
      const result = await api.app.testConnection(form);
      setTest(result);
      if (result.ok) toast.success('Conexión exitosa', result.version ?? undefined);
      else toast.error('No se pudo conectar', result.error ?? undefined);
    } catch (testError) {
      toast.error('No se pudo probar la conexión', testError instanceof Error ? testError.message : undefined);
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (!validateDb()) return;

    setSaving(true);
    try {
      const saved = await api.app.saveConfig({
        ...form,
        host: form.host.trim(),
        user: form.user.trim(),
        database: form.database.trim(),
      });
      await refresh();
      await refreshAuth();
      if (saved.db.connected) {
        toast.success('Configuración guardada', saved.db.version ?? 'Conexión establecida.');
      } else {
        toast.error('Configuración guardada, pero sin conexión', saved.db.error ?? undefined);
      }
      setTest(null);
    } catch (saveError) {
      toast.error('No se pudo guardar la configuración', saveError instanceof Error ? saveError.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const restoreDefaults = () => {
    setForm(DEFAULTS);
    setDbErrors({});
    setTest(null);
    toast.info('Valores por defecto cargados', 'Pulsa «Probar conexión» o «Guardar» para aplicarlos.');
  };

  const updateProfileField = (field: keyof typeof profileForm, value: string) => {
    setProfileForm((current) => ({ ...current, [field]: value }));
    setProfileErrors((current) => ({ ...current, [field]: undefined }));
  };

  const saveProfile = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    if (profileForm.nombre.trim().length < 2) {
      nextErrors.nombre = 'Escribe tu nombre completo (mínimo 2 caracteres).';
    } else if (profileForm.nombre.trim().length > 200) {
      nextErrors.nombre = 'El nombre no puede superar 200 caracteres.';
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(profileForm.usuario.trim().toLowerCase())) {
      nextErrors.usuario = 'Entre 3 y 60 caracteres: letras sin tildes, números, punto, guion o guion bajo.';
    }
    setProfileErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSavingProfile(true);
    try {
      const saved = await updateProfile({
        nombre: profileForm.nombre.trim(),
        usuario: profileForm.usuario.trim().toLowerCase(),
      });
      setProfileForm({ nombre: saved.nombre, usuario: saved.usuario });
      toast.success('Perfil actualizado', `Ahora apareces como ${saved.nombre}.`);
    } catch (profileError) {
      toast.error(
        'No se pudo actualizar el perfil',
        profileError instanceof Error ? profileError.message : undefined,
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const updatePassword = (field: keyof typeof passwordForm, value: string) => {
    setPasswordForm((current) => ({ ...current, [field]: value }));
    setPasswordErrors((current) => ({ ...current, [field]: undefined }));
  };

  const changeOwnPassword = async () => {
    const nextErrors: Record<string, string | undefined> = {};
    const checks = passwordChecks(passwordForm.nueva);

    if (!passwordForm.actual) {
      nextErrors.actual = 'Escribe tu contraseña actual.';
    } else if (passwordForm.actual.length > MAX_PASSWORD) {
      nextErrors.actual = `La contraseña actual no puede superar ${MAX_PASSWORD} caracteres.`;
    }
    if (!checks.length || !checks.letter || !checks.number) {
      nextErrors.nueva = 'Usa al menos 8 caracteres, una letra y un número.';
    } else if (passwordForm.nueva.length > MAX_PASSWORD) {
      nextErrors.nueva = `La contraseña no puede superar ${MAX_PASSWORD} caracteres.`;
    }
    if (passwordForm.nueva !== passwordForm.confirmar) {
      nextErrors.confirmar = 'Las contraseñas nuevas no coinciden.';
    }

    setPasswordErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setChangingPassword(true);
    try {
      await api.auth.changePassword({
        actual: passwordForm.actual,
        nueva: passwordForm.nueva,
      });
      setPasswordForm({ actual: '', nueva: '', confirmar: '' });
      setPasswordErrors({});
      toast.success('Contraseña actualizada', 'Usa la nueva contraseña la próxima vez que ingreses.');
    } catch (passwordError) {
      toast.error(
        'No se pudo cambiar la contraseña',
        passwordError instanceof Error ? passwordError.message : undefined,
      );
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Configuración"
        subtitle="Conexión, seguridad e información de la aplicación."
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void refresh()}>
            Actualizar estado
          </Button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Conexión a la base de datos"
            subtitle="Los cambios se aplican al guardar y se conservan en tu perfil de Windows."
            action={
              <Button variant="ghost" size="sm" icon="refresh" onClick={restoreDefaults}>
                Restaurar
              </Button>
            }
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Host" required error={dbErrors.host}>
              <Input
                value={form.host}
                onChange={(event) => update('host', event.target.value)}
                placeholder="localhost"
                maxLength={255}
              />
            </Field>
            <Field label="Puerto" required error={dbErrors.port}>
              <Input
                type="number"
                min={1}
                max={65535}
                step={1}
                inputMode="numeric"
                value={form.port}
                onChange={(event) => update('port', Number(event.target.value))}
              />
            </Field>
            <Field label="Usuario" required error={dbErrors.user}>
              <Input
                value={form.user}
                onChange={(event) => update('user', event.target.value)}
                placeholder="root"
                maxLength={100}
              />
            </Field>
            <Field
              label="Contraseña"
              error={dbErrors.password}
              hint="Escríbela solo si necesitas cambiarla o si la conexión la requiere."
            >
              <Input
                type="password"
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
                placeholder="root"
                autoComplete="off"
                maxLength={200}
              />
            </Field>
            <Field label="Base de datos" required error={dbErrors.database} className="sm:col-span-2">
              <Input
                value={form.database}
                onChange={(event) => update('database', event.target.value)}
                placeholder="sistema_oficina"
                maxLength={100}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
            <Button variant="secondary" icon="database" loading={testing} onClick={testConnection}>
              Probar conexión
            </Button>
            <Button variant="primary" icon="check" loading={saving} onClick={save}>
              Guardar y reconectar
            </Button>

            {test ? (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold',
                  test.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
                )}
              >
                <Icon name={test.ok ? 'check' : 'alert'} size={13} />
                {test.ok ? test.version ?? 'Conexión exitosa' : test.error ?? 'Sin conexión'}
              </span>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Estado actual" subtitle="Conexión activa de la aplicación" />
          <div className="space-y-4 p-5">
            <div
              className={cn(
                'flex items-center gap-3 rounded-xl p-3.5',
                info?.db.connected ? 'bg-emerald-50' : 'bg-rose-50',
              )}
            >
              <div
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl',
                  info?.db.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700',
                )}
              >
                <Icon name={info?.db.connected ? 'check' : 'alert'} size={19} />
              </div>
              <div className="min-w-0">
                <p className={cn('text-sm font-bold', info?.db.connected ? 'text-emerald-800' : 'text-rose-800')}>
                  {info?.db.connected ? 'Conectada' : 'Sin conexión'}
                </p>
                <p className="truncate text-xs text-slate-500">{info?.db.version ?? info?.db.error ?? 'Verificando…'}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <InfoLine label="Servidor" value={`${info?.db.host ?? '—'}:${info?.db.port ?? '—'}`} />
              <InfoLine label="Base de datos" value={info?.db.database ?? '—'} />
              <InfoLine label="Usuario" value={info?.db.user ?? '—'} />
            </div>

            {info && !info.db.connected ? (
              <InfoNote tone="warning">
                Revisa que el servicio MySQL esté iniciado y que las credenciales sean correctas.
              </InfoNote>
            ) : (
              <InfoNote tone="success">La aplicación está leyendo y escribiendo en esta base de datos.</InfoNote>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Mi perfil"
            subtitle="Actualiza el nombre que aparece en la plataforma y tu usuario de acceso."
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Nombre completo" required error={profileErrors.nombre} className="sm:col-span-2">
              <Input
                value={profileForm.nombre}
                onChange={(event) => updateProfileField('nombre', event.target.value)}
                placeholder="Tu nombre completo"
                autoComplete="name"
                maxLength={200}
              />
            </Field>
            <Field
              label="Usuario de acceso"
              required
              error={profileErrors.usuario}
              hint="Letras sin tildes, números, punto, guion o guion bajo."
              className="sm:col-span-2"
            >
              <Input
                value={profileForm.usuario}
                onChange={(event) => updateProfileField('usuario', event.target.value.toLowerCase())}
                placeholder="tu.usuario"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={60}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
            <p className="text-xs text-slate-500">
              Rol actual:{' '}
              <strong className="text-slate-700">
                {user?.rol === 'ADMIN' ? 'Administrador' : 'Operador'}
              </strong>
              . El nombre de usuario se usa para iniciar sesión.
            </p>
            <Button
              variant="primary"
              icon="check"
              loading={savingProfile}
              onClick={() => void saveProfile()}
            >
              Guardar perfil
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Seguridad de la cuenta"
            subtitle="Cambia la contraseña con la que ingresas a la plataforma."
          />
          <div className="space-y-4 p-5">
            <Field label="Contraseña actual" required error={passwordErrors.actual}>
              <PasswordInput
                value={passwordForm.actual}
                onChange={(value) => updatePassword('actual', value)}
                placeholder="Tu contraseña actual"
                autoComplete="current-password"
                maxLength={MAX_PASSWORD}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Nueva contraseña"
                required
                error={passwordErrors.nueva}
                hint="Mínimo 8 caracteres, una letra y un número."
              >
                <PasswordInput
                  value={passwordForm.nueva}
                  onChange={(value) => updatePassword('nueva', value)}
                  placeholder="Nueva contraseña"
                  autoComplete="new-password"
                  showStrength
                  maxLength={MAX_PASSWORD}
                />
              </Field>
              <Field label="Confirmar nueva contraseña" required error={passwordErrors.confirmar}>
                <PasswordInput
                  value={passwordForm.confirmar}
                  onChange={(value) => updatePassword('confirmar', value)}
                  placeholder="Repite la nueva contraseña"
                  autoComplete="new-password"
                  maxLength={MAX_PASSWORD}
                />
              </Field>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
            <p className="text-xs text-slate-500">
              Al cambiarla, usa la nueva clave la próxima vez que ingreses.
            </p>
            <Button
              variant="primary"
              icon="lock"
              loading={changingPassword}
              onClick={() => void changeOwnPassword()}
            >
              Cambiar contraseña
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Información de la aplicación" />
          <div className="space-y-2.5 p-5 text-sm">
            <InfoLine label="Empresa" value="DESCAR" />
            <InfoLine label="Cuenta" value={user ? `${user.nombre} (@${user.usuario})` : '—'} />
            <InfoLine label="Rol" value={user?.rol === 'ADMIN' ? 'Administrador' : 'Operador'} />
            <InfoLine label="Último acceso" value={dateTimeShort(user?.ultimoAcceso)} />
            <InfoLine label="Versión" value={info?.version ?? '—'} />
            <InfoLine label="Electron" value={info?.electron ?? '—'} />
            <InfoLine label="Modo" value={info?.packaged ? 'Instalada' : 'Desarrollo'} />
            <InfoLine label="Fecha" value={dateTimeShort(new Date().toISOString())} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Datos locales" subtitle="Configuración y registros de la aplicación" />
          <div className="space-y-3 p-5">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500">Carpeta de datos</p>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-600">{info?.userData ?? '—'}</p>
            </div>
            <Button variant="secondary" size="sm" icon="external" onClick={() => void api.app.openUserData()}>
              Abrir carpeta
            </Button>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Allí se guarda <code className="rounded bg-slate-100 px-1">db.config.json</code> con los datos de conexión y los archivos de
              respaldo que genere la aplicación.
            </p>
          </div>
        </Card>
      </div>

      <InfoNote tone="info" title="¿Cómo se resuelve la conexión?">
        La aplicación usa <code className="rounded bg-slate-100 px-1">localhost:3306</code>, usuario <code className="rounded bg-slate-100 px-1">root</code> y base{' '}
        <code className="rounded bg-slate-100 px-1">sistema_oficina</code> por defecto. Si existe <code className="rounded bg-slate-100 px-1">db.config.json</code> en la
        carpeta de datos, esos valores tienen prioridad. Las variables de entorno <code className="rounded bg-slate-100 px-1">DB_HOST</code>,{' '}
        <code className="rounded bg-slate-100 px-1">DB_PORT</code>, <code className="rounded bg-slate-100 px-1">DB_USER</code>,{' '}
        <code className="rounded bg-slate-100 px-1">DB_PASSWORD</code> y <code className="rounded bg-slate-100 px-1">DB_NAME</code> también se respetan.
      </InfoNote>
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="max-w-[65%] truncate text-right text-xs font-semibold text-slate-800">{value}</span>
    </div>
  );
}

