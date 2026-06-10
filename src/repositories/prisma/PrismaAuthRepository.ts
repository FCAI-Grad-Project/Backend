import type { PrismaClient, AccountStatus } from "@prisma/client";
import type { IAuthRepository } from "../interfaces/IAuthRepository";

export class PrismaAuthRepository implements IAuthRepository {
  constructor(private db: PrismaClient) {}

  findUserByEmail(email: string) {
    return this.db.user.findUnique({ where: { email } });
  }

  findUserById(id: string) {
    return this.db.user.findUnique({ where: { id } });
  }

  createUser(data: {
    email: string;
    hashed_password?: string;
    account_status: AccountStatus;
  }) {
    return this.db.user.create({ data });
  }

  createUserWithOAuth(data: {
    email: string;
    account_status: AccountStatus;
    provider: string;
    provider_user_id: string;
  }) {
    return this.db.user.create({
      data: {
        email: data.email,
        account_status: data.account_status,
        oauth_accounts: {
          create: {
            provider: data.provider,
            provider_user_id: data.provider_user_id,
          },
        },
      },
    });
  }

  updatePassword(user_id: string, hashed_password: string) {
    return this.db.user.update({
      where: { id: user_id },
      data: { hashed_password },
    });
  }

  updateStatus(user_id: string, status: AccountStatus) {
    return this.db.user.update({
      where: { id: user_id },
      data: { account_status: status },
    });
  }

  // Sessions
  createSession(user_id: string, refresh_token: string, expires_at: Date) {
    return this.db.session.create({
      data: { user_id, refresh_token, expires_at },
    });
  }

  findSessionWithUser(refresh_token: string) {
    return this.db.session.findFirst({
      where: { refresh_token },
      include: { user: true },
    });
  }

  markSessionUsed(session_id: string) {
    return this.db.session.updateMany({
      where: { id: session_id, used_at: null },
      data: { used_at: new Date() },
    });
  }

  deleteSessionsByToken(refresh_token: string) {
    return this.db.session.deleteMany({ where: { refresh_token } });
  }

  deleteSessionsByUser(user_id: string) {
    return this.db.session.deleteMany({ where: { user_id } });
  }

  // Tokens
  createToken(user_id: string, token: string, type: string, expires_at: Date) {
    return this.db.token.create({
      data: { user_id, token, type: type as any, expires_at },
    });
  }

  findRecentToken(user_id: string, type: string, cooldown_since: Date) {
    return this.db.token.findFirst({
      where: {
        user_id,
        type: type as any,
        expires_at: { gt: new Date() },
        created_at: { gt: cooldown_since },
      },
    });
  }

  findToken(token: string, type: string) {
    return this.db.token.findFirst({ where: { token, type: type as any } });
  }

  deleteTokensByType(user_id: string, type: string) {
    return this.db.token.deleteMany({ where: { user_id, type: type as any } });
  }

  markTokenUsed(id: string) {
    return this.db.token.update({
      where: { id },
      data: { used_at: new Date() },
    });
  }

  async resetPassword(
    token_id: string,
    user_id: string,
    hashed_password: string,
  ) {
    await this.db.$transaction([
      this.db.token.update({
        where: { id: token_id },
        data: { used_at: new Date() },
      }),
      this.db.user.update({
        where: { id: user_id },
        data: { hashed_password },
      }),
      this.db.session.deleteMany({ where: { user_id } }),
    ]);
  }

  async verifyEmail(token_id: string, user_id: string) {
    await this.db.$transaction([
      this.db.token.update({
        where: { id: token_id },
        data: { used_at: new Date() },
      }),
      this.db.user.update({
        where: { id: user_id },
        data: { account_status: "ACTIVE" as AccountStatus },
      }),
    ]);
  }

  async changePassword(user_id: string, hashed_password: string) {
    await this.db.$transaction([
      this.db.user.update({
        where: { id: user_id },
        data: { hashed_password },
      }),
      this.db.session.deleteMany({ where: { user_id } }),
    ]);
  }

  // OAuth
  findOAuthAccount(provider: string, provider_user_id: string) {
    return this.db.oAuthAccount.findUnique({
      where: { provider_provider_user_id: { provider, provider_user_id } },
      include: { user: true },
    });
  }

  linkOAuthAccount(
    user_id: string,
    provider: string,
    provider_user_id: string,
  ) {
    return this.db.oAuthAccount.create({
      data: { user_id, provider, provider_user_id },
    });
  }
}
