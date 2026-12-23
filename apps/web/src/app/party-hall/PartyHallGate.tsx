"use client";

import type { ReactNode } from "react";
import { useHallInfo } from "@/lib/party-hall";

/** Shows the unchanged "opens soon" page unless the API reports party hall enquiries as open. */
export function PartyHallGate({ closed, open }: { closed: ReactNode; open: ReactNode }) {
  const { info } = useHallInfo();
  return <>{info?.open ? open : closed}</>;
}
