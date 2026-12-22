import { useState } from 'react';
import { Navigate, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Lock, Mail, MonitorX, ShieldAlert } from 'lucide-react';
import AuthLayout from '../components/layout/AuthLayout';
import Field from '../components/ui/Field';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import CodeInput from '../components/ui/CodeInput';
import Turnstile, { turnstileEnabled } from '../components/ui/Turnstile';
import { api, errorMessage } from '../lib/api';
import { loginSchema, emailField } from '../lib/validation';
import { FLOW_KEYS, clearFlow, writeFlow } from '../lib/session-flow';
import { homeFor } from '../lib/roles';
import useResendTimer, { formatWait } from '../lib/useResendTimer';
import { useAuth } from '../store/auth';

export default function Login() {
  const setSession = useAuth((s) => s.setSession);
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const adminEntry = params.get('admin') === '1';

  // The public status endpoint is deliberately tiny. It lets a closed portal send people
  // to the maintenance note before they spend time typing a password. `/login?admin=1`
  // is the recovery door for an administrator.
  const system = useQuery({
    queryKey: ['system-status'],
    queryFn: async () => (await api.get('/status')).data,
    staleTime: 30_000,
    refetchOnMount: 'always',
    retry: 0,
  });
  const maintenance = system.data?.maintenance;

  const [step, setStep] = useState('password');
  const [ticket, setTicket] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const [serverError, setServerError] = useState(null);
  const [unverified, setUnverified] = useState(null);
  const [locked, setLocked] = useState(false);
  const [deviceLimitInfo, setDeviceLimitInfo] = useState(null);

  // React Hook Form switches isSubmitting on before it calls onSubmit, and the button is
  // disabled while it is true. The early guard covers a second form submit (for example
  // from a repeated Enter key) that starts before the disabled render is painted.
  const [captcha, setCaptcha] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);

  // One countdown per journey, kept in sessionStorage so a refresh does not restart it.
  const loginTimer = useResendTimer('login');
  const verifyTimer = useResendTimer('verify-email');

  const {
    register,
    handleSubmit,
    getValues,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    // Finishing a brand new account lands here with the address already known.
    defaultValues: { email: location.state?.email ?? '', password: '' },
  });

  const email = useWatch({ control, name: 'email' }) ?? '';
  const emailOk = email.length > 0 && emailField.safeParse(email).success;

  const canSubmit = !turnstileEnabled || Boolean(captcha);

  const finish = (data, greeting) => {
    clearFlow(FLOW_KEYS.pendingVerify);
    setSession(data);
    toast.success(greeting);
    navigate(location.state?.from || homeFor(data.user.role), { replace: true });
  };

  const onSubmit = async (values) => {
    if (isSubmitting || !canSubmit) return;
    setServerError(null);
    setUnverified(null);
    setLocked(false);
    try {
      const headers = captcha ? { 'cf-turnstile-response': captcha } : undefined;
      const { data } = await api.post('/auth/login', values, { headers });
      if (data.requires2fa) {
        setTicket(data.ticket);
        setCode('');
        setStep('code');
        loginTimer.start();
        toast.info(
          data.reason === 'newDevice'
            ? 'This browser is new, so we emailed you a code.'
            : 'We emailed you a 6-digit sign-in code.',
        );
        return;
      }
      finish(data, `Welcome back, ${data.user.name.split(' ')[0]}.`);
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === 'MAINTENANCE') {
        navigate('/maintenance', { replace: true });
        return;
      }
      if (code === 'EMAIL_NOT_VERIFIED' || code === 'ACCOUNT_NOT_SET_UP') {
        const target = err.response.data?.data?.email || getValues('email');
        setUnverified(target);
        // Remember where the link went, so a refresh of the confirm page still knows.
        writeFlow(FLOW_KEYS.pendingVerify, { email: target });
        verifyTimer.start();
      }
      if (code === 'DEVICE_LIMIT') {
        setDeviceLimitInfo({
          limit: err?.response?.data?.data?.limit || 2,
          idleTimeoutHours: err?.response?.data?.data?.idleTimeoutHours || 24,
        });
        return;
      }
      if (code === 'ACCOUNT_LOCKED') setLocked(true);
      setServerError(errorMessage(err, 'We could not sign you in.'));
    } finally {
      // Cloudflare spends a token as soon as the server checks it, even when the password
      // step succeeds and a sign-in code follows. Always replace the widget so going back
      // to the password step cannot submit a token that has already been used.
      if (turnstileEnabled) {
        setCaptcha('');
        setCaptchaKey((n) => n + 1);
      }
    }
  };

  const onVerify = async () => {
    setServerError(null);
    setBusy(true);
    try {
      const { data } = await api.post('/auth/login/verify', { ticket, code });
      loginTimer.clear();
      finish(data, 'Signed in.');
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === 'MAINTENANCE') {
        navigate('/maintenance', { replace: true });
        return;
      }
      if (code === 'DEVICE_LIMIT') {
        setDeviceLimitInfo({
          limit: err?.response?.data?.data?.limit || 2,
          idleTimeoutHours: err?.response?.data?.data?.idleTimeoutHours || 24,
        });
        return;
      }
      setServerError(errorMessage(err));
      if (err?.response?.data?.code === 'CODE_WRONG') {
        setCode('');
        setShake((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setServerError(null);
    try {
      await api.post('/auth/login/resend', { ticket });
      loginTimer.start();
      toast.success('We sent a new code.');
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === 'MAINTENANCE') {
        navigate('/maintenance', { replace: true });
        return;
      }
      if (code === 'DEVICE_LIMIT') {
        setDeviceLimitInfo({
          limit: err?.response?.data?.data?.limit || 2,
          idleTimeoutHours: err?.response?.data?.data?.idleTimeoutHours || 24,
        });
        return;
      }
      setServerError(errorMessage(err));
    }
  };

  if (maintenance?.enabled && !adminEntry) {
    return <Navigate to="/maintenance" replace />;
  }

  if (step === 'code') {
    return (
      <AuthLayout
        title="Enter your code"
        subtitle="Enter the 6-digit code we emailed you."
        footer={
          <button
            type="button"
            onClick={() => setStep('password')}
            className="focus-ring inline-flex items-center gap-1.5 rounded-lg font-semibold text-brand-600 hover:text-brand-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Use a different account
          </button>
        }
      >
        <div className="space-y-5">
          {deviceLimitModal}
          {serverError ? <Alert tone="danger">{serverError}</Alert> : null}

          <CodeInput value={code} onChange={setCode} disabled={busy} shake={shake} />

          <div className="flex items-center gap-3">
            <Button onClick={onVerify} loading={busy} disabled={code.length !== 6} className="flex-1">
              Verify and sign in
            </Button>
            <Button variant="ghost" onClick={resend} disabled={busy || loginTimer.left > 0}>
              {loginTimer.left > 0 ? formatWait(loginTimer.left) : 'Resend'}
            </Button>
          </div>

          {loginTimer.left > 0 ? (
            <p className="text-center text-xs text-muted">You can ask for another code in {formatWait(loginTimer.left)}.</p>
          ) : null}
        </div>
      </AuthLayout>
    );
  }

  const deviceLimitModal = deviceLimitInfo ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-6 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="device-limit-title"
    >
      <div className="w-full max-w-md rounded-[20px] border border-line bg-white p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#ffd3d6] bg-[#fff2f2] text-coral">
          <MonitorX className="h-7 w-7" />
        </div>
        <h2 id="device-limit-title" className="font-display mt-5 text-2xl font-semibold tracking-tight text-ink">
          Device limit reached
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          This account is already signed in on the maximum of{' '}
          <strong className="text-ink">{deviceLimitInfo.limit} active devices</strong>.
        </p>
        <div className="mt-5 flex items-start gap-2.5 rounded-[14px] border border-[#ffe2b8] bg-[#fff7ea] p-4 text-left text-xs leading-relaxed text-[#8a4b06]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          <span>
            Existing logged-in devices remain active and protected. Please sign out from one of your other devices, or wait until an inactive device signs out automatically after {deviceLimitInfo.idleTimeoutHours} hours of inactivity.
          </span>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="mt-6 w-full"
          onClick={() => setDeviceLimitInfo(null)}
        >
          Back to sign in
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your academic workspace."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>Accounts are created by your school administrator.</span>
          <Link to="/forgot-password" className="font-semibold text-brand-700 hover:underline">
            Need help signing in?
          </Link>
        </div>
      }
    >
      {deviceLimitModal}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {maintenance?.enabled && adminEntry ? (
          <Alert tone="warning" title="Maintenance mode is on">
            Only administrators can sign in while the portal is closed.
          </Alert>
        ) : null}

        {serverError ? <Alert tone="danger">{serverError}</Alert> : null}

        {unverified ? (
          <Alert tone="info" title="Open the link we emailed you">
            We sent a link to {unverified}.{' '}
            <Link
              to="/verify-email"
              state={{ email: unverified }}
              className="focus-ring rounded font-semibold underline"
            >
              Open the confirmation page
            </Link>
            .
          </Alert>
        ) : null}

        {locked ? (
          <Alert tone="warning" title="Account locked for a moment">
            Too many wrong attempts.{' '}
            <Link to="/forgot-password" className="focus-ring rounded font-semibold underline">
              Reset your password
            </Link>{' '}
            to get back in sooner.
          </Alert>
        ) : null}

        <Field
          label="Gmail address"
          type="email"
          icon={Mail}
          autoComplete="email"
          placeholder="you@gmail.com"
          status={emailOk ? 'ok' : undefined}
          hint="Must end with @gmail.com"
          error={errors.email?.message}
          {...register('email')}
        />

        <Field
          label="Password"
          type="password"
          icon={Lock}
          autoComplete="current-password"
          placeholder="Your password"
          error={errors.password?.message}
          {...register('password')}
        />

        <div className="flex items-center justify-between gap-2 text-xs">
          <Link to="/verify-email" state={{ email: getValues('email') || undefined }} className="focus-ring rounded font-medium text-muted hover:text-ink">
            Verify email
          </Link>
          <Link to="/forgot-password" className="focus-ring rounded font-semibold text-brand-700 hover:text-brand-800">
            Forgot password?
          </Link>
        </div>

        <Turnstile
          key={captchaKey}
          onToken={setCaptcha}
          className="flex min-h-[65px] justify-center"
        />

        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          disabled={!canSubmit}
          className="w-full"
        >
          Sign in
        </Button>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Explore Client Demo</p>
            <Link to="/demo" className="text-[11px] font-semibold text-brand-700 hover:underline">
              Open full demo hub
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
            <Link to="/demo?tab=accounts" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              All Role Demos
            </Link>
            <Link to="/demo?tab=verify" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              Verification Code
            </Link>
            <Link to="/demo?tab=devices" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              2-Device Limit
            </Link>
            <Link to="/demo?tab=reset" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              Forgot &amp; Reset
            </Link>
            <Link to="/demo?tab=assessment" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              Demo Assessment
            </Link>
            <Link to="/demo?tab=quiz" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-slate-700 hover:border-brand-400 hover:text-brand-700">
              Demo Quiz &amp; Lock
            </Link>
            <Link to="/demo?tab=push" className="col-span-2 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-center text-brand-800 hover:bg-brand-100">
              Test Browser Push Notification
            </Link>
          </div>
        </div>
      </form>
    </AuthLayout>
  );
}
