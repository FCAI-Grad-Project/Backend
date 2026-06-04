import type { User, AccountStatus } from "@prisma/client";

export type UserWithPassword = User & { hashed_password: string | null };

export type SessionRecord = {
  id: string;
  user_id: string;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
};

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<User | null>;
  findUserById(id: string): Promise<User | null>;
  createUser(data: {
    email: string;
    hashed_password?: string;
    google_id?: string;
  }): Promise<User>;

  updatePassword(user_id: string, hashed_password: string): Promise<void>;
  updateStatus(user_id: string, status: AccountStatus): Promise<void>;

  // Sessions
  createSession(user_id: string, expires_at: Date): Promise<SessionRecord>;
  findSession(token: string): Promise<SessionRecord | null>;
  deleteSession(token: string): Promise<void>;
  deleteExpiredSessions(user_id: string): Promise<void>;
  updateSessionUsed(token: string): Promise<void>;

  // Email verification tokens
  createVerificationToken(
    user_id: string,
    token: string,
    expires_at: Date,
  ): Promise<void>;

  findVerificationToken(
    token: string,
  ): Promise<{ user_id: string; expires_at: Date } | null>;

  deleteVerificationToken(token: string): Promise<void>;

  // Password reset tokens
  createResetToken(
    user_id: string,
    token: string,
    expires_at: Date,
  ): Promise<void>;

  findResetToken(
    token: string,
  ): Promise<{ user_id: string; expires_at: Date } | null>;

  deleteResetToken(token: string): Promise<void>;

  // Google OAuth
  findUserByGoogleId(google_id: string): Promise<User | null>;
  linkGoogleAccount(user_id: string, google_id: string): Promise<User>;
  createGoogleUser(data: {
    email: string;
    google_id: string;
    name?: string;
  }): Promise<User>;
}
