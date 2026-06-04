import {
  AccountStatus,
  MealPublicRequestStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import type { PrismaAdminRepository } from "../../repositories/prisma/PrismaAdminRepository";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import type { INotificationService } from "../../interfaces/INotificationService";

export class AdminService {
  constructor(
    private repo: PrismaAdminRepository,
    private sendEmail: IEmailSender,
    private notifications: INotificationService,
  ) {}

  // ─── Users ────────────────────────────────────────────────────────────────

  async get_users(
    page = 1,
    limit = 10,
    search?: string,
    role?: string,
    status?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.UserWhereInput = {
      ...(search && {
        OR: [
          { email: { contains: search, mode: "insensitive" } },
          { profile: { name: { contains: search, mode: "insensitive" } } },
        ],
      }),
      ...(role && { role: role as Role }),
      ...(status && { account_status: status as AccountStatus }),
    };
    const [users, total] = await Promise.all([
      this.repo.findUsers(where, skip, limit),
      this.repo.countUsers(where),
    ]);
    return {
      users,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async get_user_by_id(user_id: string) {
    const user = await this.repo.findUserById(user_id);
    if (!user)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    return user;
  }

  async update_user_status(user_id: string, status: AccountStatus) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    return this.repo.updateUserStatus(user_id, status);
  }

  async update_user_role(admin_id: string, user_id: string, role: Role) {
    if (admin_id === user_id)
      throw new AppError(
        "Cannot change your own role",
        StatusCodes.BAD_REQUEST,
      );
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    return this.repo.updateUserRole(user_id, role);
  }

  async delete_user(admin_id: string, user_id: string) {
    if (admin_id === user_id)
      throw new AppError(
        "Cannot delete your own account via admin endpoint",
        StatusCodes.BAD_REQUEST,
      );
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    await this.repo.deleteUser(user_id);
  }

  // ─── Meals ────────────────────────────────────────────────────────────────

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
    const where: Prisma.MealWhereInput = {
      ...(search && { name: { contains: search, mode: "insensitive" } }),
      ...(type && { type: type as Prisma.EnumMealTypeFilter }),
      ...((is_approved !== undefined || is_public !== undefined) && {
        visibility: {
          ...(is_approved !== undefined && { is_approved }),
          ...(is_public !== undefined && { is_public }),
        },
      }),
      ...(is_public_requested !== undefined && {
        publicRequests: is_public_requested
          ? {
              some: {
                status: {
                  in: [
                    MealPublicRequestStatus.PENDING_AUTO,
                    MealPublicRequestStatus.PENDING_ADMIN,
                  ],
                },
              },
            }
          : {
              none: {
                status: {
                  in: [
                    MealPublicRequestStatus.PENDING_AUTO,
                    MealPublicRequestStatus.PENDING_ADMIN,
                  ],
                },
              },
            },
      }),
    };
    const [meals, total] = await Promise.all([
      this.repo.findMeals(where, skip, limit),
      this.repo.countMeals(where),
    ]);
    return {
      meals,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async get_pending_meals(page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealWhereInput = {
      publicRequests: {
        some: { status: MealPublicRequestStatus.PENDING_ADMIN },
      },
    };
    const [meals, total] = await Promise.all([
      this.repo.findMeals(where, skip, limit),
      this.repo.countMeals(where),
    ]);
    return {
      meals,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async approve_meal(
    meal_id: string,
    is_public: boolean,
    is_approved: boolean,
    admin_id: string,
    rejection_reason?: string,
  ) {
    const meal = await this.repo.findMealById(meal_id);
    if (!meal)
      throw new AppError(`Meal ${meal_id} not found`, StatusCodes.NOT_FOUND);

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

  // ─── Reports ─────────────────────────────────────────────────────────────

  async get_meal_reports(page = 1, limit = 10, meal_id?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealReportWhereInput = { ...(meal_id && { meal_id }) };
    const [reports, total] = await Promise.all([
      this.repo.findMealReports(where, skip, limit),
      this.repo.countMealReports(where),
    ]);
    return {
      reports,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async dismiss_report(user_id: string, meal_id: string) {
    const report = await this.repo.findReport(user_id, meal_id);
    if (!report) throw new AppError("Report not found", StatusCodes.NOT_FOUND);
    await this.repo.deleteReport(user_id, meal_id);
  }

  // ─── Sessions ─────────────────────────────────────────────────────────────

  async get_user_sessions(user_id: string) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    return this.repo.findUserSessions(user_id);
  }

  async revoke_user_sessions(user_id: string) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    const { count } = await this.repo.deleteUserSessions(user_id);
    return { revoked: count };
  }

  // ─── Ingredient types ─────────────────────────────────────────────────────

  async get_ingredient_types(page = 1, limit = 10, search?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.IngredientTypeWhereInput = {
      ...(search && { name: { contains: search, mode: "insensitive" } }),
    };
    const [types, total] = await Promise.all([
      this.repo.findIngredientTypes(where, skip, limit),
      this.repo.countIngredientTypes(where),
    ]);
    return {
      types,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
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
    if (!type)
      throw new AppError(
        `Ingredient type ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    return this.repo.updateIngredientType(id, name, description);
  }

  async delete_ingredient_type(id: string) {
    const type = await this.repo.findIngredientTypeById(id);
    if (!type)
      throw new AppError(
        `Ingredient type ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    if (type._count.ingredients > 0)
      throw new AppError(
        `Cannot delete: ${type._count.ingredients} ingredient(s) still use this type`,
        StatusCodes.CONFLICT,
      );
    await this.repo.deleteIngredientType(id);
  }

  // ─── Allergies ────────────────────────────────────────────────────────────

  async get_allergies(page = 1, limit = 10, search?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.AllergyWhereInput = {
      ...(search && { name: { contains: search, mode: "insensitive" } }),
    };
    const [allergies, total] = await Promise.all([
      this.repo.findAllergies(where, skip, limit),
      this.repo.countAllergies(where),
    ]);
    return {
      allergies,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async create_allergy(name: string, description?: string) {
    return this.repo.createAllergy(name, description);
  }

  async update_allergy(id: string, name?: string, description?: string) {
    const allergy = await this.repo.findAllergyById(id);
    if (!allergy)
      throw new AppError(`Allergy ${id} not found`, StatusCodes.NOT_FOUND);
    return this.repo.updateAllergy(id, name, description);
  }

  async delete_allergy(id: string) {
    const allergy = await this.repo.findAllergyById(id);
    if (!allergy)
      throw new AppError(`Allergy ${id} not found`, StatusCodes.NOT_FOUND);
    await this.repo.deleteAllergy(id);
  }

  // ─── Unit conversions ────────────────────────────────────────────────────

  async get_unit_conversions(
    page = 1,
    limit = 10,
    from_unit?: string,
    to_unit?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.UnitConversionWhereInput = {
      ...(from_unit && {
        from_unit: { contains: from_unit, mode: "insensitive" },
      }),
      ...(to_unit && { to_unit: { contains: to_unit, mode: "insensitive" } }),
    };
    const [conversions, total] = await Promise.all([
      this.repo.findUnitConversions(where, skip, limit),
      this.repo.countUnitConversions(where),
    ]);
    return {
      conversions,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async create_unit_conversion(from: string, to: string, factor: number) {
    return this.repo.createUnitConversion(from, to, factor);
  }

  async update_unit_conversion(id: string, factor: number) {
    const conv = await this.repo.findUnitConversionById(id);
    if (!conv)
      throw new AppError(
        `Unit conversion ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    return this.repo.updateUnitConversion(id, factor);
  }

  async delete_unit_conversion(id: string) {
    const conv = await this.repo.findUnitConversionById(id);
    if (!conv)
      throw new AppError(
        `Unit conversion ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    await this.repo.deleteUnitConversion(id);
  }

  // ─── AI Interactions ─────────────────────────────────────────────────────

  async get_ai_interactions(page = 1, limit = 10, user_id?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.AIInteractionWhereInput = {
      ...(user_id && { user_id }),
    };
    const [interactions, total] = await Promise.all([
      this.repo.findAIInteractions(where, skip, limit),
      this.repo.countAIInteractions(where),
    ]);
    return {
      interactions,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  // ─── Analytics ────────────────────────────────────────────────────────────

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

  // ─── Per-user ─────────────────────────────────────────────────────────────

  async get_user_stats(user_id: string) {
    const user = await this.repo.findUserCreatedAt(user_id);
    if (!user)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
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
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    const skip = (page - 1) * limit;
    const [reports, total] = await Promise.all([
      this.repo.findUserMealReports(user_id, skip, limit),
      this.repo.countUserMealReports(user_id),
    ]);
    return {
      reports,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async get_user_ai_reports(user_id: string, page = 1, limit = 10) {
    const exists = await this.repo.findUserEmail(user_id);
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    const skip = (page - 1) * limit;
    const where: Prisma.AIInteractionWhereInput = {
      user_id,
      is_reported: true,
    };
    const [interactions, total] = await Promise.all([
      this.repo.findAIInteractions(where, skip, limit),
      this.repo.countAIInteractions(where),
    ]);
    return {
      interactions,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  // ─── Quick actions ────────────────────────────────────────────────────────

  async send_admin_email(user_id: string, subject: string, body: string) {
    const user = await this.repo.findUserEmail(user_id);
    if (!user)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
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
    if (!exists)
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    await this.notifications.send_notification(
      user_id,
      title,
      body,
      data ?? {},
    );
    return { queued: true };
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  async get_stats() {
    const [tu, au, su, pvu, tm, am, pm2, ti, tr, u7, m7, tl, tcs, tai, rai] =
      await Promise.all([
        this.repo.countUsers({}),
        this.repo.countUsers({ account_status: AccountStatus.ACTIVE }),
        this.repo.countUsers({ account_status: AccountStatus.SUSPENDED }),
        this.repo.countUsers({
          account_status: AccountStatus.PENDING_VERIFICATION,
        }),
        this.repo.countMeals({}),
        this.repo.countMeals({ visibility: { is_approved: true } }),
        this.repo.countMeals({
          publicRequests: {
            some: { status: MealPublicRequestStatus.PENDING_ADMIN },
          },
        }),
        this.repo
          .countMeals({ ingredients: { none: {} } })
          .then(() => 0)
          .catch(() => 0), // ingredients count placeholder
        this.repo.countMealReports({}),
        this.repo.countUsers({
          created_at: { gte: new Date(Date.now() - 7 * 86400_000) },
        }),
        this.repo.countMeals({
          created_at: { gte: new Date(Date.now() - 7 * 86400_000) },
        }),
        this.repo.countAIInteractions({}),
        this.repo.countAIInteractions({}),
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
