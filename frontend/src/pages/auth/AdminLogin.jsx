import { FaUserShield } from 'react-icons/fa';
import LoginShell from './LoginShell.jsx';

export default function AdminLogin() {
  return (
    <LoginShell
      role="admin"
      title="Admin Login"
      subtitle="Login to manage examinations and seat allocation"
      icon={FaUserShield}
      redirect="/admin"
    />
  );
}
