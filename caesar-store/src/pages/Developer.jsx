import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import Panel from '../components/Panel.jsx';
import { waLink } from '../config/contact.js';

export default function Developer() {
  const [state, setState] = useState('loading');
  const [data, setData] = useState({ developer: {}, social: {} });

  useEffect(() => {
    let alive = true;
    supabase
      .from('site_settings')
      .select('key,value')
      .in('key', ['developer', 'social'])
      .then(({ data: rows, error }) => {
        if (!alive) return;
        if (error) { setState('error'); return; }
        const next = { developer: {}, social: {} };
        (rows || []).forEach((r) => { next[r.key] = r.value || {}; });
        setData(next);
        setState('ready');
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
  const hasProfile = state === 'ready' && Boolean(dev.name || dev.bio);

  return (
    <>
      <div className="dev-banner">
        {hasProfile && dev.banner_url && <img src={dev.banner_url} alt="" width={1600} height={900} fetchpriority="high" />}
        <span className="vertical" aria-hidden="true">Caêsâr / Developer</span>
      </div>

      <section className="container dev-content">
        {hasProfile ? (
          <>
            <h1 className="dev-bio">{dev.bio || dev.name}</h1>
            <Panel className="dev-card">
              {dev.banner_url && (
                <div className="dev-card-banner">
                  <img src={dev.banner_url} alt="" width={1120} height={320} loading="lazy" />
                </div>
              )}
              <div className="dev-card-body">
                <div className="dev-identity">
                  {dev.avatar_url && <img className="dev-avatar" src={dev.avatar_url} alt={`Foto profil ${dev.name || 'developer'}`} width={168} height={168} loading="lazy" />}
                  <div>
                    <p className="display dev-name">{dev.name}</p>
                    {dev.role && <p className="meta">{dev.role}</p>}
                  </div>
                </div>
                {dev.tech_stack?.length > 0 && (
                  <div>{dev.tech_stack.map((t) => <span key={t} className="tag">{t}</span>)}</div>
                )}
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
