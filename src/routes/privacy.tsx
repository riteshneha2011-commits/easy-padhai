import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SITE_CONTACT } from "@/components/site-footer";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Easy Padhai" },
      {
        name: "description",
        content:
          "How Easy Padhai collects, uses, and protects student and parent data, including Google/email sign-in and learning progress.",
      },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14 space-y-8">
      <div className="space-y-3 border-b border-border/60 pb-6">
        <Badge variant="outline" className="rounded-full text-xs font-semibold text-primary border-primary/40">
          <ShieldCheck className="size-3.5 mr-1.5" /> Student &amp; Parent Privacy
        </Badge>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          Privacy Policy
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Last updated: December 2026
        </p>
      </div>

      <div className="space-y-6 text-sm text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">1. Who we are</h2>
          <p>
            Easy Padhai ({`ep.studytube.co.in`}) is an audio-first educational website for Class 9–12 school students, guided by Ritesh Sir in Bhopal, India. Online learning is free for students with no card required; Study Coins are free reward points used only for offline downloads (10 coins per lecture), and referrals award +50 Study Coins to both sides after the friend&apos;s first lesson.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">2. Information we collect</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-foreground">Account details:</strong> When you sign up with Google or email, we store your name, email address, selected class, and (only if you choose to add it during onboarding) phone number.
            </li>
            <li>
              <strong className="text-foreground">Learning progress:</strong> Completed lessons, quiz scores, mistake-box review items, bookmarks, daily study streaks, XP, and Study Coins balance/history.
            </li>
            <li>
              <strong className="text-foreground">Offline storage on your device:</strong> Downloaded audio lectures and resume timestamps are stored locally in your browser/device storage so you can study offline.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">3. How we use your information</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>To save your progress, resume lectures where you left off, and show chapter completion and quiz explanations.</li>
            <li>To award Study Coins and streaks, and process referrals when you share your invite link.</li>
            <li>To respond to student or parent questions sent over WhatsApp or email.</li>
            <li>We use Google Analytics to understand anonymous usage (pages visited, lessons played) to improve Easy Padhai; we do <strong className="text-foreground">not</strong> sell data or use it for advertising.</li>
            <li>We do <strong className="text-foreground">not</strong> sell student data or run third-party behavioural advertising on Easy Padhai.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">4. For students under 18 &amp; parents</h2>
          <p>
            Easy Padhai is designed for school students and may be used by minors under parent or guardian supervision. Parents may ask us to review, update, or delete their child&apos;s account and learning data at any time by contacting us below. We encourage students under 18 to create accounts and share contact details only with a parent&apos;s permission.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">5. AI-assisted content disclosure</h2>
          <p>
            Audio narration and certain study summaries on Easy Padhai are prepared using AI synthesis from Ritesh Sir&apos;s notes and reviewed by Ritesh Sir. We do not use student accounts or quiz answers to train public AI models.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-foreground">6. Data storage &amp; deletion</h2>
          <p>
            Account and progress data are stored securely using managed cloud services (Supabase and Cloudflare R2 for media hosting). To request account or data deletion, message us on WhatsApp or email us from the account you want removed.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-border/70 bg-card p-5">
          <h2 className="font-display text-base font-bold text-foreground">7. Contact us</h2>
          <p>
            WhatsApp:{" "}
            <a href={SITE_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
              {SITE_CONTACT.whatsappNumber}
            </a>
            <br />
            Email:{" "}
            <a href={`mailto:${SITE_CONTACT.email}`} className="font-semibold text-primary hover:underline">
              {SITE_CONTACT.email}
            </a>
          </p>
        </section>

        <p className="text-xs">
          Also read our{" "}
          <Link to="/terms" className="font-semibold text-primary hover:underline">
            Terms of Use
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
