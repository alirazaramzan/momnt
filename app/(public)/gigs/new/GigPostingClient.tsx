"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { Button, Input, Select, Label, Textarea } from "@/components/ui";
import { createGigAction } from "@/lib/gigs/actions";
import {
  ALLOWED_GIG_IMAGE_TYPES,
  MAX_GIG_REFERENCE_BYTES,
  MAX_GIG_REFERENCE_IMAGES,
} from "@/lib/validators/gigs";

const EVENT_TYPES = [
  "Brand shoot",
  "Mehndi",
  "Full wedding",
  "Portrait session",
  "Nikah",
  "Corporate event",
];

const CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi"];

const BUDGET_GUIDE_DATA: Record<
  string,
  Record<string, { from: number; to: number }>
> = {
  "Brand shoot": {
    Lahore: { from: 75000, to: 160000 },
    Karachi: { from: 80000, to: 180000 },
    Islamabad: { from: 70000, to: 150000 },
    Rawalpindi: { from: 65000, to: 140000 },
  },
  Mehndi: {
    Karachi: { from: 100000, to: 250000 },
    Lahore: { from: 90000, to: 220000 },
    Islamabad: { from: 85000, to: 210000 },
    Rawalpindi: { from: 80000, to: 200000 },
  },
  "Full wedding": {
    Karachi: { from: 180000, to: 240000 },
    Lahore: { from: 160000, to: 210000 },
    Islamabad: { from: 150000, to: 200000 },
    Rawalpindi: { from: 140000, to: 190000 },
  },
  "Portrait session": {
    Lahore: { from: 35000, to: 60000 },
    Karachi: { from: 45000, to: 70000 },
    Islamabad: { from: 40000, to: 65000 },
    Rawalpindi: { from: 35000, to: 60000 },
  },
  Nikah: {
    Lahore: { from: 70000, to: 120000 },
    Karachi: { from: 80000, to: 130000 },
    Islamabad: { from: 70000, to: 115000 },
    Rawalpindi: { from: 65000, to: 110000 },
  },
  "Corporate event": {
    Lahore: { from: 50000, to: 110000 },
    Karachi: { from: 60000, to: 120000 },
    Islamabad: { from: 55000, to: 110000 },
    Rawalpindi: { from: 50000, to: 100000 },
  },
};

function addDaysIso(days: number): string {
  const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface GigPostingClientProps {
  signedIn?: boolean;
  role?: string | null;
}

export function GigPostingClient({
  signedIn = true,
  role = "client",
}: GigPostingClientProps) {
  // Form fields
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState("Brand shoot");
  const [city, setCity] = useState("Lahore");
  const [date, setDate] = useState(() => addDaysIso(14));
  const [hours, setHours] = useState("4");
  const [budgetFrom, setBudgetFrom] = useState("75000");
  const [budgetTo, setBudgetTo] = useState("160000");
  const [bidDeadline, setBidDeadline] = useState(() => addDaysIso(7));
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  // States
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdGigId, setCreatedGigId] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dynamic budget guide lookup
  const budgetGuide =
    BUDGET_GUIDE_DATA[eventType]?.[city] ||
    BUDGET_GUIDE_DATA["Brand shoot"]["Lahore"];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const incoming = Array.from(e.target.files);
    const valid: File[] = [];
    let fileError = "";

    for (const f of incoming) {
      if (
        !ALLOWED_GIG_IMAGE_TYPES.includes(
          f.type as (typeof ALLOWED_GIG_IMAGE_TYPES)[number]
        )
      ) {
        fileError = `"${f.name}" must be a JPEG, PNG, or WebP image.`;
        continue;
      }
      if (f.size > MAX_GIG_REFERENCE_BYTES) {
        fileError = `"${f.name}" exceeds the 5 MB per-image limit.`;
        continue;
      }
      valid.push(f);
    }

    setFiles((prev) => {
      const merged = [...prev, ...valid];
      if (merged.length > MAX_GIG_REFERENCE_IMAGES) {
        fileError = `Attach at most ${MAX_GIG_REFERENCE_IMAGES} reference images.`;
        return merged.slice(0, MAX_GIG_REFERENCE_IMAGES);
      }
      return merged;
    });

    setErrors((prev) => ({ ...prev, referenceImages: fileError }));
    e.target.value = "";
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    if (errors.referenceImages) {
      setErrors((prev) => ({ ...prev, referenceImages: "" }));
    }
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};

    if (!title.trim() || title.trim().length < 3) {
      nextErrors.title = "Enter a title for your gig (at least 3 characters).";
    }
    if (!eventType) {
      nextErrors.eventType = "Select an event type.";
    }
    if (!city) {
      nextErrors.city = "Select a city.";
    }
    if (!date) {
      nextErrors.date = "Select an event date.";
    }
    if (!hours || Number(hours) < 1) {
      nextErrors.hours = "Enter estimated shoot hours.";
    }
    if (!budgetFrom || Number(budgetFrom) < 1000) {
      nextErrors.budgetFrom = "Enter a starting budget of at least PKR 1,000.";
    }
    if (!budgetTo || Number(budgetTo) < 1000) {
      nextErrors.budgetTo = "Enter a maximum budget of at least PKR 1,000.";
    }

    if (
      budgetFrom &&
      budgetTo &&
      Number(budgetFrom) > Number(budgetTo)
    ) {
      nextErrors.budgetTo = "Maximum budget must be at least the starting budget.";
    }

    if (!bidDeadline) {
      nextErrors.bidDeadline = "Select a deadline for bids.";
    }

    if (date && bidDeadline) {
      const eventDateObj = new Date(`${date}T00:00:00+05:00`);
      const deadlineDateObj = new Date(`${bidDeadline}T23:59:59+05:00`);
      if (deadlineDateObj >= eventDateObj) {
        nextErrors.bidDeadline = "Bid deadline must be before the event date.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.set("title", title.trim());
      formData.set("eventType", eventType);
      formData.set("city", city);
      formData.set("eventDate", date);
      formData.set("hours", hours);
      formData.set("budgetMin", budgetFrom);
      formData.set("budgetMax", budgetTo);
      formData.set("bidDeadline", bidDeadline);
      formData.set("description", description.trim());
      for (const file of files) {
        formData.append("referenceImages", file);
      }

      const result = await createGigAction(formData);
      if (!result.ok) {
        if (result.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(result.fieldErrors)) {
            if (!v) continue;
            if (k === "eventDate") mapped.date = v;
            else if (k === "budgetMin") mapped.budgetFrom = v;
            else if (k === "budgetMax") mapped.budgetTo = v;
            else mapped[k] = v;
          }
          setErrors(mapped);
        }
        setSubmitError(result.error);
        return;
      }

      setCreatedGigId(result.gigId);
      setUploadedCount(result.referenceCount);
    } catch {
      setSubmitError("Something went wrong while posting your gig. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setTitle("");
    setEventType("Brand shoot");
    setCity("Lahore");
    setDate(addDaysIso(14));
    setHours("4");
    setBudgetFrom("75000");
    setBudgetTo("160000");
    setBidDeadline(addDaysIso(7));
    setDescription("");
    setFiles([]);
    setErrors({});
    setSubmitError(null);
    setCreatedGigId(null);
    setUploadedCount(0);
  };

  // Signed-out or non-client role guard
  if (!signedIn) {
    return (
      <div className="max-w-[640px] mx-auto px-6 py-12 md:py-16">
        <div className="border border-[#CFCFCB] bg-chalk p-8 rounded-[2px] space-y-5">
          <div className="space-y-2">
            <p className="font-sans text-xs text-slate">Gig board</p>
            <h1 className="font-serif text-[32px] md:text-[36px] text-midnight leading-tight">
              Sign in to post a gig
            </h1>
            <p className="font-sans text-base text-slate leading-relaxed">
              Sign in with a client or agency account to post a brief and
              receive private bids from verified photographers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href="/sign-in" tabIndex={-1}>
              <Button variant="primary" size="md">
                Sign in
              </Button>
            </Link>
            <Link href="/sign-up" tabIndex={-1}>
              <Button variant="secondary" size="md">
                Create account
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (role !== "client" && role !== "agency") {
    return (
      <div className="max-w-[640px] mx-auto px-6 py-12 md:py-16">
        <div className="border border-[#CFCFCB] bg-chalk p-8 rounded-[2px] space-y-5">
          <div className="space-y-2">
            <p className="font-sans text-xs text-slate">Gig board</p>
            <h1 className="font-serif text-[32px] md:text-[36px] text-midnight leading-tight">
              Client or agency account required
            </h1>
            <p className="font-sans text-base text-slate leading-relaxed">
              Only client and agency accounts can post gigs. If you are a
              verified photographer, browse open gigs and place a bid from your
              portal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href={role === "photographer" ? "/photographer/gigs" : "/gigs"}
              tabIndex={-1}
            >
              <Button variant="primary" size="md">
                {role === "photographer" ? "Open gig board" : "Back to gigs"}
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Success Confirmation View
  if (createdGigId) {
    return (
      <div className="max-w-[640px] mx-auto px-6 py-12 md:py-16">
        <div className="border border-[#CFCFCB] bg-chalk p-8 rounded-[2px] space-y-6">
          <div className="space-y-2">
            <p className="font-sans text-xs text-slate">Gig marketplace</p>
            <h1 className="font-serif text-[32px] md:text-[36px] text-midnight leading-tight">
              Gig posted
            </h1>
            <p className="font-sans text-base text-slate leading-relaxed">
              Your gig is live for verified photographers in {city}. You will
              receive notifications as bids arrive.
            </p>
          </div>

          <div className="border-t border-b border-[#CFCFCB] py-5 space-y-3">
            <div className="flex items-center justify-between text-sm font-sans">
              <span className="text-slate">Title</span>
              <span className="font-medium text-midnight truncate max-w-[280px]">
                {title}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm font-sans">
              <span className="text-slate">Event & city</span>
              <span className="font-medium text-midnight">
                {eventType} &bull; {city}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm font-sans">
              <span className="text-slate">Date & hours</span>
              <span className="font-medium text-midnight tabular-nums">
                {date} &bull; {hours} hours
              </span>
            </div>
            <div className="flex items-center justify-between text-sm font-sans">
              <span className="text-slate">Budget range</span>
              <span className="font-semibold tabular-nums text-midnight">
                PKR {Number(budgetFrom).toLocaleString()} &ndash;{" "}
                {Number(budgetTo).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm font-sans">
              <span className="text-slate">Bid deadline</span>
              <span className="font-medium text-midnight tabular-nums">
                {bidDeadline}
              </span>
            </div>
            {uploadedCount > 0 && (
              <div className="flex items-center justify-between text-sm font-sans">
                <span className="text-slate">Reference frames</span>
                <span className="text-slate tabular-nums">
                  {uploadedCount} {uploadedCount === 1 ? "image" : "images"}{" "}
                  attached
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href={`/client/gigs/${createdGigId}`} tabIndex={-1}>
              <Button variant="primary" size="md">
                View gig & bids
              </Button>
            </Link>
            <Link href="/client/gigs" tabIndex={-1}>
              <Button variant="secondary" size="md">
                My gigs
              </Button>
            </Link>
            <Button variant="quiet" size="md" onClick={handleReset}>
              Post another gig
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1120px] mx-auto px-6 py-8 md:py-12">
      {/* Top context header */}
      <div className="mb-8">
        <Link
          href="/client/gigs"
          className="font-sans text-xs text-slate hover:text-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px] transition-colors mb-2 inline-block"
        >
          &larr; Back to my gigs
        </Link>
        <h1 className="font-serif text-[32px] md:text-[36px] text-midnight leading-tight">
          Post a gig
        </h1>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mb-6 border border-alert bg-chalk px-4 py-3 rounded-[2px] text-sm font-sans text-alert"
        >
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 lg:gap-12 items-start">
          {/* Left Column: Form Fields */}
          <div className="space-y-5">
            {/* Title field */}
            <div>
              <Label htmlFor="gig-title">Title</Label>
              <Input
                id="gig-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) {
                    setErrors((prev) => ({ ...prev, title: "" }));
                  }
                }}
                placeholder="Brand shoot for a new cafe"
                className={errors.title ? "border-alert" : ""}
              />
              {errors.title && (
                <p className="text-xs text-alert font-sans mt-1">
                  {errors.title}
                </p>
              )}
            </div>

            {/* Two-column grid of Event type, City, Date, Hours, Budget from, Budget to */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="event-type">Event type</Label>
                <Select
                  id="event-type"
                  value={eventType}
                  onChange={(e) => {
                    setEventType(e.target.value);
                    if (errors.eventType) {
                      setErrors((prev) => ({ ...prev, eventType: "" }));
                    }
                  }}
                  className={errors.eventType ? "border-alert" : ""}
                >
                  {EVENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
                {errors.eventType && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.eventType}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="gig-city">City</Label>
                <Select
                  id="gig-city"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (errors.city) {
                      setErrors((prev) => ({ ...prev, city: "" }));
                    }
                  }}
                  className={errors.city ? "border-alert" : ""}
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                {errors.city && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.city}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="event-date">Date</Label>
                <Input
                  id="event-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    if (errors.date) {
                      setErrors((prev) => ({ ...prev, date: "" }));
                    }
                  }}
                  className={errors.date ? "border-alert" : ""}
                />
                {errors.date && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.date}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="gig-hours">Hours</Label>
                <Input
                  id="gig-hours"
                  type="number"
                  min="1"
                  max="48"
                  value={hours}
                  onChange={(e) => {
                    setHours(e.target.value);
                    if (errors.hours) {
                      setErrors((prev) => ({ ...prev, hours: "" }));
                    }
                  }}
                  placeholder="4"
                  className={errors.hours ? "border-alert" : ""}
                />
                {errors.hours && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.hours}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="budget-from">Budget from (PKR)</Label>
                <Input
                  id="budget-from"
                  type="number"
                  step="1000"
                  value={budgetFrom}
                  onChange={(e) => {
                    setBudgetFrom(e.target.value);
                    if (errors.budgetFrom || errors.budgetTo) {
                      setErrors((prev) => ({
                        ...prev,
                        budgetFrom: "",
                        budgetTo: "",
                      }));
                    }
                  }}
                  placeholder="75000"
                  className={errors.budgetFrom ? "border-alert" : ""}
                />
                {errors.budgetFrom && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.budgetFrom}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="budget-to">Budget to (PKR)</Label>
                <Input
                  id="budget-to"
                  type="number"
                  step="1000"
                  value={budgetTo}
                  onChange={(e) => {
                    setBudgetTo(e.target.value);
                    if (errors.budgetTo) {
                      setErrors((prev) => ({ ...prev, budgetTo: "" }));
                    }
                  }}
                  placeholder="160000"
                  className={errors.budgetTo ? "border-alert" : ""}
                />
                {errors.budgetTo && (
                  <p className="text-xs text-alert font-sans mt-1">
                    {errors.budgetTo}
                  </p>
                )}
              </div>
            </div>

            {/* Bid deadline */}
            <div>
              <Label htmlFor="bid-deadline">Bid deadline</Label>
              <Input
                id="bid-deadline"
                type="date"
                value={bidDeadline}
                onChange={(e) => {
                  setBidDeadline(e.target.value);
                  if (errors.bidDeadline) {
                    setErrors((prev) => ({ ...prev, bidDeadline: "" }));
                  }
                }}
                className={errors.bidDeadline ? "border-alert" : ""}
              />
              {errors.bidDeadline && (
                <p className="text-xs text-alert font-sans mt-1">
                  {errors.bidDeadline}
                </p>
              )}
            </div>

            {/* Brief / Description */}
            <div>
              <Label htmlFor="gig-description" optional>
                Brief and requirements
              </Label>
              <Textarea
                id="gig-description"
                rows={4}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) {
                    setErrors((prev) => ({ ...prev, description: "" }));
                  }
                }}
                placeholder="Describe venue lighting, guest count, preferred style, and key deliverables."
                className={errors.description ? "border-alert" : ""}
              />
              {errors.description && (
                <p className="text-xs text-alert font-sans mt-1">
                  {errors.description}
                </p>
              )}
            </div>

            {/* Reference images - accessible dashed upload area */}
            <div>
              <Label htmlFor="reference-images-input" optional>
                Reference images
              </Label>
              <div
                role="button"
                tabIndex={0}
                aria-label="Upload reference images"
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className="border border-dashed border-[#CFCFCB] hover:border-midnight/40 rounded-[2px] p-6 text-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight bg-mist/10"
              >
                <input
                  id="reference-images-input"
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                  tabIndex={-1}
                />
                <p className="font-sans text-sm font-medium text-midnight">
                  Click or press Enter to choose reference images
                </p>
                <p className="font-sans text-xs text-slate mt-1">
                  Attach moodboards, venue snapshots, or lighting guides (JPEG,
                  PNG, WebP, up to 5 MB each, max 10)
                </p>

                {files.length > 0 && (
                  <div
                    className="mt-4 flex flex-wrap gap-2 justify-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {files.map((file, idx) => (
                      <span
                        key={`${file.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-sans bg-mist/50 text-midnight border border-[#CFCFCB]"
                      >
                        <span className="truncate max-w-[200px]">
                          {file.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFile(idx)}
                          aria-label={`Remove ${file.name}`}
                          className="text-slate hover:text-alert font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px] px-0.5"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {errors.referenceImages && (
                <p className="text-xs text-alert font-sans mt-1">
                  {errors.referenceImages}
                </p>
              )}
            </div>

            {/* Primary Submit Button */}
            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isSubmitting}
                className="w-full sm:w-auto"
              >
                Post gig
              </Button>
            </div>
          </div>

          {/* Right Column: Sticky Budget Guide */}
          <div className="lg:sticky lg:top-24 self-start">
            <div className="border-t border-[#C2A267] pt-4 space-y-2">
              <h2 className="font-sans text-base font-semibold text-midnight">
                Budget guide
              </h2>
              <p className="font-sans text-sm text-slate">
                Typical packages for {eventType.toLowerCase()} in {city}
              </p>
              <div className="font-serif text-[26px] md:text-[32px] leading-tight text-midnight tabular-nums py-1">
                PKR {budgetGuide.from.toLocaleString()} &ndash;{" "}
                {budgetGuide.to.toLocaleString()}
              </div>
              <p className="font-sans text-xs text-slate leading-relaxed">
                Based on photographer packages on Momnt. Only verified
                photographers can bid.
              </p>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
