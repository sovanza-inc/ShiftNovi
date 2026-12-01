"use client";

import { Camera, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Avatar, fieldClass, FormMessage } from "@/components/ui";
import { GENDERS, PERSON_ID_HELP, PERSON_TYPES, RELATIONSHIPS, type PersonType } from "@/lib/people/rules";
import { type PersonFormState, savePersonal } from "./actions";
import { FormActions, LabeledField, markDirty, PhoneInput, useKeepValuesAction } from "./form-bits";
import { Section } from "./profile-shell";

export type PersonalValues = {
  id?: string;
  personType: PersonType;
  firstName?: string;
  lastName?: string;
  code?: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  photoUrl?: string | null;
  emergencyName?: string | null;
  emergencyRelationship?: string | null;
  emergencyPhone?: string | null;
};

/** People › Personal (spec 1.3–1.13). */
export function PersonalForm({ v, today }: { v: PersonalValues; today: string }) {
  const [state, onSubmit, pending] = useKeepValuesAction<PersonFormState>(savePersonal, {});
  const fe = state.fieldErrors ?? {};
  const [preview, setPreview] = useState<string | null>(v.photoUrl ?? null);
  const [removed, setRemoved] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const [emergencyOpen, setEmergencyOpen] = useState(!!(v.emergencyName || v.emergencyPhone));
  const name = `${v.firstName ?? ""} ${v.lastName ?? ""}`.trim() || "New person";

  return (
    <form onSubmit={onSubmit} onChange={markDirty} className="grid gap-5" noValidate>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <input type="hidden" name="personType" value={v.personType} />
      {removed && <input type="hidden" name="removePhoto" value="on" />}

      <Section title="Personal details">
        <div className="mb-5 flex items-center gap-4">
          <span className="relative">
            <Avatar name={name} src={removed ? null : preview} size={72} />
            <Camera className="absolute -right-1 -bottom-1 size-6 rounded-full border-2 border-white bg-primary p-1 text-white" />
          </span>
          <div className="grid gap-1.5 text-xs">
            <span className="flex flex-wrap gap-2">
              <label className="inline-flex h-8 cursor-pointer items-center rounded-md border border-line bg-white px-3 font-medium text-ink hover:bg-canvas">
                {preview && !removed ? "Replace photo" : "Upload photo"}
                <input
                  type="file"
                  name="photo"
                  accept="image/jpeg,image/png"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setPhotoError(undefined);
                    if (!f) return;
                    if (!["image/jpeg", "image/png"].includes(f.type)) return setPhotoError("Upload a JPG or PNG photo.");
                    if (f.size > 5 * 1024 * 1024) return setPhotoError("The photo must be 5 MB or smaller.");
                    setRemoved(false);
                    setPreview(URL.createObjectURL(f));
                  }}
                />
              </label>
              {preview && !removed && (
                <button type="button" onClick={() => setRemoved(true)} className="h-8 rounded-md px-3 font-medium text-danger hover:bg-danger-soft">
                  Remove
                </button>
              )}
            </span>
            <span className={photoError || fe.photo ? "text-danger" : "text-subtle"}>{photoError ?? fe.photo ?? "JPG or PNG, up to 5 MB. Not used for face recognition."}</span>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <LabeledField label="First name" required error={fe.firstName}>
            <input name="firstName" defaultValue={v.firstName} autoComplete="given-name" className={fieldClass} />
          </LabeledField>
          <LabeledField label="Last name" required error={fe.lastName}>
            <input name="lastName" defaultValue={v.lastName} autoComplete="family-name" className={fieldClass} />
          </LabeledField>
          <LabeledField label="Person ID" required error={fe.code} help={PERSON_ID_HELP}>
            <input name="code" defaultValue={v.code} maxLength={9} autoCapitalize="characters" spellCheck={false} placeholder="e.g. EMP1045" className={`${fieldClass} font-mono`} />
          </LabeledField>
          <LabeledField label="Email" error={fe.email}>
            <input name="email" type="email" defaultValue={v.email ?? ""} autoComplete="email" className={fieldClass} />
          </LabeledField>
          <PhoneInput name="mobile" label="Mobile number" value={v.phone} error={fe.mobile} />
          <LabeledField label="Date of birth" error={fe.dateOfBirth}>
            <input name="dateOfBirth" type="date" max={today} defaultValue={v.dateOfBirth ?? ""} className={fieldClass} />
          </LabeledField>
          <LabeledField label="Gender" error={fe.gender}>
            <select name="gender" defaultValue={v.gender ?? ""} className={fieldClass}>
              <option value="">Select gender</option>
              {GENDERS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Person type">
            <input value={PERSON_TYPES[v.personType].label} readOnly className={fieldClass} aria-readonly />
          </LabeledField>
        </div>
      </Section>

      <section className="overflow-hidden rounded-card border border-line bg-white">
        <button type="button" onClick={() => setEmergencyOpen(!emergencyOpen)} aria-expanded={emergencyOpen} className="flex w-full items-center gap-2 bg-pale/60 px-5 py-2.5 text-left">
          <span className="text-[13px] font-semibold text-navy">Emergency contact details</span>
          <span className="text-[11px] text-subtle">(optional)</span>
          <span className="flex-1" />
          <ChevronDown className={`size-4 text-navy transition ${emergencyOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={emergencyOpen ? "grid gap-4 p-5 md:grid-cols-2" : "hidden"}>
          <LabeledField label="Contact name">
            <input name="emergencyName" defaultValue={v.emergencyName ?? ""} className={fieldClass} />
          </LabeledField>
          <LabeledField label="Relationship" error={fe.emergencyRelationship}>
            <select name="emergencyRelationship" defaultValue={v.emergencyRelationship ?? ""} className={fieldClass}>
              <option value="">Select relationship</option>
              {RELATIONSHIPS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </LabeledField>
          <PhoneInput name="emergencyPhone" label="Contact number" value={v.emergencyPhone} error={fe.emergencyPhone} />
        </div>
      </section>

      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <FormActions cancelHref={v.id ? `/people` : "/people/new"} pending={pending} />
    </form>
  );
}
