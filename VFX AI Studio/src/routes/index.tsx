import { createFileRoute } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Boxes,
  Cpu,
  Film,
  Layers,
  Play,
  Sparkles,
  Upload,
  Waves,
  Wand2,
  Zap,
  AlertTriangle,
  Clock,
  DollarSign,
} from "lucide-react";
import heroDepth from "@/assets/hero-depth.jpg";
import normalMap from "@/assets/normal-map.jpg";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <AmbientBackground />
      <Nav />
      <main className="relative z-10">
        <Hero />
        <LogosStrip />
        <ProblemStatement />
        <Workflow />
        <FeatureShowcase />
        <LiveDemo />
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}

/* ---------------- Ambient background ---------------- */
function AmbientBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute -top-1/3 left-1/2 h-[900px] w-[1200px] -translate-x-1/2 rounded-full opacity-70 blur-3xl animate-float-slow"
        style={{ background: "var(--gradient-radial)" }}
      />
      <div
        className="absolute -bottom-64 -left-40 h-[600px] w-[600px] rounded-full opacity-40 blur-3xl animate-float-slow"
        style={{ background: "radial-gradient(circle, rgba(139,92,246,0.35), transparent 60%)" }}
      />
      <div
        className="absolute -bottom-80 right-0 h-[600px] w-[600px] rounded-full opacity-40 blur-3xl animate-float-slow"
        style={{
          background: "radial-gradient(circle, rgba(79,124,255,0.4), transparent 60%)",
          animationDelay: "-4s",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
      <div className="noise absolute inset-0 opacity-[0.35] mix-blend-overlay" />
    </div>
  );
}

/* ---------------- Navigation ---------------- */
function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4">
      <nav
        className={`grid w-full max-w-6xl grid-cols-[auto_1fr_auto] items-center gap-4 rounded-2xl px-4 py-3 transition-all duration-500 ${
          scrolled ? "glass-strong shadow-soft" : "border border-transparent bg-transparent"
        }`}
      >
        <a href="#" className="flex min-w-0 items-center gap-2">
          <Logo />
          <span className="font-display text-lg font-semibold tracking-tight">VFX AI</span>
        </a>
        <ul className="hidden items-center justify-center gap-8 text-sm text-muted-foreground md:flex">
          {["Product", "How it works", "Live demo"].map((l) => (
            <li key={l}>
              <a
                href={`#${l.toLowerCase().replace(/\s+/g, "-")}`}
                className="relative transition-colors hover:text-foreground"
              >
                {l}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <BrandButton size="sm" to="/app">
            Launch app <ArrowRight className="h-4 w-4" />
          </BrandButton>
        </div>
      </nav>
    </header>
  );
}

function Logo() {
  return (
    <div className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-gradient-brand">
      <div className="absolute inset-0 opacity-40 mix-blend-overlay" style={{ background: "var(--gradient-radial)" }} />
      <Layers className="relative h-4 w-4 text-white" strokeWidth={2.5} />
    </div>
  );
}

/* ---------------- Brand button ---------------- */
function BrandButton({
  children,
  size = "md",
  variant = "primary",
  className = "",
  to,
}: {
  children: React.ReactNode;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "ghost";
  className?: string;
  to?: string;
}) {
  const sizes = {
    sm: "h-9 px-3.5 text-sm",
    md: "h-11 px-5 text-sm",
    lg: "h-14 px-7 text-base",
  }[size];
  if (variant === "ghost") {
    return (
      <button
        className={`group inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] font-medium text-foreground transition-all duration-300 hover:border-white/20 hover:bg-white/[0.06] ${sizes} ${className}`}
      >
        {children}
      </button>
    );
  }
  if (to) {
    return (
      <Link
        to={to}
        className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl font-medium text-white transition-all duration-300 hover:-translate-y-0.5 ${sizes} ${className}`}
        style={{ background: "var(--gradient-brand)", boxShadow: "0 10px 30px -10px rgba(79,124,255,0.6)" }}
      >
        <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
        <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      </Link>
    );
  }
  return (
    <button
      className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl font-medium text-white transition-all duration-300 hover:-translate-y-0.5 ${sizes} ${className}`}
      style={{ background: "var(--gradient-brand)", boxShadow: "0 10px 30px -10px rgba(79,124,255,0.6)" }}
    >
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
      <span
        className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
      />
    </button>
  );
}

/* ---------------- Hero ---------------- */
function Hero() {
  return (
    <section className="relative px-4 pb-24 pt-40 sm:pt-48">
      <div className="mx-auto max-w-6xl text-center">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground backdrop-blur-md">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-electric opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-electric" />
          </span>
          Real-time inference · v2.0 out now
        </div>

        <h1 className="font-display mx-auto max-w-4xl text-5xl font-semibold leading-[1.02] tracking-tight sm:text-7xl md:text-[88px]">
          AI depth & normal maps <br className="hidden sm:block" />
          <span className="text-gradient">from any video.</span>
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-base text-muted-foreground sm:text-lg">
          Drop in footage and get production-ready depth passes, normal maps and 3D geometry —
          rendered live in your browser. No plugins. No render farm.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <BrandButton size="lg" to="/app">
            Start generating <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </BrandButton>
          <BrandButton size="lg" variant="ghost">
            <Play className="h-4 w-4" /> Watch reel
          </BrandButton>
        </div>

        <p className="mt-5 text-xs text-muted-foreground">
          Free 100 seconds of video · No credit card required
        </p>
      </div>

      <HeroPreview />
    </section>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto mt-20 max-w-6xl px-2">
      <div
        aria-hidden
        className="absolute -inset-x-10 -top-10 -bottom-10 rounded-[3rem] opacity-70 blur-3xl"
        style={{ background: "var(--gradient-radial)" }}
      />
      <div className="glass-strong relative overflow-hidden rounded-3xl p-2 shadow-[0_60px_120px_-40px_rgba(79,124,255,0.5)]">
        <div className="grid grid-cols-1 gap-2 overflow-hidden rounded-2xl bg-black/60 md:grid-cols-2">
          <div className="relative aspect-[16/10] overflow-hidden">
            <div className="absolute left-3 top-3 z-10 rounded-full bg-black/50 px-2.5 py-1 text-[10px] font-medium tracking-widest text-white/90 backdrop-blur">
              SOURCE
            </div>
            <img
              src={heroDepth}
              alt="Source footage"
              width={1920}
              height={1280}
              className="h-full w-full object-cover"
              style={{ filter: "hue-rotate(200deg) saturate(0.6) brightness(0.6)" }}
            />
          </div>
          <div className="relative aspect-[16/10] overflow-hidden">
            <div className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-gradient-brand px-2.5 py-1 text-[10px] font-medium tracking-widest text-white">
              <Sparkles className="h-3 w-3" /> DEPTH
            </div>
            <img
              src={heroDepth}
              alt="AI generated depth map"
              width={1920}
              height={1280}
              className="h-full w-full object-cover"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Processing · 00:12 / 00:24
          </div>
          <div className="hidden items-center gap-4 sm:flex">
            <span>4K · 60 fps</span>
            <span>Model: Depth-Pro v2</span>
            <span className="text-gradient font-medium">Live</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Logos strip ---------------- */
function LogosStrip() {
  const logos = ["Runway", "Blender", "Unreal", "Nuke", "DaVinci", "After Effects", "Cinema 4D", "Houdini"];
  return (
    <section className="relative px-4 py-16">
      <p className="mb-8 text-center text-xs uppercase tracking-[0.2em] text-muted-foreground">
        Trusted by artists shipping to
      </p>
      <div className="relative mx-auto max-w-6xl overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_15%,black_85%,transparent)]">
        <div className="flex w-max animate-marquee gap-16 py-2">
          {[...logos, ...logos].map((name, i) => (
            <span
              key={i}
              className="font-display shrink-0 text-2xl font-medium text-muted-foreground/60 transition-colors hover:text-foreground"
            >
              {name}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Feature Showcase ---------------- */
function FeatureShowcase() {
  return (
    <section id="product" className="relative px-4 py-28">
      <SectionHeader
        eyebrow="Product"
        title={
          <>
            One drop. <span className="text-gradient">Every pass you need.</span>
          </>
        }
        sub="Depth, normal, matte, geometry — generated in the browser with the fidelity of a full VFX pipeline."
      />

      <div className="mx-auto mt-16 grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-6">
        <BigFeatureCard
          className="lg:col-span-4"
          icon={<Waves className="h-4 w-4" />}
          tag="Depth Maps"
          title="Cinematic depth, one click away."
          copy="Monocular depth estimation trained on 40M+ frames. Preserves parallax, hair and fine geometry."
          media={
            <img
              src={heroDepth}
              alt="Depth pass preview"
              width={1920}
              height={1280}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          }
        />
        <BigFeatureCard
          className="lg:col-span-2"
          icon={<Boxes className="h-4 w-4" />}
          tag="Normal Maps"
          title="Surface detail, per pixel."
          copy="Tangent-space normals ready for relighting in Unreal, Blender or Nuke."
          media={
            <img
              src={normalMap}
              alt="Normal map preview"
              width={1280}
              height={1280}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          }
        />
        <BigFeatureCard
          className="lg:col-span-2"
          icon={<Cpu className="h-4 w-4" />}
          tag="Edge Inference"
          title="Runs in your browser."
          copy="WebGPU-accelerated. Footage never leaves your machine."
          media={<GridPattern />}
        />
        <BigFeatureCard
          className="lg:col-span-4"
          icon={<Zap className="h-4 w-4" />}
          tag="Realtime"
          title="See the result while it renders."
          copy="Streaming inference at up to 60 fps. Scrub, tweak, re-render — no waiting."
          media={<WaveformViz />}
        />
      </div>
    </section>
  );
}

function BigFeatureCard({
  icon,
  tag,
  title,
  copy,
  media,
  className = "",
}: {
  icon: React.ReactNode;
  tag: string;
  title: string;
  copy: string;
  media: React.ReactNode;
  className?: string;
}) {
  return (
    <article
      className={`glass group relative flex flex-col overflow-hidden rounded-3xl transition-all duration-500 hover:-translate-y-1 hover:border-white/20 ${className}`}
    >
      <div className="relative h-52 overflow-hidden sm:h-64">
        <div className="absolute inset-0 transition-transform duration-1000 group-hover:scale-105">
          {media}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
      </div>
      <div className="p-6">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-muted-foreground">
          {icon}
          {tag}
        </div>
        <h3 className="font-display text-2xl font-semibold tracking-tight">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{copy}</p>
      </div>
    </article>
  );
}

function GridPattern() {
  return (
    <div className="relative h-full w-full bg-[radial-gradient(circle_at_50%_40%,rgba(79,124,255,0.35),transparent_60%)]">
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.15) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.15) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          maskImage: "radial-gradient(ellipse at center, black, transparent 70%)",
        }}
      />
      <div className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-gradient-brand animate-pulse-ring">
        <Cpu className="h-7 w-7 text-white" />
      </div>
    </div>
  );
}

function WaveformViz() {
  const bars = Array.from({ length: 48 });
  return (
    <div className="relative flex h-full w-full items-center justify-center gap-1 px-6 py-8">
      {bars.map((_, i) => (
        <span
          key={i}
          className="w-1.5 rounded-full bg-gradient-brand"
          style={{
            height: `${20 + Math.abs(Math.sin(i * 0.4)) * 80}%`,
            opacity: 0.35 + (i % 7) * 0.09,
          }}
        />
      ))}
    </div>
  );
}

/* ---------------- Workflow ---------------- */
function Workflow() {
  const steps = [
    {
      icon: <Upload className="h-5 w-5" />,
      title: "Upload footage",
      body: "Drag any video up to 4K. MP4, MOV, WebM — all handled on-device.",
    },
    {
      icon: <Wand2 className="h-5 w-5" />,
      title: "Choose a pass",
      body: "Depth, normal, matte or all three. Pick a model preset or fine-tune yourself.",
    },
    {
      icon: <Film className="h-5 w-5" />,
      title: "Export anywhere",
      body: "16-bit EXR, PNG sequences or MP4. Drop straight into Nuke, Blender or Unreal.",
    },
  ];
  return (
    <section id="how-it-works" className="relative px-4 py-28">
      <SectionHeader
        eyebrow="How it works"
        title={
          <>
            Three steps. <span className="text-gradient">Zero friction.</span>
          </>
        }
        sub="Designed to feel invisible. The interface stays out of the way so the craft comes forward."
      />
      <div className="mx-auto mt-16 grid max-w-6xl gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <div
            key={s.title}
            className="glass group relative overflow-hidden rounded-3xl p-8 transition-all duration-500 hover:-translate-y-1 hover:border-white/20"
          >
            <div className="mb-6 flex items-center justify-between">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-brand text-white">
                {s.icon}
              </div>
              <span className="font-display text-5xl font-semibold text-white/[0.06]">
                0{i + 1}
              </span>
            </div>
            <h3 className="font-display text-xl font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
            <div className="pointer-events-none absolute -bottom-24 -right-24 h-48 w-48 rounded-full bg-gradient-brand opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-20" />
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------- Problem Statement ---------------- */
function ProblemStatement() {
  const pains = [
    {
      icon: <Clock className="h-5 w-5" />,
      title: "Hours of manual rotoscoping",
      body: "Frame-by-frame depth work eats entire days. Deadlines slip and creative energy drains.",
    },
    {
      icon: <DollarSign className="h-5 w-5" />,
      title: "Render farms cost a fortune",
      body: "Traditional depth extraction pipelines demand GPUs, licenses and infrastructure most teams can't justify.",
    },
    {
      icon: <AlertTriangle className="h-5 w-5" />,
      title: "Plugins never quite fit",
      body: "Every host app speaks its own language. Chaining Nuke, Blender and After Effects for one shot is a full-time job.",
    },
  ];
  return (
    <section className="relative px-4 py-28">
      <SectionHeader
        eyebrow="The problem"
        title={
          <>
            VFX depth work is <span className="text-gradient">stuck in 2010.</span>
          </>
        }
        sub="Artists deserve tools that match the ambition of their shots — not pipelines that punish it."
      />
      <div className="mx-auto mt-16 grid max-w-6xl gap-4 md:grid-cols-3">
        {pains.map((p) => (
          <div
            key={p.title}
            className="glass group relative overflow-hidden rounded-3xl p-8 transition-all duration-500 hover:-translate-y-1 hover:border-white/20"
          >
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-foreground/80">
              {p.icon}
            </div>
            <h3 className="font-display text-xl font-semibold tracking-tight">{p.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------- Live Demo ---------------- */
function LiveDemo() {
  const [pos, setPos] = useState(52);
  return (
    <section className="relative px-4 py-28">
      <SectionHeader
        eyebrow="Live demo"
        title={
          <>
            Drag to reveal the <span className="text-gradient">AI depth pass.</span>
          </>
        }
        sub="Move the handle to compare source footage with the depth map, generated in real time by VFX AI."
      />
      <div className="mx-auto mt-14 max-w-6xl">
        <div className="glass-strong relative overflow-hidden rounded-3xl p-2 shadow-[0_60px_120px_-40px_rgba(79,124,255,0.4)]">
          <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-black/60 select-none">
            <img
              src={heroDepth}
              alt="AI depth map"
              width={1920}
              height={1080}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-y-0 left-0 overflow-hidden"
              style={{ width: `${pos}%` }}
            >
              <div className="relative h-full w-full">
                <img
                  src={heroDepth}
                  alt="Source footage"
                  width={1920}
                  height={1080}
                  loading="lazy"
                  className="absolute inset-0 h-full object-cover"
                  style={{
                    filter: "hue-rotate(200deg) saturate(0.5) brightness(0.55)",
                    width: `${(100 / Math.max(pos, 1)) * 100}%`,
                    maxWidth: "none",
                  }}
                />
              </div>
            </div>
            <div className="pointer-events-none absolute inset-0 flex justify-between p-4 text-[10px] font-medium tracking-widest text-white/90">
              <span className="rounded-full bg-black/50 px-2.5 py-1 backdrop-blur">SOURCE</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-brand px-2.5 py-1">
                <Sparkles className="h-3 w-3" /> DEPTH
              </span>
            </div>
            <div
              className="pointer-events-none absolute inset-y-0 w-[2px] bg-white/80 shadow-[0_0_20px_rgba(79,124,255,0.8)]"
              style={{ left: `${pos}%` }}
            >
              <div className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-brand text-white shadow-[0_10px_30px_rgba(79,124,255,0.5)]">
                <ArrowRight className="h-4 w-4" />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={pos}
              onChange={(e) => setPos(Number(e.target.value))}
              aria-label="Reveal position"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Live inference · WebGPU
            </div>
            <div className="hidden items-center gap-4 sm:flex">
              <span>Depth-Pro v2</span>
              <span className="text-gradient font-medium">32 fps</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- CTA banner ---------------- */
function CtaBanner() {
  return (
    <section className="relative px-4 pb-28 pt-8">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] p-10 sm:p-16">
        <div className="absolute inset-0 bg-gradient-brand opacity-90" />
        <div className="absolute inset-0 mix-blend-overlay" style={{ background: "var(--gradient-radial)" }} />
        <div className="noise absolute inset-0 opacity-30 mix-blend-overlay" />
        <div className="relative grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <h2 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
              The pipeline of tomorrow, <br /> in a browser tab today.
            </h2>
            <p className="mt-3 max-w-lg text-sm text-white/80">
              Join thousands of creators generating cinematic depth and normal passes with VFX AI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="h-12 rounded-xl bg-black/90 px-6 text-sm font-medium text-white transition-transform hover:-translate-y-0.5">
              Launch app
            </button>
            <button className="h-12 rounded-xl border border-white/30 bg-white/10 px-6 text-sm font-medium text-white backdrop-blur transition-transform hover:-translate-y-0.5">
              Book a demo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Footer ---------------- */
function Footer() {
  return (
    <footer className="relative z-10 border-t border-white/5 px-4 py-12">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 sm:grid-cols-4">
        <div className="col-span-2 sm:col-span-1">
          <div className="flex items-center gap-2">
            <Logo />
            <span className="font-display text-lg font-semibold">VFX AI</span>
          </div>
          <p className="mt-3 max-w-xs text-xs text-muted-foreground">
            Cinematic AI passes, in the browser.
          </p>
        </div>
        {[
          { h: "Product", l: ["Depth", "Normal", "Matte", "Changelog"] },
          { h: "Company", l: ["About", "Careers", "Blog", "Press"] },
          { h: "Resources", l: ["Docs", "API", "Community", "Support"] },
        ].map((c) => (
          <div key={c.h}>
            <div className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
              {c.h}
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {c.l.map((i) => (
                <li key={i}>
                  <a href="#" className="text-foreground/80 transition-colors hover:text-foreground">
                    {i}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto mt-10 flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-6 text-xs text-muted-foreground">
        <span>© {new Date().getFullYear()} VFX AI. All rights reserved.</span>
        <span>Crafted for artists.</span>
      </div>
    </footer>
  );
}

/* ---------------- Section header ---------------- */
function SectionHeader({
  eyebrow,
  title,
  sub,
}: {
  eyebrow: string;
  title: React.ReactNode;
  sub: string;
}) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] uppercase tracking-widest text-muted-foreground">
        {eyebrow}
      </div>
      <h2 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
        {title}
      </h2>
      <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">{sub}</p>
    </div>
  );
}
