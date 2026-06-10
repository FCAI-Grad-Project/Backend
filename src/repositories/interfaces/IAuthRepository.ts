import type { User } from "@prisma/client";
import type { AccountStatus } from "../../models/enums";

export type SessionWithUser = {
  id: string;
  user_id: string;
  refresh_token: string;
  expires_at: Date;
  used_at: Date | null;
  user: User;
};

export type TokenRecord = {
  id: string;
  user_id: string;
  expires_at: Date;
  used_at: Date | null;
};

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<User | null>;
  findUserById(id: string): Promise<User | null>;
  createUser(data: {
    email: string;
    hashed_password?: string;
    account_status: AccountStatus;
  }): Promise<User>;
  createUserWithOAuth(data: {
    email: string;
    account_status: AccountStatus;
    provider: string;
    provider_user_id: string;
  }): Promise<User>;
  updatePassword(user_id: string, hashed_password: string): Promise<any>;
  updateStatus(user_id: string, status: AccountStatus): Promise<any>;

  // Sessions
  createSession(user_id: string, refresh_token: string, expires_at: Date): Promise<any>;
  findSessionWithUser(refresh_token: string): Promise<SessionWithUser | null>;
  markSessionUsed(session_id: string): Promise<{ count: number }>;
  deleteSessionsByToken(refresh_token: string): Promise<any>;
  deleteSessionsByUser(user_id: string): Promise<any>;

  // Tokens
  createToken(user_id: string, token: string, type: string, expires_at: Date): Promise<any>;
  findRecentToken(user_id: string, type: string, cooldown_since: Date): Promise<{ id: string } | null>;
  findToken(token: string, type: string): Promise<TokenRecord | null>;
  deleteTokensByType(user_id: string, type: string): Promise<any>;
  markTokenUsed(id: string): Promise<any>;
  resetPassword(token_id: string, user_id: string, hashed_password: string): Promise<void>;
  verifyEmail(token_id: string, user_id: string): Promise<void>;
  changePassword(user_id: string, hashed_password: string): Promise<void>;

  // OAuth
  findOAuthAccount(provider: string, provider_user_id: string): Promise<{ user: User } | null>;
  linkOAuthAccount(user_id: string, provider: string, provider_user_id: string): Promise<any>;
}
