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
// noFade: skip the extra tablet/phone fade, so the art shows exactly as drawn.
// Find a Vet uses it: the fade dimmed the top of the map.
// Heights come from the illustration brief; they're minimums, so a long
// headline grows the banner instead of spilling out of it.
//
// The art is decorative (the text carries the meaning), so alt="".

export default function HeroBanner({
  art,
  variant = "standard",
  noFade = false,
  children,
}) {
  // Optional per-art edge fixes, set in lib/heroArt.js:
  //   wideEdge: where a desktop file's art starts with a hard vertical line
  //             (% of its width). The art fades in from there instead.
  //   topEdge:  { tablet, phone } where a tablet/phone file's navy sky ends
  //             in a hard horizontal line (% of its height). A navy fade
  //             covers it and eases out just below.
  const cls = [
    "hb",
    `hb--${variant}`,
    noFade ? "hb--nofade" : "",
    art.wideEdge ? "hb--wideedge" : "",
    art.topEdge ? "hb--topedge" : "",
  ].filter(Boolean).join(" ");
  const vars = {};
  if (art.wideEdge) vars["--hb-wide-edge"] = `${art.wideEdge}%`;
  if (art.topEdge) {
    vars["--hb-top-edge-tablet"] = `${art.topEdge.tablet}%`;
    vars["--hb-top-edge-phone"] = `${art.topEdge.phone}%`;
  }
  return (
    <section className={cls} style={vars}>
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

  /* Standard and listing, desktop: a navy overlay above the art, below the
     text (.hb-inner is z-index 1). Two layers:
     1. Anchored to the art (which is 1920px wide at this height and pinned
        right, so its left edge is at 100% - 1920px). It stretches the art's
        own fade, which in the Nov 24 files runs from 45% to 62% of the art,
        out to about 72%: between the earlier files (57-80%) and the new
        ones. Tune here without new art.
     2. 1024-1599 only: behind the text itself, where the text column
        reaches into the scene on smaller laptops. */
  @media (min-width: 1024px) {
    .hb--standard::after,
    .hb--listing::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      background: linear-gradient(
        to right,
        rgb(11 23 33 / 0.85) 0,
        rgb(11 23 33 / 0.85) calc(100% - 1020px),
        rgb(11 23 33 / 0.55) calc(100% - 820px),
        rgb(11 23 33 / 0.2) calc(100% - 640px),
        rgb(11 23 33 / 0) calc(100% - 538px)
      );
    }
  }
  @media (min-width: 1024px) and (max-width: 1599px) {
    .hb--standard::after,
    .hb--listing::after {
      background:
        linear-gradient(
          to right,
          rgb(11 23 33 / 0.85) 0,
          rgb(11 23 33 / 0.85) calc(100% - 1020px),
          rgb(11 23 33 / 0.55) calc(100% - 820px),
          rgb(11 23 33 / 0.2) calc(100% - 640px),
          rgb(11 23 33 / 0) calc(100% - 538px)
        ),
        linear-gradient(
          to right,
          rgb(11 23 33 / 0.8) 0%,
          rgb(11 23 33 / 0.74) 32%,
          rgb(11 23 33 / 0.58) 44%,
          rgb(11 23 33 / 0.38) 54%,
          rgb(11 23 33 / 0.2) 63%,
          rgb(11 23 33 / 0.08) 72%,
          rgb(11 23 33 / 0) 82%
        );
    }
  }

  /* Standard and listing, tablet and phone: the same softer, longer fade as
     desktop, run top to bottom. The text sits in the top part; the overlay
     stays dark past the end of the paragraph and eases out lower down, so
     the scene starts more gradually. */
  @media (max-width: 1023px) {
    .hb--standard::after,
    .hb--listing::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      background: linear-gradient(
        to bottom,
        rgb(11 23 33 / 0.75) 0%,
        rgb(11 23 33 / 0.75) 28%,
        rgb(11 23 33 / 0.4) 40%,
        rgb(11 23 33 / 0) 54%
      );
      /* Strongest on the left, behind the text; eases off toward the right
         edge, where the scene often has something to see (the How It Works
         top marker sits at the right, level with the paragraph). */
      -webkit-mask-image: linear-gradient(to right, #000 50%, transparent 100%);
              mask-image: linear-gradient(to right, #000 50%, transparent 100%);
    }
    .hb--nofade::after { content: none; }
  }

  /* Desktop art that starts in a hard vertical line (About, 30 Nov file):
     everything left of the line is plain navy, so mask it away and fade the
     art in over the next ~18% of its width. */
  @media (min-width: 1024px) {
    .hb--wideedge .hb-art img {
      -webkit-mask-image: linear-gradient(to right, transparent 0, transparent calc(var(--hb-wide-edge) - 1%), rgb(0 0 0 / 0.35) calc(var(--hb-wide-edge) + 6%), #000 calc(var(--hb-wide-edge) + 18%));
              mask-image: linear-gradient(to right, transparent 0, transparent calc(var(--hb-wide-edge) - 1%), rgb(0 0 0 / 0.35) calc(var(--hb-wide-edge) + 6%), #000 calc(var(--hb-wide-edge) + 18%));
    }
  }

  /* Tablet/phone art whose navy sky ends in a hard horizontal line (Find a
     Vet, 30 Nov files). The art is fitted to the banner's height, so a % of
     the banner is the same % of the art. Solid #0b1721 (the art's own sky)
     down to the line, then a longer ease-out (about a fifth of the banner)
     so the line blends; the cities below it are only lightly dimmed. Replaces the standard fade, and works with noFade. */
  @media (max-width: 1023px) {
    .hb--topedge { --hb-top-edge: var(--hb-top-edge-tablet); }
    .hb.hb--topedge::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      -webkit-mask-image: none;
              mask-image: none;
      background: linear-gradient(
        to bottom,
        #0b1721 0,
        #0b1721 var(--hb-top-edge),
        rgb(11 23 33 / 0.8) calc(var(--hb-top-edge) + 2%),
        rgb(11 23 33 / 0.5) calc(var(--hb-top-edge) + 6%),
        rgb(11 23 33 / 0.22) calc(var(--hb-top-edge) + 11%),
        rgb(11 23 33 / 0.06) calc(var(--hb-top-edge) + 16%),
        rgb(11 23 33 / 0) calc(var(--hb-top-edge) + 20%)
      );
    }
  }
  @media (max-width: 640px) {
    .hb--topedge { --hb-top-edge: var(--hb-top-edge-phone); }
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
  /* Tablet and phone: the paragraph uses the full width, and "pretty" only
     stops a lone last word rather than evening the lines, which left empty
     space on the right. Older Safari ignores it; each page joins its last two
     words with a non-breaking space as the fallback. */
  @media (max-width: 1023px) {
    .hb--standard .hb-text, .hb--listing .hb-text { max-width: none; }
    .hb--standard .hb-lede, .hb--listing .hb-lede {
      max-width: none;
      text-wrap: pretty;
    }
  }
  /* Tablet: cap the paragraph so it never runs as long as a long headline
     ("Vet care without the surprises." is about 670px here). Phones keep the
     full width; the screen itself is narrower than this. */
  @media (min-width: 641px) and (max-width: 1023px) {
    .hb--standard .hb-lede, .hb--listing .hb-lede { max-width: 640px; }
  }
  /* Measure in em, not px. The paragraph grows from 20px to 24px with the
     screen; a fixed 600px column then held a line on a small laptop that
     wrapped on a large monitor. In em the column grows with the text, so the
     paragraph breaks in the same place at every desktop width. It also keeps
     longer paragraphs on the dark side at 1024, where the art sits closest. */
  /* Desktop only. On tablet and phone the text sits above the art, so a
     narrower column would only add lines and push the paragraph down into
     the picture; there the original caps apply and lines run as wide as
     they fit. */
  @media (min-width: 1024px) {
    .hb--standard .hb-lede, .hb--listing .hb-lede { max-width: 26em; }
  }
  /* Same idea for the headline. It steps from 52px to 56px at 1280, and in a
     fixed 680px column a title like "Berkeley Dog & Cat Hospital" sat on one
     line below 1280 and two above. Sized in em, the column grows with the
     headline, so a title breaks the same way at every desktop width. The
     text block itself is uncapped here; the headline and paragraph each set
     their own measure. */
  @media (min-width: 1024px) {
    .hb--standard .hb-text, .hb--listing .hb-text { max-width: none; }
    .hb--standard .hb-h1, .hb--listing .hb-h1 { max-width: 12.5em; }
  }
  /* The lede grows with the headline rather than sitting at 20px while the
     h1 runs to 72px. 20px up to 1163, then 1.72vw, settling at 24px from
     1395. At 24px it is "large text" under WCAG, so the bar drops from 4.5:1
     to 3:1 — it measures 9:1 or better at every width either way. */
  @media (min-width: 641px) { .hb-lede { font-size: clamp(20px, 1.72vw, 24px); } }
`;
