const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function isQuestionAnswered(question, answer) {
  if (!answer) return false;
  if (question.type === 'mcq_single' || question.type === 'mcq_multiple') {
    return Array.isArray(answer.selectedOptionIds) && answer.selectedOptionIds.length > 0;
  }
  if (question.type === 'true_false') {
    return typeof answer.booleanAnswer === 'boolean';
  }
  if (question.type === 'matching') {
    return Array.isArray(answer.matchingAnswers) && answer.matchingAnswers.length > 0;
  }
  return false;
}

export function scoreQuestion(question, answer) {
  const maxMarks = round2(Number(question.marks || 0));
  const answered = isQuestionAnswered(question, answer);

  if (!answered) {
    return {
      questionId: question.id,
      earnedMarks: 0,
      maxMarks,
      status: 'unanswered',
      selectedOptionIds: [],
      booleanAnswer: null,
      matchingAnswers: [],
    };
  }

  if (question.type === 'mcq_single') {
    const selected = [...new Set((answer.selectedOptionIds || []).map(String))];
    const expected = [...new Set((question.correctOptionIds || []).map(String))];
    const isCorrect = selected.length === 1 && expected.length === 1 && selected[0] === expected[0];
    return {
      questionId: question.id,
      earnedMarks: isCorrect ? maxMarks : 0,
      maxMarks,
      status: isCorrect ? 'correct' : 'incorrect',
      selectedOptionIds: selected,
      booleanAnswer: null,
      matchingAnswers: [],
    };
  }

  if (question.type === 'mcq_multiple') {
    const selected = [...new Set((answer.selectedOptionIds || []).map(String))].sort();
    const expected = [...new Set((question.correctOptionIds || []).map(String))].sort();
    const exactMatch =
      selected.length === expected.length && selected.every((val, idx) => val === expected[idx]);
    return {
      questionId: question.id,
      earnedMarks: exactMatch ? maxMarks : 0,
      maxMarks,
      status: exactMatch ? 'correct' : 'incorrect',
      selectedOptionIds: selected,
      booleanAnswer: null,
      matchingAnswers: [],
    };
  }

  if (question.type === 'true_false') {
    const isCorrect = answer.booleanAnswer === question.correctBoolean;
    return {
      questionId: question.id,
      earnedMarks: isCorrect ? maxMarks : 0,
      maxMarks,
      status: isCorrect ? 'correct' : 'incorrect',
      selectedOptionIds: [],
      booleanAnswer: answer.booleanAnswer,
      matchingAnswers: [],
    };
  }

  if (question.type === 'matching') {
    const pairs = question.matchingPairs || [];
    const expectedByLeft = new Map(pairs.map((p) => [String(p.id), p]));
    const seenLeft = new Set();
    const seenRight = new Set();
    const cleaned = [];
    for (const item of answer.matchingAnswers || []) {
      const leftId = String(item?.leftId || '');
      const rightKey = String(item?.rightKey || '');
      if (!leftId || !rightKey || seenLeft.has(leftId) || !expectedByLeft.has(leftId)) continue;
      // Enforce one-use-per-answer on matching Column B
      if (seenRight.has(rightKey)) continue;
      seenLeft.add(leftId);
      seenRight.add(rightKey);
      cleaned.push({ leftId, rightKey });
    }
    const totalPairs = pairs.length;
    if (totalPairs === 0) {
      return {
        questionId: question.id,
        earnedMarks: 0,
        maxMarks,
        status: 'unanswered',
        selectedOptionIds: [],
        booleanAnswer: null,
        matchingAnswers: cleaned,
      };
    }

    const hasPairMarks = pairs.every((p) => typeof p.marks === 'number' && p.marks > 0);
    let matchedCount = 0;
    let earnedFromPairs = 0;
    for (const item of cleaned) {
      const pair = expectedByLeft.get(item.leftId);
      if (pair && String(pair.rightKey) === item.rightKey) {
        matchedCount += 1;
        earnedFromPairs += hasPairMarks ? Number(pair.marks) : maxMarks / totalPairs;
      }
    }

    if (matchedCount === totalPairs) {
      return {
        questionId: question.id,
        earnedMarks: maxMarks,
        maxMarks,
        status: 'correct',
        selectedOptionIds: [],
        booleanAnswer: null,
        matchingAnswers: cleaned,
      };
    }

    const allowPartial = question.partialCredit !== false;
    const earned = allowPartial && matchedCount > 0 ? round2(Math.min(earnedFromPairs, maxMarks)) : 0;
    return {
      questionId: question.id,
      earnedMarks: earned,
      maxMarks,
      status: earned > 0 ? 'partial' : 'incorrect',
      selectedOptionIds: [],
      booleanAnswer: null,
      matchingAnswers: cleaned,
    };
  }

  return {
    questionId: question.id,
    earnedMarks: 0,
    maxMarks,
    status: 'unanswered',
    selectedOptionIds: [],
    booleanAnswer: null,
    matchingAnswers: [],
  };
}

export function scoreAttempt({ questions = [], answers = [], passMarks = 0, maxMarks = null }) {
  const answerByQuestion = new Map((answers || []).map((a) => [String(a.questionId), a]));
  const questionResults = [];
  let earnedTotal = 0;
  let computedMax = 0;
  let correctCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  for (const question of questions) {
    const result = scoreQuestion(question, answerByQuestion.get(String(question.id)));
    questionResults.push(result);
    earnedTotal += result.earnedMarks;
    computedMax += result.maxMarks;
    if (result.status === 'correct') correctCount += 1;
    else if (result.status === 'partial') partialCount += 1;
    else if (result.status === 'incorrect') incorrectCount += 1;
    else unansweredCount += 1;
  }

  const finalMax = maxMarks !== null && Number(maxMarks) > 0 ? round2(maxMarks) : round2(computedMax);
  const earnedMarks = round2(Math.min(earnedTotal, finalMax));
  const percentage = finalMax > 0 ? round2((earnedMarks / finalMax) * 100) : 0;
  const passed = earnedMarks >= Number(passMarks || 0);

  return {
    earnedMarks,
    maxMarks: finalMax,
    percentage,
    passed,
    correctCount,
    partialCount,
    incorrectCount,
    unansweredCount,
    questionResults,
  };
}

export function sanitizeQuestionForStudent(snapshot) {
  const optionOrder = Array.isArray(snapshot.optionOrder) && snapshot.optionOrder.length
    ? snapshot.optionOrder
    : (snapshot.options || []).map((o) => o.id);
  const optionMap = new Map((snapshot.options || []).map((o) => [String(o.id), o]));
  const orderedOptions = optionOrder.map((id) => optionMap.get(String(id))).filter(Boolean);

  const pairs = snapshot.matchingPairs || [];
  const rightOrder = Array.isArray(snapshot.rightOrder) && snapshot.rightOrder.length
    ? snapshot.rightOrder
    : pairs.map((p) => p.rightKey);
  const rightMap = new Map(pairs.map((p) => [String(p.rightKey), p.right]));

  return {
    id: snapshot.id,
    type: snapshot.type,
    text: snapshot.text,
    marks: snapshot.marks,
    partialCredit: snapshot.partialCredit !== false,
    options: snapshot.type === 'mcq_single' || snapshot.type === 'mcq_multiple'
      ? orderedOptions.map((o) => ({ id: o.id, text: o.text }))
      : [],
    leftItems: snapshot.type === 'matching'
      ? pairs.map((p) => ({ id: p.id, text: p.left, marks: p.marks ?? round2(snapshot.marks / Math.max(1, pairs.length)) }))
      : [],
    rightItems: snapshot.type === 'matching'
      ? rightOrder.map((rk) => ({ rightKey: rk, text: rightMap.get(String(rk)) })).filter((item) => item.text !== undefined)
      : [],
  };
}

export function formatAnswerText(question, answer) {
  if (!question || !answer) return 'Not answered';
  if (question.type === 'mcq_single' || question.type === 'mcq_multiple') {
    const ids = answer.selectedOptionIds || [];
    if (!ids.length) return 'Not answered';
    const byId = new Map((question.options || []).map((o) => [String(o.id), o.text]));
    return ids.map((id) => byId.get(String(id)) || id).join(', ');
  }
  if (question.type === 'true_false') {
    if (typeof answer.booleanAnswer !== 'boolean') return 'Not answered';
    return answer.booleanAnswer ? 'True' : 'False';
  }
  if (question.type === 'matching') {
    const items = answer.matchingAnswers || [];
    if (!items.length) return 'Not answered';
    const leftById = new Map((question.matchingPairs || []).map((p) => [String(p.id), p.left]));
    const rightByKey = new Map((question.matchingPairs || []).map((p) => [String(p.rightKey), p.right]));
    return items.map((m) => `${leftById.get(m.leftId) || '?'} -> ${rightByKey.get(m.rightKey) || '?'}`).join('; ');
  }
  return 'Not answered';
}

export function formatCorrectAnswerText(question) {
  if (!question) return '';
  if (question.type === 'mcq_single' || question.type === 'mcq_multiple') {
    const byId = new Map((question.options || []).map((o) => [String(o.id), o.text]));
    return (question.correctOptionIds || []).map((id) => byId.get(String(id)) || id).join(', ');
  }
  if (question.type === 'true_false') {
    return question.correctBoolean ? 'True' : 'False';
  }
  if (question.type === 'matching') {
    return (question.matchingPairs || []).map((p) => `${p.left} -> ${p.right}`).join('; ');
  }
  return '';
}
