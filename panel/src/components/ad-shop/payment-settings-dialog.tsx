"use client";

import { CheckCircle2, KeyRound, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { api, ApiError, errorMessage } from "@/lib/api";
import { networkLabels, usePaymentsMutation, type Network, type PaymentSettings } from "@/lib/payments";
import { cn } from "@/lib/utils";
import { Presets } from "./shop-rules-dialog";

type Test = { block: number; network: Network; hasKey: boolean };

/**
 * Where advertisers pay and how long they have: the owner's TRON address (checked to its last character), the network,
 * the TronGrid key (sent once, kept encrypted, never shown again), the payment window and the time for the rest.
 */
export function PaymentSettingsDialog({ open, onOpenChange, settings }: { open: boolean; onOpenChange: (open: boolean) => void; settings: PaymentSettings }) {
  const [loaded, setLoaded] = React.useState(false);
  const [address, setAddress] = React.useState("");
  const [network, setNetwork] = React.useState<Network>("mainnet");
  const [key, setKey] = React.useState("");
  const [clearKey, setClearKey] = React.useState(false);
  const [windowMinutes, setWindowMinutes] = React.useState("");
  const [graceHours, setGraceHours] = React.useState("");
  const [tested, setTested] = React.useState<Test | null>(null);
  if (open !== loaded) {
    setLoaded(open);
    if (open) {
      setAddress(settings.address ?? "");
      setNetwork(settings.network);
      setKey("");
      setClearKey(false);
      setWindowMinutes(String(settings.windowMinutes));
      setGraceHours(String(settings.graceHours));
      setTested(null);
    }
  }

  const save = usePaymentsMutation<object, PaymentSettings>((body) => api<PaymentSettings>("/ad-shop/payments/settings", { method: "PUT", body }));
  const test = usePaymentsMutation<{ network: Network; apiKey: string | null }, Test>((body) =>
    api<Test>("/ad-shop/payments/settings/test", { method: "POST", body }),
  );
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const keyState = clearKey ? "removed" : key.trim() ? "new" : settings.hasKey ? "kept" : "none";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(
      {
        address: address.trim() || null,
        network,
        apiKey: key.trim() || null,
        clearKey,
        windowMinutes: Number(windowMinutes || 0),
        graceHours: Number(graceHours || 0),
      },
      {
        onSuccess: (saved) => {
          toast.success("Payment settings saved", {
            description: saved.ready ? `Approved orders are paid to this address on the ${networkLabels[saved.network]}.` : "Add an address to start approving orders.",
          });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title="Payment settings" description="Advertisers pay approved orders in USDT (TRC-20) straight to your own TRON address. Each payment is checked on the chain through TronGrid.">
        <form id="payment-settings" noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <Field label="Your TRON address" error={fields.address} hint="The wallet that receives the USDT. Copy it from the wallet itself: one wrong character and the checksum catches it.">
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value.replace(/\s/g, ""))}
              placeholder="T…"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-[13px]"
            />
          </Field>

          <Field label="Network" error={fields.network} hint={network === "nile" ? "Test USDT only: for trying the shop out end to end. Switch to mainnet before real advertisers pay." : "Real USDT, Tether’s official contract on TRON."}>
            <div className="max-w-full overflow-x-auto">
              <Segmented<Network>
                label="Network"
                value={network}
                onChange={(n) => {
                  setNetwork(n);
                  setTested(null);
                }}
                options={[
                  { value: "mainnet", label: "TRON mainnet" },
                  { value: "nile", label: "Nile testnet" },
                ]}
              />
            </div>
          </Field>

          <Field
            label="TronGrid API key"
            error={fields.apiKey}
            hint={
              <>
                Free at <a href="https://www.trongrid.io" target="_blank" rel="noreferrer" className="text-blue-text hover:underline">trongrid.io</a>. Without one TronGrid slows checks right down. It’s stored encrypted and never shown again.
              </>
            }
          >
            {settings.hasKey && !key && (
              <div className={cn("flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-[13px]", clearKey && "opacity-60")}>
                <KeyRound className="size-4 text-muted-foreground" />
                <span className="font-mono">{clearKey ? "Removed on save" : settings.keyHint}</span>
                <span className="text-muted-foreground">{clearKey ? "" : "saved"}</span>
                <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => setClearKey(!clearKey)}>
                  {clearKey ? "Keep it" : <><Trash2 /> Remove</>}
                </Button>
              </div>
            )}
            <PasswordInput
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setClearKey(false);
                setTested(null);
              }}
              placeholder={settings.hasKey ? "Paste a new key to replace it" : "Paste your key"}
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-[13px]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={test.isPending}
                disabled={keyState === "removed"}
                onClick={() => test.mutate({ network, apiKey: key.trim() || null }, { onSuccess: setTested, onError: () => setTested(null) })}
              >
                Test TronGrid
              </Button>
              {tested && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-green-text">
                  <CheckCircle2 className="size-3.5" /> Reached the {networkLabels[tested.network]}, block {tested.block.toLocaleString("en-US")}
                  {!tested.hasKey && <span className="text-muted-foreground"> (without a key)</span>}
                </span>
              )}
              {test.error && !tested && <span className="text-[12.5px] text-rose-text">{errorMessage(test.error)}</span>}
            </div>
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Time to pay" error={fields.windowMinutes} hint="From approval. Their times stay held meanwhile, never past the first one.">
              <Input value={windowMinutes} onChange={(e) => setWindowMinutes(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">min</span>} />
              <Presets values={[15, 30, 60, 180]} current={windowMinutes} unit="min" onPick={(v) => setWindowMinutes(String(v))} />
            </Field>
            <Field label="Time for the rest" error={fields.graceHours} hint="Once they’ve paid part of it. Reminders go out before it ends.">
              <Input value={graceHours} onChange={(e) => setGraceHours(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">hours</span>} />
              <Presets values={[12, 24, 48, 72]} current={graceHours} unit="h" onPick={(v) => setGraceHours(String(v))} />
            </Field>
          </div>
          {save.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(save.error)}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button type="submit" form="payment-settings" loading={save.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
