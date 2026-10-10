"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAdShopMutation, type ShopSettings } from "@/lib/ad-shop";
import { cn } from "@/lib/utils";
import { Stepper } from "./parts";

export function Presets({ values, current, unit, onPick }: { values: number[]; current: string; unit: string; onPick: (v: number) => void }) {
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
          {v} {unit}
        </button>
      ))}
    </div>
  );
}

/** The shop's rules: how far ahead people may book, how close to the time, and how many slots one order takes. */
export function ShopRulesDialog({ open, onOpenChange, settings }: { open: boolean; onOpenChange: (open: boolean) => void; settings: ShopSettings }) {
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
          toast.success("Booking rules saved", { description: "The calendar now opens up to the new horizon." });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Booking rules" description="How the ad shop sells your calendar. They apply to every rate card; your own reservations ignore the first two.">
        <form id="shop-rules" noValidate onSubmit={submit} className="grid gap-5">
          <Field label="How far ahead" error={fields.horizonDays} hint="Slots further out than this don’t show in the shop yet; the horizon moves forward every day.">
            <Input value={horizon} onChange={(e) => setHorizon(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pr-2 text-[12px] text-muted-foreground">days</span>} />
            <Presets values={[14, 30, 60, 90, 180]} current={horizon} unit="d" onPick={(v) => setHorizon(String(v))} />
          </Field>
          <Field label="How close to the time" error={fields.leadHours} hint="Bookings close this long before a slot, so there’s time to review the ad and be paid.">
            <Input value={lead} onChange={(e) => setLead(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pr-2 text-[12px] text-muted-foreground">hours</span>} />
            <Presets values={[0, 2, 6, 12, 24, 48]} current={lead} unit="h" onPick={(v) => setLead(String(v))} />
          </Field>
          <Field label="Time to review an order" error={fields.reviewHours} hint="An order holds its times this long. Not decided by then, it expires and the times are freed.">
            <Input value={review} onChange={(e) => setReview(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pr-2 text-[12px] text-muted-foreground">hours</span>} />
            <Presets values={[6, 12, 24, 48, 72]} current={review} unit="h" onPick={(v) => setReview(String(v))} />
          </Field>
          <Field label="Slots in one order" error={fields.maxSlotsPerOrder}>
            <div className="flex flex-wrap items-center gap-4">
              <div className={cn("transition-opacity", unlimited && "pointer-events-none opacity-40")}>
                <Stepper value={perOrder} onChange={setPerOrder} min={1} max={50} label="Slots in one order" suffix={(n) => (n === 1 ? "slot" : "slots")} />
              </div>
              <label className="inline-flex items-center gap-2.5 text-[13px]">
                <Switch checked={unlimited} onCheckedChange={setUnlimited} />
                Any number of free slots
              </label>
            </div>
          </Field>
          {save.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(save.error)}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="shop-rules" loading={save.isPending}>
            Save the rules
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
