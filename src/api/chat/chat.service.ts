import { db } from "../../lib/db";
import { llm } from "../../lib/llm";
import { env } from "../../config/env";
import { AppError, NotFoundError } from "../../errors/app.error";
import { DateTime } from "luxon";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { AIReportReason } from "@prisma/client";

export class ChatService {
  async get_sessions(user_id: string, page: number, limit: number) {
    const [sessions, total] = await Promise.all([
      db.chatSession.findMany({
        where: { user_id },
        orderBy: { updated_at: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          title: true,
          created_at: true,
          updated_at: true,
          _count: { select: { interactions: true } },
        },
      }),
      db.chatSession.count({ where: { user_id } }),
    ]);
    return { sessions, total, page, limit };
  }

  async create_session(user_id: string, title?: string) {
    return db.chatSession.create({
      data: { user_id, title: title?.trim() || "New Chat" },
    });
  }

  async get_session(user_id: string, session_id: string) {
    const session = await db.chatSession.findFirst({
      where: { id: session_id, user_id },
    });
    if (!session) throw new NotFoundError("Session not found");
    return session;
  }

  async rename_session(user_id: string, session_id: string, title: string) {
    await this.get_session(user_id, session_id);
    return db.chatSession.update({
      where: { id: session_id },
      data: { title },
    });
  }

  async delete_session(user_id: string, session_id: string) {
    await this.get_session(user_id, session_id);
    await db.chatSession.delete({ where: { id: session_id } });
  }

  async get_session_messages(
    user_id: string,
    session_id: string,
    page: number,
    limit: number,
  ) {
    await this.get_session(user_id, session_id);
    const [interactions, total] = await Promise.all([
      db.aIInteraction.findMany({
        where: { session_id },
        orderBy: { created_at: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          user_message: true,
          ai_response: true,
          meal_id: true,
          is_reported: true,
          report_reason: true,
          created_at: true,
        },
      }),
      db.aIInteraction.count({ where: { session_id } }),
    ]);
    return { interactions, total, page, limit };
  }

  async report_interaction(
    user_id: string,
    interaction_id: string,
    reason: AIReportReason,
    details?: string,
  ) {
    const interaction = await db.aIInteraction.findFirst({
      where: { id: interaction_id, user_id },
    });
    if (!interaction) throw new NotFoundError("Interaction not found");
    if (interaction.is_reported) throw new AppError("Already reported", 409);

    return db.aIInteraction.update({
      where: { id: interaction_id },
      data: {
        is_reported: true,
        report_reason: reason,
        report_details: details ?? null,
      },
    });
  }

  private async build_system_prompt(user_id: string): Promise<string> {
    const user = await db.user.findUnique({
      where: { id: user_id },
      include: {
        profile: true,
        goals: true,
        allergies: { include: { allergy: true } },
      },
    });
    if (!user) throw new NotFoundError("User not found");

    const profile = user.profile;
    const goals = user.goals;
    const tz = profile?.time_zone ?? "UTC";
    const today = DateTime.now().setZone(tz).toISODate();

    const daily_log = today
      ? await db.dailyLog.findUnique({
          where: { user_id_date: { user_id, date: new Date(today) } },
        })
      : null;

    const lines: string[] = [
      "You are a personalized nutrition and fitness assistant embedded in a meal-tracking app.",
    ];

    if (profile) {
      const age = Math.floor(
        DateTime.now().diff(DateTime.fromJSDate(profile.date_of_birth), "years")
          .years,
      );
      lines.push(
        "",
        "## User Profile",
        `- Name: ${profile.name}`,
        `- Age: ${age} years old`,
        `- Gender: ${profile.gender.toLowerCase()}`,
        `- Height: ${profile.height} cm, Weight: ${profile.weight} kg`,
        `- Activity level: ${profile.activity_level.replace(/_/g, " ").toLowerCase()}`,
        `- Progress pace: ${profile.progress_pace.replace(/_/g, " ").toLowerCase()}`,
        ...(profile.cooking_skill
          ? [`- Cooking skill: ${profile.cooking_skill.toLowerCase()}`]
          : []),
      );
    }

    if (goals) {
      lines.push(
        "",
        "## Daily Nutrition Targets",
        `- Calories: ${goals.daily_calorie_target?.toFixed(0) ?? "not set"} kcal`,
        `- Protein: ${goals.daily_protein_target} g`,
        `- Carbs: ${goals.daily_carb_target} g`,
        `- Fat: ${goals.daily_fat_target} g`,
        ...(goals.goal_type
          ? [`- Goal: ${goals.goal_type.replace(/_/g, " ").toLowerCase()}`]
          : []),
        ...(goals.target_weight
          ? [`- Target weight: ${goals.target_weight} kg`]
          : []),
        ...(goals.dietary_type
          ? [`- Dietary preference: ${goals.dietary_type.toLowerCase()}`]
          : []),
      );
    }

    if (user.allergies.length > 0) {
      lines.push(
        "",
        "## Allergies",
        ...user.allergies.map(
          (a) => `- ${a.allergy.name} (severity: ${a.severity.toLowerCase()})`,
        ),
      );
    }

    if (daily_log) {
      lines.push(
        "",
        "## Today's Progress",
        `- Calories: ${daily_log.total_calories.toFixed(0)} / ${goals?.daily_calorie_target?.toFixed(0) ?? "?"} kcal`,
        `- Protein: ${daily_log.total_protein.toFixed(1)} g / ${goals?.daily_protein_target.toFixed(1) ?? "?"} g`,
        `- Carbs: ${daily_log.total_carbs.toFixed(1)} g / ${goals?.daily_carb_target.toFixed(1) ?? "?"} g`,
        `- Fat: ${daily_log.total_fat.toFixed(1)} g / ${goals?.daily_fat_target.toFixed(1) ?? "?"} g`,
        `- Water: ${daily_log.water_ml} ml`,
      );
    }

    lines.push(
      "",
      "Answer questions about recipes, cooking, nutrition, fitness, and general wellbeing. " +
        "Give advice personalized to this user's profile, goals, and allergies. " +
        "When a [DATABASE MEAL CONTEXT] block is included in the user message, use it to answer meal-specific questions accurately. " +
        "Be concise, friendly, and practical. Never recommend actions that contradict the user's allergies.",
    );

    return lines.join("\n");
  }

  private async build_meal_context(meal_id: string): Promise<string> {
    const meal = await db.meal.findUnique({
      where: { id: meal_id },
      include: {
        ingredients: { include: { ingredient: true } },
        tags: { include: { tag: true } },
      },
    });
    if (!meal) return "";

    const kcal = (
      meal.protein_grams * 4 +
      meal.carb_grams * 4 +
      meal.fat_grams * 9
    ).toFixed(0);
    const ingredient_lines = meal.ingredients.map(
      (mi) =>
        `  - ${mi.ingredient.name}: ${mi.quantity} ${mi.unit} (${mi.calories_contribution.toFixed(0)} kcal, protein ${mi.protein_contribution.toFixed(1)} g)`,
    );

    return [
      "",
      "[DATABASE MEAL CONTEXT]",
      `Name: ${meal.name}`,
      `Type: ${meal.type.toLowerCase()}`,
      `Serving: ${meal.serving_size} ${meal.serving_unit}`,
      `Nutrition per serving: ${kcal} kcal | protein ${meal.protein_grams} g | carbs ${meal.carb_grams} g | fat ${meal.fat_grams} g`,
      `Prep time: ${meal.estimated_time_to_prepare_min} min`,
      ...(meal.tags.length
        ? [`Tags: ${meal.tags.map((t) => t.tag.name).join(", ")}`]
        : []),
      ...(meal.description ? [`Description: ${meal.description}`] : []),
      "Ingredients:",
      ...ingredient_lines,
      ...(meal.recipe_instructions
        ? ["Instructions:", meal.recipe_instructions]
        : []),
      "[END MEAL CONTEXT]",
    ].join("\n");
  }

  async stream_response(params: {
    user_id: string;
    session_id: string;
    content: string;
    meal_id?: string;
    on_chunk: (chunk: string) => void;
  }): Promise<{ interaction_id: string; session_id: string }> {
    const { user_id, session_id, meal_id, on_chunk } = params;
    const content = params.content.trim();

    const [system_prompt, history, meal_context] = await Promise.all([
      this.build_system_prompt(user_id),
      db.aIInteraction.findMany({
        where: { session_id },
        orderBy: { created_at: "desc" },
        take: 20,
        select: { user_message: true, ai_response: true },
      }),
      meal_id ? this.build_meal_context(meal_id) : Promise.resolve(""),
    ]);

    history.reverse();

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: system_prompt },
    ];

    for (const turn of history) {
      messages.push({ role: "user", content: turn.user_message });
      messages.push({ role: "assistant", content: turn.ai_response });
    }

    messages.push({ role: "user", content: content + meal_context });

    const stream = await llm.chat.completions.create({
      model: env.llm.model,
      messages,
      stream: true,
    });

    let full_response = "";
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta?.content ?? "";
      if (text) {
        full_response += text;
        on_chunk(text);
      }
    }

    const [interaction] = await Promise.all([
      db.aIInteraction.create({
        data: {
          user_id,
          session_id,
          user_message: content,
          ai_response: full_response,
          meal_id: meal_id ?? null,
        },
      }),
      // Auto-title from first message; always bump updated_at
      db.chatSession
        .findUnique({
          where: { id: session_id },
          select: { title: true, _count: { select: { interactions: true } } },
        })
        .then((s) => {
          const is_first = s?._count.interactions === 0;
          const auto_title =
            is_first && s?.title === "New Chat"
              ? content.slice(0, 60).trimEnd() +
                (content.length > 60 ? "…" : "")
              : undefined;
          return db.chatSession.update({
            where: { id: session_id },
            data: {
              updated_at: new Date(),
              ...(auto_title ? { title: auto_title } : {}),
            },
          });
        }),
    ]);

    return { interaction_id: interaction.id, session_id };
  }
}
