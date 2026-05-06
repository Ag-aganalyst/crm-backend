const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const pool = require('../utils/db');
const { authenticate, adminOnly } = require('../middleware/auth');
const { parseFile } = require('../utils/fileParser');

// ─── Multer setup ─────────────────────────────────────────────────────────────
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = ['.pdf', '.xlsx', '.xls', '.csv', '.txt'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only PDF, Excel, CSV, and TXT files are allowed'), false);
  }
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB

// ─── Upload and parse file ────────────────────────────────────────────────────
router.post('/', authenticate, adminOnly, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { assigned_to, default_status = 'normal' } = req.body;

    // Parse the file to extract student leads
    const leads = await parseFile(req.file.path, req.file.originalname);

    if (!leads || leads.length === 0) {
      return res.status(400).json({ error: 'No valid student data found in file. Please check format.' });
    }

    // Insert all leads into database
    let inserted = 0;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const lead of leads) {
        const status = lead.status || default_status;
        const validStatus = ['hot', 'warm', 'normal'].includes(status.toLowerCase())
          ? status.toLowerCase() : default_status;

        await client.query(
          `INSERT INTO leads (name, email, phone, course, status, assigned_to, source_file)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (email) WHERE email IS NOT NULL
           DO UPDATE SET 
             name=EXCLUDED.name, phone=EXCLUDED.phone, course=EXCLUDED.course,
             status=EXCLUDED.status, updated_at=NOW()`,
          [
            lead.name || 'Unknown',
            lead.email || null,
            lead.phone || null,
            lead.course || null,
            validStatus,
            assigned_to || null,
            req.file.originalname
          ]
        );
        inserted++;
      }

      // Log the upload
      await client.query(
        'INSERT INTO uploads (filename, uploaded_by, leads_count) VALUES ($1,$2,$3)',
        [req.file.originalname, req.user.id, inserted]
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({
      message: `Successfully imported ${inserted} leads`,
      count: inserted,
      filename: req.file.originalname,
      preview: leads.slice(0, 5)
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: err.message || 'File upload failed' });
  }
});

// ─── Get upload history ───────────────────────────────────────────────────────
router.get('/history', authenticate, adminOnly, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.*, us.name AS uploaded_by_name FROM uploads u
       LEFT JOIN users us ON u.uploaded_by = us.id
       ORDER BY u.created_at DESC LIMIT 50`
    );
    res.json({ uploads: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch upload history' });
  }
});

module.exports = router;
