import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  FiHome, FiUsers, FiGrid, FiFileText, FiSettings, FiLogOut, FiMenu, FiChevronDown, FiBriefcase, FiLayers, FiClipboard, FiKey,
} from 'react-icons/fi';
import { FaUniversity, FaChalkboardTeacher, FaUserGraduate } from 'react-icons/fa';
import { MdEventSeat } from 'react-icons/md';
import { useApp } from '../store/AppContext.jsx';
import { BrandMark } from './Illustrations.jsx';
import { Toasts } from './UI.jsx';

export const NAV = {
  admin: [
    { to: '/admin', label: 'Dashboard', icon: FiHome, end: true },
    { to: '/admin/college', label: 'College Registration', icon: FaUniversity },
    { to: '/admin/faculty', label: 'Faculty Management', icon: FaChalkboardTeacher },
    { to: '/admin/students', label: 'Student Management', icon: FiUsers },
    { to: '/admin/exams', label: 'Examination Setup', icon: FiClipboard },
    { to: '/admin/classrooms', label: 'Classroom Management', icon: FiGrid },
    { to: '/admin/allocation', label: 'Seat Allocation', icon: MdEventSeat },
    { to: '/admin/reports', label: 'Seating Reports', icon: FiFileText },
    { to: '/admin/settings', label: 'Settings', icon: FiSettings },
  ],
  faculty: [
    { to: '/faculty', label: 'Dashboard', icon: FiHome, end: true },
    { to: '/faculty/students', label: 'Student Details', icon: FaUserGraduate },
    { to: '/faculty/classes', label: 'Class and Section Details', icon: FiLayers },
    { to: '/faculty/classrooms', label: 'Classroom Configuration', icon: FiGrid },
    { to: '/faculty/allocation', label: 'Seat Allocation', icon: MdEventSeat },
    { to: '/faculty/reports', label: 'Seating Reports', icon: FiFileText },
  ],
};

export default function Layout({ role }) {
  const { session, logout, data } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    const close = (e) => menuRef.current && !menuRef.current.contains(e.target) && setMenu(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const doLogout = async () => {
    await logout();
    navigate(role === 'faculty' ? '/faculty-login' : '/', { replace: true });
  };

  return (
    <div className={`shell ${open ? 'sidebar-open' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <BrandMark size={40} />
          <div>
            <h2>Exam Seat Allocation</h2>
            <span className="role-pill">{role === 'admin' ? 'Administrator' : 'Faculty Portal'}</span>
          </div>
        </div>
        <nav className="sidebar-nav">
          {NAV[role].map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon className="nav-icon" />
              <span>{label}</span>
            </NavLink>
          ))}
          <button type="button" className="nav-item" onClick={doLogout}>
            <FiLogOut className="nav-icon" />
            <span>Logout</span>
          </button>
        </nav>
        <div className="sidebar-foot">
          <p>Efficient · Transparent · Fair</p>
        </div>
      </aside>
      <div className="sidebar-scrim" onClick={() => setOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu">
            <FiMenu />
          </button>
          <div className="topbar-title">
            <h1>Examination Student Seat Allocation System</h1>
            {data.college?.name && <span>{data.college.name}</span>}
          </div>
          <div className="profile" ref={menuRef}>
            <button type="button" className="profile-btn" onClick={() => setMenu((m) => !m)}>
              <span className="avatar">{role === 'admin' ? <FiUsers /> : <FiBriefcase />}</span>
              <span className="profile-name">{session?.name}</span>
              <FiChevronDown />
            </button>
            {menu && (
              <div className="profile-menu">
                <div className="profile-menu-head">
                  <strong>{session?.name}</strong>
                  <span>{role === 'admin' ? 'Administrator' : `Faculty · ${session?.facultyId}`}</span>
                </div>
                {role === 'admin' && (
                  <button type="button" onClick={() => navigate('/admin/settings')}>
                    <FiSettings /> Settings
                  </button>
                )}
                <button type="button" onClick={() => navigate('/change-password')}>
                  <FiKey /> Change Password
                </button>
                <button type="button" onClick={doLogout}>
                  <FiLogOut /> Logout
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>© {new Date().getFullYear()} Examination Student Seat Allocation System | Authorised examination staff only</span>
        </footer>
      </div>
      <Toasts />
    </div>
  );
}
