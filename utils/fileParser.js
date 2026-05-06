const fs = require('fs');
const path = require('path');

// ─── Main parser dispatcher ───────────────────────────────────────────────────
async function parseFile(filePath, originalName) {
  const ext = path.extname(originalName).toLowerCase();

  switch (ext) {
    case '.pdf':
      return parsePDF(filePath);
    case '.xlsx':
    case '.xls':
      return parseExcel(filePath);
    case '.csv':
      return parseCSV(filePath);
    case '.txt':
      return parseTXT(filePath);
    default:
      throw new Error(`Unsupported file type: ${ext}`);
  }
}

// ─── PDF Parser ───────────────────────────────────────────────────────────────
async function parsePDF(filePath) {
  const pdfParse = require('pdf-parse');
  const dataBuffer = fs.readFileSync(filePath);
  const data = await pdfParse(dataBuffer);
  const text = data.text;

  // Try to extract structured data from PDF text
  const leads = [];
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 2);

  // Strategy 1: Look for common patterns (Name, Phone, Email, Status)
  // Each line or group of lines represents one lead
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Extract email
    const emailMatch = line.match(/[\w.-]+@[\w.-]+\.\w{2,}/);
    // Extract phone
    const phoneMatch = line.match(/(\+?\d[\d\s\-().]{8,15}\d)/);

    if (emailMatch || phoneMatch) {
      const lead = {
        email: emailMatch ? emailMatch[0] : null,
        phone: phoneMatch ? phoneMatch[0].trim() : null,
        name: extractName(line, lines[i - 1]),
        course: extractCourse(line, lines[i + 1]),
        status: extractStatus(line + ' ' + (lines[i + 1] || ''))
      };
      leads.push(lead);
    }
  }

  // Strategy 2: If table-like structure (tab or | separated)
  if (leads.length === 0) {
    return parseTableText(lines);
  }

  return leads;
}

// ─── Excel Parser ─────────────────────────────────────────────────────────────
function parseExcel(filePath) {
  const XLSX = require('xlsx');
  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  return rows.map(row => mapRowToLead(row)).filter(l => l.name && l.name !== 'Unknown');
}

// ─── CSV Parser ───────────────────────────────────────────────────────────────
function parseCSV(filePath) {
  const XLSX = require('xlsx');
  const workbook = XLSX.readFile(filePath, { type: 'file' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  return rows.map(row => mapRowToLead(row)).filter(l => l.name && l.name !== 'Unknown');
}

// ─── TXT Parser ───────────────────────────────────────────────────────────────
function parseTXT(filePath) {
  const text = fs.readFileSync(filePath, 'utf-8');
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  return parseTableText(lines);
}

// ─── Map Excel/CSV row to lead object ─────────────────────────────────────────
function mapRowToLead(row) {
  // Normalize keys to lowercase
  const normalized = {};
  for (const key of Object.keys(row)) {
    normalized[key.toLowerCase().replace(/\s+/g, '_')] = String(row[key]).trim();
  }

  const name =
    normalized.name ||
    normalized.student_name ||
    normalized.full_name ||
    normalized.student ||
    [normalized.first_name, normalized.last_name].filter(Boolean).join(' ') ||
    'Unknown';

  const status =
    normalized.status ||
    normalized.lead_status ||
    normalized.type ||
    normalized.category ||
    'normal';

  return {
    name,
    email: normalized.email || normalized.email_address || null,
    phone: normalized.phone || normalized.mobile || normalized.contact || normalized.phone_number || null,
    course: normalized.course || normalized.program || normalized.subject || normalized.interest || null,
    status: normalizeStatus(status)
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normalizeStatus(raw) {
  const s = String(raw).toLowerCase().trim();
  if (s.includes('hot')) return 'hot';
  if (s.includes('warm')) return 'warm';
  if (s.includes('cold') || s.includes('normal') || s.includes('cool')) return 'normal';
  return 'normal';
}

function extractName(line, prevLine) {
  // Remove email and phone
  let clean = line
    .replace(/[\w.-]+@[\w.-]+\.\w{2,}/g, '')
    .replace(/(\+?\d[\d\s\-().]{8,15}\d)/g, '')
    .trim();
  if (clean.length > 2 && /^[A-Za-z\s]+$/.test(clean.split(' ').slice(0, 3).join(' '))) {
    return clean.split(' ').slice(0, 3).join(' ').trim();
  }
  if (prevLine && /^[A-Za-z\s]+$/.test(prevLine.trim()) && prevLine.length < 60) {
    return prevLine.trim();
  }
  return clean || 'Unknown';
}

function extractCourse(line, nextLine) {
  const keywords = ['btech', 'mba', 'bca', 'mca', 'bsc', 'msc', 'engineering', 'management', 'medical', 'design', 'data science', 'python', 'java'];
  const combined = (line + ' ' + (nextLine || '')).toLowerCase();
  for (const kw of keywords) {
    if (combined.includes(kw)) return kw.toUpperCase();
  }
  return null;
}

function extractStatus(text) {
  return normalizeStatus(text);
}

function parseTableText(lines) {
  // Try tab-separated or fixed-width columns
  const leads = [];
  let headers = null;

  for (const line of lines) {
    const cells = line.split(/\t|,|\|/).map(c => c.trim());
    if (!headers) {
      headers = cells.map(c => c.toLowerCase().replace(/\s+/g, '_'));
      continue;
    }
    if (cells.length >= 2) {
      const row = {};
      headers.forEach((h, i) => { row[h] = cells[i] || ''; });
      leads.push(mapRowToLead(row));
    }
  }

  return leads.filter(l => l.name && l.name !== 'Unknown');
}

module.exports = { parseFile };
