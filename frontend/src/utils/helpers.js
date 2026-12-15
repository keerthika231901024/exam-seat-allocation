export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export const norm = (v) => String(v ?? '').trim().toUpperCase();

/** Key that identifies a class + section group of students. */
export const groupKey = (className, section) => `${norm(className)}||${norm(section)}`;
export const studentGroupKey = (s) => groupKey(s.className, s.section);
export const groupLabel = (key) => {
  const [c, s] = String(key).split('||');
  return s ? `${c} – Sec ${s}` : c;
};

export const GROUP_COLORS = [
  { bg: '#dbeafe', border: '#2563eb', text: '#1e3a8a' },
  { bg: '#dcfce7', border: '#16a34a', text: '#14532d' },
  { bg: '#fef3c7', border: '#d97706', text: '#78350f' },
  { bg: '#f3e8ff', border: '#9333ea', text: '#581c87' },
  { bg: '#fee2e2', border: '#dc2626', text: '#7f1d1d' },
  { bg: '#cffafe', border: '#0891b2', text: '#164e63' },
  { bg: '#fce7f3', border: '#db2777', text: '#831843' },
  { bg: '#e0e7ff', border: '#4f46e5', text: '#312e81' },
  { bg: '#ecfccb', border: '#65a30d', text: '#365314' },
  { bg: '#ffedd5', border: '#ea580c', text: '#7c2d12' },
];
export const colorFor = (groups, key) => {
  const i = groups.indexOf(key);
  return GROUP_COLORS[(i < 0 ? 0 : i) % GROUP_COLORS.length];
};

export const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
};

export const formatDateTime = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '—' };
  return {
    date: d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-'),
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
  };
};

export const formatTime = (t) => {
  if (!t) return '—';
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return t;
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${String(((h + 11) % 12) + 1).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${ampm}`;
};

export const seatLabel = (roomNo, seatNo) => `${roomNo}-${String(seatNo).padStart(2, '0')}`;

export const toInt = (v, min = 0) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? min : Math.max(min, n);
};
