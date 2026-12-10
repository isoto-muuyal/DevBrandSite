import type { ContactQuestion } from "@shared/comments";

const MAILERSEND_API_URL = "https://api.mailersend.com/v1/email";

function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendContactMessageWithMailerSend(data: ContactQuestion): Promise<void> {
  const apiKey = getRequiredEnv("MAILERSEND_API_KEY");
  const fromEmail = getRequiredEnv("FROM_EMAIL");
  const toEmail = getRequiredEnv("TO_EMAIL");
  const fromName = process.env.FROM_NAME?.trim() || "Website Contact";
  const sender = data.email || "Anonymous";
  const visibility = data.isPublic ? "Published as a visitor comment" : "Private (not published)";

  const payload = {
    from: {
      email: fromEmail,
      name: fromName,
    },
    to: [{ email: toEmail }],
    ...(data.email ? { reply_to: { email: data.email } } : {}),
    subject: `[Website question] from ${sender}`,
    text: [
      "New question from the website:",
      "",
      `From: ${sender}`,
      `Visibility: ${visibility}`,
      "",
      data.message,
    ].join("\n"),
    html: `
      <h2>New question from the website</h2>
      <p><strong>From:</strong> ${escapeHtml(sender)}</p>
      <p><strong>Visibility:</strong> ${escapeHtml(visibility)}</p>
      <p>${escapeHtml(data.message).replace(/\n/g, "<br>")}</p>
    `,
  };

  const response = await fetch(MAILERSEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`MailerSend request failed (${response.status}): ${body}`);
  }
}
