import { Link } from "@tanstack/react-router";
import { Button } from "./ui/button";
import { useTrainingView } from "@/lib/use-training-view";
import { SELF_VIEW_KEY } from "@/lib/self-training";
export function TrainingSwitch() {
  const { eligible, selfTraining } = useTrainingView();
  if (!eligible) return null;
  return <Button asChild variant="outline" size="sm"><Link to={selfTraining ? "/coach" : "/client"} onClick={() => {
    if (selfTraining) sessionStorage.removeItem(SELF_VIEW_KEY);
    else sessionStorage.setItem(SELF_VIEW_KEY, "client");
  }}>{selfTraining ? "Coach" : "My Training"}</Link></Button>;
}