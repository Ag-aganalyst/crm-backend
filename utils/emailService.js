const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransporter({
      host: process.env.EMAIL_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.EMAIL_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });
  }
  return transporter;
}

// ─── Send reminder email to sales person ─────────────────────────────────────
async function sendReminderEmail({ to, name, studentName, note, reminderDate }) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.log('Email not configured. Skipping reminder email.');
    return;
  }

  const dateStr = new Date(reminderDate).toLocaleDateString('en-IN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; background: #f4f7fb; margin: 0; padding: 20px; }
        .card { background: white; border-radius: 12px; max-width: 560px; margin: auto; padding: 32px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
        .badge { display: inline-block; background: #e8f4fd; color: #1a73e8; padding: 4px 12px; border-radius: 20px; font-size: 13px; font-weight: 600; margin-bottom: 20px; }
        h2 { color: #1a1a2e; margin: 0 0 8px; font-size: 22px; }
        .student { background: #fff8e7; border-left: 4px solid #f5a623; border-radius: 6px; padding: 14px 16px; margin: 20px 0; }
        .student h3 { margin: 0 0 6px; color: #333; font-size: 16px; }
        .note-box { background: #f8f9fa; border-radius: 8px; padding: 14px; margin: 16px 0; color: #555; font-style: italic; line-height: 1.6; }
        .date-badge { background: #ff5722; color: white; border-radius: 8px; padding: 10px 16px; display: inline-block; font-weight: 700; font-size: 15px; margin-top: 12px; }
        .footer { color: #999; font-size: 12px; margin-top: 28px; border-top: 1px solid #eee; padding-top: 16px; }
      </style>
    </head>
    <body>
      <div class="card">
        <span class="badge">🔔 Follow-up Reminder</span>
        <h2>Hi ${name},</h2>
        <p style="color:#666;">You have a scheduled follow-up due today!</p>
        
        <div class="student">
          <h3>📚 Student: ${studentName}</h3>
        </div>
        
        <p style="color:#555; font-weight:600;">Your note:</p>
        <div class="note-box">"${note}"</div>
        
        <div class="date-badge">📅 Reminder Date: ${dateStr}</div>
        
        <div class="footer">
          This is an automated reminder from your CRM Dashboard.<br/>
          Please log in to update the follow-up status.
        </div>
      </div>
    </body>
    </html>
  `;

  await getTransporter().sendMail({
    from: `"CRM Dashboard" <${process.env.EMAIL_USER}>`,
    to,
    subject: `🔔 Follow-up Reminder: ${studentName}`,
    html
  });

  console.log(`✅ Reminder email sent to ${to} for student ${studentName}`);
}

// ─── Send welcome email to new team member ────────────────────────────────────
async function sendWelcomeEmail({ to, name, password }) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;

  await getTransporter().sendMail({
    from: `"CRM Dashboard" <${process.env.EMAIL_USER}>`,
    to,
    subject: 'Welcome to CRM Dashboard - Your Login Credentials',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;background:#f9f9f9;border-radius:10px;">
        <h2 style="color:#1a73e8;">Welcome, ${name}! 🎉</h2>
        <p>Your CRM Dashboard account has been created. Here are your login details:</p>
        <div style="background:white;padding:16px;border-radius:8px;margin:16px 0;">
          <p><strong>Email:</strong> ${to}</p>
          <p><strong>Password:</strong> ${password}</p>
        </div>
        <p style="color:#e74c3c;font-size:13px;">⚠️ Please change your password after first login.</p>
        <p>Login at: <a href="${process.env.FRONTEND_URL}">${process.env.FRONTEND_URL}</a></p>
      </div>
    `
  });
}

module.exports = { sendReminderEmail, sendWelcomeEmail };
