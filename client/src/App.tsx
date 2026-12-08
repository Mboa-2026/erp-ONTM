import { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastProvider } from './lib/toast';
import { Role } from './lib/types';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import { BcList, DpList, MemoList, PendingList } from './pages/Lists';
import MemoForm from './pages/MemoForm';
import MemoView from './pages/MemoView';
import { BcForm, BcView } from './pages/BcPages';
import { DpForm, DpView } from './pages/DpPages';
import { AuditPage, BudgetPage, EmailLogPage, ProfilePage, SettingsPage, SuppliersPage, UsersPage } from './pages/admin/AdminPages';

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (roles && !roles.includes(user.role)) return <div className="alert alert-error">Accès refusé : cette page est réservée à certains rôles.</div>;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route element={<Protected><Layout /></Protected>}>
              <Route index element={<Dashboard />} />
              <Route path="memos" element={<MemoList />} />
              <Route path="memos/new" element={<MemoForm />} />
              <Route path="memos/:id" element={<MemoView />} />
              <Route path="memos/:id/edit" element={<MemoForm />} />
              <Route path="bcs" element={<BcList />} />
              <Route path="bcs/:id" element={<BcView />} />
              <Route path="bcs/:id/edit" element={<BcForm />} />
              <Route path="dps" element={<DpList />} />
              <Route path="dps/:id" element={<DpView />} />
              <Route path="dps/:id/edit" element={<DpForm />} />
              <Route path="validations" element={<Protected roles={['DIRECTEUR', 'RPM', 'DAF', 'DE']}><PendingList /></Protected>} />
              <Route path="admin/suppliers" element={<SuppliersPage />} />
              <Route path="admin/budget" element={<BudgetPage />} />
              <Route path="admin/users" element={<Protected roles={['ADMIN']}><UsersPage /></Protected>} />
              <Route path="admin/audit" element={<Protected roles={['ADMIN', 'DAF', 'DE']}><AuditPage /></Protected>} />
              <Route path="admin/emails" element={<Protected roles={['ADMIN']}><EmailLogPage /></Protected>} />
              <Route path="admin/settings" element={<Protected roles={['ADMIN', 'DAF']}><SettingsPage /></Protected>} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
