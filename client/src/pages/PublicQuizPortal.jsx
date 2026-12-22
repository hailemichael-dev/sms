import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  GripVertical,
  KeyRound,
  Lock,
  Maximize2,
  MonitorX,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  XCircle,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { detectCurrentDevice } from '../lib/deviceDetect';
import { formatDuration, formatQuizDateTime } from '../lib/quiz';
import {
  clearPendingAnswers,
  getPendingAnswers,
  putPendingAnswer,
  removePendingAnswer,
} from '../lib/quizOfflineQueue';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';

const SESSION_KEY_PREFIX = 'sms.quiz.code.';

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

async function tryKeyboardLock() {
  try {
    if (navigator.keyboard && typeof navigator.keyboard.lock === 'function') {
      await navigator.keyboard.lock(['Escape']);
    }
  } catch {
    // Supported in Chromium fullscreen contexts; silently degrade in Firefox/others.
  }
}

function tryKeyboardUnlock() {
  try {
    if (navigator.keyboard && typeof navigator.keyboard.unlock === 'function') {
      navigator.keyboard.unlock();
    }
  } catch {
    // ignore
  }
}

export default function PublicQuizPortal() {
  const { quizCode } = useParams();
  const normalizedCode = String(quizCode || '').trim().toUpperCase();
  const storageKey = `${SESSION_KEY_PREFIX}${normalizedCode}`;

  const [deviceInfo, setDeviceInfo] = useState({ checked: false, allowed: true, deviceType: 'desktop', reason: '', label: 'Desktop' });
  const [institution, setInstitution] = useState({ name: 'Online Examination Portal', shortName: 'SMS' });
  const [stage, setStage] = useState('loading'); // loading | unavailable | login | info | exam | result
  const [metaError, setMetaError] = useState('');
  const [quiz, setQuiz] = useState(null);
  const [student, setStudent] = useState(null);

  // Single-field login form (NO course code!)
  const [studentId, setStudentId] = useState('');
  const [accessPin, setAccessPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Auth tokens
  const [verifyToken, setVerifyToken] = useState('');
  const [attemptToken, setAttemptToken] = useState('');
  const attemptTokenRef = useRef('');
  useEffect(() => {
    attemptTokenRef.current = attemptToken;
  }, [attemptToken]);

  // Exam state
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [draggedRightKey, setDraggedRightKey] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null);

  // Autosave / network
  const [saveState, setSaveState] = useState('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const revisionRef = useRef({});
  const autoSubmitTriggeredRef = useRef(false);

  // Persistent security lock state
  const [examLocked, setExamLocked] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [needsFsReentry, setNeedsFsReentry] = useState(false);
  const [unlockSecret, setUnlockSecret] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Submit & result
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Device classification strictly by device type (NEVER viewport/resolution/zoom)
  useEffect(() => {
    let active = true;
    detectCurrentDevice().then((info) => {
      if (active) setDeviceInfo({ checked: true, ...info });
    });
    api.get('/status')
      .then((res) => {
        if (active && res.data?.name) {
          setInstitution({ name: res.data.name, shortName: res.data.shortName || 'SMS' });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const authHeaders = useCallback(
    (token = attemptTokenRef.current) => (token ? { Authorization: `Bearer ${token}` } : {}),
    [],
  );

  const hydrateAttempt = useCallback((quizMeta, attemptData, token, serverTime) => {
    if (serverTime) {
      setServerOffsetMs(new Date(serverTime).getTime() - Date.now());
    }
    attemptTokenRef.current = token;
    setQuiz(quizMeta);
    setAttempt(attemptData);
    setAttemptToken(token);
    setStudent({ name: attemptData.studentName, studentNumber: attemptData.studentNumber });
    setCurrentIdx(Math.min(attemptData.currentQuestionIndex || 0, Math.max(0, (attemptData.questions?.length || 1) - 1)));
    const serverLocked = attemptData.status === 'locked' || Boolean(attemptData.fullscreenLocked);
    setExamLocked(serverLocked);
    setLockReason(attemptData.lockReason || 'Security lock is active. Contact your teacher.');
    setNeedsFsReentry(!serverLocked && Boolean(quizMeta?.fullscreenRequired && !document.fullscreenElement));
    autoSubmitTriggeredRef.current = false;

    const map = {};
    const revs = {};
    for (const a of attemptData.answers || []) {
      map[a.questionId] = {
        selectedOptionIds: a.selectedOptionIds || [],
        booleanAnswer: a.booleanAnswer ?? null,
        matchingAnswers: a.matchingAnswers || [],
      };
      revs[a.questionId] = a.revision || 1;
    }
    setAnswers(map);
    revisionRef.current = revs;

    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ attemptId: attemptData.attemptId, token }));
    } catch {
      // ignore
    }
    setStage('exam');
  }, [storageKey]);

  // Initial load: fetch quiz metadata by publicCode & attempt seamless refresh recovery
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const { data } = await api.get(`/public/quizzes/${encodeURIComponent(normalizedCode)}`);
        if (cancelled) return;
        setQuiz(data.quiz);
        if (data.serverTime) setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());

        let saved = null;
        try {
          const raw = sessionStorage.getItem(storageKey);
          saved = raw ? JSON.parse(raw) : null;
        } catch {
          saved = null;
        }

        if (saved?.attemptId && saved?.token) {
          try {
            const res = await api.get(`/public/quizzes/attempts/${saved.attemptId}`, {
              headers: { Authorization: `Bearer ${saved.token}` },
            });
            if (cancelled) return;
            if (res.data.state === 'completed') {
              attemptTokenRef.current = saved.token;
              setAttemptToken(saved.token);
              setQuiz(res.data.quiz);
              setResult(res.data.result);
              setStage('result');
              return;
            }
            if (res.data.state === 'in_progress') {
              hydrateAttempt(res.data.quiz, res.data.attempt, saved.token, res.data.serverTime);
              return;
            }
          } catch {
            try {
              sessionStorage.removeItem(storageKey);
            } catch {
              // ignore
            }
          }
        }
        setStage('login');
      } catch (err) {
        if (cancelled) return;
        setMetaError(errorMessage(err, 'This examination code is invalid or unavailable.'));
        setStage('unavailable');
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [normalizedCode, storageKey, hydrateAttempt]);

  const attemptId = attempt?.attemptId || null;

  const logSecurityEvent = useCallback(
    async (type, detail = '') => {
      if (!attemptId || !attemptTokenRef.current || stage !== 'exam') return;
      try {
        const { data } = await api.post(
          `/public/quizzes/attempts/${attemptId}/events`,
          { type, detail },
          { headers: authHeaders() },
        );
        if (data?.locked || data?.fullscreenLocked) {
          setExamLocked(true);
          setLockReason(data.lockReason || 'Your examination has been temporarily locked due to a security violation.');
        }
      } catch {
        // non-fatal
      }
    },
    [attemptId, stage, authHeaders],
  );

  // Safe IndexedDB queue flush (never overwrites newer server revisions or deletes newer local edits)
  const flushOfflineQueue = useCallback(async () => {
    if (!attemptId || !attemptTokenRef.current || examLocked) return;
    const queued = await getPendingAnswers(attemptId);
    if (!queued.length) {
      setPendingCount(0);
      return;
    }

    const freshToSend = [];
    for (const item of queued) {
      const serverRev = revisionRef.current[item.questionId] || 0;
      const queuedRev = item.payload?.clientRevision ?? 0;
      if (queuedRev > 0 && queuedRev <= serverRev) {
        await removePendingAnswer(attemptId, item.questionId, queuedRev);
      } else {
        freshToSend.push(item);
      }
    }

    if (!freshToSend.length) {
      const left = await getPendingAnswers(attemptId);
      setPendingCount(left.length);
      return;
    }

    setPendingCount(freshToSend.length);
    try {
      setSaveState('saving');
      const { data } = await api.post(
        `/public/quizzes/attempts/${attemptId}/answers/bulk`,
        {
          answers: freshToSend.map((item) => ({
            questionId: item.questionId,
            ...item.payload,
          })),
        },
        { headers: authHeaders() },
      );
      const serverResults = new Map((data?.results || []).map((r) => [String(r.questionId), r]));
      for (const item of freshToSend) {
        const sentRev = item.payload?.clientRevision ?? null;
        const sr = serverResults.get(String(item.questionId));
        if (sr?.revision) {
          revisionRef.current[item.questionId] = Math.max(revisionRef.current[item.questionId] || 0, sr.revision);
        }
        await removePendingAnswer(attemptId, item.questionId, sentRev);
      }
      const left = await getPendingAnswers(attemptId);
      setPendingCount(left.length);
      setSaveState(left.length ? 'offline' : 'saved');
    } catch {
      setSaveState('offline');
    }
  }, [attemptId, examLocked, authHeaders]);

  // Network listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      logSecurityEvent('connection_restored', 'Internet connection restored');
      void flushOfflineQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
      setSaveState('offline');
      logSecurityEvent('connection_lost', 'Internet connection lost');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [logSecurityEvent, flushOfflineQueue]);

  useEffect(() => {
    if (stage !== 'exam' || !attemptId || !navigator.onLine || examLocked) return undefined;
    const timer = window.setTimeout(() => {
      void flushOfflineQueue();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [stage, attemptId, examLocked, flushOfflineQueue]);

  const submitExam = useCallback(
    async (isAuto = false) => {
      if (!attemptId || !attemptTokenRef.current || submitting) return;
      if (!isAuto && examLocked) return;
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      try {
        if (!examLocked) await flushOfflineQueue().catch(() => {});
        const { data } = await api.post(
          `/public/quizzes/attempts/${attemptId}/submit`,
          {},
          { headers: authHeaders() },
        );
        await clearPendingAnswers(attemptId).catch(() => {});
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        tryKeyboardUnlock();
        setQuiz(data.quiz);
        setResult(data.result);
        setExamLocked(false);
        setNeedsFsReentry(false);
        setStage('result');
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (err) {
        if (!isAuto) {
          setUnlockError(errorMessage(err, 'Could not submit examination.'));
        }
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, submitting, examLocked, flushOfflineQueue, authHeaders, storageKey],
  );

  // Server-authoritative countdown timer (continues even while locked!)
  useEffect(() => {
    if (stage !== 'exam' || !attempt?.expiresAt) return undefined;
    const expiresMs = new Date(attempt.expiresAt).getTime();
    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((expiresMs - serverNow) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        void submitExam(true);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [stage, attempt?.expiresAt, serverOffsetMs, submitExam]);

  // Periodic server poll for lock status, extra-time updates, and expiry
  useEffect(() => {
    if (stage !== 'exam' || !attemptId) return undefined;
    const poller = setInterval(async () => {
      if (!navigator.onLine || !attemptTokenRef.current) return;
      try {
        const { data } = await api.get(`/public/quizzes/attempts/${attemptId}`, {
          headers: authHeaders(),
        });
        if (data.serverTime) setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
        if (data.state === 'completed') {
          tryKeyboardUnlock();
          setQuiz(data.quiz);
          setResult(data.result);
          setExamLocked(false);
          setStage('result');
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        } else if (data.attempt) {
          if (data.attempt.status === 'locked' || data.attempt.fullscreenLocked) {
            setExamLocked(true);
            setLockReason(data.attempt.lockReason || 'Your examination is locked.');
          }
          setAttempt((prev) =>
            prev
              ? {
                  ...prev,
                  expiresAt: data.attempt.expiresAt,
                  extraTimeMinutes: data.attempt.extraTimeMinutes,
                }
              : prev,
          );
        }
      } catch {
        // ignore transient errors
      }
    }, 15000);
    return () => clearInterval(poller);
  }, [stage, attemptId, authHeaders]);

  // Strict security event monitoring
  useEffect(() => {
    if (stage !== 'exam') return undefined;
    const strict = quiz?.strictSecurity !== false;

    const triggerViolation = (type, detail) => {
      if (strict && !needsFsReentry) {
        setExamLocked(true);
        setLockReason(`Locked due to security violation: ${detail}`);
      }
      void logSecurityEvent(type, detail);
    };

    const onContextMenu = (e) => {
      e.preventDefault();
      void logSecurityEvent('context_menu', 'Right-click context menu blocked');
    };
    const onCopyPaste = (e) => {
      e.preventDefault();
      void logSecurityEvent('copy_paste', `${e.type} blocked`);
    };
    const onKeyDown = (e) => {
      const k = e.key?.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerViolation('escape_pressed', 'Escape key pressed');
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        triggerViolation('f11_pressed', 'F11 fullscreen toggle pressed');
        return;
      }
      const restricted =
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(k)) ||
        (e.ctrlKey && ['u', 'c', 'v', 'x', 'p', 's'].includes(k));
      if (restricted) {
        e.preventDefault();
        void logSecurityEvent('shortcut_blocked', `Restricted shortcut: ${e.ctrlKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key}`);
      }
    };
    const onVisibility = () => {
      if (document.hidden && !needsFsReentry) {
        triggerViolation('tab_hidden', 'Tab switched / hidden');
      }
    };
    const onBlur = () => {
      if (!needsFsReentry && !examLocked) {
        triggerViolation('window_blur', 'Browser window lost focus');
      }
    };
    const onPageHide = () => {
      if (!needsFsReentry) {
        void logSecurityEvent('page_hide', 'Page hidden or closed');
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && quiz?.fullscreenRequired && !examLocked) {
        triggerViolation('fullscreen_exit', 'Fullscreen exited');
      }
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('cut', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('cut', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [stage, quiz?.strictSecurity, quiz?.fullscreenRequired, examLocked, needsFsReentry, logSecurityEvent]);

  const persistAnswer = useCallback(
    async (questionId, nextAnswer, navIndex = currentIdx) => {
      if (!attemptId || !attemptTokenRef.current || examLocked) return;
      const nextRev = (revisionRef.current[questionId] || 0) + 1;
      revisionRef.current[questionId] = nextRev;
      const body = {
        ...nextAnswer,
        currentQuestionIndex: navIndex,
        clientRevision: nextRev,
      };

      setSaveState('saving');
      await putPendingAnswer(attemptId, questionId, body);
      setPendingCount((c) => Math.max(c, 1));

      try {
        const { data } = await api.patch(
          `/public/quizzes/attempts/${attemptId}/answers/${questionId}`,
          body,
          { headers: authHeaders() },
        );
        if (data?.revision) {
          revisionRef.current[questionId] = Math.max(revisionRef.current[questionId] || 0, data.revision);
        }
        await removePendingAnswer(attemptId, questionId, nextRev);
        const left = await getPendingAnswers(attemptId);
        setPendingCount(left.length);
        setSaveState(left.length ? 'offline' : 'saved');
      } catch (err) {
        const code = err?.response?.data?.code;
        if (code === 'ATTEMPT_EXPIRED' || code === 'ATTEMPT_SUBMITTED') {
          autoSubmitTriggeredRef.current = true;
          const refresh = await api.get(`/public/quizzes/attempts/${attemptId}`, {
            headers: authHeaders(),
          }).catch(() => null);
          if (refresh?.data?.result) {
            setResult(refresh.data.result);
            setStage('result');
          }
          return;
        }
        if (code === 'EXAM_LOCKED' || code === 'FULLSCREEN_LOCKED') {
          setExamLocked(true);
          setLockReason(errorMessage(err, 'Examination is locked.'));
          return;
        }
        setSaveState(navigator.onLine ? 'error' : 'offline');
      }
    },
    [attemptId, currentIdx, examLocked, authHeaders],
  );

  // Single-field Student ID verification
  const handleVerify = async (e) => {
    e.preventDefault();
    setLoginError('');
    setVerifying(true);
    try {
      const { data } = await api.post(`/public/quizzes/${encodeURIComponent(normalizedCode)}/verify`, {
        studentId: studentId.trim(),
        accessPin: accessPin.trim() || undefined,
      });
      if (data.serverTime) setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
      setQuiz(data.quiz);
      setStudent(data.student);

      if (data.state === 'completed') {
        attemptTokenRef.current = data.attemptToken;
        setAttemptToken(data.attemptToken);
        setResult(data.result);
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        setStage('result');
        return;
      }

      if (data.state === 'resume') {
        hydrateAttempt(data.quiz, data.attempt, data.attemptToken, data.serverTime);
        return;
      }

      setVerifyToken(data.verifyToken);
      setStage('info');
    } catch (err) {
      setLoginError(errorMessage(err, 'Verification failed. Check your Student ID.'));
    } finally {
      setVerifying(false);
    }
  };

  const enterFullscreenAndLockKeys = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    if (document.fullscreenElement) {
      await tryKeyboardLock();
    }
  };

  const handleStartQuiz = async () => {
    setStartError('');
    setStarting(true);
    try {
      if (quiz?.fullscreenRequired) {
        try {
          await enterFullscreenAndLockKeys();
        } catch {
          setStartError('Fullscreen mode is required to start this examination. Please allow fullscreen and click START QUIZ again.');
          setStarting(false);
          return;
        }
        if (!document.fullscreenElement) {
          setStartError('Fullscreen mode could not be activated. Please use Chrome, Edge, or Firefox on a desktop/laptop computer.');
          setStarting(false);
          return;
        }
      }

      const { data } = await api.post(
        `/public/quizzes/${encodeURIComponent(normalizedCode)}/start`,
        {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          platform: navigator.platform || '',
          deviceLabel: deviceInfo.label || 'Desktop Browser',
        },
        { headers: { Authorization: `Bearer ${verifyToken}` } },
      );

      if (data.state === 'completed') {
        attemptTokenRef.current = data.attemptToken;
        setAttemptToken(data.attemptToken);
        setResult(data.result);
        setStage('result');
        return;
      }
      hydrateAttempt(data.quiz, data.attempt, data.attemptToken, data.serverTime);
    } catch (err) {
      setStartError(errorMessage(err, 'Could not start the examination.'));
    } finally {
      setStarting(false);
    }
  };

  const handleReenterFullscreen = async () => {
    try {
      await enterFullscreenAndLockKeys();
      if (document.fullscreenElement) {
        setNeedsFsReentry(false);
      }
    } catch {
      // keep prompt visible
    }
  };

  const handleUnlockExam = async (e) => {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      await api.post(
        `/public/quizzes/attempts/${attempt.attemptId}/unlock`,
        { secret: unlockSecret.trim() },
        { headers: authHeaders() },
      );
      setUnlockSecret('');
      setExamLocked(false);
      if (quiz?.fullscreenRequired && !document.fullscreenElement) {
        try {
          await enterFullscreenAndLockKeys();
          setNeedsFsReentry(!document.fullscreenElement);
        } catch {
          setNeedsFsReentry(true);
        }
      }
    } catch (err) {
      setUnlockError(errorMessage(err, 'Invalid teacher unlock code.'));
    } finally {
      setUnlocking(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!result?.attemptId || !attemptTokenRef.current) return;
    setDownloadingPdf(true);
    try {
      const response = await api.get(`/public/quizzes/attempts/${result.attemptId}/result.pdf`, {
        headers: authHeaders(),
        responseType: 'blob',
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `result-${result.studentNumber || 'student'}-${normalizedCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      alert(errorMessage(err, 'Could not download result PDF.'));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const questions = useMemo(() => attempt?.questions || [], [attempt?.questions]);
  const activeQuestion = questions[currentIdx] || null;
  const answeredCount = useMemo(
    () => questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length,
    [questions, answers],
  );
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const setAnswerFor = (questionId, nextAnswer) => {
    if (examLocked) return;
    setAnswers((prev) => ({ ...prev, [questionId]: nextAnswer }));
    void persistAnswer(questionId, nextAnswer, currentIdx);
  };

  const assignMatchingPair = (question, leftId, rightKey) => {
    const prevPairs = answers[question.id]?.matchingAnswers || [];
    // Enforce one-use-per-answer on Column B: remove any previous mapping for leftId OR rightKey
    const cleaned = prevPairs.filter((m) => m.leftId !== leftId && (!rightKey || m.rightKey !== rightKey));
    const nextPairs = rightKey ? [...cleaned, { leftId, rightKey }] : cleaned;
    setAnswerFor(question.id, { selectedOptionIds: [], booleanAnswer: null, matchingAnswers: nextPairs });
  };

  // Derived matching state (computed outside inline IIFE for clean React Hooks compliance)
  const matchingPairs = useMemo(
    () => (activeQuestion?.type === 'matching' ? answers[activeQuestion.id]?.matchingAnswers || [] : []),
    [activeQuestion, answers],
  );
  const matchingRightByKey = useMemo(() => {
    const map = new Map();
    if (activeQuestion?.type === 'matching') {
      for (const r of activeQuestion.rightItems || []) map.set(r.rightKey, r);
    }
    return map;
  }, [activeQuestion]);
  const matchingUsedKeys = useMemo(() => new Set(matchingPairs.map((m) => m.rightKey)), [matchingPairs]);
  const matchingUnassigned = useMemo(
    () => (activeQuestion?.type === 'matching' ? (activeQuestion.rightItems || []).filter((r) => !matchingUsedKeys.has(r.rightKey)) : []),
    [activeQuestion, matchingUsedKeys],
  );

  // Device blocking screen (ONLY mobile phones & tablets — NEVER desktop zoom/viewport!)
  if (deviceInfo.checked && !deviceInfo.allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6 text-ink">
        <div className="glass w-full max-w-md rounded-[26px] border-rose-200 p-8 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <MonitorX className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">EXAMINATION NOT SUPPORTED ON THIS DEVICE</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            Please use a college desktop computer or laptop to take this examination.
          </p>
          <p className="mt-4 rounded-xl bg-paper-2 px-3 py-2 text-xs text-muted">
            Detected: {deviceInfo.deviceType} ({deviceInfo.reason || 'unsupported mobile device'})
          </p>
        </div>
      </div>
    );
  }

  if (stage === 'loading' || !deviceInfo.checked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Preparing examination portal…</p>
      </div>
    );
  }

  if (stage === 'unavailable') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <XCircle className="mx-auto h-12 w-12 text-rose-500" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Examination Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">{metaError}</p>
        </div>
      </div>
    );
  }

  // MODERN SINGLE-FIELD STUDENT LOGIN (Solid Flat Collegiate Palette — Zero Gradients)
  if (stage === 'login') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6">
        <div className="w-full max-w-md overflow-hidden rounded-[26px] glass">
          <div className="brand-gradient px-8 py-7 text-white">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white p-1">
                <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold uppercase tracking-widest text-amber-300">
                  {institution.name}
                </p>
                <h1 className="truncate text-lg font-bold">{quiz?.title}</h1>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-200">
              <span className="rounded-md border border-white/20 bg-white/15 px-2.5 py-0.5 font-mono font-semibold text-white">{quiz?.courseCode}</span>
              <span className="truncate">{quiz?.courseTitle}</span>
            </div>
            {(quiz?.batch || quiz?.category || quiz?.academicYear || quiz?.term) ? (
              <p className="mt-2 text-[11px] font-medium text-indigo-200">
                {[
                  quiz?.batch || (quiz?.category ? `${quiz.category.charAt(0).toUpperCase()}${quiz.category.slice(1)}` : ''),
                  quiz?.academicYear,
                  quiz?.term,
                  quiz?.level ? `Level ${quiz.level}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
          </div>

          <form onSubmit={handleVerify} className="space-y-5 p-8">
            {loginError ? <Alert tone="danger">{loginError}</Alert> : null}

            <div>
              <label htmlFor="student-id-input" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Student ID
              </label>
              <input
                id="student-id-input"
                type="text"
                required
                autoFocus
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="Enter your Student ID"
                className="focus-ring h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 font-mono text-base uppercase tracking-wider text-slate-900 transition focus:border-brand-500 focus:bg-white"
              />
            </div>

            {quiz?.requiresAccessPin ? (
              <div>
                <label htmlFor="access-pin-input" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Examination PIN
                </label>
                <input
                  id="access-pin-input"
                  type="password"
                  required
                  value={accessPin}
                  onChange={(e) => setAccessPin(e.target.value)}
                  placeholder="Enter room PIN"
                  className="focus-ring h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm text-slate-900 transition focus:border-brand-500 focus:bg-white"
                />
              </div>
            ) : null}

            <Button type="submit" className="h-12 w-full text-sm font-bold tracking-wide" loading={verifying}>
              CONTINUE <ArrowRight className="h-4 w-4" />
            </Button>

            <p className="text-center text-[11px] text-slate-400">
              Authorized registered students only · Timer begins only when you click START QUIZ.
            </p>
          </form>
        </div>
      </div>
    );
  }

  // VERIFIED EXAMINATION BRIEF
  if (stage === 'info') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6">
        <div className="w-full max-w-2xl overflow-hidden rounded-[26px] glass">
          <div className="brand-gradient px-8 py-6 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-300">{institution.name}</p>
            <h1 className="mt-1 text-2xl font-extrabold">{quiz?.title}</h1>
            <p className="mt-1 text-sm text-slate-300">
              {[
                quiz?.courseCode,
                quiz?.courseTitle,
                quiz?.batch || (quiz?.category ? `${quiz.category.charAt(0).toUpperCase()}${quiz.category.slice(1)}` : ''),
                quiz?.term,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          <div className="space-y-6 p-8">
            <div className="grid gap-3 rounded-[18px] border border-line bg-paper-2 p-5 text-sm sm:grid-cols-2">
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Student Name</p><p className="mt-0.5 font-bold text-slate-900">{student?.name}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Student ID</p><p className="mt-0.5 font-mono font-bold text-slate-900">{student?.studentNumber}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Instructor</p><p className="mt-0.5 font-semibold text-slate-800">{quiz?.teacherName}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Duration</p><p className="mt-0.5 font-semibold text-slate-800">{quiz?.durationMinutes} minutes</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total / Pass Marks</p><p className="mt-0.5 font-mono font-semibold text-slate-800">{quiz?.totalMarks} / {quiz?.passMarks}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Questions</p><p className="mt-0.5 font-mono font-semibold text-slate-800">{quiz?.questionCount}</p></div>
            </div>

            {quiz?.instructions ? (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-800">Instructions</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{quiz.instructions}</p>
              </div>
            ) : null}

            <Alert tone="warning" title="Strict Examination Security Mode">
              Clicking <strong>START QUIZ</strong> enters fullscreen mode and starts your server-authoritative countdown.
              Leaving fullscreen, switching tabs, pressing Escape/F11, or losing window focus will <strong>immediately lock your examination</strong> until your teacher enters the unlock code.
            </Alert>

            {startError ? <Alert tone="danger">{startError}</Alert> : null}

            <div className="flex items-center justify-between gap-4">
              <Button variant="secondary" onClick={() => setStage('login')}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button size="lg" onClick={handleStartQuiz} loading={starting} className="px-8">
                <Maximize2 className="h-4 w-4" /> START QUIZ
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // RESULT SCREEN
  if (stage === 'result') {
    const passed = Boolean(result?.passed);
    const showScore = result?.showResultsImmediately !== false;
    return (
      <div className="min-h-screen bg-paper px-6 py-10">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="overflow-hidden rounded-[26px] glass">
            <div
              className={`px-8 py-12 text-center text-white ${
                !showScore
                  ? 'brand-gradient'
                  : passed
                    ? 'bg-gradient-to-br from-emerald-500 to-emerald-600'
                    : 'bg-gradient-to-br from-rose-500 to-rose-600'
              }`}
            >
              <div className={`mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-white/20 ring-4 ring-white/20 ${passed ? 'animate-pop' : 'animate-shake'}`}>
                {!showScore ? (
                  <ShieldCheck className="h-11 w-11 text-white" />
                ) : passed ? (
                  <CheckCircle2 className="h-11 w-11 text-white" />
                ) : (
                  <XCircle className="h-11 w-11 text-white" />
                )}
              </div>
              <p className="text-xs font-semibold uppercase tracking-widest text-white/80">{institution.name}</p>
              <h1 className="mt-1 text-4xl font-black tracking-tight">
                {!showScore ? 'SUBMITTED' : passed ? 'PASS' : 'FAIL'}
              </h1>
              <p className="mt-2 text-sm text-white/90">
                {result?.studentName} ({result?.studentNumber}) · {quiz?.courseCode} — {quiz?.title}
              </p>
              <p className="mt-1 text-xs text-white/75">Submitted: {formatQuizDateTime(result?.submittedAt)}</p>
            </div>

            <div className="space-y-6 p-8">
              {showScore ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-center">
                    <p className="text-xs font-semibold text-slate-500">Earned Marks</p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900">{result?.earnedMarks} / {result?.maxMarks}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-center">
                    <p className="text-xs font-semibold text-slate-500">Percentage</p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-brand-700">{result?.percentage}%</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-center">
                    <p className="text-xs font-semibold text-emerald-700">Correct</p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-800">{result?.correctCount ?? 0}</p>
                  </div>
                  <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-center">
                    <p className="text-xs font-semibold text-rose-700">Incorrect / Skipped</p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-rose-800">
                      {(result?.incorrectCount ?? 0) + (result?.unansweredCount ?? 0)}
                    </p>
                  </div>
                </div>
              ) : (
                <Alert tone="info" title="Submission Recorded">
                  Your examination has been submitted safely. Detailed scores will be released by your instructor.
                </Alert>
              )}

              <div className="flex justify-center">
                <Button size="lg" onClick={handleDownloadPdf} loading={downloadingPdf}>
                  <Download className="h-4 w-4" /> Download Result PDF
                </Button>
              </div>

              {Array.isArray(result?.review) && result.review.length > 0 && (
                <div className="space-y-3 border-t border-slate-100 pt-6">
                  <h2 className="text-base font-bold text-slate-900">Answer Review</h2>
                  {result.review.map((item) => (
                    <div
                      key={item.questionId}
                      className={`rounded-2xl border p-4 text-sm ${
                        item.status === 'correct'
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : item.status === 'partial'
                            ? 'border-amber-200 bg-amber-50/50'
                            : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 font-semibold text-slate-900">
                        <span>Q{item.index}. {item.text}</span>
                        <span className="shrink-0 font-mono text-xs">{item.earnedMarks} / {item.marks}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-700"><strong>Your answer:</strong> {item.studentAnswer}</p>
                      <p className="mt-0.5 text-xs text-emerald-800"><strong>Correct answer:</strong> {item.correctAnswer}</p>
                      {item.explanation ? <p className="mt-1 text-xs italic text-slate-500">{item.explanation}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // DISTRACTION-FREE MODERN EXAMINATION INTERFACE
  const currentAnswer = activeQuestion ? answers[activeQuestion.id] || {} : {};
  const timerUrgent = remainingSeconds <= 300;
  const timerCritical = remainingSeconds <= 60;

  return (
    <div className="flex min-h-screen select-none flex-col bg-paper">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
              <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{quiz?.title}</p>
              <p className="truncate text-xs text-slate-500">
                {attempt?.studentName} ({attempt?.studentNumber}) · {quiz?.courseCode}
              </p>
            </div>
          </div>

          <div
            className={`flex items-center gap-2 rounded-xl px-4 py-1.5 font-mono text-lg font-black tracking-wider transition ${
              timerCritical
                ? 'bg-rose-600 text-white animate-pulse'
                : timerUrgent
                  ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                  : 'brand-gradient text-white'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatDuration(remainingSeconds)}
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-6 lg:grid-cols-[1fr_270px]">
        <section className="flex flex-col rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          {activeQuestion ? (
            <div className="flex-1 space-y-6">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-600 font-mono text-sm font-bold text-white">
                    {currentIdx + 1}
                  </span>
                  <span className="text-sm font-bold text-slate-700">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                </div>
                <span className="rounded-full bg-indigo-50 px-3 py-1 font-mono text-xs font-bold text-indigo-700 ring-1 ring-indigo-200">
                  {activeQuestion.marks} mark{Number(activeQuestion.marks) === 1 ? '' : 's'}
                </span>
              </div>

              <h2 className="whitespace-pre-wrap text-lg font-semibold leading-relaxed text-slate-900">
                {activeQuestion.text}
              </h2>

              {/* Single-Answer MCQ (Radio Buttons ONLY) */}
              {activeQuestion.type === 'mcq_single' && (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-500">Select one answer:</p>
                  {(activeQuestion.options || []).map((opt) => {
                    const selected = (currentAnswer.selectedOptionIds || [])[0] === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border p-4 text-sm transition ${
                          selected
                            ? 'border-brand-500 bg-brand-50/80 font-medium text-brand-950 ring-1 ring-brand-500'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${activeQuestion.id}`}
                          checked={selected}
                          disabled={examLocked}
                          onChange={() =>
                            setAnswerFor(activeQuestion.id, {
                              selectedOptionId: opt.id,
                              selectedOptionIds: [opt.id],
                              booleanAnswer: null,
                              matchingAnswers: [],
                            })
                          }
                          className="h-4.5 w-4.5 text-brand-600"
                        />
                        <span>{opt.text}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* True / False */}
              {activeQuestion.type === 'true_false' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {[true, false].map((val) => {
                    const selected = currentAnswer.booleanAnswer === val;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        disabled={examLocked}
                        onClick={() =>
                          setAnswerFor(activeQuestion.id, {
                            selectedOptionIds: [],
                            booleanAnswer: val,
                            matchingAnswers: [],
                          })
                        }
                        className={`rounded-2xl border p-6 text-base font-bold transition ${
                          selected
                            ? 'border-brand-500 bg-brand-50 text-brand-950 ring-2 ring-brand-500'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {val ? 'True' : 'False'}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matching Question — Drag-and-Drop ONLY (Drag back to Column B to change answer) */}
              {activeQuestion.type === 'matching' ? (
                <div className="space-y-4">
                  <p className="text-xs font-medium text-slate-500">
                    Drag each option from <strong>Column B</strong> into its matching slot in <strong>Column A</strong>. Drag a placed option back to <strong>Column B</strong> (or onto another row) anytime to change your answer.
                  </p>
                  <div className="grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
                    {/* Column A — Drop Slots */}
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column A</p>
                      {(activeQuestion.leftItems || []).map((left, lIdx) => {
                        const assignedKey = matchingPairs.find((m) => m.leftId === left.id)?.rightKey || '';
                        const assignedItem = assignedKey ? matchingRightByKey.get(assignedKey) : null;
                        const isOver = dragOverTarget === `left:${left.id}`;
                        return (
                          <div
                            key={left.id}
                            onDragOver={(e) => {
                              if (examLocked) return;
                              e.preventDefault();
                              setDragOverTarget(`left:${left.id}`);
                            }}
                            onDragLeave={() => {
                              setDragOverTarget((cur) => (cur === `left:${left.id}` ? null : cur));
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              setDragOverTarget(null);
                              if (examLocked) return;
                              const rk = e.dataTransfer.getData('text/plain') || draggedRightKey;
                              if (rk) assignMatchingPair(activeQuestion, left.id, rk);
                              setDraggedRightKey(null);
                            }}
                            className={`space-y-2 rounded-xl border p-3.5 transition-colors ${
                              isOver
                                ? 'border-brand-600 bg-brand-50'
                                : assignedItem
                                  ? 'border-slate-300 bg-white'
                                  : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                <span className="mr-1.5 font-mono text-xs text-slate-400">{lIdx + 1}.</span>
                                {left.text}
                              </span>
                              {left.marks ? (
                                <span className="font-mono text-[10px] font-semibold text-slate-500">{left.marks} pts</span>
                              ) : null}
                            </div>

                            {assignedItem ? (
                              <div
                                draggable={!examLocked}
                                onDragStart={(e) => {
                                  setDraggedRightKey(assignedItem.rightKey);
                                  e.dataTransfer.setData('text/plain', assignedItem.rightKey);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggedRightKey(null);
                                  setDragOverTarget(null);
                                }}
                                title="Drag back to Column B or to another row to change your match"
                                className="flex cursor-grab items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2.5 text-xs font-semibold text-brand-900 active:cursor-grabbing"
                              >
                                <GripVertical className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                                <span className="flex-1 break-words">{assignedItem.text}</span>
                              </div>
                            ) : (
                              <div className="flex h-10 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-3 text-[11px] font-medium text-slate-400">
                                Drop option here
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Column B — Draggable Bank & Return Drop Zone */}
                    <div
                      onDragOver={(e) => {
                        if (examLocked) return;
                        e.preventDefault();
                        setDragOverTarget('bank');
                      }}
                      onDragLeave={() => {
                        setDragOverTarget((cur) => (cur === 'bank' ? null : cur));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverTarget(null);
                        if (examLocked) return;
                        const rk = e.dataTransfer.getData('text/plain') || draggedRightKey;
                        if (rk) {
                          const owner = matchingPairs.find((m) => m.rightKey === rk);
                          if (owner) assignMatchingPair(activeQuestion, owner.leftId, '');
                        }
                        setDraggedRightKey(null);
                      }}
                      className={`space-y-2.5 rounded-xl border p-3.5 transition-colors ${
                        dragOverTarget === 'bank'
                          ? 'border-amber-500 bg-amber-50'
                          : 'border-dashed border-slate-300 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column B (Drag Options)</p>
                        <span className="font-mono text-[10px] font-semibold text-slate-400">{matchingUnassigned.length} left</span>
                      </div>
                      {matchingUnassigned.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-6 text-center text-[11px] text-slate-400">
                          All options matched. Drag any option back here to change your mind.
                        </div>
                      ) : (
                        matchingUnassigned.map((r) => (
                          <div
                            key={r.rightKey}
                            draggable={!examLocked}
                            onDragStart={(e) => {
                              setDraggedRightKey(r.rightKey);
                              e.dataTransfer.setData('text/plain', r.rightKey);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => {
                              setDraggedRightKey(null);
                              setDragOverTarget(null);
                            }}
                            className="flex cursor-grab items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-xs font-medium text-slate-800 shadow-2xs transition-colors hover:border-brand-400 hover:bg-brand-50 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="break-words">{r.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Question Navigator Sidebar */}
        <aside className="flex h-fit flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Question Navigator</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {answeredCount} answered · {unansweredCount} remaining
            </p>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q, answers[q.id]);
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={examLocked}
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-10 rounded-xl font-mono text-xs font-bold transition ${
                    isCurrent
                      ? 'bg-brand-600 text-white shadow-sm ring-2 ring-brand-300'
                      : answered
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-emerald-100" /> Answered</div>
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-slate-100" /> Unanswered</div>
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-brand-600" /> Current</div>
          </div>
        </aside>
      </main>

      {/* Sticky Footer */}
      <footer className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 px-6 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              disabled={currentIdx === 0 || examLocked}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="h-4 w-4" /> Previous
            </Button>
            <Button
              variant="secondary"
              disabled={currentIdx >= questions.length - 1 || examLocked}
              onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
            >
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            {!isOnline || saveState === 'offline' ? (
              <>
                <CloudOff className="h-3.5 w-3.5 text-amber-600" />
                <span className="text-amber-700">Offline backup ({pendingCount} queued)</span>
              </>
            ) : saveState === 'saving' ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-600" />
                <span>Saving…</span>
              </>
            ) : saveState === 'error' ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                <button type="button" onClick={() => void flushOfflineQueue()} className="text-rose-700 underline">
                  Retry save
                </button>
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">All changes saved</span>
              </>
            )}
          </div>

          <Button disabled={examLocked} onClick={() => setConfirmSubmitOpen(true)}>
            <Send className="h-4 w-4" /> Submit Examination
          </Button>
        </div>
      </footer>

      {/* Confirm Submit Modal */}
      {confirmSubmitOpen && !examLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6 backdrop-blur-sm">
          <div className="glass w-full max-w-md rounded-[26px] p-6 shadow-[0_30px_80px_-40px_rgba(37,99,235,0.45)]">
            <h3 className="text-lg font-extrabold tracking-tight text-ink">Submit examination?</h3>
            <p className="mt-2 text-sm text-ink-soft">
              You have answered <strong>{answeredCount}</strong> of <strong>{questions.length}</strong> questions.
            </p>
            {unansweredCount > 0 ? (
              <Alert tone="warning" title={`${unansweredCount} unanswered question${unansweredCount === 1 ? '' : 's'}`} className="mt-3">
                Once submitted, your answers are permanently locked and cannot be changed.
              </Alert>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>Continue Exam</Button>
              <Button onClick={() => void submitExam(false)} loading={submitting}>Confirm & Submit</Button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Re-entry Prompt (after valid refresh on unlocked attempt) */}
      {needsFsReentry && !examLocked && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/40 p-6 text-ink backdrop-blur-md">
          <div className="glass w-full max-w-md rounded-[26px] border-brand-100 p-8 text-center shadow-[0_30px_80px_-40px_rgba(37,99,235,0.6)]">
            <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-[#eaf2ff] text-[#2563eb]">
              <Maximize2 className="h-6 w-6" />
            </span>
            <h2 className="text-xl font-extrabold tracking-tight text-ink">Resume Fullscreen Examination</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Your saved answers have been restored. Click below to re-enter fullscreen and continue your examination.
            </p>
            <p className="mt-3 inline-flex rounded-full bg-[#fff5e6] px-3 py-1 font-mono text-sm font-bold text-[#c2740a]">
              Time Remaining: {formatDuration(remainingSeconds)}
            </p>
            <Button className="mt-6 h-12 w-full" onClick={() => void handleReenterFullscreen()}>
              <Maximize2 className="h-4 w-4" /> Enter Fullscreen & Continue
            </Button>
          </div>
        </div>
      )}

      {/* Persistent Security Lock Overlay */}
      {examLocked && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 p-6 text-ink backdrop-blur-lg">
          <div className="glass w-full max-w-md rounded-[26px] border-rose-200 p-8 text-center shadow-[0_30px_80px_-40px_rgba(240,68,56,0.5)]">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-200">
              <ShieldAlert className="h-9 w-9" />
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink">Examination locked</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              Your examination has been temporarily locked due to an examination security violation.
            </p>
            {lockReason ? (
              <p className="mt-2 rounded-[14px] bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                {lockReason}
              </p>
            ) : null}
            <p className="mt-3 text-xs text-muted">
              Please contact your teacher or examination supervisor.
            </p>

            <div className="mt-4 flex items-center justify-between rounded-[14px] bg-paper-2 px-4 py-2.5 text-xs ring-1 ring-line">
              <span className="flex items-center gap-1.5 text-ink-soft">
                <Wifi className={`h-3.5 w-3.5 ${isOnline ? 'text-emerald-500' : 'text-amber-500'}`} />
                {isOnline ? 'Connected' : 'Offline'}
              </span>
              <span className="font-mono font-bold text-[#c2740a]">
                Timer: {formatDuration(remainingSeconds)}
              </span>
            </div>

            <form onSubmit={handleUnlockExam} className="mt-6 space-y-3 text-left">
              {unlockError ? <Alert tone="danger">{unlockError}</Alert> : null}
              <label className="block text-xs font-bold text-ink-soft">
                <KeyRound className="mr-1 inline h-3.5 w-3.5 text-brand-600" />
                Teacher unlock code
              </label>
              <input
                type="password"
                required={Boolean(quiz?.hasUnlockSecret)}
                value={unlockSecret}
                onChange={(e) => setUnlockSecret(e.target.value)}
                placeholder={quiz?.hasUnlockSecret ? 'Enter teacher unlock code' : 'Click Verify to continue'}
                className="focus-ring h-12 w-full rounded-[14px] border border-line-strong bg-white px-4 text-center font-mono text-base tracking-widest text-ink focus:border-brand-500"
              />
              <Button type="submit" className="h-12 w-full font-bold tracking-wide" loading={unlocking}>
                <Lock className="h-4 w-4" /> VERIFY CODE
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
