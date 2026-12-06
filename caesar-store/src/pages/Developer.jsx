import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import Panel from '../components/Panel.jsx';
import { BadgeList } from '../components/Badge.jsx';
import { developerBanner, mediaUrl, onImageError } from '../lib/media.js';
import { normalizeBadges } from '../lib/badges.js';
import { waLink } from '../config/contact.js';

// Nilai awal (banner Catbox asli) dipakai saat site_settings belum termuat.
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
  social: { whatsapp: '', instagram: '', x: '', github: '' },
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
  const [state, setState] = useState('loading');
  const [data, setData] = useState({ developer: {}, social: {} });

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('site_settings').select('key,value').in('key', ['developer', 'social']),
      supabase.rpc('developer_profile'),
    ]).then(([settings, profile]) => {
      if (!alive) return;
      if (settings.error) { setState('error'); return; }
      const next = { developer: { ...FALLBACK.developer }, social: { ...FALLBACK.social } };
      (settings.data || []).forEach((row) => {
        if (row?.key) next[row.key] = mergeSetting(next[row.key], row.value);
      });
      // Akun pemilik badge (Developer/Owner) menjadi sumber identitas: nama, foto, banner.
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
      setState('ready');
    });
    return () => { alive = false; };
  }, []);

  const dev = data.developer;
  const social = data.social;
  const banner = developerBanner(dev.banner_url, FALLBACK.developer.banner_url);
  const avatar = mediaUrl(dev.avatar_url, FALLBACK.developer.avatar_url);
  const badges = normalizeBadges(dev.badges?.length ? dev.badges : FALLBACK.developer.badges);
  const stack = Array.isArray(dev.tech_stack) && dev.tech_stack.length ? dev.tech_stack : FALLBACK.developer.tech_stack;
  const links = [
    social.instagram && { label: 'Instagram', href: social.instagram },
    social.x && { label: 'X', href: social.x },
    social.github && { label: 'GitHub', href: social.github },
  ].filter(Boolean);
  const hasProfile = state === 'ready' && Boolean(dev.name || dev.bio);

  return (
    <>
      <div className="dev-banner">
        {hasProfile && banner && (
          <img src={banner} alt="" width={1600} height={900} fetchpriority="high" referrerPolicy="no-referrer" onError={onImageError(FALLBACK.developer.banner_url)} />
        )}
        <span className="vertical" aria-hidden="true">Caêsâr / Developer</span>
      </div>

      <section className="container dev-content">
        {hasProfile ? (
          <>
            <div className="dev-heading">
              <p className="meta">Profil developer</p>
              <BadgeList badges={badges} />
            </div>
            <h1 className="dev-bio">{dev.bio || dev.name}</h1>
            <Panel className="dev-card">
              {banner && (
                <div className="dev-card-banner">
                  <img src={banner} alt="" width={1120} height={320} loading="lazy" referrerPolicy="no-referrer" onError={onImageError(FALLBACK.developer.banner_url)} />
                </div>
              )}
              <div className="dev-card-body">
                <div className="dev-identity">
                  <img className="dev-avatar" src={avatar} alt={`Foto profil ${dev.name || 'developer'}`} width={168} height={168} loading="lazy" onError={onImageError(FALLBACK.developer.avatar_url)} />
                  <div className="dev-identity-text">
                    <p className="display dev-name">{dev.name}</p>
                    {dev.role && <p className="meta">{dev.role}</p>}
                    <BadgeList badges={badges} />
                  </div>
                </div>
                <div className="stack-grid">
                  {stack.map((name) => {
                    const meta = STACK_META[name] || { icon: '/tech/fallback.svg', fallback: '/tech/fallback.svg' };
                    return (
                      <span className="stack-item" key={name}>
                        <img src={meta.icon} alt="" width={20} height={20} loading="lazy" onError={onImageError(meta.fallback)} />
                        {name}
                      </span>
                    );
                  })}
                </div>
                <div className="dev-links">
                  <a href={waLink(`Halo ${dev.name || 'Caêsâr'}, saya ingin bertanya.`)} rel="noopener noreferrer">WhatsApp</a>
                  {links.map((l) => (
                    <a key={l.label} href={l.href} rel="noopener noreferrer" target="_blank">{l.label}</a>
                  ))}
                </div>
              </div>
            </Panel>
          </>
        ) : (
          <>
            <h1 className="display page-title">Developer</h1>
            {state === 'loading' && <p className="muted" role="status">Memuat profil developer…</p>}
            {state === 'error' && <p className="error" role="alert">Profil developer belum bisa dimuat. Muat ulang halaman atau hubungi kami lewat WhatsApp.</p>}
            {state === 'ready' && <p className="muted">Profil developer belum diisi.</p>}
            <div className="dev-links">
              <a href={waLink('Halo Caêsâr, saya ingin bertanya.')} rel="noopener noreferrer">WhatsApp</a>
            </div>
          </>
        )}
      </section>
    </>
  );
}
