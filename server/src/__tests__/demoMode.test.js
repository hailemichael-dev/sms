import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Program, Department } from '../models/AcademicStructure.js';
import { DEMO_PASSWORD } from '../services/demo.service.js';

let mongo;
let app;

const CSRF = { 'X-Requested-With': 'sms-web' };

describe('Read-Only Demo Accounts', () => {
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
      Program.deleteMany({}),
      Department.deleteMany({}),
    ]);
  });

  it('auto-provisions demo accounts on email+password login with isDemo=true and skips 2FA', async () => {
    for (const [role, email] of [
      ['ADMIN', 'demo.admin@gmail.com'],
      ['REGISTRAR', 'demo.registrar@gmail.com'],
      ['TEACHER', 'demo.teacher@gmail.com'],
      ['ACCOUNTANT', 'demo.accountant@gmail.com'],
    ]) {
      const res = await request(app)
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email, password: DEMO_PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.requires2fa).toBeFalsy();
      expect(res.body.user.role).toBe(role);
      expect(res.body.user.isDemo).toBe(true);
      expect(res.body.accessToken).toBeTruthy();
    }
  });

  it('allows GET reads, allows >2 simultaneous demo browsers, blocks all mutations with 403 DEMO_READ_ONLY, and permits logout', async () => {
    const dept = await Department.create({ code: 'CS', name: 'Computer Science' });
    await Program.create({
      code: 'CS-DEG',
      name: 'BSc Computer Science',
      department: dept._id,
      qualificationType: 'degree',
      durationYears: 4,
      active: true,
    });

    // Sign in 3 simultaneous browsers with the SAME demo account (no DEVICE_LIMIT)
    const logins = [];
    for (let i = 1; i <= 3; i += 1) {
      const r = await request(app)
        .post('/api/auth/login')
        .set({ ...CSRF, 'X-Device-Fingerprint': `${String(i).repeat(16)}` })
        .send({ email: 'demo.teacher@gmail.com', password: DEMO_PASSWORD });
      expect(r.status).toBe(200);
      logins.push(r.body.accessToken);
    }

    const token = logins[0];

    // GET succeeds and demo teacher sees active programmes read-only
    const progs = await request(app)
      .get('/api/teacher/programs')
      .set({ Authorization: `Bearer ${token}` });
    expect(progs.status).toBe(200);
    expect(progs.body.programs?.length).toBeGreaterThanOrEqual(1);

    // Every mutation (PATCH/POST/DELETE) is strictly rejected with 403 DEMO_READ_ONLY
    const patchProfile = await request(app)
      .patch('/api/auth/profile')
      .set({ Authorization: `Bearer ${token}`, ...CSRF })
      .send({ name: 'Tampered Name' });
    expect(patchProfile.status).toBe(403);
    expect(patchProfile.body.code).toBe('DEMO_READ_ONLY');

    const postQuiz = await request(app)
      .post(`/api/teacher/courses/${new mongoose.Types.ObjectId()}/quizzes`)
      .set({ Authorization: `Bearer ${token}`, ...CSRF })
      .send({ title: 'Blocked Quiz' });
    expect(postQuiz.status).toBe(403);
    expect(postQuiz.body.code).toBe('DEMO_READ_ONLY');

    // Harmless heartbeat & logout still work cleanly
    const hb = await request(app)
      .post('/api/auth/heartbeat')
      .set({ Authorization: `Bearer ${token}`, ...CSRF });
    expect(hb.status).toBe(204);

    const out = await request(app)
      .post('/api/auth/logout')
      .set({ Authorization: `Bearer ${token}`, ...CSRF });
    expect(out.status).toBe(204);

    // Confirm ADMIN demo cannot create users or modify settings either
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'demo.admin@gmail.com', password: DEMO_PASSWORD });
    const adminGet = await request(app)
      .get('/api/admin/overview')
      .set({ Authorization: `Bearer ${adminLogin.body.accessToken}` });
    expect(adminGet.status).toBe(200);

    const adminPatch = await request(app)
      .patch('/api/admin/settings')
      .set({ Authorization: `Bearer ${adminLogin.body.accessToken}`, ...CSRF })
      .send({});
    expect(adminPatch.status).toBe(403);
    expect(adminPatch.body.code).toBe('DEMO_READ_ONLY');
  });
});
