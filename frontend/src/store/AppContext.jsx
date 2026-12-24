import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { emptyData } from './initialState.js';
import { uid } from '../utils/helpers.js';
import { roomCapacity } from '../utils/allocation.js';
import { ApiError, api, get, post, setUnauthorizedHandler } from '../api/client.js';

const AppContext = createContext(null);

/** Turn an API error into the { ok:false } shape the pages use. */
const failure = (e) => ({ ok: false, error: e.message, fields: e instanceof ApiError ? e.fields : {}, code: e.code, status: e.status });

export function AppProvider({ children }) {
  const [data, setData] = useState(emptyData);
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false); // session check finished
  const [emailReset, setEmailReset] = useState(false); // "Forgot password" emails available
  const [toasts, setToasts] = useState([]);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const toast = useCallback((message, type = 'success') => {
    const id = uid('t');
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const loadData = useCallback(async (user = sessionRef.current) => {
    // students only read their own seat; a temporary password must be changed first
    if (!user || user.role === 'student' || user.mustChangePassword) return;
    setData({ ...emptyData(), ...(await get('/data')) });
  }, []);

  // restore an existing session after a refresh
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me = await get('/auth/me');
        if (!alive) return;
        setEmailReset(!!me.emailReset);
        setSession(me.user);
        await loadData(me.user);
      } catch (e) {
        if (alive) toast(e.message, 'error');
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadData, toast]);

  // session expired on the server (idle timeout, password reset, account removed …)
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!sessionRef.current) return;
      setSession(null);
      setData(emptyData());
      toast('Your session has ended. Please sign in again.', 'info');
    });
    return () => setUnauthorizedHandler(null);
  }, [toast]);

  // ---------- authentication ----------
  const login = useCallback(
    async (role, email, password) => {
      try {
        const res = await post('/auth/login', { role, email, password });
        setSession(res.user);
        await loadData(res.user);
        return { ok: true, user: res.user };
      } catch (e) {
        return failure(e);
      }
    },
    [loadData],
  );

  /** Change the signed-in user's own password (required after the first login). */
  const changePassword = useCallback(
    async (currentPassword, newPassword) => {
      try {
        const res = await post('/auth/change-password', { currentPassword, newPassword });
        setSession(res.user);
        await loadData(res.user);
        return { ok: true, ...res };
      } catch (e) {
        return failure(e);
      }
    },
    [loadData],
  );

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout');
    } catch {
      /* the local session is cleared regardless */
    }
    setSession(null);
    setData(emptyData());
  }, []);

  /** Call an API that returns { data } and replace the local dataset with it. */
  const mutate = useCallback(async (method, url, body) => {
    try {
      const res = await api(method, url, body);
      if (res.data) setData({ ...emptyData(), ...res.data });
      return { ok: true, ...res };
    } catch (e) {
      return failure(e);
    }
  }, []);

  // ---------- college / faculty / students ----------
  const saveCollege = (college) => mutate('PUT', '/college', college);
  const saveFaculty = (f) => (f.id ? mutate('PUT', `/faculty/${encodeURIComponent(f.id)}`, f) : mutate('POST', '/faculty', f));
  const deleteFaculty = (id) => mutate('DELETE', `/faculty/${encodeURIComponent(id)}`);
  const saveStudent = (s) => (s.id ? mutate('PUT', `/students/${encodeURIComponent(s.id)}`, s) : mutate('POST', '/students', s));
  const deleteStudent = (id) => mutate('DELETE', `/students/${encodeURIComponent(id)}`);
  const importStudents = (rows) => mutate('POST', '/students/import', { rows });
  const importFaculty = (rows) => mutate('POST', '/faculty/import', { rows });

  // ---------- exams ----------
  const saveExam = async (exam) => {
    const res = exam.id ? await mutate('PUT', `/exams/${encodeURIComponent(exam.id)}`, exam) : await mutate('POST', '/exams', exam);
    if (res.ok) res.exam = res.data.exams.find((e) => e.id === res.id) || null;
    return res;
  };
  const deleteExam = (id) => mutate('DELETE', `/exams/${encodeURIComponent(id)}`);
  const setActiveExam = (id) => mutate('PUT', '/exams-active', { examId: id });

  // ---------- rooms ----------
  const saveRooms = (rooms) => mutate('PUT', '/rooms', { rooms });

  // ---------- allocation ----------
  const generateAllocation = (examId, groups, roomIds) => mutate('POST', '/allocation/generate', { examId, groups, roomIds });
  const editSeats = (changes, action) => mutate('PUT', '/allocation/seats', { changes, action });
  const publishAllocation = (published) => mutate('POST', '/allocation/publish', { published });
  const clearAllocation = () => mutate('DELETE', '/allocation');

  // ---------- settings / administration ----------
  const saveSettings = (settings) => mutate('PUT', '/settings', settings);
  const restoreBackup = (backup) => mutate('POST', '/admin/restore', backup);
  const clearAll = () => mutate('POST', '/admin/clear', { confirm: true });

  const value = useMemo(
    () => ({
      data,
      session,
      ready,
      emailReset,
      changePassword,
      toasts,
      toast,
      login,
      logout,
      reload: loadData,
      saveCollege,
      saveFaculty,
      deleteFaculty,
      saveStudent,
      deleteStudent,
      importStudents,
      importFaculty,
      saveExam,
      deleteExam,
      setActiveExam,
      saveRooms,
      generateAllocation,
      editSeats,
      publishAllocation,
      clearAllocation,
      saveSettings,
      restoreBackup,
      clearAll,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, session, ready, emailReset, toasts],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);

/** Derived numbers shared by the dashboards (all from database values). */
export function useStats() {
  const { data } = useApp();
  return useMemo(() => {
    const benches = data.rooms.reduce((a, r) => a + roomCapacity(r).benches, 0);
    const capacity = data.rooms.reduce((a, r) => a + roomCapacity(r).capacity, 0);
    const ids = new Set(data.students.map((s) => s.id));
    const allocated = data.allocation
      ? data.allocation.rooms.reduce((a, r) => a + r.seats.filter((s) => s.studentId && ids.has(s.studentId)).length, 0)
      : 0;
    return {
      students: data.students.length,
      faculty: data.facultyCount ?? data.faculty.length,
      rooms: data.rooms.length,
      benches,
      capacity,
      allocated,
      unallocated: data.students.length - allocated,
    };
  }, [data]);
}
