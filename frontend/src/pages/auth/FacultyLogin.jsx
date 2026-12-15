import { FaChalkboardTeacher } from 'react-icons/fa';
import LoginShell from './LoginShell.jsx';

export default function FacultyLogin() {
  return (
    <LoginShell
      role="faculty"
      title="Faculty Login"
      subtitle="Login to manage students, rooms and seating"
      icon={FaChalkboardTeacher}
      redirect="/faculty"
    />
  );
}
