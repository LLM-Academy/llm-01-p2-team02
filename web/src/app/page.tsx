"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { useStore } from "@/lib/store";

export default function Home() {
  const { ready, account, unlocked } = useStore();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    if (!account) router.replace("/login");
    else if (!unlocked) router.replace("/lock");
    else router.replace(account.connections.length ? "/analysis" : "/connect");
  }, [ready, account, unlocked, router]);
  return <Loading />;
}
