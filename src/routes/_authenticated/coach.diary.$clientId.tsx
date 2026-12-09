import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/AppShell";
import { FoodDiary } from "@/components/FoodDiary";
export const Route = createFileRoute("/_authenticated/coach/diary/$clientId")({ head: () => pageHead("Client food history", "Assigned-client food diary and daily nutrition history for Side Work."), component: Diary });
function Diary() { return <FoodDiary clientId={Route.useParams().clientId} />; }