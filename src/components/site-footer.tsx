import { Link, useNavigate } from "@tanstack/react-router";
import { Mail, MessageCircle, Youtube, Instagram, Facebook, BookOpen, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

export const SITE_CONTACT = {
  whatsappNumber: "+91 70005 88028",
  whatsappUrl:
    "https://wa.me/917000588028?text=Hi%20Ritesh%20Sir,%20I%20have%20a%20question%20about%20Easy%20Padhai",
  whatsappCommunityUrl: "https://chat.whatsapp.com/EoYLQlgFRTnAQila8ajGE7",
  email: "ritesh.bhopal@gmail.com",
  youtubeUrl: "https://www.youtube.com/@PhysicsbyRitesh",
  youtubeLabel: "Physics by Ritesh (27,000+ subscribers)",
  instagramUrl: "https://www.instagram.com/physicsbyriteshsir",
  instagramLabel: "@physicsbyriteshsir",
  facebookUrl: "https://www.facebook.com/riteshagarwalclassesbhopal?locale=en_US",
  facebookLabel: "Physics by Ritesh Sir",
} as const;

export function SiteFooter() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    void navigate({ to: "/" });
  };

  return (
    <footer className="border-t border-border/70 bg-card/60 pt-10 pb-24 md:pb-10">
      <div className="mx-auto w-full max-w-6xl px-4 space-y-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2 font-display text-lg font-bold text-foreground">
              <span className="grid size-8 place-items-center rounded-xl bg-primary/15 text-primary">
                <BookOpen className="size-4" />
              </span>
              <span>Easy Padhai</span>
            </Link>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
              Audio-first learning for Class 9–12 students in simple Hinglish: Listen, Watch, Revise, and Practice. Guided by Ritesh Sir (IIT Bombay, Engineering Physics, 2004).
            </p>
          </div>

          {/* Explore */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Explore</h3>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <Link to="/learn" search={{}} className="hover:text-primary transition-colors">
                  Curriculum (Class 9–12)
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-primary transition-colors">
                  About Ritesh Sir
                </Link>
              </li>
              <li>
                <Link to="/wallet" className="hover:text-primary transition-colors">
                  Free Access &amp; Study Coins
                </Link>
              </li>
              {user ? (
                <>
                  <li>
                    <Link to="/dashboard" className="hover:text-primary transition-colors">
                      My Progress
                    </Link>
                  </li>
                  <li>
                    <Link to="/revision" className="hover:text-primary transition-colors">
                      Revision Center
                    </Link>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex items-center gap-1.5 hover:text-destructive transition-colors"
                    >
                      <LogOut className="size-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </li>
                </>
              ) : (
                <li>
                  <Link to="/auth" className="hover:text-primary transition-colors">
                    Sign In / Create Account
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Contact & Community */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Contact &amp; Channels</h3>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <a
                  href={SITE_CONTACT.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                >
                  <MessageCircle className="size-3.5 shrink-0" />
                  <span>WhatsApp: {SITE_CONTACT.whatsappNumber}</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${SITE_CONTACT.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-primary transition-colors"
                >
                  <Mail className="size-3.5 shrink-0" />
                  <span>{SITE_CONTACT.email}</span>
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONTACT.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <Youtube className="size-3.5 shrink-0" />
                  <span>YouTube: Physics by Ritesh</span>
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONTACT.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-pink-600 dark:hover:text-pink-400 transition-colors"
                >
                  <Instagram className="size-3.5 shrink-0" />
                  <span>Instagram: {SITE_CONTACT.instagramLabel}</span>
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONTACT.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <Facebook className="size-3.5 shrink-0" />
                  <span>Facebook: {SITE_CONTACT.facebookLabel}</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Legal */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Policies</h3>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <Link to="/privacy" className="hover:text-primary transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-primary transition-colors">
                  Terms of Use
                </Link>
              </li>
            </ul>
            <p className="text-[11px] text-muted-foreground/80 leading-snug pt-1">
              Audio lessons include AI-synthesised narration based on Ritesh Sir&apos;s notes and reviewed by Ritesh Sir.
            </p>
          </div>
        </div>

        <div className="border-t border-border/60 pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <p>{`© ${new Date().getFullYear()} Easy Padhai · Guided by Ritesh Sir, Bhopal.`}</p>
          <p>Audio-first learning for Class 9–12 in simple Hinglish.</p>
        </div>
      </div>
    </footer>
  );
}
