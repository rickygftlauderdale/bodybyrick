import { expect, it } from "vitest";
import { changedRows } from "@/lib/programs";
it("saves only changed row ids without replacing untouched rows",()=>{
  const before=[{id:"one",reps_min:12},{id:"two",reps_min:10},{id:"removed",reps_min:8}];
  const next=[{id:"one",reps_min:12},{id:"two",reps_min:15},{id:"new",reps_min:7}];
  expect(changedRows(before,next)).toEqual({deleted:["removed"],inserted:[{id:"new",reps_min:7}],updated:[{id:"two",reps_min:15}]});
});