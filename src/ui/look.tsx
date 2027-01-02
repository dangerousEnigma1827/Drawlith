"use client";

import { useLayoutEffect } from "react";
import { startLook } from "@/app/start-look";

/** Keeps the saved look on the page when React builds <html> again, as on the way back from an error screen. */
export function Look() {
  useLayoutEffect(startLook, []);
  return null;
}
