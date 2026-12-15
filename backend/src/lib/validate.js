import { z } from 'zod';
import { badRequest } from './errors.js';

// Strip control characters (keeps tabs/newlines out of single-line fields).
const clean = (s) => s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();

export const text = (label, max, { required = true } = {}) => {
  let s = z
    .string({ error: `${label} must be text.` })
    .transform(clean)
    .pipe(z.string().max(max, `${label} must be at most ${max} characters.`));
  if (required) s = s.pipe(z.string().min(1, `${label} is required.`));
  return s;
};
const optText = (label, max) => text(label, max, { required: false }).optional().default('');

export const CODE_RE = /^[A-Za-z0-9\-_/]{3,20}$/;
const code = (label) =>
  text(label, 20)
    .pipe(z.string().regex(CODE_RE, `${label} must be 3–20 letters or digits.`))
    .transform((s) => s.toUpperCase());

export const email = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required.')
  .max(254, 'Email is too long.')
  .pipe(z.email('Enter a valid email address.'));

const optEmail = z
  .union([z.literal(''), z.null(), email])
  .optional()
  .transform((v) => v || null);

export const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain at least one letter and one number.');

const int = (label, min, max) =>
  z.coerce
    .number({ error: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`);

const clientId = (prefix) =>
  z
    .string()
    .regex(new RegExp(`^${prefix}_[A-Za-z0-9_]{4,64}$`))
    .optional();

// ------------------------------------------------------------------ college --
export const collegeSchema = z.object({
  name: text('College name', 150),
  code: text('College code', 30),
  address: text('Address', 300),
  academicYear: text('Academic year', 12).pipe(z.string().regex(/^\d{4}\s*[-–]\s*\d{2,4}$/, 'Use the format 2026-2027 or 2026-27.')),
  deptName: text('Examination department name', 150),
  deptHead: optText('Controller / Head', 100),
  deptEmail: optEmail,
  deptPhone: optText('Phone', 20).pipe(z.string().regex(/^([+\d\s-]{7,15})?$/, 'Enter a valid phone number.')),
});

// ------------------------------------------------------------------ faculty --
export const facultySchema = z.object({
  name: text('Faculty name', 100),
  facultyId: code('Faculty ID'),
  department: text('Department', 100),
  email,
  assignedClass: optText('Assigned class', 50),
  assignedSection: optText('Assigned section', 5).transform((s) => s.toUpperCase()),
});

// ----------------------------------------------------------------- students --
export const studentSchema = z.object({
  name: text('Student name', 100),
  regNo: code('Register number'),
  email: optEmail,
  department: text('Department', 100),
  className: text('Class name', 50),
  year: text('Year', 2).pipe(z.string().regex(/^[1-6]$/, 'Year must be between 1 and 6.')),
  semester: text('Semester', 2).pipe(z.string().regex(/^([1-9]|1[0-2])$/, 'Semester must be between 1 and 12.')),
  section: text('Section', 5)
    .pipe(z.string().regex(/^[A-Za-z0-9]+$/, 'Section must be letters or digits.'))
    .transform((s) => s.toUpperCase()),
});

// -------------------------------------------------------------------- exams --
const time = (label) => z.string({ error: `${label} is required.` }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label} must be a valid time.`);

export const examSchema = z
  .object({
    name: text('Examination name', 150),
    subjectName: text('Subject name', 150),
    subjectCode: text('Subject code', 30).transform((s) => s.toUpperCase()),
    date: z
      .string({ error: 'Examination date is required.' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Examination date is required.')
      .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), 'Enter a valid date.'),
    session: z.enum(['Morning', 'Afternoon'], { error: 'Session must be Morning or Afternoon.' }),
    startTime: time('Start time'),
    endTime: time('End time'),
    classes: z
      .array(
        z.object({
          id: clientId('ec'),
          className: text('Class name', 50),
          department: optText('Department', 100),
          year: optText('Year', 10),
          section: text('Section', 5).transform((s) => s.toUpperCase()),
          count: int('Student count', 0, 100000).optional().default(0),
        }),
        { error: 'Participating classes are required.' },
      )
      .min(1, 'Add at least one participating class.')
      .max(30, 'At most 30 classes can participate.'),
  })
  .superRefine((e, ctx) => {
    if (e.endTime <= e.startTime) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End time must be after start time.' });
    const seen = new Set();
    e.classes.forEach((c, i) => {
      const k = `${c.className.toUpperCase()}||${c.section}`;
      if (seen.has(k)) ctx.addIssue({ code: 'custom', path: ['classes', i], message: `${c.className} – ${c.section} is listed twice.` });
      seen.add(k);
    });
  });

// -------------------------------------------------------------------- rooms --
export const roomsSchema = z
  .array(
    z
      .object({
        id: clientId('room'),
        roomNo: text('Room number', 20),
        rows: int('Rows', 1, 30),
        cols: int('Columns', 1, 12),
        benches: int('Benches', 1, 360),
        perBench: int('Students per bench', 1, 4),
        maxCapacity: z
          .union([z.literal(''), z.null(), int('Max capacity', 0, 1440)])
          .optional()
          .transform((v) => (v === '' || v == null ? null : v)),
      })
      .superRefine((r, ctx) => {
        if (r.benches > r.rows * r.cols) ctx.addIssue({ code: 'custom', path: ['benches'], message: `Room ${r.roomNo}: benches cannot exceed rows × columns (${r.rows * r.cols}).` });
      }),
  )
  .max(50, 'At most 50 rooms are supported.')
  .superRefine((rooms, ctx) => {
    const seen = new Set();
    rooms.forEach((r, i) => {
      const k = r.roomNo.toUpperCase();
      if (seen.has(k)) ctx.addIssue({ code: 'custom', path: [i, 'roomNo'], message: `Room number ${r.roomNo} is used twice.` });
      seen.add(k);
    });
  });

/** Validate `data` against `schema`; throws a 400 with readable messages. */
export function parse(schema, data) {
  const res = schema.safeParse(data);
  if (res.success) return res.data;
  const fields = {};
  res.error.issues.forEach((i) => {
    const k = i.path.join('.') || '_';
    if (!fields[k]) fields[k] = i.message;
  });
  throw badRequest(res.error.issues[0]?.message || 'Invalid input.', { fields });
}
