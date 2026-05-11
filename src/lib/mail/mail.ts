import { MailtrapClient } from "mailtrap";
import { env } from "../../config/env";
import { AppError } from "../../errors/app.error";

const client = new MailtrapClient({
  token: env.mail.api_key,
  sandbox: env.mail.is_sandbox,
  testInboxId: env.mail.inbox_id,
});

export type SendEmailParams = {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  fromName?: string;
  fromEmail?: string;
};

export async function sendEmail({
  to,
  subject,
  text,
  html,
  fromName = "FiteBite",
  fromEmail = env.mail.is_sandbox
    ? "sandbox@example.com"
    : `no-reply@${env.mail.from}`,
}: SendEmailParams) {
  try {
    const response = await client.send({
      from: {
        name: fromName,
        email: fromEmail,
      },
      to: [{ email: to }],
      subject,
      text,
      html,
    });

    return response;
  } catch (error) {
    throw new AppError(`Mail: Failed to send email: ${error}`);
  }
}
