import { Link } from 'react-router-dom';
import GlassPanel from '../components/GlassPanel.jsx';
import { STORE_NAME, SUPPORT_EMAIL, waLink, rupiah } from '../config/site.js';

const CONTENT = {
  about: {
    eyebrow: 'About',
    title: 'Prompts, made carefully',
    lead: `${STORE_NAME} is a small Indonesian studio publishing prompt packs that are tested before they ship.`,
    blocks: [
      ['What we sell', 'Text prompts for large language models: copywriting frameworks, design briefs, coding assistants and research scaffolds. Each pack is a single document you can copy into ChatGPT, Claude, Gemini or any other assistant.'],
      ['How we test', 'Every pack is run against at least two models and revised until the output is consistent. Preview text on each product page is the real prompt, truncated.'],
      ['How you pay', 'SeCoin is our prepaid unit: 1 SeCoin = ' + rupiah(1000) + '. Top up with QRIS or by WhatsApp transfer, then buy packs with your balance. Cards are never stored.'],
      ['Fair use', 'Buying a pack licenses it for you, including commercial work. Reselling or republishing the prompt text is not allowed.'],
    ],
  },
  support: {
    eyebrow: 'Support',
    title: 'We answer, usually fast',
    lead: 'Order issues, verification problems, refunds and top-ups — start here.',
    blocks: [
      ['WhatsApp', 'The fastest channel. Send your order reference or top-up reference and we will check the ledger.'],
      ['Email', `Write to ${SUPPORT_EMAIL} if WhatsApp is not possible. Include your account email, never your password.`],
      ['Verification email missing', 'Check the spam folder, then resend from the account banner. Limits are one email per minute and five per hour.'],
      ['Wrong or failed top-up', 'Top-ups credit only after confirmation. If you paid and the balance is unchanged, send the reference to support; nothing is lost.'],
      ['Refunds', 'Digital prompts are non-refundable once revealed, except where Indonesian consumer law requires it.'],
    ],
  },
  privacy: {
    eyebrow: 'Privacy',
    title: 'What we store',
    lead: 'We keep the minimum needed to run a store: identity, balance history and security logs.',
    blocks: [
      ['Account data', 'Email, username, optional display name, WhatsApp number and avatar. Passwords are hashed by Supabase Auth and never visible to us.'],
      ['Order data', 'Top-up and purchase records, ledger entries and review text you publish. Ledger rows are immutable by design.'],
      ['Security logs', 'Sign-in and admin actions, plus hashed IP addresses for rate limiting. Raw IPs are not stored.'],
      ['Third parties', 'Supabase (database, auth, storage), Vercel (hosting), Cloudflare Turnstile (human verification) and Resend (transactional email).'],
      ['Your rights', 'Close your account from Account → Security. The request waits 15 minutes so you can undo it, then the profile, avatar and library are erased while financial records are kept anonymously for accounting.'],
      ['Retention', 'Security logs are kept for 90 days. Anonymous purchase records are kept for tax purposes. Nothing else survives a closed account.'],
    ],
  },
  terms: {
    eyebrow: 'Terms',
    title: 'The short version',
    lead: 'By using the store you agree to these rules. They are written to be readable, not clever.',
    blocks: [
      ['Accounts', 'One person per account. Do not share credentials; you are responsible for activity under your login.'],
      ['SeCoin', 'SeCoin is a prepaid credit for this store only. It has no cash value, cannot be transferred between users and is not a security.'],
      ['Licence', 'Each purchase grants a perpetual personal and commercial licence to use the prompt. Redistribution of the prompt text is prohibited.'],
      ['Availability', 'We may change prices and retire products. Purchased packs remain accessible while the store operates.'],
      ['Liability', 'AI output is not guaranteed. You are responsible for how you use generated content, including fact-checking and rights clearance.'],
    ],
  },
};

export default function StaticPage({ kind }) {
  const page = CONTENT[kind] ?? CONTENT.about;
  return (
    <section className="container section" style={{ maxWidth: 860 }}>
      <p className="eyebrow">{page.eyebrow}</p>
      <h1 className="h1" style={{ marginBottom: 12 }}>{page.title}</h1>
      <p className="lead">{page.lead}</p>

      <div className="stack-lg" style={{ marginTop: 32 }}>
        {page.blocks.map(([heading, body]) => (
          <GlassPanel key={heading} className="stack" style={{ padding: 22 }}>
            <h2 className="h3">{heading}</h2>
            <p style={{ margin: 0, fontSize: 15 }}>{body}</p>
            {kind === 'support' && heading === 'WhatsApp' && (
              <a
                className="btn btn--solid btn--sm"
                style={{ justifySelf: 'start' }}
                href={waLink('Hello Caêsâr, I need help with my order.')}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open WhatsApp
              </a>
            )}
          </GlassPanel>
        ))}
      </div>

      <div className="row" style={{ marginTop: 28 }}>
        <Link to="/catalog" className="btn btn--ghost btn--sm">Browse catalog</Link>
        <Link to="/support" className="btn btn--quiet btn--sm">Support</Link>
        <Link to="/account" className="btn btn--quiet btn--sm">Account</Link>
      </div>
    </section>
  );
}
