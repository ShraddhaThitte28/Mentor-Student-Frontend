import { Suspense } from "react";
import SessionRoomClient from "./SessionRoomClient";

export default function SessionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
          Loading session...
        </div>
      }
    >
      <SessionRoomClient />
    </Suspense>
  );
}
