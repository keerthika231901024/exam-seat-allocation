import { FaUserGraduate } from 'react-icons/fa';
import LoginShell from './LoginShell.jsx';

export default function StudentLogin() {
  return (
    <LoginShell
      role="student"
      title="Student Login"
      subtitle="Login to access your seat allocation details"
      icon={FaUserGraduate}
      redirect="/student"
    />
  );
}
