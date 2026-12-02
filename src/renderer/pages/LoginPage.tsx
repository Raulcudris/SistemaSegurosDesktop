import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import type { DbConfig } from '../../shared/types';
import { MAX_PASSWORD } from '../../shared/validation';
import logoDescar from '../assets/logo-descar.png';
import { Icon } from '../components/Icon';
import { PasswordInput, passwordChecks } from '../components/PasswordInput';
import { useToast } from '../components/Toast';
import { Button, Field, InfoNote, Input, Modal } from '../components/ui';
import { api } from '../lib/api';
import { useAppInfo } from '../lib/app-context';
import { AuthSplash, useAuth } from '../lib/auth-context';

const DEFAULTS: DbConfig = {
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: 'root',
  database: 'sistema_oficina',
};

interface DbTestResult {
  ok: boolean;
  version: string | null;
  error: string | null;
}

export function LoginPage() {
  const toast = useToast();
  const { user, hasUsers, loading, error: authError, login, setup, refresh: refreshAuth } = useAuth();
  const { info, refresh: refreshInfo } = useAppInfo();
  const location = useLocation();
  const state = location.state as { from?: string } | null;
  const from = state?.from && state.from !== '/login' ? state.from : '/';

  const [loginForm, setLoginForm] = useState({ usuario: '', password: '' });
  const [setupForm, setSetupForm] = useState({
    nombre: '',
    usuario: '',
    password: '',
    confirmar: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [connectionOpen, setConnectionOpen] = useState(false);
  const [dbForm, setDbForm] = useState<DbConfig>(DEFAULTS);
  const [dbErrors, setDbErrors] = useState<Record<string, string | undefined>>({});
  const [testingDb, setTestingDb] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [dbTest, setDbTest] = useState<DbTestResult | null>(null);

  if (loading) return <AuthSplash />;
  if (user) return <Navigate to={from} replace />;

  const connectionProblem =
    authError ?? (info && !info.db.connected ? info.db.error ?? 'No hay conexión con MySQL.' : null);

  const updateLogin = (field: keyof typeof loginForm, value: string) => {
    setLoginForm((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  const updateSetup = (field: keyof typeof setupForm, value: string) => {
    setSetupForm((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  const submitLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!loginForm.usuario.trim() || !loginForm.password) {
      setFormError('Escribe tu usuario y contraseña.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const nextUser = await login({
        usuario: loginForm.usuario.trim(),
        password: loginForm.password,
      });
      toast.success(`Bienvenido, ${nextUser.nombre.split(/\s+/)[0]}`, 'Acceso correcto.');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    const nombre = setupForm.nombre.trim();
    const usuario = setupForm.usuario.trim();

    if (!nombre || !usuario) {
      setFormError('Completa tu nombre y el usuario de acceso.');
      return;
    }
    if (nombre.length < 2) {
      setFormError('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(usuario)) {
      setFormError(
        'El usuario debe tener entre 3 y 60 caracteres: letras sin tildes, números, punto, guion o guion bajo.',
      );
      return;
    }
    const checks = passwordChecks(setupForm.password);
    if (!checks.length || !checks.letter || !checks.number) {
      setFormError('La contraseña debe tener al menos 8 caracteres, una letra y un número.');
      return;
    }
    if (setupForm.password !== setupForm.confirmar) {
      setFormError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const nextUser = await setup({ nombre, usuario, password: setupForm.password });
      toast.success(`Cuenta creada, ${nextUser.nombre.split(/\s+/)[0]}`, 'Ya puedes usar la plataforma.');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No se pudo crear la cuenta.');
    } finally {
      setSubmitting(false);
    }
  };

  const openConnection = () => {
    setDbForm({
      host: info?.db.host ?? DEFAULTS.host,
      port: info?.db.port ?? DEFAULTS.port,
      user: info?.db.user ?? DEFAULTS.user,
      password: '',
      database: info?.db.database ?? DEFAULTS.database,
    });
    setDbErrors({});
    setDbTest(null);
    setConnectionOpen(true);
  };

  const updateDb = (field: keyof DbConfig, value: string | number) => {
    setDbForm((current) => ({ ...current, [field]: value }));
    setDbErrors((current) => ({ ...current, [field]: undefined }));
    setDbTest(null);
  };

  const validateDb = (): boolean => {
    const nextErrors: Record<string, string | undefined> = {};
    const port = Number(dbForm.port);
    if (!dbForm.host.trim()) nextErrors.host = 'El servidor es obligatorio.';
    else if (dbForm.host.trim().length > 255) nextErrors.host = 'El servidor no puede superar 255 caracteres.';
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      nextErrors.port = 'El puerto debe ser un número entero entre 1 y 65535.';
    }
    if (!dbForm.user.trim()) nextErrors.user = 'El usuario es obligatorio.';
    else if (dbForm.user.trim().length > 100) nextErrors.user = 'El usuario no puede superar 100 caracteres.';
    if (!dbForm.database.trim()) nextErrors.database = 'La base de datos es obligatoria.';
    else if (dbForm.database.trim().length > 100) nextErrors.database = 'La base de datos no puede superar 100 caracteres.';
    if (dbForm.password.length > 200) nextErrors.password = 'La contraseña no puede superar 200 caracteres.';
    setDbErrors(nextErrors);
    return !Object.values(nextErrors).some(Boolean);
  };

  const testDatabase = async () => {
    if (!validateDb()) return;

    setTestingDb(true);
    setDbTest(null);
    try {
      const result = await api.app.testConnection(dbForm);
      setDbTest(result);
      if (result.ok) toast.success('Conexión exitosa', result.version ?? undefined);
      else toast.error('No se pudo conectar', result.error ?? undefined);
    } catch (error) {
      toast.error('No se pudo probar la conexión', error instanceof Error ? error.message : undefined);
    } finally {
      setTestingDb(false);
    }
  };

  const saveDatabase = async () => {
    if (!validateDb()) return;

    setSavingDb(true);
    setDbTest(null);
    try {
      const saved = await api.app.saveConfig({
        ...dbForm,
        host: dbForm.host.trim(),
        user: dbForm.user.trim(),
        database: dbForm.database.trim(),
      });
      await refreshInfo();

      if (saved.db.connected) {
        await refreshAuth();
        toast.success('Conexión guardada', saved.db.version ?? 'Conexión establecida.');
        setConnectionOpen(false);
      } else {
        toast.error('No se pudo conectar', saved.db.error ?? undefined);
      }
    } catch (error) {
      toast.error('No se pudo guardar la conexión', error instanceof Error ? error.message : undefined);
    } finally {
      setSavingDb(false);
    }
  };

  const retryConnection = async () => {
    setTestingDb(true);
    try {
      await refreshInfo();
      await refreshAuth();
    } finally {
      setTestingDb(false);
    }
  };

  const benefits = [
    { icon: 'operations' as const, text: 'Operaciones, cobros y pagos centralizados.' },
    { icon: 'bell' as const, text: 'Alertas de vencimiento para renovar a tiempo.' },
    { icon: 'shield' as const, text: 'Acceso protegido y contraseñas cifradas.' },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0b1220]">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-brand-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 right-0 h-[30rem] w-[30rem] rounded-full bg-emerald-500/10 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1500px] flex-col lg:flex-row">
        <section className="hidden w-1/2 flex-col justify-between border-r border-white/5 p-12 lg:flex xl:p-16">
          <div>
            <div className="flex items-center gap-3">
              <img
                src={logoDescar}
                alt="DESCAR"
                className="h-14 w-14 rounded-full ring-2 ring-white/10 shadow-xl shadow-black/30"
              />
              <div>
                <p className="text-lg font-bold tracking-tight text-white">DESCAR</p>
                <p className="text-[11px] text-slate-400">Asesorías, seguros y gestiones del Cesar</p>
              </div>
            </div>

            <div className="mt-20 max-w-lg">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-300">
                Plataforma administrativa
              </p>
              <h1 className="mt-3 text-4xl font-bold leading-[1.1] tracking-tight text-white">
                Todo tu negocio,
                <br />
                <span className="text-brand-300">en un solo lugar.</span>
              </h1>
              <p className="mt-5 text-sm leading-relaxed text-slate-400">
                Administra trámites, clientes, vehículos, pagos y renovaciones desde una plataforma
                clara, segura y pensada para tu equipo.
              </p>
            </div>

            <div className="mt-10 space-y-3.5">
              {benefits.map((benefit) => (
                <div key={benefit.text} className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-brand-300 ring-1 ring-white/10">
                    <Icon name={benefit.icon} size={15} />
                  </span>
                  <span className="text-sm text-slate-300">{benefit.text}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-600">© 2026 DESCAR · Uso interno</p>
        </section>

        <section className="flex w-full flex-1 items-center justify-center px-4 py-10 sm:px-8 lg:w-1/2">
          <div className="w-full max-w-[440px]">
            <div className="mb-5 flex items-center gap-3 lg:hidden">
              <img
                src={logoDescar}
                alt="DESCAR"
                className="h-12 w-12 rounded-full ring-2 ring-white/10"
              />
              <div>
                <p className="text-sm font-bold text-white">DESCAR</p>
                <p className="text-[11px] text-slate-400">Seguros y gestiones</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white p-6 shadow-2xl shadow-black/40 sm:p-7">
              {connectionProblem ? (
                <>
                  <div className="mb-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-600">
                      Conexión requerida
                    </p>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                      No se pudo conectar
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      La plataforma necesita la base de datos para validar el acceso.
                    </p>
                  </div>

                  <InfoNote tone="danger" title="Base de datos no disponible">
                    {connectionProblem}
                  </InfoNote>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button type="button" variant="primary" icon="settings" onClick={openConnection}>
                      Configurar conexión
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      icon="refresh"
                      loading={testingDb}
                      onClick={() => void retryConnection()}
                    >
                      Reintentar
                    </Button>
                  </div>

                  <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
                    Verifica que el servicio MySQL esté iniciado y que el host, usuario y base de datos sean
                    correctos.
                  </p>
                </>
              ) : !hasUsers ? (
                <>
                  <div className="mb-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-600">
                      Primeros pasos
                    </p>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                      Configura tu cuenta
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Es la primera vez que abres la plataforma. Crea la cuenta de administrador para
                      comenzar.
                    </p>
                  </div>

                  {formError ? (
                    <div className="mb-4">
                      <InfoNote tone="danger" title="Revisa los datos">
                        {formError}
                      </InfoNote>
                    </div>
                  ) : null}

                  <form onSubmit={submitSetup} className="space-y-4">
                    <Field label="Nombre completo" required>
                      <Input
                        value={setupForm.nombre}
                        onChange={(event) => updateSetup('nombre', event.target.value)}
                        placeholder="Ej. Raúl Cudris"
                        autoComplete="name"
                        autoFocus
                        maxLength={200}
                      />
                    </Field>
                    <Field
                      label="Usuario"
                      required
                      hint="Letras sin tildes, números, punto, guion o guion bajo."
                    >
                      <Input
                        value={setupForm.usuario}
                        onChange={(event) => updateSetup('usuario', event.target.value.toLowerCase())}
                        placeholder="Ej. raul.cudris"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={60}
                      />
                    </Field>
                    <Field
                      label="Contraseña"
                      required
                      hint="Mínimo 8 caracteres, una letra y un número."
                    >
                      <PasswordInput
                        value={setupForm.password}
                        onChange={(value) => updateSetup('password', value)}
                        placeholder="Crea una contraseña"
                        autoComplete="new-password"
                        name="password"
                        showStrength
                        maxLength={MAX_PASSWORD}
                      />
                    </Field>
                    <Field label="Confirmar contraseña" required>
                      <PasswordInput
                        value={setupForm.confirmar}
                        onChange={(value) => updateSetup('confirmar', value)}
                        placeholder="Repite la contraseña"
                        autoComplete="new-password"
                        name="confirmar"
                        maxLength={MAX_PASSWORD}
                      />
                    </Field>

                    <div className="rounded-xl bg-brand-50 px-3 py-2.5 text-[11px] leading-relaxed text-brand-800">
                      Esta cuenta tendrá acceso completo a la plataforma. Guarda tu contraseña en un lugar
                      seguro.
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      icon="check"
                      loading={submitting}
                      className="w-full"
                    >
                      Crear cuenta e ingresar
                    </Button>
                  </form>
                </>
              ) : (
                <>
                  <div className="mb-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-600">
                      Acceso
                    </p>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                      Inicia sesión
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Ingresa tus credenciales para continuar a la plataforma.
                    </p>
                  </div>

                  {formError ? (
                    <div className="mb-4">
                      <InfoNote tone="danger" title="No se pudo iniciar sesión">
                        {formError}
                      </InfoNote>
                    </div>
                  ) : null}

                  <form onSubmit={submitLogin} className="space-y-4">
                    <Field label="Usuario" required>
                      <Input
                        value={loginForm.usuario}
                        onChange={(event) => updateLogin('usuario', event.target.value)}
                        placeholder="Tu usuario"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoFocus
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Contraseña" required>
                      <PasswordInput
                        value={loginForm.password}
                        onChange={(value) => updateLogin('password', value)}
                        placeholder="Tu contraseña"
                        autoComplete="current-password"
                        name="password"
                        maxLength={MAX_PASSWORD}
                      />
                    </Field>

                    <Button
                      type="submit"
                      variant="primary"
                      icon="log-in"
                      loading={submitting}
                      className="w-full"
                    >
                      Ingresar
                    </Button>
                  </form>

                  <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
                    <Icon name="lock" size={13} className="mt-0.5 shrink-0" />
                    <span>
                      Acceso protegido. La cuenta se bloquea durante 1 minuto después de 5 intentos
                      fallidos.
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-col items-center gap-2 text-center">
              <button
                type="button"
                onClick={openConnection}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 transition hover:text-slate-200"
              >
                <Icon name="database" size={12} />
                Configurar conexión
              </button>
              <p className="text-[10px] text-slate-600">
                v{info?.version ?? '1.0.0'} · DESCAR · Acceso local
              </p>
            </div>
          </div>
        </section>
      </div>

      <Modal
        open={connectionOpen}
        onClose={() => setConnectionOpen(false)}
        title="Conexión a MySQL"
        subtitle="Configura los datos de la base de datos. Se guardan en este equipo."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setConnectionOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              icon="database"
              loading={testingDb}
              onClick={() => void testDatabase()}
            >
              Probar conexión
            </Button>
            <Button
              type="button"
              variant="primary"
              icon="check"
              loading={savingDb}
              onClick={() => void saveDatabase()}
            >
              Guardar y reconectar
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Host" required error={dbErrors.host}>
            <Input
              value={dbForm.host}
              onChange={(event) => updateDb('host', event.target.value)}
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
              value={dbForm.port}
              onChange={(event) => updateDb('port', Number(event.target.value))}
            />
          </Field>
          <Field label="Usuario de MySQL" required error={dbErrors.user}>
            <Input
              value={dbForm.user}
              onChange={(event) => updateDb('user', event.target.value)}
              placeholder="root"
              maxLength={100}
            />
          </Field>
          <Field label="Contraseña de MySQL" error={dbErrors.password} hint="Escríbela solo si es necesaria.">
            <Input
              type="password"
              value={dbForm.password}
              onChange={(event) => updateDb('password', event.target.value)}
              placeholder="root"
              autoComplete="off"
              maxLength={200}
            />
          </Field>
          <Field label="Base de datos" required error={dbErrors.database} className="sm:col-span-2">
            <Input
              value={dbForm.database}
              onChange={(event) => updateDb('database', event.target.value)}
              placeholder="sistema_oficina"
              maxLength={100}
            />
          </Field>
        </div>

        {dbTest ? (
          <div className="mt-4">
            <InfoNote tone={dbTest.ok ? 'success' : 'danger'} title={dbTest.ok ? 'Conexión exitosa' : 'Sin conexión'}>
              {dbTest.ok ? dbTest.version ?? 'MySQL respondió correctamente.' : dbTest.error ?? 'No se pudo conectar.'}
            </InfoNote>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
