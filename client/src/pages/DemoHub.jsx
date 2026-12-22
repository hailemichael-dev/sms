import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileUp,
  GripVertical,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  MailCheck,
  Monitor,
  MonitorX,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { detectCurrentDevice } from '../lib/deviceDetect';
import { enablePush, pushSupported, showLocalNotification } from '../lib/push';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import CodeInput from '../components/ui/CodeInput';
import PasswordMeter from '../components/ui/PasswordMeter';

const TABS = [
  { key: 'accounts', label: 'Demo Accounts', icon: UserCheck },
  { key: 'verify', label: 'Verification Code', icon: MailCheck },
  { key: 'devices', label: 'Device Limit', icon: Laptop },
  { key: 'reset', label: 'Forgot & Reset', icon: KeyRound },
  { key: 'assessment', label: 'Assessment Portal', icon: FileUp },
  { key: 'quiz', label: 'Online Quiz & Exam', icon: ClipboardCheck },
  { key: 'push', label: 'Browser Push Test', icon: BellRing },
];

const DEMO_ROLES = [
  {
    role: 'ADMIN',
    title: 'Administrator',
    email: 'demo.admin@gmail.com',
    desc: 'Staff accounts, 2-device session monitor, audit logs, system settings, and export center.',
    features: ['Live platform KPIs', 'Session monitoring', 'Audit logs', 'Maintenance mode'],
  },
  {
    role: 'REGISTRAR',
    title: 'Registrar',
    email: 'demo.registrar@gmail.com',
    desc: 'Departments, programmes, offerings, student registration, GPA, graduation, ID cards, and transcripts.',
    features: ['Ethiopian calendar', 'Result review & publish', 'QR certificates', 'Student lifecycle'],
  },
  {
    role: 'TEACHER',
    title: 'Teacher / Faculty',
    email: 'demo.teacher@gmail.com',
    desc: 'Assigned courses, attendance, assessments, quiz builder, live monitoring, and department ranking.',
    features: ['Course mark policy (100%)', 'Auto-synced quiz marks', 'Security alerts', 'Department ranking'],
  },
  {
    role: 'ACCOUNTANT',
    title: 'Accountant / Finance',
    email: 'demo.accountant@gmail.com',
    desc: 'Monthly fee cycles, collections, waivers, overdue holds, Chapa/CBE verification, and 13-month analytics.',
    features: ['13-month trend chart', 'Chapa & CBE checks', 'Waivers & holds', 'Printable receipts'],
  },
];

const MATCHING_LEFT = [
  { id: 'l1', text: 'HTML', marks: 2 },
  { id: 'l2', text: 'CSS', marks: 2 },
  { id: 'l3', text: 'JavaScript', marks: 2 },
  { id: 'l4', text: 'SQL', marks: 2 },
];
const MATCHING_RIGHT = [
  { key: 'r_db', text: 'Database queries', answerFor: 'l4' },
  { key: 'r_html', text: 'Page structure', answerFor: 'l1' },
  { key: 'r_js', text: 'Interactivity', answerFor: 'l3' },
  { key: 'r_css', text: 'Styling & layout', answerFor: 'l2' },
];

function randomSixDigit() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function AccountsDemo() {
  const navigate = useNavigate();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">All-Role Demo Accounts</h2>
        <p className="mt-1 text-sm text-slate-500">
          Preview all four role workspaces and pre-fill credentials on the sign-in screen. Demo mailboxes are simulated inside this hub so clients never need real email access.
        </p>
      </div>

      <Alert tone="info" title="Safe Portfolio Sandbox">
        Real staff accounts remain protected by Argon2id hashing, email verification, and the 2-device limit. Use these demo cards to inspect each role, or test every security workflow in the tabs above.
      </Alert>

      <div className="grid gap-4 md:grid-cols-2">
        {DEMO_ROLES.map((item) => (
          <div key={item.role} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-brand-700">
                  {item.role}
                </span>
                <span className="font-mono text-xs text-slate-400">2-device max</span>
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
              <div className="mt-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
                <p>Email: <strong>{item.email}</strong></p>
                <p>Password: <strong>Demo@2026!</strong> (read-only)</p>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5 text-xs text-slate-600">
                {item.features.map((f) => (
                  <li key={f} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-5 flex items-center gap-2">
              <Button
                size="sm"
                className="flex-1"
                onClick={() => navigate('/login', { state: { email: item.email, fromDemo: true } })}
              >
                Pre-fill on Sign In
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard?.writeText(item.email).catch(() => {});
                  toast.success(`Copied ${item.email}`);
                }}
              >
                Copy Email
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function VerifyCodeDemo() {
  const [issuedCode, setIssuedCode] = useState(() => randomSixDigit());
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('idle'); // idle | ok | wrong
  const [shake, setShake] = useState(0);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleVerify = () => {
    if (input === issuedCode) {
      setStatus('ok');
      toast.success('6-digit verification code accepted!');
    } else {
      setStatus('wrong');
      setShake((n) => n + 1);
      setInput('');
    }
  };

  const handleResend = () => {
    const next = randomSixDigit();
    setIssuedCode(next);
    setInput('');
    setStatus('idle');
    setCooldown(30);
    toast.info(`New demo code sent: ${next}`);
  };

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">2FA &amp; New-Device Verification Code Demo</h2>
        <p className="mt-1 text-sm text-slate-500">
          When someone signs in from a new browser or has 2-step enabled, the system emails a single-use 6-digit code. Try entering the simulated inbox code below.
        </p>
      </div>

      <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">Simulated Gmail Inbox</p>
        <p className="mt-1 text-sm text-slate-700">
          Your SMS Portal sign-in code is:{' '}
          <span className="ml-1 rounded-md border border-brand-200 bg-white px-2.5 py-0.5 font-mono text-base font-bold tracking-[0.2em] text-brand-800">
            {issuedCode}
          </span>
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        {status === 'ok' ? (
          <Alert tone="success" title="Device verified">
            The 6-digit verification code matched. The browser is now remembered as a known device.
          </Alert>
        ) : null}
        {status === 'wrong' ? (
          <Alert tone="danger" title="Incorrect code">
            That code does not match <strong>{issuedCode}</strong>. Try entering the exact 6-digit code above.
          </Alert>
        ) : null}

        <CodeInput value={input} onChange={setInput} shake={shake} />

        <div className="flex items-center gap-3">
          <Button onClick={handleVerify} disabled={input.length !== 6} className="flex-1">
            Verify Code
          </Button>
          <Button variant="secondary" onClick={handleResend} disabled={cooldown > 0}>
            {cooldown > 0 ? `Resend (${cooldown}s)` : 'Send New Code'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function DeviceLimitDemo() {
  const [devices, setDevices] = useState([
    { id: 'd1', name: 'HP EliteBook 830 G8 · Chrome', status: 'active', idleHours: 1 },
    { id: 'd2', name: 'Office Desktop · Edge', status: 'active', idleHours: 0 },
  ]);
  const [limitModal, setLimitModal] = useState(false);

  const activeCount = devices.filter((d) => d.status === 'active').length;

  const tryLoginNewDevice = () => {
    // Expire ONLY devices idle >= 24h before counting slots
    const updated = devices.map((d) =>
      d.status === 'active' && d.idleHours >= 24 ? { ...d, status: 'expired' } : d,
    );
    const remainingActive = updated.filter((d) => d.status === 'active').length;
    if (remainingActive >= 2) {
      setDevices(updated);
      setLimitModal(true);
      return;
    }
    const nextIdx = updated.length + 1;
    setDevices([
      ...updated,
      { id: `d${nextIdx}`, name: `Device ${nextIdx} · Firefox`, status: 'active', idleHours: 0 },
    ]);
    toast.success(`Device ${nextIdx} signed in cleanly!`);
  };

  const simulateIdle24h = (id) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, idleHours: 25, status: 'expired' } : d)),
    );
    toast.info('Simulated 25 hours of inactivity — ONLY that device expired.');
  };

  const simulateLogout = (id) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: 'logged_out' } : d)),
    );
    toast.success('Database status updated: active -> logged_out. Slot is now free.');
  };

  const reset = () => {
    setDevices([
      { id: 'd1', name: 'HP EliteBook 830 G8 · Chrome', status: 'active', idleHours: 1 },
      { id: 'd2', name: 'Office Desktop · Edge', status: 'active', idleHours: 0 },
    ]);
    setLimitModal(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">2-Device Limit &amp; 24-Hour Inactivity Demo</h2>
          <p className="mt-1 text-sm text-slate-500">
            Maximum <strong>2 active devices</strong> per account across all roles. Try adding a 3rd device below to see the exact fullscreen warning modal.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={tryLoginNewDevice}>
            <Monitor className="h-4 w-4" /> Attempt 3rd Device Login
          </Button>
          <Button size="sm" variant="secondary" onClick={reset}>
            <RotateCcw className="h-4 w-4" /> Reset
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
        Active Slots Used: <span className="font-mono text-brand-700">{activeCount} / 2</span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {devices.map((d) => (
          <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Laptop className="h-4 w-4 text-slate-600" />
                <span className="text-sm font-semibold text-slate-900">{d.name}</span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  d.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : d.status === 'expired'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {d.status}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Inactivity timer: {d.idleHours}h / 24h
            </p>
            {d.status === 'active' ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => simulateIdle24h(d.id)}>
                  <Clock className="h-3.5 w-3.5" /> Simulate 24h Idle
                </Button>
                <Button size="sm" variant="secondary" onClick={() => simulateLogout(d.id)}>
                  <LogOut className="h-3.5 w-3.5" /> Click Logout
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {limitModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f4b]/75 p-6"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-700">
              <MonitorX className="h-7 w-7" />
            </div>
            <h2 className="mt-5 text-2xl font-bold text-slate-900">Device Limit Reached</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              This account is already signed in on the maximum of <strong>2 active devices</strong>.
            </p>
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-xs leading-relaxed text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Existing logged-in devices remain active and protected. No button is shown to terminate them. Sign out from one active device, or wait 24 hours for an inactive session to expire automatically.
              </span>
            </div>
            <Button variant="secondary" className="mt-6 w-full" onClick={() => setLimitModal(false)}>
              Back to Demo
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ResetPasswordDemo() {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('demo.teacher@gmail.com');
  const [demoCode, setDemoCode] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');

  const sendCode = () => {
    if (!email.includes('@')) {
      setErr('Enter a valid email address.');
      return;
    }
    setErr('');
    const c = randomSixDigit();
    setDemoCode(c);
    setCodeInput('');
    setStep(2);
    toast.info(`Demo reset code generated: ${c}`);
  };

  const verify = () => {
    if (codeInput !== demoCode) {
      setErr(`Incorrect code. Use the simulated inbox code: ${demoCode}`);
      return;
    }
    setErr('');
    setStep(3);
  };

  const save = () => {
    if (password.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setErr('Passwords do not match.');
      return;
    }
    setErr('');
    setStep(4);
    toast.success('Demo password reset complete!');
  };

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Forgot &amp; Reset Password Demo</h2>
        <p className="mt-1 text-sm text-slate-500">
          Walk through the exact 3-step password recovery process with simulated code delivery and live strength checking.
        </p>
      </div>

      <div className="flex items-center gap-2">
        {['Email', 'Verify Code', 'New Password'].map((lbl, idx) => (
          <div key={lbl} className="flex flex-1 flex-col gap-1.5">
            <span className={`h-1.5 rounded-full ${step > idx ? 'bg-brand-600' : 'bg-slate-200'}`} />
            <span className={`text-[11px] font-semibold ${step > idx ? 'text-brand-700' : 'text-slate-400'}`}>{lbl}</span>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        {err ? <Alert tone="danger">{err}</Alert> : null}

        {step === 1 ? (
          <>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Account Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm"
            />
            <Button className="w-full" onClick={sendCode}>Send Reset Code</Button>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className="rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-xs text-brand-900">
              Simulated Inbox Reset Code: <strong className="font-mono text-sm tracking-widest">{demoCode}</strong>
            </div>
            <CodeInput value={codeInput} onChange={setCodeInput} />
            <Button className="w-full" disabled={codeInput.length !== 6} onClick={verify}>Verify Reset Code</Button>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">New Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm"
                placeholder="Choose a strong password"
              />
              <PasswordMeter value={password} className="mt-2.5" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Confirm Password</label>
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm"
                placeholder="Repeat password"
              />
            </div>
            <Button className="w-full" onClick={save}>Save New Password</Button>
          </>
        ) : null}

        {step === 4 ? (
          <div className="space-y-4 text-center py-4">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h3 className="text-lg font-bold text-slate-900">Password Updated</h3>
            <p className="text-xs text-slate-600">All other sessions would be signed out for safety in production.</p>
            <Button variant="secondary" onClick={() => { setStep(1); setPassword(''); setConfirm(''); }}>
              Run Again
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AssessmentDemo() {
  const [sid, setSid] = useState('DEMO-2026-001');
  const [code, setCode] = useState('DEMO123');
  const [stage, setStage] = useState('verify'); // verify | upload | done
  const [fileName, setFileName] = useState('');

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Demo Public Assessment Portal</h2>
        <p className="mt-1 text-sm text-slate-500">
          Preview how students verify their Student ID + private assessment code and submit PDF or Word documents safely.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0b1f4b] px-6 py-4 text-white">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#f5b301]">CS-201 · 20 MARKS</p>
            <h3 className="text-lg font-bold">Assignment 1 — Web Engineering Report</h3>
          </div>
          <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">Open for submissions</span>
        </div>

        <div className="p-6 space-y-4">
          {stage === 'verify' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Student ID</label>
                  <input value={sid} onChange={(e) => setSid(e.target.value)} className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Assessment Code</label>
                  <input value={code} onChange={(e) => setCode(e.target.value)} className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
                </div>
              </div>
              <Button onClick={() => setStage('upload')} className="w-full">
                Open Assignment Desk
              </Button>
            </>
          ) : null}

          {stage === 'upload' ? (
            <div className="space-y-4">
              <Alert tone="success" title="Identity Verified">
                Signed in as <strong>Demo Student ({sid})</strong>. Upload a PDF or Word document below (simulated — nothing leaves your browser).
              </Alert>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition hover:border-brand-500">
                <Upload className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700">{fileName || 'Click to pick a sample PDF/DOCX file'}</p>
                <p className="mt-1 text-xs text-slate-400">Accepted: .pdf, .doc, .docx</p>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="hidden"
                  onChange={(e) => setFileName(e.target.files?.[0]?.name || 'Assignment1_Demo.pdf')}
                />
              </label>
              <div className="flex items-center gap-3">
                <Button variant="secondary" onClick={() => setStage('verify')}>Back</Button>
                <Button className="flex-1" onClick={() => { if (!fileName) setFileName('Assignment1_Demo.pdf'); setStage('done'); }}>
                  Submit Assignment
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'done' ? (
            <div className="space-y-3 py-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h3 className="text-lg font-bold text-slate-900">Submission Recorded</h3>
              <p className="text-xs text-slate-600">
                File <strong>{fileName || 'Assignment1_Demo.pdf'}</strong> received for <strong>{sid}</strong>. In production, graded scores sync automatically into the teacher&apos;s course mark sheet.
              </p>
              <Button variant="secondary" onClick={() => { setStage('verify'); setFileName(''); }}>
                Reset Demo
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function QuizAndBrowserDemo() {
  const device = useMemo(() => detectCurrentDevice(), []);
  const [stage, setStage] = useState('intro'); // intro | exam | result
  const [studentId, setStudentId] = useState('DEMO-2026-001');
  const [secondsLeft, setSecondsLeft] = useState(10 * 60);
  const [mcq, setMcq] = useState('');
  const [tf, setTf] = useState(null);
  const [matches, setMatches] = useState([]);
  const [dragKey, setDragKey] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [locked, setLocked] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockErr, setUnlockErr] = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    if (stage !== 'exam') return undefined;
    timerRef.current = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [stage]);

  const assignMatch = (leftId, rightKey) => {
    setMatches((prev) => {
      const cleaned = prev.filter((m) => m.leftId !== leftId && (!rightKey || m.rightKey !== rightKey));
      return rightKey ? [...cleaned, { leftId, rightKey }] : cleaned;
    });
  };

  const rightByKey = useMemo(() => new Map(MATCHING_RIGHT.map((r) => [r.key, r])), []);
  const usedKeys = useMemo(() => new Set(matches.map((m) => m.rightKey)), [matches]);
  const unassigned = useMemo(() => MATCHING_RIGHT.filter((r) => !usedKeys.has(r.key)), [usedKeys]);

  const earned = useMemo(() => {
    let score = 0;
    if (mcq === 'a') score += 2;
    if (tf === true) score += 2;
    for (const m of matches) {
      const item = rightByKey.get(m.rightKey);
      if (item && item.answerFor === m.leftId) score += 2;
    }
    return score;
  }, [mcq, tf, matches, rightByKey]);

  const verifyUnlock = () => {
    if (unlockInput.trim().toUpperCase() === 'EXTQ') {
      setLocked(false);
      setUnlockInput('');
      setUnlockErr('');
      toast.success('Teacher unlock code verified. Exam resumed.');
    } else {
      setUnlockErr('Invalid code. Demo teacher unlock secret is EXTQ.');
    }
  };

  const reset = () => {
    setStage('intro');
    setSecondsLeft(10 * 60);
    setMcq('');
    setTf(null);
    setMatches([]);
    setLocked(false);
    setUnlockInput('');
    setUnlockErr('');
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Demo Online Quiz, Drag-and-Drop &amp; Browser Test</h2>
          <p className="mt-1 text-sm text-slate-500">
            Test desktop device classification, single-answer MCQ, True/False, drag-and-drop matching (drag back to Column B!), and teacher unlock security (code: <code className="font-mono font-bold text-slate-800">EXTQ</code>).
          </p>
        </div>
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
            device.allowed
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {device.allowed ? <Laptop className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
          Browser check: {device.label} ({device.allowed ? 'Desktop Allowed' : 'Mobile Blocked'})
        </div>
      </div>

      {stage === 'intro' ? (
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="bg-[#0b1f4b] px-6 py-5 text-white">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#f5b301]">/quiz/DEMO-CS101</p>
            <h3 className="mt-1 text-lg font-bold">Sample Security &amp; Web Quiz</h3>
            <p className="text-xs text-slate-300">12 marks · Pass: 6 marks · 10 min</p>
          </div>
          <div className="p-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Student ID</label>
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} className="focus-ring h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <Button className="w-full" onClick={() => setStage('exam')}>
              <Play className="h-4 w-4" /> Start Demo Quiz
            </Button>
          </div>
        </div>
      ) : null}

      {stage === 'exam' ? (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-sm font-bold text-slate-900">Sample Security &amp; Web Quiz</p>
              <p className="text-xs text-slate-500">Student: {studentId}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setLocked(true)}>
                <Lock className="h-3.5 w-3.5" /> Simulate Security Lock
              </Button>
              <span className="rounded-lg bg-[#0b1f4b] px-3 py-1.5 font-mono text-sm font-bold text-white tabular-nums">
                {mm}:{ss}
              </span>
            </div>
          </div>

          {locked ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center space-y-4">
              <ShieldAlert className="mx-auto h-10 w-10 text-rose-700" />
              <h3 className="text-lg font-bold text-slate-900">EXAMINATION LOCKED</h3>
              <p className="text-xs text-slate-700">
                All answers are frozen while the countdown keeps running. Enter the demo teacher unlock code (<strong>EXTQ</strong>) to continue.
              </p>
              {unlockErr ? <Alert tone="danger">{unlockErr}</Alert> : null}
              <div className="mx-auto flex max-w-xs gap-2">
                <input
                  value={unlockInput}
                  onChange={(e) => setUnlockInput(e.target.value)}
                  placeholder="EXTQ"
                  className="focus-ring h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-center font-mono text-sm uppercase"
                />
                <Button size="sm" onClick={verifyUnlock}>
                  <Unlock className="h-3.5 w-3.5" /> Unlock
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Q1: Single-answer MCQ */}
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-slate-900">1. Which HTTP status code signals a locked exam? <span className="font-mono text-xs text-slate-400">(2 pts)</span></p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { id: 'a', label: '423 Locked' },
                    { id: 'b', label: '200 OK' },
                    { id: 'c', label: '301 Moved' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                        mcq === opt.id ? 'border-brand-600 bg-brand-50 text-brand-900' : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <input type="radio" name="demo-mcq" checked={mcq === opt.id} onChange={() => setMcq(opt.id)} />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Q2: True / False */}
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-slate-900">2. Correct answers are never sent to the browser before submission. <span className="font-mono text-xs text-slate-400">(2 pts)</span></p>
                <div className="grid grid-cols-2 gap-3 max-w-xs">
                  {[true, false].map((val) => (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setTf(val)}
                      className={`rounded-lg border px-4 py-2 text-xs font-bold ${
                        tf === val ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {val ? 'True' : 'False'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Q3: Drag-and-Drop ONLY Matching */}
              <div className="space-y-3">
                <p className="text-sm font-bold text-slate-900">3. Match each technology (drag from Column B into Column A; drag back to change). <span className="font-mono text-xs text-slate-400">(8 pts)</span></p>
                <div className="grid gap-5 md:grid-cols-[1.2fr_0.8fr]">
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column A</p>
                    {MATCHING_LEFT.map((l, idx) => {
                      const assignedKey = matches.find((m) => m.leftId === l.id)?.rightKey || '';
                      const assignedItem = assignedKey ? rightByKey.get(assignedKey) : null;
                      return (
                        <div
                          key={l.id}
                          onDragOver={(e) => { e.preventDefault(); setDragOver(`l:${l.id}`); }}
                          onDragLeave={() => setDragOver((c) => (c === `l:${l.id}` ? null : c))}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOver(null);
                            const rk = e.dataTransfer.getData('text/plain') || dragKey;
                            if (rk) assignMatch(l.id, rk);
                            setDragKey(null);
                          }}
                          className={`rounded-xl border p-3 transition-colors ${
                            dragOver === `l:${l.id}` ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <p className="mb-1.5 text-xs font-semibold text-slate-900">{idx + 1}. {l.text}</p>
                          {assignedItem ? (
                            <div
                              draggable
                              onDragStart={(e) => {
                                setDragKey(assignedItem.key);
                                e.dataTransfer.setData('text/plain', assignedItem.key);
                              }}
                              onDragEnd={() => { setDragKey(null); setDragOver(null); }}
                              className="flex cursor-grab items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-900 active:cursor-grabbing"
                            >
                              <GripVertical className="h-3.5 w-3.5 text-brand-600" />
                              {assignedItem.text}
                            </div>
                          ) : (
                            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-center text-[11px] text-slate-400">
                              Drop option here
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div
                    onDragOver={(e) => { e.preventDefault(); setDragOver('bank'); }}
                    onDragLeave={() => setDragOver((c) => (c === 'bank' ? null : c))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(null);
                      const rk = e.dataTransfer.getData('text/plain') || dragKey;
                      if (rk) {
                        const owner = matches.find((m) => m.rightKey === rk);
                        if (owner) assignMatch(owner.leftId, '');
                      }
                      setDragKey(null);
                    }}
                    className={`space-y-2 rounded-xl border p-3 transition-colors ${
                      dragOver === 'bank' ? 'border-amber-500 bg-amber-50' : 'border-dashed border-slate-300 bg-slate-50'
                    }`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column B ({unassigned.length} left)</p>
                    {unassigned.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-6 text-center text-[11px] text-slate-400">
                        All matched! Drag any item back here to unassign.
                      </p>
                    ) : (
                      unassigned.map((r) => (
                        <div
                          key={r.key}
                          draggable
                          onDragStart={(e) => {
                            setDragKey(r.key);
                            e.dataTransfer.setData('text/plain', r.key);
                          }}
                          onDragEnd={() => { setDragKey(null); setDragOver(null); }}
                          className="flex cursor-grab items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800 hover:border-brand-400 active:cursor-grabbing"
                        >
                          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
                          {r.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-200 pt-4">
                <Button onClick={() => setStage('result')}>Submit Demo Quiz</Button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {stage === 'result' ? (
        <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-center">
          <div className={`px-6 py-10 text-white ${earned >= 6 ? 'bg-emerald-700' : 'bg-rose-700'}`}>
            {earned >= 6 ? <CheckCircle2 className="mx-auto h-12 w-12" /> : <XCircle className="mx-auto h-12 w-12" />}
            <h3 className="mt-2 text-3xl font-bold">{earned >= 6 ? 'PASS' : 'FAIL'}</h3>
            <p className="mt-1 font-mono text-sm">{earned} / 12 marks ({Math.round((earned / 12) * 100)}%)</p>
          </div>
          <div className="p-6 space-y-3">
            <p className="text-xs text-slate-600">Scored automatically with partial credit on matching pairs (2 pts per correct pair).</p>
            <Button variant="secondary" onClick={reset}>Retake Demo Quiz</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BrowserPushDemo() {
  const [perm, setPerm] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const [busy, setBusy] = useState(false);

  const sendTest = async () => {
    setBusy(true);
    try {
      if (!pushSupported()) {
        toast.error('This browser does not support Web Push notifications.');
        return;
      }
      if (Notification.permission !== 'granted') {
        const res = await Notification.requestPermission();
        setPerm(res);
        if (res !== 'granted') {
          toast.error('Notifications are blocked in your browser settings.');
          return;
        }
      }
      try {
        await enablePush();
      } catch {
        // Unauthenticated visitors may not have a staff push session; still test local OS notification via SW!
      }
      const ok = await showLocalNotification({
        title: 'SMS Portal — Security Alert Demo',
        body: 'Browser push notifications are active! Alerts display immediately even when tabs are minimized.',
        url: '/demo?tab=push',
        tag: `sms-demo-push-${Date.now()}`,
      });
      if (ok) toast.success('OS/Browser notification fired!');
      else toast.error('Could not display browser notification.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Aggressive Browser Push Notification Test</h2>
        <p className="mt-1 text-sm text-slate-500">
          Every SMS notification now dispatches over both live SSE and high-urgency Web Push (`TTL: 24h`, `urgency: high`, `requireInteraction: true`, `renotify: true`).
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
          <span className="font-semibold text-slate-700">Browser Permission Status</span>
          <span className={`font-mono font-bold uppercase ${perm === 'granted' ? 'text-emerald-700' : perm === 'denied' ? 'text-rose-700' : 'text-amber-700'}`}>
            {perm}
          </span>
        </div>

        <Button onClick={sendTest} loading={busy} className="w-full">
          <BellRing className="h-4 w-4" /> Trigger Real Browser Notification
        </Button>

        <p className="text-xs text-slate-500">
          If permission is denied, click the lock/tune icon in your browser address bar, set <strong>Notifications → Allow</strong>, and try again.
        </p>
      </div>
    </div>
  );
}

export default function DemoHub() {
  const [params, setParams] = useSearchParams();
  const activeTab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'accounts';

  return (
    <div className="min-h-screen bg-[#f4f6fa]">
      <header className="border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-0.5">
              <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">SMS Portal — Interactive Client Demo</p>
              <p className="text-[11px] text-slate-500">Test every workflow safely inside your browser</p>
            </div>
          </div>

          <Link
            to="/login"
            className="focus-ring inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setParams({ tab: t.key })}
                className={`focus-ring inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          {activeTab === 'accounts' ? <AccountsDemo /> : null}
          {activeTab === 'verify' ? <VerifyCodeDemo /> : null}
          {activeTab === 'devices' ? <DeviceLimitDemo /> : null}
          {activeTab === 'reset' ? <ResetPasswordDemo /> : null}
          {activeTab === 'assessment' ? <AssessmentDemo /> : null}
          {activeTab === 'quiz' ? <QuizAndBrowserDemo /> : null}
          {activeTab === 'push' ? <BrowserPushDemo /> : null}
        </section>

        <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            All production accounts and student records remain completely isolated.
          </span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
          >
            <RefreshCw className="h-3 w-3" /> Reset view
          </button>
        </div>
      </main>
    </div>
  );
}
