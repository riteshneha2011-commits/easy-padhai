import { createFileRoute, Link } from "@tanstack/react-router";
import {
  GraduationCap,
  ShieldCheck,
  Headphones,
  PlayCircle,
  FileText,
  Sparkles,
  ArrowRight,
  Youtube,
  Instagram,
  Facebook,
  MessageCircle,
  Award,
  Users,
  BookOpen,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SITE_CONTACT } from "@/components/site-footer";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Ritesh Sir & Easy Padhai — Class 9–12 Audio-First Learning" },
      {
        name: "description",
        content:
          "Meet Ritesh Sir — IIT Bombay, Engineering Physics (2004), Ex-Resonance Kota Senior Physics Faculty (2005–2007), Centre Head Resonance Bhopal (2007–2010), 22 years teaching, 20,000+ students taught, Durrani Academy Bhopal.",
      },
      { property: "og:title", content: "About Ritesh Sir & Easy Padhai" },
      {
        property: "og:description",
        content:
          "Audio-first Class 9–12 learning in simple Hinglish, guided by Ritesh Sir (IIT Bombay, Engineering Physics, 2004).",
      },
      { property: "og:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-16 space-y-12 sm:space-y-16">
      {/* 1. HERO SECTION */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <Badge
          variant="outline"
          className="rounded-full px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-primary border-primary/40"
        >
          <Sparkles className="size-3.5 mr-1.5" /> Our Mission &amp; Educator
        </Badge>
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground leading-tight">
          Making school learning clear, audio-first, and{" "}
          <span className="text-primary underline decoration-primary/30 decoration-wavy underline-offset-8">
            stress-free.
          </span>
        </h1>
        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
          Easy Padhai was built around a simple routine for Class 9–12 students: Listen, Watch, Revise, and Practice in simple Hinglish — so students spend less time staring at screens and more time actually understanding chapters.
        </p>
      </div>

      {/* 2. FOUNDER PROFILE CARD */}
      <section className="relative overflow-hidden rounded-3xl border border-border/90 bg-card p-6 sm:p-10 shadow-sm">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-8 sm:gap-10">
          {/* Educator Photo */}
          <div className="relative shrink-0 text-center">
            <div className="size-32 sm:size-40 rounded-full border-4 border-primary/40 p-1 bg-gradient-to-br from-primary to-amber-500 shadow-xl overflow-hidden mx-auto">
              <picture>
                <source srcSet="/ritesh-sir.webp" type="image/webp" />
                <img
                  src="/ritesh-sir.jpg"
                  alt="Ritesh Sir — Physics Faculty and Founder of Easy Padhai"
                  width={160}
                  height={160}
                  className="size-full object-cover object-top rounded-full bg-secondary"
                />
              </picture>
            </div>
            <span
              className="absolute bottom-1 right-1 sm:bottom-2 sm:right-2 grid size-9 place-items-center rounded-full bg-emerald-600 text-white shadow-lg ring-4 ring-card"
              title="Verified Educator Profile"
            >
              <ShieldCheck className="size-5" />
            </span>
          </div>

          {/* Educator Bio */}
          <div className="space-y-4 text-center md:text-left flex-1 min-w-0">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <GraduationCap className="size-4" /> Academic Director &amp; Founder
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Ritesh Sir
              </h2>
              <p className="text-sm sm:text-base font-semibold text-primary leading-snug">
                IIT Bombay, Engineering Physics (2004) · Ex-Resonance Kota Senior Physics Faculty · Physics Faculty, Durrani Academy, Bhopal
              </p>
            </div>

            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              With <strong>22 years of teaching experience</strong>, Ritesh Sir served as <strong>Senior Physics Faculty at Resonance Kota (2005–2007)</strong> and <strong>Centre Head at Resonance Bhopal Centre (2007–2010)</strong>. He has taught <strong>20,000+ students</strong> — including <strong>200+ selected at IITs</strong> and <strong>1,000+ at NITs</strong> — and is currently Physics Faculty at <strong>Durrani Academy, Bhopal</strong> and founder of the <em>Physics by Ritesh</em> YouTube channel (<strong>27,000+ subscribers</strong>).
            </p>

            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              At Easy Padhai, every curriculum roadmap, audio script, revision note, and test question is guided and reviewed by Ritesh Sir — making classroom-proven teaching available online for free.
            </p>

            {/* Credibility Chips */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1">
              <Badge variant="secondary" className="rounded-full text-xs font-semibold px-3 py-1 bg-secondary text-foreground gap-1.5">
                <GraduationCap className="size-3.5 text-primary" /> IIT Bombay, Engineering Physics (2004)
              </Badge>
              <Badge variant="secondary" className="rounded-full text-xs font-semibold px-3 py-1 bg-secondary text-foreground gap-1.5">
                <Building2 className="size-3.5 text-primary" /> Resonance Kota (2005–2007) &amp; Bhopal Centre Head (2007–2010)
              </Badge>
              <Badge variant="secondary" className="rounded-full text-xs font-semibold px-3 py-1 bg-secondary text-foreground gap-1.5">
                <Award className="size-3.5 text-primary" /> 22 Years Teaching Experience
              </Badge>
              <Badge variant="secondary" className="rounded-full text-xs font-semibold px-3 py-1 bg-secondary text-foreground gap-1.5">
                <Users className="size-3.5 text-primary" /> 20,000+ Students (200+ IIT, 1,000+ NIT)
              </Badge>
              <Badge variant="secondary" className="rounded-full text-xs font-semibold px-3 py-1 bg-secondary text-foreground gap-1.5">
                <BookOpen className="size-3.5 text-primary" /> Durrani Academy, Bhopal
              </Badge>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-3">
              <a
                href={SITE_CONTACT.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-red-600 hover:bg-red-700 text-white px-5 py-2 text-xs sm:text-sm font-bold shadow-sm transition-colors"
              >
                <Youtube className="size-4" />
                <span>Physics by Ritesh (27,000+)</span>
              </a>
              <a
                href={SITE_CONTACT.instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-background hover:bg-secondary text-foreground px-5 py-2 text-xs sm:text-sm font-bold shadow-xs transition-colors"
              >
                <Instagram className="size-4 text-pink-600 dark:text-pink-400" />
                <span>{SITE_CONTACT.instagramLabel}</span>
              </a>
              <a
                href={SITE_CONTACT.facebookUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-background hover:bg-secondary text-foreground px-5 py-2 text-xs sm:text-sm font-bold shadow-xs transition-colors"
              >
                <Facebook className="size-4 text-blue-600 dark:text-blue-400" />
                <span>{SITE_CONTACT.facebookLabel}</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 3. THE 4 PILLARS OF EASY PADHAI */}
      <section className="space-y-6">
        <div className="text-center space-y-2">
          <Badge variant="outline" className="text-xs font-bold uppercase tracking-wider text-primary border-primary/40">
            Our Learning Method
          </Badge>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground">
            Listen, Watch, Revise, Practice
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-xl mx-auto">
            A calm, screen-light daily routine designed for school students in simple Hinglish:
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="rounded-3xl border-border/80 p-5 bg-card space-y-3 shadow-xs">
            <div className="size-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <Headphones className="size-5" />
            </div>
            <h3 className="font-bold text-base text-foreground">1. Listen</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Listen on your commute, walk, or before bed without staring at a bright screen.
            </p>
          </Card>

          <Card className="rounded-3xl border-border/80 p-5 bg-card space-y-3 shadow-xs">
            <div className="size-10 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
              <PlayCircle className="size-5" />
            </div>
            <h3 className="font-bold text-base text-foreground">2. Watch</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Video explanations where available help visualise diagrams, derivations, and examples.
            </p>
          </Card>

          <Card className="rounded-3xl border-border/80 p-5 bg-card space-y-3 shadow-xs">
            <div className="size-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <FileText className="size-5" />
            </div>
            <h3 className="font-bold text-base text-foreground">3. Revise</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              One-screen summary notes and key points for quick revision before school tests and boards.
            </p>
          </Card>

          <Card className="rounded-3xl border-border/80 p-5 bg-card space-y-3 shadow-xs">
            <div className="size-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <Sparkles className="size-5" />
            </div>
            <h3 className="font-bold text-base text-foreground">4. Practice</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Chapter and lecture MCQs with instant explanations so gaps get fixed right away.
            </p>
          </Card>
        </div>
      </section>

      {/* 4. WHATSAPP COMMUNITY SECTION */}
      <section className="relative overflow-hidden rounded-3xl border-2 border-emerald-500/40 bg-gradient-to-br from-emerald-500/15 via-card to-teal-500/10 p-6 sm:p-10 shadow-sm">
        <div className="flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="space-y-4 text-center md:text-left flex-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 shadow-sm">
              <MessageCircle className="size-3.5" /> Official Community &amp; Direct Support
            </span>

            <div className="space-y-1">
              <h3 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Join Ritesh Sir&apos;s WhatsApp Study Circle
              </h3>
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                For Students and Parents of Class 9–12
              </p>
            </div>

            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-xl">
              Get updates on new chapter releases, exam tips, and revision notes — or message Ritesh Sir directly if you have questions.
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
              <a
                href={SITE_CONTACT.whatsappCommunityUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2.5 text-xs sm:text-sm font-bold shadow-md inline-flex items-center gap-2 transition-colors"
              >
                <MessageCircle className="size-4" /> Join WhatsApp Community
              </a>
              <a
                href={SITE_CONTACT.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-border/80 bg-background hover:bg-secondary px-5 py-2.5 text-xs sm:text-sm font-bold text-foreground inline-flex items-center gap-2 transition-colors"
              >
                Message Ritesh Sir Directly
              </a>
            </div>
          </div>

          {/* QR Code Container */}
          <div className="shrink-0 flex flex-col items-center gap-2 p-4 rounded-2xl bg-white border border-emerald-500/30 shadow-lg">
            <img
              src="/whatsapp-channel-qr.png"
              alt="Easy Padhai WhatsApp Channel QR Code"
              width={176}
              height={176}
              className="size-36 sm:size-44 object-contain rounded-xl"
            />
            <span className="text-[11px] font-extrabold text-slate-900 tracking-wide text-center">
              Scan with Phone Camera
            </span>
          </div>
        </div>
      </section>

      {/* 5. ACADEMIC TRANSPARENCY NOTICE */}
      <div className="rounded-2xl border border-border/60 bg-secondary/30 p-5 text-center space-y-2 max-w-2xl mx-auto">
        <p className="text-xs font-semibold text-foreground flex items-center justify-center gap-1.5">
          <Sparkles className="size-3.5 text-primary" /> How Our Audio Lectures Are Made
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Easy Padhai lectures use AI-synthesised narration prepared from Ritesh Sir&apos;s notes and reviewed by Ritesh Sir for quality. If you ever spot a typo or inaccuracy, please report it on WhatsApp at{" "}
          <a href={SITE_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
            {SITE_CONTACT.whatsappNumber}
          </a>
          .
        </p>
      </div>

      {/* 6. BOTTOM CTA */}
      <div className="text-center pt-4">
        <Button asChild size="lg" className="rounded-full shadow-glow font-bold px-8 h-12 text-sm sm:text-base">
          <Link to="/learn" search={{}}>
            Explore Class 9–12 Chapters <ArrowRight className="size-4 ml-2" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
