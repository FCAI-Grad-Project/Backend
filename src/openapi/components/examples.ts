/**
 * Realistic example payloads for the `data` field of API responses, derived
 * from the Prisma models. Passed as the second argument to `successResponse`
 * so the Swagger UI shows a concrete body instead of the generic skeleton.
 *
 * These are illustrative — IDs are fake cuids and values are representative.
 */

/** Pagination metadata produced by `buildMeta` (utils/paginate.ts). */
export const metaExample = {
  total: 42,
  page: 1,
  limit: 10,
  total_pages: 5,
  has_next: true,
  has_prev: false,
};

// --- Users ----------------------------------------------------------------

export const userProfileExample = {
  id: "clh7x9a2k0000xyz1abcd2efg",
  email: "jane@example.com",
  account_status: "ACTIVE",
  role: "USER",
  created_at: "2025-01-12T09:30:00.000Z",
  profile: {
    name: "Jane Doe",
    image_key: "avatars/clh7x9a2k0000.jpg",
    gender: "FEMALE",
    date_of_birth: "1996-04-22T00:00:00.000Z",
    height: 168,
    weight: 63.5,
    waist_cm: 74,
    activity_level: "MODERATELY_ACTIVE",
    progress_pace: "BALANCED",
    cooking_skill: "INTERMEDIATE",
    body_type: "AVERAGE",
    time_zone: "Africa/Cairo",
  },
};

export const settingsExample = {
  breakfast_reminder: true,
  breakfast_time: "08:00",
  lunch_reminder: false,
  lunch_time: "12:00",
  dinner_reminder: true,
  dinner_time: "19:30",
  water_goal_ml: 2500,
  water_cup_size_ml: 250,
  updated_at: "2025-06-10T18:05:00.000Z",
};

export const waterSettingsExample = {
  water_goal_ml: 2500,
  water_cup_size_ml: 250,
};

export const allergiesExample = [
  { allergy_id: "clalg0001peanut", name: "Peanuts", severity: "HIGH" },
  { allergy_id: "clalg0002lactose", name: "Lactose", severity: "MEDIUM" },
];

export const preferencesExample = [
  { ingredient_id: "cling0001cilantro", name: "Cilantro", is_disliked: true },
  { ingredient_id: "cling0002olives", name: "Olives", is_disliked: true },
];

// --- Goals ----------------------------------------------------------------

export const goalsExample = {
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  daily_protein_target: 130,
  daily_carb_target: 210,
  daily_fat_target: 60,
  daily_calorie_target: 1900,
  goal_type: "LOSE_WEIGHT",
  target_weight: 58,
  start_weight: 63.5,
  dietary_type: "BALANCED",
  tdee_estimate: 2150,
  adaptation_confidence: 35,
  updated_at: "2025-06-10T18:05:00.000Z",
};

export const goalsStatusExample = {
  tdee_estimate: 2150,
  adaptation_confidence: 35,
  last_adapted_at: "2025-06-08T06:00:00.000Z",
  adaptation_offset: -120,
  plateau_detected_at: null,
  on_track: true,
};

// --- Meals ----------------------------------------------------------------

export const mealExample = {
  id: "clmeal0001grilledchx",
  name: "Grilled Chicken & Rice Bowl",
  description: "Lean grilled chicken breast over brown rice with steamed broccoli.",
  image_key: "meals/clmeal0001.jpg",
  type: "LUNCH",
  protein_grams: 42,
  carb_grams: 55,
  fat_grams: 12,
  serving_size: 1,
  serving_unit: "bowl",
  estimated_time_to_prepare_min: 25,
  recipe_instructions: "1. Season and grill the chicken. 2. Cook the rice. 3. Steam broccoli and combine.",
  created_by: "clh7x9a2k0000xyz1abcd2efg",
  created_at: "2025-05-20T14:00:00.000Z",
  updated_at: "2025-05-20T14:00:00.000Z",
  ingredients: [
    { ingredient_id: "cling0010chicken", name: "Chicken breast", quantity: 200, unit: "g" },
    { ingredient_id: "cling0011rice", name: "Brown rice", quantity: 150, unit: "g" },
  ],
  tags: [{ tag_id: "cltag0001highprotein", name: "High Protein" }],
};

export const mealListExample = {
  meals: [mealExample],
  meta: metaExample,
};

export const tagExample = {
  id: "cltag0001highprotein",
  name: "High Protein",
  description: "Meals with 30g+ of protein per serving.",
};

export const mealNoteExample = {
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  meal_id: "clmeal0001grilledchx",
  note: "Add extra chili flakes next time.",
  updated_at: "2025-06-11T20:00:00.000Z",
};

// --- Ingredients ----------------------------------------------------------

export const ingredientExample = {
  id: "cling0010chicken",
  name: "Chicken breast",
  emoji: "🍗",
  image_key: "ingredients/cling0010.jpg",
  barcode: "6221031492019",
  brand: null,
  protein_per_100g: 31,
  fat_per_100g: 3.6,
  carbs_per_100g: 0,
  calories_per_100g: 165,
  fiber_per_100g: 0,
  ingredient_type_id: "clingtype0001poultry",
  created_by: "clh7x9a2k0000xyz1abcd2efg",
};

export const ingredientListExample = {
  ingredients: [ingredientExample],
  meta: metaExample,
};

export const portionExample = {
  id: "clportion0001",
  ingredient_id: "cling0010chicken",
  unit: "pcs",
  label: "Piece",
  gram_weight: 120,
};

export const alternativesExample = [
  { ingredient_id: "cling0012turkey", name: "Turkey breast" },
  { ingredient_id: "cling0013tofu", name: "Firm tofu" },
];

// --- Daily Logs -----------------------------------------------------------

export const dailyLogExample = {
  id: "cllog0001",
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  date: "2025-06-04",
  total_calories: 1820,
  total_carbs: 198,
  total_fat: 58,
  total_protein: 128,
  total_fiber: 24,
  water_ml: 1750,
  meals: [
    {
      id: "cllogmeal0001",
      meal_id: "clmeal0001grilledchx",
      meal_type: "LUNCH",
      portion_multiplier: 1,
      meal: { name: "Grilled Chicken & Rice Bowl" },
    },
  ],
  ingredients: [],
};

export const dailyLogListExample = {
  logs: [
    {
      id: "cllog0001",
      date: "2025-06-04",
      total_calories: 1820,
      total_protein: 128,
      total_carbs: 198,
      total_fat: 58,
      water_ml: 1750,
    },
  ],
  meta: metaExample,
};

export const mealEntryExample = {
  id: "cllogmeal0001",
  daily_log_id: "cllog0001",
  meal_id: "clmeal0001grilledchx",
  meal_type: "LUNCH",
  portion_multiplier: 1,
};

export const ingredientEntryExample = {
  id: "clloging0001",
  daily_log_id: "cllog0001",
  ingredient_id: "cling0010chicken",
  type: "LUNCH",
  quantity: 200,
  unit: "g",
};

export const bodyMeasurementExample = {
  id: "clbody0001",
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  recorded_at: "2025-06-04",
  weight_kg: 63.5,
  height_cm: 168,
  waist_cm: 74,
  bmi: 22.5,
  rfm: 28.1,
  lbm_kg: 45.6,
  bmr: 1390,
  tdee: 2150,
  ibw_kg: 60,
};

export const bodyMeasurementListExample = {
  measurements: [bodyMeasurementExample],
  meta: metaExample,
};

export const waterExample = {
  date: "2025-06-04",
  water_ml: 1750,
  water_goal_ml: 2500,
};

export const logImageExample = {
  id: "climg0001",
  image_key: "logs/climg0001.jpg",
  ai_meal_info: { name: "Caesar Salad", confidence: 0.82 },
  nutrition_info: { calories: 380, protein: 12, carbs: 18, fat: 28 },
  matched_meal_id: null,
  created_at: "2025-06-04T13:20:00.000Z",
};

// --- Meal Plans -----------------------------------------------------------

export const mealPlanExample = {
  id: "clplan0001",
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  description: "Cutting week 1",
  start_date: "2025-06-02T00:00:00.000Z",
  end_date: "2025-06-08T00:00:00.000Z",
  created_at: "2025-06-01T10:00:00.000Z",
  meals: [
    {
      id: "clplanmeal0001",
      meal_id: "clmeal0001grilledchx",
      planned_date: "2025-06-02",
      meal_type: "LUNCH",
      meal: { name: "Grilled Chicken & Rice Bowl" },
    },
  ],
};

export const mealPlanListExample = {
  plans: [
    {
      id: "clplan0001",
      description: "Cutting week 1",
      start_date: "2025-06-02T00:00:00.000Z",
      end_date: "2025-06-08T00:00:00.000Z",
    },
  ],
  meta: metaExample,
};

export const planMealEntryExample = {
  id: "clplanmeal0001",
  meal_plan_id: "clplan0001",
  meal_id: "clmeal0001grilledchx",
  planned_date: "2025-06-02",
  meal_type: "LUNCH",
};

export const mealSuggestionsExample = {
  "2025-06-02": {
    BREAKFAST: [
      { id: "clmeal0020oats", name: "Overnight Oats", protein_grams: 18, carb_grams: 45, fat_grams: 9 },
    ],
    DINNER: [
      { id: "clmeal0021salmon", name: "Baked Salmon & Greens", protein_grams: 38, carb_grams: 12, fat_grams: 22 },
    ],
  },
};

// --- Chat -----------------------------------------------------------------

export const chatSessionExample = {
  id: "clchat0001",
  user_id: "clh7x9a2k0000xyz1abcd2efg",
  title: "Meal ideas for cutting",
  created_at: "2025-06-10T19:00:00.000Z",
  updated_at: "2025-06-10T19:15:00.000Z",
};

export const chatSessionListExample = {
  sessions: [chatSessionExample],
  meta: metaExample,
};

export const chatMessagesExample = {
  messages: [
    {
      id: "clint0001",
      session_id: "clchat0001",
      user_message: "Give me a high-protein breakfast under 400 kcal.",
      ai_response: "Try Greek yogurt with berries and a scoop of whey — about 350 kcal and 35g protein.",
      is_reported: false,
      created_at: "2025-06-10T19:01:00.000Z",
    },
  ],
  meta: metaExample,
};

// --- Auth -----------------------------------------------------------------

export const authTokensExample = {
  access_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjbGg3eDlhMmswMDAwIn0.s1gnatur3",
  refresh_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ0eXBlIjoicmVmcmVzaCJ9.r3fr3sh",
  user: { id: "clh7x9a2k0000xyz1abcd2efg", email: "jane@example.com", role: "USER" },
};

export const accessTokenExample = {
  access_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjbGg3eDlhMmswMDAwIn0.s1gnatur3",
};

// --- Devices --------------------------------------------------------------

export const deviceTokenExample = {
  id: "cldev0001",
  token: "fcm_eXampLe_t0ken_aBcdEf123456",
  platform: "android",
  created_at: "2025-06-10T19:00:00.000Z",
};

// --- Analytics ------------------------------------------------------------

export const userStatsExample = {
  range: { from: "2025-05-01", to: "2025-06-04" },
  avg_calories: 1875,
  avg_protein: 124,
  avg_carbs: 205,
  avg_fat: 61,
  days_logged: 28,
  avg_water_ml: 2010,
  weight_change_kg: -1.4,
  goal_adherence_pct: 86,
};

// --- Admin ----------------------------------------------------------------

export const adminStatsExample = {
  total_users: 1280,
  active_users: 1102,
  suspended_users: 14,
  total_meals: 5430,
  public_meals: 890,
  pending_meals: 23,
  open_reports: 7,
  meals_logged_today: 412,
};

export const adminUserListExample = {
  users: [
    {
      id: "clh7x9a2k0000xyz1abcd2efg",
      email: "jane@example.com",
      role: "USER",
      account_status: "ACTIVE",
      created_at: "2025-01-12T09:30:00.000Z",
      profile: { name: "Jane Doe" },
    },
  ],
  meta: metaExample,
};

export const adminUserDetailExample = {
  ...userProfileExample,
  goals: goalsExample,
  settings: settingsExample,
  _count: { daily_logs: 96, created_meals: 12, mealReports: 1 },
};

export const adminUserStatsExample = {
  days_logged: 96,
  meals_created: 12,
  current_streak: 5,
  last_active: "2025-06-15T20:11:00.000Z",
};

export const sessionListExample = [
  {
    id: "clsess0001",
    created_at: "2025-06-15T08:00:00.000Z",
    expires_at: "2025-06-22T08:00:00.000Z",
    used_at: "2025-06-15T08:00:00.000Z",
  },
];

export const ingredientTypeExample = {
  id: "clingtype0001poultry",
  name: "Poultry",
  description: "Chicken, turkey, and other poultry.",
};

export const allergyCatalogExample = {
  id: "clalg0001peanut",
  name: "Peanuts",
  description: "Tree-nut and peanut allergy advisory.",
};

export const mealReportListExample = {
  reports: [
    {
      user_id: "clh7x9a2k0000xyz1abcd2efg",
      meal_id: "clmeal0001grilledchx",
      type: "WRONG_MACROS",
      reason: "Calories look too low for this portion.",
      status: "PENDING",
      created_at: "2025-06-12T11:00:00.000Z",
      meal: { name: "Grilled Chicken & Rice Bowl" },
    },
  ],
  meta: metaExample,
};

export const aiReportListExample = {
  interactions: [
    {
      id: "clint0002",
      user_id: "clh7x9a2k0000xyz1abcd2efg",
      report_reason: "WRONG_INFORMATION",
      report_details: "Suggested an unsafe calorie target.",
      user_message: "How low can I cut calories?",
      ai_response: "You could try 800 kcal/day...",
      created_at: "2025-06-13T09:00:00.000Z",
    },
  ],
  meta: metaExample,
};

export const auditLogListExample = {
  logs: [
    {
      id: "claudit0001",
      admin_id: "cladmin0001",
      action: "MEAL_APPROVED",
      resource_type: "Meal",
      resource_id: "clmeal0001grilledchx",
      resource_label: "Grilled Chicken & Rice Bowl",
      ip: "197.54.10.22",
      created_at: "2025-06-14T15:30:00.000Z",
    },
  ],
  meta: metaExample,
};

export const emailHistoryListExample = {
  emails: [
    {
      id: "clemail0001",
      subject: "Weekly progress summary",
      target: "ACTIVE",
      recipient_count: 1102,
      status: "SENT",
      created_by: "cladmin0001",
      sent_at: "2025-06-14T07:00:00.000Z",
    },
  ],
  meta: metaExample,
};

export const userGrowthExample = {
  granularity: "daily",
  points: [
    { date: "2025-06-01", new_users: 18, total_users: 1240 },
    { date: "2025-06-02", new_users: 22, total_users: 1262 },
  ],
};

export const mealDistributionExample = [
  { type: "BREAKFAST", count: 1320 },
  { type: "LUNCH", count: 1810 },
  { type: "DINNER", count: 1700 },
  { type: "SNACK", count: 600 },
];

export const dailyActiveExample = {
  points: [
    { date: "2025-06-13", active_users: 980 },
    { date: "2025-06-14", active_users: 1012 },
  ],
};

export const recentActivityExample = [
  { type: "USER_CREATED", label: "Jane Doe registered", created_at: "2025-06-15T20:00:00.000Z" },
  { type: "MEAL_APPROVED", label: "Grilled Chicken & Rice Bowl approved", created_at: "2025-06-15T19:40:00.000Z" },
];

export const publicMealsAnalyticsExample = {
  total_public: 890,
  approved: 867,
  auto_approved: 540,
  pending: 23,
};

export const topReportedMealsExample = [
  { meal_id: "clmeal0001grilledchx", name: "Grilled Chicken & Rice Bowl", report_count: 4 },
  { meal_id: "clmeal0030pizza", name: "Homemade Pizza", report_count: 3 },
];

export const broadcastResultExample = { sent: 1102 };

// --- Food Detection -------------------------------------------------------

export const detectionPendingExample = {
  id: "cldetect0001abcdef",
  user_id: "cluser0001janedoe",
  image_key: "logs/cluser0001/2025-06-15-plate.jpg",
  status: "pending",
  error_msg: null,
  ml_response: null,
  items: [],
  created_at: "2025-06-15T10:00:00.000Z",
  completed_at: null,
};

export const detectionCompletedExample = {
  id: "cldetect0001abcdef",
  user_id: "cluser0001janedoe",
  image_key: "logs/cluser0001/2025-06-15-plate.jpg",
  status: "completed",
  error_msg: null,
  ml_response: {
    items: [
      {
        name: "koshari",
        confidence: 91.2,
        mode: "weight",
        amount: 320,
        unit: "g",
        cal_per_100g: 125,
        calories: 400,
        grams: 320,
        protein_g: 14.4,
        fat_g: 6.4,
        carbs_g: 83.2,
        area_pct: 45.2,
        count: 1,
        estimation_method: "area",
      },
    ],
    total_calories: 400,
    total_grams: 320,
    total_protein_g: 14.4,
    total_fat_g: 6.4,
    total_carbs_g: 83.2,
    estimation_quality: "medium",
    requires_portion_confirmation: true,
  },
  items: [
    {
      id: "clitem0001abcdef",
      detection_id: "cldetect0001abcdef",
      raw_name: "koshari",
      confidence: 91.2,
      mode: "weight",
      amount: 320,
      unit: "g",
      calories: 400,
      grams: 320,
      protein_g: 14.4,
      fat_g: 6.4,
      carbs_g: 83.2,
      area_pct: 45.2,
      count: 1,
      estimation_method: "area",
      ingredient_id: null,
      meal_id: "clmeal0009koshari",
      ingredient: null,
      meal: {
        id: "clmeal0009koshari",
        name: "Koshari",
        image_key: null,
        serving_size: 450,
        serving_unit: "g",
      },
    },
  ],
  created_at: "2025-06-15T10:00:00.000Z",
  completed_at: "2025-06-15T10:00:08.000Z",
};

export const detectionHistoryExample = {
  detections: [detectionCompletedExample, detectionPendingExample],
  meta: metaExample,
};
