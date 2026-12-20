"use client";

import { useState } from "react";
import { MIN_PASSWORD, USERNAME_RULE, authMessage, passwordTooLong, register, signIn } from "@/lib/auth";

type Mode = "login" | "register";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Log in (username or dev email) / Register (username). Used on the welcome screen and in Settings.
 * `guestProgress` (when the player is a guest with progress) makes "Log in" ask first, because
 * that guest's progress stays behind on this device.
 */
export function AuthForms({
  initial = "register",
  guestProgress,
}: {
  initial?: Mode;
  guestProgress?: { characters: number; gems: number; stages: number } | null;
}) {
  const [mode, setMode] = useState<Mode>(initial);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="tablist">
        {(["register", "login"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`font-pixel text-[0.7rem] py-3 ${mode === m ? "bg-panel-light text-ssr" : "bg-ink/60 text-muted"}`}
          >
            {m === "register" ? "Register" : "Log in"}
          </button>
        ))}
      </div>
      {mode === "register" ? <RegisterForm /> : <LoginForm guestProgress={guestProgress} />}
    </div>
  );
}

function Field(props: {
  label: string;
  type?: string;
  value: string;
  onChange(v: string): void;
  autoComplete: string;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted text-base">{props.label}</span>
      <input
        type={props.type ?? "text"}
        value={props.value}
        autoComplete={props.autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => props.onChange(e.target.value)}
        className="bg-ink border-2 border-line px-2 py-2 focus:border-ssr outline-none"
      />
      {props.hint && <span className="text-muted text-base leading-tight">{props.hint}</span>}
    </label>
  );
}

function RegisterForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = username.trim().toLowerCase();
  const problem = !USERNAME_RULE.test(name)
    ? "Username: 3-16 letters, numbers or _."
    : password.length < MIN_PASSWORD
      ? `Password: at least ${MIN_PASSWORD} characters.`
      : passwordTooLong(password)
        ? "Password is too long."
        : password !== again
        ? "The two passwords are different."
        : null;

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (problem) return setError(problem);
        setBusy(true);
        setError(null);
        try {
          await register(name, password); // reloads the page on success
        } catch (err) {
          setError(authMessage(err));
          setBusy(false);
        }
      }}
    >
      <Field label="Username" value={username} onChange={setUsername} autoComplete="username" hint="3-16 letters, numbers or _" />
      <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
      <Field label="Password again" type="password" value={again} onChange={setAgain} autoComplete="new-password" />
      <p className="text-energy text-base leading-tight">
        There is no password recovery yet: write your password down somewhere safe.
      </p>
      {error && (
        <p className="text-hp-low" role="alert">
          {error}
        </p>
      )}
      <button className="pixel-btn gold w-full" disabled={busy}>
        {busy ? "Saving..." : "Register"}
      </button>
    </form>
  );
}

function LoginForm({ guestProgress }: { guestProgress?: { characters: number; gems: number; stages: number } | null }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(identifier, password); // reloads the page on success
    } catch (err) {
      setError(authMessage(err));
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!identifier.trim() || !password) return setError("Enter your username and password.");
        if (guestProgress && !confirming) return setConfirming(true);
        void go();
      }}
    >
      <Field label="Username (or email)" value={identifier} onChange={setIdentifier} autoComplete="username" />
      <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
      {confirming && guestProgress && (
        <div className="bg-ink/70 p-3 space-y-2" role="alertdialog" aria-label="Leave guest progress">
          <p>
            You are playing as a guest with {plural(guestProgress.characters, "character")},{" "}
            {guestProgress.gems.toLocaleString("en-US")} gems and {plural(guestProgress.stages, "stage")} cleared. Logging in leaves that guest progress behind. Register instead to keep it.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="pixel-btn crimson" disabled={busy}>
              Log in anyway
            </button>
            <button type="button" className="pixel-btn secondary" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="text-hp-low" role="alert">
          {error}
        </p>
      )}
      {!confirming && (
        <button className="pixel-btn blue w-full" disabled={busy}>
          {busy ? "Logging in..." : "Log in"}
        </button>
      )}
    </form>
  );
}
