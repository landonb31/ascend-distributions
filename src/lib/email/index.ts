import { sendEmail } from "./transport";
import { getAuthRedirectBaseUrl } from "@/lib/auth-url";
import { formatVerificationCode } from "@/lib/verification-code";

const APP_URL = getAuthRedirectBaseUrl();

export async function sendWelcomeEmail(to: string, name: string) {
  return sendEmail({
    to,
    subject: "Welcome to ASCEND",
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 28px; margin-bottom: 16px;">Welcome, ${name}</h1>
      <p style="color: #a1a1aa; font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
        ASCEND is your business command center from ASCEND Systems LLC.
        Everything you operate. One place to manage it.
      </p>
      <a href="${APP_URL}/dashboard" style="display: inline-block; background: #0284c7; color: #fff; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600;">
        Open Command Center
      </a>
    `),
  });
}

export async function sendVerificationCodeEmail(to: string, code: string) {
  const displayCode = formatVerificationCode(code);
  return sendEmail({
    to,
    subject: "Your verification code — ASCEND",
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 28px; margin-bottom: 16px;">Verify your email</h1>
      <p style="color: #a1a1aa; font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
        Enter this 6-digit code on the verification page to activate your ASCEND account:
      </p>
      <div style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 12px; padding: 24px; text-align: center; margin-bottom: 24px;">
        <span style="font-size: 36px; font-weight: 700; letter-spacing: 10px; color: #fff; font-family: monospace;">${displayCode}</span>
      </div>
      <p style="color: #71717a; font-size: 14px; margin-top: 24px;">
        This code expires in 1 hour. If you didn't create an account, you can safely ignore this email.
      </p>
    `),
  });
}

/** @deprecated Use sendVerificationCodeEmail for signup verification. */
export async function sendVerificationEmail(to: string, verifyTarget: string) {
  const verifyUrl = verifyTarget.startsWith("http")
    ? verifyTarget
    : `${APP_URL}/verify?token=${verifyTarget}`;
  return sendEmail({
    to,
    subject: "Verify your email — ASCEND",
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 28px; margin-bottom: 16px;">Verify your email</h1>
      <p style="color: #a1a1aa; font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
        Click the button below to verify your email address and activate your account.
      </p>
      <a href="${verifyUrl}" style="display: inline-block; background: #0284c7; color: #fff; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600;">
        Verify Email
      </a>
    `),
  });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  return sendEmail({
    to,
    subject: "Reset your password — ASCEND",
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 28px; margin-bottom: 16px;">Reset your password</h1>
      <p style="color: #a1a1aa; font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
        We received a request to reset your password. Click the button below to choose a new one.
      </p>
      <a href="${resetUrl}" style="display: inline-block; background: #0284c7; color: #fff; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600;">
        Reset Password
      </a>
      <p style="color: #71717a; font-size: 14px; margin-top: 24px;">
        This link expires in 1 hour. If you didn't request a reset, ignore this email.
      </p>
    `),
  });
}

export async function sendTeamInvitationEmail(input: {
  to: string;
  organizationName: string;
  inviterName: string;
  role: string;
  acceptUrl: string;
  expiresAt: string;
}) {
  const expiresLabel = new Date(input.expiresAt).toLocaleString();
  return sendEmail({
    to: input.to,
    subject: `You're invited to ${input.organizationName} on ASCEND`,
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 28px; margin-bottom: 16px;">Team invitation</h1>
      <p style="color: #a1a1aa; font-size: 16px; line-height: 1.6; margin-bottom: 16px;">
        ${input.inviterName} invited you to join <strong style="color:#fff;">${input.organizationName}</strong>
        as <strong style="color:#fff;">${input.role}</strong>.
      </p>
      <a href="${input.acceptUrl}" style="display: inline-block; background: #0284c7; color: #fff; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600;">
        Accept invitation
      </a>
      <p style="color: #71717a; font-size: 14px; margin-top: 24px;">
        This link expires on ${expiresLabel}. If you do not have an ASCEND account yet, you can create one with this email address first.
      </p>
    `),
  });
}

export async function sendContactEmail(
  name: string,
  email: string,
  subject: string,
  message: string
) {
  return sendEmail({
    to: process.env.CONTACT_EMAIL || "support@ascenddistributions.com",
    subject: `ASCEND contact: ${subject}`,
    html: emailLayout(`
      <h1 style="color: #fff; font-size: 24px; margin-bottom: 16px;">New contact message</h1>
      <p style="color: #a1a1aa; font-size: 14px;"><strong style="color:#fff;">From:</strong> ${name} (${email})</p>
      <p style="color: #a1a1aa; font-size: 14px;"><strong style="color:#fff;">Subject:</strong> ${subject}</p>
      <div style="background: rgba(255,255,255,0.05); border-radius: 8px; padding: 16px; margin-top: 16px;">
        <p style="color: #d4d4d8; font-size: 15px; line-height: 1.6; margin: 0; white-space: pre-wrap;">${message}</p>
      </div>
    `),
  });
}

function emailLayout(content: string): string {
  return `
    <!DOCTYPE html>
    <html>
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin: 0; padding: 0; background-color: #09090b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <div style="text-align: center; margin-bottom: 32px;">
            <span style="font-size: 24px; font-weight: 700; color: #fff;">ASCEND</span>
            <p style="color: #71717a; font-size: 12px; margin-top: 4px;">by ASCEND Systems LLC</p>
          </div>
          <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; padding: 32px;">
            ${content}
          </div>
          <p style="color: #52525b; font-size: 12px; text-align: center; margin-top: 32px;">
            &copy; ${new Date().getFullYear()} ASCEND Systems LLC. All rights reserved.
          </p>
        </div>
      </body>
    </html>
  `;
}
