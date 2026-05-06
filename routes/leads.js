const express = require('express');
const router = express.Router();
const pool = require('../utils/db');
const { authenticate, adminOnly } = require('../middleware/auth');

// ─── Get all leads (admin: all, sales: assigned only) ─────────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    const { status, search, assigned_to } = req.query;
    let query, params;

    if (req.user.role === 'admin') {
      query = `
        SELECT l.*, u.name AS assigned_name, u.email AS assigned_email
        FROM leads l
        LEFT JOIN users u ON l.assigned_to = u.id
        WHERE 1=1
      `;
      params = [];

      if (status) { query += ` AND l.status = $${params.length + 1}`; params.push(status); }
      if (assigned_to) { query += ` AND l.assigned_to = $${params.length + 1}`; params.push(assigned_to); }
      if (search) {
        query += ` AND (l.name ILIKE $${params.length + 1} OR l.email ILIKE $${params.length + 1} OR l.phone ILIKE $${params.length + 1})`;
        params.push(`%${search}%`);
      }
    } else {
      // Sales team: only see assigned leads
      query = `
        SELECT l.*, u.name AS assigned_name
        FROM leads l
        LEFT JOIN users u ON l.assigned_to = u.id
        WHERE l.assigned_to = $1
      `;
      params = [req.user.id];

      if (status) { query += ` AND l.status = $${params.length + 1}`; params.push(status); }
      if (search) {
        query += ` AND (l.name ILIKE $${params.length + 1} OR l.email ILIKE $${params.length + 1} OR l.phone ILIKE $${params.length + 1})`;
        params.push(`%${search}%`);
      }
    }

    query += ' ORDER BY l.created_at DESC';

    const result = await pool.query(query, params);
    res.json({ leads: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// ─── Get lead stats summary ───────────────────────────────────────────────────
router.get('/stats', authenticate, async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.user.role === 'admin') {
      query = `
        SELECT 
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status = 'hot') AS hot,
          COUNT(*) FILTER (WHERE status = 'warm') AS warm,
          COUNT(*) FILTER (WHERE status = 'normal') AS normal
        FROM leads
      `;
    } else {
      query = `
        SELECT 
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status = 'hot') AS hot,
          COUNT(*) FILTER (WHERE status = 'warm') AS warm,
          COUNT(*) FILTER (WHERE status = 'normal') AS normal
        FROM leads WHERE assigned_to = $1
      `;
      params = [req.user.id];
    }

    const result = await pool.query(query, params);
    res.json({ stats: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ─── Get single lead ──────────────────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT l.*, u.name AS assigned_name FROM leads l
       LEFT JOIN users u ON l.assigned_to = u.id
       WHERE l.id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const lead = result.rows[0];
    // Sales can only see their assigned leads
    if (req.user.role !== 'admin' && lead.assigned_to !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get notes for this lead
    const notes = await pool.query(
      `SELECT n.*, u.name AS author_name FROM notes n
       LEFT JOIN users u ON n.user_id = u.id
       WHERE n.lead_id = $1 ORDER BY n.created_at DESC`,
      [req.params.id]
    );

    res.json({ lead, notes: notes.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch lead' });
  }
});

// ─── Create lead manually ─────────────────────────────────────────────────────
router.post('/', authenticate, adminOnly, async (req, res) => {
  try {
    const { name, email, phone, course, status = 'normal', assigned_to } = req.body;
    if (!name) return res.status(400).json({ error: 'Student name required' });

    const result = await pool.query(
      'INSERT INTO leads (name, email, phone, course, status, assigned_to) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [name, email, phone, course, status, assigned_to || null]
    );
    res.status(201).json({ lead: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create lead' });
  }
});

// ─── Update lead (status, assignment, etc.) ───────────────────────────────────
router.put('/:id', authenticate, async (req, res) => {
  try {
    const { name, email, phone, course, status, assigned_to } = req.body;

    // Sales can only update leads assigned to them
    if (req.user.role !== 'admin') {
      const check = await pool.query('SELECT assigned_to FROM leads WHERE id=$1', [req.params.id]);
      if (check.rows[0]?.assigned_to !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const result = await pool.query(
      `UPDATE leads SET 
        name=COALESCE($1, name), 
        email=COALESCE($2, email), 
        phone=COALESCE($3, phone),
        course=COALESCE($4, course),
        status=COALESCE($5, status),
        assigned_to=COALESCE($6, assigned_to),
        updated_at=NOW()
       WHERE id=$7 RETURNING *`,
      [name, email, phone, course, status, assigned_to, req.params.id]
    );
    res.json({ lead: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update lead' });
  }
});

// ─── Delete lead (admin only) ─────────────────────────────────────────────────
router.delete('/:id', authenticate, adminOnly, async (req, res) => {
  try {
    await pool.query('DELETE FROM leads WHERE id=$1', [req.params.id]);
    res.json({ message: 'Lead deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete lead' });
  }
});

module.exports = router;
