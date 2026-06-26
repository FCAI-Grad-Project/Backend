import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { sendSuccess } from "../../utils/send_response";
import type { MealPlanService } from "./mealplans.service";
import type {
  AddMealToPlanInput,
  MealPlanEntryParamType,
  MealPlanIdParamType,
  MealPlanListQueryType,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";

export function makeMealPlanController(service: MealPlanService) {
  const createPlan = async (req: Request, res: Response) => {
    const plan = await service.create_plan(req.user!.id, req.body);
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: plan });
  };

  const getPlans = async (req: Request, res: Response) => {
    const { page, limit } = req.parsed.query as MealPlanListQueryType;
    const result = await service.get_plans(req.user!.id, page, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  };

  const getPlanById = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const plan = await service.get_plan_by_id(req.user!.id, planId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: plan });
  };

  const updatePlan = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const plan = await service.update_plan(req.user!.id, planId, req.body);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: plan });
  };

  const deletePlan = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    await service.delete_plan(req.user!.id, planId);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Meal plan deleted",
    });
  };

  const addMeal = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const entry = await service.add_meal_to_plan(
      req.user!.id,
      planId,
      req.body as AddMealToPlanInput,
    );
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: entry });
  };

  const updateMeal = async (req: Request, res: Response) => {
    const { planId, entryId } = req.parsed.params as MealPlanEntryParamType;
    const entry = await service.update_plan_meal(
      req.user!.id,
      planId,
      entryId,
      req.body as UpdatePlanMealInput,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: entry });
  };

  const removeMeal = async (req: Request, res: Response) => {
    const { planId, entryId } = req.parsed.params as MealPlanEntryParamType;
    await service.remove_meal_from_plan(req.user!.id, planId, entryId);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Entry removed",
    });
  };

  const suggestMeals = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const suggestions = await service.suggest_meals_for_plan(
      req.user!.id,
      planId,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: suggestions });
  };

  const autofillPlan = async (req: Request, res: Response) => {
    const { planId } = req.parsed.params as MealPlanIdParamType;
    const plan = await service.autofill_plan(req.user!.id, planId);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: { plan } });
  };

  return {
    createPlan,
    getPlans,
    getPlanById,
    updatePlan,
    deletePlan,
    addMeal,
    updateMeal,
    removeMeal,
    suggestMeals,
    autofillPlan,
  };
}
