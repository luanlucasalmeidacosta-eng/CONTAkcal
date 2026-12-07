import type { MealDoc, MealTotals } from "@/lib/firestore/types";
import { calculateCarbGoal } from "./dri";
import { PHASE_LABELS, resolvePhaseDeltaKcal, type Phase, type RecompIntent } from "./phase";

/**
 * Detalhamento de cada indicador da tela Hoje (proteína, calorias, carbo,
 * gordura): de quais refeições e alimentos veio o consumo do dia e como a
 * meta de hoje foi calculada (condicionamento semanal).
 */

export type MacroKey = keyof MealTotals;

export const MACRO_LABELS: Record<MacroKey, string> = {
  kcal: "Calorias",
  protein: "Proteína",
  carbs: "Carboidrato",
  fat: "Gordura",
};

export const MACRO_UNITS: Record<MacroKey, string> = {
  kcal: "kcal",
  protein: "g",
  carbs: "g",
  fat: "g",
};

/** Número em pt-BR: inteiro a partir de 10, uma casa decimal abaixo disso. */
export function formatAmount(value: number, macro: MacroKey): string {
  const rounded = Math.abs(value) >= 10 || macro === "kcal" ? Math.round(value) : Math.round(value * 10) / 10;
  const text = rounded.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return MACRO_UNITS[macro] === "kcal" ? `${text} kcal` : `${text}g`;
}

// ---------------------------------------------------------------------------
// De onde veio: refeições e alimentos do dia
// ---------------------------------------------------------------------------

export interface MacroItemSource {
  name: string;
  quantity: string;
  value: number;
}

export interface MacroMealSource {
  id: string;
  name: string;
  at: Date | null;
  value: number;
  /** Fração do total do dia (0-1). */
  share: number;
  /** Alimentos da refeição, do que mais contribuiu para o que menos. */
  items: MacroItemSource[];
}

export interface MacroBreakdown {
  total: number;
  /** Refeições em ordem de horário. */
  meals: MacroMealSource[];
  /** Todos os alimentos do dia, do maior para o menor (só os que contribuem). */
  topItems: (MacroItemSource & { mealName: string })[];
}

type MealLike = MealDoc & { id: string };

function mealDate(meal: MealLike): Date | null {
  const raw = meal.createdAt as { toDate?: () => Date } | Date | null | undefined;
  if (raw instanceof Date) return raw;
  return raw?.toDate?.() ?? null;
}

function mealName(meal: MealLike): string {
  return meal.dishName?.trim() || meal.rawText?.trim() || "Refeição";
}

export function breakdownByMeal(meals: MealLike[], macro: MacroKey): MacroBreakdown {
  const total = meals.reduce((acc, m) => acc + (m.totals?.[macro] ?? 0), 0);

  const sources: MacroMealSource[] = meals.map((meal) => {
    const value = meal.totals?.[macro] ?? 0;
    const items = (meal.items ?? [])
      .map((it) => ({ name: it.name, quantity: it.quantity, value: it[macro] ?? 0 }))
      .sort((a, b) => b.value - a.value);
    return {
      id: meal.id,
      name: mealName(meal),
      at: mealDate(meal),
      value,
      share: total > 0 ? value / total : 0,
      items,
    };
  });

  sources.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));

  const topItems = sources
    .flatMap((s) => s.items.map((it) => ({ ...it, mealName: s.name })))
    .filter((it) => it.value > 0)
    .sort((a, b) => b.value - a.value);

  return { total, meals: sources, topItems };
}

// ---------------------------------------------------------------------------
// Como a meta de hoje foi calculada
// ---------------------------------------------------------------------------

export interface GoalStep {
  label: string;
  value: string;
  hint?: string;
  emphasized?: boolean;
}

export interface GoalExplanationInput {
  macro: MacroKey;
  weightKg?: number;
  maintenanceCalorieGoal?: number;
  dailyCalorieGoal?: number;
  proteinGoal?: number;
  fatGoal?: number;
  phase?: Phase;
  adjustmentKcal?: number;
  recompIntent?: RecompIntent | null;
  dayIndexInWeek: number;
  daysRemainingInWeek: number;
  /** Consumo de cada dia anterior da semana (dia 1 até ontem). */
  previousDays: { dayIndex: number; totals: MealTotals }[];
}

export interface GoalExplanation {
  /** Meta base por dia, antes do condicionamento semanal. */
  dailyBase: number;
  /** Meta de hoje, como aparece na tela inicial. */
  todayGoal: number;
  /** true quando a meta de hoje vem da redistribuição semanal (calorias, carbo, gordura). */
  weekly: boolean;
  steps: GoalStep[];
  /** Consumo dia a dia da semana, para a tabela de condicionamento. */
  previousDays: { dayIndex: number; value: number; vsBase: number }[];
  notes: string[];
}

function dailyBaseFor(input: GoalExplanationInput): number {
  switch (input.macro) {
    case "kcal":
      return input.dailyCalorieGoal ?? 0;
    case "protein":
      return input.proteinGoal ?? 0;
    case "fat":
      return input.fatGoal ?? 0;
    case "carbs":
      if (!input.dailyCalorieGoal || !input.proteinGoal || !input.fatGoal) return 0;
      return calculateCarbGoal(input.dailyCalorieGoal, input.proteinGoal, input.fatGoal);
  }
}

function signed(value: number): string {
  const text = Math.round(Math.abs(value)).toLocaleString("pt-BR");
  return value < 0 ? `−${text}` : `+${text}`;
}

function baseSteps(input: GoalExplanationInput, base: number): GoalStep[] {
  const { macro, weightKg } = input;
  const weight = weightKg ? `${weightKg.toLocaleString("pt-BR")} kg` : "seu peso";

  if (macro === "protein") {
    return [{ label: "Proteína por dia", value: formatAmount(base, macro), hint: `${weight} × 2 g por kg` }];
  }
  if (macro === "fat") {
    return [{ label: "Gordura por dia", value: formatAmount(base, macro), hint: `${weight} × 1 g por kg` }];
  }

  const steps: GoalStep[] = [];
  if (input.maintenanceCalorieGoal) {
    steps.push({
      label: "Gasto de manutenção",
      value: formatAmount(input.maintenanceCalorieGoal, "kcal"),
      hint: "Estimativa de energia diária (DRI 2023)",
    });
  }
  if (input.phase) {
    const delta = resolvePhaseDeltaKcal({
      phase: input.phase,
      adjustmentKcal: input.adjustmentKcal,
      recompIntent: input.recompIntent ?? undefined,
    });
    steps.push({
      label: `Ajuste da fase (${PHASE_LABELS[input.phase]})`,
      value: delta === 0 ? "0 kcal" : `${signed(delta)} kcal`,
    });
  }
  const dailyKcal = input.dailyCalorieGoal ?? 0;
  steps.push({ label: "Calorias por dia", value: formatAmount(dailyKcal, "kcal") });

  if (macro === "carbs") {
    const proteinKcal = (input.proteinGoal ?? 0) * 4;
    const fatKcal = (input.fatGoal ?? 0) * 9;
    steps.push(
      {
        label: "− Proteína",
        value: `${Math.round(proteinKcal).toLocaleString("pt-BR")} kcal`,
        hint: `${formatAmount(input.proteinGoal ?? 0, "protein")} × 4 kcal`,
      },
      {
        label: "− Gordura",
        value: `${Math.round(fatKcal).toLocaleString("pt-BR")} kcal`,
        hint: `${formatAmount(input.fatGoal ?? 0, "fat")} × 9 kcal`,
      },
      {
        label: "Carbo por dia",
        value: formatAmount(base, macro),
        hint: "Calorias que sobram ÷ 4 kcal por grama",
      },
    );
  }
  return steps;
}

export function explainGoal(input: GoalExplanationInput): GoalExplanation {
  const { macro } = input;
  const base = dailyBaseFor(input);
  const steps = baseSteps(input, base);
  const notes: string[] = [];

  const previousDays = input.previousDays
    .slice()
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((d) => ({ dayIndex: d.dayIndex, value: d.totals[macro] ?? 0, vsBase: (d.totals[macro] ?? 0) - base }));

  // Proteína é meta fixa por dia: não entra na redistribuição semanal.
  if (macro === "protein") {
    steps.push({ label: "Meta de hoje", value: formatAmount(base, macro), emphasized: true });
    notes.push("A proteína é uma meta fixa por dia: o que sobra ou falta num dia não passa para os outros.");
    return { dailyBase: base, todayGoal: base, weekly: false, steps, previousDays, notes };
  }

  const weeklyGoal = base * 7;
  const consumedBefore = previousDays.reduce((acc, d) => acc + d.value, 0);
  const remaining = weeklyGoal - consumedBefore;
  const days = Math.max(input.daysRemainingInWeek, 0);
  const todayGoal = days > 0 ? remaining / days : 0;

  steps.push(
    { label: "Meta da semana", value: formatAmount(weeklyGoal, macro), hint: "Meta por dia × 7" },
    {
      label: "Consumido nos dias anteriores",
      value: formatAmount(consumedBefore, macro),
      hint:
        input.dayIndexInWeek <= 1
          ? "Hoje é o 1º dia da semana"
          : `Dia 1 ao dia ${input.dayIndexInWeek - 1} da semana`,
    },
    { label: "Saldo da semana", value: formatAmount(remaining, macro) },
    {
      label: "Dias restantes (com hoje)",
      value: `${days}`,
      hint: `Hoje é o dia ${input.dayIndexInWeek} de 7`,
    },
    { label: "Meta de hoje", value: formatAmount(todayGoal, macro), hint: "Saldo da semana ÷ dias restantes", emphasized: true },
  );

  if (base <= 0 && macro === "carbs") {
    notes.push(
      "As calorias por dia não cobrem a proteína e a gordura, então não sobra nada para o carboidrato.",
    );
  }
  const diff = todayGoal - base;
  if (input.dayIndexInWeek > 1 && Math.abs(diff) >= (macro === "kcal" ? 1 : 0.5)) {
    notes.push(
      diff < 0
        ? `Hoje a meta está ${formatAmount(-diff, macro)} abaixo do normal porque nos dias anteriores você consumiu mais que a meta diária.`
        : `Hoje a meta está ${formatAmount(diff, macro)} acima do normal porque nos dias anteriores você consumiu menos que a meta diária.`,
    );
  }
  if (todayGoal <= 0) {
    notes.push("O saldo da semana já acabou: qualquer consumo hoje fica acima da meta.");
  }

  return { dailyBase: base, todayGoal, weekly: true, steps, previousDays, notes };
}
