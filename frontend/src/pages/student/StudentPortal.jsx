import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiLogOut, FiKey, FiDownload, FiPrinter, FiClock, FiCalendar, FiBookOpen, FiMapPin, FiInfo } from 'react-icons/fi';
import { FaUserGraduate } from 'react-icons/fa';
import { MdEventSeat } from 'react-icons/md';
import { useApp } from '../../store/AppContext.jsx';
import { BrandMark, EmptyClassroom } from '../../components/Illustrations.jsx';
import SeatingGrid from '../../components/SeatingGrid.jsx';
import { Toasts } from '../../components/UI.jsx';
import { exportSeatSlip } from '../../utils/exporters.js';
import { get } from '../../api/client.js';
import { formatDate, formatTime, seatLabel } from '../../utils/helpers.js';

export default function StudentPortal() {
  const { logout } = useApp();
  const navigate = useNavigate();
  // Only this student's own record and published seat come from the server.
  const [me, setMe] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () =>
      get('/student/me')
        .then((r) => alive && (setMe(r), setLoadError('')))
        .catch((e) => alive && e.status !== 401 && setLoadError(e.message));
    load();
    // pick up a newly published allocation without a manual refresh
    const timer = setInterval(load, 60000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const student = me?.student;
  const college = me?.college;
  const mine = me?.seat || null;
  // Privacy: the layout only knows which seats are occupied, never by whom.
  const anonRoom = mine?.room;

  const doLogout = async () => {
    await logout();
    navigate('/student-login', { replace: true });
  };

  if (!me && !loadError) return null;

  if (!student) {
    return (
      <div className="student-shell">
        <div className="student-missing">
          <p>{loadError || 'Your student record could not be found. It may have been removed by the administrator.'}</p>
          <button type="button" className="btn btn-primary" onClick={doLogout}>
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  const exam = mine ? mine.exam : null;

  return (
    <div className="student-shell">
      <header className="student-top no-print">
        <div className="student-brand">
          <BrandMark size={40} />
          <div>
            <h1>Examination Student Seat Allocation System</h1>
            <span>{college?.name ? `${college.name} · Student Portal` : 'Student Portal'}</span>
          </div>
        </div>
        <div className="student-top-actions">
          <button type="button" className="btn btn-white" onClick={() => navigate('/change-password')}>
            <FiKey /> Change Password
          </button>
          <button type="button" className="btn btn-white" onClick={doLogout}>
            <FiLogOut /> Logout
          </button>
        </div>
      </header>

      <main className="student-main">
        <section className="student-hero">
          <span className="student-avatar">
            <FaUserGraduate />
          </span>
          <div className="student-id">
            <span>Welcome,</span>
            <h2>{student.name}</h2>
            <div className="student-tags">
              <span>Reg. No: {student.regNo}</span>
              <span>{student.department}</span>
              <span>
                {student.className} · Section {student.section}
              </span>
              <span>
                Year {student.year} · Sem {student.semester}
              </span>
            </div>
          </div>
        </section>

        {!mine ? (
          <section className="card student-pending">
            <EmptyClassroom size={170} />
            {!me.published ? (
              <>
                <h3>Seat allocation has not been published yet.</h3>
                <p>The examination seating arrangement has not been published yet. Please check again later.</p>
              </>
            ) : (
              <>
                <h3>No seat allocated to you</h3>
                <p>
                  The seating arrangement for <strong>{me.examName}</strong> has been published, but no seat is allocated to your register number. Please contact the
                  examination department.
                </p>
              </>
            )}
          </section>
        ) : (
          <div className="slip" id="seat-slip">
            <div className="print-head print-only-block">
              <h2>{college?.name || 'Examination Student Seat Allocation System'}</h2>
              <p>Examination Seat Slip</p>
            </div>
            <div className="slip-grid">
              <section className="card seat-highlight">
                <div className="big-box big-room">
                  <span>
                    <FiMapPin /> Room Number
                  </span>
                  <strong>{mine.room.roomNo}</strong>
                </div>
                <div className="big-box big-seat">
                  <span>
                    <MdEventSeat /> Seat Number
                  </span>
                  <strong>{String(mine.seat.seatNo).padStart(2, '0')}</strong>
                  <small>{seatLabel(mine.room.roomNo, mine.seat.seatNo)}</small>
                </div>
                <div className="rc-row">
                  <div>
                    <span>Row</span>
                    <b>{mine.seat.row}</b>
                  </div>
                  <div>
                    <span>Column</span>
                    <b>{mine.seat.col}</b>
                  </div>
                  <div>
                    <span>Bench</span>
                    <b>{mine.seat.bench}</b>
                  </div>
                </div>
              </section>

              <section className="card exam-info">
                <header className="card-head card-head-dark">
                  <h2>
                    <FiBookOpen className="card-head-icon" /> Examination Details
                  </h2>
                </header>
                <dl className="detail-list">
                  <div>
                    <dt>Student Name</dt>
                    <dd>{student.name}</dd>
                  </div>
                  <div>
                    <dt>Register Number</dt>
                    <dd>{student.regNo}</dd>
                  </div>
                  <div>
                    <dt>Department</dt>
                    <dd>{student.department}</dd>
                  </div>
                  <div>
                    <dt>Class / Section</dt>
                    <dd>
                      {student.className} / {student.section}
                    </dd>
                  </div>
                  <div>
                    <dt>Examination</dt>
                    <dd>{exam.name}</dd>
                  </div>
                  <div>
                    <dt>Subject</dt>
                    <dd>
                      {exam.subjectName} <span className="chip">{exam.subjectCode}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <FiCalendar /> Date
                    </dt>
                    <dd>{formatDate(exam.date)}</dd>
                  </div>
                  <div>
                    <dt>Session</dt>
                    <dd>{exam.session}</dd>
                  </div>
                  <div>
                    <dt>
                      <FiClock /> Time
                    </dt>
                    <dd>
                      {formatTime(exam.startTime)} – {formatTime(exam.endTime)}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            <section className="card my-layout">
              <header className="card-head">
                <h2>
                  <MdEventSeat className="card-head-icon" /> Your Seat in Room {mine.room.roomNo}
                </h2>
                <div className="legend">
                  <span className="legend-item">
                    <i className="legend-mine" /> Your seat
                  </span>
                  <span className="legend-item">
                    <i className="legend-taken" /> Other seats
                  </span>
                </div>
              </header>
              <div className="card-body">
                <SeatingGrid room={anonRoom} studentsById={{}} privateMode highlightSeatNo={mine.seat.seatNo} />
              </div>
            </section>

            <div className="student-actions no-print">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => exportSeatSlip({ student, seat: mine.seat, room: mine.room, exam, college })}>
                <FiDownload /> Download My Seat Slip
              </button>
              <button type="button" className="btn btn-light btn-lg" onClick={() => window.print()}>
                <FiPrinter /> Print Seat Details
              </button>
              <button type="button" className="btn btn-light btn-lg" onClick={doLogout}>
                <FiLogOut /> Logout
              </button>
            </div>
            <p className="slip-note">
              <FiInfo /> Carry your college ID card and reach the examination hall at least 15 minutes before the examination starts.
            </p>
          </div>
        )}
      </main>
      <Toasts />
    </div>
  );
}
