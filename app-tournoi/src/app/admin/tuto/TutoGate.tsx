"use client";

import { useRouter } from "next/navigation";
import AdminGate from "@/components/AdminGate";

/** Password form shown instead of the tuto; reloads the page once logged in. */
export default function TutoGate() {
  const router = useRouter();
  return <AdminGate authorized={false} onSuccess={() => router.refresh()} />;
}
