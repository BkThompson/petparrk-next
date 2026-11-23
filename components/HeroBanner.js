// HeroBanner — the illustrated page-top banner.
//
// One continuous scene with the text on top. The art is a background layer:
// fitted to the banner's height and pinned to the right, so narrower screens
// crop the left (shadowed) side and the subject stays in view. Each device
// downloads only its own file (<picture>): phone up to 640px, tablet
// 641–1023px, desktop 1024px and up.
//
// Pages pass their text as children and style it with the shared classes:
//   .hb-eyebrow  small label above the headline (optional)
//   .hb-h1       headline
//   .hb-lede     paragraph
//
// variant: "home" (tallest) | "standard" | "listing"
// Heights come from the illustration brief; they're minimums, so a long
// headline grows the banner instead of spilling out of it.
//
// The art is decorative (the text carries the meaning), so alt="".

export default function HeroBanner({ art, variant = "standard", children }) {
  return (
    <section className={`hb hb--${variant}`}>
      <picture className="hb-art">
        <source media="(min-width: 1024px)" srcSet={art.wide} />
        {art.tablet ? (
          <source media="(min-width: 641px)" srcSet={art.tablet} />
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={art.phone || art.wide}
          alt=""
          decoding="async"
          fetchPriority="high"
        />
      </picture>
      <div className="pp-container hb-inner">
        <div className="hb-text">{children}</div>
      </div>
      <style>{HB_CSS}</style>
    </section>
  );
}

const HB_CSS = `
  .hb {
    position: relative;
    display: flex;
    /* clip, not hidden: hidden on an ancestor flattens 3D transforms on iOS. */
    overflow: clip;
    background: var(--color-navy-dark);
    color: var(--color-white);
  }
  /* Adjust height for mobile view. */
  /* The illustration's darkest edge is #0b1721, a shade deeper than
     --color-navy-dark. Above 1280 the art only covers the right ~1278px, so
     the two tones meet mid-banner and the eye catches where the flat navy
     starts to darken. Ramping the section background to meet the art removes
     the boundary — below 1280 the art covers everything and this is unseen. */
  .hb--home {
    min-height: 700px; 
    background: linear-gradient(
      to right,
      var(--color-navy-dark) 0%,
      #0b1721 55%
    );
  }


  .hb--standard,
  .hb--listing  { min-height: 540px; }
  /* Same fix as Home: on screens wider than the art, ramp the section
     background into the art's own darkest edge (#0b1721) so there is no
     lighter strip where the two navies meet. */
  .hb--standard,
  .hb--listing {
    background: linear-gradient(
      to right,
      var(--color-navy-dark) 0%,
      #0b1721 55%
    );
  }
  
  @media (min-width: 641px) {
    .hb--home  { 
      min-height: 700px; 
    }
    .hb--standard,
    .hb--listing  { min-height: 600px; }
  }
  @media (min-width: 1024px) {
    .hb--home     { min-height: 568px; }
    .hb--standard,
    .hb--listing  { min-height: 393px; }
  }

  /* Art: fitted to height, pinned right. Wider than the screen → the left
     side crops; on screens wider than the art, the navy section background
     shows on the left and the art's left edge fades into it. */
  .hb-art, .hb-art img { position: absolute; top: 0; right: 0; bottom: 0; }
  .hb-art { left: 0; pointer-events: none; }
  .hb-art img {
    height: 100%;
    width: auto;
    max-width: none;
    display: block;
    -webkit-mask-image: linear-gradient(to right, transparent 0, var(--color-black) 14%);
            mask-image: linear-gradient(to right, transparent 0, var(--color-black) 14%);
  }

  /* Standard and listing, tablet and phone: the art's top half is plain navy
     and the scene starts below it, so a short headline and paragraph end
     before the picture begins and the two read as separate blocks. Drawing
     the art a little taller than the banner, pinned to the bottom, lifts the
     scene about 100px up into the text, the overlap Home gets from its
     longer text. The subject sits lower-right, so it stays in view. */
  @media (max-width: 1023px) {
    .hb--standard .hb-art img,
    .hb--listing .hb-art img { top: auto; height: 118%; }
  }
  /* Phones need more lift: the text block is shorter there, so it ends
     higher. 130% still keeps the subject in view down to 320px wide. */
  @media (max-width: 640px) {
    .hb--standard .hb-art img,
    .hb--listing .hb-art img { height: 130%; }
  }

  .hb-inner {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: flex-start;
    padding-top: 48px;
    padding-bottom: 48px;
  }
  @media (min-width: 641px) { .hb-inner { padding-top: 72px; } }
  /* Desktop: text centred in the banner, over the scene's shadowed side. */
  @media (min-width: 1024px) {
    .hb-inner { align-items: center; padding-top: 40px; padding-bottom: 40px; }
    /* Standard and listing start their text at the same height on every
       page. Centring moved it with the headline's length, so the eyebrow
       jumped between pages. */
    .hb--standard .hb-inner,
    .hb--listing .hb-inner { align-items: flex-start; padding-top: 72px; }
  }

  .hb-text { width: 100%; max-width: 680px; }
  .hb--home .hb-text { max-width: 820px; }

  .hb-eyebrow {
    margin: 0 0 14px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--color-gold);
  }
  .hb-h1 {
    margin: 0 0 20px;
    font-family: var(--font-urbanist, 'Urbanist', sans-serif);
    font-size: clamp(36px, 9vw, 48px);
    font-weight: 800;
    line-height: 1.05;
    letter-spacing: -0.025em;
    color: var(--color-white);
    text-shadow: 0 1px 3px rgb(var(--color-navy-deeper-rgb) / 0.8);
  }
  .hb--home .hb-h1 { font-size: clamp(38px, 10vw, 56px); line-height: 1.03; }
  @media (min-width: 641px) {
    .hb-h1 { font-size: 52px; }
    /* Home grows with the viewport instead of stepping. The steps were there
       because the old 3.38:1 art always drew 1921px wide, so between 1024 and
       1279 the second line landed on the man and the laptop and had to be
       shrunk to clear them. The 2.25:1 art draws 1278px at this height, the
       line clears the subject at every width, and the size can simply ramp:
       64px up to 1153, then 5.55vw, settling at 72px from 1297. Measured
       monotonic, with no jump at the old 1024 and 1280 boundaries. */
    .hb--home .hb-h1 { font-size: clamp(64px, 5.55vw, 72px); }
  }
  @media (min-width: 1280px) {
    .hb-h1 { font-size: 56px; }
  }

  .hb-lede {
    margin: 0 0 32px;
    max-width: 600px;
    font-size: 18px;
    font-weight: 500;
    line-height: 1.6;
    color: rgb(var(--color-white-rgb) / 0.85);
    text-shadow: 0 1px 3px rgb(var(--color-navy-deeper-rgb) / 0.8);
  }
  /* Set here rather than on each page, so every standard banner breaks lines
     the same way (some pages set it for all their headings, some didn't).
     Home is left out so its approved line breaks don't move. */
  .hb--standard .hb-h1, .hb--listing .hb-h1 { text-wrap: balance; }
  /* balance, not pretty: Safari before 26 ignores pretty, and these
     paragraphs are only two or three lines, where balance evens them out and
     never leaves one word alone on the last line. Each page also joins its
     last two words with a non-breaking space, for browsers that support
     neither. */
  .hb--standard .hb-lede, .hb--listing .hb-lede { text-wrap: balance; }
  /* Measure in em, not px. The paragraph grows from 20px to 24px with the
     screen; a fixed 600px column then held a line on a small laptop that
     wrapped on a large monitor. In em the column grows with the text, so the
     paragraph breaks in the same place at every desktop width. It also keeps
     longer paragraphs on the dark side at 1024, where the art sits closest. */
  .hb--standard .hb-lede, .hb--listing .hb-lede { max-width: 26em; }
  /* The lede grows with the headline rather than sitting at 20px while the
     h1 runs to 72px. 20px up to 1163, then 1.72vw, settling at 24px from
     1395. At 24px it is "large text" under WCAG, so the bar drops from 4.5:1
     to 3:1 — it measures 9:1 or better at every width either way. */
  @media (min-width: 641px) { .hb-lede { font-size: clamp(20px, 1.72vw, 24px); } }
`;
