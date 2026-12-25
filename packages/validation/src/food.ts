import { z } from "zod";
import { localDateSchema } from "./common.ts";

export const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};

export const FOOD_SOURCES = ["usda", "off", "user"] as const;
export type FoodSource = (typeof FOOD_SOURCES)[number];
/** Said in words on every item, so trust never depends on colour. */
export const FOOD_SOURCE_LABEL: Record<FoodSource, string> = {
  usda: "USDA FoodData Central",
  off: "Open Food Facts",
  user: "My food",
};

/** Food logs per day that earn XP. */
export const FOOD_XP_PER_DAY = 5;

const grams = z.number().min(0).max(1000);
const optGrams = grams.nullable().optional();

export const foodSearchQuery = z.object({ q: z.string().trim().max(80).default("") });
export const foodDayQuery = z.object({ date: localDateSchema });

export const customFoodInput = z.object({
  name: z.string().trim().min(1, "Give it a name").max(80),
  servingLabel: z.string().trim().min(1, "Say what one serving is, for example 1 bowl").max(40),
  kcal: z.number().min(0).max(5000),
  protein: optGrams,
  carbs: optGrams,
  fat: optGrams,
});
export const customFoodUpdate = customFoodInput.partial();

export const foodLogInput = z.object({
  date: localDateSchema,
  meal: z.enum(MEALS),
  foodId: z.uuid(),
  /** A dataset portion; null means quantity is grams (per-100 g foods) or servings (per-serving foods). */
  portionId: z.uuid().nullable().default(null),
  quantity: z.number().positive("Enter an amount").max(5000),
});
export const foodLogUpdate = z.object({
  meal: z.enum(MEALS).optional(),
  portionId: z.uuid().nullable().optional(),
  quantity: z.number().positive("Enter an amount").max(5000).optional(),
});
export const foodCopyInput = z
  .object({ from: localDateSchema, to: localDateSchema })
  .refine((v) => v.from !== v.to, { message: "Pick a different day", path: ["from"] });

const goal = (max: number) => z.number().int().min(0).max(max).nullable();
export const foodSettingsInput = z.object({
  calorieGoal: goal(10000),
  proteinGoal: goal(1000),
  carbsGoal: goal(2000),
  fatGoal: goal(1000),
});

export type CustomFoodInput = z.infer<typeof customFoodInput>;
export type FoodLogInput = z.infer<typeof foodLogInput>;
export type FoodSettingsInput = z.infer<typeof foodSettingsInput>;

export type Nutrition = { kcal: number; protein: number | null; carbs: number | null; fat: number | null };
type FoodValues = Nutrition & { basis: string };

/**
 * Nutrition for an amount of a food. per_100g foods take grams; per_serving foods take servings.
 * Unknown macros stay null (never 0), so a total never claims more certainty than its parts.
 */
export function scaleNutrition(food: FoodValues, amount: number): Nutrition {
  const f = food.basis === "per_100g" ? amount / 100 : amount;
  const r = (v: number | null) => (v == null ? null : Math.round(v * f * 10) / 10);
  return {
    kcal: Math.round(food.kcal * f * 10) / 10,
    protein: r(food.protein),
    carbs: r(food.carbs),
    fat: r(food.fat),
  };
}

/** "1.5", "2", "0.25": quantities read like a person wrote them. */
export const qtyText = (n: number) => String(Math.round(n * 100) / 100);

/** EAN-8, UPC-A, EAN-13, GTIN-14: digits only, so the lookup URL can't be steered. */
export const barcodeParam = z.object({ code: z.string().regex(/^\d{8,14}$/, "A barcode is 8 to 14 digits") });
export const foodWeekQuery = z.object({ end: localDateSchema });
export const savedMealInput = z.object({
  name: z.string().trim().min(1, "Give it a name").max(60),
  /** The day and meal whose items become the saved meal. */
  date: localDateSchema,
  meal: z.enum(MEALS),
});
export const savedMealLog = z.object({ date: localDateSchema, meal: z.enum(MEALS) });
export const repeatLogInput = z.object({ date: localDateSchema, meal: z.enum(MEALS) });
