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
  GraduationCap,
  KeyRound,
  Lock,
  Maximize2,
  Monitor,
  RefreshCw,
  Send,
  ShieldCheck,
  Wifi,
  XCircle,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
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

const SESSION_KEY_PREFIX = 'sms.quiz.attempt.';

function checkDesktopAllowed() {
  if (typeof window === 'undefined') return true;
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
  const wideEnough = window.innerWidth >= 1024;
  const tallEnough = window.innerHeight >= 700;
  return !isMobileUa && wideEnough && tallEnough;
}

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

export default function PublicQuizPortal() {
  const { quizId, hash } = useParams();
  const storageKey = `${SESSION_KEY_PREFIX}${quizId}`;

  const [desktopAllowed, setDesktopAllowed] = useState(checkDesktopAllowed);
  const [stage, setStage] = useState('loading'); // loading | unavailable | login | info | exam | result
  const [metaError, setMetaError] = useState('');
  const [quiz, setQuiz] = useState(null);
  const [student, setStudent] = useState(null);

  // Login form
  const [studentId, setStudentId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [accessPin, setAccessPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Tokens (kept in memory; sessionStorage only keeps attemptToken for seamless refresh recovery)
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

  // Autosave / network state
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | offline | error
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const revisionRef = useRef({});
  const autoSubmitTriggeredRef = useRef(false);

  // Fullscreen & lock state
  const [fullscreenLocked, setFullscreenLocked] = useState(false);
  const [unlockSecret, setUnlockSecret] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Submit & Result state
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Monitor desktop viewport continuously
  useEffect(() => {
    const onResize = () => setDesktopAllowed(checkDesktopAllowed());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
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
    const needsFsLock = Boolean(quizMeta?.fullscreenRequired && !document.fullscreenElement);
    setFullscreenLocked(Boolean(attemptData.fullscreenLocked) || needsFsLock);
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

  // Initial load: fetch quiz metadata & check if a previous session token can restore the attempt
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const { data } = await api.get(`/public/quizzes/${quizId}/${hash}`);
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
            // Token expired or invalid -> fall back to login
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
        setMetaError(errorMessage(err, 'This quiz link is invalid or unavailable.'));
        setStage('unavailable');
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [quizId, hash, storageKey, hydrateAttempt]);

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
        if (data?.fullscreenLocked) setFullscreenLocked(true);
      } catch {
        // non-fatal
      }
    },
    [attemptId, stage, authHeaders],
  );

  // Flush offline IndexedDB answer queue safely without overwriting newer server answers
  // or deleting newer local answers written while the sync request is in flight.
  const flushOfflineQueue = useCallback(async () => {
    if (!attemptId || !attemptTokenRef.current) return;
    const queued = await getPendingAnswers(attemptId);
    if (!queued.length) {
      setPendingCount(0);
      return;
    }

    // Discard any queued item whose clientRevision is already superseded by the server revision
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
  }, [attemptId, authHeaders]);

  // Network online / offline monitoring
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      logSecurityEvent('connection_restored', 'Internet connection restored');
      flushOfflineQueue();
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

  // When entering exam stage, sync any unsaved answers previously queued in IndexedDB
  useEffect(() => {
    if (stage !== 'exam' || !attemptId || !navigator.onLine) return undefined;
    const timer = window.setTimeout(() => {
      void flushOfflineQueue();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [stage, attemptId, flushOfflineQueue]);

  const submitExam = useCallback(
    async (isAuto = false) => {
      if (!attemptId || !attemptTokenRef.current || submitting) return;
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      try {
        await flushOfflineQueue().catch(() => {});
        const { data } = await api.post(
          `/public/quizzes/attempts/${attemptId}/submit`,
          {},
          { headers: authHeaders() },
        );
        await clearPendingAnswers(attemptId).catch(() => {});
        setQuiz(data.quiz);
        setResult(data.result);
        setFullscreenLocked(false);
        setStage('result');
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (err) {
        if (!isAuto) {
          alert(errorMessage(err, 'Could not submit exam. Please try again.'));
        }
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, submitting, flushOfflineQueue, authHeaders],
  );

  // Server-authoritative countdown timer
  useEffect(() => {
    if (stage !== 'exam' || !attempt?.expiresAt) return undefined;
    const expiresMs = new Date(attempt.expiresAt).getTime();
    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((expiresMs - serverNow) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        submitExam(true);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [stage, attempt?.expiresAt, serverOffsetMs, submitExam]);

  // Periodically check server state (picks up teacher extra-time adjustments!)
  useEffect(() => {
    if (stage !== 'exam' || !attempt?.attemptId) return undefined;
    const poller = setInterval(async () => {
      if (!navigator.onLine || !attemptTokenRef.current) return;
      try {
        const { data } = await api.get(`/public/quizzes/attempts/${attempt.attemptId}`, {
          headers: authHeaders(),
        });
        if (data.serverTime) setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
        if (data.state === 'completed') {
          setQuiz(data.quiz);
          setResult(data.result);
          setFullscreenLocked(false);
          setStage('result');
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        } else if (data.attempt?.expiresAt) {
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
    }, 20000);
    return () => clearInterval(poller);
  }, [stage, attempt?.attemptId, authHeaders]);

  // Security listeners during active exam
  useEffect(() => {
    if (stage !== 'exam') return undefined;

    const onContextMenu = (e) => {
      e.preventDefault();
      logSecurityEvent('context_menu', 'Right-click context menu blocked');
    };
    const onCopyPaste = (e) => {
      e.preventDefault();
      logSecurityEvent('copy_paste', `${e.type} blocked`);
    };
    const onKeyDown = (e) => {
      const k = e.key?.toLowerCase();
      const blocked =
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(k)) ||
        (e.ctrlKey && ['u', 'c', 'v', 'x', 'p', 's'].includes(k));
      if (blocked) {
        e.preventDefault();
        logSecurityEvent('shortcut_blocked', `Blocked shortcut: ${e.ctrlKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key}`);
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        logSecurityEvent('tab_hidden', 'Student switched away from exam tab');
      }
    };
    const onBlur = () => {
      logSecurityEvent('window_blur', 'Exam browser window lost focus');
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && quiz?.fullscreenRequired) {
        setFullscreenLocked(true);
        logSecurityEvent('fullscreen_exit', 'Student exited fullscreen mode');
      }
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('cut', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('cut', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [stage, quiz?.fullscreenRequired, logSecurityEvent]);

  // Save single answer immediately to MongoDB with retry + IndexedDB fallback
  const persistAnswer = useCallback(
    async (questionId, nextAnswer, navIndex = currentIdx) => {
      if (!attemptId || !attemptTokenRef.current) return;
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
        if (code === 'FULLSCREEN_LOCKED') {
          setFullscreenLocked(true);
          return;
        }
        setSaveState(navigator.onLine ? 'error' : 'offline');
      }
    },
    [attemptId, currentIdx, authHeaders],
  );

  const handleVerify = async (e) => {
    e.preventDefault();
    setLoginError('');
    setVerifying(true);
    try {
      const { data } = await api.post(`/public/quizzes/${quizId}/${hash}/verify`, {
        studentId: studentId.trim(),
        courseCode: courseCode.trim(),
        accessPin: accessPin.trim() || undefined,
      });
      if (data.serverTime) setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
      setQuiz(data.quiz);
      setStudent(data.student);

      if (data.state === 'completed') {
        setAttemptToken(data.attemptToken);
        setResult(data.result);
        try {
          sessionStorage.setItem(storageKey, JSON.stringify({ attemptId: data.result.attemptId, token: data.attemptToken }));
        } catch {
          // ignore
        }
        setStage('result');
        return;
      }

      if (data.state === 'resume') {
        if (data.quiz.fullscreenRequired && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
        hydrateAttempt(data.quiz, data.attempt, data.attemptToken, data.serverTime);
        return;
      }

      setVerifyToken(data.verifyToken);
      setStage('info');
    } catch (err) {
      setLoginError(errorMessage(err, 'Verification failed. Check your Student ID and course code.'));
    } finally {
      setVerifying(false);
    }
  };

  const handleStartQuiz = async () => {
    setStartError('');
    setStarting(true);
    try {
      if (quiz?.fullscreenRequired) {
        try {
          if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } catch {
          setStartError('Fullscreen mode is required to begin this examination. Please allow fullscreen and click START QUIZ again.');
          setStarting(false);
          return;
        }
        if (!document.fullscreenElement) {
          setStartError('Fullscreen mode could not be activated. Please use a supported desktop browser and try again.');
          setStarting(false);
          return;
        }
      }

      const { data } = await api.post(
        `/public/quizzes/${quizId}/${hash}/start`,
        {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          platform: navigator.platform || '',
        },
        { headers: { Authorization: `Bearer ${verifyToken}` } },
      );

      if (data.state === 'completed') {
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

  const handleUnlockFullscreen = async (e) => {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      await api.post(
        `/public/quizzes/attempts/${attempt.attemptId}/unlock`,
        { secret: unlockSecret.trim() },
        { headers: authHeaders() },
      );
      if (quiz?.fullscreenRequired && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      setFullscreenLocked(false);
      setUnlockSecret('');
    } catch (err) {
      setUnlockError(errorMessage(err, 'Invalid unlock secret.'));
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
      a.download = `result-${result.studentNumber || 'student'}.pdf`;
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
    setAnswers((prev) => ({ ...prev, [questionId]: nextAnswer }));
    persistAnswer(questionId, nextAnswer, currentIdx);
  };

  // Desktop-only blocking screen
  if (!desktopAllowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 p-6 text-white">
        <div className="max-w-md rounded-3xl border border-white/15 bg-white/10 p-8 text-center backdrop-blur">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
            <Monitor className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold">Desktop Computer Required</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Please use a desktop or laptop computer to take this examination.
          </p>
          <p className="mt-4 text-xs text-slate-400">
            Minimum display requirement: 1024 × 700 pixels (current: {typeof window !== 'undefined' ? `${window.innerWidth} × ${window.innerHeight}` : '—'}).
          </p>
        </div>
      </div>
    );
  }

  if (stage === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Loading examination portal…</p>
      </div>
    );
  }

  if (stage === 'unavailable') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <XCircle className="mx-auto h-12 w-12 text-rose-500" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Examination Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">{metaError}</p>
        </div>
      </div>
    );
  }

  // LOGIN STAGE
  if (stage === 'login') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6">
        <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/15 bg-white shadow-2xl">
          <div className="bg-gradient-to-r from-indigo-900 to-brand-700 px-8 py-6 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
                <GraduationCap className="h-6 w-6 text-amber-300" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-200">Online Examination Portal</p>
                <h1 className="text-xl font-bold">{quiz?.title}</h1>
              </div>
            </div>
            <p className="mt-3 text-xs text-indigo-100">
              {quiz?.courseCode} · {quiz?.courseTitle} — {quiz?.program}
            </p>
          </div>

          <form onSubmit={handleVerify} className="space-y-4 p-8">
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-xs">
              <div><p className="font-mono font-bold text-slate-900">{quiz?.durationMinutes} min</p><p className="text-slate-500">Duration</p></div>
              <div><p className="font-mono font-bold text-slate-900">{quiz?.totalMarks} pts</p><p className="text-slate-500">Total Marks</p></div>
              <div><p className="font-mono font-bold text-slate-900">{quiz?.questionCount}</p><p className="text-slate-500">Questions</p></div>
            </div>

            {loginError ? <Alert tone="danger">{loginError}</Alert> : null}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Student ID *</label>
              <input
                type="text"
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g., CS/001/26"
                className="focus-ring h-11 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-sm uppercase text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Course Code *</label>
              <input
                type="text"
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g., CS101"
                className="focus-ring h-11 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-sm uppercase text-slate-900"
              />
            </div>

            {quiz?.requiresAccessPin ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Exam Access PIN *</label>
                <input
                  type="password"
                  required
                  value={accessPin}
                  onChange={(e) => setAccessPin(e.target.value)}
                  placeholder="Enter room PIN provided by instructor"
                  className="focus-ring h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900"
                />
              </div>
            ) : null}

            <Button type="submit" className="h-11 w-full" loading={verifying}>
              <ShieldCheck className="h-4 w-4" /> Verify Identity & Continue
            </Button>

            <p className="text-center text-[11px] text-slate-400">
              Desktop-only · One attempt per student · Timer starts only when you click START QUIZ.
            </p>
          </form>
        </div>
      </div>
    );
  }

  // EXAM INFORMATION & START STAGE
  if (stage === 'info') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
          <div className="bg-slate-900 px-8 py-6 text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-300">Verified Student Examination Brief</p>
            <h1 className="mt-1 text-2xl font-bold">{quiz?.title}</h1>
            <p className="mt-1 text-sm text-slate-300">{quiz?.courseCode} · {quiz?.courseTitle}</p>
          </div>

          <div className="space-y-6 p-8">
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div><p className="text-xs text-slate-500">Student Name</p><p className="font-bold text-slate-900">{student?.name}</p></div>
              <div><p className="text-xs text-slate-500">Student ID</p><p className="font-mono font-bold text-slate-900">{student?.studentNumber}</p></div>
              <div><p className="text-xs text-slate-500">Instructor</p><p className="font-semibold text-slate-800">{quiz?.teacherName}</p></div>
              <div><p className="text-xs text-slate-500">Duration</p><p className="font-semibold text-slate-800">{quiz?.durationMinutes} minutes</p></div>
              <div><p className="text-xs text-slate-500">Total / Pass Marks</p><p className="font-mono font-semibold text-slate-800">{quiz?.totalMarks} / {quiz?.passMarks}</p></div>
              <div><p className="text-xs text-slate-500">Questions</p><p className="font-mono font-semibold text-slate-800">{quiz?.questionCount}</p></div>
            </div>

            {quiz?.instructions ? (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-800">Instructions</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{quiz.instructions}</p>
              </div>
            ) : null}

            <Alert tone="warning" title="Before you begin">
              Your timer starts the moment you click <strong>START QUIZ</strong> and cannot be paused.
              {quiz?.fullscreenRequired ? ' Fullscreen mode will be activated and must remain active until submission.' : ''}
              {' '}Answers are saved automatically to the server as you select them.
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

  // RESULT STAGE
  if (stage === 'result') {
    const passed = Boolean(result?.passed);
    const showScore = result?.showResultsImmediately !== false;
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-100 to-indigo-50 px-6 py-10">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
            <div
              className={`px-8 py-10 text-center text-white ${
                !showScore
                  ? 'bg-gradient-to-r from-indigo-700 to-slate-800'
                  : passed
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                    : 'bg-gradient-to-r from-rose-600 to-red-700'
              }`}
            >
              <div className={`mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-white/20 ${passed ? 'animate-pop' : 'animate-shake'}`}>
                {!showScore ? (
                  <CheckCircle2 className="h-11 w-11 text-white" />
                ) : passed ? (
                  <CheckCircle2 className="h-11 w-11 text-white" />
                ) : (
                  <XCircle className="h-11 w-11 text-white" />
                )}
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight">
                {!showScore ? 'Examination Submitted' : passed ? 'PASS' : 'FAIL'}
              </h1>
              <p className="mt-2 text-sm text-white/90">
                {result?.studentName} ({result?.studentNumber}) · {quiz?.courseCode} — {quiz?.title}
              </p>
              <p className="mt-1 text-xs text-white/75">Submitted: {formatQuizDateTime(result?.submittedAt)}</p>
            </div>

            <div className="space-y-6 p-8">
              {showScore ? (
                <>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div className="rounded-2xl bg-slate-50 p-4 text-center">
                      <p className="text-xs text-slate-500">Earned Marks</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{result?.earnedMarks} / {result?.maxMarks}</p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-4 text-center">
                      <p className="text-xs text-slate-500">Percentage</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-brand-700">{result?.percentage}%</p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50 p-4 text-center">
                      <p className="text-xs text-emerald-700">Correct</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-emerald-800">{result?.correctCount ?? 0}</p>
                    </div>
                    <div className="rounded-2xl bg-rose-50 p-4 text-center">
                      <p className="text-xs text-rose-700">Incorrect / Skipped</p>
                      <p className="mt-1 font-mono text-2xl font-bold text-rose-800">
                        {(result?.incorrectCount ?? 0) + (result?.unansweredCount ?? 0)}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <Alert tone="info" title="Submission received">
                  Your answers have been recorded safely. Your instructor will release detailed marks later.
                </Alert>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button onClick={handleDownloadPdf} loading={downloadingPdf}>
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

  // ACTIVE EXAM STAGE
  const currentAnswer = activeQuestion ? answers[activeQuestion.id] || {} : {};
  const timerUrgent = remainingSeconds <= 300;

  return (
    <div className="flex min-h-screen select-none flex-col bg-slate-100">
      {/* Sticky Top Exam Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-sm">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{quiz?.title}</p>
          <p className="truncate text-xs text-slate-500">
            {attempt?.studentName} ({attempt?.studentNumber}) · {quiz?.courseCode}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Save & connection indicator */}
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
                <button type="button" onClick={flushOfflineQueue} className="text-rose-700 underline">
                  Retry save
                </button>
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Saved</span>
              </>
            )}
          </div>

          {/* Authoritative server countdown */}
          <div
            className={`flex items-center gap-2 rounded-xl px-4 py-1.5 font-mono text-lg font-extrabold ${
              timerUrgent ? 'bg-rose-100 text-rose-700 animate-pulse' : 'bg-slate-900 text-white'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatDuration(remainingSeconds)}
          </div>

          <Button variant="primary" size="sm" onClick={() => setConfirmSubmitOpen(true)}>
            <Send className="h-3.5 w-3.5" /> Submit Exam
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-6 lg:grid-cols-[1fr_280px]">
        {/* Question Card */}
        <section className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          {activeQuestion ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <span className="text-sm font-bold text-brand-700">
                  Question {currentIdx + 1} of {questions.length}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700">
                  {activeQuestion.marks} mark{Number(activeQuestion.marks) === 1 ? '' : 's'}
                </span>
              </div>

              <h2 className="whitespace-pre-wrap text-lg font-semibold leading-relaxed text-slate-900">
                {activeQuestion.text}
              </h2>

              {/* Multiple Choice */}
              {(activeQuestion.type === 'mcq_single' || activeQuestion.type === 'mcq_multiple') && (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-500">
                    {activeQuestion.type === 'mcq_single' ? 'Select one answer:' : 'Select all answers that apply:'}
                  </p>
                  {(activeQuestion.options || []).map((opt) => {
                    const selected = (currentAnswer.selectedOptionIds || []).includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 text-sm transition ${
                          selected
                            ? 'border-brand-500 bg-brand-50 text-brand-900 ring-1 ring-brand-500'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type={activeQuestion.type === 'mcq_single' ? 'radio' : 'checkbox'}
                          name={`q-${activeQuestion.id}`}
                          checked={selected}
                          onChange={() => {
                            let nextIds;
                            if (activeQuestion.type === 'mcq_single') {
                              nextIds = [opt.id];
                            } else {
                              nextIds = selected
                                ? (currentAnswer.selectedOptionIds || []).filter((id) => id !== opt.id)
                                : [...(currentAnswer.selectedOptionIds || []), opt.id];
                            }
                            setAnswerFor(activeQuestion.id, {
                              selectedOptionIds: nextIds,
                              booleanAnswer: null,
                              matchingAnswers: [],
                            });
                          }}
                          className="h-4 w-4 text-brand-600"
                        />
                        <span>{opt.text}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* True / False */}
              {activeQuestion.type === 'true_false' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[true, false].map((val) => {
                    const selected = currentAnswer.booleanAnswer === val;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() =>
                          setAnswerFor(activeQuestion.id, {
                            selectedOptionIds: [],
                            booleanAnswer: val,
                            matchingAnswers: [],
                          })
                        }
                        className={`rounded-2xl border p-5 text-base font-bold transition ${
                          selected
                            ? 'border-brand-500 bg-brand-50 text-brand-900 ring-1 ring-brand-500'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {val ? 'True' : 'False'}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matching */}
              {activeQuestion.type === 'matching' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">Match each item in Column A with its corresponding option from Column B.</p>
                  {(activeQuestion.leftItems || []).map((left) => {
                    const currentPairs = currentAnswer.matchingAnswers || [];
                    const selectedRight = currentPairs.find((m) => m.leftId === left.id)?.rightKey || '';
                    return (
                      <div
                        key={left.id}
                        className="grid grid-cols-[1fr_1fr] items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="font-semibold text-slate-800">{left.text}</div>
                        <select
                          value={selectedRight}
                          onChange={(e) => {
                            const val = e.target.value;
                            const filtered = currentPairs.filter((m) => m.leftId !== left.id);
                            const nextPairs = val ? [...filtered, { leftId: left.id, rightKey: val }] : filtered;
                            setAnswerFor(activeQuestion.id, {
                              selectedOptionIds: [],
                              booleanAnswer: null,
                              matchingAnswers: nextPairs,
                            });
                          }}
                          className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
                        >
                          <option value="">Select a match…</option>
                          {(activeQuestion.rightItems || []).map((r) => (
                            <option key={r.rightKey} value={r.rightKey}>
                              {r.text}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
            <Button
              variant="secondary"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="h-4 w-4" /> Previous
            </Button>
            {currentIdx < questions.length - 1 ? (
              <Button onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={() => setConfirmSubmitOpen(true)}>
                <Send className="h-4 w-4" /> Review & Submit
              </Button>
            )}
          </div>
        </section>

        {/* Right Question Navigation Panel */}
        <aside className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm h-fit">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Question Navigator</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {answeredCount} answered · {unansweredCount} unanswered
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
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-10 rounded-xl font-mono text-xs font-bold transition ${
                    isCurrent
                      ? 'bg-brand-600 text-white ring-2 ring-brand-300'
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

      {/* Manual Submission Confirmation Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Submit Examination?</h3>
            <p className="mt-2 text-sm text-slate-600">
              You have answered <strong>{answeredCount}</strong> of <strong>{questions.length}</strong> questions.
            </p>
            {unansweredCount > 0 ? (
              <Alert tone="warning" title={`${unansweredCount} unanswered question${unansweredCount === 1 ? '' : 's'}`} className="mt-3">
                You still have unanswered questions. Once submitted, your answers are permanently locked and cannot be changed.
              </Alert>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>Continue Exam</Button>
              <Button onClick={() => submitExam(false)} loading={submitting}>Confirm & Submit</Button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Exit Invigilator Lock Screen */}
      {fullscreenLocked && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-6 text-white backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-slate-900 p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400">
              <Lock className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold">Examination Locked</h2>
            <p className="mt-2 text-sm text-slate-300">
              Fullscreen mode was exited. This event has been recorded. Call your teacher or invigilator to unlock and continue.
            </p>
            <p className="mt-2 font-mono text-xs text-amber-300">
              Time remaining continues: {formatDuration(remainingSeconds)}
            </p>

            <form onSubmit={handleUnlockFullscreen} className="mt-6 space-y-3 text-left">
              {unlockError ? <Alert tone="danger">{unlockError}</Alert> : null}
              <label className="block text-xs font-semibold text-slate-300">
                <KeyRound className="mr-1 inline h-3.5 w-3.5" />
                {quiz?.hasUnlockSecret ? 'Teacher Unlock Secret' : 'Click below to re-enter fullscreen'}
              </label>
              {quiz?.hasUnlockSecret ? (
                <input
                  type="password"
                  required
                  value={unlockSecret}
                  onChange={(e) => setUnlockSecret(e.target.value)}
                  placeholder="Enter invigilator code"
                  className="focus-ring h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm text-white"
                />
              ) : null}
              <Button type="submit" className="h-11 w-full" loading={unlocking}>
                <Maximize2 className="h-4 w-4" /> Unlock & Resume Fullscreen
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
