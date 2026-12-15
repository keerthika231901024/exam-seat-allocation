// Empty application state used before data arrives from the server.
// There is intentionally no sample or demonstration data.
export const emptyData = () => ({
  college: null,
  faculty: [],
  facultyCount: 0,
  students: [],
  exams: [],
  activeExamId: null,
  rooms: [],
  allocation: null,
  activities: [],
  settings: { autoPublish: false, separationMode: 'class-section' },
  accounts: null,
});
