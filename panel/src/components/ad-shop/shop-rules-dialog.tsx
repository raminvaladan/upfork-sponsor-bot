"use client";

import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAdShopMutation, type ShopSettings } from "@/lib/ad-shop";
import { digits, type Copy } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Stepper } from "./parts";

export function Presets({ values, current, unit, onPick }: { values: number[]; current: string; unit: string; onPick: (v: number) => void }) {
  const lang = useLang();
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className={cn(
            "focus-ring h-7 rounded-full border px-2.5 font-mono text-[11.5px] transition-colors",
            String(v) === current ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {digits(lang, v)} {unit}
        </button>
      ))}
    </div>
  );
}

const COPY: Copy<{
  saved: string;
  savedHint: string;
  title: string;
  description: string;
  horizon: string;
  horizonHint: string;
  lead: string;
  leadHint: string;
  review: string;
  reviewHint: string;
  perOrder: string;
  slots: (n: number) => string;
  anyNumber: string;
  days: string;
  hours: string;
  d: string;
  h: string;
  cancel: string;
  save: string;
}> = {
  en: {
    saved: "Booking rules saved",
    savedHint: "The calendar now opens up to the new horizon.",
    title: "Booking rules",
    description: "How the ad shop sells your calendar. They apply to every rate card; your own reservations ignore the first two.",
    horizon: "How far ahead",
    horizonHint: "Slots further out than this don’t show in the shop yet; the horizon moves forward every day.",
    lead: "How close to the time",
    leadHint: "Bookings close this long before a slot, so there’s time to review the ad and be paid.",
    review: "Time to review an order",
    reviewHint: "An order holds its times this long. Not decided by then, it expires and the times are freed.",
    perOrder: "Slots in one order",
    slots: (n) => (n === 1 ? "slot" : "slots"),
    anyNumber: "Any number of free slots",
    days: "days",
    hours: "hours",
    d: "d",
    h: "h",
    cancel: "Cancel",
    save: "Save the rules",
  },
  fa: {
    saved: "قوانین رزرو ذخیره شد",
    savedHint: "تقویم حالا تا بازهٔ تازه باز است.",
    title: "قوانین رزرو",
    description: "فروشگاه تبلیغات تقویم شما را این‌طور می‌فروشد. برای همهٔ تعرفه‌ها اعمال می‌شوند؛ رزروهای خودتان دو مورد اول را نادیده می‌گیرند.",
    horizon: "تا چند روز جلوتر",
    horizonHint: "جایگاه‌های دورتر از این هنوز در فروشگاه دیده نمی‌شوند؛ این مرز هر روز جلوتر می‌رود.",
    lead: "تا چه مدت پیش از زمان",
    leadHint: "رزرو این مدت پیش از هر جایگاه بسته می‌شود، تا برای بررسی تبلیغ و دریافت پول وقت باشد.",
    review: "مهلت بررسی سفارش",
    reviewHint: "سفارش زمان‌هایش را این مدت نگه می‌دارد. اگر تا آن موقع تصمیمی نگیرید، منقضی می‌شود و زمان‌ها آزاد می‌شوند.",
    perOrder: "جایگاه در هر سفارش",
    slots: () => "جایگاه",
    anyNumber: "هر تعداد جایگاه آزاد",
    days: "روز",
    hours: "ساعت",
    d: "روز",
    h: "ساعت",
    cancel: "انصراف",
    save: "ذخیرهٔ قوانین",
  },
};

/** The shop's rules: how far ahead people may book, how close to the time, and how many slots one order takes. */
export function ShopRulesDialog({ open, onOpenChange, settings }: { open: boolean; onOpenChange: (open: boolean) => void; settings: ShopSettings }) {
  const lang = useLang();
  const t = COPY[lang];
  const [loaded, setLoaded] = React.useState(false);
  const [horizon, setHorizon] = React.useState("");
  const [lead, setLead] = React.useState("");
  const [unlimited, setUnlimited] = React.useState(false);
  const [perOrder, setPerOrder] = React.useState(3);
  const [review, setReview] = React.useState("");
  if (open !== loaded) {
    setLoaded(open);
    if (open) {
      setHorizon(String(settings.horizonDays));
      setLead(String(settings.leadHours));
      setUnlimited(settings.maxSlotsPerOrder === null);
      setPerOrder(settings.maxSlotsPerOrder ?? 3);
      setReview(String(settings.reviewHours));
    }
  }

  const save = useAdShopMutation<ShopSettings, ShopSettings>((body) => api<ShopSettings>("/ad-shop/settings", { method: "PUT", body }));
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(
      { horizonDays: Number(horizon || 0), leadHours: Number(lead || 0), maxSlotsPerOrder: unlimited ? null : perOrder, reviewHours: Number(review || 0) },
      {
        onSuccess: () => {
          toast.success(t.saved, { description: t.savedHint });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t.title} description={t.description}>
        <form id="shop-rules" noValidate onSubmit={submit} className="grid gap-5">
          <Field label={t.horizon} error={fields.horizonDays} hint={t.horizonHint}>
            <Input value={horizon} onChange={(e) => setHorizon(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.days}</span>} />
            <Presets values={[14, 30, 60, 90, 180]} current={horizon} unit={t.d} onPick={(v) => setHorizon(String(v))} />
          </Field>
          <Field label={t.lead} error={fields.leadHours} hint={t.leadHint}>
            <Input value={lead} onChange={(e) => setLead(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.hours}</span>} />
            <Presets values={[0, 2, 6, 12, 24, 48]} current={lead} unit={t.h} onPick={(v) => setLead(String(v))} />
          </Field>
          <Field label={t.review} error={fields.reviewHours} hint={t.reviewHint}>
            <Input value={review} onChange={(e) => setReview(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.hours}</span>} />
            <Presets values={[6, 12, 24, 48, 72]} current={review} unit={t.h} onPick={(v) => setReview(String(v))} />
          </Field>
          <Field label={t.perOrder} error={fields.maxSlotsPerOrder}>
            <div className="flex flex-wrap items-center gap-4">
              <div className={cn("transition-opacity", unlimited && "pointer-events-none opacity-40")}>
                <Stepper value={perOrder} onChange={setPerOrder} min={1} max={50} label={t.perOrder} suffix={t.slots} />
              </div>
              <label className="inline-flex items-center gap-2.5 text-[13px]">
                <Switch checked={unlimited} onCheckedChange={setUnlimited} />
                {t.anyNumber}
              </label>
            </div>
          </Field>
          {save.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(save.error)}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="shop-rules" loading={save.isPending}>
            {t.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
