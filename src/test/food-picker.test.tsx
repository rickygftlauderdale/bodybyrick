import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoodDiary } from "@/components/FoodDiary";
const { api } = vi.hoisted(()=>({api:{getDiary:vi.fn(),searchFood:vi.fn(),getFood:vi.fn(),saveFood:vi.fn(),copyMeal:vi.fn(),deleteFood:vi.fn(),favoriteFood:vi.fn()}}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/food-diary.functions",()=>api);
vi.mock("@/lib/me",()=>({useMe:()=>({data:{id:"00000000-0000-0000-0000-000000000002",role:"client"}}),todayISO:()=>"2026-11-08"}));
vi.mock("@/components/AppShell",()=>({AppShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
// Native select substitutes only the menu plumbing; the actual picker/save flow is exercised.
vi.mock("@/components/ui/select",()=>({Select:({children,value,onValueChange}:{children:React.ReactNode;value:string;onValueChange:(v:string)=>void})=><select aria-label="Food amount unit" value={value} onChange={e=>onValueChange(e.target.value)}>{children}</select>,SelectContent:({children}:{children:React.ReactNode})=><>{children}</>,SelectItem:({children,value}:{children:React.ReactNode;value:string})=><option value={value}>{children}</option>,SelectTrigger:()=>null,SelectValue:()=>null}));
afterEach(cleanup);
beforeEach(()=>{
 vi.clearAllMocks();api.getDiary.mockResolvedValue({entries:[],targets:null,recent:[],favorites:[]});
 api.searchFood.mockResolvedValue({error:null,foods:[{id:1,name:"Isolated food fixture",brand:"",source:"Foundation"}]});
 api.getFood.mockResolvedValue({error:null,food:{id:1,name:"Isolated food fixture",brand:"",source:"Foundation",basis:"100g",values:{calories:100,protein:10,carbs:15,fat:2},portions:[{label:"cup",grams:240}],servingGrams:null}});
 api.saveFood.mockResolvedValue({ok:true});
});
describe("search and typed barcode share portion logging (mocked server)",()=>{
 it.each([false,true])("logs fractional cups from barcode=%s and reloads diary",async barcode=>{
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const view=render(<QueryClientProvider client={qc}><FoodDiary /></QueryClientProvider>);
  await waitFor(()=>expect(view.queryByText("Loading diary…")).toBeNull());
  fireEvent.click(view.getByRole("button",{name:"Add food to breakfast"}));
  fireEvent.change(view.getByLabelText(barcode?"UPC or EAN barcode":"Search USDA foods"),{target:{value:barcode?"036000291452":"Fixture"}});
  fireEvent.click(view.getByRole("button",{name:barcode?"Find":"Search foods"}));
  fireEvent.click(await view.findByRole("button",{name:/Isolated food fixture/}));
  await view.findByLabelText("Amount");
  fireEvent.change(view.getByLabelText("Food amount unit"),{target:{value:"cup"}});
  fireEvent.change(view.getByLabelText("Amount"),{target:{value:"1.5"}});
  expect(view.getByText("Total carbs: 54")).toBeTruthy();
  fireEvent.click(view.getByRole("button",{name:"Log food"}));
  await waitFor(()=>expect(api.saveFood).toHaveBeenCalledWith({data:expect.objectContaining({amount:1.5,unit:"cup"})}));
  await waitFor(()=>expect(api.getDiary).toHaveBeenCalledTimes(2));
 });
});