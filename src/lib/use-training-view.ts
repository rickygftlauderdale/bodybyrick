import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useMe } from "./me";
import { canSelfTrain, SELF_VIEW_KEY } from "./self-training";

/** Presentation only: identity, role, and RLS remain unchanged. */
export function useTrainingView() {
  const { data: me } = useMe();
  const path = useRouterState({ select: s => s.location.pathname });
  const [saved, setSaved] = useState(false);
  const eligible = canSelfTrain(me);
  useEffect(() => {
    if (!eligible) { setSaved(false); sessionStorage.removeItem(SELF_VIEW_KEY); return; }
    if (path === "/app" || path.startsWith("/coach")) {
      sessionStorage.removeItem(SELF_VIEW_KEY); setSaved(false);
    } else if (path.startsWith("/client") && path !== "/client/plans") {
      sessionStorage.setItem(SELF_VIEW_KEY, "client"); setSaved(true);
    } else setSaved(sessionStorage.getItem(SELF_VIEW_KEY) === "client");
  }, [eligible, path]);
  const selfTraining = eligible && (path.startsWith("/client") && path !== "/client/plans" || !path.startsWith("/coach") && path !== "/app" && saved);
  return { eligible, selfTraining, clientView: me?.role === "client" || selfTraining };
}