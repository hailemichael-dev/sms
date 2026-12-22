import argon2 from 'argon2';
import { User } from '../models/User.js';
import { forgetUser } from './user.service.js';

export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@2026!';

export const DEMO_ACCOUNTS = [
  { role: 'ADMIN', email: 'demo.admin@gmail.com', name: 'Demo Administrator' },
  { role: 'REGISTRAR', email: 'demo.registrar@gmail.com', name: 'Demo Registrar' },
  { role: 'TEACHER', email: 'demo.teacher@gmail.com', name: 'Demo Teacher' },
  { role: 'ACCOUNTANT', email: 'demo.accountant@gmail.com', name: 'Demo Accountant' },
];

export const DEMO_EMAIL_SET = new Set(DEMO_ACCOUNTS.map((a) => a.email));

// Harmless non-data-mutating POST routes permitted for read-only demo sessions.
export const DEMO_ALLOWED_POST_PATHS = new Set([
  '/api/auth/logout',
  '/api/auth/refresh',
  '/api/auth/heartbeat',
  '/api/notifications/stream-ticket',
]);

let cachedDemoHash = null;
async function demoPasswordHash() {
  if (!cachedDemoHash) {
    cachedDemoHash = await argon2.hash(DEMO_PASSWORD);
  }
  return cachedDemoHash;
}

export async function ensureDemoAccountByEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const spec = DEMO_ACCOUNTS.find((a) => a.email === clean);
  if (!spec) return null;

  let user = await User.findOne({ email: spec.email }).select('+passwordHash');
  if (!user) {
    const hash = await demoPasswordHash();
    user = await User.create({
      name: spec.name,
      email: spec.email,
      passwordHash: hash,
      role: spec.role,
      status: 'active',
      emailVerified: true,
      mustChangePassword: false,
      twoStepEnabled: false,
      isDemo: true,
    });
    forgetUser(user._id);
  } else if (!user.isDemo || user.status !== 'active' || !user.emailVerified || user.mustChangePassword || user.deletedAt) {
    user.isDemo = true;
    user.status = 'active';
    user.emailVerified = true;
    user.mustChangePassword = false;
    user.twoStepEnabled = false;
    user.deletedAt = null;
    user.lockUntil = undefined;
    user.failedLogins = 0;
    await user.save();
    forgetUser(user._id);
  }
  return user;
}

export async function ensureAllDemoAccounts() {
  const results = [];
  for (const spec of DEMO_ACCOUNTS) {
    results.push(await ensureDemoAccountByEmail(spec.email));
  }
  return results;
}
