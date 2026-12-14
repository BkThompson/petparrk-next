"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { signupSourceLabel, savePendingSource } from "../../lib/signupSource";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import { GOOGLE_LOGO } from "../../lib/palettes";
import { LogoStacked } from "../../components/Logo";

// Known disposable / throwaway email domains. Blocking these at signup stops the
// low-effort bot & abuse accounts that use temporary inboxes to dodge email
// confirmation. This is a blocklist (catches known domains, not every possible
// one) — it works as one layer alongside CAPTCHA + required email confirmation,
// not as a standalone guarantee. Extend this list over time as needed.
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "guerrillamail.info",
  "grr.la",
  "sharklasers.com",
  "throwawaymail.com",
  "yopmail.com",
  "getnada.com",
  "trashmail.com",
  "maildrop.cc",
  "dispostable.com",
  "fakeinbox.com",
  "mintemail.com",
  "mailnesia.com",
  "mohmal.com",
  "emailondeck.com",
  "spamgourmet.com",
  "mytemp.email",
  "tempinbox.com",
  "burnermail.io",
  "temp-mail.io",
  "moakt.com",
  "tempmailo.com",
  "1secmail.com",
  "inboxkitten.com",
  "mailpoof.com",
  "vomoto.com",
]);

// Returns true if the email's domain is a known disposable provider.
function isDisposableEmail(email) {
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

// Validates a password against the same policy enforced server-side by Supabase
// (min 8 chars + lowercase + uppercase + digit + symbol). Returns an error
// string if invalid, or "" if the password passes. Keeping this in sync with
// the Supabase Auth password settings means users see a clear message here
// rather than a confusing rejection after submitting.
function getPasswordError(password) {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[a-z]/.test(password))
    return "Password must include a lowercase letter.";
  if (!/[A-Z]/.test(password))
    return "Password must include an uppercase letter.";
  if (!/[0-9]/.test(password)) return "Password must include a number.";
  if (!/[^A-Za-z0-9]/.test(password))
    return "Password must include a symbol (e.g. ! ? @ #).";
  return "";
}

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  // /auth/callback sends people here with ?error=auth_callback_error when a
  // link can't be used. Usually that's a confirmation link clicked a second
  // time, or one an email scanner (Gmail, Outlook) opened first. The account
  // is often already confirmed, so say so instead of showing nothing.
  const [error, setError] = useState(() =>
    searchParams.get("error") === "auth_callback_error"
      ? "That link has already been used or has expired. If you already confirmed your email, just sign in below. If not, sign in and we\u2019ll help you get a new link."
      : "",
  );
  const [successMsg, setSuccessMsg] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // ── Cloudflare Turnstile (bot/abuse protection) ──────────────────────────
  // The widget produces a single-use token that we pass to every Supabase auth
  // call (signUp / signInWithPassword / resetPasswordForEmail). Supabase then
  // verifies it server-side and rejects any attempt without a valid token, so
  // scripted/bot signups are blocked. Requires:
  //   1. NEXT_PUBLIC_TURNSTILE_SITE_KEY set in env
  //   2. CAPTCHA enabled in Supabase → Auth → Bot and Abuse Protection
  const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const [captchaToken, setCaptchaToken] = useState("");
  // Covers the auth form while we check for an existing session on mount,
  // so an already-authenticated user (e.g. arriving via email confirmation)
  // never sees the sign-in form flash before being redirected.
  const [checkingSession, setCheckingSession] = useState(true);
  // Set when sign-in fails because the email isn't confirmed yet, so the
  // page can offer to send a fresh confirmation link to that address.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState("");
  const [resending, setResending] = useState(false);
  const turnstileRef = useRef(null);
  const widgetIdRef = useRef(null);

  // Reset the widget so a fresh token is issued (tokens are single-use and
  // expire; we reset after each submit attempt and on mode switch).
  const resetCaptcha = useCallback(() => {
    setCaptchaToken("");
    if (window.turnstile && widgetIdRef.current !== null) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return; // not configured yet — skip silently
    const SCRIPT_SRC =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

    function renderWidget() {
      if (!window.turnstile || !turnstileRef.current) return;
      // If a widget was rendered into a now-unmounted div (mode switch),
      // reset the id so we render fresh into the currently-visible form.
      if (widgetIdRef.current !== null) {
        if (turnstileRef.current.childElementCount > 0) return; // still there
        widgetIdRef.current = null;
      }
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setCaptchaToken(token),
        "expired-callback": () => setCaptchaToken(""),
        "error-callback": () => setCaptchaToken(""),
        theme: "light",
      });
    }

    if (window.turnstile) {
      renderWidget();
      return;
    }
    // Load the script once.
    let script = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderWidget);
    return () => script.removeEventListener("load", renderWidget);
    // checkingSession matters: the form (and this widget's container) is not
    // in the DOM while the session check runs, so an effect that fires during
    // that window finds turnstileRef.current === null and gives up. Re-running
    // once the form mounts is what actually gets the widget rendered.
  }, [TURNSTILE_SITE_KEY, mode, checkingSession]);
  // Read tab and redirect query params
  const redirectTo = searchParams.get("redirect") || "/";

  // Read tab query param — supports ?tab=signin, ?tab=signup, ?tab=forgot
  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "signup") setMode("signup");
    else if (tab === "forgot") setMode("forgot");
    else setMode("signin");
  }, [searchParams]);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        // No session — show the form.
        setCheckingSession(false);
        return;
      }

      // First-authenticated-load onboarding gate.
      // Supabase email confirmation can land the user here on /auth rather
      // than /auth/callback, so the callback gate alone is not enough. Mirror
      // it here: if this user has not yet seen the welcome intro, route them
      // to their destination with ?welcome=1 so the WelcomeModal fires. The
      // modal clears the flag on dismiss. Best-effort — any failure falls back
      // to a normal redirect so the user is never trapped on /auth.
      let target = redirectTo;
      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("has_seen_welcome")
          .eq("id", data.session.user.id)
          .single();
        if (profile && profile.has_seen_welcome === false) {
          const url = new URL(redirectTo, window.location.origin);
          url.searchParams.set("welcome", "1");
          target = url.pathname + url.search;
        }
      } catch (e) {
        console.error("Welcome-gate lookup failed:", e?.message ?? e);
      }
      router.push(target);
    });
  }, []);

  function reset() {
    setError("");
    setSuccessMsg("");
    setUnconfirmedEmail("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setFullName("");
    setShowPassword(false);
  }

  function switchMode(newMode) {
    reset();
    resetCaptcha();
    setMode(newMode);
  }

  async function handleGoogleSignIn() {
    setError("");
    // Google can be a sign-in or a sign-up; we can't tell yet. The label is
    // only ever written to an account that turns out to be brand new.
    savePendingSource(signupSourceLabel(searchParams));
    const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl },
    });
    if (error) setError(error.message);
  }

  async function handleSignIn(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });
    setLoading(false);
    resetCaptcha();
    if (error) {
      // Supabase refuses sign-in until the email is confirmed. Its own
      // message ("Email not confirmed") doesn't say what to do next.
      if (/not confirmed/i.test(error.message)) {
        setUnconfirmedEmail(email);
        setError(
          "Your email isn\u2019t confirmed yet. Click the link in the email we sent you, or send a new one below.",
        );
      } else {
        setUnconfirmedEmail("");
        setError(error.message);
      }
    } else router.push(redirectTo);
  }

  async function handleResendConfirmation() {
    if (!unconfirmedEmail) return;
    setError("");
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: unconfirmedEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`,
        captchaToken,
      },
    });
    setResending(false);
    resetCaptcha();
    if (error) {
      setError(
        /rate limit|security purposes|seconds/i.test(error.message)
          ? "A link was sent very recently. Please wait a minute, then try again."
          : error.message,
      );
    } else {
      setSuccessMsg(
        `We sent a new confirmation link to ${unconfirmedEmail}. It can take a minute to arrive, so check your spam folder too.`,
      );
      setUnconfirmedEmail("");
    }
  }

  async function handleSignUp(e) {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    // Match Supabase's password policy (lowercase + uppercase + digit + symbol)
    // so users get a clear message here instead of a cryptic server rejection.
    const pwError = getPasswordError(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (isDisposableEmail(email)) {
      setError(
        "Please use a permanent email address — disposable email providers aren't allowed.",
      );
      return;
    }
    setLoading(true);
    const signupSource = signupSourceLabel(searchParams);
    savePendingSource(signupSource);
    const { data: signUpData, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // signup_source rides along in case they confirm on another device.
        data: { full_name: fullName, signup_source: signupSource },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`,
        captchaToken,
      },
    });
    setLoading(false);
    resetCaptcha();
    if (error) setError(error.message);
    else if (
      // Supabase doesn't reveal whether an email is taken: for an existing,
      // confirmed account it returns "success" with no identities and sends
      // no email. Without this check the person waits for an email that
      // never comes.
      Array.isArray(signUpData?.user?.identities) &&
      signUpData.user.identities.length === 0
    ) {
      setError(
        "An account with this email already exists. Sign in instead, or use \u201cForgot password\u201d if you don\u2019t remember it.",
      );
    } else {
      switchMode("signin");
      setSuccessMsg(
        "Account created! Check your email and click the confirmation link to get started.",
      );
    }
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken,
    });
    setLoading(false);
    resetCaptcha();
    if (error) setError(error.message);
    else setSuccessMsg("Reset link sent! Check your inbox.");
  }

  const inputStyle = {
    width: "100%",
    padding: "12px 14px",
    borderRadius: "12px",
    border: "1px solid var(--color-border-field)",
    fontSize: "16px",
    fontWeight: "500",
    fontFamily: "var(--font-urbanist, system-ui)",
    // No outline: "none" — an inline style beats the site's :focus-visible
    // ring, which left keyboard users with no sign of where they were.
    boxSizing: "border-box",
    background: "var(--color-white)",
    transition: "border-color 0.15s",
  };

  const labelStyle = {
    display: "block",
    fontSize: "14px",
    fontWeight: "600",
    color: "var(--color-slate)",
    marginBottom: "6px",
  };

  const primaryBtn = {
    width: "100%",
    height: "48px",
    padding: "0 24px",
    background: "var(--color-terracotta-600)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "var(--color-white)",
    border: "2px solid var(--color-terracotta-600)",
    borderRadius: "12px",
    fontSize: "15px",
    fontWeight: "700",
    cursor: loading ? "not-allowed" : "pointer",
    fontFamily: "var(--font-urbanist, system-ui)",
    transition: "background 0.18s, color 0.18s",
  };

  const googleBtn = {
    width: "100%",
    height: "48px",
    padding: "0 24px",
    background: "var(--color-white)",
    color: "var(--color-navy-dark)",
    border: "1.5px solid var(--color-border)",
    borderRadius: "12px",
    fontSize: "15px",
    fontWeight: "500",
    cursor: "pointer",
    fontFamily: "var(--font-urbanist, system-ui)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    transition: "border-color 0.15s",
  };

  const linkBtn = {
    background: "none",
    border: "none",
    // Colour lives in CSS (.auth-link) so :hover can win — an inline
    // colour overrides any stylesheet rule, which is why hover did nothing.
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "600",
    // 17px tall with padding 0. Vertical padding brings it to a 44px
    // target; the negative right margin keeps it flush to the edge.
    padding: "14px 0",
    fontFamily: "var(--font-urbanist, system-ui)",
  };

  const divider = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        margin: "20px 0",
        color: "var(--color-muted)",
        fontSize: "14px",
        fontWeight: "500",
      }}
    >
      <div
        style={{
          flex: 1,
          height: "1px",
          background: "var(--color-border)",
        }}
      />
      or continue with email
      <div
        style={{
          flex: 1,
          height: "1px",
          background: "var(--color-border)",
        }}
      />
    </div>
  );

  const eyeBtn = (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      aria-label={showPassword ? "Hide password" : "Show password"}
      style={{
        position: "absolute",
        right: "12px",
        top: "50%",
        transform: "translateY(-50%)",
        background: "none",
        border: "none",
        cursor: "pointer",
        // 22.5px icon, 44px target. Padding rather than a pseudo-element
        // because nothing here depends on the button's own box.
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "44px",
        height: "44px",
        color: "var(--color-muted)",
        fontSize: "18px",
      }}
    >
      {showPassword ? (
        <EyeOff size={24} strokeWidth={2} />
      ) : (
        <Eye size={24} strokeWidth={2} />
      )}
    </button>
  );

  if (checkingSession) {
    return (
      <div
        style={{
          minHeight: "calc(100vh - 64px)",
          background: "var(--color-cream)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        aria-busy="true"
        aria-live="polite"
      >
        <div
          className="pp-spinner"
          aria-hidden="true"
          style={{
            width: "32px",
            height: "32px",
            border: "3px solid var(--color-border)",
            borderTopColor: "var(--color-terracotta)",
            borderRadius: "50%",
            animation: "authSpin 0.7s linear infinite",
          }}
        />
        <span
          style={{
            position: "absolute",
            width: "1px",
            height: "1px",
            overflow: "hidden",
            clip: "rect(0 0 0 0)",
          }}
        >
          Loading…
        </span>
        <style>{`@keyframes authSpin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <>
      {/* Hover states. These three are inline-styled buttons, and inline
          styles can't express :hover — so they had none. Navy on hover for
          all three: terracotta is the primary action colour here (the sign-in
          button), and a second terracotta hover on a quiet text link competes
          with it. */}
      <style jsx global>{`
        .auth-link {
          color: var(--color-terracotta-700);
          transition: color 0.18s ease;
        }
        .auth-browse {
          color: var(--color-muted);
          transition: color 0.18s ease;
        }
        .auth-link:hover,
        .auth-browse:hover,
        @media (hover: hover) {
          .auth-browse:hover svg {
            color: var(--color-navy-dark);
          }
        }
      `}</style>
      <div
        className="auth-page-wrap"
        style={{
          minHeight: "calc(100vh - 64px)",
          background: "var(--color-cream)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingTop: "48px",
          paddingBottom: "80px",
          fontFamily: "var(--font-urbanist, system-ui)",
        }}
      >
        <div
          style={{
            background: "var(--color-white)",
            borderRadius: "20px",
            padding: "40px 36px",
            width: "100%",
            maxWidth: "420px",
            boxShadow: "0 4px 24px rgb(var(--color-navy-dark-rgb) / 0.08)",
            border: "1px solid var(--color-border)",
          }}
        >
          {/* Logo — the stacked lockup carries the name, so there is no
              separate <h1> text any more. onLight: this card is white. */}
          <div style={{ textAlign: "center", marginBottom: "28px" }}>
            {/* Still the page's <h1> — the mark's aria-label is its text. */}
            <h1
              style={{
                margin: "0 0 14px",
                display: "flex",
                justifyContent: "center",
              }}
            >
              <LogoStacked height={88} variant="onLight" />
            </h1>
            <p
              style={{
                margin: "0",
                color: "var(--color-muted)",
                fontSize: "15px",
                fontWeight: "500",
              }}
            >
              {mode === "signin" && "Welcome back"}
              {mode === "signup" && "Create your free account"}
              {mode === "forgot" && "Reset your password"}
            </p>
          </div>

          {/* Mode tabs — sliding pill */}
          {mode !== "forgot" && (
            <div
              style={{
                position: "relative",
                display: "flex",
                background: "var(--color-cream)",
                borderRadius: "12px",
                padding: "4px",
                marginBottom: "24px",
              }}
            >
              {/* Sliding pill */}
              <div
                style={{
                  position: "absolute",
                  top: "4px",
                  bottom: "4px",
                  left: mode === "signin" ? "4px" : "calc(50% + 2px)",
                  width: "calc(50% - 6px)",
                  background: "var(--color-white)",
                  borderRadius: "7px",
                  boxShadow: "0 1px 4px rgb(var(--color-navy-dark-rgb) / 0.1)",
                  transition: "left 0.22s cubic-bezier(0.4,0,0.2,1)",
                  pointerEvents: "none",
                }}
              />
              <button
                onClick={() => switchMode("signin")}
                style={{
                  flex: 1,
                  padding: "13px 8px",
                  borderRadius: "7px",
                  border: "none",
                  background: "transparent",
                  color:
                    mode === "signin"
                      ? "var(--color-navy-dark)"
                      : "var(--color-muted)",
                  fontSize: "15px",
                  fontWeight: "600",
                  cursor: "pointer",
                  fontFamily: "var(--font-urbanist, system-ui)",
                  position: "relative",
                  zIndex: 1,
                  transition: "color 0.22s ease",
                }}
              >
                Sign In
              </button>
              <button
                onClick={() => switchMode("signup")}
                style={{
                  flex: 1,
                  padding: "13px 8px",
                  borderRadius: "7px",
                  border: "none",
                  background: "transparent",
                  color:
                    mode === "signup"
                      ? "var(--color-navy-dark)"
                      : "var(--color-muted)",
                  fontSize: "15px",
                  fontWeight: "600",
                  cursor: "pointer",
                  fontFamily: "var(--font-urbanist, system-ui)",
                  position: "relative",
                  zIndex: 1,
                  transition: "color 0.22s ease",
                }}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Banners */}
          {error && (
            <div role="alert"
              style={{
                background: "var(--color-error-light)",
                color: "var(--color-error)",
                borderRadius: "8px",
                padding: "10px 14px",
                fontSize: "14px",
                fontWeight: "500",
                marginBottom: "16px",
                animation: "fadeIn 0.2s ease",
              }}
            >
              {error}
              {unconfirmedEmail && (
                <button
                  type="button"
                  onClick={handleResendConfirmation}
                  disabled={resending || (!!TURNSTILE_SITE_KEY && !captchaToken)}
                  style={{
                    display: "block",
                    marginTop: "10px",
                    padding: 0,
                    background: "none",
                    border: "none",
                    color: "var(--color-error)",
                    fontSize: "14px",
                    fontWeight: 700,
                    textDecoration: "underline",
                    cursor: resending ? "default" : "pointer",
                    fontFamily: "inherit",
                  }}
                >
                  {resending
                    ? "Sending\u2026"
                    : TURNSTILE_SITE_KEY && !captchaToken
                      ? "Checking you\u2019re human\u2026"
                      : "Send a new confirmation link"}
                </button>
              )}
            </div>
          )}
          {successMsg && (
            <div role="status"
              style={{
                background: "var(--color-success-light)",
                color: "var(--color-success-text)",
                borderRadius: "8px",
                padding: "10px 14px",
                fontSize: "14px",
                fontWeight: "500",
                marginBottom: "16px",
                animation: "fadeIn 0.2s ease",
              }}
            >
              {successMsg}
            </div>
          )}
          <style>{`
          @keyframes fadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
          .auth-page-wrap { padding-left: 20px; padding-right: 20px; }
          @media (max-width: 640px) { .auth-page-wrap { padding-left: 16px; padding-right: 16px; } }
          .auth-form-content { animation: fadeIn 0.2s ease; }
          @media (hover: hover) { .auth-primary-btn:hover:not(:disabled) { background: var(--color-white) !important; color: var(--color-terracotta-700) !important; border: 2px solid var(--color-terracotta-700) !important; } }
          @media (hover: hover) { .auth-google-btn:hover { border-color: var(--color-navy-dark) !important; background: var(--color-navy-dark) !important; color: var(--color-white) !important; } }
        `}</style>

          {/* SIGN IN */}
          {mode === "signin" && (
            <div className="auth-form-content">
              <button
                className="auth-google-btn"
                style={googleBtn}
                onClick={handleGoogleSignIn}
              >
                <GoogleIcon /> Continue with Google
              </button>
              {divider}
              <form onSubmit={handleSignIn}>
                <div style={{ marginBottom: "16px" }}>
                  <label style={labelStyle}>Email</label>
                  <input aria-label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    style={inputStyle}
                  />
                </div>
                <div style={{ marginBottom: "8px" }}>
                  <label style={labelStyle}>Password</label>
                  <div style={{ position: "relative" }}>
                    <input aria-label="Password"
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                      style={{ ...inputStyle, paddingRight: "44px" }}
                    />
                    {eyeBtn}
                  </div>
                </div>
                <div style={{ textAlign: "right", marginBottom: "20px" }}>
                  <button
                    type="button"
                    className="auth-link"
                    style={linkBtn}
                    onClick={() => switchMode("forgot")}
                  >
                    Forgot password?
                  </button>
                </div>
                {TURNSTILE_SITE_KEY && (
                  <div
                    ref={turnstileRef}
                    className="cf-turnstile"
                    style={{ margin: "0 0 16px" }}
                  />
                )}
                <button
                  type="submit"
                  className="auth-primary-btn"
                  style={primaryBtn}
                  disabled={loading}
                >
                  {loading ? "Signing in…" : "Sign In"}
                </button>
              </form>
            </div>
          )}

          {/* SIGN UP */}
          {mode === "signup" && (
            <div className="auth-form-content">
              <button
                className="auth-google-btn"
                style={googleBtn}
                onClick={handleGoogleSignIn}
              >
                <GoogleIcon /> Continue with Google
              </button>
              {divider}
              <form onSubmit={handleSignUp}>
                <div style={{ marginBottom: "16px" }}>
                  <label style={labelStyle}>Full Name</label>
                  <input aria-label="Full Name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name"
                    style={inputStyle}
                  />
                </div>
                <div style={{ marginBottom: "16px" }}>
                  <label style={labelStyle}>Email</label>
                  <input aria-label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    style={inputStyle}
                  />
                </div>
                <div style={{ marginBottom: "16px" }}>
                  <label style={labelStyle}>Password</label>
                  <div style={{ position: "relative" }}>
                    <input aria-label="Password"
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      style={{ ...inputStyle, paddingRight: "44px" }}
                    />
                    {eyeBtn}
                  </div>
                  <p
                    style={{
                      margin: "6px 2px 0",
                      fontSize: "12.5px",
                      lineHeight: 1.4,
                      color: "var(--color-muted)",
                    }}
                  >
                    At least 8 characters, with an uppercase and lowercase
                    letter, a number, and a symbol.
                  </p>
                </div>
                <div style={{ marginBottom: "20px" }}>
                  <label style={labelStyle}>Confirm Password</label>
                  <input aria-label="Confirm Password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    style={inputStyle}
                  />
                </div>
                {TURNSTILE_SITE_KEY && (
                  <div
                    ref={turnstileRef}
                    className="cf-turnstile"
                    style={{ margin: "0 0 16px" }}
                  />
                )}
                <button
                  type="submit"
                  className="auth-primary-btn"
                  style={primaryBtn}
                  disabled={loading}
                >
                  {loading ? "Creating account…" : "Create Account"}
                </button>
                <p
                  style={{
                    fontSize: "13px",
                    fontWeight: "500",
                    color: "var(--color-muted)",
                    textAlign: "center",
                    marginTop: "12px",
                  }}
                >
                  By signing up you agree to our Terms &amp; Privacy Policy.
                </p>
              </form>
            </div>
          )}

          {/* FORGOT PASSWORD */}
          {mode === "forgot" && (
            <>
              <p
                style={{
                  fontSize: "15px",
                  fontWeight: "500",
                  color: "var(--color-slate)",
                  marginBottom: "20px",
                  lineHeight: "1.65",
                }}
              >
                Enter your email and we'll send you a link to reset your
                password.
              </p>
              <form onSubmit={handleForgotPassword}>
                <div style={{ marginBottom: "20px" }}>
                  <label style={labelStyle}>Email</label>
                  <input aria-label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    style={inputStyle}
                  />
                </div>
                {TURNSTILE_SITE_KEY && (
                  <div
                    ref={turnstileRef}
                    className="cf-turnstile"
                    style={{ margin: "0 0 16px" }}
                  />
                )}
                <button
                  type="submit"
                  className="auth-primary-btn"
                  style={primaryBtn}
                  disabled={loading}
                >
                  {loading ? "Sending…" : "Send Reset Link"}
                </button>
              </form>
              <p
                style={{
                  textAlign: "center",
                  marginTop: "20px",
                  fontSize: "14px",
                }}
              >
                <button
                  className="auth-link"
                  style={linkBtn}
                  onClick={() => switchMode("signin")}
                >
                  <ArrowLeft
                    size={14}
                    strokeWidth={2.4}
                    style={{ marginRight: "4px", verticalAlign: "middle" }}
                  />{" "}
                  Back to Sign In
                </button>
              </p>
            </>
          )}

          {/* Browse without account */}
          {mode !== "forgot" && (
            <p
              style={{
                textAlign: "center",
                marginTop: "16px",
                fontSize: "14px",
              }}
            >
              <button
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: "500",
                  fontFamily: "var(--font-urbanist, system-ui)",
                  padding: 0,
                }}
                className="auth-browse"
                onClick={() => router.push("/")}
              >
                Browse without an account{" "}
                <ArrowRight
                  size={14}
                  strokeWidth={2.4}
                  style={{ marginLeft: "4px", verticalAlign: "middle" }}
                />
              </button>
            </p>
          )}
        </div>
      </div>
    </>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={null}>
      <AuthPageContent />
    </Suspense>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 48 48">
      <path
        fill={GOOGLE_LOGO.amber450}
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.5 6.8 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.9z"
      />
      <path
        fill={GOOGLE_LOGO.red500}
        d="M6.3 14.7l6.6 4.8C14.7 16 19.1 13 24 13c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.5 6.8 29.5 4 24 4 16.3 4 9.7 8.4 6.3 14.7z"
      />
      <path
        fill={GOOGLE_LOGO.green500}
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.3 35.5 26.8 36 24 36c-5.2 0-9.6-3.3-11.3-8H6.4C9.8 35.5 16.4 44 24 44z"
      />
      <path
        fill={GOOGLE_LOGO.blue500}
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.2 5.6l6.2 5.2C37 38.4 44 33 44 24c0-1.3-.1-2.7-.4-3.9z"
      />
    </svg>
  );
}
