import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import GlassPanel from '../components/GlassPanel.jsx';
import { BadgeList } from '../components/Badge.jsx';
import { developerBanner, mediaUrl, onImageError } from '../lib/media.js';
import { normalizeBadges } from '../lib/badges.js';
import { WHATSAPP_NUMBER } from '../config/contact.js';

const FALLBACK = {
  developer: {
    name: 'Raa',
    role: 'Developer & Owner',
    bio: 'the strongest never came with a joy',
    avatar_url: '/developer-pfp.jpg',
    // Banner awal (Catbox). Bisa diganti lewat site_settings atau
    // VITE_DEVELOPER_BANNER_URL tanpa mengubah kode.
    banner_url: 'https://files.catbox.moe/nuye8z.jpg',
    tech_stack: ['React', 'Vite', 'Tailwind CSS', 'Supabase', 'Vercel'],
    badges: [
      { id: 'developer', label: 'Developer', tone: 'accent' },
      { id: 'owner', label: 'Owner', tone: 'gold' },
    ],
  },
  social: { whatsapp: WHATSAPP_NUMBER, instagram: '', x: '', github: '' },
};

const STACK_META = {
  React: { icon: '/tech/react.svg', fallback: '/tech/fallback.svg' },
  Vite: { icon: '/tech/vite.svg', fallback: '/tech/fallback.svg' },
  'Tailwind CSS': { icon: '/tech/tailwind.svg', fallback: '/tech/fallback.svg' },
  Supabase: { icon: '/tech/supabase.svg', fallback: '/tech/fallback.svg' },
  Vercel: { icon: '/tech/vercel.svg', fallback: '/tech/fallback.svg' },
};

function mergeSetting(base, value) {
  if (!value || typeof value !== 'object') return base;
  const next = { ...base };
  Object.entries(value).forEach(([key, raw]) => {
    if (raw === undefined || raw === null || raw === '') return;
    next[key] = raw;
  });
  return next;
}

export default function Developer() {
  const [data, setData] = useState(FALLBACK);
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '20%']);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('site_settings').select('key,value').in('key', ['developer', 'social']),
      supabase.rpc('developer_profile'),
    ]).then(([settings, profile]) => {
      if (!alive) return;
      const next = { ...FALLBACK };
      (settings.data || []).forEach((row) => {
        if (row?.key) next[row.key] = mergeSetting(next[row.key], row.value);
      });
      const owner = profile.data && typeof profile.data === 'object' ? profile.data : null;
      if (owner) {
        next.developer = {
          ...next.developer,
          name: owner.display_name || next.developer.name,
          avatar_url: owner.avatar_url || next.developer.avatar_url,
          banner_url: owner.banner_url || '',
          badges: normalizeBadges(owner.badges),
        };
      }
      setData(next);
    });
    return () => { alive = false; };
  }, []);

  const dev = data.developer;
  const social = data.social;
  const banner = developerBanner(dev.banner_url, FALLBACK.developer.banner_url);
  const avatar = mediaUrl(dev.avatar_url, FALLBACK.developer.avatar_url);
  const badges = normalizeBadges(dev.badges?.length ? dev.badges : FALLBACK.developer.badges);
  const stack = Array.isArray(dev.tech_stack) && dev.tech_stack.length ? dev.tech_stack : FALLBACK.developer.tech_stack;
  const contactNumber = social.whatsapp || WHATSAPP_NUMBER;
  const waHref = `https://wa.me/${String(contactNumber).replace(/\D/g, '')}?text=${encodeURIComponent(`Halo ${dev.name || 'Raa'}, saya ingin bertanya.`)}`;
  const links = [
    social.instagram && { label: 'Instagram', href: social.instagram },
    social.x && { label: 'X', href: social.x },
    social.github && { label: 'GitHub', href: social.github },
  ].filter(Boolean);

  return (
    <>
      <div ref={ref} className="dev-banner">
        <motion.div style={{ y, height: '100%' }}>
          <img src={banner} alt={`Banner ${dev.name || 'developer'} Caêsâr`} referrerPolicy="no-referrer" onError={onImageError(FALLBACK.developer.banner_url)} />
        </motion.div>
        <div className="hero-overlay" style={{ background: 'var(--hero-overlay)' }} />
        <span className="vertical" style={{ position: 'absolute', left: 16, bottom: 24 }} aria-hidden="true">Caêsâr — Developer</span>
      </div>

      <section className="container" style={{ padding: '56px 0', display: 'grid', gap: 48 }}>
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <p className="meta" style={{ margin: 0 }}>Profil developer</p>
            <BadgeList badges={badges} />
          </div>
          <p className="dev-bio" aria-label={`Bio: ${dev.bio || ''}`}>{dev.bio || FALLBACK.developer.bio}</p>
        </div>

        <GlassPanel as="div" className="dev-card" style={{ overflow: 'hidden', display: 'grid', maxWidth: 560 }}>
          <div className="dev-card-banner">
            <img src={banner} alt="" loading="lazy" referrerPolicy="no-referrer" onError={onImageError(FALLBACK.developer.banner_url)} />
          </div>
          <div style={{ padding: 24, display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
              <img
                src={avatar}
                alt={`Foto profil ${dev.name || 'developer'}`}
                loading="lazy"
                width={84}
                height={84}
                onError={onImageError(FALLBACK.developer.avatar_url)}
                style={{ width: 84, height: 84, objectFit: 'cover', filter: 'grayscale(1) contrast(1.2)', borderRadius: 12, flex: 'none' }}
              />
              <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                <p className="display" style={{ fontSize: 30, margin: 0 }}>{dev.name || 'Raa'}</p>
                <p className="meta accent" style={{ margin: 0 }}>{dev.role || 'Developer & Owner'}</p>
                <BadgeList badges={badges} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <a href={waHref} rel="noopener noreferrer" target="_blank">WhatsApp</a>
              <a href="/katalog">Katalog produk</a>
              {links.map((l) => (
                <a key={l.label} href={l.href} rel="noopener noreferrer" target="_blank">{l.label}</a>
              ))}
            </div>
          </div>
        </GlassPanel>

        <div className="stack-grid">
          {stack.map((name) => {
            const meta = STACK_META[name] || { icon: '/tech/fallback.svg', fallback: '/tech/fallback.svg' };
            return (
              <div className="stack-item" key={name}>
                <img src={meta.icon} alt="" width={22} height={22} loading="lazy" onError={onImageError(meta.fallback)} />
                <span>{name}</span>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
