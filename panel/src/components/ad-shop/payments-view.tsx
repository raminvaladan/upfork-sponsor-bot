"use client";

import { ArrowUpRight, Copy, Inbox, ReceiptText, Settings2, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { ActivityChart } from "@/components/overview/activity-chart";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Stat } from "@/components/ui/data";
import { Corners } from "@/components/ui/marks";
import { Qr } from "@/components/ui/qr";
import { Reveal } from "@/components/ui/reveal";
import { ExportButton } from "@/components/ui/export-button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { usdt } from "@/lib/ad-shop";
import { plural } from "@/lib/format";
import {
  networkLabels,
  paymentStateLabels,
  paymentStateTones,
  problemLabels,
  shortHash,
  usdtExact,
  usePayments,
  usePaymentSettings,
  useRevenue,
  type PaymentTab,
} from "@/lib/payments";
import { useMe } from "@/lib/session";
import { listExportUrl } from "@/lib/statistics";
import { dateTime, fromNow } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PaymentSettingsDialog } from "./payment-settings-dialog";

/** Hairlines between four stat cells laid out 2×2 on narrow screens and 4 across on wide ones. */
const statCell = ["border-r border-b xl:border-b-0", "border-b xl:border-r xl:border-b-0", "border-r", ""];

export function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy; select it and copy by hand."),
  );
}

function useNow() {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Cell({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("bg-background px-6 py-6 sm:px-7", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs tracking-wide text-subtle uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const ledgerEmpty: Record<PaymentTab, string> = {
  all: "When an advertiser sends the bot their transaction hash, it’s checked on TRON and listed here.",
  credited: "Payments counted towards orders show here, each with its transaction on Tronscan.",
  rejected: "Payments that couldn’t count (the wrong address, not USDT, sent before approval) show here with the reason.",
  checking: "Nothing is being looked up on TRON right now.",
};

export function PaymentsView() {
  const { data: me } = useMe();
  const { data: settings, isLoading: loadingSettings } = usePaymentSettings();
  const { data: revenue } = useRevenue();
  const [tab, setTab] = React.useState<PaymentTab>("all");
  const { data: payments, isLoading, isPlaceholderData } = usePayments(tab);
  const [editing, setEditing] = React.useState(false);
  const now = useNow();
  const timeZone = me?.workspace.timeZone ?? "UTC";
  const canManage = me?.user.role === "owner" || me?.user.role === "admin";
  const amount = (n: number | undefined) => (n === undefined ? "–" : usdt(n).replace(" USDT", ""));

  const stats = [
    { label: "Received", value: amount(revenue?.received), hint: revenue ? `${plural(revenue.payments, "payment")} counted` : "All time", tone: "green" as const },
    { label: "This month", value: amount(revenue?.thisMonth), hint: revenue ? `${amount(revenue.last30)} USDT in the last 30 days` : "Since the 1st", tone: "blue" as const },
    {
      label: "Awaiting payment",
      value: amount(revenue?.awaiting),
      hint: revenue?.awaitingOrders ? `Still owed on ${plural(revenue.awaitingOrders, "approved order")}` : "Nothing approved is unpaid",
      tone: "violet" as const,
    },
    {
      label: "Refunds due",
      value: amount(revenue?.refundsDue),
      hint: revenue?.refundOrders ? `To send back on ${plural(revenue.refundOrders, "order")}` : revenue?.refunded ? `${amount(revenue.refunded)} USDT sent back so far` : "Nothing owed back",
      tone: (revenue?.refundsDue ? "rose" : "neutral") as "rose" | "neutral",
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={
          settings ? (
            <Badge tone={settings.ready ? (settings.network === "nile" ? "amber" : "green") : "outline"} dot={settings.ready}>
              {settings.ready ? `Taking USDT on the ${networkLabels[settings.network]}` : "Not set up yet"}
            </Badge>
          ) : undefined
        }
        title="Payments"
        description="Approved orders are paid in USDT on TRON, straight to your own address. The bot checks every transaction hash on the chain, adds up part payments, and books the order once it’s paid in full."
        actions={
          <>
            <ExportButton href={listExportUrl("payments")} label="Export CSV" variant="secondary" title="Every payment as CSV" />
            <Button asChild variant="secondary">
              <Link href="/ad-shop/orders">
                <Inbox /> Orders
              </Link>
            </Button>
            {canManage && settings && (
              <Button variant={settings.ready ? "secondary" : "primary"} onClick={() => setEditing(true)}>
                <Settings2 /> {settings.ready ? "Settings" : "Set up payments"}
              </Button>
            )}
          </>
        }
      />

      <PageSection className="pb-0">
        <div className="relative grid grid-cols-2 border border-border xl:grid-cols-4">
          <Corners />
          {stats.map((stat, i) => (
            <Reveal key={stat.label} delay={i * 0.05} className={cn("border-border px-5 py-6 sm:px-8", statCell[i])}>
              <Stat
                label={
                  <>
                    {stat.label}
                    <span className="sm:hidden"> · USDT</span>
                  </>
                }
                tone={stat.tone}
                hint={stat.hint}
                value={
                  <>
                    {stat.value}
                    <span className="ml-1.5 hidden font-sans text-sm font-normal tracking-normal text-muted-foreground sm:inline">USDT</span>
                  </>
                }
              />
            </Reveal>
          ))}
        </div>
      </PageSection>

      <PageSection className="pb-0">
        <div className="relative">
          <Corners />
          <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Cell title="Received, day by day" aside={<span className="font-mono text-[11px] text-subtle">last 30 days</span>}>
              {revenue ? (
                <ActivityChart
                  series={revenue.days.map((d) => ({ day: d.day, count: d.amount }))}
                  unit={["USDT", "USDT"]}
                  emptyTitle="No payments yet"
                  emptyText="Each day’s USDT shows here once advertisers pay."
                />
              ) : (
                <Skeleton className="h-[220px]" />
              )}
            </Cell>

            <Cell
              title="Where they pay"
              aside={
                settings?.ready && canManage ? (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                    <Settings2 /> Change
                  </Button>
                ) : undefined
              }
            >
              {loadingSettings || !settings ? (
                <Skeleton className="h-[220px]" />
              ) : settings.ready && settings.address ? (
                <div className="grid gap-4">
                  <div className="flex items-start gap-4">
                    <Qr value={settings.address} size={112} className="shrink-0 border border-border p-1" label="QR code of your TRON address" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => copy(settings.address!, "Address")}
                        className="focus-ring group block w-full rounded-md text-left font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] hover:text-blue-text"
                        title="Copy the address"
                      >
                        {settings.address}
                        <Copy className="ml-1.5 inline size-3.5 text-subtle group-hover:text-blue-text" />
                      </button>
                      {settings.addressUrl && (
                        <a href={settings.addressUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-blue-text hover:underline">
                          On Tronscan <ArrowUpRight className="size-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <dl className="grid gap-2 border-t border-border pt-4 text-[13px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Network</dt>
                      <dd>{networkLabels[settings.network]}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Token</dt>
                      <dd className="font-mono text-[12px]" title={settings.usdtContract}>
                        USDT · {shortHash(settings.usdtContract, 5, 4)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Time to pay</dt>
                      <dd>{settings.windowMinutes} min, then {settings.graceHours} h for the rest</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">TronGrid key</dt>
                      <dd className={cn("font-mono text-[12px]", !settings.hasKey && "font-sans text-amber-text")}>{settings.hasKey ? settings.keyHint : "None: checks are slow"}</dd>
                    </div>
                  </dl>
                  {settings.network === "nile" && (
                    <p className="rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-[12.5px] text-amber-text">
                      On the Nile testnet, test USDT pays. Switch to mainnet before real advertisers order.
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid gap-4">
                  <div className="grid size-12 place-items-center rounded-2xl border border-border bg-card shadow-soft">
                    <Wallet className="size-5" />
                  </div>
                  <div>
                    <div className="font-display text-[22px] leading-tight font-medium">Set up payments to approve orders</div>
                    <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                      Add the TRON address that receives USDT and a TronGrid key. Until then orders wait in review: approving one sends its payment details.
                    </p>
                  </div>
                  <ol className="grid gap-2 text-[13px]">
                    {["Your TRON wallet’s address", "A free TronGrid API key", "How long they have to pay"].map((step, i) => (
                      <li key={step} className="flex items-center gap-2.5">
                        <span className="grid size-5 place-items-center rounded-full bg-muted font-mono text-[11px]">{i + 1}</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                  {canManage && (
                    <Button className="justify-self-start" onClick={() => setEditing(true)}>
                      <Settings2 /> Set up payments
                    </Button>
                  )}
                </div>
              )}
            </Cell>
          </div>
        </div>
      </PageSection>

      <PageSection>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-full overflow-x-auto">
            <Segmented<PaymentTab>
              label="Show"
              value={tab}
              onChange={setTab}
              options={[
                { value: "all", label: "All" },
                { value: "credited", label: "Counted" },
                { value: "rejected", label: "Turned down" },
                { value: "checking", label: "Checking" },
              ]}
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <ShieldCheck className="size-3.5" /> Confirmed on TRON, the right token, your address, after approval, used once
          </span>
        </div>
        <div className={cn("relative border border-border transition-opacity", isPlaceholderData && "opacity-60")}>
          <Corners />
          {isLoading || !payments ? (
            <div className="grid gap-px">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14 rounded-none" />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <EmptyState className="py-14" icon={<ReceiptText />} title="No payments here" description={ledgerEmpty[tab]} />
          ) : (
            <Table>
              <THead>
                <TH>Transaction</TH>
                <TH className="hidden sm:table-cell">Order</TH>
                <TH className="hidden lg:table-cell">From</TH>
                <TH align="right">Amount</TH>
                <TH className="hidden md:table-cell">Status</TH>
              </THead>
              <tbody>
                {payments.map((p) => (
                  <TRow key={p.id} href={p.orderId ? `/ad-shop/orders/${p.orderId}` : undefined}>
                    <TD>
                      <span className="grid gap-0.5">
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-mono text-[12.5px] hover:text-blue-text"
                          title={p.txid}
                        >
                          {shortHash(p.txid, 10, 6)} <ArrowUpRight className="size-3 text-subtle" />
                        </a>
                        <span className="text-[11.5px] text-muted-foreground" title={dateTime(p.submittedAt, timeZone)}>
                          {fromNow(p.decidedAt ?? p.submittedAt, now)}
                          {p.network === "nile" && <span className="text-amber-text"> · Nile</span>}
                        </span>
                      </span>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {p.orderNumber ? <span className="font-mono text-[12.5px]">#{p.orderNumber}</span> : <span className="text-subtle">—</span>}
                    </TD>
                    <TD className="hidden font-mono text-[12px] text-muted-foreground lg:table-cell">{p.fromAddress ? shortHash(p.fromAddress, 6, 6) : "—"}</TD>
                    <TD align="right" className={cn("font-display tabular text-[17px] whitespace-nowrap", p.state !== "credited" && "text-muted-foreground")}>
                      {p.amount > 0 ? usdtExact(p.amount) : "—"}
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="grid justify-items-start gap-1">
                        <Badge tone={paymentStateTones[p.state]} dot pulse={p.state === "checking"}>
                          {paymentStateLabels[p.state]}
                        </Badge>
                        <span className="max-w-[28ch] truncate text-[11.5px] text-muted-foreground">
                          {p.problem ? problemLabels[p.problem] : p.state === "checking" ? p.note : p.byHand ? "Counted by hand" : ""}
                        </span>
                      </span>
                    </TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </PageSection>

      {settings && <PaymentSettingsDialog open={editing} onOpenChange={setEditing} settings={settings} />}
    </>
  );
}
