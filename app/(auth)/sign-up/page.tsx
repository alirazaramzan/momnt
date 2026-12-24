"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormField } from "@/components/patterns";
import { Button, Label, PasswordInput, Select } from "@/components/ui";
import { BRAND_COPY } from "@/lib/brand/copy";
import type { SignupRole } from "@/lib/validators/auth";
import { signUp } from "../actions";

const ROLE_OPTIONS: Array<{ value: SignupRole; label: string; note: string }> = [
  { value: "client", label: "Client", note: "Book photographers or post an event gig." },
  { value: "agency", label: "Agency", note: "Manage multi-event bookings and briefs for clients." },
  { value: "photographer", label: "Photographer", note: "Build your portfolio and submit for verification." },
  { value: "vendor", label: "Vendor", note: "List verified studios, equipment, or production services." },
];

function SignInSwitchLink() {
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  return (
    <Link
      href={
        nextParam
          ? `/sign-in?next=${encodeURIComponent(nextParam)}`
          : "/sign-in"
      }
      className="font-medium text-midnight hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
    >
      Sign in
    </Link>
  );
}

export default function SignUpPage() {
  const [selectedRole, setSelectedRole] = useState<SignupRole>("client");
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullNameError, setFullNameError] = useState("");
  const [businessNameError, setBusinessNameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const activeRoleMeta =
    ROLE_OPTIONS.find((opt) => opt.value === selectedRole) ?? ROLE_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let valid = true;

    if (!fullName.trim() || fullName.trim().length < 2) {
      setFullNameError("Enter your full name");
      valid = false;
    } else {
      setFullNameError("");
    }

    if (selectedRole === "agency") {
      if (!businessName.trim() || businessName.trim().length < 2) {
        setBusinessNameError("Enter your agency or business name");
        valid = false;
      } else {
        setBusinessNameError("");
      }
    } else {
      setBusinessNameError("");
    }

    // Validate email
    if (!email.trim() || !email.includes("@") || !email.includes(".")) {
      setEmailError("Enter an email like name@example.com");
      valid = false;
    } else {
      setEmailError("");
    }

    // Validate password
    if (!password || password.length < 8) {
      setPasswordError("Enter a password with at least 8 characters");
      valid = false;
    } else {
      setPasswordError("");
    }

    if (!valid) return;

    const nextParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next") ?? undefined
        : undefined;

    // On success the server action redirects to /sign-in with a
    // "check your email" message, because email confirmation is required.
    setIsLoading(true);
    const result = await signUp({
      full_name: fullName,
      business_name: selectedRole === "agency" ? businessName : undefined,
      email,
      password,
      role: selectedRole,
      next: nextParam,
    });
    setIsLoading(false);
    if (!result.ok) {
      setFullNameError(result.fieldErrors.full_name ?? "");
      setBusinessNameError(result.fieldErrors.business_name ?? "");
      setRoleError(result.fieldErrors.role ?? "");
      setEmailError(result.fieldErrors.email ?? result.formError ?? "");
      setPasswordError(result.fieldErrors.password ?? "");
    }
  };

  return (
    <div className="space-y-6 w-full text-left">
      {/* Title */}
      <div className="space-y-1.5">
        <h1 className="font-display text-[28px] sm:text-[34px] leading-tight font-normal text-midnight">
          {BRAND_COPY.auth.signUp.heading}
        </h1>
        <p className="font-sans text-xs text-slate">
          {BRAND_COPY.auth.signUp.subheading}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Role selector dropdown */}
        <div className="space-y-1.5">
          <Label htmlFor="signup-role">I am joining as</Label>
          <Select
            id="signup-role"
            name="role"
            value={selectedRole}
            onChange={(e) => {
              const nextRole = e.target.value as SignupRole;
              setSelectedRole(nextRole);
              if (roleError) setRoleError("");
              if (nextRole !== "agency" && businessNameError) {
                setBusinessNameError("");
              }
            }}
            aria-invalid={Boolean(roleError)}
            aria-describedby="signup-role-hint"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
          <p id="signup-role-hint" className="font-sans text-xs text-slate">
            {activeRoleMeta.note}
          </p>
          {roleError && (
            <p
              role="alert"
              className="text-xs text-alert font-medium font-sans leading-tight mt-1"
            >
              {roleError}
            </p>
          )}
        </div>

        {/* Business / Agency name (shown only when Agency role is selected) */}
        {selectedRole === "agency" && (
          <FormField
            id="signup-business-name"
            label="Business or agency name"
            error={businessNameError}
            inputProps={{
              type: "text",
              name: "business_name",
              autoComplete: "organization",
              value: businessName,
              onChange: (e) => {
                setBusinessName(e.target.value);
                if (businessNameError) setBusinessNameError("");
              },
              placeholder: "e.g. Indus Events Studio",
            }}
          />
        )}

        {/* Full Name Field */}
        <FormField
          id="signup-full-name"
          label="Full name"
          error={fullNameError}
          inputProps={{
            type: "text",
            autoComplete: "name",
            value: fullName,
            onChange: (e) => {
              setFullName(e.target.value);
              if (fullNameError) setFullNameError("");
            },
          }}
        />

        {/* Email Field */}
        <FormField
          id="signup-email"
          label="Email"
          error={emailError}
          inputProps={{
            type: "email",
            autoComplete: "email",
            value: email,
            onChange: (e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError("");
            },
            placeholder: "name@example.com",
          }}
        />

        {/* Password Field with show/hide eye toggle */}
        <div className="space-y-1.5">
          <Label htmlFor="signup-password">Password</Label>
          <PasswordInput
            id="signup-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passwordError) setPasswordError("");
            }}
            placeholder="At least 8 characters"
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "signup-password-error" : undefined}
            className={
              passwordError
                ? "border-alert focus-visible:outline-alert"
                : undefined
            }
          />
          {passwordError && (
            <p
              id="signup-password-error"
              role="alert"
              className="text-xs text-alert font-medium font-sans leading-tight mt-1"
            >
              {passwordError}
            </p>
          )}
        </div>

        {/* Single Primary Action Button */}
        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isLoading}
            className="w-full"
          >
            {BRAND_COPY.auth.signUp.submit}
          </Button>
        </div>
      </form>

      {/* Quiet Link to Sign In */}
      <div className="text-center pt-2">
        <p className="font-sans text-xs text-slate">
          Already here?{" "}
          <Suspense
            fallback={
              <Link
                href="/sign-in"
                className="font-medium text-midnight hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
              >
                Sign in
              </Link>
            }
          >
            <SignInSwitchLink />
          </Suspense>
        </p>
      </div>
    </div>
  );
}
