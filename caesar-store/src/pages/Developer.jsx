import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import GlassPanel from '../components/GlassPanel.jsx';
import { waLink } from '../config/contact.js';

const FALLBACK = {
  developer: {
    name: 'Raa',
    role: 'Developer Utama',
    bio: 'the strongest never came with a joy',
    avatar_url: 'https://files.catbox.moe/lq81sg.jpg',
    banner_url: 'https://files.catbox.moe/nuye8z.jpg',
    tech_stack: [],
  },
  social: { whatsapp: '6282230304458', instagram: '', x: '', github: '' },
};

export default function Developer() {
  const [data, setData] = useState(FALLBACK);
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '20%']);

  useEffect(() => {
    let alive = true;
    supabase
      .from('site_settings')
      .select('key,value')
      .in('key', ['developer', 'social'])
      .then(({ data: rows }) => {
        if (!alive || !rows) return;
        const next = { ...FALLBACK };
        rows.forEach((r) => { next[r.key] = { ...next[r.key], ...r.value }; });
        setData(next);
      });
    return () => { alive = false; };
  }, []);

  const dev = data.developer;
  const social = data.social;
  const links = [
    social.instagram && { label: 'Instagram', href: social.instagram },
    social.x && { label: 'X', href: social.x },
    social.github && { label: 'GitHub', href: social.github },
  ].filter(Boolean);

  return (
    <>
      <div ref={ref} className="dev-banner">
        <motion.div style={{ y, height: '100%' }}>
          <img src={dev.banner_url} alt="Banner developer Raa" />
        </motion.div>
        <div className="hero-overlay" style={{ background: 'var(--hero-overlay)' }} />
        <span className="vertical" style={{ position: 'absolute', left: 16, bottom: 24 }} aria-hidden="true">Caêsâr — Developer</span>
      </div>

      <section className="container" style={{ padding: '56px 0', display: 'grid', gap: 48 }}>
        <p className="dev-bio" aria-label={`Bio: ${dev.bio}`}>{dev.bio}</p>

        <GlassPanel as="div" className="dev-card" style={{ overflow: 'hidden', display: 'grid', maxWidth: 560 }}>
          <div className="dev-card-banner">
            <img src={dev.banner_url} alt="" loading="lazy" />
          </div>
          <div style={{ padding: 24, display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
              <img
                src={dev.avatar_url}
                alt={`Foto profil ${dev.name}`}
                loading="lazy"
                style={{ width: 84, height: 84, objectFit: 'cover', filter: 'grayscale(1) contrast(1.2)', borderRadius: 12 }}
              />
              <div>
                <p className="display" style={{ fontSize: 30, margin: 0 }}>{dev.name}</p>
                <p className="meta accent" style={{ margin: '4px 0 0' }}>{dev.role}</p>
              </div>
            </div>
            {dev.tech_stack?.length > 0 && (
              <div>{dev.tech_stack.map((t) => <span key={t} className="tag">{t}</span>)}</div>
            )}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <a href={waLink('Halo Raa, saya ingin bertanya.')} rel="noopener noreferrer">WhatsApp</a>
              {links.map((l) => (
                <a key={l.label} href={l.href} rel="noopener noreferrer" target="_blank">{l.label}</a>
              ))}
            </div>
          </div>
        </GlassPanel>
      </section>
    </>
  );
}
