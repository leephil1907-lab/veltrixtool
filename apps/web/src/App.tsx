import { Link, Route, Routes, useNavigate } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import type { FormEvent } from "react";
import AdminPanel from "./AdminPanel";
import { RegisterPage, AdminSetupPage } from "./AuthPages";
import { ArrowUpRight, Command, Compass, Package, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
const OrbitalScene = lazy(() => import("./components/OrbitalScene"));

const categories = [
  { name: "Creative tools", count: "Explore collection", icon: Sparkles },
  { name: "Developer stack", count: "Built for makers", icon: Command },
  { name: "Business systems", count: "Work with clarity", icon: Compass },
];


function Home() {
  return (
    <main>
      <header className="nav-shell">
        <Link className="brand" to="/" aria-label="Veltrix home">
          <span className="brand-mark"><span /></span>
          <span>veltrix<span className="brand-period">.</span></span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <a href="#discover">Discover</a>
          <a href="#collections">Collections</a>
          <a href="#about">About</a>
        </nav>
        <div className="nav-actions">
          <Link className="nav-login" to="/login">Sign in</Link>
          <Link className="nav-cta" to="/catalogue">Explore marketplace <ArrowUpRight size={15} /></Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <motion.div className="eyebrow" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }}>
            <span className="eyebrow-dot" /> THE DIGITAL GOODS EDITION <span className="eyebrow-line" />
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, delay: .08 }}>
            Find your next<br /><span>unfair advantage.</span>
          </motion.h1>
          <motion.p className="hero-description" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7, delay: .2 }}>
            A considered collection of digital tools, software and resources for people building what comes next.
          </motion.p>
          <motion.div className="hero-actions" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7, delay: .3 }}>
            <Link className="button-primary" to="/catalogue">Explore the marketplace <ArrowUpRight size={16} /></Link>
            <a className="button-quiet" href="#collections"><span className="play-mark">↘</span> Browse collections</a>
          </motion.div>
          <div className="hero-proof">
            <div className="proof-avatars"><i>V</i><i>✳</i><i>⌘</i></div>
            <span>Curated for the curious.<b> Built for the ambitious.</b></span>
          </div>
        </div>
        <div className="hero-visual">
          <Suspense fallback={<div className="scene-fallback" aria-label="Loading 3D scene" />}><OrbitalScene /></Suspense>
          <div className="floating-note note-top"><span className="note-icon">✳</span><span>TOOLS FOR<br /><b>WHAT'S NEXT</b></span></div>
          <div className="floating-note note-bottom"><span className="signal-bars"><i /><i /><i /><i /></span><span>DESIGNED TO<br /><b>MOVE YOU FORWARD</b></span></div>
        </div>
        <div className="hero-index"><span>01</span><i /> 03</div>
      </section>

      <section className="ticker" aria-label="Platform principles">
        <div className="ticker-track"><span>TOOLS WITH PURPOSE</span><b>✳</b><span>BUILT FOR MOMENTUM</span><b>✳</b><span>LESS FRICTION, MORE FLOW</span><b>✳</b><span>TOOLS WITH PURPOSE</span><b>✳</b><span>BUILT FOR MOMENTUM</span><b>✳</b></div>
      </section>

      <section className="discover section-wrap" id="discover">
        <div className="section-kicker">01 / THE VELTRIX POINT OF VIEW</div>
        <div className="discover-heading">
          <h2>Good tools change<br />the way you <em>work.</em></h2>
          <p>Less hunting. Better choices. Everything here has a reason to be here — so you can spend more time making things happen.</p>
        </div>
        <div className="category-grid" id="collections">
          {categories.map((item, index) => {
            const Icon = item.icon;
            return <Link to="/catalogue" className="category-card" key={item.name}>
              <div className="category-top"><span>0{index + 1}</span><Icon size={19} strokeWidth={1.5} /></div>
              <h3>{item.name}</h3><p>{item.count}</p>
              <span className="category-arrow"><ArrowUpRight size={17} /></span>
            </Link>;
          })}
        </div>
      </section>

      <section className="manifesto" id="about">
        <div className="manifesto-mark">V<span>.</span></div>
        <div><div className="section-kicker">02 / A BETTER KIND OF MARKETPLACE</div><h2>Not more noise.<br /><em>More signal.</em></h2></div>
        <p>We believe the right digital product should feel less like another tab and more like a turning point. Veltrix is being built around that idea.</p>
      </section>

      <footer className="footer">
        <Link className="brand" to="/"><span className="brand-mark"><span /></span><span>veltrix<span className="brand-period">.</span></span></Link>
        <span>Digital, in its finest form.</span>
        <span>© {new Date().getFullYear()} VELTRIX</span>
      </footer>
    </main>
  );
}

function PortalPage({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="portal-page"><header className="nav-shell"><Link className="brand" to="/"><span className="brand-mark"><span /></span><span>veltrix<span className="brand-period">.</span></span></Link><Link className="nav-login" to="/">Back to storefront</Link></header><section className="portal-card"><div className="portal-symbol"><Package /></div><div className="section-kicker">VELTRIX / YOUR SPACE</div><h1>{title}</h1><p>{subtitle}</p><Link to="/catalogue" className="button-primary">Explore marketplace <ArrowUpRight size={16} /></Link><div className="portal-foot"><ShieldCheck size={14} /> Customer access is powered by Veltrix account security.</div></section></div>;
}

function Catalogue() {
  return <div className="portal-page"><header className="nav-shell"><Link className="brand" to="/"><span className="brand-mark"><span /></span><span>veltrix<span className="brand-period">.</span></span></Link><Link className="nav-login" to="/">Home</Link></header><section className="catalogue-intro"><div className="section-kicker">THE VELTRIX CATALOGUE</div><h1>Tools for the<br /><em>next move.</em></h1><p>Live catalogue entries appear here once approved products are published. Checkout and secure delivery are being connected.</p><div className="catalogue-empty"><ShoppingBag size={22} /><span>Catalogue infrastructure is being prepared</span></div></section></div>;
}


function LoginPage() {
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false); const navigate=useNavigate();
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const response=await fetch("/api/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});const data=await response.json();if(!response.ok)throw new Error(data.error??"Sign in failed.");navigate(data.user.role==="admin"?"/admin":"/account");}catch(err){setError(err instanceof Error?err.message:"Unable to sign in.");}finally{setBusy(false);}}
  return <div className="portal-page"><header className="nav-shell"><Link className="brand" to="/"><span className="brand-mark"><span /></span><span>veltrix<span className="brand-period">.</span></span></Link><Link className="nav-login" to="/">Back to storefront</Link></header><form className="portal-card login-form" onSubmit={submit}><div className="portal-symbol"><ShieldCheck /></div><div className="section-kicker">VELTRIX / SECURE ACCESS</div><h1>Welcome back.</h1><p>Sign in to your customer account or administrator workspace.</p>{error&&<div className="admin-alert error">{error}</div>}<label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="button-primary" disabled={busy}>{busy?"Signing in…":"Sign in securely"} <ArrowUpRight size={16}/></button><div className="portal-foot"><ShieldCheck size={14}/> Protected by secure, server-managed sessions.</div><div className="auth-links"><Link to="/register">Create a customer account</Link><Link to="/admin/setup">Owner setup</Link></div></form></div>;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/admin/setup" element={<AdminSetupPage />} />
    <Route path="/admin/*" element={<AdminPanel />} />
    <Route path="/catalogue/*" element={<Catalogue />} />
    <Route path="*" element={<PortalPage title="Coming into focus." subtitle="This part of Veltrix is being built as a connected application, not a static mock-up." />} />
  </Routes>;
}
