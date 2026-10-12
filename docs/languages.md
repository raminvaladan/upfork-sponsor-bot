# The panel in English and Persian (plan)

Written 2026-10-11. Ramin asked for the panel in Persian as well as English: English left to right, Persian right to
left, each person choosing theirs. This changes one of the first decisions ([plan.md](plan.md), "English
everywhere"): the panel becomes bilingual; the code and the docs stay English. The panel is about 23,500 lines over 30
pages, so the work is split into **9 phases**, one per session, starting with phase 1.

## Where it stands (2026-10-11)

| Phase | What                                                                                   | State           |
| ----- | -------------------------------------------------------------------------------------- | --------------- |
| 1     | Foundation: the language choice, right to left, Persian font and calendar, the shell, sign-in pages, Overview | Done 2026-10-11 |
| 2     | Bots and content: bot list and page, connecting, bot texts, the content library        | Done 2026-10-11 |
| 3     | Channels, the gate and sponsor campaigns, and the public sponsor report               | Done 2026-10-11 |
| 4     | Ad shop 1: rate cards and the calendar, its month and week grids in the Persian calendar | Done 2026-10-11 |
| 5     | Ad shop 2 and 3: orders, an order's page, payments                                     | Done 2026-10-11 |
| 6     | Statistics (its range picker on the page's calendar), users, broadcasts, channel posts | Done 2026-10-11 |
| 7     | Team, the audit log, the rest of Settings, the UI kit                                  | Done 2026-10-11 |
| 8     | The server's side: the API's messages in the panel's language; Persian default bot texts (Ramin decides) | Done 2026-10-11 |
| 9     | Release: LISTING.md and README, version 1.1.0, the release ZIP, the guides in Persian  | Done 2026-10-12 |

Each phase: translate its pages, check them in both languages at desktop and phone width (headless Chrome), run
`tsc`, ESLint and `next build`, commit and push `main`.

## How it works (phase 1)

- **The choice** is a cookie, `sb_lang` (`en` or `fa`, a year), set by the switch in the user menu (Language), in
  Settings → Appearance, and on the sign-in pages. Until someone picks, it's English, whatever the browser's language
  (Ramin's call, 2026-10-11; `DEFAULT_LANG` in lib/i18n.ts). The API reads the same cookie (phase 8). Changing it reloads the page, since `<html lang dir>` is drawn by the server.
  The panel's addresses don't change: it's an admin panel, nothing for search engines.
- **In code**: `src/lib/i18n.ts` (shared: `Lang`, `DIR`, `CALENDAR`, `LOCALE`, `Copy<T>`, `inLang`, `digits`,
  `ltr`, `rtl`, `pageLang`), `src/lib/i18n-server.ts` (`getLang()` for server components and metadata),
  `components/i18n/lang-provider.tsx` (`useLang()`, `setLang()`, and Radix's direction, so menus, selects and
  submenus open the right way), `components/i18n/lang-switch.tsx`.
- **Words** sit next to the markup that shows them: `const COPY: Copy<{…}> = { en: {…}, fa: {…} }`, typed so a missing
  Persian string fails the build; `t("…", "…")` pairs (`inLang`) for lists. Sentences with numbers are functions
  (`(n) => …`), since Persian puts the words around a number differently and keeps nouns singular after it.
- **Numbers and dates** follow the page: `lib/format.ts` and `lib/time.ts` take an optional `lang` (default
  `pageLang()`, what `<html lang>` says): Persian month names and words, "3 ساعت پیش". **Digits are Western (0–9) in
  both languages** (Ramin's call, 2026-10-11: Persian digits broke the panel's rhythm and alignment): `NUMERALS.fa =
  "latn"` in lib/i18n.ts; `"arabext"` brings Persian digits (۰–۹) back everywhere, `digits()` and `LOCALE` follow.
  **Dates are Gregorian in both languages** ("11 اکتبر 2026"; Ramin's call, 2026-10-11): `CALENDAR.fa = "gregory"`, so
  `LOCALE.fa` is `fa-IR-u-ca-gregory-nu-latn`. Setting it to `"persian"` brings back the Solar Hijri calendar
  (مهر 1405) everywhere: the code for it stays and was checked in phases 1 and 4. Parsing (`partsIn`, `wallClock`)
  always stays in English. `usdt`, `usdtExact` and `money` follow the page too (IRT shows as تومان).
- **Month grids**: `lib/calendar-system.ts` gives every month grid its calendar (the date pickers, the ad shop's
  calendar since phase 4, the statistics range picker since phase 6): Monday first in English, Saturday first and
  right to left in Persian, in the language's calendar (with `"persian"`, the browser's own `persian` calendar data,
  checked for every month of 1390–1420, leap years included). Days still go in and out as Gregorian dates.
- **Right to left**: every physical side class became a logical one (`ms-/me-`, `ps-/pe-`, `inset-s-/inset-e-`,
  `text-start/end`, `border-s/e`, `rounded-s/e…`; 262 in 57 files, the same in English). Centring
  (`left-1/2 -translate-x-1/2`) stays physical. Arrows and chevrons (`lucide-arrow-*`, `chevron-*`, `log-out`…) turn
  in Persian through one rule at the end of globals.css: don't add `rtl:-scale-x-100` to those icons, it would turn
  them back. The mobile menu slides in from the right. The switch's thumb and Segmented's arrow keys follow the
  direction.
- **What stays left to right**: e-mail, password, URL and number fields (`Input` sets `dir="ltr"` for those types),
  codes, @usernames (`ltr()` inside a sentence, `dir="ltr"` on an element), addresses, hashes, versions, file names,
  the time-of-day track and the charts (time runs left to right like a clock's numbers; their Persian labels go
  through `rtl()` to keep their word order).
- **Font**: Vazirmatn (`@fontsource-variable/vazirmatn`) after Geist, Geist Mono and Newsreader in every stack: Latin
  letters keep their faces on Persian pages, and the unicode ranges mean only the Arabic-script file is ever fetched,
  only for a page with Persian on it. On Persian pages nothing is letter-spaced (it pulls joined letters apart),
  nothing is italic, and serif titles get a little more line height.
- **Names**: "Sponsor Bot" stays in Latin letters, as do USDT, TRON, API and the like.

**Until a page's phase**, its words are English inside a right-to-left frame on a Persian page, and English sentences
there end with their full stop on the wrong side: that's expected, and goes away as each phase translates its pages.
Since phase 8 the API's own messages (validation errors and the like) come in the panel's language too.

## Persian copy: the words to keep using

The same English word gets the same Persian one everywhere. Add to this list when a phase settles a new term.

| English                      | Persian                  | English                    | Persian                 |
| ---------------------------- | ------------------------ | -------------------------- | ----------------------- |
| Overview                     | نمای کلی                 | Bot / bot user             | ربات / کاربر ربات       |
| Content                      | محتوا                    | Uploader                   | آپلودکننده              |
| Channel                      | کانال                    | The gate (forced join)     | قفل عضویت               |
| Join (a channel)             | عضویت                    | Delivery                   | تحویل                   |
| Sponsor                      | اسپانسر                  | Campaign                   | کمپین                   |
| Ad shop                      | فروشگاه تبلیغات          | Rate card                  | تعرفه                   |
| Calendar / slot / booking    | تقویم / جایگاه / رزرو     | Order / payment / refund   | سفارش / پرداخت / بازپرداخت |
| Broadcast                    | ارسال همگانی             | Channel post               | پست کانال               |
| Users / audience             | کاربران / مخاطبان         | Statistics / insights      | آمار / تحلیل            |
| Team / audit log             | تیم / گزارش رویدادها      | Workspace                  | فضای کاری               |
| Owner / admin / operator / viewer | مالک / مدیر / اپراتور / بیننده | Settings / appearance | تنظیمات / ظاهر و زبان |
| Sign in / sign out           | ورود / خروج               | Two-step sign-in           | ورود دومرحله‌ای          |
| Recovery code                | کد بازیابی               | Session / backup           | نشست / پشتیبان          |
| Theme: light, dark, system   | پوسته: روشن، تیره، مطابق سیستم | Worker / database      | ورکر / دیتابیس          |
| Revenue                      | درآمد                    | Language                   | زبان                    |
| Token / webhook / long polling | توکن / وب‌هوک / لانگ‌پولینگ | Queue                    | صف                      |
| Running / paused             | در حال اجرا / متوقف       | Live / off / expired       | فعال / خاموش / منقضی     |
| Timed view                   | مشاهدهٔ زمان‌دار           | Protected                  | محافظت‌شده              |
| Category / tag               | دسته / برچسب              | Messages (the bot's texts) | پیام‌ها                 |
| Channels per visit           | کانال در هر بازدید         | Pinned / always show       | سنجاق‌شده / همیشه نشان بده |
| Invite link / join link      | لینک دعوت / لینک عضویت     | Join request               | درخواست عضویت           |
| Target / pace                | هدف / برنامه (جلوتر، عقب‌تر، طبق برنامه) | Stayed a day / week | یک روز / یک هفته ماندند |
| Sponsor report               | گزارش اسپانسر             | Priority: low, normal, high | اولویت: کم، معمولی، زیاد |
| Scheduled / finished         | زمان‌بندی‌شده / تمام‌شده     | Toman (IRT)                | تومان                   |
| Weekly pattern               | الگوی هفتگی               | Place (in a slot)          | جا (جای آزاد)            |
| Block / blocked              | مسدود کردن / مسدود         | Reserve by hand            | رزرو دستی               |
| Booking rules / window       | قوانین رزرو / بازهٔ رزرو    | Coming up                  | پیش رو                  |
| Gate sponsorship             | اسپانسری قفل عضویت        | Required / optional        | الزامی / اختیاری         |
| Approve / reject / withdrawn | تأیید / رد / پس‌گرفته‌شده   | Part paid                  | بخشی پرداخت‌شده          |
| Ban / banned (by you)        | محروم کردن / محروم        | Blocked the bot (by them)  | ربات را مسدود کرده      |
| Draft / sent / cancelled     | پیش‌نویس / ارسال‌شده / لغوشده | Duplicate (a broadcast)  | تکثیر                   |
| Source tag                   | برچسب منبع                | Audience                   | مخاطبان                 |
| The gate funnel              | قیف قفل عضویت             | Busy hours                 | ساعت‌های شلوغ           |
| Refund due / refunded        | بازپرداخت مانده / بازپرداخت‌شده | Transaction hash      | هش تراکنش               |
| Counted / turned down (a payment) | حساب شد / پذیرفته نشد | Checking (on TRON)         | در حال استعلام          |
| TRON mainnet / Nile testnet  | شبکهٔ اصلی TRON / شبکهٔ آزمایشی Nile | Advertiser        | تبلیغ‌دهنده             |

- **Numbers** are Western digits in Persian copy too (`count`, `digits`, `NUMERALS`): 12 ربات، 70 USDT. Write them
  as 0–9 in a `fa` string, never ۰–۹. (Phases 1 to 6 used Persian digits; phase 7 turned every one of them.)
- **Tone**: plain and direct, the polite "شما" without stiffness, like the English.
- **Not translated**: what people type (bot names, workspace names, bot texts, content titles), Telegram's own words.
- **What people type keeps its own direction**: an English card name or description on a Persian page goes in a
  `<bdi>` where it wraps (so its full stop stays at its end), and gets `dir="auto"` where a line is cut short with an
  ellipsis (so the cut falls at its end, not its start).

## Phase 1: done (2026-10-11)

- The language choice, `<html lang dir>`, Radix direction, Persian metadata, the toast corner, Vazirmatn, the Persian
  typography rules, the arrows rule, the logical-sides sweep.
- Persian numbers, dates and times in every helper; the Persian calendar in the date-time and day pickers.
- In both languages: the sidebar and its user menu (with Language), the top bar (bot switcher, system status, theme),
  the mobile menu, the shell's error state, sign-in (both steps), first-run setup, joining from an invite, not found,
  the Overview (getting started, the day track, system, banners, numbers, the chart), Settings → Appearance (with the
  language choice) and the Settings section list, role names and what each can do, the API client's own messages,
  the shared controls (selects and comboboxes, fields, password meter, date pickers, the Telegram-HTML editor's
  toolbar, CSV button, QR).
- Checked in headless Chrome at 1440 px and 390 px in both languages (English unchanged), and the date picker's
  Persian months against the calendar. `tsc`, ESLint and `next build` pass.

## Phase 2: done (2026-10-11)

- The Bots list, a bot's page (connection, queues, uploaders, gate, newest people, replacing the token, removing), the
  connect dialog, the Messages editor, the content library and an item's page, in both languages; the five pages'
  titles (`pageTitle()` in lib/i18n-server.ts).
- **The bot texts' names and hints** come from the server in English; `lib/text-catalog.ts` holds their Persian (all
  81 texts and 42 variables) and falls back to the server's English for a text added there and not here. Keep it in
  step with `MessageTexts.cs`.
- **What the bot says stays the bot's**: its texts, the sample conversation in the previews, the channel post with its
  Watch button. They're in the bot's language (phase 8), and whatever the owner rewrites them to. The previews'
  conversation is laid out like Telegram in any language (the visitor on the right), each bubble in its own text's
  direction.
- Shared on the way: `copyText()` (lib/clipboard.ts) for every "… copied" toast, the template checker's messages
  (lib/telegram-html.tsx) in Persian with tags and variables kept left to right, bot status and mode labels
  (`statusLabel`, `modeLabel`), item kinds, sizes and durations (`itemsLabel`, `kindName`, `bytes`, `shortDuration`,
  `clockDuration`), channel states (`channelState`, `healthLabel`; phase 3 moves the channel pages' own
  `healthLabels` uses onto `healthLabel`).
- The lucide `Copy` icon and the `Copy<T>` type share a name: files with the icon import the type as
  `type Copy as Words`.
- The arrows rule now skips anything inside a `dir="ltr"` part (`:not([dir="ltr"] *)`); `:dir(rtl)` can't be used, as
  the CSS build rewrites it into a list of right-to-left languages.

## Phase 3: done (2026-10-11)

- The Channels page (one bot's gate with its stats, list, settings and preview; every bot's at once), a channel's
  dialog, adding a channel (by name, by a forwarded post, from the bot's chats), the Campaigns list, a campaign's page,
  the campaign dialog (new, change, run again), and the public sponsor report at `/r/<token>` (which now has the
  language switch too, so a sponsor reads it in theirs), in both languages; their page titles.
- `lib/channels.ts` and `lib/campaigns.ts` now hand out words by language: `healthLabel`, `healthAdvice`,
  `channelState`, `orderLabel`, `campaignStatusLabel`, `finishLabel`, `priorityLabel`, `viaLabel`, `statusLine`,
  `pace`. The old `*Labels` records are gone (Statistics already uses `campaignStatusLabel`).
- **A spacing trap**: a margin like `ms-2` on an element that is itself `dir="ltr"` lands on its own left, so in a
  Persian line the gap is on the wrong side. Put `dir="ltr"` on an inner span and keep the margin outside.
- **Fixed on the way** (in English too): on a bot's Channels page the channel list ran ~140 px under the "What visitors
  see" preview at 1440 px, because its column's inner grid had an `auto` track; it now has `grid-cols-[minmax(0,1fr)]`.

## Phase 4: done (2026-10-11)

- The Rate cards page (stats, the booking rules line, the price cards, arranging them, the empty shop), the rate card
  dialog, the booking rules dialog, the Calendar page (stats, toolbar, legend, weekly patterns, coming up, blocked), its
  month and week grids, and the weekly pattern, slot, picked-days and block dialogs, in both languages; their titles.
- **The calendar in Persian**: Persian months (مهر ۱۴۰۵), weeks from Saturday, right to left. The month grid shows
  "۱ مهر" on a month's first day; the week grid puts the hours on the right and Saturday next to them, and reads
  clicks and drags from its right edge (`point()` in week-grid.tsx), so a drag picks the days under the pointer;
  slots side by side use `insetInlineStart`. Weekdays stay ISO numbers (1 Monday … 7 Sunday) in data and on the
  server; only their order on screen changes (`weekOrder`).
- **The day pickers' quick picks** in Persian are named by their days: هر روز، شنبه تا چهارشنبه، پنجشنبه و جمعه
  (`weekdayPresets`), and `weekdaysLabel` writes other sets as "شنبه، دوشنبه و چهارشنبه" or "شنبه تا سه‌شنبه". English
  keeps Every day, Weekdays (Mon–Fri), Weekends (Sat–Sun).
- `lib/calendar.ts` takes a language: `weekdayName`, `weekOrder`, `weekdayPresets`, `startOfWeek`, `addMonths`,
  `monthOf`, `monthTitle`, `monthGrid(view, lang)`, `monthDay`, `dayLabel`, `rangeLabel` ("۱۹ تا ۲۵ مهر"),
  `weekdaysLabel`, `clockLabel` (۱۰:۰۰), `clockList`, `timeOptions` (values stay "10:00" for `parseClock`).
  `calendar-system.ts` gained `dateOf`. `lib/ad-shop.ts`: `kindLabel`, `kindLine`, `needLabel`, `stateLabel`, `hours`,
  `cardTerms` and `cardAsks` by language; the old `kindLabels`/`kindLines`/`needLabels`/`stateLabels` records are gone
  (the order pages and Statistics call the functions).
- **The bot's own listing stays the bot's**: the rate card dialog's `/ads` preview (terms, price, the Book button) is
  in English, as AdShopText.cs writes it; the panel's own price cards show the terms in the page's language.
- **Fixed on the way** (every page with stat units): a Latin unit after a number ("۱۵ USDT") ran into it on Persian
  pages, its margin on the far side; the unit is now an `inline-block` (Overview, Campaigns, Rate cards, Calendar,
  Orders).

## Phase 5: done (2026-10-11)

- The Orders list (stats, tabs, the refunds and set-up banners, the table), an order's page (the ad as it will run,
  the advertiser's answers, review by, refund, payment and its transactions, running, times, advertiser), the reject
  and change-times dialogs, the Payments page (stats, the day-by-day chart, where they pay, the ledger) and the payment
  settings dialog, in both languages; their titles.
- `lib/orders.ts` and `lib/payments.ts` hand out words by language: `orderStatusLabel`, `statusLabel` (Part paid),
  `runStateLabel`, `quickReasons`, `networkLabel`, `paymentStateLabel`, `problemLabel`; the old `*Labels` records are
  gone (a user's profile keeps calling `statusLabel`).
- **The ad on an order's page is laid out like Telegram** (the bot's message on the left) in either language, each text
  in its own direction; only the caption under it follows the page. Its Join and link buttons are the bot's words.
- **The ready reject reasons** are the owner's words to the advertiser, so they come in the panel's language: a Persian
  owner starts from Persian reasons.
- **"This month" on Payments** is the server's Gregorian month in the workspace's time; in Persian the stat is named by
  the day it began on ("از ۹ مهر"), so it never pretends to be a Persian month.
- Hashes, addresses, @usernames and the TronGrid key keep left to right (`dir="ltr"` on an inner span, or on the
  field); "2 × 15 USDT" reads left to right like the sum it is. The API's own messages (a run's problem, a payment's
  check note) sit in a `<bdi>` so their punctuation stays put; since phase 8 they're in the panel's language. Persian placeholders in the
  monospace hash and key fields use the sans face (mono spreads Persian letters apart).
- Not seen in a browser: the change-times dialog (no order in review in the demo data); its words are in place and
  `tsc` checks them.
- **A screenshot trap**: Puppeteer's full-page screenshot of a right-to-left page shorter than the window comes out
  shifted sideways (the sidebar cut off); a viewport screenshot of the same page is right. It's the tool, not the page.

## Phase 6: done (2026-10-11)

- Statistics (the headline with its changes, day by day, the gate funnel, sources, busy hours, top content, gate joins
  by channel, sponsor campaigns, ad shop occupancy and revenue, the roll-up note), its range picker, Users and a
  person's page (with the ban and message dialogs), Broadcasts, a broadcast's page and the broadcast editor (with the
  test dialog), Channel posts and the post dialog, in both languages; their titles.
- **Dates are Gregorian in Persian too**, Ramin's answer to the first open question: one line in lib/i18n.ts, and the
  ad shop's calendar, the date pickers and every date followed ("اکتبر ۲۰۲۶", "۱ اکتبر", weeks still from Saturday).
  The statistics presets (this month, last month, this year) are Gregorian in both languages to match.
- **The range picker** draws its months from `calendarFor(lang)` like the date pickers (`RangeMonth`); `presetLabel`,
  `rangeLabel(range, lang)` ("۱۲ سپتامبر تا ۱۱ اکتبر ۲۰۲۶") and `change(now, before, lang)` ("جدید", "بدون تغییر")
  in lib/statistics.ts.
- **Busy hours** keep the hours running left to right (like the Overview's day), with the rows in the week's order
  (Saturday first in Persian); the values still come Monday first from the server. A person's 30-day strip runs left
  to right too, today on the right.
- **"·" on Persian pages**: beside Persian digits the middle dot the panel puts between words looked exactly like a
  Persian zero ("۲۰۲۶ · ۳۰" read "۲۰۲۶ ۰ ۳۰"), so phase 6 drew it as a bullet from a one-glyph font. Phase 7 went to
  Western digits, which can't be mistaken for it, and took the font out again: "·" is "·" in both languages.
- **Ban and block are different words now**: blocking the bot (what a person does in Telegram) is «مسدود», as
  Telegram says it; banning (what you do) is «محروم». Phase 2's "Banned" bot text is now named «محروم».
- `lib/broadcasts.ts`: `broadcastStatusLabel`, `mediaLabel`, `segmentLine(segment, titles, lang)` (its Persian parts
  are clauses that also read after «کسانی که»), `isEveryone` (the editor used to compare `segmentLine` with
  "Everyone"), `sampleName` (a preview's {first_name} is «سارا» for a Persian message, "Sara" otherwise: it follows the
  message, not the panel). `lib/channel-posts.ts`: `postStatusLabel`. The old `*Labels` records are gone.
- **The channel's words stay the channel's**: a post's default text and its "▶️ Watch" button are in the bot's
  language (phase 8), whatever the panel's; the panel around them is the panel's.
- Fixed on the way: the language codes' placeholder ("en, fa, ru…") and button links keep left to right; a person's
  @username, bot names and ids read left to right inside Persian rows.

## Phase 7: done (2026-10-11)

- **Western digits on Persian pages** (Ramin's call): `NUMERALS` in lib/i18n.ts (`digits()` passes numbers through,
  `LOCALE.fa` asks Intl for `nu-latn`), and every Persian digit written into the code (۰–۹, ٬ ٫ ٪) turned to 0–9 , . %
  in 33 files; only `persianDigits` itself keeps them. Checked: no Persian digit left on the Overview, Statistics,
  Calendar or Orders in Persian. Bidi needs nothing new: Western digits after Persian letters behave like Persian ones,
  and "#1003", "12%" now hold together on their own. The phase 6 separator font is gone (see phase 6).
- Team (members, open invites, the invite, change and confirm dialogs), the audit log, and the rest of Settings
  (workspace, account, password, two-step sign-in with its dialogs and recovery codes, sessions, backups, the save
  footer), in both languages; Team and Audit log titles. `deviceName(userAgent, lang)` ("Chrome روی Windows").
- The audit log keeps the server's own words as they are, left to right: action codes (`auth.sign-in`), details and
  addresses are what the log is searched and exported by.
- The UI kit (a development page the release doesn't build) shows its samples in the page's language, so every part can
  be checked right to left.
- E-mail addresses, keys, codes and IP addresses read left to right inside Persian rows; recovery codes, the
  authenticator key and code fields are left to right. The downloaded recovery codes file is in the page's language.

## Phase 8: done (2026-10-11)

Ramin's answers (2026-10-11): Persian default bot texts, yes; English for anyone who hasn't picked a language; the
working-week quick picks stay as built.

- **The API speaks the panel's language.** `Words` (SponsorBot.Core/Words.cs) holds the language of the work at hand
  in an `AsyncLocal`; `UseLanguage()` (Host/Infrastructure/Language.cs, first in the pipeline, so the error handler
  follows it) sets it from the `sb_lang` cookie, English without one. Every message the panel can show is
  `Words.T("English", "Persian")`: the Core rules (names, prices, passwords, broadcasts, campaigns, channel links…), the
  endpoints, the rate limiter and the error handler, about 330 sentences. The template checker's Persian is word for
  word the panel's own (lib/telegram-html.tsx), so the server and the browser say the same.
- **Sentences the server stores and shows later** (why an ad's time waits or failed, why a broadcast or a channel post
  stopped, a payment check's note, "Telegram didn't say") are written in English whoever's request or job made them, and
  shown in the reader's language: `Stored` (Host/Infrastructure/Stored.cs) lists them as `Phrase(en, fa)` with numbered
  values, `Write()` stores, `Stored.Show()` reads back (it matches the English and fills the Persian). Telegram's own
  words inside them, and an owner's note, stay as they are. A new stored sentence goes in that list, or stays English.
- **Each bot has a language** (`bots.language`, `En`/`Fa`, migration `BotLanguage`; existing bots English). Picked in
  the connect dialog (the panel's language by default), changed on the bot's page (Connection → Language;
  `PUT /api/bots/{id}/language`, audited as `bot.language`, the bot's /ads menu is set again). It decides the defaults
  of the bot's texts (texts the owner rewrote stay), and how the bot writes what goes into them.
- **Persian defaults for all 80 texts** (`MessageTexts.PersianDefaults` in SponsorBot.Core/Bots/MessageTexts.Fa.cs, with
  `PersianSamples` for a Persian bot's length checks; a test holds every text to having one that passes its checks).
  Lines start with a Persian word where they can (Telegram sets a paragraph's direction by its first letter): "قیمت هر
  جایگاه: 15 USDT", not "15 USDT …". TRON is «ترون» in them; "Watch" is «مشاهده».
- **What a Persian bot writes into its texts** is Persian too: dates "چهارشنبه 14 اکتبر · 10:00" (Gregorian, Persian
  names, Western digits; `PersianDates` in Core/Words.cs, spelled out so the server's culture data doesn't matter),
  durations "1 ساعت و 30 دقیقه" (`AdShopText.Left`, `ContentRules.Describe`), the card's terms, the network, lists
  with «،», the calendar's day buttons (two to a row in Persian, the names are longer). `BotProfile.Lang` carries the
  bot's language to every place that needs it; while a bot handles an update, `Words` is set to its language, so the
  shared checks (a channel link an advertiser sends, the uploader's replies) answer in it. The uploader and
  channel-claim messages (`BotTexts`, `UploadDesk`, `ChannelClaims`) are in the bot's language.
- **Direction marks** (`MessageTexts.SettleText`/`SettleValue`, the same in the panel's preview): in a Persian bot's
  message a left-to-right mark goes before a @username or a /command after Persian words (else the sign shows on the
  wrong side, "bot@"), and around a value that starts in Latin letters, so "Interstellar (2014)" keeps its bracket.
  Only for Persian bots; English bots' messages are byte for byte as before.
- **The panel**: `BotSummary.language`, `botLangName`; the Messages editor shows the bot's defaults and previews with
  its sample names, dates and marks (`samplesFor`, `TelegramText`/`renderPlain` take `botLang`); the gate preview on
  Channels, the rate card's shop preview (`botCardTerms`, the bot's own words), a channel post's default text and
  Watch button (`defaultPostText`, `watchLabel`, `watchHint`) and the content page's post follow the bot's language.
  The chat preview sets each paragraph's direction by its first letter (`unicode-bidi: plaintext`), as Telegram does.
- **Still English, on purpose**: CSV exports (column names and values are data), the audit log's actions and details,
  Telegram's and TronGrid's own error words, the server's console commands and logs, and the names the server gives
  what it makes on its own ("Ad order #1042", "Order #1042 · channel").
- Tests: 19 new (Unit/LanguageTests, Integration/LanguageTests: the API answers in Persian with the cookie and in
  English without; a Persian bot greets, gates and answers its uploader in Persian until switched back); 372 pass.

## Questions for Ramin

1. ~~**Dates**~~: answered 2026-10-11: Gregorian, with Persian month names (phase 6), and Western digits (phase 7).
2. ~~**The bot's own texts**~~: answered 2026-10-11: Persian defaults too, per bot (phase 8).
3. ~~**The default language**~~: answered 2026-10-11: English until someone picks (phase 8).
4. ~~**The working week**~~: answered 2026-10-11: as built, «شنبه تا چهارشنبه» and «پنجشنبه و جمعه».
5. ~~**"This month" on Payments**~~: settled with the first: Gregorian months everywhere, so it reads «این ماه».
