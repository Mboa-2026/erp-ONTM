import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FileText, ShoppingCart, Wallet, CheckSquare, Truck, PiggyBank, Users, History, Settings, LogOut, Bell, Menu, Mail, UserCircle,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ROLE_LABELS } from '../lib/constants';
import { fdatetime } from '../lib/format';
import { Role } from '../lib/types';

interface NavItem { to: string; label: string; icon: any; roles?: Role[] }
const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'ERP ONTM',
    items: [
      { to: '/', label: 'Tableau de bord', icon: LayoutDashboard },
      { to: '/memos', label: 'Mémorandums', icon: FileText },
      { to: '/bcs', label: 'Bons de commande', icon: ShoppingCart },
      { to: '/dps', label: 'Demandes de paiement', icon: Wallet },
      { to: '/validations', label: 'Validations en attente', icon: CheckSquare, roles: ['DIRECTEUR', 'RPM', 'DAF', 'DE'] },
    ],
  },
  {
    section: 'Administration',
    items: [
      { to: '/admin/suppliers', label: 'Fournisseurs et prestataires', icon: Truck },
      { to: '/admin/budget', label: 'Codes et volets budgétaires', icon: PiggyBank },
      { to: '/admin/users', label: 'Utilisateurs et rôles', icon: Users, roles: ['ADMIN'] },
      { to: '/admin/audit', label: "Historique et journal d'audit", icon: History, roles: ['ADMIN', 'DAF', 'DE'] },
      { to: '/admin/emails', label: 'Journal des e-mails', icon: Mail, roles: ['ADMIN'] },
      { to: '/admin/settings', label: 'Paramètres', icon: Settings, roles: ['ADMIN', 'DAF'] },
    ],
  },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<{ items: any[]; unread: number }>({ items: [], unread: 0 });
  const [showNotifs, setShowNotifs] = useState(false);
  const [pending, setPending] = useState(0);

  const loadNotifs = () => api.get('/notifications/mine').then(setNotifs).catch(() => undefined);
  useEffect(() => {
    loadNotifs();
    if (user && ['DIRECTEUR', 'RPM', 'DAF', 'DE'].includes(user.role)) api.get<any[]>('/workflow/pending').then((r) => setPending(r.length)).catch(() => undefined);
    const t = setInterval(loadNotifs, 60_000);
    return () => clearInterval(t);
  }, [user]);

  if (!user) return null;
  const openNotif = async (n: any) => {
    setShowNotifs(false);
    if (!n.is_read) await api.post(`/notifications/${n.id}/read`).catch(() => undefined);
    loadNotifs();
    if (n.link) nav(n.link);
  };

  return (
    <div className={`app ${open ? 'nav-open' : ''}`}>
      <aside className="sidebar no-print">
        <div className="brand">
          <img src="/api/settings/logo" alt="Logo ONTM" onError={(e) => ((e.target as HTMLImageElement).src = '/logo.png')} />
        </div>
        <nav>
          {NAV.map((s) => {
            const items = s.items.filter((i) => !i.roles || i.roles.includes(user.role));
            if (!items.length) return null;
            return (
              <div key={s.section} className="nav-section">
                <div className="nav-title">{s.section}</div>
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                    <i.icon size={18} />
                    <span>{i.label}</span>
                    {i.to === '/validations' && pending > 0 && <span className="nav-count">{pending}</span>}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">ERP ONTM · Workflow administratif et financier</div>
      </aside>
      <div className="overlay no-print" onClick={() => setOpen(false)} />
      <div className="main">
        <header className="topbar no-print">
          <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label="Menu"><Menu size={20} /></button>
          <div className="topbar-title">Office National du Tourisme de Madagascar</div>
          <div className="topbar-right">
            <div className="notif-wrap">
              <button className="icon-btn" onClick={() => setShowNotifs(!showNotifs)} aria-label="Notifications">
                <Bell size={20} />
                {notifs.unread > 0 && <span className="notif-count">{notifs.unread}</span>}
              </button>
              {showNotifs && (
                <div className="notif-panel">
                  <div className="notif-head">
                    <strong>Notifications</strong>
                    <button className="link-btn" onClick={() => api.post('/notifications/read-all').then(loadNotifs)}>Tout marquer comme lu</button>
                  </div>
                  {notifs.items.length === 0 && <div className="muted pad">Aucune notification.</div>}
                  {notifs.items.map((n) => (
                    <button key={n.id} className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => openNotif(n)}>
                      <div className="notif-subject">{n.subject.replace('[ERP ONTM] ', '')}</div>
                      <div className="notif-date">{fdatetime(n.created_at)}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <NavLink to="/profile" className="user-chip">
              <UserCircle size={26} />
              <div>
                <div className="user-name">{user.full_name}</div>
                <div className="user-role">{ROLE_LABELS[user.role]}</div>
              </div>
            </NavLink>
            <button className="icon-btn" onClick={() => { logout(); nav('/login'); }} title="Déconnexion" aria-label="Déconnexion"><LogOut size={19} /></button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
