import { AccountStatus, Role } from "../../models/enums";
import { AuditAction } from "@prisma/client";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../errors/app.error";
import type {
  IAdminRepository,
  UserFilter,
  MealFilter,
  MealReportFilter,
  AIInteractionFilter,
  NameSearchFilter,
  AuditLogFilter,
} from "../../repositories/interfaces/IAdminRepository";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import type { INotificationService } from "../../interfaces/INotificationService";
import type { IStorageService } from "../../interfaces/IStorageService";
import { MEAL_BUCKET } from "../../lib/s3";
import { buildMeta } from "../../utils/paginate";
import logger from "../../utils/logger";

type Actor = { admin_id: string; ip?: string };
type BroadcastTarget = "ALL" | "ACTIVE" | "SUSPENDED" | "SPECIFIC";

export class AdminService {
  constructor(
    private repo: IAdminRepository,
    private sendEmail: IEmailSender,
    private notifications: INotificationService,
    private incrementTokenVersion: (user_id: string) => Promise<void>,
    private storage: IStorageService,
  ) {}

  // --- Audit helpers --------------------------------------------------------

  /** Writes an audit entry. Never throws — logging must not break the action. */
  private async record(
    actor: Actor,
    action: AuditAction,
    resource_type: string,
    resource_id?: string,
    resource_label?: string,
  ) {
    try {
      await this.repo.createAuditLog({
        admin_id: actor.admin_id,
        action,
        resource_type,
        resource_id,
        resource_label,
        ip: actor.ip,
      });
    } catch (err) {
      logger.error(`Failed to write audit log (${action}): ${err}`);
    }
  }

  private targetLabel(target: BroadcastTarget): string {
    switch (target) {
      case "ALL":
        return "All Users";
      case "ACTIVE":
        return "Active Users";
      case "SUSPENDED":
        return "Suspended Users";
      case "SPECIFIC":
        return "Specific Users";
    }
  }

  // --- Users ----------------------------------------------------------------

  async get_users(
    page = 1,
    limit = 10,
    search?: string,
    role?: string,
    status?: string,
  ) {
    const skip = (page - 1) * limit;
    const filter: UserFilter = {
      search,
      ...(role && { role: role as Role }),
      ...(status && { status: status as AccountStatus }),
    };
    const [users, total] = await Promise.all([
      this.repo.findUsers(filter, skip, limit),
      this.repo.countUsers(filter),
    ]);
    return {
      users,
      meta: buildMeta(page, limit, total),
    };
  }

  async get_user_by_id(user_id: string) {
    const user = await this.repo.findUserById(user_id);
    if (!user) throw new NotFoundError(`User ${user_id} not found`);
    return user;
  }

  async create_user(
    input: { email: string; name: string; role: Role; password: string },
    actor: Actor,
  ) {
    const existing = await this.repo.findUserByEmail(input.email);
    if (existing)
      throw new ConflictError(`Email ${input.email} is already in use`);
    const hashed_password = await Bun.password.hash(input.password);
    // Admin-created accounts are active immediately (no email verification).
    // Profile details (name, etc.) are completed during onboarding.
    const user = await this.repo.createUser({
      email: input.email,
      hashed_password,
      role: input.role,
      account_status: AccountStatus.ACTIVE,
    });
    await this.record(actor, AuditAction.USER_CREATED, "User", user.id, input.email);
    return user;
  }

  async update_user_status(
    user_id: string,
    status: AccountStatus,
    actor: Actor,
  ) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const result = await this.repo.updateUserStatus(user_id, status);
    if (status === AccountStatus.SUSPENDED)
      await this.incrementTokenVersion(user_id);
    if (status === AccountStatus.SUSPENDED)
      await this.record(actor, AuditAction.USER_SUSPENDED, "User", user_id, exists.email);
    else if (status === AccountStatus.ACTIVE)
      await this.record(actor, AuditAction.USER_UNSUSPENDED, "User", user_id, exists.email);
    return result;
  }

  async update_user_role(user_id: string, role: Role, actor: Actor) {
    if (actor.admin_id === user_id)
      throw new BadRequestError("Cannot change your own role");
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const result = await this.repo.updateUserRole(user_id, role);
    await this.incrementTokenVersion(user_id);
    await this.record(actor, AuditAction.USER_ROLE_CHANGED, "User", user_id, exists.email);
    return result;
  }

  async delete_user(user_id: string, actor: Actor) {
    if (actor.admin_id === user_id)
      throw new BadRequestError(
        "Cannot delete your own account via admin endpoint",
      );
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    await this.repo.deleteUser(user_id);
    await this.record(actor, AuditAction.USER_DELETED, "User", user_id, exists.email);
  }

  // --- Meals ----------------------------------------------------------------

  /**
   * Projects an admin meal-list row into the shape the dashboard consumes.
   * `status` collapses visibility + latest public-request into the frontend's
   * 3-state enum (PENDING / APPROVED / REJECTED).
   */
  private mapMeal(m: any) {
    const is_public = m.visibility?.is_public ?? false;
    const is_approved = m.visibility?.is_approved ?? false;
    const latest_request_status = m.publicRequests?.[0]?.status;
    const status =
      is_public && is_approved
        ? "APPROVED"
        : !is_public && latest_request_status === "REJECTED"
          ? "REJECTED"
          : "PENDING";
    return {
      id: m.id,
      name: m.name,
      type: m.type,
      status,
      created_by: m.created_by ?? null,
      created_at: m.created_at,
      calories: m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9,
      ingredients_count: m._count?.ingredients ?? 0,
      is_public,
      is_approved,
    };
  }

  async get_all_meals(
    page = 1,
    limit = 10,
    search?: string,
    type?: string,
    is_approved?: boolean,
    is_public?: boolean,
    is_public_requested?: boolean,
  ) {
    const skip = (page - 1) * limit;
    const filter: MealFilter = {
      search,
      type,
      is_approved,
      is_public,
      ...(is_public_requested !== undefined && {
        public_request: is_public_requested ? "has_pending" : "no_pending",
      }),
    };
    const [meals, total] = await Promise.all([
      this.repo.findMeals(filter, skip, limit),
      this.repo.countMeals(filter),
    ]);
    return {
      meals: meals.map((m) => this.mapMeal(m)),
      meta: buildMeta(page, limit, total),
    };
  }

  async get_pending_meals(page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const filter: MealFilter = { public_request: "pending_admin" };
    const [meals, total] = await Promise.all([
      this.repo.findMeals(filter, skip, limit),
      this.repo.countMeals(filter),
    ]);
    return {
      meals: meals.map((m) => this.mapMeal(m)),
      meta: buildMeta(page, limit, total),
    };
  }

  async get_meal_by_id(meal_id: string) {
    const meal = await this.repo.findMealDetail(meal_id);
    if (!meal) throw new NotFoundError(`Meal ${meal_id} not found`);
    return meal;
  }

  async approve_meal(
    meal_id: string,
    is_public: boolean,
    is_approved: boolean,
    actor: Actor,
    rejection_reason?: string,
  ) {
    const meal = await this.repo.findMealById(meal_id);
    if (!meal) throw new NotFoundError(`Meal ${meal_id} not found`);

    const pendingRequest = await this.repo.findPendingPublicRequest(meal_id);
    const visibility = await this.repo.approveMeal({
      meal_id,
      is_public,
      is_approved,
      admin_id: actor.admin_id,
      rejection_reason,
      pending_request_id: pendingRequest?.id,
    });

    await this.record(
      actor,
      is_public ? AuditAction.MEAL_APPROVED : AuditAction.MEAL_REJECTED,
      "Meal",
      meal_id,
      meal.name,
    );

    return {
      id: meal_id,
      name: meal.name,
      visibility,
      updated_at: visibility.updated_at,
    };
  }

  /** Rejects a meal's public request (reuses the approve path with is_public=false). */
  async reject_meal(meal_id: string, actor: Actor, rejection_reason?: string) {
    return this.approve_meal(meal_id, false, false, actor, rejection_reason);
  }

  async delete_meal(meal_id: string, actor: Actor) {
    const meal = await this.repo.findMealForDelete(meal_id);
    if (!meal) throw new NotFoundError(`Meal ${meal_id} not found`);
    if (meal.image_key) await this.storage.delete(meal.image_key, MEAL_BUCKET);
    await this.repo.deleteMeal(meal_id);
    await this.record(actor, AuditAction.MEAL_DELETED, "Meal", meal_id, meal.name);
  }

  // --- Reports -------------------------------------------------------------

  async get_meal_reports(page = 1, limit = 10, meal_id?: string) {
    const skip = (page - 1) * limit;
    const filter: MealReportFilter = { meal_id };
    const [reports, total] = await Promise.all([
      this.repo.findMealReports(filter, skip, limit),
      this.repo.countMealReports(filter),
    ]);
    return {
      reports,
      meta: buildMeta(page, limit, total),
    };
  }

  async dismiss_report(user_id: string, meal_id: string, actor: Actor) {
    const report = await this.repo.findReport(user_id, meal_id);
    if (!report) throw new NotFoundError("Report not found");
    await this.repo.deleteReport(user_id, meal_id);
    await this.record(actor, AuditAction.REPORT_DISMISSED, "Report", meal_id);
  }

  async resolve_report(user_id: string, meal_id: string, actor: Actor) {
    const report = await this.repo.findReport(user_id, meal_id);
    if (!report) throw new NotFoundError("Report not found");
    await this.repo.resolveReport(user_id, meal_id, actor.admin_id);
    await this.record(actor, AuditAction.REPORT_RESOLVED, "Report", meal_id);
  }

  // --- Sessions -------------------------------------------------------------

  async get_user_sessions(user_id: string) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    return this.repo.findUserSessions(user_id);
  }

  async revoke_user_sessions(user_id: string) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const { count } = await this.repo.deleteUserSessions(user_id);
    await this.incrementTokenVersion(user_id);
    return { revoked: count };
  }

  // --- Ingredient types -----------------------------------------------------

  async get_ingredient_types(page = 1, limit = 10, search?: string) {
    const skip = (page - 1) * limit;
    const filter: NameSearchFilter = { search };
    const [types, total] = await Promise.all([
      this.repo.findIngredientTypes(filter, skip, limit),
      this.repo.countIngredientTypes(filter),
    ]);
    return {
      types,
      meta: buildMeta(page, limit, total),
    };
  }

  async create_ingredient_type(name: string, description?: string) {
    return this.repo.createIngredientType(name, description);
  }

  async update_ingredient_type(
    id: string,
    name?: string,
    description?: string,
  ) {
    const type = await this.repo.findIngredientTypeById(id);
    if (!type) throw new NotFoundError(`Ingredient type ${id} not found`);
    return this.repo.updateIngredientType(id, name, description);
  }

  async delete_ingredient_type(id: string) {
    const type = await this.repo.findIngredientTypeById(id);
    if (!type) throw new NotFoundError(`Ingredient type ${id} not found`);
    if (type._count.ingredients > 0)
      throw new ConflictError(
        `Cannot delete: ${type._count.ingredients} ingredient(s) still use this type`,
      );
    await this.repo.deleteIngredientType(id);
  }

  // --- Allergies ------------------------------------------------------------

  async get_allergies(page = 1, limit = 10, search?: string) {
    const skip = (page - 1) * limit;
    const filter: NameSearchFilter = { search };
    const [allergies, total] = await Promise.all([
      this.repo.findAllergies(filter, skip, limit),
      this.repo.countAllergies(filter),
    ]);
    return {
      allergies,
      meta: buildMeta(page, limit, total),
    };
  }

  async create_allergy(name: string, description?: string) {
    return this.repo.createAllergy(name, description);
  }

  async update_allergy(id: string, name?: string, description?: string) {
    const allergy = await this.repo.findAllergyById(id);
    if (!allergy) throw new NotFoundError(`Allergy ${id} not found`);
    return this.repo.updateAllergy(id, name, description);
  }

  async delete_allergy(id: string) {
    const allergy = await this.repo.findAllergyById(id);
    if (!allergy) throw new NotFoundError(`Allergy ${id} not found`);
    await this.repo.deleteAllergy(id);
  }

  // --- AI Interactions -----------------------------------------------------

  async get_ai_interactions(page = 1, limit = 10, user_id?: string) {
    const skip = (page - 1) * limit;
    const filter: AIInteractionFilter = { user_id };
    const [interactions, total] = await Promise.all([
      this.repo.findAIInteractions(filter, skip, limit),
      this.repo.countAIInteractions(filter),
    ]);
    return {
      interactions,
      meta: buildMeta(page, limit, total),
    };
  }

  // --- Analytics ------------------------------------------------------------

  async get_user_growth(
    granularity: "daily" | "weekly" | "monthly",
    days: number,
  ) {
    const since = new Date(Date.now() - days * 86400_000);
    const trunc =
      granularity === "daily"
        ? "day"
        : granularity === "weekly"
          ? "week"
          : "month";
    const rows = await this.repo.getUserGrowth(since, trunc);
    let cumulative = 0;
    const buckets = rows.map((r) => {
      const n = Number(r.count);
      cumulative += n;
      return { date: r.date.toISOString(), count: n, cumulative };
    });
    return { granularity, days, buckets };
  }

  async get_meal_distribution() {
    const groups = await this.repo.getMealTypeDistribution();
    const total = groups.reduce((sum, g) => sum + g._count.type, 0);
    return {
      total,
      distribution: groups.map((g) => ({
        type: g.type,
        count: g._count.type,
        percentage:
          total > 0 ? Math.round((g._count.type / total) * 10000) / 100 : 0,
      })),
    };
  }

  async get_daily_active(days: number) {
    const since = new Date(Date.now() - days * 86400_000);
    const rows = await this.repo.getDailyActive(since);
    return {
      buckets: rows.map((r) => ({
        date: r.date.toISOString(),
        count: Number(r.count),
      })),
    };
  }

  async get_public_meals(days: number) {
    const since = new Date(Date.now() - days * 86400_000);
    const rows = await this.repo.getPublicMealsCreated(since);
    return {
      buckets: rows.map((r) => ({
        date: r.date.toISOString(),
        count: Number(r.count),
      })),
    };
  }

  async get_top_reported_meals(limit: number) {
    return this.repo.getTopReportedMeals(limit);
  }

  async get_recent_activity(limit: number) {
    const rows = await this.repo.findAuditLogs({}, 0, limit);
    return rows.map((r) => ({
      text: this.auditText(r.action, r.resource_label),
      created_at: r.created_at,
      type: r.action,
    }));
  }

  // --- Audit log ------------------------------------------------------------

  /** Builds a human-readable sentence for an audit/activity entry. */
  private auditText(action: AuditAction, label?: string | null): string {
    const phrase = action.toLowerCase().replace(/_/g, " ");
    return label ? `${phrase}: ${label}` : phrase;
  }

  async get_audit_logs(
    page = 1,
    limit = 10,
    action?: AuditAction,
    search?: string,
  ) {
    const skip = (page - 1) * limit;
    const filter: AuditLogFilter = { action, search };
    const [rows, total] = await Promise.all([
      this.repo.findAuditLogs(filter, skip, limit),
      this.repo.countAuditLogs(filter),
    ]);
    const entries = rows.map((r) => ({
      id: r.id,
      admin: {
        name: r.admin?.profile?.name ?? null,
        email: r.admin?.email ?? null,
      },
      action: r.action,
      resource_type: r.resource_type,
      resource_label: r.resource_label,
      ip: r.ip,
      created_at: r.created_at,
    }));
    return { entries, meta: buildMeta(page, limit, total) };
  }

  // --- Email history --------------------------------------------------------

  async get_email_history(page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const [emails, total] = await Promise.all([
      this.repo.findEmailHistory(skip, limit),
      this.repo.countEmailHistory(),
    ]);
    return { emails, meta: buildMeta(page, limit, total) };
  }

  // --- Per-user -------------------------------------------------------------

  async get_user_stats(user_id: string) {
    const user = await this.repo.findUserCreatedAt(user_id);
    if (!user) throw new NotFoundError(`User ${user_id} not found`);
    const counts = await this.repo.getUserStatCounts(user_id);
    const account_age_days = Math.floor(
      (Date.now() - user.created_at.getTime()) / 86400_000,
    );
    return {
      account_age_days,
      meals: {
        created: counts.total_meals,
        public: counts.public_meals,
        private: counts.total_meals - counts.public_meals,
      },
      daily_logs: { total: counts.total_logs },
      chat: {
        sessions: counts.chat_sessions,
        interactions: counts.ai_interactions,
        reported_interactions: counts.reported_interactions,
      },
      reports_submitted: counts.meal_reports,
      favorites: counts.favorites,
    };
  }

  async get_user_meal_reports(user_id: string, page = 1, limit = 10) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const skip = (page - 1) * limit;
    const [reports, total] = await Promise.all([
      this.repo.findUserMealReports(user_id, skip, limit),
      this.repo.countUserMealReports(user_id),
    ]);
    return {
      reports,
      meta: buildMeta(page, limit, total),
    };
  }

  async get_user_ai_reports(user_id: string, page = 1, limit = 10) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const skip = (page - 1) * limit;
    const filter: AIInteractionFilter = { user_id, is_reported: true };
    const [interactions, total] = await Promise.all([
      this.repo.findAIInteractions(filter, skip, limit),
      this.repo.countAIInteractions(filter),
    ]);
    return {
      interactions,
      meta: buildMeta(page, limit, total),
    };
  }

  // --- Quick actions --------------------------------------------------------

  async send_admin_email(
    user_id: string,
    subject: string,
    body: string,
    actor: Actor,
  ) {
    const user = await this.repo.findUserEmail(user_id);
    if (!user) throw new NotFoundError(`User ${user_id} not found`);
    await this.sendEmail({ to: user.email, subject, html: body });
    await this.repo.createEmailHistory({
      subject,
      target: user.email,
      recipient_count: 1,
      created_by: actor.admin_id,
    });
    await this.record(actor, AuditAction.EMAIL_SENT, "Email", undefined, subject);
    return { queued: true, to: user.email };
  }

  async send_admin_notification(
    user_id: string,
    title: string,
    body: string,
    actor: Actor,
    data?: Record<string, string>,
  ) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    await this.notifications.send_notification(
      user_id,
      title,
      body,
      data ?? {},
    );
    await this.record(actor, AuditAction.NOTIFICATION_SENT, "Notification", user_id, title);
    return { queued: true };
  }

  async broadcast_notification(
    title: string,
    body: string,
    target: BroadcastTarget,
    actor: Actor,
    user_ids?: string[],
  ) {
    const filter =
      target === "SPECIFIC"
        ? { ids: user_ids ?? [] }
        : target === "ACTIVE"
          ? { status: AccountStatus.ACTIVE }
          : target === "SUSPENDED"
            ? { status: AccountStatus.SUSPENDED }
            : {};
    const users = await this.repo.findUserIdsByFilter(filter);
    await Promise.all(
      users.map((u) =>
        this.notifications.send_notification(u.id, title, body, {}),
      ),
    );
    await this.record(
      actor,
      AuditAction.NOTIFICATION_SENT,
      "Notification",
      undefined,
      `${title} (${this.targetLabel(target)})`,
    );
    return { sent: users.length };
  }

  async broadcast_email(
    subject: string,
    body: string,
    target: BroadcastTarget,
    actor: Actor,
    user_ids?: string[],
  ) {
    const filter =
      target === "SPECIFIC"
        ? { ids: user_ids ?? [] }
        : target === "ACTIVE"
          ? { status: AccountStatus.ACTIVE }
          : target === "SUSPENDED"
            ? { status: AccountStatus.SUSPENDED }
            : {};
    const users = await this.repo.findUserIdsByFilter(filter);
    await Promise.all(
      users.map((u) => this.sendEmail({ to: u.email, subject, html: body })),
    );
    await this.repo.createEmailHistory({
      subject,
      target: this.targetLabel(target),
      recipient_count: users.length,
      created_by: actor.admin_id,
    });
    await this.record(actor, AuditAction.EMAIL_SENT, "Email", undefined, subject);
    return { sent: users.length };
  }

  // --- Stats ----------------------------------------------------------------

  async get_stats() {
    const last7d = new Date(Date.now() - 7 * 86400_000);
    const [tu, au, su, pvu, tm, am, pm2, ti, tr, u7, m7, tl, tcs, tai, rai] =
      await Promise.all([
        this.repo.countUsers({}),
        this.repo.countUsers({ status: AccountStatus.ACTIVE }),
        this.repo.countUsers({ status: AccountStatus.SUSPENDED }),
        this.repo.countUsers({ status: AccountStatus.PENDING_VERIFICATION }),
        this.repo.countMeals({}),
        this.repo.countMeals({ is_approved: true }),
        this.repo.countMeals({ public_request: "pending_admin" }),
        this.repo.countIngredients(),
        this.repo.countMealReports({}),
        this.repo.countUsers({ created_after: last7d }),
        this.repo.countMeals({ created_after: last7d }),
        this.repo.countDailyLogs(),
        this.repo.countChatSessions(),
        this.repo.countAIInteractions({}),
        this.repo.countAIInteractions({ is_reported: true }),
      ]);
    return {
      users: {
        total: tu,
        active: au,
        suspended: su,
        pending_verification: pvu,
        new_last_7d: u7,
      },
      meals: { total: tm, approved: am, pending: pm2, new_last_7d: m7 },
      ingredients: { total: ti },
      reports: { total: tr },
      daily_logs: { total: tl },
      chat_sessions: { total: tcs },
      ai_interactions: { total: tai, reported: rai },
    };
  }
}
