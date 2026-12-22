import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Session } from '../models/Session.js';
import { KnownDevice } from '../models/KnownDevice.js';
import { AppError } from '../utils/AppError.js';
import { deviceKey } from '../utils/device.js';
import { newRefreshToken, sha256 } from './token.service.js';
import { audit } from './audit.service.js';
import { securityPolicy } from './securityPolicy.service.js';
import { atOrAfter, trusted } from '../utils/mongo.js';

const DAY = 24 * 60 * 60 * 1000;
const CACHE_MS = 30_000;
const GRACE_MS = 10_000;
const cache = new Map(); // sessionId -> { userId, until, touched }

export const forgetSession = (id) => cache.delete(String(id));
export const deviceLimitFor = (role) => (role === 'ADMIN' ? env.MAX_DEVICES_ADMIN : env.MAX_DEVICES_USER);

function idleWindowMs(policy) {
  const mins = Number(policy?.idleMinutes) > 0 ? Number(policy.idleMinutes) : (env.SESSION_IDLE_HOURS || 24) * 60;
  return mins * 60_000;
}

// Called on every request. Fast path = memory, slow path = one indexed lookup.
export async function isSessionActive(sid, userId) {
  const key = String(sid);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now && hit.userId === String(userId)) {
    if (now - hit.touched > 60_000) {
      hit.touched = now;
      Session.updateOne({ _id: key, status: 'active' }, { lastSeenAt: new Date() }).catch(() => {});
    }
    return true;
  }
  if (!mongoose.isValidObjectId(key)) return false;
  const [s, policy] = await Promise.all([
    Session.findById(key).select('userId status expiresAt absoluteExpiresAt lastSeenAt').lean(),
    securityPolicy(),
  ]);
  const idleMs = idleWindowMs(policy);
  const lastSeen = s?.lastSeenAt?.getTime?.() ?? s?.createdAt?.getTime?.() ?? 0;
  const idle = Boolean(lastSeen && now - lastSeen > idleMs);
  const timedOut = Boolean(
    s && (s.expiresAt?.getTime?.() <= now || s.absoluteExpiresAt?.getTime?.() <= now),
  );
  const ok = !!s && s.status === 'active' && !timedOut && !idle && String(s.userId) === String(userId);

  // Only this inactive device expires after 24 hours with no activity; active devices stay signed in.
  if ((idle || timedOut) && s?.status === 'active' && String(s.userId) === String(userId)) {
    await expireSession(s._id, { reason: idle ? 'idle_timeout' : 'expired' });
  }

  if (ok) cache.set(key, { userId: String(userId), until: now + CACHE_MS, touched: now });
  else cache.delete(key);
  return ok;
}

export async function createSession({ user, deviceId, fingerprint, info }) {
  const now = Date.now();
  const key = deviceKey(fingerprint, deviceId);
  const policy = await securityPolicy();
  const idleMs = idleWindowMs(policy);
  const idleCutoff = now - idleMs;

  // A single-session policy means the new sign-in replaces every older browser before
  // the device limit is counted, so switching the rule on can never strand somebody at
  // "too many devices" on their next login.
  if (policy.singleSession) await deleteAllForUser(user._id);

  // Fetch all active sessions for this user, then expire ONLY the ones that have had
  // no activity for >= 24 hours (or passed their expiration timestamps).
  const activeRows = await Session.find({ userId: user._id, status: 'active' })
    .select('deviceId fingerprint expiresAt absoluteExpiresAt lastSeenAt createdAt')
    .lean();

  const expiredIds = [];
  const live = [];
  for (const s of activeRows) {
    const lastSeen = s.lastSeenAt ? new Date(s.lastSeenAt).getTime() : new Date(s.createdAt || now).getTime();
    const isExpired =
      (s.expiresAt && new Date(s.expiresAt).getTime() <= now) ||
      (s.absoluteExpiresAt && new Date(s.absoluteExpiresAt).getTime() <= now);
    const isIdle = lastSeen <= idleCutoff;
    if (isExpired || isIdle) {
      expiredIds.push({ id: s._id, reason: isIdle ? 'idle_timeout' : 'expired' });
    } else {
      live.push(s);
    }
  }

  if (expiredIds.length) {
    await Promise.all(expiredIds.map((entry) => expireSession(entry.id, { reason: entry.reason })));
  }

  const limit = deviceLimitFor(user.role);
  // Count other active devices only — never spoil or touch existing sessions.
  // Demo accounts are shared across multiple client reviewers, so they bypass the device slot cap.
  const otherDevices = new Set(live.map((s) => deviceKey(s.fingerprint, s.deviceId)).filter((k) => k !== key));
  if (!user.isDemo && otherDevices.size >= limit) {
    throw new AppError(
      403,
      'DEVICE_LIMIT',
      `Device limit reached. This account is already signed in on ${limit} active devices.`,
      {
        limit,
        activeCount: otherDevices.size,
        idleTimeoutHours: Math.max(1, Math.round(idleMs / 3_600_000)),
      },
    );
  }

  // Signing in again on the exact same browser replaces its old row cleanly.
  await deleteSessionRows(
    live.filter((s) => deviceKey(s.fingerprint, s.deviceId) === key).map((s) => s._id),
  );

  const refresh = newRefreshToken();
  const known = await KnownDevice.findOne({ userId: user._id, key }).select('deviceLabel').lean();
  const absoluteExpiresAt = new Date(now + policy.absoluteDays * DAY);
  const session = await Session.create({
    userId: user._id,
    deviceId,
    fingerprint: fingerprint ?? undefined,
    refreshHash: sha256(refresh),
    status: 'active',
    lastSeenAt: new Date(now),
    ...info,
    deviceLabel: known?.deviceLabel,
    expiresAt: new Date(Math.min(now + env.REFRESH_TTL_DAYS * DAY, absoluteExpiresAt.getTime())),
    absoluteExpiresAt,
  });
  return { session, refresh };
}

export async function expireSession(id, { reason = 'idle_timeout' } = {}) {
  await Session.updateOne(
    { _id: id, status: 'active' },
    { $set: { status: 'expired', revokedAt: new Date(), revokeReason: reason } },
  );
  forgetSession(id);
}

// Explicit logout marks the device session as `logged_out` in MongoDB so the slot is
// immediately freed without deleting audit visibility of the session state change.
export async function markDeviceSessionsLoggedOut(userId, { deviceId, fingerprint, sessionId = null } = {}) {
  const now = new Date();
  const ids = new Set();

  if (sessionId && mongoose.isValidObjectId(sessionId)) {
    const owned = await Session.findOne({ _id: sessionId, userId, status: 'active' }).select('_id').lean();
    if (owned) ids.add(String(owned._id));
  }

  if (deviceId || fingerprint) {
    const key = deviceKey(fingerprint, deviceId);
    const rows = await Session.find({ userId, status: 'active' }).select('_id deviceId fingerprint').lean();
    for (const s of rows) {
      if (deviceKey(s.fingerprint, s.deviceId) === key) ids.add(String(s._id));
    }
  }

  const targetIds = [...ids];
  if (!targetIds.length) return 0;

  await Session.updateMany(
    { _id: trusted({ $in: targetIds }), status: 'active' },
    { $set: { status: 'logged_out', loggedOutAt: now, revokedAt: now, revokeReason: 'user_logout' } },
  );
  for (const id of targetIds) forgetSession(id);
  return targetIds.length;
}

export async function deleteSessionRows(ids) {
  await Promise.all(
    ids.map(async (id) => {
      await Session.deleteOne({ _id: id });
      forgetSession(id);
    }),
  );
  return ids.length;
}

export async function deleteDeviceSessions(userId, { deviceId, fingerprint }) {
  return markDeviceSessionsLoggedOut(userId, { deviceId, fingerprint });
}

export async function deleteAllForUser(userId) {
  const rows = await Session.find({ userId }).select('_id').lean();
  return deleteSessionRows(rows.map((s) => s._id));
}

export async function deleteAllForUserExcept(userId, keepSessionId) {
  const rows = await Session.find({ userId }).select('_id').lean();
  return deleteSessionRows(rows.filter((s) => String(s._id) !== String(keepSessionId)).map((s) => s._id));
}

export async function revokeSession(id, { by, reason } = {}) {
  await Session.updateOne(
    { _id: id },
    { $set: { status: 'revoked', revokedAt: new Date(), revokedBy: by ?? null, revokeReason: reason } },
  );
  forgetSession(id);
}

export async function revokeAllForUser(userId, reason) {
  const list = await Session.find({ userId, status: 'active' }).select('_id').lean();
  await Promise.all(list.map((s) => revokeSession(s._id, { reason })));
}

export async function revokeAllExceptUsers(userIds, { reason, by } = {}) {
  const keep = (userIds || []).filter(Boolean);
  const filter = { status: 'active' };
  if (keep.length) filter.userId = trusted({ $nin: keep });

  const result = await Session.updateMany(filter, {
    $set: { status: 'revoked', revokedAt: new Date(), revokedBy: by ?? null, revokeReason: reason },
  });
  cache.clear();
  return result.modifiedCount ?? 0;
}

// Swap the refresh token for a new one. Returns { session, refresh }.
// refresh is null when we are inside the grace window (the other tab already got the new cookie).
export async function rotateSession(rawToken) {
  const hash = sha256(rawToken);
  const next = newRefreshToken();
  const now = new Date();
  const policy = await securityPolicy();
  const staleBefore = new Date(now.getTime() - idleWindowMs(policy));

  const session = await Session.findOneAndUpdate(
    { refreshHash: hash, status: 'active', lastSeenAt: atOrAfter(staleBefore) },
    { $set: { prevRefreshHash: hash, refreshHash: sha256(next), rotatedAt: now, lastSeenAt: now } },
    { returnDocument: 'after' },
  );

  if (!session) {
    const stale = await Session.findOne({ refreshHash: hash, status: 'active' })
      .select('_id lastSeenAt')
      .lean();
    if (stale && (!stale.lastSeenAt || stale.lastSeenAt < staleBefore)) {
      await expireSession(stale._id, { reason: 'idle_timeout' });
      throw new AppError(401, 'SESSION_EXPIRED', 'Your session ended after 24 hours of inactivity. Please sign in again.');
    }
  }

  if (session) {
    if (session.expiresAt <= now || session.absoluteExpiresAt <= now) {
      await expireSession(session._id, { reason: 'expired' });
      throw new AppError(401, 'SESSION_EXPIRED', 'Your session ended. Please sign in again.');
    }
    session.expiresAt = new Date(Math.min(now.getTime() + env.REFRESH_TTL_DAYS * DAY, session.absoluteExpiresAt.getTime()));
    await session.save();
    return { session, refresh: next };
  }

  const old = await Session.findOne({ prevRefreshHash: hash });
  if (old && old.status === 'active') {
    if (old.rotatedAt && now - old.rotatedAt < GRACE_MS && old.expiresAt > now) {
      return { session: old, refresh: null };
    }
    await revokeSession(old._id, { reason: 'refresh_reuse' });
    audit({ actorId: old.userId, action: 'auth.refresh_reuse', targetType: 'session', targetId: old._id, status: 'fail' });
  }
  throw new AppError(401, 'NO_SESSION', 'Please sign in.');
}
