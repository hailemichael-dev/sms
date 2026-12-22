import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { createSession, markDeviceSessionsLoggedOut, deviceLimitFor } from '../services/session.service.js';
import { signAccess } from '../services/token.service.js';

let mongo;
let app;

const CSRF = { 'X-Requested-With': 'sms-web' };

async function makeUser(role, email) {
  const passwordHash = await argon2.hash('Pass@1234');
  return User.create({
    name: `${role} User`,
    email,
    passwordHash,
    role,
    status: 'active',
    emailVerified: true,
    mustChangePassword: false,
  });
}

describe('2-Device Limit, 24h Inactivity Expiry & Logout DB Status', () => {
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    app = createApp();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Session.deleteMany({}),
      SystemSetting.deleteMany({}),
    ]);
  });

  it('enforces maximum 2 active devices across ALL roles without touching existing sessions', async () => {
    expect(deviceLimitFor('ADMIN')).toBe(2);
    expect(deviceLimitFor('TEACHER')).toBe(2);
    expect(deviceLimitFor('REGISTRAR')).toBe(2);
    expect(deviceLimitFor('ACCOUNTANT')).toBe(2);

    const teacher = await makeUser('TEACHER', 'teacher.limit@gmail.com');

    const s1 = await createSession({
      user: teacher,
      deviceId: 'dev-1',
      fingerprint: 'aaaaaaaaaaaaaaaa',
      info: { ip: '1.1.1.1', browser: 'Chrome', os: 'Windows' },
    });
    const s2 = await createSession({
      user: teacher,
      deviceId: 'dev-2',
      fingerprint: 'bbbbbbbbbbbbbbbb',
      info: { ip: '1.1.1.2', browser: 'Edge', os: 'Windows' },
    });

    // 3rd device must be rejected with DEVICE_LIMIT
    await expect(
      createSession({
        user: teacher,
        deviceId: 'dev-3',
        fingerprint: 'cccccccccccccccc',
        info: { ip: '1.1.1.3', browser: 'Firefox', os: 'Linux' },
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'DEVICE_LIMIT',
      data: expect.objectContaining({ limit: 2, activeCount: 2 }),
    });

    // Existing 2 sessions must remain completely untouched and active
    const after = await Session.find({ _id: { $in: [s1.session._id, s2.session._id] } }).lean();
    expect(after).toHaveLength(2);
    expect(after.every((s) => s.status === 'active')).toBe(true);
  });

  it('expires ONLY the device idle for 24+ hours and allows the 3rd device to sign in', async () => {
    const admin = await makeUser('ADMIN', 'admin.idle@gmail.com');

    const idleDevice = await createSession({
      user: admin,
      deviceId: 'idle-dev',
      fingerprint: '1111111111111111',
      info: { browser: 'Chrome', os: 'Windows' },
    });
    const activeDevice = await createSession({
      user: admin,
      deviceId: 'active-dev',
      fingerprint: '2222222222222222',
      info: { browser: 'Edge', os: 'Windows' },
    });

    // Backdate ONLY device 1's lastSeenAt by 25 hours
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await Session.updateOne({ _id: idleDevice.session._id }, { $set: { lastSeenAt: twentyFiveHoursAgo } });

    // Device 3 now succeeds
    const dev3 = await createSession({
      user: admin,
      deviceId: 'new-dev',
      fingerprint: '3333333333333333',
      info: { browser: 'Safari', os: 'macOS' },
    });
    expect(dev3.session.status).toBe('active');

    const checkIdle = await Session.findById(idleDevice.session._id).lean();
    const checkActive = await Session.findById(activeDevice.session._id).lean();
    expect(checkIdle.status).toBe('expired');
    expect(checkIdle.revokeReason).toBe('idle_timeout');
    expect(checkActive.status).toBe('active');
  });

  it('updates session status from active to logged_out in MongoDB on logout and frees the slot', async () => {
    const user = await makeUser('TEACHER', 'logout.slot@gmail.com');

    const s1 = await createSession({
      user,
      deviceId: 'slot-1',
      fingerprint: 'aaaa1111aaaa1111',
      info: { browser: 'Chrome', os: 'Windows' },
    });
    await createSession({
      user,
      deviceId: 'slot-2',
      fingerprint: 'bbbb2222bbbb2222',
      info: { browser: 'Edge', os: 'Windows' },
    });

    // Explicit HTTP logout via Bearer token transitions DB status to `logged_out`
    const token1 = signAccess(user, s1.session._id);
    const res = await request(app)
      .post('/api/auth/logout')
      .set(CSRF)
      .set('Authorization', `Bearer ${token1}`);
    expect(res.status).toBe(204);

    const dbRow = await Session.findById(s1.session._id).lean();
    expect(dbRow.status).toBe('logged_out');
    expect(dbRow.loggedOutAt).toBeTruthy();

    // Now a 3rd device signs in cleanly without DEVICE_LIMIT
    const s3 = await createSession({
      user,
      deviceId: 'slot-3',
      fingerprint: 'cccc3333cccc3333',
      info: { browser: 'Firefox', os: 'Windows' },
    });
    expect(s3.session.status).toBe('active');

    // Direct helper check
    const ended = await markDeviceSessionsLoggedOut(user._id, {
      deviceId: 'slot-3',
      fingerprint: 'cccc3333cccc3333',
    });
    expect(ended).toBe(1);
    expect((await Session.findById(s3.session._id).lean()).status).toBe('logged_out');
  });
});
