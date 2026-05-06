const pool = require('./db');
const { sendReminderEmail } = require('./emailService');

async function checkAndSendReminders() {
  try {
    // Find notes with reminders due today (within next 24 hours) that haven't been sent
    const result = await pool.query(`
      SELECT 
        n.id AS note_id,
        n.note,
        n.reminder_date,
        l.name AS student_name,
        u.name AS user_name,
        u.email AS user_email
      FROM notes n
      JOIN leads l ON n.lead_id = l.id
      JOIN users u ON n.user_id = u.id
      WHERE 
        n.reminder_date IS NOT NULL
        AND n.reminder_date <= NOW() + INTERVAL '1 hour'
        AND n.reminder_date >= NOW() - INTERVAL '1 hour'
        AND n.reminder_sent = false
    `);

    console.log(`Found ${result.rows.length} reminders to send`);

    for (const row of result.rows) {
      try {
        await sendReminderEmail({
          to: row.user_email,
          name: row.user_name,
          studentName: row.student_name,
          note: row.note,
          reminderDate: row.reminder_date
        });

        // Mark as sent
        await pool.query('UPDATE notes SET reminder_sent=true WHERE id=$1', [row.note_id]);
      } catch (err) {
        console.error(`Failed to send reminder for note ${row.note_id}:`, err.message);
      }
    }
  } catch (err) {
    console.error('Scheduler error:', err);
  }
}

module.exports = { checkAndSendReminders };
