const express = require('express');
const router = express.Router();
const pool = require('../utils/db');
const { authenticate } = require('../middleware/auth');

// ─── Add a note/follow-up to a lead ──────────────────────────────────────────
router.post('/', authenticate, async (req, res) => {
  try {
    const { lead_id, note, reminder_date } = req.body;
    if (!lead_id || !note) {
      return res.status(400).json({ error: 'lead_id and note are required' });
    }

    // Verify access to this lead
    const leadCheck = await pool.query('SELECT assigned_to FROM leads WHERE id=$1', [lead_id]);
    if (leadCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const lead = leadCheck.rows[0];
    if (req.user.role !== 'admin' && lead.assigned_to !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `INSERT INTO notes (lead_id, user_id, note, reminder_date)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [lead_id, req.user.id, note, reminder_date || null]
    );

    // If reminder_date set, update the lead's next_reminder
    if (reminder_date) {
      await pool.query(
        'UPDATE leads SET next_reminder=$1 WHERE id=$2',
        [reminder_date, lead_id]
      );
    }

    const noteWithAuthor = await pool.query(
      `SELECT n.*, u.name AS author_name FROM notes n
       LEFT JOIN users u ON n.user_id = u.id
       WHERE n.id=$1`,
      [result.rows[0].id]
    );

    res.status(201).json({ note: noteWithAuthor.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add note' });
  }
});

// ─── Get all notes for a lead ─────────────────────────────────────────────────
router.get('/lead/:lead_id', authenticate, async (req, res) => {
  try {
    const { lead_id } = req.params;

    // Verify access
    const leadCheck = await pool.query('SELECT assigned_to FROM leads WHERE id=$1', [lead_id]);
    if (leadCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    if (req.user.role !== 'admin' && leadCheck.rows[0].assigned_to !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      `SELECT n.*, u.name AS author_name FROM notes n
       LEFT JOIN users u ON n.user_id = u.id
       WHERE n.lead_id=$1 ORDER BY n.created_at DESC`,
      [lead_id]
    );

    res.json({ notes: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notes' });
  }
});

// ─── Get upcoming reminders for current user ──────────────────────────────────
router.get('/reminders', authenticate, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'admin') {
      query = `
        SELECT n.*, l.name AS student_name, u.name AS author_name, u.email AS author_email
        FROM notes n
        JOIN leads l ON n.lead_id = l.id
        JOIN users u ON n.user_id = u.id
        WHERE n.reminder_date IS NOT NULL 
          AND n.reminder_date >= NOW()
          AND n.reminder_sent = false
        ORDER BY n.reminder_date ASC
        LIMIT 20
      `;
      params = [];
    } else {
      query = `
        SELECT n.*, l.name AS student_name, u.name AS author_name
        FROM notes n
        JOIN leads l ON n.lead_id = l.id
        JOIN users u ON n.user_id = u.id
        WHERE n.user_id = $1
          AND n.reminder_date IS NOT NULL 
          AND n.reminder_date >= NOW()
        ORDER BY n.reminder_date ASC
        LIMIT 10
      `;
      params = [req.user.id];
    }
    const result = await pool.query(query, params);
    res.json({ reminders: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reminders' });
  }
});

// ─── Delete a note ────────────────────────────────────────────────────────────
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const noteCheck = await pool.query('SELECT user_id FROM notes WHERE id=$1', [req.params.id]);
    if (noteCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Note not found' });
    }
    if (req.user.role !== 'admin' && noteCheck.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    await pool.query('DELETE FROM notes WHERE id=$1', [req.params.id]);
    res.json({ message: 'Note deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete note' });
  }
});

module.exports = router;
