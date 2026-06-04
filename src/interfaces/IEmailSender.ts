export interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

export type IEmailSender = (opts: SendEmailOptions) => Promise<void>;
