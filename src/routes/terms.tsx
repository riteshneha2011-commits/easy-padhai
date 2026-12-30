import { createFileRoute, Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SITE_CONTACT } from "@/components/site-footer";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use — Easy Padhai" },
      {
        name: "description",
        content:
          "Terms of Use for Easy Padhai covering free online access, Study Coins, AI-assisted content, student accounts, and future paid offerings.",
      },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14 space-y-8">
      <div className="space-y-3 border-b border-border/60 pb-6">
        <Badge variant="outline" className="rounded-full text-xs font-semibold text-primary border-primary/40">
          <FileText className="size-3.5 mr-1.5" /> Plain-Language Terms
        </Badge>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          Terms of Use
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Last updated: December 2026
        </p>
      </div>

      <div className="space-y-6 text-sm text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">1. Using Easy Padhai</h2>
          <p>
            By accessing Easy Padhai (ep.studytube.co.in) for Class 9–12 learning, you agree to use it for personal, non-commercial school learning. Students under 18 should use the site with the knowledge and permission of a parent or guardian.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">2. Free online access &amp; Study Coins</h2>
          <p>
            All live online chapters, audio lectures, videos, summaries, and practice tests on Easy Padhai are <strong className="text-foreground">free for students online</strong> — no card or payment required.
          </p>
          <p>
            <strong className="text-foreground">Study Coins</strong> are free in-app reward points earned through learning activities (daily visits, completing lessons, streaks, and referrals — <strong className="text-foreground">+50 Study Coins</strong> each for you and your friend after their first lesson). Study Coins have <strong className="text-foreground">no cash value</strong>, cannot be withdrawn or transferred, and are used only for saving audio lectures for offline playback (10 Study Coins per lecture).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">3. Paid plans &amp; refunds (if introduced later)</h2>
          <p>
            Easy Padhai does not currently charge students or parents any fee. If optional paid plans or add-ons are introduced in the future, pricing, included features, and refund rules will be clearly displayed on the checkout page before any payment is taken, and existing free content will not be moved behind a surprise charge.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">4. AI-assisted learning content</h2>
          <p>
            Audio narration and certain lesson drafts on Easy Padhai are created using AI synthesis based on Ritesh Sir&apos;s notes and reviewed by Ritesh Sir. While we work to keep every explanation accurate, AI can occasionally introduce errors. Easy Padhai is a study supplement and does not guarantee specific exam marks or ranks. If you spot a mistake, please report it on WhatsApp at{" "}
            <a href={SITE_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
              {SITE_CONTACT.whatsappNumber}
            </a>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">5. Respectful use &amp; content ownership</h2>
          <p>
            Lessons, audio files, summaries, and quizzes on Easy Padhai are for individual learning only. Please do not scrape, re-upload, resell, or redistribute platform content without permission, or create fake accounts to abuse referral rewards.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">6. Contact</h2>
          <p>
            Questions about these terms or your account? Reach us on WhatsApp at{" "}
            <a href={SITE_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
              {SITE_CONTACT.whatsappNumber}
            </a>{" "}
            or email{" "}
            <a href={`mailto:${SITE_CONTACT.email}`} className="font-semibold text-primary hover:underline">
              {SITE_CONTACT.email}
            </a>
            .
          </p>
        </section>

        <p className="text-xs">
          Also read our{" "}
          <Link to="/privacy" className="font-semibold text-primary hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
