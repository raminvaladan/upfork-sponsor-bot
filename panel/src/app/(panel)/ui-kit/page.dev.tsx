"use client";

import { Bot, CalendarDays, Copy, Download, Inbox, MoreHorizontal, Pause, Plus, Search, Send, Trash2, Wallet } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLang } from "@/components/i18n/lang-provider";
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
import { inLang } from "@/lib/i18n";
import { zoneOptions } from "@/lib/time";

type State = "paid" | "payment" | "review" | "rejected";

const orders: { id: string; who: string; card: [string, string]; when: { wd: [string, string]; d: number }; amount: string; state: State }[] = [
  { id: "AD-1042", who: "Cinema Club", card: ["Channel post · 24 h", "پست کانال · 24 ساعت"], when: { wd: ["Fri", "جمعه"], d: 10 }, amount: "45.00", state: "paid" },
  { id: "AD-1041", who: "Daily Trailers", card: ["Gate sponsorship · 3 days", "اسپانسری قفل عضویت · 3 روز"], when: { wd: ["Sat", "شنبه"], d: 11 }, amount: "120.00", state: "payment" },
  { id: "AD-1040", who: "Film Facts", card: ["Pinned post · 6 h", "پست سنجاق‌شده · 6 ساعت"], when: { wd: ["Sun", "یکشنبه"], d: 12 }, amount: "30.00", state: "review" },
  { id: "AD-1039", who: "Retro Reels", card: ["Channel post · 24 h", "پست کانال · 24 ساعت"], when: { wd: ["Mon", "دوشنبه"], d: 13 }, amount: "45.00", state: "rejected" },
];

const stateTone = { paid: "green", payment: "amber", review: "blue", rejected: "rose" } as const;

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

/**
 * Every building block in one place, in both themes and both languages, for reviewing the design language (and how
 * each part sits right to left). Removed from the release build.
 */
export default function UiKitPage() {
  const t = inLang(useLang());
  const zones = React.useMemo(() => zoneOptions(), []);
  const [period, setPeriod] = React.useState<"day" | "week" | "month">("week");
  const [zone, setZone] = React.useState("Asia/Tehran");
  const [network, setNetwork] = React.useState<string>("mainnet");
  const [live, setLive] = React.useState(true);
  const states: Record<State, string> = {
    paid: t("Paid", "پرداخت‌شده"),
    payment: t("Awaiting payment", "در انتظار پرداخت"),
    review: t("In review", "در حال بررسی"),
    rejected: t("Rejected", "ردشده"),
  };
  const reasonPlaceholder = t("Tell the advertiser what to change", "به تبلیغ‌دهنده بگویید چه چیزی را تغییر دهد");

  return (
    <>
      <PageHeader
        eyebrow={
          <Badge tone="violet" dot>
            {t("Design system", "سیستم طراحی")}
          </Badge>
        }
        title={t("UI kit", "کیت رابط")}
        description={t(
          "The parts every page is built from: hairlines, one blue, one green, a serif for titles, and motion that stays out of the way.",
          "اجزایی که هر صفحه از آن‌ها ساخته می‌شود: خط‌های نازک، یک آبی، یک سبز، یک فونت سریف برای عنوان‌ها، و حرکتی که مزاحم نمی‌شود.",
        )}
        actions={
          <Button variant="secondary" onClick={() => toast.success(t("Copied", "کپی شد"), { description: t("Toasts look like this.", "اعلان‌ها این شکلی‌اند.") })}>
            <Copy /> {t("Show a toast", "نمایش یک اعلان")}
          </Button>
        }
      />

      <Block title={t("Buttons", "دکمه‌ها")} description={t("Black for the main action, blue for approve and pay, ghost for the quiet ones.", "سیاه برای کار اصلی، آبی برای تأیید و پرداخت، شفاف برای کارهای کم‌صدا.")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <Plus /> {t("Connect a bot", "اتصال ربات")}
          </Button>
          <Button variant="secondary">
            <Download /> {t("Export CSV", "خروجی CSV")}
          </Button>
          <Button variant="blue">
            <Wallet /> {t("Approve and request payment", "تأیید و درخواست پرداخت")}
          </Button>
          <Button variant="ghost">{t("Cancel", "انصراف")}</Button>
          <Button variant="danger">
            <Trash2 /> {t("Remove", "حذف")}
          </Button>
          <Button variant="danger-ghost">{t("Reject", "رد کردن")}</Button>
          <Button loading>{t("Saving", "در حال ذخیره")}</Button>
          <Button variant="link">{t("View on Tronscan", "دیدن در Tronscan")}</Button>
          <Tooltip content={t("More actions", "کارهای بیشتر")}>
            <Button variant="secondary" size="icon" aria-label={t("More actions", "کارهای بیشتر")}>
              <MoreHorizontal />
            </Button>
          </Tooltip>
          <Button size="sm" variant="secondary">
            {t("Small", "کوچک")}
          </Button>
          <Button size="lg">{t("Large", "بزرگ")}</Button>
        </div>
      </Block>

      <Block title={t("Fields", "فیلدها")} description={t("Labels above, hints below, errors in rose. Dropdowns are always themed.", "برچسب بالا، راهنما پایین، خطا به رنگ قرمز. فهرست‌های بازشو همیشه هم‌رنگ پوسته‌اند.")}>
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <Field label={t("Bot token", "توکن ربات")} hint={t("From @BotFather. Only the last 4 characters are ever shown again.", "از BotFather. فقط 4 کاراکتر آخر دوباره نشان داده می‌شود.")}>
            <Input placeholder={t("Paste the token", "توکن را بچسبانید")} leading={<Bot />} />
          </Field>
          <Field label={t("Search", "جستجو")} hint={t("With a leading icon.", "با آیکن در ابتدا.")}>
            <Input placeholder={t("Search content…", "جستجوی محتوا…")} leading={<Search />} />
          </Field>
          <Field label={t("TronGrid API key", "کلید API از TronGrid")} error={t("That key was refused by TronGrid.", "TronGrid این کلید را نپذیرفت.")}>
            <PasswordInput defaultValue="5f2c9a71-0000-4000-8000-1f2e3d4c5b6a" />
          </Field>
          <Field label={t("Time zone", "منطقهٔ زمانی")}>
            <Combobox value={zone} onValueChange={setZone} options={zones} searchPlaceholder={t("Search cities or offsets…", "جستجوی شهر یا اختلاف ساعت…")} />
          </Field>
          <Field label={t("Network", "شبکه")} hint={t("Use Nile while testing.", "هنگام آزمایش از Nile استفاده کنید.")}>
            <Select
              value={network}
              onValueChange={setNetwork}
              options={[
                { value: "mainnet", label: t("TRON mainnet", "شبکهٔ اصلی TRON"), hint: t("Real USDT", "USDT واقعی") },
                { value: "nile", label: t("Nile testnet", "شبکهٔ آزمایشی Nile"), hint: t("Test USDT", "USDT آزمایشی") },
              ]}
            />
          </Field>
          <Field label={t("Rejection reason", "دلیل رد")} aside="0 / 300">
            <Textarea placeholder={reasonPlaceholder} />
          </Field>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-8">
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={live} onCheckedChange={setLive} /> {t("Protect content", "محافظت از محتوا")}
          </label>
          <label className="flex items-center gap-3 text-sm">
            <Checkbox defaultChecked /> {t("Pin the post", "سنجاق کردن پست")}
          </label>
          <Segmented
            label={t("Period", "بازه")}
            value={period}
            onChange={setPeriod}
            options={[
              { value: "day", label: t("Day", "روز") },
              { value: "week", label: t("Week", "هفته"), icon: <CalendarDays /> },
              { value: "month", label: t("Month", "ماه") },
            ]}
          />
        </div>
      </Block>

      <Block title={t("Status", "وضعیت")} description={t("Soft tints with a dot. A pulsing dot means live.", "رنگ‌های ملایم با یک نقطه. نقطهٔ تپنده یعنی زنده.")}>
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="green" pulse>
            {t("Running", "در حال اجرا")}
          </Badge>
          <Badge tone="blue" dot>
            {states.review}
          </Badge>
          <Badge tone="amber" dot>
            {states.payment}
          </Badge>
          <Badge tone="rose" dot>
            {states.rejected}
          </Badge>
          <Badge tone="violet" dot>
            {t("Scheduled", "زمان‌بندی‌شده")}
          </Badge>
          <Badge tone="neutral">{t("Draft", "پیش‌نویس")}</Badge>
          <Badge tone="outline">{t("Phase 6", "فاز 6")}</Badge>
          <Badge tone="solid">{t("New", "جدید")}</Badge>
        </div>
      </Block>

      <Block title={t("Numbers", "اعداد")} description={t("Serif figures with an accent rule; progress as dashes; dates as chips.", "اعداد سریف با یک خط رنگی؛ پیشرفت با خط‌چین؛ تاریخ‌ها به شکل برچسب.")}>
        <div className="relative grid grid-cols-1 border border-border md:grid-cols-3">
          <Corners />
          <div className="border-b border-border p-7 md:border-e md:border-b-0">
            <Stat
              label={t("Sponsor joins, 7 days", "عضویت‌های اسپانسر، 7 روز")}
              value={<CountUp to={12840} />}
              tone="green"
              delta={{ value: "18%", direction: "up" }}
              hint={t("Credited through campaign invite links", "شمرده‌شده از لینک‌های دعوت کمپین")}
            />
          </div>
          <div className="border-b border-border p-7 md:border-e md:border-b-0">
            <Stat
              label={t("Ad revenue, 30 days", "درآمد تبلیغات، 30 روز")}
              value={<CountUp to={1385} />}
              tone="violet"
              delta={{ value: "4%", direction: "down" }}
              hint={t("USDT, paid orders", "USDT، سفارش‌های پرداخت‌شده")}
            />
          </div>
          <div className="grid content-between gap-6 p-7">
            <div>
              <div className="mb-2 flex justify-between text-[13px]">
                <span className="font-medium">{t("Campaign · Cinema Club", "کمپین · Cinema Club")}</span>
                <span className="font-mono text-muted-foreground">3,120 / 5,000</span>
              </div>
              <ProgressDashes total={14} done={9} label={t("Campaign progress", "پیشرفت کمپین")} />
            </div>
            <div className="flex items-center gap-3">
              <CalendarChip weekday={t("Fri", "جمعه")} day={10} tone="blue" />
              <CalendarChip weekday={t("Sat", "شنبه")} day={11} tone="green" />
              <CalendarChip weekday={t("Sun", "یکشنبه")} day={12} tone="violet" />
              <div className="flex -space-x-2">
                {["Sara Ahmadi", "Leo Park", "Mina Rahimi"].map((n) => (
                  <Avatar key={n} name={n} size={30} className="ring-2 ring-background" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </Block>

      <Block title={t("Tables", "جدول‌ها")} description={t("Hairline rows; a whole row is the link.", "ردیف‌هایی با خط نازک؛ کل ردیف لینک است.")}>
        <div className="relative border border-border">
          <Corners />
          <Table>
            <THead>
              <TH>{t("Order", "سفارش")}</TH>
              <TH>{t("Advertiser", "تبلیغ‌دهنده")}</TH>
              <TH>{t("Rate card", "تعرفه")}</TH>
              <TH>{t("Runs", "اجرا")}</TH>
              <TH align="right">{t("Amount", "مبلغ")}</TH>
              <TH>{t("State", "وضعیت")}</TH>
              <TH />
            </THead>
            <tbody>
              {orders.map((o) => (
                <TRow key={o.id} onClick={() => toast(t(`${o.id} would open here`, `${o.id} اینجا باز می‌شد`))}>
                  <TD className="font-mono text-[12.5px] text-muted-foreground">
                    <span dir="ltr">{o.id}</span>
                  </TD>
                  <TD>
                    <span className="flex items-center gap-2.5">
                      <Avatar name={o.who} size={26} />
                      <span className="font-medium">{o.who}</span>
                    </span>
                  </TD>
                  <TD className="text-muted-foreground">{t(...o.card)}</TD>
                  <TD>
                    <CalendarChip weekday={t(...o.when.wd)} day={o.when.d} tone="neutral" className="w-9 [&>span:last-child]:py-0.5 [&>span:last-child]:text-[15px]" />
                  </TD>
                  <TD align="right" className="font-mono tabular">
                    {o.amount} <span className="text-subtle">USDT</span>
                  </TD>
                  <TD>
                    <Badge tone={stateTone[o.state]} dot>
                      {states[o.state]}
                    </Badge>
                  </TD>
                  <TD align="right">
                    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      <Menu>
                        <MenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={t(`Actions for ${o.id}`, `کارها برای ${o.id}`)}>
                            <MoreHorizontal />
                          </Button>
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuItem>
                            <Send /> {t("Message advertiser", "پیام به تبلیغ‌دهنده")}
                          </MenuItem>
                          <MenuItem>
                            <Pause /> {t("Pause", "توقف")}
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem tone="danger">
                            <Trash2 /> {t("Cancel order", "لغو سفارش")}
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

      <Block title={t("Dialogs, tiles and states", "دیالوگ‌ها، کاشی‌ها و وضعیت‌ها")} description={t("Floating things are the only things with shadows.", "فقط چیزهای شناور سایه دارند.")}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="relative grid content-start gap-5 border border-border p-7">
            <Corners />
            <div className="flex items-center gap-3">
              <IconTile tone="blue">
                <Inbox />
              </IconTile>
              <div>
                <div className="text-[14.5px] font-medium">{t("Icon tiles", "کاشی‌های آیکن")}</div>
                <div className="text-[13px] text-muted-foreground">{t("With tick marks on two corners.", "با علامت در دو گوشه.")}</div>
              </div>
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary" className="w-fit">
                  {t("Open a dialog", "باز کردن دیالوگ")}
                </Button>
              </DialogTrigger>
              <DialogContent
                title={t("Reject this order?", "این سفارش رد شود؟")}
                description={t("The bot sends your reason to the advertiser and frees the slots.", "ربات دلیل شما را برای تبلیغ‌دهنده می‌فرستد و جایگاه‌ها را آزاد می‌کند.")}
              >
                <Field label={t("Reason", "دلیل")}>
                  <Textarea placeholder={reasonPlaceholder} />
                </Field>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="ghost">{t("Cancel", "انصراف")}</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="danger" onClick={() => toast.success(t("Order rejected", "سفارش رد شد"))}>
                      {t("Reject order", "رد سفارش")}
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
                <StatusDot tone="green" pulse /> {t("Online", "آنلاین")}
              </span>
              <span className="flex items-center gap-2">
                <StatusDot tone="amber" /> {t("Degraded", "کند")}
              </span>
              <span className="flex items-center gap-2">
                <StatusDot tone="rose" /> {t("Down", "قطع")}
              </span>
            </div>
          </div>
          <div className="relative border border-border">
            <Corners />
            <EmptyState
              icon={<Inbox />}
              title={t("No orders yet", "هنوز سفارشی نیست")}
              description={t(
                "When an advertiser books a slot in your bot's ad shop, the order lands here for your review.",
                "وقتی تبلیغ‌دهنده‌ای در فروشگاه تبلیغات ربات شما جایگاهی رزرو کند، سفارش برای بررسی شما اینجا می‌آید.",
              )}
              action={
                <Button variant="secondary">
                  <Copy /> {t("Copy the ad shop link", "کپی لینک فروشگاه تبلیغات")}
                </Button>
              }
            />
          </div>
        </div>
      </Block>
    </>
  );
}
