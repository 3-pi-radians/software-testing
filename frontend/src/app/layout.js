'use client';
import './globals.css';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clearSession, getUser, hasValidSession } from '../lib/api';

const PUBLIC_PATHS = ['/login', '/register'];

function Sidebar({ user }) {
  const path = usePathname();
  const links = [
    { href: '/', icon: '🏠', label: 'Dashboard' },
    { href: '/patients', icon: '👥', label: 'Patients' },
  ];
  const logout = () => {
    clearSession();
    window.location.assign('/login?reason=logout');
  };
  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="logo-icon">🏥</div>
        <h1>MediConnect</h1>
        <p>Patient Management</p>
      </div>
      <nav className="sidebar-nav">
        {links.map(l => (
          <Link key={l.href} href={l.href} className={path === l.href ? 'active' : ''}>
            <span className="nav-icon">{l.icon}</span>
            {l.label}
          </Link>
        ))}
      </nav>
      {user && (
        <div className="sidebar-user" data-testid="current-user">
          <div>
            <strong data-testid="current-user-name">{user.name}</strong>
            <span className="role-badge" data-testid="current-user-role">{user.role}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={logout} data-testid="logout">Sign out</button>
        </div>
      )}
      <div className="sidebar-footer">
        <p>CSE731 Software Testing · IIIT Bangalore</p>
      </div>
    </aside>
  );
}

// Client-side route guard: protected pages render only with a non-expired token.
// This is a UX convenience; the patient service enforces authentication server-side.
function AuthGate({ children }) {
  const path = usePathname();
  const isPublic = PUBLIC_PATHS.includes(path);
  const [state, setState] = useState({ ready: false, user: null });

  useEffect(() => {
    if (isPublic) {
      setState({ ready: true, user: null });
      return;
    }
    if (!hasValidSession()) {
      clearSession();
      window.location.replace('/login?reason=expired');
      return;
    }
    setState({ ready: true, user: getUser() });
  }, [path, isPublic]);

  if (!state.ready) {
    return <div className="loading-center" style={{ minHeight: '100vh' }}><div className="spinner" /></div>;
  }
  if (isPublic) {
    return <main className="auth-layout">{children}</main>;
  }
  return (
    <div className="app-layout">
      <Sidebar user={state.user} />
      <main className="main-content">{children}</main>
    </div>
  );
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <title>MediConnect — Patient Management</title>
        <meta name="description" content="Patient records management" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="true" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
