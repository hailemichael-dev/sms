import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowLeft,
  CircleCheck,
  Clock3,
  FileText,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UploadCloud,
  UserRound,
} from 'lucide-react';
import { api } from '../lib/api';
import Alert from '../components/ui/Alert';
import Spinner from '../components/ui/Spinner';

const STATUS_COPY = {
  open: { label: 'Open for submissions', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  scheduled: { label: 'Opens later', tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  closed: { label: 'Closed', tone: 'bg-slate-200 text-slate-700 border-slate-300' },
  draft: { label: 'Not published', tone: 'bg-slate-200 text-slate-700 border-slate-300' },
  disabled: { label: 'Portal disabled', tone: 'bg-slate-200 text-slate-700 border-slate-300' },
};

const ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function formatDate(value) {
  if (!value) return 'No deadline';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'No deadline';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function errorMessage(error) {
  return error?.response?.data?.message || 'Something went wrong. Check your connection and try again.';
}

function calculateTimeLeft(targetDate) {
  if (!targetDate) return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const diff = new Date(targetDate).getTime() - Date.now();
  if (diff <= 0) return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / 1000 / 60) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { expired: false, days, hours, minutes, seconds };
}

function CountdownTimer({ targetDate }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTimeLeft(targetDate));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft(targetDate));
    }, 1000);
    return () => clearInterval(timer);
  }, [targetDate]);

  if (!targetDate) {
    return <span className="text-xs text-slate-500">No deadline set</span>;
  }

  if (timeLeft.expired) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-600 border border-rose-200">
        Deadline has passed
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-col items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-center min-w-[3rem]">
        <span className="font-mono text-base font-bold text-sky-800">{String(timeLeft.days).padStart(2, '0')}</span>
        <span className="text-[9px] uppercase tracking-wider text-sky-600">Days</span>
      </div>
      <span className="font-bold text-slate-400">:</span>
      <div className="flex flex-col items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-center min-w-[3rem]">
        <span className="font-mono text-base font-bold text-sky-800">{String(timeLeft.hours).padStart(2, '0')}</span>
        <span className="text-[9px] uppercase tracking-wider text-sky-600">Hours</span>
      </div>
      <span className="font-bold text-slate-400">:</span>
      <div className="flex flex-col items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-center min-w-[3rem]">
        <span className="font-mono text-base font-bold text-sky-800">{String(timeLeft.minutes).padStart(2, '0')}</span>
        <span className="text-[9px] uppercase tracking-wider text-sky-600">Mins</span>
      </div>
      <span className="font-bold text-slate-400">:</span>
      <div className="flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-center min-w-[3rem]">
        <span className="font-mono text-base font-bold text-amber-700">{String(timeLeft.seconds).padStart(2, '0')}</span>
        <span className="text-[9px] uppercase tracking-wider text-amber-600">Secs</span>
      </div>
    </div>
  );
}

function Seal() {
  return (
    <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-[#eaf2ff] text-[#2563eb] shadow-[0_10px_22px_-14px_rgba(37,99,235,0.6)] ring-1 ring-brand-100">
      <GraduationCap className="h-5 w-5" />
    </span>
  );
}

export default function PublicAssessment() {
  const { hash: pathHash } = useParams();
  const [params] = useSearchParams();
  const hash = String(pathHash || params.get('hash') || '').trim().toLowerCase();
  const [loading, setLoading] = useState(true);
  const [metaError, setMetaError] = useState('');
  const [meta, setMeta] = useState(null);
  const [studentNumber, setStudentNumber] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [formError, setFormError] = useState('');
  const [verified, setVerified] = useState(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploaded, setUploaded] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMetaError('');
    setMeta(null);
    setVerified(null);
    setUploaded(null);

    if (!/^[a-f0-9]{32}$/.test(hash)) {
      setLoading(false);
      setMetaError('This assessment link is incomplete. Ask your teacher for the full link.');
      return undefined;
    }

    api
      .get(`/public/assessments/${hash}`)
      .then(({ data }) => {
        if (active) setMeta(data.assessment);
      })
      .catch((error) => {
        if (active) setMetaError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hash]);

  const status = STATUS_COPY[meta?.status] ?? STATUS_COPY.closed;
  const canOpen = meta?.status === 'open' || meta?.status === 'closed';
  const deadline = useMemo(() => formatDate(meta?.closesAt || meta?.dueDate), [meta]);

  async function onVerify(event) {
    event.preventDefault();
    setFormError('');
    setVerifying(true);
    try {
      const { data } = await api.post(`/public/assessments/${hash}/verify`, { studentNumber, accessCode });
      setVerified(data);
      setStudentNumber(data.student?.studentNumber || studentNumber);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setVerifying(false);
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    setUploadError('');
    if (!file) {
      setUploadError('Choose a PDF or Word document first.');
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setUploadError('The document must be smaller than 30 MB.');
      return;
    }
    setUploading(true);
    try {
      const { data } = await api.post(`/public/assessments/${hash}/submissions`, file, {
        params: {
          studentNumber: verified?.student?.studentNumber || studentNumber,
          accessCode,
          filename: file.name,
          note,
        },
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        timeout: 60_000,
      });
      setUploaded(data.submission);
      const canSubmitAgain =
        data.assessment?.status === 'open' && data.assessment?.allowResubmission !== false;
      setVerified((current) => ({
        ...current,
        submission: data.submission,
        canSubmit: canSubmitAgain,
        canResubmit: canSubmitAgain,
      }));
      setFile(null);
      setNote('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (error) {
      setUploadError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  function resetStudent() {
    setVerified(null);
    setUploaded(null);
    setFile(null);
    setNote('');
    setFormError('');
    setUploadError('');
    setAccessCode('');
  }

  const submission = uploaded || verified?.submission;

  return (
    <div className="relative min-h-screen overflow-hidden text-ink">
      <svg className="pointer-events-none absolute -left-28 -top-28 h-[420px] w-[420px] opacity-70" viewBox="0 0 420 420" fill="none" aria-hidden="true">
        <circle cx="190" cy="180" r="200" fill="#dbeafe" opacity="0.65" />
        <circle cx="330" cy="320" r="120" fill="#ede9fe" opacity="0.5" />
      </svg>

      <header className="relative mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="focus-ring flex items-center gap-3 rounded-2xl">
          <Seal />
          <span>
            <span className="block text-sm font-extrabold tracking-tight text-ink">SMS Portal</span>
            <span className="block text-[11px] text-muted">Assessment desk</span>
          </span>
        </Link>
        <Link
          to="/"
          className="focus-ring inline-flex items-center gap-2 rounded-full border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Student portal
        </Link>
      </header>

      <main className="relative mx-auto grid max-w-6xl gap-6 px-5 pb-12 sm:px-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-8">
        <section className="pb-2 pt-4 sm:pt-8">
          <p className="flex items-center gap-2 text-[11px] font-semibold text-brand-600">
            <span className="tassel-tick" aria-hidden="true" />
            PUBLIC ASSESSMENT
          </p>
          <h1 className="mt-4 max-w-xl text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-ink sm:text-[3.35rem]">
            Submit your work without the <span className="text-brand-gradient">noise.</span>
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-ink-soft sm:text-base">
            One private link, one assessment. Your teacher will give you the class code in person. Use your student ID
            and that code to open the brief and send your document.
          </p>

          <div className="mt-8 grid max-w-lg gap-3 sm:grid-cols-3">
            {[
              ['Open', 'Use the link from your teacher', 'bg-[#eaf2ff] text-[#2563eb]'],
              ['Verify', 'Student ID and private code', 'bg-[#e7fbf0] text-[#16a35d]'],
              ['Submit', 'PDF or Word, sent directly', 'bg-[#f2efff] text-[#7c3aed]'],
            ].map(([title, body, tone], index) => (
              <div key={title} className="glass rounded-[18px] p-4">
                <span className={`grid h-8 w-8 place-items-center rounded-full font-mono text-[11px] font-bold ${tone}`}>0{index + 1}</span>
                <p className="mt-3 text-sm font-bold text-ink">{title}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{body}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-ink-soft">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Private file access
            </span>
            <span className="inline-flex items-center gap-2">
              <LockKeyhole className="h-4 w-4 text-brand-600" />
              Code protected
            </span>
            <span className="inline-flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-amber-500" />
              Deadline enforced
            </span>
          </div>
        </section>

        <section className="lg:pt-2">
          <div className="glass overflow-hidden rounded-[26px] text-ink shadow-[0_30px_70px_-36px_rgba(37,99,235,0.5)]">
            <div className="border-b border-slate-200/80 px-6 py-5 sm:px-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.18em] text-slate-500">
                    {hash ? `REF ${hash.slice(0, 10).toUpperCase()}` : 'ASSESSMENT LINK'}
                  </p>
                  <h2 className="mt-1.5 text-xl font-semibold tracking-tight">
                    {loading ? 'Opening assessment…' : meta?.title || 'Assessment'}
                  </h2>
                </div>
                {meta ? (
                  <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${status.tone}`}>
                    {status.label}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="px-6 py-6 sm:px-7">
              {loading ? (
                <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-sm text-slate-500">
                  <Spinner className="h-6 w-6" />
                  Loading the assessment details…
                </div>
              ) : metaError ? (
                <div className="space-y-4">
                  <Alert tone="danger" title="This link cannot be opened">
                    {metaError}
                  </Alert>
                  <p className="text-sm leading-6 text-slate-500">
                    Ask your teacher to copy the full link again. Links are unique to one assessment.
                  </p>
                </div>
              ) : meta && !canOpen ? (
                <div className="space-y-4">
                  <Alert tone="warning" title={status.label}>
                    {meta.status === 'scheduled'
                      ? `This portal opens on ${formatDate(meta.opensAt)}.`
                      : 'This assessment is not accepting submissions right now.'}
                  </Alert>
                  <dl className="grid gap-3 text-sm">
                    <div className="flex justify-between gap-4 border-b border-slate-200 pb-3">
                      <dt className="text-slate-500">Course</dt>
                      <dd className="text-right font-medium">{meta.courseCode || meta.courseTitle || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-slate-200 pb-3">
                      <dt className="text-slate-500">Deadline</dt>
                      <dd className="text-right font-medium">{deadline}</dd>
                    </div>
                  </dl>
                </div>
              ) : verified ? (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-900">
                        <Clock3 className="h-4 w-4 text-sky-600" /> Deadline countdown
                      </span>
                      <span className="text-xs font-medium text-slate-500">{deadline}</span>
                    </div>
                    <CountdownTimer targetDate={meta.closesAt || meta.dueDate} />
                  </div>

                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                    <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-emerald-100 text-emerald-700">
                      {verified.student?.photoUrl ? (
                        <img src={verified.student.photoUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <UserRound className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-emerald-950">{verified.student?.name}</p>
                      <p className="truncate text-xs text-emerald-700">
                        {[verified.student?.studentNumber, verified.student?.program].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={resetStudent}
                      className="focus-ring rounded-lg px-2 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                    >
                      Switch
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
                        <FileText className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">Assessment brief</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {meta.hasDocument
                            ? 'Download the brief, complete it, then return here to submit.'
                            : 'Your teacher has not attached a brief file. Follow the instructions below.'}
                        </p>
                        {meta.instructions ? (
                          <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{meta.instructions}</p>
                        ) : null}
                      </div>
                    </div>
                    {meta.hasDocument ? (
                      <a
                        href={`/api/public/assessments/${hash}/document/download`}
                        download
                        className="brand-gradient mt-4 inline-flex h-10 items-center gap-2 rounded-[12px] px-4 text-xs font-semibold text-white shadow-[0_10px_22px_-12px_rgba(37,99,235,0.85)] transition hover:brightness-105"
                      >
                        <ArrowDownToLine className="h-4 w-4" />
                        Download assessment document
                      </a>
                    ) : null}
                  </div>

                  {submission ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                      <div className="flex items-start gap-3">
                        <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900">
                            {submission.status === 'graded'
                              ? 'Graded by your teacher'
                              : submission.status === 'returned'
                                ? 'Returned for another attempt'
                                : 'Submission received'}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {submission.fileName} {formatBytes(submission.bytes) ? `· ${formatBytes(submission.bytes)}` : ''}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Version {submission.revision} · {formatDate(submission.submittedAt)}
                          </p>
                          {submission.status !== 'submitted' && submission.score !== null ? (
                            <p className="mt-2 text-sm font-semibold text-slate-700">
                              Score: {submission.score} / {meta.maxScore}
                            </p>
                          ) : null}
                          {submission.feedback ? (
                            <p className="mt-2 rounded-xl bg-white px-3 py-2 text-xs leading-5 text-slate-600">
                              {submission.feedback}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {verified.canSubmit ? (
                    <form onSubmit={onSubmit} className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {submission ? 'Send a new version' : 'Submit your document'}
                          </p>
                          <p className="text-xs text-slate-500">PDF or Word, up to 30 MB.</p>
                        </div>
                        {submission?.status === 'returned' ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                            Resubmission allowed
                          </span>
                        ) : null}
                      </div>

                      <label className="focus-within:ring-4 focus-within:ring-brand-100 block cursor-pointer rounded-[16px] border border-dashed border-brand-200 bg-brand-50/40 p-4 transition hover:border-brand-300 hover:bg-brand-50/70">
                        <input
                          ref={fileRef}
                          type="file"
                          accept={ACCEPT}
                          className="sr-only"
                          onChange={(event) => {
                            setUploadError('');
                            setFile(event.target.files?.[0] || null);
                          }}
                        />
                        <span className="flex items-center gap-3">
                          <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600">
                            <UploadCloud className="h-5 w-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-800">
                              {file ? file.name : 'Choose a PDF or Word document'}
                            </span>
                            <span className="block text-xs text-slate-500">
                              {file ? formatBytes(file.size) : 'Tap to browse your files'}
                            </span>
                          </span>
                        </span>
                      </label>

                      <label className="block">
                        <span className="text-xs font-medium text-slate-600">Note for your teacher (optional)</span>
                        <textarea
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          maxLength={1000}
                          rows={3}
                          className="focus-ring mt-1.5 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400"
                          placeholder="Anything your teacher should know about this submission"
                        />
                      </label>

                      {uploadError ? <Alert tone="danger">{uploadError}</Alert> : null}

                      <button
                        type="submit"
                        disabled={uploading}
                        className="focus-ring brand-gradient inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.85)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {uploading ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
                        {uploading ? 'Sending your document…' : submission ? 'Submit new version' : 'Submit assessment'}
                      </button>
                    </form>
                  ) : submission ? (
                    <Alert tone="success" title="You are all set">
                      Your teacher has this version. You can close this page.
                    </Alert>
                  ) : (
                    <Alert tone="warning" title="Submission is not available">
                      {verified.assessment?.status === 'open'
                        ? 'Your teacher has closed resubmission for this assessment.'
                        : 'This assessment is not accepting documents right now.'}
                    </Alert>
                  )}
                </div>
              ) : (
                <form onSubmit={onVerify} className="space-y-4">
                  <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-900">
                        <Clock3 className="h-4 w-4 text-sky-600" /> Deadline countdown
                      </span>
                      <span className="text-xs font-medium text-slate-500">{deadline}</span>
                    </div>
                    <CountdownTimer targetDate={meta?.closesAt || meta?.dueDate} />
                  </div>

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      {meta?.courseCode || 'Course assessment'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 className="h-3.5 w-3.5" />
                      {deadline}
                    </span>
                  </div>

                  {meta?.maxScore ? (
                    <div className="brand-gradient flex items-center justify-between rounded-[16px] px-4 py-3 text-white shadow-[0_12px_26px_-16px_rgba(37,99,235,0.85)]">
                      <div>
                        <p className="text-[11px] font-medium text-blue-100">Assessment value</p>
                        <p className="text-lg font-bold">{meta.maxScore} marks</p>
                      </div>
                      <span className="rounded-full bg-white/20 px-2.5 py-1 font-mono text-xs font-semibold text-amber-200">{meta.type}</span>
                    </div>
                  ) : null}

                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Student ID</span>
                    <div className="relative mt-1.5">
                      <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={studentNumber}
                        onChange={(event) => setStudentNumber(event.target.value.toUpperCase())}
                        autoComplete="username"
                        required
                        className="focus-ring h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-mono uppercase tracking-wide text-slate-800 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400"
                        placeholder="e.g. SMS-2026-001"
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Assessment code</span>
                    <div className="relative mt-1.5">
                      <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={accessCode}
                        onChange={(event) => setAccessCode(event.target.value.toUpperCase())}
                        autoComplete="one-time-code"
                        required
                        className="focus-ring h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-mono uppercase tracking-[0.2em] text-slate-800 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400"
                        placeholder="From your teacher"
                      />
                    </div>
                  </label>

                  {formError ? <Alert tone="danger">{formError}</Alert> : null}

                  <button
                    type="submit"
                    disabled={verifying}
                    className="focus-ring brand-gradient inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.85)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {verifying ? <Spinner className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
                    {verifying ? 'Checking your details…' : 'Open assessment'}
                  </button>

                  <p className="text-center text-[11px] leading-5 text-slate-500">
                    Only students registered for this course can open or submit this assessment.
                  </p>
                </form>
              )}
            </div>

            <div className="border-t border-line bg-paper-2 px-6 py-4 text-[11px] leading-5 text-muted sm:px-7">
              Keep this link and your assessment code private. If your code does not work, contact the teacher who gave
              it to you.
            </div>
          </div>
        </section>
      </main>

      <footer className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 pb-8 text-[11px] text-muted sm:px-8">
        <span>SMS Portal · Secure assessment submissions</span>
        <span className="flex gap-4">
          <Link to="/privacy" className="transition hover:text-brand-600">
            Privacy
          </Link>
          <Link to="/terms" className="transition hover:text-brand-600">
            Terms
          </Link>
        </span>
      </footer>
    </div>
  );
}
