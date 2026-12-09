import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/AppShell";
import { FoodDiary } from "@/components/FoodDiary";
export const Route = createFileRoute("/_authenticated/client/diary")({ head: () => pageHead("Food diary", "Your Side Work daily meals, USDA foods and nutrition totals."), component: FoodDiary });