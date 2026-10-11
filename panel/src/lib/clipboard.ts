import { toast } from "sonner";
import { pageLang } from "./i18n";

/** Copies text and says so: "Link copied" (لینک کپی شد). `what` is already in the page's language. */
export function copyText(text: string, what: string) {
  const fa = pageLang() === "fa";
  navigator.clipboard.writeText(text).then(
    () => toast.success(fa ? `${what} کپی شد` : `${what} copied`),
    () => toast.error(fa ? "کپی نشد؛ آن را انتخاب کنید و دستی کپی کنید." : "Couldn't copy; select it and copy by hand."),
  );
}
