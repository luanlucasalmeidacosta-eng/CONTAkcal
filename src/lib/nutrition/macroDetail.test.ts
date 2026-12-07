import { describe, expect, it } from "vitest";
import { breakdownByMeal, explainGoal, formatAmount } from "./macroDetail";

const at = (h: number) => ({ toDate: () => new Date(2026, 11, 7, h) });

const meals = [
  {
    id: "jantar",
    rawText: "arroz e frango",
    dishName: "Jantar",
    createdAt: at(20),
    items: [
      { name: "Frango", quantity: "150g", kcal: 240, protein: 45, carbs: 0, fat: 5 },
      { name: "Arroz", quantity: "200g", kcal: 260, protein: 5, carbs: 56, fat: 0.5 },
    ],
    totals: { kcal: 500, protein: 50, carbs: 56, fat: 5.5 },
  },
  {
    id: "cafe",
    rawText: "tapioca com queijo",
    createdAt: at(8),
    items: [
      { name: "Queijo", quantity: "30g", kcal: 90, protein: 6.6, carbs: 0.9, fat: 6.9 },
      { name: "Tapioca", quantity: "150g", kcal: 360, protein: 0, carbs: 88, fat: 0 },
    ],
    totals: { kcal: 450, protein: 6.6, carbs: 88.9, fat: 6.9 },
  },
];

describe("breakdownByMeal", () => {
  it("lista as refeições por horário com a parte de cada uma no total", () => {
    const b = breakdownByMeal(meals as never, "carbs");
    expect(b.total).toBeCloseTo(144.9);
    expect(b.meals.map((m) => m.id)).toEqual(["cafe", "jantar"]);
    expect(b.meals[0].name).toBe("tapioca com queijo");
    expect(b.meals[0].share).toBeCloseTo(88.9 / 144.9);
    expect(b.meals[0].items.map((i) => i.name)).toEqual(["Tapioca", "Queijo"]);
  });

  it("ranqueia os alimentos do dia e ignora os que não contribuem", () => {
    const b = breakdownByMeal(meals as never, "carbs");
    expect(b.topItems.map((i) => i.name)).toEqual(["Tapioca", "Arroz", "Queijo"]);
    expect(b.topItems[0].mealName).toBe("tapioca com queijo");
  });

  it("dia sem refeições", () => {
    expect(breakdownByMeal([], "protein")).toEqual({ total: 0, meals: [], topItems: [] });
  });
});

const user = {
  weightKg: 85,
  maintenanceCalorieGoal: 2700,
  dailyCalorieGoal: 2800,
  proteinGoal: 170,
  fatGoal: 85,
  phase: "bulking" as const,
  adjustmentKcal: 100,
};
const day = (dayIndex: number, kcal: number, carbs: number) => ({
  dayIndex,
  totals: { kcal, protein: 0, carbs, fat: 0 },
});

describe("explainGoal", () => {
  it("carbo: parte das calorias da fase, desconta proteína e gordura e redistribui na semana", () => {
    const e = explainGoal({
      ...user,
      macro: "carbs",
      dayIndexInWeek: 3,
      daysRemainingInWeek: 5,
      previousDays: [day(2, 0, 400), day(1, 0, 300)],
    });
    // (2800 − 170×4 − 85×9) / 4 = 338,75 → 339
    expect(e.dailyBase).toBe(339);
    expect(e.weekly).toBe(true);
    // (339×7 − 700) / 5 = 334,6
    expect(e.todayGoal).toBeCloseTo(334.6);
    expect(e.previousDays).toEqual([
      { dayIndex: 1, value: 300, vsBase: -39 },
      { dayIndex: 2, value: 400, vsBase: 61 },
    ]);
    const labels = e.steps.map((s) => s.label);
    expect(labels).toEqual([
      "Gasto de manutenção",
      "Ajuste da fase (Bulking)",
      "Calorias por dia",
      "− Proteína",
      "− Gordura",
      "Carbo por dia",
      "Meta da semana",
      "Consumido nos dias anteriores",
      "Saldo da semana",
      "Dias restantes (com hoje)",
      "Meta de hoje",
    ]);
    expect(e.steps[1].value).toBe("+100 kcal");
    expect(e.notes[0]).toContain("abaixo do normal");
  });

  it("calorias no 1º dia da semana: meta de hoje igual à diária", () => {
    const e = explainGoal({ ...user, macro: "kcal", dayIndexInWeek: 1, daysRemainingInWeek: 7, previousDays: [] });
    expect(e.todayGoal).toBe(2800);
    expect(e.steps.find((s) => s.label === "Consumido nos dias anteriores")?.hint).toBe("Hoje é o 1º dia da semana");
    expect(e.notes).toEqual([]);
  });

  it("proteína é meta fixa por dia, sem redistribuição", () => {
    const e = explainGoal({ ...user, macro: "protein", dayIndexInWeek: 4, daysRemainingInWeek: 4, previousDays: [] });
    expect(e.weekly).toBe(false);
    expect(e.todayGoal).toBe(170);
    expect(e.steps[0]).toMatchObject({ value: "170g", hint: "85 kg × 2 g por kg" });
  });

  it("explica carbo zerado quando as calorias não cobrem proteína e gordura", () => {
    const e = explainGoal({
      ...user,
      dailyCalorieGoal: 965,
      proteinGoal: 150,
      fatGoal: 75,
      macro: "carbs",
      dayIndexInWeek: 1,
      daysRemainingInWeek: 7,
      previousDays: [],
    });
    expect(e.dailyBase).toBe(0);
    expect(e.notes.join(" ")).toContain("não sobra nada para o carboidrato");
    expect(e.notes.join(" ")).toContain("saldo da semana já acabou");
  });
});

describe("formatAmount", () => {
  it("formata gramas e kcal em pt-BR", () => {
    expect(formatAmount(6.64, "fat")).toBe("6,6g");
    expect(formatAmount(338.75, "carbs")).toBe("339g");
    expect(formatAmount(1555.4, "kcal")).toBe("1.555 kcal");
  });
});
