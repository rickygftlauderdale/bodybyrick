import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoodDiary } from "@/components/FoodDiary";
const { api, viewState } = vi.hoisted(()=>({viewState:{self:false},api:{getDiary:vi.fn(),searchFood:vi.fn(),getFood:vi.fn(),saveFood:vi.fn(),copyMeal:vi.fn(),deleteFood:vi.fn(),favoriteFood:vi.fn(),lookupBarcode:vi.fn(),updateFoodEntry:vi.fn()}}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/food-diary.functions",()=>api);
vi.mock("@/lib/meal-scan.functions",()=>({scanMeal:vi.fn()}));
vi.mock("@/lib/me",()=>({useMe:()=>({data:{id:viewState.self?"1fe3ff05-5438-40ba-a02b-fc96ced83984":"00000000-0000-0000-0000-000000000002",role:viewState.self?"coach":"client"}}),todayISO:()=>"2026-11-08"}));
vi.mock("@/lib/use-training-view",()=>({useTrainingView:()=>({clientView:true,selfTraining:viewState.self})}));
vi.mock("@/components/AppShell",()=>({AppShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
// Native select substitutes only the menu plumbing; the actual picker/save flow is exercised.
vi.mock("@/components/ui/select",()=>({Select:({children,value,onValueChange}:{children:React.ReactNode;value:string;onValueChange:(v:string)=>void})=><select aria-label="Food amount unit" value={value} onChange={e=>onValueChange(e.target.value)}>{children}</select>,SelectContent:({children}:{children:React.ReactNode})=><>{children}</>,SelectItem:({children,value}:{children:React.ReactNode;value:string})=><option value={value}>{children}</option>,SelectTrigger:()=>null,SelectValue:()=>null}));
afterEach(cleanup);
beforeEach(()=>{
 viewState.self=false;
 vi.clearAllMocks();api.getDiary.mockResolvedValue({entries:[],targets:null,recent:[],favorites:[]});
 api.searchFood.mockResolvedValue({error:null,foods:[{id:1,name:"Isolated food fixture",brand:"",source:"Foundation"}]});
 api.getFood.mockResolvedValue({error:null,food:{id:1,name:"Isolated food fixture",brand:"",source:"Foundation",basis:"100g",values:{calories:100,protein:10,carbs:15,fat:2},portions:[{label:"cup",grams:240}],servingGrams:null}});
 api.saveFood.mockResolvedValue({ok:true});
 api.lookupBarcode.mockImplementation(async()=>({error:null,food:(await api.getFood()).food}));
});
describe("search and typed barcode share portion logging (mocked server)",()=>{
 it("self-training coach can open the actual food picker with his own identity",async()=>{
  viewState.self=true;
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const view=render(<QueryClientProvider client={qc}><FoodDiary /></QueryClientProvider>);
  await waitFor(()=>expect(view.queryByText("Loading diary…")).toBeNull());
  fireEvent.click(view.getByRole("button",{name:"Add food to breakfast"}));
  expect(view.getByLabelText("Search USDA foods")).toBeTruthy();
  expect(api.getDiary).toHaveBeenCalledWith({data:{clientId:"1fe3ff05-5438-40ba-a02b-fc96ced83984",date:"2026-11-08"}});
 });
 it.each([false,true])("no-results barcode=%s reaches custom food and refreshed saved entry",async barcode=>{
  api.searchFood.mockResolvedValue({error:null,foods:[]}); api.lookupBarcode.mockResolvedValue({error:null,food:null});
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const view=render(<QueryClientProvider client={qc}><FoodDiary /></QueryClientProvider>);
  await waitFor(()=>expect(view.queryByText("Loading diary…")).toBeNull());
  fireEvent.click(view.getByRole("button",{name:"Add food to breakfast"}));
  fireEvent.change(view.getByLabelText(barcode?"UPC or EAN barcode":"Search USDA foods"),{target:{value:barcode?"036000291452":"Unknown"}});
  fireEvent.click(view.getByRole("button",{name:barcode?"Find":"Search foods"}));
  await view.findByText(barcode?/We couldn't find that barcode/:/No foods found/);
  fireEvent.click(view.getByRole("button",{name:"Enter custom food"}));
  for(const [label,value] of [["Food or meal name","Custom bowl"],["Serving description","1 bowl"],["Quantity of servings","1.5"],["calories per serving (kcal)","200"],["protein per serving (g)","10"],["Total carbs per serving (g)","30"],["fat per serving (g)","0"]]) fireEvent.change(view.getByLabelText(label ?? ""),{target:{value}});
  fireEvent.click(view.getByRole("button",{name:"Review custom food"}));
  expect(view.getByText("Total carbs: 45")).toBeTruthy();
  const custom={id:null,name:"Custom bowl",brand:"",source:"Custom",basis:"serving",values:{calories:200,protein:10,carbs:30,fat:0},servingDescription:"1 bowl",servingGrams:null,portions:[]};
  api.getDiary.mockResolvedValue({entries:[{id:"fixture",food:custom,amount:1.5,unit:"serving",portion_quantity:1.5,portion_unit:"serving (1 bowl)",portion_grams:null,meal:"breakfast",calories:300,protein:15,carbs:45,fat:0}],targets:null,recent:[{food:custom}],favorites:[]});
  fireEvent.click(view.getByRole("button",{name:"Log food"}));
  await waitFor(()=>expect(api.saveFood).toHaveBeenCalledWith({data:expect.objectContaining({food:custom,amount:1.5,unit:"serving"})}));
  await view.findByText("1.5 serving (1 bowl) · Custom");
  expect(api.getDiary).toHaveBeenCalledTimes(2);
 });
 it.each([false,true])("logs fractional cups from barcode=%s and reloads diary",async barcode=>{
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const view=render(<QueryClientProvider client={qc}><FoodDiary /></QueryClientProvider>);
  await waitFor(()=>expect(view.queryByText("Loading diary…")).toBeNull());
  fireEvent.click(view.getByRole("button",{name:"Add food to breakfast"}));
  fireEvent.change(view.getByLabelText(barcode?"UPC or EAN barcode":"Search USDA foods"),{target:{value:barcode?"036000291452":"Fixture"}});
  fireEvent.click(view.getByRole("button",{name:barcode?"Find":"Search foods"}));
  if (!barcode) fireEvent.click(await view.findByRole("button",{name:/Isolated food fixture/}));
  await view.findByLabelText("How many");
  fireEvent.change(view.getByLabelText("Food amount unit"),{target:{value:"cup"}});
  fireEvent.change(view.getByLabelText("How many"),{target:{value:"1.5"}});
  expect(view.getByText("Total carbs: 54")).toBeTruthy();
  fireEvent.click(view.getByRole("button",{name:"Log food"}));
  await waitFor(()=>expect(api.saveFood).toHaveBeenCalledWith({data:expect.objectContaining({amount:1.5,unit:"cup"})}));
  await waitFor(()=>expect(api.getDiary).toHaveBeenCalledTimes(2));
 });
 it("edits a stored legacy portion and can still delete the replacement",async()=>{
  const food={...(await api.getFood()).food,portions:[{label:"1 × 1 medium",grams:118}]};
  const entry={id:"old",food,amount:1,unit:"1 × 1 medium",meal:"breakfast",calories:118,protein:11.8,carbs:17.7,fat:2.36,portion_quantity:1,portion_unit:"1 × 1 medium",portion_grams:118};
  api.getDiary.mockResolvedValue({entries:[entry],targets:null,recent:[{food}],favorites:[]});
  api.updateFoodEntry.mockResolvedValue({ok:true});
  const view=render(<QueryClientProvider client={new QueryClient()}><FoodDiary /></QueryClientProvider>);
  fireEvent.click(await view.findByRole("button",{name:"Edit Isolated food fixture"}));
  fireEvent.change(view.getByLabelText("How many"),{target:{value:".5"}});
  expect(view.getByText("Total weight: 59 g")).toBeTruthy();
  fireEvent.click(view.getByRole("button",{name:"Increase quantity"}));
  expect((view.getByLabelText("How many") as HTMLInputElement).value).toBe("1");
  fireEvent.change(view.getByLabelText("How many"),{target:{value:"2"}});
  api.getDiary.mockResolvedValue({entries:[{...entry,id:"replacement",amount:2,portion_quantity:2,portion_grams:236}],targets:null,recent:[{food}],favorites:[]});
  fireEvent.click(view.getByRole("button",{name:/^Save$/}));
  await waitFor(()=>expect(api.updateFoodEntry).toHaveBeenCalledWith({data:{id:"old",amount:2,unit:"1 × 1 medium"}}));
  await view.findByText("2 1 × 1 medium (236 g) · Foundation");
  fireEvent.click(view.getByRole("button",{name:"Remove Isolated food fixture"}));
  await waitFor(()=>expect(api.deleteFood).toHaveBeenCalledWith({data:"replacement"}));
 });
 it("coach diary remains read-only for saved entries",async()=>{
  const food=(await api.getFood()).food;
  api.getDiary.mockResolvedValue({entries:[{id:"old",food,amount:1,unit:"cup",meal:"breakfast",calories:240,protein:24,carbs:36,fat:4.8}],targets:null,recent:[],favorites:[]});
  const view=render(<QueryClientProvider client={new QueryClient()}><FoodDiary clientId="other" /></QueryClientProvider>);
  await view.findByText("Isolated food fixture");
  expect(view.queryByRole("button",{name:"Edit Isolated food fixture"})).toBeNull();
  expect(view.queryByRole("button",{name:"Remove Isolated food fixture"})).toBeNull();
 });
 it("switching units keeps the typed quantity rather than silently converting it",async()=>{
  const view=render(<QueryClientProvider client={new QueryClient()}><FoodDiary /></QueryClientProvider>);
  fireEvent.click(await view.findByRole("button",{name:"Add food to breakfast"}));
  fireEvent.change(view.getByLabelText("UPC or EAN barcode"),{target:{value:"036000291452"}});
  fireEvent.click(view.getByRole("button",{name:/^Find$/}));
  const amount=await view.findByLabelText("How many");
  fireEvent.change(amount,{target:{value:"1.5"}});
  fireEvent.change(view.getByLabelText("Food amount unit"),{target:{value:"g"}});
  expect((amount as HTMLInputElement).value).toBe("1.5");
  expect(view.getByText("Total weight: 1.5 g")).toBeTruthy();
 });

});