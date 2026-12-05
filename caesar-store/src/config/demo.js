// Demo catalog used only when the Supabase env vars are absent (static preview).
// It follows the real `products` shape so components behave identically.
const P = (n, extra) => ({
  id: `demo-${n}`,
  slug: `demo-pack-${n}`,
  name: extra.name,
  category: extra.category,
  price: extra.price,
  secoin_price: extra.secoin,
  description: extra.description,
  preview_text: extra.preview,
  preview_ratio: 30,
  image_url: null,
  sales_count: extra.sales,
  is_active: true,
  is_bundle: Boolean(extra.bundle),
  ai_models: extra.models,
  created_at: new Date(Date.UTC(2026, 10, 20 - n)).toISOString(),
  rating: 4.8,
});

export const DEMO_PRODUCTS = [
  P(1, {
    name: 'Cold Email Engine',
    category: 'copywriting',
    price: 50000,
    secoin: 50,
    sales: 214,
    models: ['ChatGPT', 'Claude'],
    description: 'A five-message sequence that turns a cold list into booked calls, with objection handling built in.',
    preview:
      'You are a senior B2B copywriter. Write a five-email sequence for {{company}} targeting {{role}} at {{industry}} companies. Tone: direct, specific, no hype. Email 1 must open with a concrete observation about their product, not a compliment. Each email under 120 words. Include one measurable claim and one soft CTA.',
  }),
  P(2, {
    name: 'Design Brief Generator',
    category: 'desain',
    price: 90000,
    secoin: 90,
    sales: 168,
    models: ['Claude', 'Gemini'],
    description: 'Turn a vague product idea into a brief a designer can actually execute: audience, constraints, references.',
    preview:
      'Act as a design director. Given the product description {{description}}, produce a one-page brief with: target audience personas, three visual directions (each with typography, colour and layout notes), accessibility constraints, and a list of five reference categories to research. Avoid generic adjectives; every direction must state what it rejects.',
  }),
  P(3, {
    name: 'Code Review Squire',
    category: 'coding',
    price: 40000,
    secoin: 40,
    sales: 302,
    models: ['ChatGPT', 'Claude', 'DeepSeek'],
    description: 'A review prompt that catches security, correctness and readability issues in that order.',
    preview:
      'Review the diff below as a staff engineer. Report findings in three sections: Security (authz, injection, secrets, SSRF), Correctness (edge cases, race conditions, error paths), Readability (naming, dead code, duplication). For each finding give file:line, severity, and the smallest patch that fixes it. Do not comment on formatting unless it hides a bug.',
  }),
  P(4, {
    name: 'Research Scaffold',
    category: 'riset',
    price: 70000,
    secoin: 70,
    sales: 121,
    models: ['Gemini', 'Qwen'],
    description: 'Structured literature review with source grading, contradiction tracking and a citation-ready summary.',
    preview:
      'Build a research scaffold for {{question}}. Output: (1) five sub-questions, (2) search terms with boolean operators, (3) an evidence table with columns claim/source/date/method/confidence, (4) a contradiction log, (5) a 200-word synthesis that flags what is still unknown. Mark every claim you cannot source as UNVERIFIED.',
  }),
  P(5, {
    name: 'Meeting Compressor',
    category: 'produktivitas',
    price: 30000,
    secoin: 30,
    sales: 256,
    models: ['ChatGPT', 'Muse'],
    description: 'Turns a messy transcript into decisions, owners and deadlines — nothing else.',
    preview:
      'Compress the transcript into: Decisions (max 5, each one sentence), Actions (owner, task, due date, confidence), Open questions, and a Risks line. Drop small talk and restatements. If an owner is unclear, write UNASSIGNED rather than guessing. Keep the whole output under 250 words.',
  }),
  P(6, {
    name: 'Product Launch Kit',
    category: 'copywriting',
    price: 400000,
    secoin: 400,
    sales: 47,
    models: ['ChatGPT', 'Claude', 'Gemini'],
    description: 'Bundle: landing page, launch thread, press note and FAQ, written in one consistent voice.',
    preview:
      'You are launching {{product}} to {{audience}}. Produce: a landing page (headline, subhead, three proof blocks, CTA), a ten-post launch thread, a 120-word press note, and eight FAQ entries. Keep one voice: plain, specific, slightly dry. No exclamation marks, no "revolutionary", no invented statistics.',
    bundle: true,
  }),
];

export const demoProduct = (slug) => DEMO_PRODUCTS.find((p) => p.slug === slug) ?? null;
