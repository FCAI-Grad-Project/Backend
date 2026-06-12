import {
  type PrismaClient,
  type AccountStatus,
  MealPublicRequestStatus,
  type Prisma,
  type Role,
} from "@prisma/client";
import type {
  IAdminRepository,
  UserFilter,
  MealFilter,
  MealReportFilter,
  AIInteractionFilter,
  NameSearchFilter,
  UnitConversionFilter,
} from "../interfaces/IAdminRepository";

export class PrismaAdminRepository implements IAdminRepository {
  constructor(private db: PrismaClient) {}

  // --- Filter builders ------------------------------------------------------

  private buildUserWhere(f: UserFilter): Prisma.UserWhereInput {
    const w: Prisma.UserWhereInput = {};
    if (f.search)
      w.OR = [
        { email: { contains: f.search, mode: "insensitive" } },
        { profile: { name: { contains: f.search, mode: "insensitive" } } },
      ];
    if (f.role !== undefined) w.role = f.role;
    if (f.status !== undefined) w.account_status = f.status;
    if (f.created_after !== undefined) w.created_at = { gte: f.created_after };
    if (f.ids !== undefined) w.id = { in: f.ids };
    return w;
  }

  private buildMealWhere(f: MealFilter): Prisma.MealWhereInput {
    const w: Prisma.MealWhereInput = {};
    if (f.search) w.name = { contains: f.search, mode: "insensitive" };
    if (f.type) w.type = f.type as Prisma.EnumMealTypeFilter;
    if (f.is_approved !== undefined || f.is_public !== undefined)
      w.visibility = {
        ...(f.is_approved !== undefined && { is_approved: f.is_approved }),
        ...(f.is_public !== undefined && { is_public: f.is_public }),
      };
    if (f.public_request === "has_pending")
      w.publicRequests = {
        some: {
          status: { in: [MealPublicRequestStatus.PENDING_AUTO, MealPublicRequestStatus.PENDING_ADMIN] },
        },
      };
    else if (f.public_request === "no_pending")
      w.publicRequests = {
        none: {
          status: { in: [MealPublicRequestStatus.PENDING_AUTO, MealPublicRequestStatus.PENDING_ADMIN] },
        },
      };
    else if (f.public_request === "pending_admin")
      w.publicRequests = { some: { status: MealPublicRequestStatus.PENDING_ADMIN } };
    if (f.created_after !== undefined) w.created_at = { gte: f.created_after };
    return w;
  }

  private buildMealReportWhere(f: MealReportFilter): Prisma.MealReportWhereInput {
    const w: Prisma.MealReportWhereInput = {};
    if (f.meal_id) w.meal_id = f.meal_id;
    return w;
  }

  private buildAIInteractionWhere(f: AIInteractionFilter): Prisma.AIInteractionWhereInput {
    const w: Prisma.AIInteractionWhereInput = {};
    if (f.user_id) w.user_id = f.user_id;
    if (f.is_reported !== undefined) w.is_reported = f.is_reported;
    return w;
  }

  private buildNameSearchWhere(f: NameSearchFilter): { name?: Prisma.StringFilter } {
    if (f.search) return { name: { contains: f.search, mode: "insensitive" } };
    return {};
  }

  private buildUnitConversionWhere(f: UnitConversionFilter): Prisma.UnitConversionWhereInput {
    const w: Prisma.UnitConversionWhereInput = {};
    if (f.from_unit) w.from_unit = { contains: f.from_unit, mode: "insensitive" };
    if (f.to_unit) w.to_unit = { contains: f.to_unit, mode: "insensitive" };
    return w;
  }

  // --- Users ----------------------------------------------------------------

  findUsers(filter: UserFilter, skip: number, take: number) {
    return this.db.user.findMany({
      where: this.buildUserWhere(filter),
      skip,
      take,
      orderBy: { created_at: "desc" },
      select: {
        id: true,
        email: true,
        role: true,
        account_status: true,
        created_at: true,
        updated_at: true,
        profile: { select: { name: true, gender: true, date_of_birth: true } },
        _count: { select: { created_meals: true, daily_logs: true } },
      },
    });
  }

  countUsers(filter: UserFilter): Promise<number> {
    return this.db.user.count({ where: this.buildUserWhere(filter) });
  }

  findUserById(user_id: string) {
    return this.db.user.findUnique({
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
  }

  findUserEmail(user_id: string) {
    return this.db.user.findUnique({
      where: { id: user_id },
      select: { email: true },
    });
  }

  findUserCreatedAt(user_id: string) {
    return this.db.user.findUnique({
      where: { id: user_id },
      select: { created_at: true },
    });
  }

  updateUserStatus(user_id: string, status: AccountStatus) {
    return this.db.user.update({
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

  updateUserRole(user_id: string, role: Role) {
    return this.db.user.update({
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

  async deleteUser(user_id: string): Promise<void> {
    await this.db.user.delete({ where: { id: user_id } });
  }

  // --- Meals ----------------------------------------------------------------

  findMeals(filter: MealFilter, skip: number, take: number) {
    return this.db.meal.findMany({
      where: this.buildMealWhere(filter),
      skip,
      take,
      orderBy: { created_at: "desc" },
      include: {
        tags: { include: { tag: true } },
        creator: { select: { id: true, email: true, role: true } },
        visibility: true,
        _count: { select: { favorites: true, mealReports: true } },
      },
    });
  }

  countMeals(filter: MealFilter): Promise<number> {
    return this.db.meal.count({ where: this.buildMealWhere(filter) });
  }

  findMealById(meal_id: string) {
    return this.db.meal.findUnique({
      where: { id: meal_id },
      select: { id: true, name: true },
    });
  }

  findPendingPublicRequest(meal_id: string) {
    return this.db.mealPublicRequest.findFirst({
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
  }

  async approveMeal(params: {
    meal_id: string;
    is_public: boolean;
    is_approved: boolean;
    admin_id: string;
    rejection_reason?: string;
    pending_request_id?: string;
  }) {
    const [visibility] = await Promise.all([
      this.db.mealVisibility.upsert({
        where: { meal_id: params.meal_id },
        create: {
          meal_id: params.meal_id,
          is_public: params.is_public,
          is_approved: params.is_public ? params.is_approved : false,
        },
        update: {
          is_public: params.is_public,
          is_approved: params.is_public ? params.is_approved : false,
        },
      }),
      params.pending_request_id &&
        this.db.mealPublicRequest.update({
          where: { id: params.pending_request_id },
          data: params.is_public
            ? { status: MealPublicRequestStatus.APPROVED }
            : {
                status: MealPublicRequestStatus.REJECTED,
                rejected_at: new Date(),
                rejected_by: params.admin_id,
                rejection_reason: params.rejection_reason ?? null,
              },
        }),
    ]);
    return visibility;
  }

  // --- Reports -------------------------------------------------------------

  findMealReports(filter: MealReportFilter, skip: number, take: number) {
    return this.db.mealReport.findMany({
      where: this.buildMealReportWhere(filter),
      skip,
      take,
      orderBy: { created_at: "desc" },
      include: {
        meal: { select: { id: true, name: true } },
        user: { select: { id: true, email: true } },
      },
    });
  }

  countMealReports(filter: MealReportFilter): Promise<number> {
    return this.db.mealReport.count({ where: this.buildMealReportWhere(filter) });
  }

  findReport(user_id: string, meal_id: string) {
    return this.db.mealReport.findUnique({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  async deleteReport(user_id: string, meal_id: string): Promise<void> {
    await this.db.mealReport.delete({
      where: { user_id_meal_id: { user_id, meal_id } },
    });
  }

  // --- Sessions -------------------------------------------------------------

  findUserSessions(user_id: string) {
    return this.db.session.findMany({
      where: { user_id },
      select: { id: true, expires_at: true, used_at: true, created_at: true },
      orderBy: { created_at: "desc" },
    });
  }

  async deleteUserSessions(user_id: string) {
    return this.db.session.deleteMany({ where: { user_id } });
  }

  // --- Ingredient types -----------------------------------------------------

  findIngredientTypes(filter: NameSearchFilter, skip: number, take: number) {
    return this.db.ingredientType.findMany({
      where: this.buildNameSearchWhere(filter),
      skip,
      take,
      orderBy: { name: "asc" },
      include: { _count: { select: { ingredients: true } } },
    });
  }

  countIngredientTypes(filter: NameSearchFilter): Promise<number> {
    return this.db.ingredientType.count({ where: this.buildNameSearchWhere(filter) });
  }

  findIngredientTypeById(id: string) {
    return this.db.ingredientType.findUnique({
      where: { id },
      include: { _count: { select: { ingredients: true } } },
    });
  }

  createIngredientType(name: string, description?: string) {
    return this.db.ingredientType.create({ data: { name, description } });
  }

  updateIngredientType(id: string, name?: string, description?: string) {
    return this.db.ingredientType.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
      },
    });
  }

  async deleteIngredientType(id: string): Promise<void> {
    await this.db.ingredientType.delete({ where: { id } });
  }

  // --- Allergies ------------------------------------------------------------

  findAllergies(filter: NameSearchFilter, skip: number, take: number) {
    return this.db.allergy.findMany({
      where: this.buildNameSearchWhere(filter),
      skip,
      take,
      orderBy: { name: "asc" },
      include: { _count: { select: { users: true } } },
    });
  }

  countAllergies(filter: NameSearchFilter): Promise<number> {
    return this.db.allergy.count({ where: this.buildNameSearchWhere(filter) });
  }

  findAllergyById(id: string) {
    return this.db.allergy.findUnique({ where: { id } });
  }

  createAllergy(name: string, description?: string) {
    return this.db.allergy.create({ data: { name, description } });
  }

  updateAllergy(id: string, name?: string, description?: string) {
    return this.db.allergy.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
      },
    });
  }

  async deleteAllergy(id: string): Promise<void> {
    await this.db.allergy.delete({ where: { id } });
  }

  // --- Unit conversions ----------------------------------------------------

  findUnitConversions(filter: UnitConversionFilter, skip: number, take: number) {
    return this.db.unitConversion.findMany({
      where: this.buildUnitConversionWhere(filter),
      skip,
      take,
      orderBy: [{ from_unit: "asc" }, { to_unit: "asc" }],
    });
  }

  countUnitConversions(filter: UnitConversionFilter): Promise<number> {
    return this.db.unitConversion.count({ where: this.buildUnitConversionWhere(filter) });
  }

  findUnitConversionById(id: string) {
    return this.db.unitConversion.findUnique({ where: { id } });
  }

  createUnitConversion(from: string, to: string, factor: number) {
    return this.db.unitConversion.create({
      data: { from_unit: from, to_unit: to, conversion_factor: factor },
    });
  }

  updateUnitConversion(id: string, factor: number) {
    return this.db.unitConversion.update({
      where: { id },
      data: { conversion_factor: factor },
    });
  }

  async deleteUnitConversion(id: string): Promise<void> {
    await this.db.unitConversion.delete({ where: { id } });
  }

  // --- AI interactions -----------------------------------------------------

  findAIInteractions(filter: AIInteractionFilter, skip: number, take: number) {
    return this.db.aIInteraction.findMany({
      where: this.buildAIInteractionWhere(filter),
      skip,
      take,
      orderBy: { created_at: "desc" },
      include: { user: { select: { id: true, email: true } } },
    });
  }

  countAIInteractions(filter: AIInteractionFilter): Promise<number> {
    return this.db.aIInteraction.count({ where: this.buildAIInteractionWhere(filter) });
  }

  // --- Analytics ------------------------------------------------------------

  getUserGrowth(since: Date, trunc: string): Promise<{ date: Date; count: bigint }[]> {
    return this.db.$queryRaw`
      SELECT date_trunc(${trunc}, created_at AT TIME ZONE 'UTC') AS date, COUNT(*)::bigint AS count
      FROM "User" WHERE created_at >= ${since} GROUP BY 1 ORDER BY 1 ASC
    `;
  }

  async getMealTypeDistribution() {
    return this.db.meal.groupBy({ by: ["type"], _count: { type: true } });
  }

  async getUserStatCounts(user_id: string) {
    const [tm, pm, tl, cs, ai, ri, mr, fav] = await Promise.all([
      this.db.meal.count({ where: { created_by: user_id } }),
      this.db.meal.count({
        where: { created_by: user_id, visibility: { is_public: true } },
      }),
      this.db.dailyLog.count({ where: { user_id } }),
      this.db.chatSession.count({ where: { user_id } }),
      this.db.aIInteraction.count({ where: { user_id } }),
      this.db.aIInteraction.count({ where: { user_id, is_reported: true } }),
      this.db.mealReport.count({ where: { user_id } }),
      this.db.favoriteMeal.count({ where: { user_id } }),
    ]);
    return {
      total_meals: tm,
      public_meals: pm,
      total_logs: tl,
      chat_sessions: cs,
      ai_interactions: ai,
      reported_interactions: ri,
      meal_reports: mr,
      favorites: fav,
    };
  }

  findUserMealReports(user_id: string, skip: number, take: number) {
    return this.db.mealReport.findMany({
      where: { user_id },
      skip,
      take,
      orderBy: { created_at: "desc" },
      include: { meal: { select: { id: true, name: true } } },
    });
  }

  countUserMealReports(user_id: string): Promise<number> {
    return this.db.mealReport.count({ where: { user_id } });
  }

  findUserAIReports(user_id: string, skip: number, take: number) {
    return this.db.aIInteraction.findMany({
      where: { user_id, is_reported: true },
      skip,
      take,
      orderBy: { created_at: "desc" },
    });
  }

  countUserAIReports(user_id: string): Promise<number> {
    return this.db.aIInteraction.count({
      where: { user_id, is_reported: true },
    });
  }

  findUserIdsByFilter(filter: UserFilter) {
    return this.db.user.findMany({
      where: this.buildUserWhere(filter),
      select: { id: true, email: true },
    });
  }

  countIngredients(): Promise<number> {
    return this.db.ingredient.count();
  }

  countDailyLogs(): Promise<number> {
    return this.db.dailyLog.count();
  }

  countChatSessions(): Promise<number> {
    return this.db.chatSession.count();
  }

  findMealDetail(meal_id: string) {
    return this.db.meal.findUnique({
      where: { id: meal_id },
      include: {
        ingredients: {
          include: {
            ingredient: {
              select: {
                id: true,
                name: true,
                image_key: true,
                protein_per_100g: true,
                fat_per_100g: true,
                carbs_per_100g: true,
                calories_per_100g: true,
                fiber_per_100g: true,
                base_unit_weight: true,
              },
            },
          },
        },
        tags: { include: { tag: true } },
        creator: { select: { id: true, email: true, role: true } },
        visibility: true,
        moderationResult: true,
        publicRequests: { orderBy: { requested_at: "desc" } },
        _count: { select: { favorites: true, mealReports: true } },
      },
    });
  }
}
