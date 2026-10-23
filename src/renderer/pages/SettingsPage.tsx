import { useEffect, useRef, useState } from 'react';

import type { DbConfig } from '../../shared/types';
import { Icon } from '../components/Icon';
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
  const { user, refresh: refreshAuth } = useAuth();

  const [form, setForm] = useState<DbConfig>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; version: string | null; error: string | null } | null>(null);
  const [passwordForm, setPasswordForm] = useState({ actual: '', nueva: '', confirmar: '' });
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

  const update = (field: keyof DbConfig, value: string | number) => {
    setForm((current) => ({ ...current, [field]: value }));
    setTest(null);
  };

  const testConnection = async () => {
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
    if (!form.host.trim() || !form.user.trim() || !form.database.trim()) {
      toast.error('Completa host, usuario y base de datos');
      return;
    }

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
    setTest(null);
    toast.info('Valores por defecto cargados', 'Pulsa «Probar conexión» o «Guardar» para aplicarlos.');
  };

  const updatePassword = (field: keyof typeof passwordForm, value: string) => {
    setPasswordForm((current) => ({ ...current, [field]: value }));
  };

  const changeOwnPassword = async () => {
    if (!passwordForm.actual || !passwordForm.nueva || !passwordForm.confirmar) {
      toast.error('Completa las tres contraseñas');
      return;
    }
    if (passwordForm.nueva.length < 6) {
      toast.error('La nueva contraseña debe tener al menos 6 caracteres');
      return;
    }
    if (passwordForm.nueva !== passwordForm.confirmar) {
      toast.error('Las contraseñas nuevas no coinciden');
      return;
    }

    setChangingPassword(true);
    try {
      await api.auth.changePassword({
        actual: passwordForm.actual,
        nueva: passwordForm.nueva,
      });
      setPasswordForm({ actual: '', nueva: '', confirmar: '' });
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
            <Field label="Host" required>
              <Input value={form.host} onChange={(event) => update('host', event.target.value)} placeholder="localhost" />
            </Field>
            <Field label="Puerto" required>
              <Input
                type="number"
                min={1}
                max={65535}
                value={form.port}
                onChange={(event) => update('port', Number(event.target.value) || 3306)}
              />
            </Field>
            <Field label="Usuario" required>
              <Input value={form.user} onChange={(event) => update('user', event.target.value)} placeholder="root" />
            </Field>
            <Field label="Contraseña" hint="Debes escribirla para guardar la configuración.">
              <Input
                type="password"
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
                placeholder="root"
                autoComplete="off"
              />
            </Field>
            <Field label="Base de datos" required className="sm:col-span-2">
              <Input
                value={form.database}
                onChange={(event) => update('database', event.target.value)}
                placeholder="sistema_oficina"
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

      <Card>
        <CardHeader
          title="Seguridad de la cuenta"
          subtitle="Cambia la contraseña con la que ingresas a la plataforma."
        />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <Field label="Contraseña actual" required>
            <Input
              type="password"
              value={passwordForm.actual}
              onChange={(event) => updatePassword('actual', event.target.value)}
              placeholder="Tu contraseña actual"
              autoComplete="current-password"
            />
          </Field>
          <Field label="Nueva contraseña" required hint="Mínimo 6 caracteres.">
            <Input
              type="password"
              value={passwordForm.nueva}
              onChange={(event) => updatePassword('nueva', event.target.value)}
              placeholder="Nueva contraseña"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Confirmar nueva contraseña" required>
            <Input
              type="password"
              value={passwordForm.confirmar}
              onChange={(event) => updatePassword('confirmar', event.target.value)}
              placeholder="Repite la nueva contraseña"
              autoComplete="new-password"
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-4">
          <p className="text-xs text-slate-500">
            Sesión iniciada como <strong className="text-slate-700">{user?.nombre ?? '—'}</strong>
            {user?.usuario ? ` (@${user.usuario})` : ''}.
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

