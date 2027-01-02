"use client";

import { ErrorScreen } from "@/ui/error-screen";

export default function PageError({ error }: { error: unknown }) {
  return <ErrorScreen error={error} />;
}
