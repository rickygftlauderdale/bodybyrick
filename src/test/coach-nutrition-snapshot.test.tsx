import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({data:{targetsSet:true,lastLog:"2026-11-19",loggedToday:true,values:{calories:400,protein:20,carbs:50,fat:10},targets:{calories:2000,protein:100,carbs:200,fat:50}} as any}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>({data:state.data})}));
vi.mock("@/lib/me",()=>({todayISO:()=>"2026-11-19",fmtDate:(s:string)=>s}));
import { CoachNutritionSnapshot } from "@/components/CoachNutritionSnapshot";
it("renders today's actual calories and macros against targets with last log",()=>{render(<CoachNutritionSnapshot clientId="client"/>);expect(screen.getByText("Targets set · Last diary 2026-11-19")).toBeTruthy();expect(screen.getByText("Calories: 400 / 2000 kcal")).toBeTruthy();expect(screen.getByText("Total carbs: 50 / 200 g")).toBeTruthy();});
it("renders no targets and no log without invented nutrition",()=>{state.data={targetsSet:false,lastLog:null,loggedToday:false};render(<CoachNutritionSnapshot clientId="client"/>);expect(screen.getByText("Targets not set · No diary yet")).toBeTruthy();expect(screen.getByText("No food logged today.")).toBeTruthy();});