import { AccountStatus, Role } from "../../models/enums";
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
  UnitConversionFilter,
} from "../../repositories/interfaces/IAdminRepository";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import type { INotificationService } from "../../interfaces/INotificationService";
import { buildMeta } from "../../utils/paginate";

export class AdminService {
  constructor(
    private repo: IAdminRepository,
    private sendEmail: IEmailSender,
    private notifications: INotificationService,
    private incrementTokenVersion: (user_id: string) => Promise<void>,
  ) {}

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

  async update_user_status(user_id: string, status: AccountStatus) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const result = await this.repo.updateUserStatus(user_id, status);
    if (status === AccountStatus.SUSPENDED)
      await this.incrementTokenVersion(user_id);
    return result;
  }

  async update_user_role(admin_id: string, user_id: string, role: Role) {
    if (admin_id === user_id)
      throw new BadRequestError("Cannot change your own role");
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    const result = await this.repo.updateUserRole(user_id, role);
    await this.incrementTokenVersion(user_id);
    return result;
  }

  async delete_user(admin_id: string, user_id: string) {
    if (admin_id === user_id)
      throw new BadRequestError(
        "Cannot delete your own account via admin endpoint",
      );
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists) throw new NotFoundError(`User ${user_id} not found`);
    await this.repo.deleteUser(user_id);
  }

  // --- Meals ----------------------------------------------------------------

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
      meals,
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
      meals,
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
    admin_id: string,
    rejection_reason?: string,
  ) {
    const meal = await this.repo.findMealById(meal_id);
    if (!meal) throw new NotFoundError(`Meal ${meal_id} not found`);

    const pendingRequest = await this.repo.findPendingPublicRequest(meal_id);
    const visibility = await this.repo.approveMeal({
      meal_id,
      is_public,
      is_approved,
      admin_id,
      rejection_reason,
      pending_request_id: pendingRequest?.id,
    });

    return {
      id: meal_id,
      name: meal.name,
      visibility,
      updated_at: visibility.updated_at,
    };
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

  async dismiss_report(user_id: string, meal_id: string) {
    const report = await this.repo.findReport(user_id, meal_id);
    if (!report) throw new NotFoundError("Report not found");
    await this.repo.deleteReport(user_id, meal_id);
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

  // --- Unit conversions ----------------------------------------------------

  async get_unit_conversions(
    page = 1,
    limit = 10,
    from_unit?: string,
    to_unit?: string,
  ) {
    const skip = (page - 1) * limit;
    const filter: UnitConversionFilter = { from_unit, to_unit };
    const [conversions, total] = await Promise.all([
      this.repo.findUnitConversions(filter, skip, limit),
      this.repo.countUnitConversions(filter),
    ]);
    return {
      conversions,
      meta: buildMeta(page, limit, total),
    };
  }

  async create_unit_conversion(from: string, to: string, factor: number) {
    return this.repo.createUnitConversion(from, to, factor);
  }

  async update_unit_conversion(id: string, factor: number) {
    const conv = await this.repo.findUnitConversionById(id);
    if (!conv) throw new NotFoundError(`Unit conversion ${id} not found`);
    return this.repo.updateUnitConversion(id, factor);
  }

  async delete_unit_conversion(id: string) {
    const conv = await this.repo.findUnitConversionById(id);
    if (!conv) throw new NotFoundError(`Unit conversion ${id} not found`);
    await this.repo.deleteUnitConversion(id);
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

  async send_admin_email(user_id: string, subject: string, body: string) {
    const user = await this.repo.findUserEmail(user_id);
    if (!user) throw new NotFoundError(`User ${user_id} not found`);
    await this.sendEmail({ to: user.email, subject, html: body });
    return { queued: true, to: user.email };
  }

  async send_admin_notification(
    user_id: string,
    title: string,
    body: string,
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
    return { queued: true };
  }

  async broadcast_notification(
    title: string,
    body: string,
    target: "ALL" | "ACTIVE" | "SUSPENDED" | "SPECIFIC",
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
    return { sent: users.length };
  }

  async broadcast_email(
    subject: string,
    body: string,
    target: "ALL" | "ACTIVE" | "SUSPENDED" | "SPECIFIC",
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
