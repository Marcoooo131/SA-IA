'use strict';

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const APP_PASSWORD = process.env.APP_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || APP_PASSWORD || 'dev-secret';
const COOKIE = 'de_session';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL manquant : configurez une base Postgres.');
  process.exit(1);
}

// SSL pour les URL externes (hôte avec un point, ex. *.render.com) ; pas de SSL pour
// l'URL interne Render (hôte « dpg-…-a ») ni pour localhost.
function useSsl(url) {
  if (process.env.DATABASE_SSL === 'false') return false;
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };
  try {
    const host = new URL(url).hostname;
    return host.includes('.') && host !== '127.0.0.1' ? { rejectUnauthorized: false } : false;
  } catch { return false; }
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: useSsl(process.env.DATABASE_URL) });

const DEFAULT_CRITERIA = [
  ['Accueil & présentation', "Salutation, présentation de soi et de Sector Alarm, ton souriant, vérification de l'identité du client."],
  ['Découverte du besoin', 'Questions ouvertes, reformulation, compréhension de la situation (déménagement, logement, habitudes).'],
  ['Écoute active', 'Laisse parler le client, ne coupe pas, rebondit sur ce qui est dit.'],
  ['Argumentation & valeur', "Présente la solution en lien avec les besoins exprimés, met en avant les bénéfices plutôt que les caractéristiques."],
  ['Traitement des objections', "Accueille l'objection, questionne, répond avec des arguments adaptés sans se braquer."],
  ['Conclusion & engagement', "Propose clairement la suite (RDV, transfert, validation), obtient l'accord du client."],
  ['Respect du process', 'Étapes obligatoires, informations légales, saisie CRM / case correctement complétée.'],
  ['Posture & ton', "Courtoisie, assurance, rythme, vocabulaire professionnel, gestion des silences."],
];

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS colleagues (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      team TEXT DEFAULT '',
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS criteria (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT DEFAULT '',
      weight NUMERIC NOT NULL DEFAULT 1,
      position INT NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE
    );
    CREATE TABLE IF NOT EXISTS evaluations (
      id SERIAL PRIMARY KEY,
      colleague_id INT NOT NULL REFERENCES colleagues(id) ON DELETE CASCADE,
      evaluator TEXT DEFAULT '',
      eval_date DATE NOT NULL DEFAULT CURRENT_DATE,
      call_type TEXT DEFAULT '',
      call_ref TEXT DEFAULT '',
      scores JSONB NOT NULL DEFAULT '[]',
      global_score NUMERIC,
      strengths TEXT DEFAULT '',
      improvements TEXT DEFAULT '',
      comment TEXT DEFAULT '',
      next_review DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS actions (
      id SERIAL PRIMARY KEY,
      evaluation_id INT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
      colleague_id INT NOT NULL REFERENCES colleagues(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      due_date DATE,
      status TEXT NOT NULL DEFAULT 'a_faire',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM criteria');
  if (rows[0].n === 0) {
    for (let i = 0; i < DEFAULT_CRITERIA.length; i++) {
      await pool.query('INSERT INTO criteria (label, description, weight, position) VALUES ($1,$2,1,$3)', [DEFAULT_CRITERIA[i][0], DEFAULT_CRITERIA[i][1], i]);
    }
  }
}

// ---------- Score ----------
// scores: [{criterion_id, label, weight, score (1-5 | null), comment}]
function computeGlobal(scores) {
  let sum = 0, w = 0;
  for (const s of scores) {
    const v = Number(s.score);
    if (!Number.isFinite(v) || v < 1 || v > 5) continue;
    const weight = Number(s.weight) > 0 ? Number(s.weight) : 1;
    sum += v * weight;
    w += weight;
  }
  if (!w) return null;
  return Math.round((sum / w / 5) * 20 * 10) / 10; // note /20, 1 décimale
}

function cleanScores(input) {
  if (!Array.isArray(input)) return [];
  return input.map((s) => ({
    criterion_id: Number(s.criterion_id) || null,
    label: String(s.label || '').slice(0, 200),
    weight: Number(s.weight) > 0 ? Number(s.weight) : 1,
    score: s.score === null || s.score === '' || s.score === undefined ? null : Math.min(5, Math.max(1, Math.round(Number(s.score)))),
    comment: String(s.comment || '').slice(0, 2000),
  }));
}

const str = (v, max = 5000) => (v === undefined || v === null ? '' : String(v).slice(0, max));
const dateOrNull = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const STATUSES = ['a_faire', 'en_cours', 'fait'];

// ---------- Auth ----------
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
}
function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}
function isAuthed(req) {
  if (!APP_PASSWORD) return true;
  const c = readCookie(req, COOKIE);
  if (!c) return false;
  const expected = sign('ok:' + APP_PASSWORD);
  return c.length === expected.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(expected));
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.get('/api/session', (req, res) => res.json({ authed: isAuthed(req), protected: !!APP_PASSWORD }));

app.post('/api/login', (req, res) => {
  const pwd = String((req.body && req.body.password) || '');
  const a = Buffer.from(sign('pwd:' + pwd));
  const b = Buffer.from(sign('pwd:' + APP_PASSWORD));
  if (!APP_PASSWORD || crypto.timingSafeEqual(a, b)) {
    res.setHeader('Set-Cookie', `${COOKIE}=${sign('ok:' + APP_PASSWORD)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${req.secure ? '; Secure' : ''}`);
    return res.json({ ok: true });
  }
  setTimeout(() => res.status(401).json({ error: 'Mot de passe incorrect' }), 400);
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => (isAuthed(req) ? next() : res.status(401).json({ error: 'Non connecté' })));

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: 'Erreur serveur' });
});

// ---------- Collègues ----------
app.get('/api/colleagues', wrap(async (req, res) => {
  const { rows } = await pool.query(`
    SELECT c.*,
      COUNT(e.id)::int AS eval_count,
      ROUND(AVG(e.global_score)::numeric, 1)::float AS avg_score,
      MAX(e.eval_date) AS last_eval,
      (SELECT e2.global_score::float FROM evaluations e2 WHERE e2.colleague_id = c.id ORDER BY e2.eval_date DESC, e2.id DESC LIMIT 1) AS last_score,
      (SELECT e3.global_score::float FROM evaluations e3 WHERE e3.colleague_id = c.id ORDER BY e3.eval_date DESC, e3.id DESC OFFSET 1 LIMIT 1) AS prev_score,
      (SELECT COUNT(*)::int FROM actions a WHERE a.colleague_id = c.id AND a.status <> 'fait') AS open_actions
    FROM colleagues c
    LEFT JOIN evaluations e ON e.colleague_id = c.id
    GROUP BY c.id
    ORDER BY c.active DESC, c.name ASC`);
  res.json(rows);
}));

app.post('/api/colleagues', wrap(async (req, res) => {
  const name = str(req.body.name, 120).trim();
  if (!name) return res.status(400).json({ error: 'Nom obligatoire' });
  const { rows } = await pool.query('INSERT INTO colleagues (name, team) VALUES ($1,$2) RETURNING *', [name, str(req.body.team, 120).trim()]);
  res.json(rows[0]);
}));

app.put('/api/colleagues/:id', wrap(async (req, res) => {
  const name = str(req.body.name, 120).trim();
  if (!name) return res.status(400).json({ error: 'Nom obligatoire' });
  const { rows } = await pool.query('UPDATE colleagues SET name=$1, team=$2, active=$3 WHERE id=$4 RETURNING *',
    [name, str(req.body.team, 120).trim(), req.body.active !== false, Number(req.params.id)]);
  res.json(rows[0] || null);
}));

app.delete('/api/colleagues/:id', wrap(async (req, res) => {
  await pool.query('DELETE FROM colleagues WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---------- Critères ----------
app.get('/api/criteria', wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT id, label, description, weight::float AS weight, position, active FROM criteria ORDER BY position, id');
  res.json(rows);
}));

app.put('/api/criteria', wrap(async (req, res) => {
  const list = Array.isArray(req.body) ? req.body : [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const keep = [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const label = str(c.label, 200).trim();
      if (!label) continue;
      const weight = Number(c.weight) > 0 ? Number(c.weight) : 1;
      if (c.id) {
        await client.query('UPDATE criteria SET label=$1, description=$2, weight=$3, position=$4, active=TRUE WHERE id=$5',
          [label, str(c.description, 1000), weight, i, Number(c.id)]);
        keep.push(Number(c.id));
      } else {
        const r = await client.query('INSERT INTO criteria (label, description, weight, position) VALUES ($1,$2,$3,$4) RETURNING id',
          [label, str(c.description, 1000), weight, i]);
        keep.push(r.rows[0].id);
      }
    }
    // Les critères retirés sont désactivés (l'historique des évaluations est conservé).
    await client.query('UPDATE criteria SET active=FALSE WHERE NOT (id = ANY($1::int[]))', [keep]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  const { rows } = await pool.query('SELECT id, label, description, weight::float AS weight, position, active FROM criteria WHERE active ORDER BY position, id');
  res.json(rows);
}));

// ---------- Évaluations ----------
const EVAL_SELECT = `
  SELECT e.id, e.colleague_id, c.name AS colleague_name, e.evaluator, to_char(e.eval_date,'YYYY-MM-DD') AS eval_date,
    e.call_type, e.call_ref, e.scores, e.global_score::float AS global_score, e.strengths, e.improvements, e.comment,
    to_char(e.next_review,'YYYY-MM-DD') AS next_review, e.created_at
  FROM evaluations e JOIN colleagues c ON c.id = e.colleague_id`;

async function actionsFor(evalIds) {
  if (!evalIds.length) return {};
  const { rows } = await pool.query(`SELECT id, evaluation_id, colleague_id, description, to_char(due_date,'YYYY-MM-DD') AS due_date, status
    FROM actions WHERE evaluation_id = ANY($1::int[]) ORDER BY id`, [evalIds]);
  const map = {};
  for (const r of rows) (map[r.evaluation_id] = map[r.evaluation_id] || []).push(r);
  return map;
}

app.get('/api/evaluations', wrap(async (req, res) => {
  const params = [];
  let where = '';
  if (req.query.colleague_id) {
    params.push(Number(req.query.colleague_id));
    where = 'WHERE e.colleague_id = $1';
  }
  const { rows } = await pool.query(`${EVAL_SELECT} ${where} ORDER BY e.eval_date DESC, e.id DESC LIMIT 500`, params);
  const acts = await actionsFor(rows.map((r) => r.id));
  rows.forEach((r) => { r.actions = acts[r.id] || []; });
  res.json(rows);
}));

app.get('/api/evaluations/:id', wrap(async (req, res) => {
  const { rows } = await pool.query(`${EVAL_SELECT} WHERE e.id = $1`, [Number(req.params.id)]);
  if (!rows[0]) return res.status(404).json({ error: 'Introuvable' });
  const acts = await actionsFor([rows[0].id]);
  rows[0].actions = acts[rows[0].id] || [];
  res.json(rows[0]);
}));

async function saveEvaluation(req, res, id) {
  const b = req.body || {};
  const colleagueId = Number(b.colleague_id);
  if (!colleagueId) return res.status(400).json({ error: 'Choisissez un collègue' });
  const scores = cleanScores(b.scores);
  const global = computeGlobal(scores);
  const values = [colleagueId, str(b.evaluator, 120), dateOrNull(b.eval_date) || new Date().toISOString().slice(0, 10),
    str(b.call_type, 120), str(b.call_ref, 120), JSON.stringify(scores), global,
    str(b.strengths), str(b.improvements), str(b.comment), dateOrNull(b.next_review)];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let evalId = id;
    if (id) {
      const r = await client.query(`UPDATE evaluations SET colleague_id=$1, evaluator=$2, eval_date=$3, call_type=$4, call_ref=$5, scores=$6,
        global_score=$7, strengths=$8, improvements=$9, comment=$10, next_review=$11 WHERE id=$12 RETURNING id`, [...values, id]);
      if (!r.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Introuvable' }); }
    } else {
      const r = await client.query(`INSERT INTO evaluations (colleague_id, evaluator, eval_date, call_type, call_ref, scores, global_score,
        strengths, improvements, comment, next_review) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, values);
      evalId = r.rows[0].id;
    }
    const actions = Array.isArray(b.actions) ? b.actions : [];
    const keep = [];
    for (const a of actions) {
      const desc = str(a.description, 1000).trim();
      if (!desc) continue;
      const status = STATUSES.includes(a.status) ? a.status : 'a_faire';
      if (a.id) {
        await client.query('UPDATE actions SET description=$1, due_date=$2, status=$3, colleague_id=$4 WHERE id=$5 AND evaluation_id=$6',
          [desc, dateOrNull(a.due_date), status, colleagueId, Number(a.id), evalId]);
        keep.push(Number(a.id));
      } else {
        const r = await client.query('INSERT INTO actions (evaluation_id, colleague_id, description, due_date, status) VALUES ($1,$2,$3,$4,$5) RETURNING id',
          [evalId, colleagueId, desc, dateOrNull(a.due_date), status]);
        keep.push(r.rows[0].id);
      }
    }
    await client.query('DELETE FROM actions WHERE evaluation_id=$1 AND NOT (id = ANY($2::int[]))', [evalId, keep]);
    await client.query('COMMIT');
    const { rows } = await pool.query(`${EVAL_SELECT} WHERE e.id = $1`, [evalId]);
    const acts = await actionsFor([evalId]);
    rows[0].actions = acts[evalId] || [];
    res.json(rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

app.post('/api/evaluations', wrap((req, res) => saveEvaluation(req, res, null)));
app.put('/api/evaluations/:id', wrap((req, res) => saveEvaluation(req, res, Number(req.params.id))));
app.delete('/api/evaluations/:id', wrap(async (req, res) => {
  await pool.query('DELETE FROM evaluations WHERE id=$1', [Number(req.params.id)]);
  res.json({ ok: true });
}));

// ---------- Actions ----------
app.get('/api/actions', wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT a.id, a.evaluation_id, a.colleague_id, c.name AS colleague_name, a.description,
      to_char(a.due_date,'YYYY-MM-DD') AS due_date, a.status, to_char(e.eval_date,'YYYY-MM-DD') AS eval_date
    FROM actions a JOIN colleagues c ON c.id = a.colleague_id JOIN evaluations e ON e.id = a.evaluation_id
    ORDER BY (a.status = 'fait'), a.due_date NULLS LAST, a.id DESC LIMIT 1000`);
  res.json(rows);
}));

app.patch('/api/actions/:id', wrap(async (req, res) => {
  const status = req.body && req.body.status;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Statut invalide' });
  const { rows } = await pool.query('UPDATE actions SET status=$1 WHERE id=$2 RETURNING id, status', [status, Number(req.params.id)]);
  res.json(rows[0] || null);
}));

// ---------- Statistiques ----------
app.get('/api/stats', wrap(async (req, res) => {
  const totals = await pool.query(`SELECT COUNT(*)::int AS evals, ROUND(AVG(global_score)::numeric,1)::float AS avg,
      COUNT(*) FILTER (WHERE eval_date >= date_trunc('month', CURRENT_DATE))::int AS this_month FROM evaluations`);
  const acts = await pool.query(`SELECT COUNT(*) FILTER (WHERE status<>'fait')::int AS open,
      COUNT(*) FILTER (WHERE status<>'fait' AND due_date < CURRENT_DATE)::int AS late,
      COUNT(*) FILTER (WHERE status='fait')::int AS done FROM actions`);
  const crit = await pool.query(`SELECT s->>'label' AS label, ROUND(AVG((s->>'score')::numeric),2)::float AS avg, COUNT(*)::int AS n
    FROM evaluations e, jsonb_array_elements(e.scores) s
    WHERE s->>'score' IS NOT NULL
    GROUP BY s->>'label' ORDER BY avg ASC`);
  const reviews = await pool.query(`SELECT e.id, c.name AS colleague_name, to_char(e.next_review,'YYYY-MM-DD') AS next_review
    FROM evaluations e JOIN colleagues c ON c.id = e.colleague_id
    WHERE e.next_review IS NOT NULL AND e.next_review <= CURRENT_DATE + 14
      AND NOT EXISTS (SELECT 1 FROM evaluations e2 WHERE e2.colleague_id = e.colleague_id AND e2.eval_date > e.eval_date)
    ORDER BY e.next_review LIMIT 20`);
  res.json({ ...totals.rows[0], actions: acts.rows[0], criteria: crit.rows, reviews: reviews.rows });
}));

// ---------- Synthèse hebdomadaire ----------
function mondayOf(dateStr) {
  const d = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(dateStr + 'T12:00:00Z') : new Date();
  const day = (d.getUTCDay() + 6) % 7; // lundi = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

app.get('/api/weekly', wrap(async (req, res) => {
  const start = mondayOf(req.query.start);
  const end = addDays(start, 6);
  const prevStart = addDays(start, -7);
  const { rows: evals } = await pool.query(`${EVAL_SELECT} WHERE e.eval_date BETWEEN $1 AND $2 ORDER BY c.name, e.eval_date`, [start, end]);
  const acts = await actionsFor(evals.map((e) => e.id));
  evals.forEach((e) => { e.actions = acts[e.id] || []; });
  const { rows: prev } = await pool.query(`SELECT colleague_id, ROUND(AVG(global_score)::numeric,1)::float AS avg, COUNT(*)::int AS n
    FROM evaluations WHERE eval_date BETWEEN $1 AND $2 GROUP BY colleague_id`, [prevStart, addDays(start, -1)]);
  const prevAll = await pool.query(`SELECT ROUND(AVG(global_score)::numeric,1)::float AS avg, COUNT(*)::int AS n FROM evaluations WHERE eval_date BETWEEN $1 AND $2`, [prevStart, addDays(start, -1)]);
  const { rows: actionsStatus } = await pool.query(`SELECT
      COUNT(*) FILTER (WHERE status<>'fait')::int AS open,
      COUNT(*) FILTER (WHERE status<>'fait' AND due_date < CURRENT_DATE)::int AS late,
      COUNT(*) FILTER (WHERE status='fait')::int AS done FROM actions`);
  const { rows: openActions } = await pool.query(`SELECT a.description, c.name AS colleague_name, to_char(a.due_date,'YYYY-MM-DD') AS due_date, a.status
    FROM actions a JOIN colleagues c ON c.id = a.colleague_id WHERE a.status <> 'fait' ORDER BY a.due_date NULLS LAST, a.id LIMIT 50`);
  const { rows: upcoming } = await pool.query(`SELECT c.name AS colleague_name, to_char(e.next_review,'YYYY-MM-DD') AS next_review
    FROM evaluations e JOIN colleagues c ON c.id = e.colleague_id
    WHERE e.next_review BETWEEN $1 AND $2
      AND NOT EXISTS (SELECT 1 FROM evaluations e2 WHERE e2.colleague_id = e.colleague_id AND e2.eval_date > e.eval_date)
    ORDER BY e.next_review`, [addDays(start, 7), addDays(start, 13)]);
  res.json({ start, end, evaluations: evals, previous: prev, previousTeam: prevAll.rows[0], actions: actionsStatus[0], openActions, upcoming });
}));

app.get('/api/export.csv', wrap(async (req, res) => {
  const { rows } = await pool.query(`${EVAL_SELECT} ORDER BY e.eval_date DESC, e.id DESC`);
  const labels = [];
  rows.forEach((r) => (r.scores || []).forEach((s) => { if (!labels.includes(s.label)) labels.push(s.label); }));
  const esc = (v) => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
  const head = ['Date', 'Collègue', 'Évaluateur', "Type d'appel", 'Référence', 'Note /20', ...labels, 'Points forts', "Axes d'amélioration", 'Commentaire', 'Prochaine écoute'];
  const lines = [head.map(esc).join(';')];
  for (const r of rows) {
    const byLabel = {};
    (r.scores || []).forEach((s) => { byLabel[s.label] = s.score; });
    lines.push([r.eval_date, r.colleague_name, r.evaluator, r.call_type, r.call_ref, r.global_score === null ? '' : String(r.global_score).replace('.', ','),
      ...labels.map((l) => (byLabel[l] === null || byLabel[l] === undefined ? '' : byLabel[l])), r.strengths, r.improvements, r.comment, r.next_review].map(esc).join(';'));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="double-ecoute.csv"');
  res.send('﻿' + lines.join('\r\n'));
}));

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

initDb()
  .then(() => app.listen(PORT, () => console.log(`Double écoute prêt sur le port ${PORT}`)))
  .catch((e) => { console.error('Initialisation base impossible', e); process.exit(1); });

module.exports = { computeGlobal };
