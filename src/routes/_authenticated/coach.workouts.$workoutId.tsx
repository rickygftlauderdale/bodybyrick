import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { WorkoutEditor } from "@/components/WorkoutEditor";
import { libraryQuery } from "@/lib/library";
import { loadWorkout } from "@/lib/programs";
export const Route=createFileRoute("/_authenticated/coach/workouts/$workoutId")({head:()=>pageHead("Edit client workout"),component:ClientWorkoutEditor});
function ClientWorkoutEditor(){const {workoutId}=Route.useParams();const {data:workout}=useQuery({queryKey:["client-workout-tree",workoutId],queryFn:()=>loadWorkout(workoutId,true)});const {data:library}=useQuery(libraryQuery);return <AppShell title="Client workout" back={<Link to="/coach" aria-label="Back"><ArrowLeft/></Link>}>{workout?<WorkoutEditor key={workout.id} initial={workout} library={library?.exercises??[]} client/>:<Loading/>}</AppShell>;}