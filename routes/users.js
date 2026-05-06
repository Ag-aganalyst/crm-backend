const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const pool = require('../utils/db');
const { authenticate, adminOnly } = require('../middleware/auth');

// ─── Get all users (admin only) ───────────────────────────────────────────────
router.get('/', authenticate, adminOnly, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC'
    );
    res.json({ users: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ─── Create a new sales user (admin only) ─────────────────────────────────────
router.post('/', authenticate, adminOnly, async (req, res) => {
  try {
    const { name, email, password, role = 'sales' } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password required' });
    }

    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already in use' });
    }

    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role, created_at',
      [name, email.toLowerCase(), hash, role === 'admin' ? 'admin' : 'sales']
    );

    res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// ─── Update user (admin only) ─────────────────────────────────────────────────
router.put('/:id', authenticate, adminOnly, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const { id } = req.params;

    if (password) {
      const hash = await bcrypt.hash(password, 12);
      await pool.query('UPDATE users SET name=$1, email=$2, password_hash=$3 WHERE id=$4', [name, email, hash, id]);
    } else {
      await pool.query('UPDATE users SET name=$1, email=$2 WHERE id=$3', [name, email, id]);
    }

    const result = await pool.query('SELECT id, name, email, role FROM users WHERE id=$1', [id]);
    res.json({ user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// ─── Delete user (admin only) ─────────────────────────────────────────────────
router.delete('/:id', authenticate, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete yourself' });
    }
    await pool.query('DELETE FROM users WHERE id=$1', [id]);
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ─── Get leads assigned to a specific user ────────────────────────────────────
router.get('/:id/leads', authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    // Sales can only see their own; admin can see any
    if (req.user.role !== 'admin' && req.user.id !== id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const result = await pool.query(
      'SELECT * FROM leads WHERE assigned_to=$1 ORDER BY created_at DESC',
      [id]
    );
    res.json({ leads: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

module.exports = router;
