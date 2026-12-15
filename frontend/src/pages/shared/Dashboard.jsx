import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiUsers, FiCheck, FiUserX, FiClock, FiArrowRight, FiUserPlus, FiCalendar, FiFileText, FiZap, FiLayers, FiClipboard } from 'react-icons/fi';
import { FaChalkboardTeacher, FaUniversity, FaChair } from 'react-icons/fa';
import { useApp, useStats } from '../../store/AppContext.jsx';
import { StatCard } from '../../components/UI.jsx';
import { WelcomeIllustration } from '../../components/Illustrations.jsx';
import { formatDate, formatDateTime, formatTime } from '../../utils/helpers.js';

export default function Dashboard({ role }) {
  const { data, session } = useApp();
  const stats = useStats();
  const [showAll, setShowAll] = useState(false);
  const base = role === 'admin' ? '/admin' : '/faculty';
  const exam = data.exams.find((e) => e.id === data.activeExamId) || data.exams[0];
  const alloc = data.allocation;

  const cards = [
    { label: 'Total Students', value: stats.students, color: 'blue', icon: FiUsers },
    role === 'admin'
      ? { label: 'Total Faculty', value: stats.faculty, color: 'sky', icon: FaChalkboardTeacher }
      : { label: 'Exam Classes', value: exam?.classes.length || 0, color: 'sky', icon: FiLayers },
    { label: 'Total Exam Halls', value: stats.rooms, color: 'green', icon: FaUniversity, hint: `${stats.capacity} seats available` },
    { label: 'Total Benches', value: stats.benches, color: 'orange', icon: FaChair },
    { label: 'Allocated Seats', value: stats.allocated, color: 'purple', icon: FiCheck },
    { label: 'Unallocated Students', value: stats.unallocated, color: 'red', icon: FiUserX },
  ];

  const actions =
    role === 'admin'
      ? [
          { to: '/admin/students', label: 'Add Students', icon: FiUserPlus, color: 'blue' },
          { to: '/admin/faculty', label: 'Manage Faculty', icon: FaChalkboardTeacher, color: 'sky' },
          { to: '/admin/allocation', label: 'Allocate Seats', icon: FiCalendar, color: 'green' },
          { to: '/admin/reports', label: 'View Seating Report', icon: FiFileText, color: 'purple' },
          { to: '/admin/classrooms', label: 'Manage Exam Halls', icon: FaUniversity, color: 'orange' },
        ]
      : [
          { to: '/faculty/students', label: 'Add Students', icon: FiUserPlus, color: 'blue' },
          { to: '/faculty/classes', label: 'Class & Sections', icon: FiLayers, color: 'sky' },
          { to: '/faculty/allocation', label: 'Allocate Seats', icon: FiCalendar, color: 'green' },
          { to: '/faculty/reports', label: 'View Seating Report', icon: FiFileText, color: 'purple' },
          { to: '/faculty/classrooms', label: 'Configure Exam Halls', icon: FaUniversity, color: 'orange' },
        ];

  const activities = showAll ? data.activities : data.activities.slice(0, 5);

  return (
    <div className="dashboard">
      <section className="welcome-banner">
        <div className="welcome-text">
          <h2>Welcome to Exam Seat Allocation System</h2>
          <p>Manage examination students and allocate seats efficiently.</p>
          <span className="welcome-user">
            Signed in as <strong>{session?.name}</strong> · {role === 'admin' ? 'Administrator' : 'Faculty'}
            {data.college?.name && <> · {data.college.name}</>}
          </span>
        </div>
        <WelcomeIllustration />
      </section>

      <div className="stats-grid">
        {cards.map((c) => (
          <StatCard key={c.label} {...c} />
        ))}
      </div>

      <section className="card quick-actions">
        <header className="card-head card-head-dark">
          <h2>
            <FiZap className="card-head-icon bolt" /> Quick Actions
          </h2>
        </header>
        <div className="qa-grid">
          {actions.map(({ to, label, icon: Icon, color }) => (
            <Link key={to} to={to} className={`qa-btn qa-${color}`}>
              <Icon />
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="dash-split">
        <section className="card">
          <header className="card-head card-head-dark">
            <h2>
              <FiClock className="card-head-icon" /> Recent Activity
            </h2>
            {data.activities.length > 5 && (
              <button type="button" className="link-light" onClick={() => setShowAll((s) => !s)}>
                {showAll ? 'Show Less' : 'View All'} <FiArrowRight />
              </button>
            )}
          </header>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Activity</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {activities.length === 0 && (
                  <tr>
                    <td colSpan="4" className="muted center">
                      No activity recorded yet.
                    </td>
                  </tr>
                )}
                {activities.map((a) => {
                  const { date, time } = formatDateTime(a.ts);
                  return (
                    <tr key={a.id}>
                      <td className="nowrap">{date}</td>
                      <td className="nowrap">{time}</td>
                      <td>
                        <span className="activity-tag">{a.activity}</span>
                      </td>
                      <td>{a.details}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card exam-card">
          <header className="card-head card-head-dark">
            <h2>
              <FiClipboard className="card-head-icon" /> Examination Details
            </h2>
            <Link to={role === 'admin' ? '/admin/exams' : '/faculty/classes'} className="link-light">
              Configure <FiArrowRight />
            </Link>
          </header>
          <div className="card-body">
            {exam ? (
              <dl className="detail-list">
                <div>
                  <dt>Examination</dt>
                  <dd>{exam.name}</dd>
                </div>
                <div>
                  <dt>Subject</dt>
                  <dd>
                    {exam.subjectName || '—'} {exam.subjectCode && <span className="chip">{exam.subjectCode}</span>}
                  </dd>
                </div>
                <div>
                  <dt>Examination Date</dt>
                  <dd>{formatDate(exam.date)}</dd>
                </div>
                <div>
                  <dt>Session</dt>
                  <dd>
                    {exam.session} · {formatTime(exam.startTime)} – {formatTime(exam.endTime)}
                  </dd>
                </div>
                <div>
                  <dt>Participating Classes</dt>
                  <dd>{exam.classes.map((c) => `${c.className} ${c.section}`).join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt>Allocation Status</dt>
                  <dd>
                    {!alloc ? (
                      <span className="status status-grey">Not generated</span>
                    ) : alloc.published ? (
                      <span className="status status-green">Published</span>
                    ) : (
                      <span className="status status-orange">Draft – not published</span>
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="muted">
                No examination configured yet. <Link to={`${base}/${role === 'admin' ? 'exams' : 'classes'}`}>Configure one now</Link>.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
