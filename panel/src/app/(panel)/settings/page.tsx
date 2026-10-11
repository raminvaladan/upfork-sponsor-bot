"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Database, KeyRound, Languages, Laptop, Monitor, Moon, Palette, ShieldCheck, Sun, UserRound } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import * as React from "react";
import { toast } from "sonner";
import { setLang, useLang } from "@/components/i18n/lang-provider";
import { Panel, SaveFooter } from "@/components/settings/panel";
import { BackupSettings, SessionSettings, TwoStepSettings } from "@/components/settings/security";
import { PageHeader, PageSection } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldRow } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { PasswordMeter } from "@/components/ui/password-meter";
import { Segmented } from "@/components/ui/segmented";
import { Combobox } from "@/components/ui/select";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useBots } from "@/lib/bots";
import { useMounted } from "@/lib/hooks";
import { LANG_NAME, LANGS, ltr, type Copy, type Lang } from "@/lib/i18n";
import { meKey, roleDescription, roleLabel, useMe, type Me, type Workspace } from "@/lib/session";
import { clock, zoneOptions } from "@/lib/time";
import { cn } from "@/lib/utils";

const allSections = [
  { id: "workspace", title: { en: "Workspace", fa: "فضای کاری" }, icon: Building2 },
  { id: "account", title: { en: "Account", fa: "حساب" }, icon: UserRound },
  { id: "security", title: { en: "Password", fa: "رمز عبور" }, icon: KeyRound },
  { id: "two-step", title: { en: "Two-step sign-in", fa: "ورود دومرحله‌ای" }, icon: ShieldCheck },
  { id: "sessions", title: { en: "Sessions", fa: "نشست‌ها" }, icon: Laptop },
  { id: "backups", title: { en: "Backups", fa: "پشتیبان‌ها" }, icon: Database },
  { id: "appearance", title: { en: "Appearance", fa: "ظاهر و زبان" }, icon: Palette },
] satisfies { id: string; title: Copy<string>; icon: typeof Palette }[];

const APPEARANCE: Copy<{
  title: string;
  description: string;
  kit: string;
  openKit: string;
  theme: string;
  themeHint: string;
  light: string;
  dark: string;
  system: string;
  themeOf: (name: string) => string;
  language: string;
  languageHint: string;
}> = {
  en: {
    title: "Appearance",
    description: "How the panel looks on this device. Saved in this browser.",
    kit: "Every component, in whichever theme you pick.",
    openKit: "Open the UI kit",
    theme: "Theme",
    themeHint: "System follows your device's light or dark setting.",
    light: "Light",
    dark: "Dark",
    system: "System",
    themeOf: (name) => `${name} theme`,
    language: "Language",
    languageHint: "The panel's language in this browser, and your bots' default texts with it. Persian reads right to left.",
  },
  fa: {
    title: "ظاهر و زبان",
    description: "ظاهر پنل روی این دستگاه. در همین مرورگر ذخیره می‌شود.",
    kit: "همهٔ اجزای رابط، در پوسته‌ای که انتخاب کنید.",
    openKit: "باز کردن کیت رابط",
    theme: "پوسته",
    themeHint: "«مطابق سیستم» از تنظیم روشن یا تیرهٔ دستگاه شما پیروی می‌کند.",
    light: "روشن",
    dark: "تیره",
    system: "مطابق سیستم",
    themeOf: (name) => `پوستهٔ ${name}`,
    language: "زبان",
    languageHint: "زبان پنل در این مرورگر، و متن‌های پیش‌فرض ربات‌هایتان همراه آن. فارسی راست‌به‌چپ است.",
  },
};

const SETTINGS: Copy<{
  page: { title: string; description: string };
  workspace: {
    saved: string;
    title: string;
    description: string;
    onlyAdmins: string;
    name: string;
    nameHint: string;
    zone: string;
    zoneHint: string;
    searchZones: string;
    itsNow: (clock: React.ReactNode) => React.ReactNode;
  };
  account: {
    saved: string;
    title: string;
    description: string;
    name: string;
    email: string;
    emailHint: string;
    current: string;
    currentHint: string;
    role: string;
    roleHint: string;
    onlyIn: (bots: string) => string;
    onlyInCount: (n: number) => string;
  };
  password: {
    changed: string;
    othersOut: string;
    title: string;
    description: string;
    current: string;
    next: string;
    nextHint: string;
  };
}> = {
  en: {
    page: { title: "Settings", description: "Your workspace, your account and its security, and how the panel looks." },
    workspace: {
      saved: "Workspace saved",
      title: "Workspace",
      description: "The name of this install and the clock it runs on.",
      onlyAdmins: "Only owners and admins can change the workspace.",
      name: "Name",
      nameHint: "Shown in the sidebar, on sponsor reports and in the ad shop.",
      zone: "Time zone",
      zoneHint: "Calendars, schedules, statistics and the bot's messages all use this zone.",
      searchZones: "Search cities or offsets…",
      itsNow: (clock) => <>It’s {clock} there now.</>,
    },
    account: {
      saved: "Account saved",
      title: "Account",
      description: "How you appear in the panel and the address you sign in with.",
      name: "Your name",
      email: "E-mail",
      emailHint: "You sign in with this address.",
      current: "Current password",
      currentHint: "Changing your sign-in address needs your password.",
      role: "Role",
      roleHint: "What you can do in this workspace. The owner changes it on the Team page.",
      onlyIn: (bots) => `in ${bots} only`,
      onlyInCount: (n) => `in ${n} bots only`,
    },
    password: {
      changed: "Password changed",
      othersOut: "Every other session was signed out.",
      title: "Password",
      description: "Changing it signs you out everywhere else.",
      current: "Current password",
      next: "New password",
      nextHint: "At least 10 characters. A few words in a row work well.",
    },
  },
  fa: {
    page: { title: "تنظیمات", description: "فضای کاری، حساب و امنیتش، و ظاهر پنل." },
    workspace: {
      saved: "فضای کاری ذخیره شد",
      title: "فضای کاری",
      description: "نام این نصب و ساعتی که با آن کار می‌کند.",
      onlyAdmins: "فقط مالک‌ها و مدیرها می‌توانند فضای کاری را تغییر دهند.",
      name: "نام",
      nameHint: "در نوار کناری، گزارش‌های اسپانسر و فروشگاه تبلیغات دیده می‌شود.",
      zone: "منطقهٔ زمانی",
      zoneHint: "تقویم‌ها، زمان‌بندی‌ها، آمار و پیام‌های ربات همه با این منطقه کار می‌کنند.",
      searchZones: "جستجوی شهر یا اختلاف ساعت…",
      itsNow: (clock) => <>الان آنجا ساعت {clock} است.</>,
    },
    account: {
      saved: "حساب ذخیره شد",
      title: "حساب",
      description: "نامی که در پنل با آن دیده می‌شوید و آدرسی که با آن وارد می‌شوید.",
      name: "نام شما",
      email: "ایمیل",
      emailHint: "با این آدرس وارد می‌شوید.",
      current: "رمز عبور فعلی",
      currentHint: "تغییر آدرس ورود به رمز عبورتان نیاز دارد.",
      role: "نقش",
      roleHint: "کارهایی که در این فضای کاری می‌توانید بکنید. مالک آن را در صفحهٔ تیم تغییر می‌دهد.",
      onlyIn: (bots) => `فقط در ${bots}`,
      onlyInCount: (n) => `فقط در ${n} ربات`,
    },
    password: {
      changed: "رمز عبور تغییر کرد",
      othersOut: "همهٔ نشست‌های دیگر خارج شدند.",
      title: "رمز عبور",
      description: "تغییرش شما را از همه‌جای دیگر خارج می‌کند.",
      current: "رمز عبور فعلی",
      next: "رمز عبور تازه",
      nextHint: "دست‌کم 10 کاراکتر. چند کلمه پشت سر هم خوب کار می‌کند.",
    },
  },
};

type Section = (typeof allSections)[number];

function fieldsOf(error: unknown) {
  return error instanceof ApiError ? error.fields : {};
}

function WorkspaceSettings({ me }: { me: Me }) {
  const lang = useLang();
  const t = SETTINGS[lang].workspace;
  const client = useQueryClient();
  const canEdit = me.user.can.everything;
  const [name, setName] = React.useState(me.workspace.name);
  const [timeZone, setTimeZone] = React.useState(me.workspace.timeZone);
  const zones = React.useMemo(() => zoneOptions(), []);
  const save = useMutation({
    mutationFn: () => api<Workspace>("/workspace", { method: "PUT", body: { name, timeZone } }),
    onSuccess: (workspace) => {
      client.setQueryData<Me | null>(meKey, (old) => (old ? { ...old, workspace } : old));
      toast.success(t.saved);
    },
    onError: (error) => !(error instanceof ApiError && error.code === "invalid") && toast.error(errorMessage(error)),
  });
  const errors = fieldsOf(save.error);
  const dirty = name.trim() !== me.workspace.name || timeZone !== me.workspace.timeZone;

  return (
    <Panel
      id="workspace"
      title={t.title}
      description={t.description}
      footer={
        canEdit ? (
          <SaveFooter dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} />
        ) : (
          <span className="text-[12.5px] text-muted-foreground">{t.onlyAdmins}</span>
        )
      }
    >
      <FieldRow label={t.name} description={t.nameHint} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={!canEdit} />
      </FieldRow>
      <FieldRow
        label={t.zone}
        description={t.zoneHint}
        error={errors.timeZone}
      >
        <Combobox
          value={timeZone}
          onValueChange={setTimeZone}
          options={zones}
          searchPlaceholder={t.searchZones}
          disabled={!canEdit}
        />
        <p className="text-[12.5px] text-muted-foreground">{t.itsNow(<span className="font-mono text-foreground">{clock(timeZone, undefined, lang)}</span>)}</p>
      </FieldRow>
    </Panel>
  );
}

function AccountSettings({ me }: { me: Me }) {
  const lang = useLang();
  const t = SETTINGS[lang].account;
  const client = useQueryClient();
  const { data: list } = useBots();
  const limitedTo = (list?.bots ?? []).filter((b) => me.user.bots.includes(b.id));
  const [name, setName] = React.useState(me.user.name);
  const [email, setEmail] = React.useState(me.user.email);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const emailChanged = email.trim().toLowerCase() !== me.user.email.toLowerCase();
  const save = useMutation({
    mutationFn: () =>
      api<Me>("/account/profile", {
        method: "PUT",
        body: { name, email, currentPassword: emailChanged ? currentPassword : undefined },
      }),
    onSuccess: (next) => {
      client.setQueryData(meKey, next);
      setCurrentPassword("");
      toast.success(t.saved);
    },
    onError: (error) => !(error instanceof ApiError && error.code === "invalid") && toast.error(errorMessage(error)),
  });
  const errors = fieldsOf(save.error);
  const dirty = name.trim() !== me.user.name || emailChanged;

  return (
    <Panel
      id="account"
      title={t.title}
      description={t.description}
      footer={<SaveFooter dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} />}
    >
      <FieldRow label={t.name} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
      </FieldRow>
      <FieldRow label={t.email} description={t.emailHint} error={errors.email}>
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </FieldRow>
      <AnimatePresence initial={false}>
        {emailChanged && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <FieldRow
              label={t.current}
              description={t.currentHint}
              error={errors.currentPassword}
            >
              <PasswordInput value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
            </FieldRow>
          </motion.div>
        )}
      </AnimatePresence>
      <FieldRow label={t.role} description={t.roleHint}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue" dot>
            {roleLabel(me.user.role, lang)}
          </Badge>
          {me.user.bots.length > 0 && (
            <span className="text-[13px] text-muted-foreground">
              {limitedTo.length > 0
                ? t.onlyIn(limitedTo.map((b) => (lang === "fa" ? ltr(`@${b.username}`) : `@${b.username}`)).join(lang === "fa" ? "، " : ", "))
                : t.onlyInCount(me.user.bots.length)}
            </span>
          )}
        </div>
        <p className="text-[12.5px] text-muted-foreground">{roleDescription(me.user.role, lang)}</p>
      </FieldRow>
    </Panel>
  );
}

function SecuritySettings() {
  const t = SETTINGS[useLang()].password;
  const client = useQueryClient();
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const save = useMutation({
    mutationFn: () => api<void>("/account/password", { method: "PUT", body: { currentPassword, newPassword } }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      client.invalidateQueries({ queryKey: ["account", "sessions"] });
      toast.success(t.changed, { description: t.othersOut });
    },
    onError: (error) => !(error instanceof ApiError && error.code === "invalid") && toast.error(errorMessage(error)),
  });
  const errors = fieldsOf(save.error);

  return (
    <Panel
      id="security"
      title={t.title}
      description={t.description}
      footer={<SaveFooter dirty={!!currentPassword && !!newPassword} saving={save.isPending} onSave={() => save.mutate()} />}
    >
      <FieldRow label={t.current} error={errors.currentPassword}>
        <PasswordInput value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
      </FieldRow>
      <FieldRow label={t.next} description={t.nextHint} error={errors.newPassword}>
        <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
        <PasswordMeter password={newPassword} />
      </FieldRow>
    </Panel>
  );
}

/** A miniature panel drawn in the theme it stands for. */
function ThemePreview({ mode }: { mode: "light" | "dark" | "system" }) {
  const pane = (dark: boolean) => (
    <div className={cn("flex h-full", dark ? "bg-[#0a0a0a]" : "bg-white")}>
      <div className={cn("w-[30%] border-e p-2", dark ? "border-[#1f1f1f]" : "border-[#ececec]")}>
        <div className={cn("mb-2 size-3 rounded-[3px]", dark ? "bg-[#fafafa]" : "bg-[#0a0a0a]")} />
        {[70, 55, 62, 48].map((w, i) => (
          <div key={i} className={cn("mb-1.5 h-1 rounded-full", dark ? "bg-[#2b2b2b]" : "bg-[#e5e5e5]")} style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="flex-1 p-2.5">
        <div className={cn("mb-2 h-2 w-3/5 rounded-full", dark ? "bg-[#fafafa]" : "bg-[#0a0a0a]")} />
        <div className={cn("mb-3 h-1 w-4/5 rounded-full", dark ? "bg-[#2b2b2b]" : "bg-[#e5e5e5]")} />
        <div className={cn("grid grid-cols-2 border", dark ? "border-[#1f1f1f]" : "border-[#ececec]")}>
          <div className={cn("h-6 border-e", dark ? "border-[#1f1f1f]" : "border-[#ececec]")} />
          <div className="relative h-6">
            <div className="absolute inset-x-1 bottom-1 h-px bg-[#2563eb]" />
          </div>
        </div>
      </div>
    </div>
  );
  if (mode === "system")
    return (
      <div className="relative h-full">
        {pane(false)}
        <div className="absolute inset-0 [clip-path:polygon(55%_0,100%_0,100%_100%,45%_100%)]">{pane(true)}</div>
      </div>
    );
  return pane(mode === "dark");
}

function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const lang = useLang();
  const t = APPEARANCE[lang];
  const current = (mounted ? theme : "system") as "light" | "dark" | "system";
  const options = [
    { value: "light" as const, label: t.light, icon: <Sun /> },
    { value: "dark" as const, label: t.dark, icon: <Moon /> },
    { value: "system" as const, label: t.system, icon: <Monitor /> },
  ];

  return (
    <Panel
      id="appearance"
      title={t.title}
      description={t.description}
      footer={
        // The UI kit is a development page (page.dev.tsx): the release doesn't have it.
        process.env.NODE_ENV !== "production" ? (
          <>
            <span className="text-[12.5px] text-muted-foreground">{t.kit}</span>
            <Button asChild variant="secondary" size="sm">
              <Link href="/ui-kit">{t.openKit}</Link>
            </Button>
          </>
        ) : undefined
      }
    >
      <FieldRow label={t.language} description={t.languageHint}>
        <Segmented<Lang>
          label={t.language}
          value={lang}
          onChange={(next) => next !== lang && setLang(next)}
          options={LANGS.map((value) => ({ value, label: <span lang={value}>{LANG_NAME[value]}</span>, icon: <Languages /> }))}
        />
      </FieldRow>
      <FieldRow label={t.theme} description={t.themeHint}>
        <Segmented label={t.theme} value={current} onChange={setTheme} options={options} />
        <div className="mt-3 grid grid-cols-3 gap-3">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTheme(option.value)}
              aria-label={t.themeOf(option.label)}
              aria-pressed={current === option.value}
              className={cn(
                "focus-ring group grid gap-2 rounded-xl text-start",
              )}
            >
              <span
                className={cn(
                  "block aspect-[4/3] overflow-hidden rounded-xl border transition-[box-shadow,border-color]",
                  current === option.value ? "border-blue ring-4 ring-(--ring)" : "border-border group-hover:border-border-strong",
                )}
              >
                <ThemePreview mode={option.value} />
              </span>
              <span className={cn("text-[12.5px]", current === option.value ? "font-medium text-foreground" : "text-muted-foreground")}>
                {option.label}
              </span>
            </button>
          ))}
        </div>
      </FieldRow>
    </Panel>
  );
}

function SectionNav({ sections }: { sections: Section[] }) {
  const lang = useLang();
  const [active, setActive] = React.useState<string>(sections[0].id);
  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -55% 0px" },
    );
    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label={lang === "fa" ? "بخش‌های تنظیمات" : "Settings sections"} className="sticky top-24 hidden self-start lg:block">
      <ul className="grid gap-0.5">
        {sections.map((s) => {
          const Icon = s.icon;
          const on = active === s.id;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={() => setActive(s.id)}
                className={cn(
                  "focus-ring flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition-colors",
                  on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4", on ? "text-foreground" : "text-subtle")} />
                {s.title[lang]}
                {on && <motion.span layoutId="settings-dot" className="ms-auto size-1.5 rounded-full bg-blue" />}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function SettingsPage() {
  const t = SETTINGS[useLang()].page;
  const { data: me } = useMe();
  const everything = !!me?.user.can.everything;
  const sections = React.useMemo(() => allSections.filter((s) => s.id !== "backups" || everything), [everything]);
  if (!me) return null;
  const timeZone = me.workspace.timeZone;
  return (
    <>
      <PageHeader title={t.title} description={t.description} />
      <PageSection>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[200px_minmax(0,1fr)]">
          <SectionNav sections={sections} />
          <div className="grid min-w-0 gap-8">
            <WorkspaceSettings me={me} />
            <AccountSettings me={me} />
            <SecuritySettings />
            <TwoStepSettings timeZone={timeZone} />
            <SessionSettings timeZone={timeZone} />
            {everything && <BackupSettings timeZone={timeZone} />}
            <AppearanceSettings />
          </div>
        </div>
      </PageSection>
    </>
  );
}
