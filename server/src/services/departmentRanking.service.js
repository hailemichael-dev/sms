import mongoose from 'mongoose';
import { Department, Program, AcademicYear, Batch } from '../models/AcademicStructure.js';
import { CourseOffering } from '../models/Offering.js';
import { Student } from '../models/Student.js';
import { Result } from '../models/Records.js';
import { AppError } from '../utils/AppError.js';
import { ownFilter } from './registrar.helpers.js';
import { activeProgramIdsForTeacher, programAssignmentPrograms } from './teacherAccess.service.js';
import { studentName } from './teacherScope.service.js';
import { buildExport } from './export.service.js';
import { applyRepeatPolicy, getGradingPolicy } from './grading.service.js';

const ROUND2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

export async function getAuthorizedDepartments(teacherId) {
  const [progIds, assignedProgIds, offeringDepts] = await Promise.all([
    activeProgramIdsForTeacher(teacherId),
    programAssignmentPrograms(teacherId),
    CourseOffering.find(ownFilter({ teacher: teacherId })).distinct('department'),
  ]);

  const allProgIds = [...new Set([...progIds, ...assignedProgIds])];
  const programs = allProgIds.length
    ? await Program.find(ownFilter({ _id: { $in: allProgIds }, active: { $ne: false } }))
        .select('code name department qualificationType')
        .lean()
    : [];

  const deptIdSet = new Set([
    ...offeringDepts.map(String),
    ...programs.map((p) => String(p.department)),
  ]);

  if (!deptIdSet.size) return [];

  const departments = await Department.find(
    ownFilter({ _id: { $in: [...deptIdSet] }, active: { $ne: false } }),
  )
    .select('code name description')
    .sort({ name: 1 })
    .lean();

  const progsByDept = new Map();
  for (const p of programs) {
    const key = String(p.department);
    if (!progsByDept.has(key)) progsByDept.set(key, []);
    progsByDept.get(key).push({ id: String(p._id), code: p.code, name: p.name, qualificationType: p.qualificationType });
  }

  return departments.map((d) => ({
    id: String(d._id),
    code: d.code,
    name: d.name,
    description: d.description || '',
    programs: progsByDept.get(String(d._id)) || [],
  }));
}

export async function getDepartmentRanking(teacherId, query = {}) {
  const departments = await getAuthorizedDepartments(teacherId);
  if (!departments.length) {
    return {
      departments: [],
      selectedDepartment: null,
      stats: {
        totalStudents: 0,
        rankedCount: 0,
        incompleteCount: 0,
        highestAverage: null,
        departmentAverage: null,
        lowestAverage: null,
      },
      ranked: [],
      incomplete: [],
      filters: { academicYears: [], terms: [], programs: [], levels: [], batches: [] },
    };
  }

  let selectedDept = departments[0];
  if (query.departmentId) {
    const found = departments.find((d) => d.id === String(query.departmentId));
    if (!found) {
      throw new AppError(403, 'DEPARTMENT_FORBIDDEN', 'You are not authorized to view rankings for that department.');
    }
    selectedDept = found;
  }

  const deptObjId = new mongoose.Types.ObjectId(selectedDept.id);

  // Build filter metadata for this department
  const [deptPrograms, deptBatches, academicYears] = await Promise.all([
    Program.find(ownFilter({ department: deptObjId, active: { $ne: false } }))
      .select('code name qualificationType')
      .sort({ name: 1 })
      .lean(),
    Batch.find(ownFilter({ department: deptObjId }))
      .select('code name category program currentLevel')
      .sort({ code: 1 })
      .lean(),
    AcademicYear.find(ownFilter({})).select('label isCurrent status').sort({ startDate: -1 }).lean(),
  ]);

  // Student query for selected department
  const studentFilter = {
    department: deptObjId,
    studentStatus: { $nin: ['archived'] },
  };
  if (query.program) studentFilter.program = query.program;
  if (query.level) studentFilter.level = Number(query.level);
  if (query.batch) studentFilter.batch = query.batch;
  if (query.category && ['regular', 'extension'].includes(query.category)) {
    studentFilter.studentCategory = query.category;
  }

  const students = await Student.find(ownFilter(studentFilter))
    .select('studentId firstName middleName lastName fullName department program batch level studentCategory studentStatus')
    .populate('department', 'code name')
    .populate('program', 'code name qualificationType')
    .populate('batch', 'code name category')
    .lean();

  const studentIds = students.map((s) => s._id);

  // Official ranking uses PUBLISHED final course results ONLY (excludes draft, submitted, under_review, approved, rejected).
  const resultFilter = {
    student: { $in: studentIds },
    status: 'published',
  };
  if (query.academicYear) resultFilter.academicYear = query.academicYear;
  if (query.term) resultFilter.term = query.term;

  const [publishedResults, allTerms, gradingPolicy] = await Promise.all([
    studentIds.length
      ? Result.find(ownFilter(resultFilter))
          .select('student course creditHours totalMark gradePoint includeInGpa term academicYear publishedAt updatedAt')
          .lean()
      : [],
    studentIds.length
      ? Result.find(ownFilter({ student: { $in: studentIds }, status: 'published' })).distinct('term')
      : [],
    getGradingPolicy().catch(() => null),
  ]);
  const repeatPolicy = gradingPolicy?.repeatPolicy ?? 'all';

  const resultsByStudent = new Map();
  for (const r of publishedResults) {
    const sid = String(r.student);
    if (!resultsByStudent.has(sid)) resultsByStudent.set(sid, []);
    resultsByStudent.get(sid).push(r);
  }

  const search = String(query.search || '').trim().toLowerCase();
  const rankedPool = [];
  const incompletePool = [];

  for (const student of students) {
    const fullName = student.fullName || studentName(student);
    if (search && !`${fullName} ${student.studentId}`.toLowerCase().includes(search)) continue;

    const rawStudentResults = (resultsByStudent.get(String(student._id)) || []).filter(
      (r) =>
        typeof r.totalMark === 'number' &&
        !Number.isNaN(r.totalMark) &&
        Number(r.creditHours || 0) > 0,
    );
    const studentResults = applyRepeatPolicy(rawStudentResults, repeatPolicy);

    const baseRow = {
      studentId: String(student._id),
      studentNumber: student.studentId || '',
      studentName: fullName,
      department: student.department?.name || selectedDept.name,
      program: student.program ? [student.program.code, student.program.name].filter(Boolean).join(' · ') : '',
      programCode: student.program?.code || '',
      level: student.level ?? null,
      batch: student.batch ? [student.batch.code, student.batch.name].filter(Boolean).join(' · ') : '',
      category: student.studentCategory || 'regular',
    };

    if (!studentResults.length) {
      incompletePool.push({
        ...baseRow,
        rank: null,
        completedCourses: 0,
        totalCredits: 0,
        overallAverage: null,
        gpa: null,
        incomplete: true,
        reason: 'No published official course results for selected filters',
      });
      continue;
    }

    let weightedMarkSum = 0;
    let totalCredits = 0;
    let qualityPoints = 0;
    let gpaCredits = 0;

    for (const r of studentResults) {
      const ch = Number(r.creditHours);
      weightedMarkSum += Number(r.totalMark) * ch;
      totalCredits += ch;
      if (r.includeInGpa !== false && typeof r.gradePoint === 'number' && !Number.isNaN(r.gradePoint)) {
        qualityPoints += Number(r.gradePoint) * ch;
        gpaCredits += ch;
      }
    }

    rankedPool.push({
      ...baseRow,
      rank: null,
      completedCourses: studentResults.length,
      totalCredits: ROUND2(totalCredits),
      overallAverage: totalCredits > 0 ? ROUND2(weightedMarkSum / totalCredits) : null,
      gpa: gpaCredits > 0 ? ROUND2(qualityPoints / gpaCredits) : null,
      incomplete: false,
    });
  }

  // Deterministic tie sorting: average DESC, GPA DESC, totalCredits DESC, studentNumber ASC
  rankedPool.sort((a, b) => {
    const avgDiff = (b.overallAverage ?? -1) - (a.overallAverage ?? -1);
    if (Math.abs(avgDiff) > 0.0001) return avgDiff;
    const gpaDiff = (b.gpa ?? -1) - (a.gpa ?? -1);
    if (Math.abs(gpaDiff) > 0.0001) return gpaDiff;
    const credDiff = (b.totalCredits ?? 0) - (a.totalCredits ?? 0);
    if (Math.abs(credDiff) > 0.0001) return credDiff;
    return a.studentNumber.localeCompare(b.studentNumber);
  });

  // Standard competition ranking (1, 1, 3) when overallAverage and GPA match
  for (let i = 0; i < rankedPool.length; i += 1) {
    if (i === 0) {
      rankedPool[i].rank = 1;
    } else {
      const prev = rankedPool[i - 1];
      const curr = rankedPool[i];
      if (prev.overallAverage === curr.overallAverage && prev.gpa === curr.gpa) {
        curr.rank = prev.rank;
      } else {
        curr.rank = i + 1;
      }
    }
  }

  incompletePool.sort((a, b) => a.studentNumber.localeCompare(b.studentNumber));

  const avgs = rankedPool.map((r) => r.overallAverage).filter((v) => v !== null);
  const stats = {
    totalStudents: rankedPool.length + incompletePool.length,
    rankedCount: rankedPool.length,
    incompleteCount: incompletePool.length,
    highestAverage: avgs.length ? ROUND2(Math.max(...avgs)) : null,
    departmentAverage: avgs.length ? ROUND2(avgs.reduce((s, v) => s + v, 0) / avgs.length) : null,
    lowestAverage: avgs.length ? ROUND2(Math.min(...avgs)) : null,
  };

  const levelSet = [...new Set(students.map((s) => s.level).filter((l) => Number.isInteger(l)))].sort((a, b) => a - b);

  return {
    departments,
    selectedDepartment: selectedDept,
    stats,
    ranked: rankedPool,
    incomplete: incompletePool,
    filters: {
      academicYears: academicYears.map((y) => ({ id: String(y._id), label: y.label, isCurrent: Boolean(y.isCurrent) })),
      terms: [...new Set(allTerms.filter(Boolean))].sort(),
      programs: deptPrograms.map((p) => ({ id: String(p._id), code: p.code, name: p.name })),
      levels: levelSet,
      batches: deptBatches.map((b) => ({ id: String(b._id), code: b.code, name: b.name, category: b.category })),
    },
  };
}

export async function exportDepartmentRanking(teacherId, query = {}, format = 'xlsx') {
  const data = await getDepartmentRanking(teacherId, query);
  const deptName = data.selectedDepartment?.name || 'Department';
  const columns = [
    { key: 'rank', header: 'Rank', width: 8 },
    { key: 'studentNumber', header: 'Student ID', width: 16 },
    { key: 'studentName', header: 'Student Name', width: 28 },
    { key: 'programCode', header: 'Programme', width: 14 },
    { key: 'level', header: 'Level', width: 8 },
    { key: 'batch', header: 'Batch', width: 14 },
    { key: 'completedCourses', header: 'Courses', width: 10 },
    { key: 'totalCredits', header: 'Credits', width: 10 },
    { key: 'overallAverage', header: 'Weighted Avg', width: 14 },
    { key: 'gpa', header: 'GPA', width: 10 },
    { key: 'status', header: 'Record Status', width: 14 },
  ];

  const rows = [
    ...data.ranked.map((r) => ({
      ...r,
      status: 'OFFICIAL',
    })),
    ...data.incomplete.map((r) => ({
      ...r,
      rank: '—',
      overallAverage: '—',
      gpa: '—',
      status: 'INCOMPLETE',
    })),
  ];

  return buildExport({
    format,
    filenamePrefix: `department-ranking-${data.selectedDepartment?.code || 'dept'}`,
    title: `Department Ranking — ${deptName}`,
    subtitle: 'Official published course results · Credit-hour-weighted average',
    summary: [
      { label: 'Total Students', value: data.stats.totalStudents },
      { label: 'Ranked', value: data.stats.rankedCount },
      { label: 'Incomplete', value: data.stats.incompleteCount },
      { label: 'Department Avg', value: data.stats.departmentAverage ?? '—' },
    ],
    columns,
    rows,
  });
}
