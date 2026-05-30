import { AccountStatus, MealPublicRequestStatus, Prisma, Role } from "@prisma/client";
import { db } from "../../lib/db";
import { AppError } from "../../errors/app.error";
import { StatusCodes } from "http-status-codes";
import { sendEmail } from "../../queues/email.publisher";
import { send_notification } from "../../queues/reminder.publisher";

export class AdminService {
  // ─── Users ────────────────────────────────────────────────────────────────

  async get_users(
    page: number = 1,
    limit: number = 10,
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
      db.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        select: {
          id: true,
          email: true,
          role: true,
          account_status: true,
          created_at: true,
          updated_at: true,
          profile: {
            select: {
              name: true,
              gender: true,
              date_of_birth: true,
            },
          },
          _count: {
            select: {
              created_meals: true,
              daily_logs: true,
            },
          },
        },
      }),
      db.user.count({ where }),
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
    const user = await db.user.findUnique({
      where: { id: user_id },
      select: {
        id: true,
        email: true,
        role: true,
        account_status: true,
        created_at: true,
        updated_at: true,
        profile: true,
        goals: true,
        settings: true,
        _count: {
          select: {
            created_meals: true,
            daily_logs: true,
            sessions: true,
            favorites: true,
            chat_sessions: true,
            ai_interactions: true,
            mealReports: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    return user;
  }

  async update_user_status(user_id: string, status: AccountStatus) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    return db.user.update({
      where: { id: user_id },
      data: { account_status: status },
      select: {
        id: true,
        email: true,
        role: true,
        account_status: true,
        updated_at: true,
      },
    });
  }

  async update_user_role(admin_id: string, user_id: string, role: Role) {
    if (admin_id === user_id) {
      throw new AppError(
        "Cannot change your own role",
        StatusCodes.BAD_REQUEST,
      );
    }

    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    return db.user.update({
      where: { id: user_id },
      data: { role },
      select: {
        id: true,
        email: true,
        role: true,
        account_status: true,
        updated_at: true,
      },
    });
  }

  async delete_user(admin_id: string, user_id: string) {
    if (admin_id === user_id) {
      throw new AppError(
        "Cannot delete your own account via admin endpoint",
        StatusCodes.BAD_REQUEST,
      );
    }

    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    await db.user.delete({ where: { id: user_id } });
  }

  // ─── Meals ────────────────────────────────────────────────────────────────

  async get_all_meals(
    page: number = 1,
    limit: number = 10,
    search?: string,
    type?: string,
    is_approved?: boolean,
    is_public?: boolean,
    is_public_requested?: boolean,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealWhereInput = {
      ...(search && {
        name: { contains: search, mode: "insensitive" },
      }),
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
      db.meal.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          tags: { include: { tag: true } },
          creator: { select: { id: true, email: true, role: true } },
          visibility: true,
          _count: {
            select: {
              favorites: true,
              mealReports: true,
            },
          },
        },
      }),
      db.meal.count({ where }),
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

  async get_pending_meals(page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealWhereInput = {
      publicRequests: {
        some: { status: MealPublicRequestStatus.PENDING_ADMIN },
      },
    };

    const [meals, total] = await Promise.all([
      db.meal.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "asc" },
        include: {
          tags: { include: { tag: true } },
          ingredients: { include: { ingredient: true } },
          creator: { select: { id: true, email: true, role: true } },
          visibility: true,
          publicRequests: {
            where: { status: MealPublicRequestStatus.PENDING_ADMIN },
            orderBy: { requested_at: "asc" },
            take: 1,
            include: {
              requester: { select: { id: true, email: true } },
            },
          },
        },
      }),
      db.meal.count({ where }),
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
    const meal = await db.meal.findUnique({ where: { id: meal_id } });
    if (!meal) {
      throw new AppError(`Meal ${meal_id} not found`, StatusCodes.NOT_FOUND);
    }

    const pendingRequest = await db.mealPublicRequest.findFirst({
      where: {
        meal_id,
        status: {
          in: [
            MealPublicRequestStatus.PENDING_AUTO,
            MealPublicRequestStatus.PENDING_ADMIN,
          ],
        },
      },
      orderBy: { requested_at: "desc" },
    });

    const [visibility] = await Promise.all([
      db.mealVisibility.upsert({
        where: { meal_id },
        create: {
          meal_id,
          is_public,
          is_approved: is_public ? is_approved : false,
        },
        update: {
          is_public,
          is_approved: is_public ? is_approved : false,
        },
      }),
      pendingRequest &&
        db.mealPublicRequest.update({
          where: { id: pendingRequest.id },
          data: is_public
            ? { status: MealPublicRequestStatus.APPROVED }
            : {
                status: MealPublicRequestStatus.REJECTED,
                rejected_at: new Date(),
                rejected_by: admin_id,
                rejection_reason: rejection_reason ?? null,
              },
        }),
    ]);

    return {
      id: meal_id,
      name: meal.name,
      visibility,
      updated_at: visibility.updated_at,
    };
  }

  // ─── Meal Reports ─────────────────────────────────────────────────────────

  async get_meal_reports(
    page: number = 1,
    limit: number = 10,
    meal_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.MealReportWhereInput = {
      ...(meal_id && { meal_id }),
    };

    const [reports, total] = await Promise.all([
      db.mealReport.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          meal: { select: { id: true, name: true } },
          user: { select: { id: true, email: true } },
        },
      }),
      db.mealReport.count({ where }),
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

  // ─── User Sessions ────────────────────────────────────────────────────────

  async get_user_sessions(user_id: string) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    return db.session.findMany({
      where: { user_id },
      select: {
        id: true,
        expires_at: true,
        used_at: true,
        created_at: true,
      },
      orderBy: { created_at: "desc" },
    });
  }

  async revoke_user_sessions(user_id: string) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    const { count } = await db.session.deleteMany({ where: { user_id } });
    return { revoked: count };
  }

  // ─── Ingredient Types ─────────────────────────────────────────────────────

  async get_ingredient_types(
    page: number = 1,
    limit: number = 10,
    search?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.IngredientTypeWhereInput = {
      ...(search && { name: { contains: search, mode: "insensitive" } }),
    };

    const [types, total] = await Promise.all([
      db.ingredientType.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: "asc" },
        include: { _count: { select: { ingredients: true } } },
      }),
      db.ingredientType.count({ where }),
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
    return db.ingredientType.create({ data: { name, description } });
  }

  async update_ingredient_type(
    id: string,
    name?: string,
    description?: string,
  ) {
    const type = await db.ingredientType.findUnique({ where: { id } });
    if (!type) {
      throw new AppError(
        `Ingredient type ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    return db.ingredientType.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
      },
    });
  }

  async delete_ingredient_type(id: string) {
    const type = await db.ingredientType.findUnique({
      where: { id },
      include: { _count: { select: { ingredients: true } } },
    });
    if (!type) {
      throw new AppError(
        `Ingredient type ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }
    if (type._count.ingredients > 0) {
      throw new AppError(
        `Cannot delete: ${type._count.ingredients} ingredient(s) still use this type`,
        StatusCodes.CONFLICT,
      );
    }

    await db.ingredientType.delete({ where: { id } });
  }

  // ─── Allergies Catalog ────────────────────────────────────────────────────

  async get_allergies(page: number = 1, limit: number = 10, search?: string) {
    const skip = (page - 1) * limit;
    const where: Prisma.AllergyWhereInput = {
      ...(search && { name: { contains: search, mode: "insensitive" } }),
    };

    const [allergies, total] = await Promise.all([
      db.allergy.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: "asc" },
        include: { _count: { select: { users: true } } },
      }),
      db.allergy.count({ where }),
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
    return db.allergy.create({ data: { name, description } });
  }

  async update_allergy(id: string, name?: string, description?: string) {
    const allergy = await db.allergy.findUnique({ where: { id } });
    if (!allergy) {
      throw new AppError(`Allergy ${id} not found`, StatusCodes.NOT_FOUND);
    }

    return db.allergy.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
      },
    });
  }

  async delete_allergy(id: string) {
    const allergy = await db.allergy.findUnique({ where: { id } });
    if (!allergy) {
      throw new AppError(`Allergy ${id} not found`, StatusCodes.NOT_FOUND);
    }

    await db.allergy.delete({ where: { id } });
  }

  // ─── Unit Conversions ─────────────────────────────────────────────────────

  async get_unit_conversions(
    page: number = 1,
    limit: number = 10,
    from_unit?: string,
    to_unit?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.UnitConversionWhereInput = {
      ...(from_unit && {
        from_unit: { contains: from_unit, mode: "insensitive" },
      }),
      ...(to_unit && {
        to_unit: { contains: to_unit, mode: "insensitive" },
      }),
    };

    const [conversions, total] = await Promise.all([
      db.unitConversion.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ from_unit: "asc" }, { to_unit: "asc" }],
      }),
      db.unitConversion.count({ where }),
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

  async create_unit_conversion(
    from_unit: string,
    to_unit: string,
    conversion_factor: number,
  ) {
    return db.unitConversion.create({
      data: { from_unit, to_unit, conversion_factor },
    });
  }

  async update_unit_conversion(id: string, conversion_factor: number) {
    const conversion = await db.unitConversion.findUnique({ where: { id } });
    if (!conversion) {
      throw new AppError(
        `Unit conversion ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    return db.unitConversion.update({
      where: { id },
      data: { conversion_factor },
    });
  }

  async delete_unit_conversion(id: string) {
    const conversion = await db.unitConversion.findUnique({ where: { id } });
    if (!conversion) {
      throw new AppError(
        `Unit conversion ${id} not found`,
        StatusCodes.NOT_FOUND,
      );
    }

    await db.unitConversion.delete({ where: { id } });
  }

  // ─── Reports ──────────────────────────────────────────────────────────────

  async dismiss_report(user_id: string, meal_id: string) {
    const report = await db.mealReport.findUnique({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
    if (!report) {
      throw new AppError("Report not found", StatusCodes.NOT_FOUND);
    }

    await db.mealReport.delete({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  // ─── AI Interactions ──────────────────────────────────────────────────────

  async get_ai_interactions(
    page: number = 1,
    limit: number = 10,
    user_id?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.AIInteractionWhereInput = {
      ...(user_id && { user_id }),
    };

    const [interactions, total] = await Promise.all([
      db.aIInteraction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          user: { select: { id: true, email: true } },
        },
      }),
      db.aIInteraction.count({ where }),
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
    const trunc = granularity === "daily" ? "day" : granularity === "weekly" ? "week" : "month";

    const rows = await db.$queryRaw<{ date: Date; count: bigint }[]>`
      SELECT
        date_trunc(${trunc}, created_at AT TIME ZONE 'UTC') AS date,
        COUNT(*)::bigint                                      AS count
      FROM "User"
      WHERE created_at >= ${since}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    let cumulative = 0;
    const buckets = rows.map((r) => {
      const n = Number(r.count);
      cumulative += n;
      return { date: r.date.toISOString(), count: n, cumulative };
    });

    return { granularity, days, buckets };
  }

  async get_meal_distribution() {
    const groups = await db.meal.groupBy({
      by: ["type"],
      _count: { type: true },
    });

    const total = groups.reduce((sum, g) => sum + g._count.type, 0);
    const distribution = groups.map((g) => ({
      type: g.type,
      count: g._count.type,
      percentage: total > 0 ? Math.round((g._count.type / total) * 10000) / 100 : 0,
    }));

    return { total, distribution };
  }

  // ─── Per-User Sub-Resources ───────────────────────────────────────────────

  async get_user_stats(user_id: string) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    const [
      total_meals_created,
      public_meals_created,
      total_daily_logs,
      total_chat_sessions,
      total_ai_interactions,
      reported_ai_interactions,
      total_meal_reports,
      total_favorites,
    ] = await Promise.all([
      db.meal.count({ where: { created_by: user_id } }),
      db.meal.count({ where: { created_by: user_id, visibility: { is_public: true } } }),
      db.dailyLog.count({ where: { user_id } }),
      db.chatSession.count({ where: { user_id } }),
      db.aIInteraction.count({ where: { user_id } }),
      db.aIInteraction.count({ where: { user_id, is_reported: true } }),
      db.mealReport.count({ where: { user_id } }),
      db.favoriteMeal.count({ where: { user_id } }),
    ]);

    const account_age_days = Math.floor(
      (Date.now() - user.created_at.getTime()) / 86400_000,
    );

    return {
      account_age_days,
      meals: {
        created: total_meals_created,
        public: public_meals_created,
        private: total_meals_created - public_meals_created,
      },
      daily_logs: {
        total: total_daily_logs,
      },
      chat: {
        sessions: total_chat_sessions,
        interactions: total_ai_interactions,
        reported_interactions: reported_ai_interactions,
      },
      reports_submitted: total_meal_reports,
      favorites: total_favorites,
    };
  }

  async get_user_meal_reports(
    user_id: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      db.mealReport.findMany({
        where: { user_id },
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          meal: { select: { id: true, name: true } },
        },
      }),
      db.mealReport.count({ where: { user_id } }),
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

  async get_user_ai_reports(
    user_id: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    const skip = (page - 1) * limit;
    const where: Prisma.AIInteractionWhereInput = { user_id, is_reported: true };

    const [interactions, total] = await Promise.all([
      db.aIInteraction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
      }),
      db.aIInteraction.count({ where }),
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

  // ─── Quick Actions ────────────────────────────────────────────────────────

  async send_admin_email(user_id: string, subject: string, body: string) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    await sendEmail({ to: user.email, subject, html: body });
    return { queued: true, to: user.email };
  }

  async send_admin_notification(
    user_id: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      throw new AppError(`User ${user_id} not found`, StatusCodes.NOT_FOUND);
    }

    await send_notification(user_id, title, body, data ?? {});
    return { queued: true };
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  async get_stats() {
    const [
      total_users,
      active_users,
      suspended_users,
      pending_verification_users,
      total_meals,
      approved_meals,
      pending_meals,
      total_ingredients,
      total_reports,
      users_created_last_7d,
      meals_created_last_7d,
      total_daily_logs,
      total_chat_sessions,
      total_ai_interactions,
      reported_ai_interactions,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({ where: { account_status: AccountStatus.ACTIVE } }),
      db.user.count({ where: { account_status: AccountStatus.SUSPENDED } }),
      db.user.count({
        where: { account_status: AccountStatus.PENDING_VERIFICATION },
      }),
      db.meal.count(),
      db.meal.count({ where: { visibility: { is_approved: true } } }),
      db.meal.count({
        where: {
          publicRequests: {
            some: { status: MealPublicRequestStatus.PENDING_ADMIN },
          },
        },
      }),
      db.ingredient.count(),
      db.mealReport.count(),
      db.user.count({
        where: { created_at: { gte: new Date(Date.now() - 7 * 86400_000) } },
      }),
      db.meal.count({
        where: { created_at: { gte: new Date(Date.now() - 7 * 86400_000) } },
      }),
      db.dailyLog.count(),
      db.chatSession.count(),
      db.aIInteraction.count(),
      db.aIInteraction.count({ where: { is_reported: true } }),
    ]);

    return {
      users: {
        total: total_users,
        active: active_users,
        suspended: suspended_users,
        pending_verification: pending_verification_users,
        new_last_7d: users_created_last_7d,
      },
      meals: {
        total: total_meals,
        approved: approved_meals,
        pending: pending_meals,
        new_last_7d: meals_created_last_7d,
      },
      ingredients: {
        total: total_ingredients,
      },
      reports: {
        total: total_reports,
      },
      daily_logs: {
        total: total_daily_logs,
      },
      chat_sessions: {
        total: total_chat_sessions,
      },
      ai_interactions: {
        total: total_ai_interactions,
        reported: reported_ai_interactions,
      },
    };
  }
}
