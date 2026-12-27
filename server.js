import dns from 'node:dns';
dns.setServers([ '8.8.8.8', '1.1.1.1']);
import express from 'express';
import http from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoClient } from 'mongodb';
import { WebSocketServer } from 'ws';
import { OVERS, BUCKETS, points, scorecard } from './cricket.js';
import { commentary, isAbusive, ask } from './ai.js';

const { MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 3000 } = process.env;
if (!MONGODB_URI || !JWT_SECRET) throw new Error('Set MONGODB_URI and JWT_SECRET');
const client = await new MongoClient(MONGODB_URI).connect();
const db = client.db();
const Users = db.collection('users'), Balls = db.collection('balls'),
  Preds = db.collection('predictions'), Chats = db.collection('chats');
await Users.createIndex({ email: 1 }, { unique: true });
await Balls.createIndex({ matchId: 1, seq: 1 }, { unique: true });
await Preds.createIndex({ matchId: 1, game: 1, innings: 1, over: 1, userId: 1 }, { unique: true });
if (ADMIN_EMAIL && ADMIN_PASSWORD) await Users.updateOne({ email: ADMIN_EMAIL.toLowerCase() },
  { $set: { role: 'admin', name: 'Admin', password: await bcrypt.hash(ADMIN_PASSWORD, 10) } }, { upsert: true });

const log = await Balls.find({ matchId: 'demo' }, { projection: { _id: 0 } }).sort({ seq: 1 }).toArray();
const current = () => { const l = log.at(-1); return l ? log.filter(b => b.game === l.game && b.innings === l.innings) : []; };

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const send = msg => { const s = JSON.stringify(msg); for (const c of wss.clients) if (c.readyState === 1 && c.matchId === 'demo') c.send(s); };

// Replay and subscribe happen in one synchronous tick: no gap, no duplicate.
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('matchId') !== 'demo') return ws.close(1008, 'unknown match');
  const since = q.has('since') ? Number(q.get('since')) || 0 : (log.at(-1)?.seq || 0);
  ws.on('error', () => {});
  for (const b of log) if (b.seq > since) ws.send(JSON.stringify(b));
  ws.matchId = 'demo';
});

const BAT = ['Rohit', 'Gill', 'Kohli', 'Surya', 'Pant', 'Hardik', 'Jadeja', 'Axar', 'Kuldeep', 'Bumrah', 'Siraj'];
const BOWL = ['Starc', 'Cummins', 'Hazlewood', 'Zampa', 'Maxwell'];
const OUTCOMES = [0,0,0,0,0,0,1,1,1,1,1,1,1,2,2,3,4,4,4,6,6,'W','wd','nb'];

async function makeBall() {
  const last = log.at(-1);
  let game = last?.game || 1, innings = last?.innings || 1, inns = current();
  const done = s => s.wickets >= 10 || s.overs === `${OVERS}.0`;
  if (inns.length && done(scorecard(inns))) {
    if (innings === 1) innings = 2; else { innings = 1; game++; }
    inns = [];
  }
  const legalCount = inns.filter(b => b.legal).length;
  const over = Math.floor(legalCount / 6) + 1;
  const s = scorecard(inns);
  const o = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  const extra = o === 'wd' || o === 'nb' ? 1 : 0;
  const ball = { type: 'ball', matchId: 'demo', seq: (last?.seq || 0) + 1, game, innings, over,
    ball: (legalCount % 6) + 1, batter: BAT[Math.min(s.wickets, 10)], bowler: BOWL[(over - 1) % 5],
    runs: typeof o === 'number' ? o : 0, extra, legal: !extra, wicket: o === 'W', commentary: null };
  try { await Balls.insertOne({ ...ball }); }
  catch(e){
    if (e.code !== 11000) throw e;
    const missed = await Balls.find({ matchId: 'demo', seq: { $gt: last?.seq || 0} },{ projection: {_id: 0 } }).sort({ seq: 1 }).toArray();
    for(const b of missed){ log.push(b); send(b); };
    return;
  }
  log.push(ball);
  const all = current(), card = scorecard(all);
  send({ ...ball, score: { runs: card.runs, wickets: card.wickets, overs: card.overs, runRate: card.runRate } });
  commentary(ball).then(async text => {   // never blocks the feed
    ball.commentary = text;
    send({ type: 'commentary', seq: ball.seq, text });
    await Balls.updateOne({ matchId: 'demo', seq: ball.seq }, { $set: { commentary: text } });
  }).catch(console.error);
  if (done(card) || all.filter(b => b.legal && b.over === over).length === 6) await settle(game, innings, over);
  return ball;
}
let queue = Promise.resolve();
const step = () => (queue = queue.catch(() => {}).then(makeBall));

async function settle(game, innings, over) {
  const runs = log.filter(b => b.game === game && b.innings === innings && b.over === over).reduce((n, b) => n + b.runs + b.extra, 0);
  const open = await Preds.find({ matchId: 'demo', game, innings, over, points: null }).toArray();
  for (const p of open) await Preds.updateOne({ _id: p._id }, { $set: { points: points(p.bucket, runs) } });
  send({ type: 'leaderboard' });
}

const wrap = f => (req, res, next) => f(req, res, next).catch(next);
const auth = (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Login required' }); }
};
const admin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin only' });
const match = (req, res, next) => req.params.id === 'demo' ? next() : res.status(404).json({ error: 'Match not found' });
const session = u => {
  const user = { id: String(u._id), email: u.email, name: u.name, role: u.role };
  return { token: jwt.sign(user, JWT_SECRET, { expiresIn: '7d' }), user };
};

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', wrap(async (req, res) => {
  const { email, password, name } = req.body || {};
  if (![email, password, name].every(x => typeof x === 'string' && x.trim()) || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6)
    return res.status(400).json({ error: 'Valid email, name and 6+ character password required' });
  const u = { email: email.toLowerCase(), name: name.trim().slice(0, 40), role: 'fan', password: await bcrypt.hash(password, 10) };
  try { await Users.insertOne(u); } catch (e) { if (e.code === 11000) return res.status(409).json({ error: 'Email already registered' }); throw e; }
  res.status(201).json(session(u));
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const u = await Users.findOne({ email: String(email).toLowerCase() });
  if (!u || !(await bcrypt.compare(String(password), u.password))) return res.status(401).json({ error: 'Wrong email or password' });
  res.json(session(u));
}));
app.get('/api/matches', (req, res) => {
  const s = scorecard(current()), l = log.at(-1);
  res.json({ matches: [{ id: 'demo', title: 'India vs Australia (demo)', status: 'live', innings: l?.innings || 1,
    seq: l?.seq || 0, score: { runs: s.runs, wickets: s.wickets, overs: s.overs, runRate: s.runRate } }] });
});
app.get('/api/matches/:id/balls', match, (req, res) => res.json({ balls: log.filter(b => b.seq > (Number(req.query.since) || 0)) }));

app.post('/api/matches/:id/predictions', match, auth, wrap(async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > OVERS || !BUCKETS.includes(bucket))
    return res.status(400).json({ error: 'Invalid innings, over or bucket' });
  const l = log.at(-1), inns = l?.innings || 1;
  const started = innings < inns || (innings === inns && over <= (l?.over || 0));
  if (started) return res.status(409).json({ error: 'Predictions for this over are locked' });
  try { await Preds.insertOne({ matchId: 'demo', game: l?.game || 1, innings, over, bucket, userId: req.user.id, name: req.user.name, points: null }); }
  catch (e) { if (e.code === 11000) return res.status(409).json({ error: 'Already predicted this over' }); throw e; }
  res.status(201).json({ ok: true });
}));
app.get('/api/matches/:id/leaderboard', match, wrap(async (req, res) => {
  const rows = await Preds.aggregate([{ $match: { matchId: 'demo', points: { $ne: null } } },
    { $group: { _id: '$userId', name: { $first: '$name' }, points: { $sum: '$points' } } },
    { $sort: { points: -1, name: 1 } }, { $limit: 20 }]).toArray();
  res.json({ leaderboard: rows.map((r, i) => ({ rank: i + 1, userId: r._id, name: r.name, points: r.points })) });
}));

const hits = new Map();
app.get('/api/matches/:id/chat', match, wrap(async (req, res) =>
  res.json({ messages: (await Chats.find({}, { projection: { _id: 0, userId: 0 } }).sort({ at: -1 }).limit(50).toArray()).reverse() })));
app.post('/api/matches/:id/chat', match, auth, wrap(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) return res.status(400).json({ error: 'Message must be 1-300 characters' });
  const now = Date.now(), recent = (hits.get(req.user.id) || []).filter(t => now - t < 10000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Slow down: 5 messages per 10 seconds' });
  hits.set(req.user.id, [...recent, now]);
  if (await isAbusive(text)) return res.status(422).json({ error: 'Message blocked by moderation' });
  const msg = { matchId: 'demo', userId: req.user.id, name: req.user.name, text, at: now };
  await Chats.insertOne({ ...msg });
  const { userId, ...pub } = msg;
  send({ type: 'chat', ...pub });
  res.status(201).json(pub);
}));
app.post('/api/matches/:id/ask', match, wrap(async (req, res) => {
  const q = typeof req.body?.question === 'string' ? req.body.question.slice(0, 200) : '';
  if (!q.trim()) return res.status(400).json({ error: 'Question required' });
  res.json({ answer: await ask(q, scorecard(current())) });
}));
app.post('/api/matches/:id/simulate', match, auth, admin, wrap(async (req, res) => res.json({ ball: await step() })));
app.use((err, req, res, next) => { console.error(err); res.status(err.status || 500).json({ error: 'Request failed' }); });

setInterval(() => step().catch(console.error), 2500);
server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
