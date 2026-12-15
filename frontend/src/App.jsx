import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './store/AppContext.jsx';
import Layout from './components/Layout.jsx';
import AdminLogin from './pages/auth/AdminLogin.jsx';
import FacultyLogin from './pages/auth/FacultyLogin.jsx';
import StudentLogin from './pages/auth/StudentLogin.jsx';
import Dashboard from './pages/shared/Dashboard.jsx';
import CollegeRegistration from './pages/admin/CollegeRegistration.jsx';
import FacultyManagement from './pages/admin/FacultyManagement.jsx';
import Settings from './pages/admin/Settings.jsx';
import StudentManagement from './pages/shared/StudentManagement.jsx';
import ExamConfiguration from './pages/shared/ExamConfiguration.jsx';
import ClassroomManagement from './pages/shared/ClassroomManagement.jsx';
import SeatAllocation from './pages/shared/SeatAllocation.jsx';
import SeatingReports from './pages/shared/SeatingReports.jsx';
import StudentPortal from './pages/student/StudentPortal.jsx';
import { ChangePassword, ForgotPassword, ResetPassword } from './pages/auth/AccountPages.jsx';

const HOME = { admin: '/admin', faculty: '/faculty', student: '/student' };
const LOGIN = { admin: '/', faculty: '/faculty-login', student: '/student-login' };

/** Only lets a signed-in user with the matching role through. */
function RequireRole({ role, children }) {
  const { session, ready } = useApp();
  if (!ready) return null; // waiting for the server to confirm the session
  if (!session) return <Navigate to={LOGIN[role]} replace />;
  if (session.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (session.role !== role) return <Navigate to={HOME[session.role]} replace />;
  return children;
}

/** Any signed-in user (a temporary password must be replaced here first). */
function RequireSession({ children }) {
  const { session, ready } = useApp();
  if (!ready) return null;
  if (!session) return <Navigate to="/" replace />;
  return children;
}

/** Login pages redirect to the user's portal if already signed in with that role. */
function GuestOnly({ role, children }) {
  const { session, ready } = useApp();
  if (!ready) return null;
  if (session?.role === role) return <Navigate to={HOME[role]} replace />;
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<GuestOnly role="admin"><AdminLogin /></GuestOnly>} />
      <Route path="/faculty-login" element={<GuestOnly role="faculty"><FacultyLogin /></GuestOnly>} />
      <Route path="/student-login" element={<GuestOnly role="student"><StudentLogin /></GuestOnly>} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/change-password" element={<RequireSession><ChangePassword /></RequireSession>} />

      <Route path="/admin" element={<RequireRole role="admin"><Layout role="admin" /></RequireRole>}>
        <Route index element={<Dashboard role="admin" />} />
        <Route path="college" element={<CollegeRegistration />} />
        <Route path="faculty" element={<FacultyManagement />} />
        <Route path="students" element={<StudentManagement role="admin" />} />
        <Route path="exams" element={<ExamConfiguration role="admin" />} />
        <Route path="classrooms" element={<ClassroomManagement role="admin" />} />
        <Route path="allocation" element={<SeatAllocation role="admin" />} />
        <Route path="reports" element={<SeatingReports role="admin" />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="/faculty" element={<RequireRole role="faculty"><Layout role="faculty" /></RequireRole>}>
        <Route index element={<Dashboard role="faculty" />} />
        <Route path="students" element={<StudentManagement role="faculty" />} />
        <Route path="classes" element={<ExamConfiguration role="faculty" />} />
        <Route path="classrooms" element={<ClassroomManagement role="faculty" />} />
        <Route path="allocation" element={<SeatAllocation role="faculty" />} />
        <Route path="reports" element={<SeatingReports role="faculty" />} />
      </Route>

      <Route path="/student" element={<RequireRole role="student"><StudentPortal /></RequireRole>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AppProvider>
  );
}
