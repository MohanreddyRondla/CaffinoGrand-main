# Customer website animation and interaction enhancement: report

Date: 2026-11-16. Scope: customer-facing website only. No backend, database, API, authentication, booking or ordering
rule was changed, and no dish, price, offer or other content was invented.

The reference screenshot mentioned in the brief did not reach me, so the work follows the written brief only.

## 1. What I found first

- **No animation library** is installed. Motion was plain CSS: a few keyframes and utilities in
  `src/app/globals.css`, a global reduced-motion rule, and native `<dialog>` transitions for drawers and modals.
- **No duplicated animation code** worth consolidating: the earlier page redesigns (My Account, Book a Table, Party
  Hall, Menu) already share `animate-rise-in` / `stagger` / `hover-lift`.
- The homepage, About, Contact and the policy pages were **static**: nothing reacted to scrolling.
- A project rule (and a test enforcing it) capped every animation at **250ms**. The brief asks for longer reveals; see §6.

Decision: build three small reusable pieces on the existing CSS approach instead of adding a dependency.

## 2. Dependencies added

None.

## 3. Reusable pieces (new)

| Piece | File | What it does |
|---|---|---|
| `Reveal` | `components/ui/Reveal.tsx` | Scroll reveal for a block: fade + rise 20px (`up`), fade only, or fade from 96% (`scale`, for images). Optional `delay` for staggering. Plays once. |
| `RevealText` | `components/ui/Reveal.tsx` | Heading that reveals word by word (55ms apart on scroll; 70ms apart on load with `immediate`). |
| `Carousel` | `components/ui/Carousel.tsx` | Native snap-scrolling row with previous / next arrows that appear only when the row overflows and disable at each end. |
| shared observer | `lib/reveal.ts` | One IntersectionObserver for the whole page; each element is unobserved after it appears; the observer is dropped when nothing is left to watch. |
| styles | `app/globals.css` | One block: reveals, word reveals, hero entrance, photo fade-in, soft parallax. |

## 4. Pages and components changed

| Where | Effect |
|---|---|
| **Home: hero** | Entrance on load, about one second in all: overline → headline word by word → supporting text → buttons, while the photo panel fades in from slightly large. A soft gold glow behind the copy. Photo and glow drift slightly with the scroll (see §5). |
| **Home: service strip** | Follows the hero entrance; icons fill green and grow slightly on hover. |
| **Home: Explore Our Menu** | Heading word by word, subtitle after it; category cards appear one after another; the row is now a carousel below desktop (arrows when it overflows). The "Swipe to see more" hint is replaced by the arrows. |
| **Home: Book a Table / Party Hall cards** | Reveal one after the other; titles word by word; the photo zooms slightly on hover. |
| **Home: Special Picks** | Cards reveal in a stagger (existing lift and photo zoom on hover). |
| **Home: Guests / Visit Us** | Cards reveal on scroll. |
| **Every inner page** (`PageHeader`) | The page title reveals word by word on load; the subtitle follows. |
| **Every section heading** (`SectionHeading`) | Word-by-word reveal on scroll. |
| **About** | Headline, photo panel, the three offer cards (staggered, hover states) and the Visit us band reveal on scroll. |
| **Menu and all food photos** (`FoodImage`) | A photo fades in when it has loaded. Category cards zoom their photo on hover. |
| **Header** | The gold bar under a navigation link grows from the centre on hover and stays for the current page. |
| **All buttons with an arrow** | The arrow slides 2px forward on hover. |

Already animated by the earlier redesigns and re-checked here, not changed: Menu (card stagger, hover lift and zoom,
quantity feedback, cart bar), Book a Table (step progress, date and time selection, sticky bar), Party Hall (section
entrance, package selection), My Account (profile and card entrance), the shared dropdown, the mobile navigation drawer.

## 5. Performance considerations

- Only `opacity`, `translate` and `scale` are animated: no layout, no paint of large areas.
- Hidden blocks keep their final size and position, so reveals cause **no layout shift**.
- One shared IntersectionObserver; elements are unobserved after appearing; no scroll listener anywhere.
- Reveal state is a data attribute set directly on the element: **no React re-render** per reveal.
- Parallax uses the browser's scroll-driven animations (`animation-timeline: scroll()`): no script. In browsers
  without that feature the hero simply stays still.
- Nothing loops. Entrance animations fill "backwards" only, so a finished animation leaves no lasting layer.
- No new JavaScript dependency; the three components are about 150 lines together.

Not measured: Core Web Vitals / Lighthouse scores. The hero text now becomes visible over roughly the first second
rather than at first paint, which can affect the largest-contentful-paint figure; I did not quantify it.

## 6. The motion rule that changed (with your approval)

An existing test enforced "no animation longer than 250ms". Your brief asks for 400–700ms reveals and a hero entrance
up to 1.1s, so that test failed. I asked, and you chose the new timings. The test now checks:

- everything **outside** the customer-reveal block is still 250ms or less (hover, press, menus, toasts, dialogs);
- inside the block, reveals are 700ms or less and the hero entrance 1100ms or less;
- every rule that hides or moves content sits inside the reduced-motion-safe query.

This is the one existing assertion edited in this work (`components/ui/motion-step9.test.tsx`).

## 7. Accessibility considerations

- **Reduced motion:** all of the new motion is inside `prefers-reduced-motion: no-preference`. With reduced motion
  nothing is hidden, waiting or animated (verified in the browser on four pages).
- **No script, old browser, or content already on screen:** nothing is hidden. A block is only hidden if it is below
  the screen at load and the browser can observe it.
- **Headings read the same:** word-split headings keep their exact text and accessible name. A unit test caught my
  first version joining the words ("ExploreOurMenu"); it was fixed before anything else was built on it.
- **Carousel:** a native scrolling list (swipe, keyboard, screen reader); arrows are real buttons with names and
  44px targets; smooth scrolling is off with reduced motion.
- Automated accessibility scans on the pages re-checked in §9 are clean.

## 8. Responsive testing results

Browser check (`e2e/site-shots.mjs --check`), nine customer routes (`/`, `/menu`, `/about`, `/contact`,
`/book-a-table`, `/party-hall`, `/cart`, `/login`, `/privacy`) at 360, 390, 430, 768, 1024, 1440 and 1920px:

| Check | Result |
|---|---|
| No sideways overflow, before and after scrolling through each page | pass at all seven widths |
| No console errors | pass |
| Every heading and section fully visible after scrolling through | pass |
| Main heading fully visible after the entrance | pass |
| Homepage: 8 below-the-fold blocks wait, all appear on the way down, none replays on the way up | pass |
| Reduced motion: nothing hidden, waiting or animated | pass |
| Mobile navigation drawer opens with all links and closes on Escape | pass |

10 checks, 0 problems.

## 9. Test results

| Suite | Result |
|---|---|
| TypeScript | clean |
| Lint | clean |
| Production build | passes |
| Unit tests | 354 pass (10 new: reveal, word reveal, carousel) |
| Customer site browser check (§8) | 10 checks, 0 problems |
| Menu page check | 12 checks, 0 problems |
| Book a Table check | 10 checks, 0 problems |
| Party Hall check | 13 checks, 0 problems |
| My Account check | 10 checks, 0 problems |
| Dropdown check | 5 checks, 0 problems |

One thing to know about the build: it fails its type check while the dev server's generated folder
`.next/dev/types` is present. I stopped the dev frontend, removed that generated folder, built, and started the dev
frontend again. This is an existing quirk, not caused by this work.

**Not run:** the end-to-end journeys that place a real order, booking or enquiry (`e2e/ordering.mjs`, `booking.mjs`,
`party-hall.mjs`). They need the separate test database. The page checks above cover those forms up to, but not
including, submission; no submission code was changed.

## 10. Before-and-after screenshots

Folder: `docs/design/screenshots/customer-animations/`. Files are named `before-…` and `after-…`, for example
`before-home-1440-top.png` / `after-home-1440-top.png`, with the same names at 390px, a full-page capture of the
homepage, the top of each of the nine routes, and `after-mobile-menu-390.png`.

Two honest notes on them:

- Still images cannot show motion. The finished state of most pages looks almost the same before and after; the
  visible static differences are the hero's gold glow and shadow, card shadows, and the carousel arrows where a row
  overflows. The motion itself is best judged in a browser.
- In the full-page captures the sticky header appears part-way down the page. That is an artefact of full-page
  capture, not how the site looks.

## 11. Limitations and things left out

- **Photos:** the site has no hero, dish, interior or hall photos yet, so the image reveals, hover zoom and parallax
  currently act on branded placeholder panels. They will apply to real photos as soon as those are supplied.
- **Promotional carousel:** only the category row is a carousel. I did not add a promotional banner carousel, because
  there are no real offers or promotions to put in one and the brief rules out inventing them.
- **Character-by-character reveal** was not added; word-by-word is used for all animated headings.
- **Cart drawer:** the site has a cart page, not a cart drawer; I did not add one.
- **Account "tabs":** the account area no longer has tabs (removed in the My Account redesign), so there is no tab
  transition to animate.
- **Contact and policy pages** get the animated page title only; their body content is unchanged.
- Parallax needs a browser with scroll-driven animations (current Chrome and Edge). Elsewhere it is simply absent.

## 12. Files changed

New:
- `src/lib/reveal.ts`
- `src/components/ui/Reveal.tsx`, `Carousel.tsx`, `reveal.test.tsx`
- `e2e/site-shots.mjs`

Changed:
- `src/app/globals.css`
- `src/components/home/HomeSections.tsx`
- `src/components/layout/PageParts.tsx`, `CustomerHeader.tsx`
- `src/components/food/FoodImage.tsx`, `CategoryCard.tsx`
- `src/components/ui/Button.tsx`
- `src/app/about/page.tsx`
- `src/components/ui/motion-step9.test.tsx` (the agreed rule change, §6)
- `docs/FRONTEND.md`
