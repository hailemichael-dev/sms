import PDFDocument from 'pdfkit';
import { getSettings } from './settings.service.js';
import { formatAnswerText, formatCorrectAnswerText } from './quizScoring.service.js';

const TZ = 'Africa/Addis_Ababa';

function fmtDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date) + ' EAT';
}

function safe(value) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
}

export async function generateStudentQuizResultPdf({ quiz, attempt, offering }) {
  let institutionName = 'College Management System';
  let institutionAddress = '';
  try {
    const settings = await getSettings();
    institutionName = settings?.institution?.name || institutionName;
    institutionAddress = [settings?.institution?.city, settings?.institution?.country].filter(Boolean).join(', ');
  } catch {
    // keep default heading if settings unavailable
  }

  const showAnswers = Boolean(quiz.showCorrectAnswers);
  const showResults = quiz.showResultsImmediately !== false || attempt.status !== 'in_progress';
  const courseCode = offering?.course?.code || '';
  const courseTitle = offering?.course?.title || '';
  const teacherName = offering?.teacher?.name || offering?.teacher?.email || 'Instructor';

  const doc = new PDFDocument({
    size: 'A4',
    margin: 42,
    bufferPages: true,
    info: {
      Title: `Quiz Result - ${quiz.title} - ${attempt.studentNumber}`,
      Author: institutionName,
      Creator: 'SMS Online Examination System',
    },
  });

  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const pageWidth = doc.page.width - 84;
  const bottom = doc.page.height - 50;

  // Header band
  doc.rect(42, 42, pageWidth, 68).fill('#312E81');
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#FFFFFF').text(safe(institutionName), 58, 56, { width: pageWidth - 150 });
  if (institutionAddress) {
    doc.font('Helvetica').fontSize(9).fillColor('#CBD5E1').text(safe(institutionAddress), 58, 76, { width: pageWidth - 150 });
  }
  doc.font('Helvetica').fontSize(9).fillColor('#E0E7FF').text('OFFICIAL EXAMINATION RESULT REPORT', 58, 91, { width: pageWidth - 150 });

  // Status badge inside header
  if (showResults) {
    const badgeColor = attempt.passed ? '#10B981' : '#EF4444';
    const badgeText = attempt.passed ? 'PASS' : 'FAIL';
    doc.roundedRect(42 + pageWidth - 96, 58, 80, 32, 6).fill(badgeColor);
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#FFFFFF').text(badgeText, 42 + pageWidth - 96, 68, {
      width: 80,
      align: 'center',
    });
  }

  let y = 128;

  // Quiz & Student metadata box
  doc.roundedRect(42, y, pageWidth, 92, 6).fillAndStroke('#F8FAFC', '#E2E8F0');
  const col1X = 56;
  const col2X = 42 + pageWidth / 2 + 8;

  const drawField = (label, value, x, fy, w = pageWidth / 2 - 28) => {
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(label.toUpperCase(), x, fy, { width: w });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(safe(value || '—'), x, fy + 10, { width: w, ellipsis: true });
  };

  drawField('Student Name', attempt.studentName, col1X, y + 10);
  drawField('Student ID', attempt.studentNumber, col2X, y + 10);
  drawField('Course', `${courseCode}${courseTitle ? ' · ' + courseTitle : ''}`, col1X, y + 38);
  drawField('Instructor', teacherName, col2X, y + 38);
  drawField('Quiz Title', quiz.title, col1X, y + 66);
  drawField('Submitted', fmtDate(attempt.submittedAt), col2X, y + 66);

  y += 108;

  // Summary metrics
  if (showResults) {
    const boxes = [
      ['Marks Earned', `${attempt.earnedMarks ?? 0} / ${attempt.maxMarks}`],
      ['Percentage', `${attempt.percentage ?? 0}%`],
      ['Pass Mark', `${attempt.passMarks}`],
      ['Status', attempt.passed ? 'PASS' : 'FAIL'],
    ];
    const boxGap = 10;
    const boxW = (pageWidth - boxGap * (boxes.length - 1)) / boxes.length;
    boxes.forEach(([label, val], idx) => {
      const bx = 42 + idx * (boxW + boxGap);
      doc.roundedRect(bx, y, boxW, 46, 5).fillAndStroke('#FFFFFF', '#CBD5E1');
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(label.toUpperCase(), bx + 8, y + 9, { width: boxW - 16, align: 'center' });
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor(idx === 3 ? (attempt.passed ? '#059669' : '#DC2626') : '#312E81')
        .text(val, bx + 8, y + 22, { width: boxW - 16, align: 'center' });
    });
    y += 62;

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#475569')
      .text(
        `Correct: ${attempt.correctCount ?? 0}   |   Partial: ${attempt.partialCount ?? 0}   |   Incorrect: ${attempt.incorrectCount ?? 0}   |   Unanswered: ${attempt.unansweredCount ?? 0}`,
        42,
        y,
        { width: pageWidth, align: 'center' },
      );
    y += 22;
  } else {
    doc.roundedRect(42, y, pageWidth, 40, 5).fillAndStroke('#FEF3C7', '#FDE68A');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#92400E').text(
      'Your submission has been recorded. Detailed scores will be released by your instructor.',
      54,
      y + 14,
      { width: pageWidth - 24, align: 'center' },
    );
    y += 56;
  }

  // Per-question breakdown
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Question Breakdown', 42, y);
  y += 18;

  const snapById = new Map((attempt.questionSnapshot || []).map((q) => [String(q.id), q]));
  const resultById = new Map((attempt.questionResults || []).map((r) => [String(r.questionId), r]));
  const answerById = new Map((attempt.answers || []).map((a) => [String(a.questionId), a]));
  const order = (attempt.questionOrder || []).length ? attempt.questionOrder : (attempt.questionSnapshot || []).map((q) => q.id);

  order.forEach((qid, idx) => {
    const q = snapById.get(String(qid));
    if (!q) return;
    const res = resultById.get(String(qid));
    const ans = answerById.get(String(qid));

    const yourAnswerText = formatAnswerText(q, ans);
    const correctText = showAnswers ? formatCorrectAnswerText(q) : null;
    const statusLabel = res ? res.status.toUpperCase() : 'RECORDED';
    const marksLabel = showResults && res ? `${res.earnedMarks} / ${res.maxMarks} marks` : `${q.marks} marks`;

    const qText = `Q${idx + 1}. ${safe(q.text)}`;
    doc.font('Helvetica-Bold').fontSize(9);
    const qH = doc.heightOfString(qText, { width: pageWidth - 110 });
    doc.font('Helvetica').fontSize(8.5);
    const aH = doc.heightOfString(`Your answer: ${safe(yourAnswerText)}`, { width: pageWidth - 24 });
    const cH = correctText ? doc.heightOfString(`Correct answer: ${safe(correctText)}`, { width: pageWidth - 24 }) + 4 : 0;
    const cardH = Math.max(46, qH + aH + cH + 26);

    if (y + cardH > bottom) {
      doc.addPage();
      y = 42;
    }

    const borderColor = !showResults
      ? '#E2E8F0'
      : res?.status === 'correct'
        ? '#A7F3D0'
        : res?.status === 'partial'
          ? '#FDE68A'
          : '#FECACA';
    const bgColor = !showResults
      ? '#FFFFFF'
      : res?.status === 'correct'
        ? '#F0FDF4'
        : res?.status === 'partial'
          ? '#FFFBEB'
          : '#FEF2F2';

    doc.roundedRect(42, y, pageWidth, cardH, 4).fillAndStroke(bgColor, borderColor);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A').text(qText, 52, y + 8, { width: pageWidth - 116 });
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(
        !showResults
          ? '#475569'
          : res?.status === 'correct'
            ? '#059669'
            : res?.status === 'partial'
              ? '#B45309'
              : '#DC2626',
      )
      .text(showResults ? `${statusLabel} (${marksLabel})` : marksLabel, 42 + pageWidth - 108, y + 8, {
        width: 98,
        align: 'right',
      });

    let innerY = y + 12 + qH;
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`Your answer: ${safe(yourAnswerText)}`, 52, innerY, {
      width: pageWidth - 24,
    });
    innerY += aH + 3;

    if (correctText) {
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#065F46').text(`Correct answer: ${safe(correctText)}`, 52, innerY, {
        width: pageWidth - 24,
      });
    }

    y += cardH + 7;
  });

  // Footer with page numbers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.font('Helvetica').fontSize(7.5).fillColor('#94A3B8').text(
      `Attempt ID: ${attempt._id}  ·  Generated ${fmtDate(new Date())}  ·  Page ${i + 1} of ${range.count}`,
      42,
      doc.page.height - 30,
      { width: pageWidth, align: 'center' },
    );
  }

  doc.end();
  return done;
}
