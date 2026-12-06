import 'dotenv/config';
import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import bcrypt from 'bcryptjs';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { prisma } from './lib/db';
import { errorHandler, HttpError } from './lib/errors';
import {
  registerCandidate,
  confirmPayment,
  allocateSeats,
  requestAdmitCard,
  uploadSheet,
  publishResults,
} from './services/exam';
import { enqueue } from './lib/queue';
import { getObject } from './lib/storage';

const app = express();
const jwtSecret = process.env.JWT_SECRET || 'dev-only-secret';
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '12mb' }));
app.use(morgan('dev'));

app.use((req, res, next) => {
  const id = req.header('x-request-id') || randomUUID();
  res.setHeader('x-request-id', id);
  next();
});

type TokenUser = JwtPayload & { sub: string; role: string; candidateId?: string };
function auth(req: any, _res: any, next: any) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw new Error('Missing bearer token');
    req.user = jwt.verify(header.slice(7), jwtSecret) as TokenUser;
    next();
  } catch {
    next(new HttpError(401, 'Authentication required. Please sign in.'));
  }
}
function requireRoles(...roles: string[]) {
  return (req: any, _res: any, next: any) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You do not have permission to perform this action'));
    }
    next();
  };
}
function assertOwnerOrAdmin(req: any, candidateId: string) {
  if (req.user?.role !== 'ADMIN' && req.user?.candidateId !== candidateId) {
    throw new HttpError(403, 'You can only access your own candidate account');
  }
}

app.get('/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true, service: 'parikshahub-api', time: new Date().toISOString() });
});

app.post('/api/auth/register', async (req, res) => {
  const {
    email, password, fullName, dob, preferences,
    disability, feeWaiver, requiresGroundFloor, requiresScribe,
  } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 8 ||
      typeof fullName !== 'string' || !fullName.trim() || !dob || !Array.isArray(preferences)) {
    throw new HttpError(400, 'email, password (8+ chars), fullName, dob and preferences are required');
  }
  const result = await registerCandidate({
    email: email.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(password, 12),
    fullName: fullName.trim(), dob, preferences,
    disability, feeWaiver, requiresGroundFloor, requiresScribe,
  });
  const token = jwt.sign(
    { sub: result.user.id, role: 'CANDIDATE', candidateId: result.candidate.id },
    jwtSecret,
    { expiresIn: '12h' },
  );
  res.status(201).json({ ...result, token, role: 'CANDIDATE' });
});

app.post('/api/auth/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = await prisma.user.findUnique({ where: { email }, include: { candidate: true } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  const token = jwt.sign(
    { sub: user.id, role: user.role, candidateId: user.candidate?.id },
    jwtSecret,
    { expiresIn: '12h' },
  );
  res.json({
    token,
    role: user.role,
    candidate: user.candidate,
    user: { id: user.id, email: user.email, role: user.role },
  });
});

app.get('/api/me', auth, async (req: any, res) => {
  const identity = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, role: true },
  });
  if (!identity) throw new HttpError(401, 'Account no longer exists');
  const candidate = req.user.candidateId
    ? await prisma.candidate.findUnique({
        where: { id: req.user.candidateId },
        include: {
          payment: true,
          seat: { include: { centre: true } },
          admitCards: { orderBy: { version: 'desc' } },
          result: true,
        },
      })
    : null;
  res.json({ user: identity, candidate });
});

// Public, minimal application lookup used by QR/helpdesk workflows.
app.get('/api/candidates/by-application/:applicationNo', async (req, res) => {
  const candidate = await prisma.candidate.findUnique({
    where: { applicationNo: req.params.applicationNo },
    select: {
      id: true,
      applicationNo: true,
      seat: { select: { day: true, shift: true, centre: { select: { name: true } } } },
      answers: { select: { id: true } },
    },
  });
  if (!candidate) throw new HttpError(404, 'Candidate not found');
  res.json(candidate);
});

app.post('/api/payments/simulate/:candidateId', auth, async (req: any, res) => {
  const { candidateId } = req.params;
  assertOwnerOrAdmin(req, candidateId);
  const payment = await prisma.payment.findUnique({ where: { candidateId } });
  if (!payment) throw new HttpError(404, 'Payment not found');
  if (payment.status === 'WAIVED') return res.json(payment);
  const reference = req.body?.gatewayReference || `GW-${randomUUID()}`;
  const result = await confirmPayment(candidateId, reference, req.body?.idempotencyKey || `callback:${reference}`);
  res.json(result);
});

// Demo gateway callback. A production deployment must verify a signed gateway webhook.
app.post('/api/simulators/payment/callback', async (req, res) => {
  const result = await confirmPayment(req.body.candidateId, req.body.gatewayReference, req.body.idempotencyKey || `callback:${req.body.gatewayReference}`);
  res.json({ accepted: true, payment: result });
});

app.post('/api/admin/allocation/run', auth, requireRoles('ADMIN'), async (_req, res) => {
  res.json(await allocateSeats());
});

app.post('/api/candidates/:id/admit-card', auth, async (req: any, res) => {
  assertOwnerOrAdmin(req, req.params.id);
  res.status(202).json(await requestAdmitCard(req.params.id, !!req.body?.urgent));
});

app.get('/api/admit-cards/:id/status', auth, async (req: any, res) => {
  const card = await prisma.admitCard.findUnique({
    where: { id: req.params.id },
    include: { candidate: { select: { applicationNo: true } } },
  });
  if (!card) throw new HttpError(404, 'Admit card not found');
  assertOwnerOrAdmin(req, card.candidateId);
  res.json({ id: card.id, status: card.status, version: card.version, applicationNo: card.candidate.applicationNo, pdfUrl: card.pdfUrl });
});

app.get('/api/admit-cards/:id/download', auth, async (req: any, res) => {
  const card = await prisma.admitCard.findUnique({ where: { id: req.params.id } });
  if (!card || card.status !== 'VALID' || !card.pdfUrl?.startsWith('storage://')) {
    throw new HttpError(404, 'Admit card PDF is not ready');
  }
  assertOwnerOrAdmin(req, card.candidateId);
  const [bucket, ...keyParts] = card.pdfUrl.replace('storage://', '').split('/');
  const key = keyParts.join('/');
  if (bucket !== (process.env.MINIO_BUCKET || 'parikshahub')) throw new HttpError(500, 'Invalid storage reference');
  const object = await getObject(key);
  const bytes = await object.Body?.transformToByteArray();
  if (!bytes) throw new HttpError(404, 'PDF object not found');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${card.id}.pdf"`);
  res.send(Buffer.from(bytes));
});

app.get('/api/qr/:token', async (req, res) => {
  const card = await prisma.admitCard.findUnique({
    where: { qrToken: req.params.token },
    include: { candidate: { select: { applicationNo: true, fullName: true } } },
  });
  if (!card) throw new HttpError(404, 'Unknown QR code');
  res.json({ valid: card.status === 'VALID', status: card.status, applicationNo: card.candidate.applicationNo, candidateName: card.status === 'VALID' ? card.candidate.fullName : undefined, version: card.version });
});

app.post('/api/scanning/upload', auth, requireRoles('ADMIN', 'DEPARTMENT'), async (req, res) => {
  res.status(202).json(await uploadSheet(req.body));
});
app.post('/api/scoring/:sheetId', auth, requireRoles('ADMIN', 'DEPARTMENT'), async (req, res) => {
  await enqueue('score-sheet', { sheetId: req.params.sheetId }, 5, `score-${req.params.sheetId}`);
  res.status(202).json({ queued: true, sheetId: req.params.sheetId });
});
app.get('/api/scanning/sheets/:id', auth, requireRoles('ADMIN', 'DEPARTMENT'), async (req, res) => {
  const sheet = await prisma.answerSheet.findUnique({ where: { id: req.params.id } });
  if (!sheet) throw new HttpError(404, 'Sheet not found');
  res.json(sheet);
});

app.post('/api/admin/answer-keys/:shift/publish', auth, requireRoles('ADMIN'), async (req, res) => {
  const shift = Number(req.params.shift);
  if (![1, 2, 3].includes(shift) || !req.body.answers || typeof req.body.answers !== 'object' || Array.isArray(req.body.answers)) {
    throw new HttpError(400, 'Valid shift and answers object are required');
  }
  const missingQuestions = Array.from({ length: 150 }, (_, index) => String(index + 1)).filter((question) => !Object.prototype.hasOwnProperty.call(req.body.answers, question));
  if (missingQuestions.length) throw new HttpError(400, `Answer key must include all 150 questions. Missing: ${missingQuestions.slice(0, 8).join(', ')}`);
  const created = await prisma.$transaction(async (tx) => {
    const latest = await tx.answerKey.findFirst({ where: { shift }, orderBy: { version: 'desc' } });
    await tx.answerKey.updateMany({ where: { shift, published: true }, data: { published: false } });
    return tx.answerKey.create({ data: { shift, version: (latest?.version ?? 0) + 1, answers: req.body.answers, published: true } });
  });
  await prisma.auditLog.create({ data: { action: 'ANSWER_KEY_PUBLISHED', entityType: 'AnswerKey', entityId: created.id, details: { shift, version: created.version } } });
  const sheets = await prisma.answerSheet.findMany({ where: { candidate: { is: { seat: { is: { shift } } } } }, select: { id: true } });
  for (const sheet of sheets) await enqueue('score-sheet', { sheetId: sheet.id, force: true }, 5, `score-${sheet.id}-key-${created.version}`);
  res.status(202).json({ keyVersion: created.version, shift, queued: sheets.length, sheetIds: sheets.map((sheet) => sheet.id) });
});

app.post('/api/admin/results/publish', auth, requireRoles('ADMIN'), async (req, res) => {
  res.json(await publishResults(req.body.announcedAt || new Date().toISOString()));
});
app.get('/api/results/:applicationNo', async (req, res) => {
  const candidate = await prisma.candidate.findUnique({
    where: { applicationNo: req.params.applicationNo },
    include: { result: { include: { revisions: { orderBy: { revision: 'asc' } } } } },
  });
  if (!candidate || !candidate.result || candidate.result.status !== 'PUBLISHED') throw new HttpError(404, 'Published result not found');
  res.json({ applicationNo: candidate.applicationNo, marks: candidate.result.normalizedMarks, rawMarks: candidate.result.rawMarks, rank: candidate.result.rank, revision: candidate.result.revision, reason: candidate.result.reason, revisionHistory: candidate.result.revisions });
});

app.post('/api/objections', auth, async (req: any, res) => {
  const { candidateId, questionNo, shift, reason } = req.body || {};
  assertOwnerOrAdmin(req, candidateId);
  if (!candidateId || !Number.isInteger(questionNo) || questionNo < 1 || questionNo > 150 || !reason) {
    throw new HttpError(400, 'Valid candidateId, questionNo and reason are required');
  }
  const objection = await prisma.objection.create({ data: { candidateId, questionNo, shift, reason } });
  res.status(201).json(objection);
});

app.post('/api/admin/objections/:id/resolve', auth, requireRoles('ADMIN'), async (req, res) => {
  const status = req.body.status;
  if (!['UPHELD', 'REJECTED'].includes(status)) throw new HttpError(400, 'status must be UPHELD or REJECTED');
  const result = await prisma.$transaction(async (tx) => {
    const objection = await tx.objection.findUnique({ where: { id: req.params.id } });
    if (!objection) throw new HttpError(404, 'Objection not found');
    if (objection.status !== 'PENDING') return objection;
    return tx.objection.update({ where: { id: objection.id }, data: { status, refundedAt: status === 'UPHELD' ? new Date() : null } });
  });
  res.json(result);
});

// Admin read models used by the operational dashboard.
app.get('/api/admin/candidates', auth, requireRoles('ADMIN'), async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const candidates = await prisma.candidate.findMany({
    where: q ? { OR: [
      { fullName: { contains: q, mode: 'insensitive' } },
      { applicationNo: { contains: q, mode: 'insensitive' } },
      { user: { is: { email: { contains: q, mode: 'insensitive' } } } },
    ] } : undefined,
    include: {
      user: { select: { email: true } }, payment: true,
      seat: { include: { centre: true } },
      admitCards: { orderBy: { version: 'desc' }, take: 1 }, result: true,
    },
    orderBy: { createdAt: 'desc' }, take: 500,
  });
  res.json({ candidates });
});

app.get('/api/admin/payments', auth, requireRoles('ADMIN'), async (_req, res) => {
  const payments = await prisma.payment.findMany({
    include: { candidate: { include: { user: { select: { email: true } } } } },
    orderBy: { updatedAt: 'desc' }, take: 500,
  });
  res.json({ payments });
});

app.get('/api/admin/centres', auth, requireRoles('ADMIN'), async (_req, res) => {
  const centres = await prisma.centre.findMany({
    include: { _count: { select: { allocations: true } } },
    orderBy: [{ district: 'asc' }, { name: 'asc' }],
  });
  res.json({ centres });
});

app.get('/api/admin/admit-cards', auth, requireRoles('ADMIN'), async (_req, res) => {
  const [admitCards, eligibleCandidates] = await Promise.all([
    prisma.admitCard.findMany({
      include: { candidate: { include: { user: { select: { email: true } }, seat: { include: { centre: true } } } } },
      orderBy: { createdAt: 'desc' }, take: 500,
    }),
    // Candidates with an allocated seat are eligible to receive an admit card.
    // Include their latest card so the UI can avoid duplicate queued jobs.
    prisma.candidate.findMany({
      where: { seat: { isNot: null } },
      include: {
        user: { select: { email: true } },
        seat: { include: { centre: true } },
        admitCards: { orderBy: { version: 'desc' }, take: 1 },
      },
      orderBy: { applicationNo: 'asc' }, take: 500,
    }),
  ]);
  res.json({ admitCards, eligibleCandidates });
});

app.get('/api/admin/scanning/sheets', auth, requireRoles('ADMIN'), async (_req, res) => {
  const sheets = await prisma.answerSheet.findMany({
    include: { candidate: { include: { user: { select: { email: true } }, seat: true } } },
    orderBy: { createdAt: 'desc' }, take: 500,
  });
  res.json({ sheets });
});

app.get('/api/admin/results', auth, requireRoles('ADMIN'), async (_req, res) => {
  const results = await prisma.candidateResult.findMany({
    include: { candidate: { include: { user: { select: { email: true } } } } },
    orderBy: [{ rank: 'asc' }, { normalizedMarks: 'desc' }], take: 500,
  });
  res.json({ results });
});

app.get('/api/admin/audit', auth, requireRoles('ADMIN'), async (_req, res) => {
  const events = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 500 });
  res.json({ events });
});

app.get('/api/admin/overview', auth, requireRoles('ADMIN'), async (_req, res) => {
  const [candidates, paid, allocated, sheets, scored, results] = await Promise.all([
    prisma.candidate.count(),
    prisma.payment.count({ where: { status: 'PAID' } }),
    prisma.allocation.count(),
    prisma.answerSheet.count(),
    prisma.answerSheet.count({ where: { status: 'SCORED' } }),
    prisma.candidateResult.count({ where: { status: 'PUBLISHED' } }),
  ]);
  res.json({ candidates, paid, allocated, sheets, scored, results });
});

app.use(errorHandler);
const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`ParikshaHub API listening on :${port}`));
