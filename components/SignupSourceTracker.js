"use client";

// Renders nothing. Remembers the last page before /auth, and labels a
// brand-new account with where it came from. See lib/signupSource.js.

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../lib/supabase";
import { rememberPage, applySignupSource } from "../lib/signupSource";

export default function SignupSourceTracker() {
  const pathname = usePathname();

  useEffect(() => {
    rememberPage(pathname);
  }, [pathname]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      applySignupSource(supabase, data.session).catch(() => {});
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_IN") applySignupSource(supabase, s).catch(() => {});
    });
    return () => subscription.unsubscribe();
  }, []);

  return null;
}
