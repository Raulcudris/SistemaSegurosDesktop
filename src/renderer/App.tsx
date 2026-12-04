import { Route, Routes, useNavigate } from 'react-router-dom';

import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toast';
import { Button, Card, EmptyState } from './components/ui';
import { AppInfoProvider } from './lib/app-context';
import { AuthProvider, RequireAuth } from './lib/auth-context';
import { AlertsPage } from './pages/AlertsPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ImportPage } from './pages/ImportPage';
import { LoginPage } from './pages/LoginPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { OperationDetailPage } from './pages/OperationDetailPage';
import { OperationFormPage } from './pages/OperationFormPage';
import { OperationsPage } from './pages/OperationsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersPage } from './pages/UsersPage';
import { VehiclesPage } from './pages/VehiclesPage';

function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <Card>
      <EmptyState
        icon="alert"
        title="Página no encontrada"
        detail="La dirección que abriste no existe dentro de la aplicación."
        action={
          <Button variant="primary" icon="dashboard" onClick={() => navigate('/')}>
            Ir al tablero
          </Button>
        }
      />
    </Card>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppInfoProvider>
          <AuthProvider>
            <Routes>
              <Route path="login" element={<LoginPage />} />
              <Route
                element={
                  <RequireAuth>
                    <Layout />
                  </RequireAuth>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="operaciones" element={<OperationsPage />} />
                <Route path="operaciones/nueva" element={<OperationFormPage />} />
                <Route path="operaciones/:id" element={<OperationDetailPage />} />
                <Route path="operaciones/:id/editar" element={<OperationFormPage />} />
                <Route path="clientes" element={<ClientsPage />} />
                <Route path="vehiculos" element={<VehiclesPage />} />
                <Route path="alertas" element={<AlertsPage />} />
                <Route path="pagos" element={<PaymentsPage />} />
                <Route path="egresos" element={<ExpensesPage />} />
                <Route path="reportes" element={<ReportsPage />} />
                <Route path="importar" element={<ImportPage />} />
                <Route path="mantenimiento" element={<MaintenancePage />} />
                <Route path="usuarios" element={<UsersPage />} />
                <Route path="configuracion" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </AuthProvider>
        </AppInfoProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
