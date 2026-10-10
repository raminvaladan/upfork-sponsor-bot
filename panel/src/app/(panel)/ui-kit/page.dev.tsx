"use client";

import { Bot, CalendarDays, Copy, Download, Inbox, MoreHorizontal, Pause, Plus, Search, Send, Trash2, Wallet } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader, PageSection, SectionTitle } from "@/components/shell/page";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, CalendarChip, CountUp, EmptyState, ProgressDashes, Stat } from "@/components/ui/data";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput, Textarea } from "@/components/ui/input";
import { Corners, HatchDivider, IconTile } from "@/components/ui/marks";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Combobox, Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TRow } from "@/components/ui/table";
import { Checkbox, Switch } from "@/components/ui/toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { zoneOptions } from "@/lib/time";

const orders = [
  { id: "AD-1042", who: "Cinema Club", card: "Channel post · 24 h", when: { wd: "Fri", d: 10 }, amount: "45.00", state: "Paid" },
  { id: "AD-1041", who: "Daily Trailers", card: "Gate sponsorship · 3 days", when: { wd: "Sat", d: 11 }, amount: "120.00", state: "Awaiting payment" },
  { id: "AD-1040", who: "Film Facts", card: "Pinned post · 6 h", when: { wd: "Sun", d: 12 }, amount: "30.00", state: "In review" },
  { id: "AD-1039", who: "Retro Reels", card: "Channel post · 24 h", when: { wd: "Mon", d: 13 }, amount: "45.00", state: "Rejected" },
];

const stateTone = { Paid: "green", "Awaiting payment": "amber", "In review": "blue", Rejected: "rose" } as const;

function Block({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <>
      <PageSection>
        <SectionTitle title={title} description={description} />
        {children}
      </PageSection>
      <HatchDivider size="sm" />
    </>
  );
}

/** Every building block in one place, in both themes, for reviewing the design language. Removed from the release build. */
export default function UiKitPage() {
  const zones = React.useMemo(() => zoneOptions(), []);
  const [period, setPeriod] = React.useState<"day" | "week" | "month">("week");
  const [zone, setZone] = React.useState("Asia/Tehran");
  const [network, setNetwork] = React.useState<string>("mainnet");
  const [live, setLive] = React.useState(true);

  return (
    <>
      <PageHeader
        eyebrow={<Badge tone="violet" dot>Design system</Badge>}
        title="UI kit"
        description="The parts every page is built from: hairlines, one blue, one green, a serif for titles, and motion that stays out of the way."
        actions={
          <Button variant="secondary" onClick={() => toast.success("Copied", { description: "Toasts look like this." })}>
            <Copy /> Show a toast
          </Button>
        }
      />

      <Block title="Buttons" description="Black for the main action, blue for approve and pay, ghost for the quiet ones.">
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <Plus /> Connect a bot
          </Button>
          <Button variant="secondary">
            <Download /> Export CSV
          </Button>
          <Button variant="blue">
            <Wallet /> Approve and request payment
          </Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger">
            <Trash2 /> Remove
          </Button>
          <Button variant="danger-ghost">Reject</Button>
          <Button loading>Saving</Button>
          <Button variant="link">View on Tronscan</Button>
          <Tooltip content="More actions">
            <Button variant="secondary" size="icon" aria-label="More actions">
              <MoreHorizontal />
            </Button>
          </Tooltip>
          <Button size="sm" variant="secondary">
            Small
          </Button>
          <Button size="lg">Large</Button>
        </div>
      </Block>

      <Block title="Fields" description="Labels above, hints below, errors in rose. Dropdowns are always themed.">
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Bot token" hint="From @BotFather. Only the last 4 characters are ever shown again.">
            <Input placeholder="Paste the token" leading={<Bot />} />
          </Field>
          <Field label="Search" hint="With a leading icon.">
            <Input placeholder="Search content…" leading={<Search />} />
          </Field>
          <Field label="TronGrid API key" error="That key was refused by TronGrid.">
            <PasswordInput defaultValue="5f2c9a71-0000-4000-8000-1f2e3d4c5b6a" />
          </Field>
          <Field label="Time zone">
            <Combobox value={zone} onValueChange={setZone} options={zones} searchPlaceholder="Search cities or offsets…" />
          </Field>
          <Field label="Network" hint="Use Nile while testing.">
            <Select
              value={network}
              onValueChange={setNetwork}
              options={[
                { value: "mainnet", label: "TRON mainnet", hint: "Real USDT" },
                { value: "nile", label: "Nile testnet", hint: "Test USDT" },
              ]}
            />
          </Field>
          <Field label="Rejection reason" aside="0 / 300">
            <Textarea placeholder="Tell the advertiser what to change" />
          </Field>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-8">
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={live} onCheckedChange={setLive} /> Protect content
          </label>
          <label className="flex items-center gap-3 text-sm">
            <Checkbox defaultChecked /> Pin the post
          </label>
          <Segmented
            label="Period"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week", icon: <CalendarDays /> },
              { value: "month", label: "Month" },
            ]}
          />
        </div>
      </Block>

      <Block title="Status" description="Soft tints with a dot. A pulsing dot means live.">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="green" pulse>
            Running
          </Badge>
          <Badge tone="blue" dot>
            In review
          </Badge>
          <Badge tone="amber" dot>
            Awaiting payment
          </Badge>
          <Badge tone="rose" dot>
            Rejected
          </Badge>
          <Badge tone="violet" dot>
            Scheduled
          </Badge>
          <Badge tone="neutral">Draft</Badge>
          <Badge tone="outline">Phase 6</Badge>
          <Badge tone="solid">New</Badge>
        </div>
      </Block>

      <Block title="Numbers" description="Serif figures with an accent rule; progress as dashes; dates as chips.">
        <div className="relative grid grid-cols-1 border border-border md:grid-cols-3">
          <Corners />
          <div className="border-b border-border p-7 md:border-r md:border-b-0">
            <Stat label="Sponsor joins, 7 days" value={<CountUp to={12840} />} tone="green" delta={{ value: "18%", direction: "up" }} hint="Credited through campaign invite links" />
          </div>
          <div className="border-b border-border p-7 md:border-r md:border-b-0">
            <Stat label="Ad revenue, 30 days" value={<CountUp to={1385} />} tone="violet" delta={{ value: "4%", direction: "down" }} hint="USDT, paid orders" />
          </div>
          <div className="grid content-between gap-6 p-7">
            <div>
              <div className="mb-2 flex justify-between text-[13px]">
                <span className="font-medium">Campaign · Cinema Club</span>
                <span className="font-mono text-muted-foreground">3,120 / 5,000</span>
              </div>
              <ProgressDashes total={14} done={9} label="Campaign progress" />
            </div>
            <div className="flex items-center gap-3">
              <CalendarChip weekday="Fri" day={10} tone="blue" />
              <CalendarChip weekday="Sat" day={11} tone="green" />
              <CalendarChip weekday="Sun" day={12} tone="violet" />
              <div className="flex -space-x-2">
                {["Sara Ahmadi", "Leo Park", "Mina Rahimi"].map((n) => (
                  <Avatar key={n} name={n} size={30} className="ring-2 ring-background" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </Block>

      <Block title="Tables" description="Hairline rows; a whole row is the link.">
        <div className="relative border border-border">
          <Corners />
          <Table>
            <THead>
              <TH>Order</TH>
              <TH>Advertiser</TH>
              <TH>Rate card</TH>
              <TH>Runs</TH>
              <TH align="right">Amount</TH>
              <TH>State</TH>
              <TH />
            </THead>
            <tbody>
              {orders.map((o) => (
                <TRow key={o.id} onClick={() => toast(`${o.id} would open here`)}>
                  <TD className="font-mono text-[12.5px] text-muted-foreground">{o.id}</TD>
                  <TD>
                    <span className="flex items-center gap-2.5">
                      <Avatar name={o.who} size={26} />
                      <span className="font-medium">{o.who}</span>
                    </span>
                  </TD>
                  <TD className="text-muted-foreground">{o.card}</TD>
                  <TD>
                    <CalendarChip weekday={o.when.wd} day={o.when.d} tone="neutral" className="w-9 [&>span:last-child]:py-0.5 [&>span:last-child]:text-[15px]" />
                  </TD>
                  <TD align="right" className="font-mono tabular">
                    {o.amount} <span className="text-subtle">USDT</span>
                  </TD>
                  <TD>
                    <Badge tone={stateTone[o.state as keyof typeof stateTone]} dot>
                      {o.state}
                    </Badge>
                  </TD>
                  <TD align="right">
                    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      <Menu>
                        <MenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${o.id}`}>
                            <MoreHorizontal />
                          </Button>
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuItem>
                            <Send /> Message advertiser
                          </MenuItem>
                          <MenuItem>
                            <Pause /> Pause
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem tone="danger">
                            <Trash2 /> Cancel order
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </span>
                  </TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Block>

      <Block title="Dialogs, tiles and states" description="Floating things are the only things with shadows.">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="relative grid content-start gap-5 border border-border p-7">
            <Corners />
            <div className="flex items-center gap-3">
              <IconTile tone="blue">
                <Inbox />
              </IconTile>
              <div>
                <div className="text-[14.5px] font-medium">Icon tiles</div>
                <div className="text-[13px] text-muted-foreground">With tick marks on two corners.</div>
              </div>
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary" className="w-fit">
                  Open a dialog
                </Button>
              </DialogTrigger>
              <DialogContent title="Reject this order?" description="The bot sends your reason to the advertiser and frees the slots.">
                <Field label="Reason">
                  <Textarea placeholder="Tell the advertiser what to change" />
                </Field>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="ghost">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="danger" onClick={() => toast.success("Order rejected")}>
                      Reject order
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <div className="grid gap-2.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10" />
            </div>
            <div className="flex items-center gap-4 text-[13px] text-muted-foreground">
              <span className="flex items-center gap-2">
                <StatusDot tone="green" pulse /> Online
              </span>
              <span className="flex items-center gap-2">
                <StatusDot tone="amber" /> Degraded
              </span>
              <span className="flex items-center gap-2">
                <StatusDot tone="rose" /> Down
              </span>
            </div>
          </div>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Inbox />}
              title="No orders yet"
              description="When an advertiser books a slot in your bot's ad shop, the order lands here for your review."
              action={
                <Button variant="secondary">
                  <Copy /> Copy the ad shop link
                </Button>
              }
            />
          </div>
        </div>
      </Block>
    </>
  );
}
