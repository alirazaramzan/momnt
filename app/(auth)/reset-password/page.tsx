"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button, Label, PasswordInput } from "@/components/ui";
import { BRAND_COPY } from "@/lib/brand/copy";
import { updatePassword } from "../actions";

/**
 * Reached from the password reset email via /auth/callback, which signs the
 * person in before sending them here. Built from the same pieces as sign-in.
 */
export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!password || password.length < 8) {
      setPasswordError("Enter a password with at least 8 characters");
      return;
    }
    setPasswordError("");

    // On success the server action redirects to the dashboard for the role.
    setIsLoading(true);
    const result = await updatePassword({ password });
    setIsLoading(false);
    if (!result.ok) {
      setPasswordError(result.fieldErrors.password ?? result.formError ?? "");
    }
  };

  return (
    <div className="space-y-6 w-full text-left">
      {/* Title */}
      <div className="space-y-1.5">
        <h1 className="font-display text-[28px] sm:text-[34px] leading-tight font-normal text-midnight">
          {BRAND_COPY.auth.resetPassword.heading}
        </h1>
        <p className="font-sans text-xs text-slate">
          {BRAND_COPY.auth.resetPassword.subheading}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="reset-password">New password</Label>
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passwordError) setPasswordError("");
            }}
            placeholder="At least 8 characters"
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "reset-password-error" : undefined}
            className={
              passwordError
                ? "border-alert focus-visible:outline-alert"
                : undefined
            }
          />
          {passwordError && (
            <p
              id="reset-password-error"
              role="alert"
              className="text-xs text-alert font-medium font-sans leading-tight mt-1"
            >
              {passwordError}
            </p>
          )}
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isLoading}
            className="w-full"
          >
            Save new password
          </Button>
        </div>
      </form>

      <div className="text-center pt-2">
        <p className="font-sans text-xs text-slate">
          Link expired?{" "}
          <Link
            href="/sign-in"
            className="font-medium text-midnight hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
          >
            Request a new one
          </Link>
        </p>
      </div>
    </div>
  );
}

