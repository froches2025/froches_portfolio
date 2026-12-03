"use client";

import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";
import { AlertIcon } from "./icons";

// Labelled inputs from the admin designs: a hint or counter under the field,
// and an error that replaces the hint, linked with aria-describedby and
// aria-invalid. 16 px text, so phones do not zoom on focus.

const control =
  "w-full rounded-sm border-[1.5px] bg-surface px-3.5 text-base text-ink placeholder:text-muted aria-invalid:border-danger";

type FieldProps = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Shows "n / max" for fields with a length limit. */
  max?: number;
  length?: number;
};

function Describe({ id, hint, error, max, length }: Omit<FieldProps, "label">) {
  if (error) {
    return (
      <p
        id={`${id}-d`}
        className="flex items-center gap-1.5 text-sm font-semibold text-danger"
      >
        <AlertIcon size={16} />
        {error}
      </p>
    );
  }
  if (!hint && max === undefined) return null;
  return (
    <p
      id={`${id}-d`}
      className="flex justify-between gap-3 text-[13px] text-muted"
    >
      <span>{hint}</span>
      {max !== undefined ? (
        <span>
          {length ?? 0} / {max}
        </span>
      ) : null}
    </p>
  );
}

function describedBy(props: Omit<FieldProps, "label">) {
  return props.error || props.hint || props.max !== undefined
    ? `${props.id}-d`
    : undefined;
}

export function TextField({
  id,
  label,
  hint,
  error,
  max,
  className,
  ...input
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const length = typeof input.value === "string" ? input.value.length : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={describedBy({ id, hint, error, max })}
        aria-invalid={error ? true : undefined}
        className={`${control} h-12 border-line ${className ?? ""}`}
        {...input}
      />
      <Describe id={id} hint={hint} error={error} max={max} length={length} />
    </div>
  );
}

export function TextArea({
  id,
  label,
  hint,
  error,
  max,
  ...input
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const length = typeof input.value === "string" ? input.value.length : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        aria-describedby={describedBy({ id, hint, error, max })}
        aria-invalid={error ? true : undefined}
        className={`${control} resize-y border-line py-3 leading-normal`}
        {...input}
      />
      <Describe id={id} hint={hint} error={error} max={max} length={length} />
    </div>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-[18px] border-t border-line py-6">
      <h2 className="text-[22px] font-extrabold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}
