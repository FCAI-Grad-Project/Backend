import { env } from "../config/env";
import { StatusCodes } from "http-status-codes";
import nodemailer from "nodemailer";
import { AppError } from "../errors/app.error";

export const mail = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: env.mail.user,
    pass: env.mail.pass,
  },
});

interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

export const sendEmail = async ({
  to,
  subject,
  html,
  text,
}: SendEmailOptions) => {
  mail
    .sendMail({
      from: `"${env.mail.from}" <${env.mail.user}>`,
      to,
      subject,
      html,
      text: text ?? html?.replace(/<[^>]*>/g, ""), // strip HTML as fallback plaintext
    })
    .then((info) => info)
    .catch((err) => {
      throw new AppError(
        `couldn't sent email an error occurred: ${err.message}`,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    });
};
