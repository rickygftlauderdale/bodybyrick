import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoodDiary } from "@/components/FoodDiary";
import { MealScan } from "@/components/MealScan";
const RICK="1fe3ff05-5438-40ba-a02b-fc96ced83984", ME="00000000-0000-0000-0000-000000000002";
const { api, scan, viewState } = vi.hoisted(()=>({viewState:{self:false,role:"client"},scan:{scanMeal:vi.fn()},api:{getDiary:vi.fn(),searchFood:vi.fn(),getFood:vi.fn(),saveFood:vi.fn(),copyMeal:vi.fn(),deleteFood:vi.fn(),favoriteFood:vi.fn(),lookupBarcode:vi.fn(),updateFoodEntry:vi.fn()}}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/food-diary.functions",()=>api);
vi.mock("@/lib/meal-scan.functions",()=>scan);
vi.mock("@/lib/me",()=>({useMe:()=>({data:{id:viewState.self?RICK:ME,role:viewState.role}}),todayISO:()=>"2026-11-08"}));
vi.mock("@/lib/use-training-view",()=>({useTrainingView:()=>({clientView:viewState.role==="client"||viewState.self,selfTraining:viewState.self})}));
vi.mock("@/components/AppShell",()=>({AppShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock("sonner",()=>({toast:{success:vi.fn(),error:vi.fn()}}));
const egg={id:9,name:"Egg, whole",brand:"",source:"Foundation",basis:"100g",values:{calories:155,protein:13,carbs:1.1,fat:11},portions:[{label:"1 large",grams:50}],servingGrams:null};
const item=(o:object={})=>({name:"eggs",amount:2,unit:"1 large",food:egg,candidates:[],estimate:null,...o});
const wrap=(ui:React.ReactNode)=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{ui}</QueryClientProvider>);
class FakeRecorder{static isTypeSupported=()=>true;state="inactive";mimeType="audio/mp4";ondataavailable:((e:{data:Blob})=>void)|null=null;onstop:(()=>void)|null=null;start(){this.state="recording";}stop(){this.state="inactive";this.ondataavailable?.({data:new Blob(["a"],{type:"audio/mp4"})});this.onstop?.();}}
const stream={getTracks:()=>[{stop:vi.fn()}]};
function mic(impl:()=>Promise<unknown>){Object.defineProperty(window,"isSecureContext",{value:true,configurable:true});Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:vi.fn(impl)},configurable:true});(globalThis as {MediaRecorder?:unknown}).MediaRecorder=FakeRecorder;}
const onSaved=vi.fn(async()=>{});
async function voiceTo(result:object){scan.scanMeal.mockResolvedValue(result);mic(async()=>stream);wrap(<MealScan clientId={ME} date="2026-11-08" meal="lunch" onSaved={onSaved}/>);fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));await screen.findByText(/Say what you ate/);fireEvent.click(screen.getByRole("button",{name:"Stop recording"}));}
afterEach(cleanup);
beforeEach(()=>{viewState.self=false;viewState.role="client";vi.clearAllMocks();api.getDiary.mockResolvedValue({entries:[],targets:null,recent:[],favorites:[]});api.saveFood.mockResolvedValue({ok:true});api.searchFood.mockResolvedValue({error:null,foods:[{id:9,name:"Egg, whole",brand:"",source:"Foundation"}]});api.getFood.mockResolvedValue({error:null,food:egg});});
describe("meal scan entry points",()=>{
 it("client own diary shows both buttons",async()=>{wrap(<FoodDiary/>);expect(await screen.findByRole("button",{name:/Scan photo/})).toBeTruthy();expect(screen.getByRole("button",{name:/Log by voice/})).toBeTruthy();});
 it("self-training coach (Rick) sees them on his own diary",async()=>{viewState.self=true;viewState.role="coach";wrap(<FoodDiary/>);expect(await screen.findByRole("button",{name:/Log by voice/})).toBeTruthy();});
 it("coach viewing a client diary does not",async()=>{viewState.role="coach";wrap(<FoodDiary clientId={ME}/>);await waitFor(()=>expect(api.getDiary).toHaveBeenCalled());expect(screen.queryByRole("button",{name:/Log by voice/})).toBeNull();expect(screen.queryByRole("button",{name:/Scan photo/})).toBeNull();});
 it("photo input lets the user pick camera or library (no forced capture)",()=>{wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);expect(screen.getByLabelText("Meal photo").hasAttribute("capture")).toBe(false);});
});
describe("voice confirm flow",()=>{
 it("records, processes, confirms, edits and saves only on Log with the signed-in id",async()=>{
  let resolve:(v:object)=>void=()=>{};scan.scanMeal.mockReturnValue(new Promise(r=>{resolve=r;}));mic(async()=>stream);
  wrap(<MealScan clientId={ME} date="2026-11-08" meal="lunch" onSaved={onSaved}/>);
  fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));
  expect(await screen.findByText(/Recording 0:00/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Stop recording"}));
  expect(await screen.findByText("Transcribing your meal…")).toBeTruthy();
  resolve({ok:true,transcript:"two eggs and toast",items:[item(),item({name:"toast",food:{...egg,id:10,name:"Toast"}})]});
  expect(await screen.findByText(/two eggs and toast/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Edit eggs"}));
  fireEvent.change(screen.getAllByLabelText("How many")[0] as HTMLElement,{target:{value:"3"}});
  fireEvent.click(screen.getByRole("button",{name:"Delete toast"}));
  fireEvent.change(screen.getByLabelText("Meal"),{target:{value:"dinner"}});
  fireEvent.click(screen.getByRole("button",{name:"Add another item"}));
  fireEvent.change(screen.getByLabelText("Search USDA foods for this item"),{target:{value:"egg"}});
  fireEvent.click(screen.getByRole("button",{name:"Search"}));
  fireEvent.click(await screen.findByRole("button",{name:"Egg, whole"}));
  await screen.findByRole("button",{name:"Log 2 items"});
  expect(api.saveFood).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Log 2 items"}));
  await waitFor(()=>expect(api.saveFood).toHaveBeenCalledTimes(2));
  expect(api.saveFood.mock.calls[0]?.[0]).toMatchObject({data:{clientId:ME,meal:"dinner",amount:3,unit:"1 large"}});
 });
 it("cancel discards without saving",async()=>{await voiceTo({ok:true,transcript:"eggs",items:[item()]});await screen.findByText("Check your meal");fireEvent.click(screen.getByRole("button",{name:"Cancel"}));expect(screen.queryByText("Check your meal")).toBeNull();expect(api.saveFood).not.toHaveBeenCalled();});
 it("unmatched items block logging with a clear message",async()=>{await voiceTo({ok:true,transcript:"mystery",items:[item({name:"mystery stew",food:null,candidates:[{id:9,name:"Egg, whole",brand:"",source:"F"}]})]});expect(await screen.findByText(/No USDA match yet/)).toBeTruthy();expect(screen.queryByText(/couldn't confidently match/)).toBeNull();expect(screen.queryByRole("button",{name:/AI estimate/})).toBeNull();expect(screen.getByText(/Match or delete 1 item/)).toBeTruthy();expect((screen.getByRole("button",{name:"Log 1 item"}) as HTMLButtonElement).disabled).toBe(true);});
 it.each(["AI credits are used up.","Too many requests. Try again in a minute.","You've reached today's limit of 30 scans.","We didn't catch a meal."])("shows server message: %s",async msg=>{await voiceTo({ok:false,message:msg});expect((await screen.findByRole("alert")).textContent).toBe(msg);});
 it("mic denied shows settings help",async()=>{mic(async()=>{throw new DOMException("no","NotAllowedError");});wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);fireEvent.click(screen.getByRole("button",{name:/Log by voice/}));expect((await screen.findByRole("alert")).textContent).toMatch(/Microphone access is off/);});
});
describe("quiet confirm",()=>{
 const food=(id:number,name:string,cal:number)=>({id,name,brand:"",source:"Foundation",basis:"100g",values:{calories:cal,protein:10,carbs:5,fat:2},portions:[{label:"1 cup",grams:158}],servingGrams:null});
 it("shows short names, portions, macros and Change for auto-matched items; Log enabled",async()=>{
  await voiceTo({ok:true,transcript:"Six ounces of chicken breast, one cup of white rice, two ounces of broccoli",items:[item({name:"chicken breast",amount:6,unit:"oz",food:food(1,"Chicken, broilers or fryers, breast, meat only, cooked, roasted",165)}),item({name:"white rice",amount:1,unit:"1 cup",food:food(2,"Rice, white, cooked, no added fat",130)}),item({name:"broccoli",amount:2,unit:"oz",food:food(3,"Broccoli, cooked, no added fat",35)})]});
  expect(await screen.findByText("chicken breast")).toBeTruthy();expect(screen.getByText("white rice")).toBeTruthy();expect(screen.getByText("broccoli")).toBeTruthy();
  expect(screen.queryByText(/meat only, cooked, roasted/)).toBeNull();expect(screen.getByText("6 oz")).toBeTruthy();expect(screen.getAllByText(/kcal · P/)).toHaveLength(3);
  expect(screen.getAllByRole("button",{name:/^Change /})).toHaveLength(3);expect(screen.queryByRole("button",{name:/AI estimate/})).toBeNull();expect(screen.queryByText(/couldn't confidently/)).toBeNull();
  expect(screen.queryByLabelText("Search USDA foods for this item")).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Change white rice"}));expect(screen.getByLabelText("Search USDA foods for this item")).toBeTruthy();
  expect((screen.getByRole("button",{name:"Log 3 items"}) as HTMLButtonElement).disabled).toBe(false);});
 it("AI estimate only when no food, no clarify and no candidates",async()=>{await voiceTo({ok:true,transcript:"x",items:[item({name:"mystery stew",food:null,candidates:[],estimate:{calories:300,protein:1,carbs:1,fat:1}})]});expect(await screen.findByRole("button",{name:/Use AI estimate/})).toBeTruthy();});
 it("chicken clarify shows up to 3 cut pills, no cooking methods, and Breast fills the row",async()=>{
  const opt=(label:string,id:number)=>({label,name:`chicken ${label.toLowerCase()}`,food:food(id,`Chicken ${label} meat only cooked`,165),amount:6,unit:"oz"});
  await voiceTo({ok:true,transcript:"six ounces of chicken",items:[item({name:"chicken",amount:6,unit:"oz",food:null,candidates:[],estimate:{calories:280,protein:1,carbs:1,fat:1},clarify:{prompt:"Which cut of chicken?",options:[opt("Breast",1),opt("Thigh",2),opt("Leg",3)]}})]});
  expect(await screen.findByText("Which cut of chicken?")).toBeTruthy();for(const l of ["Breast","Thigh","Leg"])expect(screen.getByRole("button",{name:l})).toBeTruthy();
  for(const l of [/grilled/i,/fried/i,/roasted/i,/skin/i])expect(screen.queryByRole("button",{name:l})).toBeNull();expect(screen.queryByRole("button",{name:/AI estimate/})).toBeNull();
  expect(screen.getByText(/Choose a cut for 1 item/)).toBeTruthy();expect((screen.getByRole("button",{name:"Log 1 item"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Breast"}));expect(await screen.findByText("chicken breast")).toBeTruthy();
  const log=screen.getByRole("button",{name:"Log 1 item"}) as HTMLButtonElement;expect(log.disabled).toBe(false);fireEvent.click(log);await waitFor(()=>expect(api.saveFood).toHaveBeenCalledTimes(1));expect(api.saveFood.mock.calls[0]?.[0]).toMatchObject({data:{amount:6,unit:"oz",food:{id:1}}});});
});
describe("photo flow",()=>{
 it("shows thumbnail and confirm list",async()=>{scan.scanMeal.mockResolvedValue({ok:true,transcript:null,items:[item()]});URL.createObjectURL=vi.fn(()=>"blob:x");URL.revokeObjectURL=vi.fn();vi.stubGlobal("Image",class{onerror:(()=>void)|null=null;set src(_v:string){setTimeout(()=>this.onerror?.(),0);}});
  wrap(<MealScan clientId={ME} date="2026-11-08" onSaved={onSaved}/>);
  fireEvent.change(screen.getByLabelText("Meal photo"),{target:{files:[new File(["x"],"m.jpg",{type:"image/jpeg"})]}});
  expect(await screen.findByAltText("Your meal photo")).toBeTruthy();expect(scan.scanMeal.mock.calls[0]?.[0]).toMatchObject({data:{kind:"photo",clientId:ME}});});
});
