import { expect, it } from "vitest";
import { currentBoardRows, workoutCounts, workoutDayLabel, nutritionSnapshot } from "@/lib/coach-dashboard";
import { RICK_ID } from "@/lib/self-training";
it("counts today's assigned workouts and overdue only", () => {
 expect(workoutCounts([{client_id:"a",status:"assigned",scheduled_date:"2026-11-19"},{client_id:"a",status:"assigned",scheduled_date:"2026-11-18"},{client_id:"a",status:"skipped",scheduled_date:"2026-11-18"}],"a","2026-11-19")).toEqual({today:1,overdue:1});
 expect(workoutCounts([],"a","2026-11-19")).toEqual({today:0,overdue:0});
});
it("filters every inbox row type to current non-self clients", () => {
 const links=[{client_id:"a",status:"active"},{client_id:"b",status:"leaving"},{client_id:"removed",status:"declined"},{client_id:RICK_ID,status:"active"}];
 const rows=["a","b","removed","absent",RICK_ID].map(client_id=>({client_id}));
 expect(currentBoardRows(rows,links)).toEqual([{client_id:"a"},{client_id:"b"}]);
});
it("labels today and overdue without marking future dates",()=>{expect(workoutDayLabel("2026-11-19","2026-11-19")).toBe("Today");expect(workoutDayLabel("2026-11-18","2026-11-19")).toBe("Overdue");expect(workoutDayLabel("2026-11-20","2026-11-19")).toBeNull();});
it("snapshot preserves targets, latest date and actual daily totals",()=>{
 const targets={calories:2000,protein:100,carbs:200,fat:50};
 expect(nutritionSnapshot([{diary_date:"2026-11-18",calories:500,protein:20,carbs:60,fat:10},{diary_date:"2026-11-19",calories:200,protein:10,carbs:30,fat:5}],targets,"2026-11-19")).toEqual({targetsSet:true,lastLog:"2026-11-19",loggedToday:true,values:{calories:200,protein:10,carbs:30,fat:5},incomplete:false});
 expect(nutritionSnapshot([],null,"2026-11-19")).toMatchObject({targetsSet:false,lastLog:null,loggedToday:false});
 expect(nutritionSnapshot([],{calories:null,protein:0,carbs:null,fat:null},"2026-11-19").targetsSet).toBe(true);
});