"use client";

import { CheckCircle2, KeyRound, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/toggle";
import { api, ApiError, errorMessage } from "@/lib/api";
import { count } from "@/lib/format";
import { ltr, type Copy } from "@/lib/i18n";
import { networkLabel, usdtExact, usePaymentsMutation, useTrxPrice, type Network, type PaymentSettings } from "@/lib/payments";
import { cn } from "@/lib/utils";
import { Presets } from "./shop-rules-dialog";

type Test = { block: number; network: Network; hasKey: boolean };

const COPY: Copy<{
  saved: string;
  savedReady: (network: string) => string;
  savedNoAddress: string;
  title: string;
  description: string;
  address: string;
  addressHint: string;
  network: string;
  nileHint: string;
  mainnetHint: string;
  key: string;
  keyHint: (link: React.ReactNode) => React.ReactNode;
  removedOnSave: string;
  saved_: string;
  keep: string;
  remove: string;
  replaceKey: string;
  pasteKey: string;
  test: string;
  reached: (network: string, block: string) => string;
  noKey: string;
  coins: string;
  acceptTrx: string;
  acceptTrxHint: string;
  trxPrice: string;
  market: string;
  fixed: string;
  marketNow: (price: string) => string;
  marketNone: string;
  fixedHint: string;
  perTrx: string;
  timeToPay: string;
  timeToPayHint: string;
  min: string;
  rest: string;
  restHint: string;
  hours: string;
  h: string;
  cancel: string;
  save: string;
}> = {
  en: {
    saved: "Payment settings saved",
    savedReady: (network) => `Approved orders are paid to this address on the ${network}.`,
    savedNoAddress: "Add an address to start approving orders.",
    title: "Payment settings",
    description: "Advertisers pay approved orders in USDT (TRC-20), or in TRX if you take it, straight to your own TRON address. Each payment is checked on the chain through TronGrid.",
    address: "Your TRON address",
    addressHint: "The wallet that receives the payments, USDT and TRX alike. Copy it from the wallet itself: one wrong character and the checksum catches it.",
    network: "Network",
    nileHint: "Test coins only: for trying the shop out end to end. Switch to mainnet before real advertisers pay.",
    mainnetHint: "Real coins: USDT on Tether’s official contract, and TRX.",
    key: "TronGrid API key",
    keyHint: (link) => (
      <>
        Free at {link}. Without one TronGrid slows checks right down. It’s stored encrypted and never shown again.
      </>
    ),
    removedOnSave: "Removed on save",
    saved_: "saved",
    keep: "Keep it",
    remove: "Remove",
    replaceKey: "Paste a new key to replace it",
    pasteKey: "Paste your key",
    test: "Test TronGrid",
    reached: (network, block) => `Reached the ${network}, block ${block}`,
    noKey: " (without a key)",
    coins: "Coins",
    acceptTrx: "Take TRX too",
    acceptTrxHint:
      "TRON’s own coin, sent to the same address. Its fee is tiny, so it suits small orders. Cards priced in USDT are then quoted in TRX as well, at the rate when an order is approved, which it keeps. Cards priced in TRX always take TRX, and USDT at that rate.",
    trxPrice: "TRX price",
    market: "Market",
    fixed: "Fixed",
    marketNow: (price) => `1 TRX ≈ ${price} now. Each order locks the price of the moment it’s approved.`,
    marketNone: "The market price can’t be fetched right now: orders are quoted in their own coin only until it can, or set a fixed price.",
    fixedHint: "What 1 TRX counts for. Orders are quoted and counted at it.",
    perTrx: "USDT per TRX",
    timeToPay: "Time to pay",
    timeToPayHint: "From approval. Their times stay held meanwhile, never past the first one.",
    min: "min",
    rest: "Time for the rest",
    restHint: "Once they’ve paid part of it. Reminders go out before it ends.",
    hours: "hours",
    h: "h",
    cancel: "Cancel",
    save: "Save",
  },
  fa: {
    saved: "تنظیمات پرداخت ذخیره شد",
    savedReady: (network) => `سفارش‌های تأییدشده روی ${network} به این آدرس پرداخت می‌شوند.`,
    savedNoAddress: "برای شروع تأیید سفارش‌ها یک آدرس اضافه کنید.",
    title: "تنظیمات پرداخت",
    description: "تبلیغ‌دهنده‌ها سفارش‌های تأییدشده را به USDT (TRC-20)، یا اگر بپذیرید به TRX، مستقیم به آدرس TRON خود شما پرداخت می‌کنند. هر پرداخت از طریق TronGrid روی زنجیره بررسی می‌شود.",
    address: "آدرس TRON شما",
    addressHint: "کیف پولی که پرداخت‌ها، چه USDT چه TRX، به آن می‌رسد. آن را از خود کیف پول کپی کنید: اگر یک نویسه اشتباه باشد، چک‌سام آن را می‌گیرد.",
    network: "شبکه",
    nileHint: "فقط ارزهای آزمایشی: برای امتحان کامل فروشگاه. پیش از پرداخت تبلیغ‌دهنده‌های واقعی به شبکهٔ اصلی بروید.",
    mainnetHint: "ارزهای واقعی: USDT روی قرارداد رسمی Tether، و TRX.",
    key: "کلید API از TronGrid",
    keyHint: (link) => (
      <>
        رایگان در {link}. بدون آن، TronGrid بررسی‌ها را خیلی کند می‌کند. رمزگذاری‌شده نگه داشته می‌شود و دیگر هرگز نمایش داده نمی‌شود.
      </>
    ),
    removedOnSave: "هنگام ذخیره حذف می‌شود",
    saved_: "ذخیره‌شده",
    keep: "نگهش دار",
    remove: "حذف",
    replaceKey: "برای جایگزینی، کلید تازه را بچسبانید",
    pasteKey: "کلیدتان را بچسبانید",
    test: "آزمایش TronGrid",
    reached: (network, block) => `به ${network} رسید، بلوک ${block}`,
    noKey: " (بدون کلید)",
    coins: "ارزها",
    acceptTrx: "TRX هم پذیرفته شود",
    acceptTrxHint:
      "ارز خود ترون، به همان آدرس. کارمزدش ناچیز است، پس برای سفارش‌های کوچک مناسب است. تعرفه‌های USDT آن‌وقت به TRX هم اعلام می‌شوند، با نرخ لحظهٔ تأیید سفارش، که همان را نگه می‌دارد. تعرفه‌های TRX همیشه TRX می‌گیرند، و USDT را هم با همان نرخ.",
    trxPrice: "قیمت TRX",
    market: "قیمت بازار",
    fixed: "نرخ ثابت",
    marketNow: (price) => `قیمت بازار الان: ${ltr(`1 TRX ≈ ${price}`)}. هر سفارش قیمت لحظهٔ تأییدش را ثابت نگه می‌دارد.`,
    marketNone: "قیمت بازار الان گرفته نمی‌شود: تا وقتی گرفته شود سفارش‌ها فقط به ارز خودشان اعلام می‌شوند، یا یک نرخ ثابت بگذارید.",
    fixedHint: "هر TRX چند USDT حساب شود. سفارش‌ها با همین نرخ اعلام و حساب می‌شوند.",
    perTrx: "USDT برای هر TRX",
    timeToPay: "مهلت پرداخت",
    timeToPayHint: "از زمان تأیید. زمان‌هایش در این مدت نگه داشته می‌شوند، ولی نه بعد از اولین آن‌ها.",
    min: "دقیقه",
    rest: "مهلت بقیهٔ مبلغ",
    restHint: "وقتی بخشی از آن را پرداخت کرده باشد. پیش از پایانش یادآوری فرستاده می‌شود.",
    hours: "ساعت",
    h: "ساعت",
    cancel: "انصراف",
    save: "ذخیره",
  },
};

/**
 * Where advertisers pay and how long they have: the owner's TRON address (checked to its last character), the network,
 * the TronGrid key (sent once, kept encrypted, never shown again), the payment window and the time for the rest.
 */
export function PaymentSettingsDialog({ open, onOpenChange, settings }: { open: boolean; onOpenChange: (open: boolean) => void; settings: PaymentSettings }) {
  const lang = useLang();
  const t = COPY[lang];
  const [loaded, setLoaded] = React.useState(false);
  const [address, setAddress] = React.useState("");
  const [network, setNetwork] = React.useState<Network>("mainnet");
  const [key, setKey] = React.useState("");
  const [clearKey, setClearKey] = React.useState(false);
  const [windowMinutes, setWindowMinutes] = React.useState("");
  const [graceHours, setGraceHours] = React.useState("");
  const [acceptTrx, setAcceptTrx] = React.useState(true);
  const [trxMode, setTrxMode] = React.useState<"market" | "fixed">("market");
  const [trxRate, setTrxRate] = React.useState("");
  const [tested, setTested] = React.useState<Test | null>(null);
  const price = useTrxPrice(open && acceptTrx);
  if (open !== loaded) {
    setLoaded(open);
    if (open) {
      setAddress(settings.address ?? "");
      setNetwork(settings.network);
      setKey("");
      setClearKey(false);
      setWindowMinutes(String(settings.windowMinutes));
      setGraceHours(String(settings.graceHours));
      setAcceptTrx(settings.acceptTrx);
      setTrxMode(settings.trxRate ? "fixed" : "market");
      setTrxRate(settings.trxRate ? String(settings.trxRate) : "");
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
        acceptTrx,
        trxRate: acceptTrx && trxMode === "fixed" ? Number(trxRate || 0) : null,
      },
      {
        onSuccess: (saved) => {
          toast.success(t.saved, { description: saved.ready ? t.savedReady(networkLabel(saved.network, lang)) : t.savedNoAddress });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title={t.title} description={t.description}>
        <form id="payment-settings" noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <Field label={t.address} error={fields.address} hint={t.addressHint}>
            <Input
              dir="ltr"
              value={address}
              onChange={(e) => setAddress(e.target.value.replace(/\s/g, ""))}
              placeholder="T…"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-[13px]"
            />
          </Field>

          <Field label={t.network} error={fields.network} hint={network === "nile" ? t.nileHint : t.mainnetHint}>
            <div className="max-w-full overflow-x-auto">
              <Segmented<Network>
                label={t.network}
                value={network}
                onChange={(n) => {
                  setNetwork(n);
                  setTested(null);
                }}
                options={[
                  { value: "mainnet", label: networkLabel("mainnet", lang) },
                  { value: "nile", label: networkLabel("nile", lang) },
                ]}
              />
            </div>
          </Field>

          <Field
            label={t.key}
            error={fields.apiKey}
            hint={t.keyHint(
              <a href="https://www.trongrid.io" target="_blank" rel="noreferrer" className="text-blue-text hover:underline">
                trongrid.io
              </a>,
            )}
          >
            {settings.hasKey && !key && (
              <div className={cn("flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-[13px]", clearKey && "opacity-60")}>
                <KeyRound className="size-4 text-muted-foreground" />
                <span className={cn(!clearKey && "font-mono")} dir={clearKey ? undefined : "ltr"}>
                  {clearKey ? t.removedOnSave : settings.keyHint}
                </span>
                <span className="text-muted-foreground">{clearKey ? "" : t.saved_}</span>
                <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => setClearKey(!clearKey)}>
                  {clearKey ? (
                    t.keep
                  ) : (
                    <>
                      <Trash2 /> {t.remove}
                    </>
                  )}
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
              placeholder={settings.hasKey ? t.replaceKey : t.pasteKey}
              autoComplete="off"
              spellCheck={false}
              className={cn("font-mono text-[13px]", lang === "fa" && "placeholder:font-sans")}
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
                {t.test}
              </Button>
              {tested && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-green-text">
                  <CheckCircle2 className="size-3.5" /> {t.reached(networkLabel(tested.network, lang), count(tested.block, lang))}
                  {!tested.hasKey && <span className="text-muted-foreground">{t.noKey}</span>}
                </span>
              )}
              {test.error && !tested && <span className="text-[12.5px] text-rose-text">{errorMessage(test.error)}</span>}
            </div>
          </Field>

          <Field label={t.coins} error={fields.trxRate}>
            <label className="flex cursor-pointer items-start gap-3 text-[13.5px]">
              <Switch checked={acceptTrx} onCheckedChange={setAcceptTrx} className="mt-0.5" />
              <span>
                <span className="font-medium">{t.acceptTrx}</span>
                <span className="block text-[12.5px] text-muted-foreground">{t.acceptTrxHint}</span>
              </span>
            </label>
            {acceptTrx && (
              <div className="grid gap-2 ps-[50px]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[13px] font-medium">{t.trxPrice}</span>
                  <Segmented<"market" | "fixed">
                    label={t.trxPrice}
                    size="sm"
                    value={trxMode}
                    onChange={setTrxMode}
                    options={[
                      { value: "market", label: t.market },
                      { value: "fixed", label: t.fixed },
                    ]}
                  />
                </div>
                {trxMode === "fixed" ? (
                  <>
                    <Input
                      dir="ltr"
                      value={trxRate}
                      onChange={(e) => setTrxRate(e.target.value.replace(/[^\d.]/g, ""))}
                      inputMode="decimal"
                      placeholder={price.data?.market ? String(price.data.market) : "0.30"}
                      className="max-w-[220px]"
                      trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.perTrx}</span>}
                    />
                    <p className="text-[12.5px] text-muted-foreground">{t.fixedHint}</p>
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted-foreground">
                    {price.isLoading ? "…" : price.data?.market ? t.marketNow(usdtExact(price.data.market, lang)) : t.marketNone}
                  </p>
                )}
              </div>
            )}
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t.timeToPay} error={fields.windowMinutes} hint={t.timeToPayHint}>
              <Input value={windowMinutes} onChange={(e) => setWindowMinutes(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.min}</span>} />
              <Presets values={[15, 30, 60, 180]} current={windowMinutes} unit={t.min} onPick={(v) => setWindowMinutes(String(v))} />
            </Field>
            <Field label={t.rest} error={fields.graceHours} hint={t.restHint}>
              <Input value={graceHours} onChange={(e) => setGraceHours(e.target.value.replace(/\D/g, ""))} inputMode="numeric" trailing={<span className="pe-2 text-[12px] text-muted-foreground">{t.hours}</span>} />
              <Presets values={[12, 24, 48, 72]} current={graceHours} unit={t.h} onPick={(v) => setGraceHours(String(v))} />
            </Field>
          </div>
          {save.error && Object.keys(fields).length === 0 && <p className="text-[13px] text-rose-text">{errorMessage(save.error)}</p>}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button type="submit" form="payment-settings" loading={save.isPending}>
            {t.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
