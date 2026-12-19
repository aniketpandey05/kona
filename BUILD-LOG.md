# What has been built

The fourth document, and the only one that talks about code.

| | |
| --- | --- |
| **`DIRECTION.md`** | What Kona is, and what every surface does |
| **`DEFINITIONS.md`** | What every word means, in the present tense of the finished product |
| **`DESIGN-LOG.md`** | Every decision, why it was made, and the few still open |
| **`BUILD-LOG.md`** | What has actually been built, in the order it was built. This file |

`DESIGN-LOG.md` says *what was decided*. This says *what was done about it*,
in order, with what was checked and what was left behind. It exists because a
decision and its implementation drift apart quietly, and because the gap
between them is the thing nobody can reconstruct six months later.

**It is not a changelog for users.** Those ship with the build (4). This is for
whoever is building next, which is usually the same person having forgotten.

Each entry names the decisions it serves, what was checked rather than assumed,
and what it deliberately left undone. Anything left undone is also named where
it will be met: a loose end in `DESIGN-LOG.md`, or the next entry here.

---

## Stage 0, the foundations

*One token file, one shared passage core. 3a and 3b. Nothing is built on top
of a screen that still decides its own colours.*

### One token file, `08f0dd2`

Eight stylesheets each decided `--accent` alone, and Kona's own orange was
three different oranges depending on the screen (3a). `src/design/tokens.json`
is now the one place any token is decided: **82 values** read off the boards in
`design/mockups`, `tokens.css` generated from it, `tokens.ts` for the few a
stylesheet cannot reach, the painter builds its `::highlight()` rules from
script, so it needs the pens as values.

`painter.ts` holds no colours of its own now.

**Checked:** `npm run tokens` regenerates; `tests/designTokens.test.ts` fails
if it was not run.

**Decided in passing**, and written up in `DESIGN-LOG.md` under *3a and 3b, as
built*: JSON rather than TypeScript as the source, and why; a scale rather than
the drawings' twenty-four font sizes; the boards' pen values over the code's;
the in-page mark flat rather than the gradient the boards draw, because
`::highlight()` cannot render one.

### LF, so a fresh clone passes, `fa54ae4`

`core.autocrlf` is on, so checking out `tokens.css` handed back a CRLF copy
while the generator writes LF. The drift test compares them byte for byte, so
on a fresh clone it failed over line endings rather than over a value, the one
thing that test must not do, because a test that cries wolf is one everybody
learns to skip.

**Found by** deleting the file and checking it out again, which is what a clone
does. `.gitattributes` pins both files to LF; the test normalises as well.

### The tokens reach the panel, `4869092`

`tokens.css` declared everything on `:root` alone, which quietly excluded the
surface that matters most. The panel mounts in a shadow root with its
stylesheet inlined, so `:root` there is the *article's* document; reaching it
that way would mean writing Kona's tokens into somebody else's page and
inheriting whatever that page had set.

The stylesheet now opens `:root, :host, .kona-tokens`.

### One shared passage core, `bf6270d`

3b(b). `<Passage color text note />` is the whole surface: the pen, the words,
your note. No prop for which room it is in: there are two rooms by 17, and a
room is set once on an ancestor (`.kona-slab`, or nothing at all for paper,
since the library is the place).

**Checked in both rooms:** Source Serif 18/1.58 on paper, Inter 13/1.5 on the
slab, the note keeping its warm fill on paper and dropping to the accent edge
alone on the slab.

One test parses `passage.css` and fails on a `var()` naming a token that does
not exist: a misspelled custom property renders nothing and reports nothing,
so a passage would simply lose its colour in silence. Confirmed it bites by
introducing a typo and watching it fail.

**Left:** the pen dot is `aria-hidden`, so the colour needs saying by the first
frame built around a passage. Recorded under *Loose ends*.

### The fonts: `d8022e4`, decided in `4cfe23d`

The boards load Inter and Source Serif 4 from Google, which cannot ship:
decision 6 forbids a request made on account of a page you are reading. The
files are in the repository: latin, upright, one variable weight axis each,
**47 KB and 50 KB**. `npm run fonts` copies them out of `@fontsource-variable`,
so their provenance is executable rather than folklore.

**Checked:** both report `status: "loaded"`, the only two font requests are
local, and Inter measures 278px against the system stack's 255px on the same
line, so it is the bundled file doing the work and not a silent fallback. Also
verified git stored the `.woff2` files byte-identically, given the line-ending
trap above.

**3g** then settled what the panel gets: nothing. A font inside the shadow root
costs either ~64 KB of base64 parsed on every page Kona is allowed on, or a
manifest change declaring the file web-accessible, and `host_permissions` was
emptied in 3e precisely so the manifest asks for as little as it can. Drawn
side by side at 13px the difference is a little width and a little looseness.
Reversible in one commit if the panel ever looks wrong beside the library.

That commit also brought the licence rule into step: **Apache-2.0 and MIT for
code, OFL for fonts**, in `DIRECTION.md` and the settled table both.

---

## The panel

*The face of the product, and the thing a person is actually looking at while
they use Kona.*

### 2h: where it sits, `f4a6ed9`

2a to 2g say what the panel shows and never say where it is, and the two boards
that draw it open disagreed. Most of that was not a disagreement, `Open` holds
three highlights and `Space` holds twelve, so the height is content rather than
a rule. The inset was real, and 24 won.

**Settled:** fixed, docked right at 24px, 324 wide, content height capped to
the viewport; the bottom sheet below 840px; mounted on `documentElement` rather
than `body`; the contested bottom-right corner accepted rather than engineered
around.

### Rebuilt on the tokens, `6f6ec03`

Three resting states, every value from `tokens.css`, rows drawn by the shared
`<Passage>`, the first thing that proves 3a and 3b hold rather than asserting
them.

**Checked in the harness:** empty state at 24/24, 38px, 0.72 opacity; the
counted pill; the open panel at right 24, top 24, 324 wide, max-height 720 in a
768 viewport; the sheet at 760px; the passage computing to Inter 13 on
`#e8e6e3`, which is the slab reading its tokens through `:host` inside the
shadow root. No console errors.

**Found while wiring:** the 2h anchor change silently did nothing, because the
harness mock appended to `body` regardless of what `anchor` said. A harness
that always mounts on `body` could never show the fixed-positioning hazard 2h
exists to name. The mock honours the anchor now.

Removing the old panel orphaned ~440 lines that only it used. `App.tsx`: 766 →
325.

### The bar, `6fac811`

2g and 10c are one surface, which is 2g's own argument: *the thing that tells
you where a highlight went is the same thing that changes where it went.* One
`Bar`, used twice: by the selection, where a pen makes the highlight, and by a
highlight you tapped, where a pen changes it and Delete appears.

It needed nothing from the controller. A plain click on highlighted text
already opened that highlight's card, and the card already carried `focusNote`.

**Corrected:** the old toolbar drew the pen dots in the *transparent* value,
the one meant for painting over someone's text. The bar is one of Kona's own
rooms, so the dots are the pen at full strength. There is a test pinning it.

**No archive on the bar.** An archived highlight is still painted where you
made it, so the gesture would change nothing you can see.

**Checked with tests rather than clicks**: the Browser pane was hidden, so the
page had no layout and a click could not be hit-tested against a painted range.
The selection bar was confirmed live; the rest is ten tests.

### The active space, `9c4abf8`

The last thing decision 2 describes that did not exist. The design log's table
said it plainly: no active id, no control, no hook in the save path.

**Decided and written into `DEFINITIONS.md`:** the active space belongs to the
device, not to the space. Partly because it is a statement about what you are
doing at this desk. Mainly because it must not travel, spaces move between
people, and if "active" lived on the space, opening one somebody sent you would
quietly redirect where your own highlights go, which 25 calls the worst failure
available here.

A deleted space clears the id, so highlights are never filed into nothing while
the panel claims otherwise.

The panel gained 2e and 2f: the going-to strip in words, the second tab with
the space's passages from every page, and a picker rather than a fifth screen.
The resting mark names the space too. The bar gained 2g's chip.

**Checked end to end in the harness:** marking filed into the space (0 → 1);
both tabs counted up live; the bar came up saying *In Amoebas*; and the escape
hatch took it out of the space while leaving it in the library and still
painted on the page, which is the definition's own claim about what removal
does.

---

## The bridge

*What makes one library instead of two. 3c agreed it was worth building; 3i
settled the three things 3c left open.*

### 3i, then the bridge, this commit

A free user has no sync, so the library on the web has to read what the
extension saved on the same machine. A web page cannot reach into extension
storage and the extension cannot hand it over from outside; what it can do is
run a content script inside Kona's own page, where it has both. They talk by
`postMessage`. `externally_connectable` is tidier and is Chrome's alone, and
Kona ships on Firefox and Safari.

**Settled first, as 3i:** one origin and it is Kona's own; read and write
rather than read-only, because a read-only bridge means a second write path
and two write paths against one store is duplicated *meaning*; and the four
refusals, which are the part that matters.

**Turned up rather than solved: there is no domain yet.** `kona.example` is a
placeholder that appears in one mailto link. The origin now lives in one named
constant, `KONA_ORIGINS` in `src/core/bridge.ts`, which the manifest, the
content script and the page client all read. That constant is what changes
when there is a real domain, a placeholder copied into three files is how a
domain gets missed at launch.

**The refusals are shared, not written twice.** They started inline on both
sides; two copies of a security check are two chances for one of them to be
relaxed alone. `fromThisPage` is now one function both halves call.

**Measured in a real browser**, because the argument for the `source` check
rested on a claim worth confirming:

| | |
| --- | --- |
| same-window `postMessage` | `event.source === window` is true, origin matches, so the ordinary case works |
| a parent posting into a framed Kona | `event.origin` is **Kona's own**, identical to `location.origin`; `source` is the parent |

That second row is the whole argument. An origin check alone cannot see a
same-origin frame, the event really does carry Kona's origin. Only the source
tells them apart. The comment in `bridge.ts` had said the origin check was
useless here; it is not, it catches the *cross-origin* sender, and the two
halves do different jobs. Corrected to say so.

**A real failure found, and not papered over.** The round-trip test failed on
all six cases. The cause was happy-dom: it delivers `message` events whose
`source` is an `EventTarget` rather than the sending window, which no browser
does. The fix was to restore spec behaviour in the test environment, *not* to
relax the check, weakening a security check so a test passes is the wrong way
round. The real `fromThisPage` still runs and still decides.

**Checked in the built manifest**, not just in source: one `content_scripts`
entry, `matches: ['https://kona.example/*']`, `all_frames: false`,
`run_at: document_start`, and the dev origin correctly absent from the
production build.

**Left undone:** `app/src/storage.ts` has not been pointed at the bridge yet.
The client exists and round-trips; wiring the web app's library to prefer it
when the extension is present is the next step, and belongs with the Highlights
view rather than here.

---

## The library, and clearing the decks

### 3c and 3e, `f70615e`

Two settled decisions that had never been implemented.

**3c:** the extension's library, spaces and plans pages are gone: 4,698 lines
with their stylesheets. The extension's library page was already a browser tab
at a `chrome-extension://` address and the web app is a browser tab at an
ordinary one, so to the person using it nothing changes. What goes is a second
implementation that could come to disagree with the first.

**3e:** `host_permissions` is empty. A fresh install raises no warning about
anybody's site. **Verified in the built manifest**, not the source:
`host_permissions: []`, and the only content script is the bridge on Kona's own
origin.

That needed the chat adapters registered at runtime like every other site.
Which script owns which host lives in `core/sites.ts` under test, because this
is the part that fails quietly, ChatGPT handed the plain-page adapter still
highlights and stops understanding a conversation. One test covers a host that
merely ends in the right letters.

The soft switch went with it: `local:disabled-sites` was a second list that
could disagree with the browser's. One background test asserted the old
built-in filtering and now asserts the new truth.

### The Highlights view, `cb3a2f3`

The third piece of the loop, and the first screen to use the paper room the
token file has had since stage 0 with nothing rendering it.

17's three kinds of control in three places: the nav says where you are, the
search box spans everything, the chips stack. Rows are the shared `<Passage>`,
so the passage a person recognises in the panel is the one they read back here
Source Serif at 18px rather than Inter at 13.

`app/src/source.ts` decides where the library reads from: the bridge when the
extension is here, the app's own storage when it is not. One or the other and
never both.

**Checked in the browser** with four seeded highlights: the colour chip narrows
to one and unpicking restores four; a search for *osmosis* finds the one;
clearing restores four; the site chip finds the chatgpt.com one.

### Loose ends, this commit

`quote.ts` now says nine where it said seventeen, with the arithmetic beside
it. `SHIPPED_AHEAD` is deleted rather than deferred: 3c left it with nowhere to
be said. `conversationId` is deferred on purpose, it is the middle of every
storage key, so it is a migration rather than a rename, and `DESIGN-LOG.md`
now says so instead of implying it was forgotten.

`REVIEW.md` collects every decision taken without asking, grouped by what it
would cost to change.

---

## The rest of the in-page product

### The note editor, and two things that should not exist, this commit

The last of `src/ui/styles.css`, which is now deleted.

**The note editor** is rebuilt on the tokens as `Note.tsx`, and it lost half of
itself on the way: the old card carried the pens and Delete in its header, but
10c put both on the bar and the editor opens *from* that bar. Repeating them
was the same control in two places, one click apart, disagreeing about which
you pressed. What is left is what the editor is actually for: your words, and
your tags.

**Search in the panel was already decided against.** 15 says *no search in the
panel* in as many words. The palette had simply never been removed, which makes
it the third settled decision this rebuild found unimplemented, after 3c and
3e.

**The minimap had never been decided at all**, not in any of the three
documents, not on any board. 2j settles it: it goes. 2b settles three resting
states and a permanent fourth thing is not one of them; 2c says Kona is a guest
on every page, and a guest does not put two pieces of furniture in the room.

Removing both left the controller carrying their machinery: the search state,
the tick building, the viewport slice tracked on every scroll. All gone.

**Measured afterwards.** The in-page surfaces now declare **zero** values of
their own: `panel.css`, `bar.css` and `note.css` all read entirely from the
token file. Only the extension's own pages are left, `popup.css` at 21 and
`welcome.css` at 18. The build dropped from **548 KB to 468 KB**.

**A test environment finding worth keeping.** The click-away save could not be
tested until I measured when preact's effects actually run under happy-dom:
not on the render tick, and not on the next one: they need a frame, because
preact schedules on `requestAnimationFrame` and happy-dom backs that with a
timer. The test waits for one rather than guessing.

---

## Finishing the extension

### Welcome becomes About, and the last two stylesheets, this commit

**The main ability first.** The instruction was that it must never degrade, so
before changing anything more I checked what the rebuild had actually touched
in the matching core. `locate.ts`, `textIndex.ts`, `link.ts`, `pageUrl.ts`,
`order.ts`, `search.ts`, `retrieve.ts`, `tags.ts`, `text.ts`, **zero changes**
across the whole rebuild. `quote.ts` is a comment. `painter.ts` changed only
where its values come from.

That one exception had **no test at all**, which made it the only unguarded
place in the thing Kona exists to do. `tests/painter.test.ts` now covers it:
the rules it writes, the layers it registers, the ranges it hands over, that it
repaints from scratch so a deleted highlight stops being drawn, and that it
takes everything of its own away again. The CSS Custom Highlight API does not
exist in happy-dom, so the two globals are stood up thinly.

**Decision 4, built.** One place that changes role: Welcome once, About
thereafter, flipping on reaching the end rather than on being opened. The
background now asks the flag instead of the install reason, so a Welcome closed
halfway comes back: the phone analogy, where only setup that finished stops
returning.

The round trip is **done rather than described**, which is the part of 4 that
matters: pick a pen, select the passage, it is painted by the real
`HighlightPainter`; scroll away; find it again and it flashes where it was.
Every tool can colour text, so a page that stops at *you highlighted something*
has demonstrated a yellow background.

**Checked in a browser**, not only in tests: marking painted one range in
`kona-yellow`, the three steps advanced, *Find it again* put a range in
`kona-flash`, and finishing flipped the heading from *Kona* to *About Kona*,
dropped the ladder and the demonstration, kept the releases, and persisted.

The releases ship with the build (`src/core/releases.ts`), because 6 says a
Free install sends nothing anywhere and fetching a changelog would reveal that
somebody has Kona and when they opened it.

**3a is now finished for the whole extension.** Every stylesheet in `src/`
declares **zero** values of its own, and Kona's orange is one value living only
in the token source. `#c2410c` and `#fb923c` are gone from the extension
entirely.

The build grew to 584 KB because the extension's own pages now carry the
fonts. **Verified that did not leak into the content script**, no font
reference in any `content-scripts/*.js`, which is 3g holding.

---

## Archiving, the caps, and a regression

### Archiving and the two Free limits, `234a364`

Decision 10, and the shape is the whole of it: **archived is a filter on one
list, not a place.** A place has to be known about by everything, search
whether to look there, counts whether to count it, spaces whether to show it,
export whether to include it, and each is a chance for two surfaces to
disagree about where something is. A filter is known about by one list.

`Mark` gains `archivedAt`, absent until it happens, so every highlight ever
saved is already correct with no migration.

Both caps are per device, because Free has no sync and its counts are local
(10a). **Fifteen archived at a time**, a working set rather than a quota,
un-archiving hands the slot straight back, and reaching the cap never deletes
or un-archives anything on its own (7). **Five spaces, a hard five**, because
archiving a space is Pro and so nothing defeats it.

Bulk, because 10 says otherwise it is not a feature. Asking for more than there
is room for archives what fits and says so. The notice offers bringing one back
or Pro, with **no delete in it**, offering delete there teaches people to
delete when they meant to tidy.

**Two bugs, both found by driving it rather than reading it.**

The Archived view showed the *unarchived* rows: the filter's `useMemo` did not
depend on the view, so switching never recomputed. It looked entirely fine.

Then the counts disagreed with the data, storage held exactly fifteen archived
and the nav said six. Every save tells the store and the store tells the
library, so archiving fifteen starts fifteen reads at once; they do not return
in the order they went out, and an early one landed last and put a stale
library on screen. Reads are sequence-guarded now. That is the worst kind of
wrong, because the data was right and nothing looked broken.

### A regression I caused, and did not notice, `d7d4991`

Worth recording as a failure rather than a fix. When the rebuilt Highlights
view took the default route two commits earlier, everything in the old screen's
default branch stopped being reachable: the install prompt (24), folder sync,
the backup, the theme, and the **Android share target** (1h).

The share one was the worst. A share arrives on a plain URL with no fragment at
all, so it was landing on the library and capturing nothing, silently. It is
now recognised by what it carries rather than where it points, and checked
before any routing, because it is the one arrival that cannot say where it
wants to go. Settings and sync are reachable at `#/settings`, linked from the
nav.

**The lesson for the rest of the rebuild:** replacing a screen's route is not
the same as replacing a screen. Everything that screen was also doing has to be
found first. The next one to watch is Spaces, which is in the same file.

---

## Spaces

### Rebuilt as 20 settled it, `7571299`

**A space is a place to put highlights together. That is the whole of it.**
Everything else on that screen was what had quietly grown on top.

So findings and the write-up are gone from the view, because 20 took them out
of the definitions entirely: a finding was only ever a highlight with a note on
it, and the write-up was a second way to make a page 3d already provides,
shared spaces live on the web, openable by somebody who has installed nothing,
every highlight linking to the exact words. *That* is the document.

`Space` gains the `note` field it was supposed to have (1e), which the gap
table had been reporting as missing for a while. Spaces now lives **inside**
the library rather than beside it, which is 3f, the library is the place and
holds two views of what you keep.

That also avoided repeating the stranding mistake: nothing had to be re-routed
away from, because the library already owned the address.

**The five-space cap is enforced where spaces are made.** At five the button is
gone and the notice says what 7 says: delete one you have finished with, or
pay. Kona itself never removes or hides anything.

**Checked by driving it:** five made one after another, the sixth refused with
the wall, a space opened from the nav, and removing a highlight took the space
from three to two while the library stayed at twenty-one, the third verb
working, out of this space and nowhere else.

### `team/` is left alone, deliberately

3d says the Team demo **folds into** the web app rather than standing beside
it. Folding needs somewhere to fold into, and the web app has no shared spaces
none of Team is built, and it is frozen.

Deleting `team/` would therefore not be folding, it would be removing a working
demo and breaking five links on the landing page for no gain. The duplication
3d objects to (a third `memo.ts`, `types.ts`, `store.ts`) is real and is
**still there**, and it is the thing to fix when Team thaws, by building shared
spaces in `app/` rather than by deleting the demo first.

---

## Finishing the web app

### Settings, and every view a route, `e896da3`

Export is the part of this that matters, and decision 6 is why: Kona cannot
read your library, so if you lose every device the data is genuinely gone. A
file you keep is **the only backup that exists**, which turns export from a
courtesy into a safety feature, and nothing that is a safety feature goes
behind a tier. Free, always, both formats (14). Checked both: the backup
round-trips four out and four back, and the Markdown carries the passage and
the note.

**I nearly repeated the stranding mistake in the same week I wrote it up.** The
first draft of this screen replaced folder sync with a paragraph saying there
is no server yet. True, and it would have removed the only way a Free library
reaches a second device today. Folder sync is here, on the same
`useFolderSync`, saying plainly that it is not decision 6's hosted sync and
does not run itself.

**A bug the move exposed:** the nav said *Highlights* while *Settings* was
showing. The view was held in state beside the route, so clearing one did not
clear the other: and `replaceState` fires no `hashchange`, so the pane never
heard. Every view is a route now, which makes that disagreement impossible
rather than fixed.

### A share gets its own screen, `62bc20f`

`App.tsx`, `Spaces.tsx` and `app.css` are gone: **1,971 lines**, and the 27
values that were keeping two of the three oranges alive.

A share gets a screen of its own because a share has no route, a plain URL
with a query and nothing else, which is how it went unnoticed for two commits.
Recognising it by what it carries is now the first thing `main.tsx` does, and
the only thing left that is not the library. It keeps the adoption rule: a
phone shares in two goes, text then link, so a passage kept moments ago with no
page is waiting for this URL rather than being a second thing.

**The desktop app keeps its reason to exist.** Its whole purpose is handing the
library a folder source that is a real path rather than a handle the browser
may forget, plus the tray's sync-now. Both are threaded through `Library` into
`Settings` rather than dropped with the screen that used to take them. Frozen,
not broken.

**Measured:** the only stylesheets still declaring values of their own are the
landing page and the frozen Team demo. Everything in the extension and
everything in the web app reads from `src/design/tokens.json`.

---

## Contrast, and the listing

### Two contrast defects, `4ec23ed`

Both found by computing ratios rather than looking at them.

**The serious one was in the main ability.** A mark is transparent, so the words
end up sitting on the mark *and the page under it*, and the painter wrote dark
ink on every mark regardless. Over a light page that reads at 9.5:1 or better.
Over a dark one it lands on a dark composite and falls to **1.5:1**, which means
the highlight made the text harder to read than not highlighting it. That is
most documentation sites in dark mode and ChatGPT in dark mode, which is a lot
of where Kona is meant to be used.

Two inks now, and the painter asks the page, which the controller already knew.
Worst pen measured: 9.52 with the dark ink on white, 5.02 with the light ink on
near-black. A mid-grey page is the one neither can fix, and the light ink is the
better of the two there.

**The test that should have caught it measured the wrong pair**: the ink against
the pen at full strength, which is a dot in Kona's own rooms and not what any
word sits on. It composites the mark over a page now, both ways, and keeps the
broken case as a record so switching the ink back cannot look like a tidy-up.

**The second one was mine.** White on `--kona-accent` is 3.50:1 and fails AA.
The deleted stylesheet had said so in a comment; the knowledge went with the
file, and three filled buttons shipped at 3.50 before it came up again. There is
an `accent-fill` token now at 5.09:1, and the ratio is computed in a test rather
than trusted to a comment.

### The listing described a product that no longer exists, `6b650ea`

An audit of what a store submission needs, and most of what it found was copy.

The **permission justifications** named three host permissions that no longer
exist, the first thing a reviewer compares against the manifest, and said
nothing about the one content script that does. The **privacy policy** listed
data Kona stopped storing when 3e deleted the soft switch. The **landing page**
was still selling findings, write-ups and a citing memo, all of which 20
removed, and put hybrid search in the Free tier where 11 makes it Pro's. And the
**prices were wrong in both places**: `plans.ts` said Pro was $7 a month and
Team $14 a seat, where 8 settled $30 a year or $3 a month and left Team's price
open.

The pricing test caught half of this on me, which is exactly what it is for: it
compares the site against `plans.ts` and fails when the price of the product
changes in one place only.

`TO-PRODUCTION.md` is new: what is left, in the order it has to happen, with
what each piece costs.

---

## Where it stands

| | |
| --- | --- |
| Tests | 484 |
| `src/ui/App.tsx` | 766 → 279 lines |
| Removed | 4,698 lines of duplicated screens, plus the soft switch |
| Built | the token file, the passage core, the fonts, the panel, the bar, the note editor, the active space, the bridge, the whole library: Highlights, Archived, Spaces, Settings, the share screen, Welcome/About, archiving and both Free caps |
| Removed as decided | the extension's library, spaces and plans pages; the soft switch; the panel's search (15); the minimap (2j) |
| On the tokens | **the extension and the web app, entirely.** Only the landing page and the frozen Team demo still decide their own |
| Kona's orange | one value in both products; the stragglers are `site/` and `team/` |
| Not yet | `team/` folded in (3d), the landing page, the paid half |

**Still carrying the old sketch:** `team/` has not been touched, so 3d, one
web app, not two, is still only a decision. `app/`'s Spaces screen is still
the old one, and the dead library branch beside it comes out when Spaces is
rebuilt.

**Kona's address is `https://aniketpandey05.github.io/kona`**, which it has
been publishing to on every push the whole time, the placeholder was the only
thing missing. The bridge's content script, the Library button and the page
client all read `KONA_ORIGINS`, so a custom domain later is one line.

---

## Going back over the boards

Prompted by one question, *what about allowing the colour to create new
tints?*, which was fair: the rebuild shipped four fixed pens and called
decision 12 done. So this was a pass over every board in `design/mockups`
against what exists, and then building what was missing.

### The palette (12)

`src/core/pens.ts` is what a pen is; `src/core/palette.ts` is which pens you
have. The split matters: the first is about a colour on a highlight that was
made months ago, the second about the case you are marking from today.

A highlight's colour is a value now, `yellow` or `#14b8a6@45`. `Mark.color`
widened from four names to `PenId`, which is what let rule 4 be structural
instead of promised. The painter builds a layer per colour *on the page* as
the colours appear, since it can no longer know the list in advance.

Checked in a real browser and not only in tests, because this is the main
ability: on the harness chat page, marking with a mixed pen registers
`::highlight(kona--14b8a6-45)`, writes the matching rule, and paints.

Two bugs the work turned up.

The default pens were being derived from the dot value rather than read from
the token file. The boards draw the dot and the mark as two different values
(yellow's dot is `#eab308`, its mark `rgba(250, 204, 21, 0.45)`, a lighter
yellow), so deriving one from the other repainted every yellow highlight ever
made a slightly different yellow. `tests/painter.test.ts` caught it, because
it compares against the tokens rather than against the pens module. A test
that asserts a thing equals itself would have passed.

The library was reading its storage in two near-identical places, one in the
load effect and one for re-reads. Adding the palette to one left the nav
counting five pens beside a list of six. One function now.

### The Pens screen

Built from `library/Pens.dc.html`: the case with counts, *Also in your
library* for colours that outlived it, and the card you mix in. Two departures
from the board, both recorded in `REVIEW.md` with the reasoning, the opacity
ceiling and the flat previews.

The palette crosses the bridge (`pens` and `savePens`), so where the extension
is installed the Pens screen edits the list the bar in the page marks with. A
device with no extension keeps its own. Per device either way, because Free
does not sync.

### The account row (17a)

It said "Reading this device", which is the state the board rejects by name.
Rebuilt to the three the board draws. The folder sync hook moved up to the
library for it, since it allows one pass at a time and both the row and the
settings screen need its state.

### Decision 13, in place

One line on a row became the block the board draws, with the sentence that is
the decision itself. The library half of 13 is still not built, and `REVIEW.md`
says why: it needs stored state, and the risk is writing "rotted" on a
highlight that was only slow to load.

### Tags

Capturable since the note editor, readable nowhere. Search had been indexing
them the whole time, which made it worse: the only way to use a tag was to
remember it. The Main board's nav section is in, built from the tags the
highlights carry.

---

## Where it stands, after this pass

| | |
| --- | --- |
| Tests | 512 |
| Built this pass | the palette and the Pens screen (12), the account row (17a), decision 13 in place, tags in the nav |
| Verified in a browser | a mixed pen painting on a real page, the Pens screen adding and retiring, the retired-colour link into the library, the tag filter, the account row in all three states |
| Boards with nothing built | none in `library/` or `panel/`; the four phone boards are met by a breakpoint rather than a layout |
| Still not built | the library half of 13, `team/` folded in (3d), the paid half |

---

## The pass that closed the decisions

Read `DIRECTION.md` and `DESIGN-LOG.md` end to end against what existed, made
a list of what was decided and not built, and built it. What follows is that
list, and then what is left.

### The phone (22)

The bar is fixed to the foot of the screen. It was a comment in `Bar.tsx`
saying this needs an iPhone, which was true of *testing* it and not of
building it: the decision is settled and it is settled as something a desk can
draw.

One stylesheet rule at the panel's own breakpoint, not a second component. The
note card docks the same way, and the resting mark steps above the bar while
one is up, which a screenshot caught: the mark was sitting exactly on the Note
button.

Measured in the harness at 375×812: the bar spans 359 of 375 and sits 8px off
the bottom, the resting mark moves from 748 to 700.

### PDFs (16)

The menu was relaying to the content script, which cannot exist in a PDF
viewer, so the item did nothing on the one page it was most needed. It now
asks the page first and keeps the passage itself when nothing answers, which
covers every page Kona cannot run in rather than only the ones whose address
ends in `.pdf`.

### A highlight that cannot be found, in the library (13)

`landing: 'lost'` on the mark, written only where Kona knows. From the first
second for a PDF capture. From the page for an ordinary web page that has
settled and still does not hold the passage, and cleared the moment it does.
Never on a chat site: they render older messages only when you scroll to them,
so a passage further up the thread looks exactly like one that was edited
away, and writing *rotted* on that would be the main ability degrading
quietly.

### A picture is a highlight (18)

The largest of them. Right-click a picture and it is kept, with the bytes
copied rather than linked, because showing it later by its original address
would tell that host what you kept, every time the library was opened, for
Free users too.

- Scaled to 1400px on the long edge, written as WebP, under its own storage
  key so that reading a list of highlights does not drag megabytes with it.
- The caption, else the alt text, else the words nearest it become its
  searchable content. A picture with nothing written near it says so.
- Outlined in Kona's own layer from a rectangle recomputed as the page
  scrolls, because `::highlight()` takes text ranges and a picture is not
  text. Nothing enters the page's DOM, and the outline takes no clicks: a tap
  is hit-tested against the rectangle, so a link under a picture still works.
- Deleting the highlight deletes the bytes, and the undo window holds them.

Checked end to end in a browser rather than only in tests: kept from the
harness page, stored as WebP, outlined exactly over the image, shown in the
panel and in the library.

**One thing 18 did not foresee.** It assumed the bytes could always be had.
A cross-origin picture taints a canvas, and the browser then refuses to hand
the pixels over; a fetch can be refused as well. So there are two tries and
then an honest failure: the highlight is kept without the picture and says so
once, keeping the words that make it findable.

### Spaces (20, 1e, 1b)

- **A page you have not read yet.** Bare links live in spaces and never in the
  library. One says *read* once something on that page has been highlighted.
- **Order, delete, labels.** The order is two controls rather than a drag,
  since 2g settled that nothing here may need a pointer. Deleting says what it
  costs: the highlights are pointed at, not held, and they stay.
- **A defect found on the way.** The spaces screen wrote straight to the
  device on the grounds that the extension and the web app share one store.
  They do not: two origins, two stores, and the bridge between. A space made
  in the library while the extension was installed went where the panel could
  never see it, so setting it active while you read could not work. Spaces now
  go back through the source they were read from.

### The rest

- **Long passages (19).** The opening, with a way to open the whole out, in
  the rooms where the page may be gone. The panel clamps instead: the card is
  already the way to the whole of it.
- **The account menu (17a).** Saving a copy first and saying what it is for,
  settings, what's new, and the two offers that are only made when they are
  not already true.
- **What's new in the library (4, 24).** The same notes that ship with the
  extension, from the same file, so nothing is fetched to show them.
- **Delete in the library.** It was missing entirely: a highlight whose page
  was gone could be archived and never removed.

---

## Where it stands, at the end of the decisions

| | |
| --- | --- |
| Tests | 541 |
| Settled decisions with nothing built | none that a server is not needed for |
| Verified in a browser this pass | the phone bar at 375px, a picture kept and outlined and shown in both rooms, a page kept to read in a space, the space order, delete and undo, the account menu, What's new |
| Needs a server, so cannot be built | an account (5), sync and what privacy means then (6), two devices disagreeing (21), everything above Free (11) |
| Needs hardware | the phone bar in practice (22), and the iOS container (9, 9a), which needs a Mac and Xcode |
| Frozen by decision | Team (1f, 1g), and the Electron app |

---

## Saying coming soon where a server is what is missing

A server costs money and there is not one, so nothing above Free can be
bought. That was already true; what was not true was what the product said
about it.

### Three places offered a thing that cannot be had

The walls were the worst of them, because of where they are read. Somebody
who has just hit five spaces, or fifteen archived, is stopped and looking for
the way out, and both notices pointed at Pro as though it were there to be
bought:

> Five is as many spaces as Free keeps. Delete one you have finished with, **or
> Pro keeps as many as you like**.

25 is right that an upgrade belongs where the limit is felt and nowhere else,
which makes these the only two places in the product that name a paid tier,
and therefore the only two that can make this mistake. They now say what is
true: *keeping more is Pro, which is not ready to buy yet.*

Neither wall asserts it. Both read `CAN_BUY` in `plans.ts`, derived from the
`built` flags that were already there, so the day a tier ships, one line
changes both sentences rather than somebody remembering to.

**The account row said `Nobody signed in`**, which implies there is somewhere
to sign in. There is not: 5's account needs 6's server. It says *No account
yet*, and underneath, once, why.

### And the landing page claimed the paid tiers were running

> Both are built and running today, ahead of any way to pay for them.

Of Pro and Team, and it was reading off the half of each that is real. A
folder you already keep in step does carry your library between desktops, and
a space can be handed over as a file and come back with somebody's work in
it. But Pro also promised the phone, Safari, Firefox, sync with no folder to
arrange, and meaning from a model; Team promised a space that updates as
people type, permissions, vouched names and an admin console. None of that
exists, and *built and running today* covered all of it.

This is the same defect twice removed from this product already: a README
promising what was not built, and release notes still promising archiving a
version after it shipped. It is the third form of it and the most public.

Pro, Team and Enterprise all carry *Coming soon* now, and the fine print says
which half is built and that a server is what the other half is waiting on.

**One promise withdrawn rather than relabelled.** Pro listed *the desktop app,
which keeps that folder in step with its window shut*. The Electron app is
frozen by decision, and the reason given is that hosted sync closes the gap it
was filling, so that bullet was selling a thing nobody intends to finish. It is
gone from `plans.ts` and from the site, which `pricing.test.ts` checks are
identical line for line.

### What stops it happening again

Three tests, in the file that already guards the price against drifting
between the two places it is written:

- Every tier that is not built carries the badge on the site, and the built
  one does not. Flipping `built` now fails until the page is brought with it.
- The page does not say *built and running*.
- Nothing above Free can be bought, and both walls branch on `CAN_BUY`
  rather than writing their own sentence.

Checked in a browser, not only in tests: five spaces made and the wall read,
a sixteenth highlight archived and that wall read, and the account menu
opened on all three lines.

---

## A way to shut Kona up

> sometimes i select thing and i dont wanna highlight

Which is most of the time. People select text to read with, to copy, to
search, to keep their place on a long page, and Kona put a toolbar up for
every one of them. 2b already settled the same point about the panel, that one
which is always open is one that gets turned off for good, and a bar that
cannot be made to stop is the same mistake with a smaller surface.

Two answers, because there are two different wants underneath it.

### Escape, for the moment

The common case is not *turn this product off*, it is *not this time*. Escape
dismisses the bar and leaves the selection exactly where it was: Kona's offer
goes away, the words you were holding do not. Nothing brings it back until you
select something else, because the selection has not changed, so there is no
`selectionchange` to hear.

One branch in the key handler that was already listening.

### Off, for the afternoon

A real switch, in the popup, where the user asked for it.

**It is one boolean and not a list of sites, and that is the whole of why it
does not reopen 3e.** That decision gave up the per-site soft switch, and the
reason was specific rather than general: `local:disabled-sites` was a *second
list* of sites beside the browser's own, and the two could drift. Revoke a
site on the browser's extensions screen and Kona's copy never heard, so the
popup went on offering a switch for a site it could no longer touch. A single
`local:paused` has no list to disagree with. Which sites Kona may read is
still the browser's word alone, exactly as 3e left it; this says only whether
Kona is listening on the sites it is already allowed on.

**Off means off, and it costs nothing.** No bar on a selection, no resting
mark, nothing painted. It sets `enabled: false` on the controller, which was
already written and already correct, and had never been reachable: the flag
existed because taking a permission back tears the content script down, so
nothing had ever set it. Its own comment says *stop painting and show nothing,
but keep everything saved*, which is the right meaning of off for a product
whose job is keeping things.

Turning it back on resolves the marks against the page again, so the page
comes back as it was rather than needing a reload. The difference between a
pause and a reinstall.

**Watched, not read once.** The switch is in the popup, which is a different
page from the tab you are reading. Every open tab watches the key, so they go
quiet together rather than one at a time as you happen to visit them.

### A harness that was lying

`harness/popup.html` loaded `popup.css` and neither `tokens.css` nor
`fonts.css`: every rule, and none of the values they are written in. So
`--kona-space-10` resolved to nothing, the switches rendered as unstyled text,
and the one page with no other way to look at it showed a popup nobody would
ship. Same imports as `main.tsx` now, theme included.

### Checked

Six tests: the default is on, it round-trips, the watcher tells every page,
and the popup draws the right words both ways round, including the sentence
that answers the question somebody turning a thing off is actually asking,
which is whether their highlights are still there.

In a browser, on the harness blog page: the bar appears on a selection and
Escape takes it away while the selection stays; with Kona off, selecting
raises no bar, no resting mark is drawn, `CSS.highlights` holds nothing, and
the highlight is still in storage; turning it back on paints it again and the
resting mark returns.

---

## Dark, the way back to the spaces, and a tile

Three things reported from using it, and one found underneath the first.

### Dark mode was a control that did nothing

Settings had offered **Match the system**, **Light** and **Dark** since it was
written. Choosing one saved it and stamped `data-theme` on `<html>`, exactly
as intended.

Nothing read it. `tokens.css` had a single block, `:root, :host, .kona-tokens`,
with light values and no second set anywhere; the only `[data-theme]` rule in
the repository was in the landing page's own stylesheet. So the chips lit, the
attribute changed, and the library stayed cream. The same was true of the popup
and the welcome page.

That is worse than not offering it. A choice that visibly does nothing tells
somebody their eyes are wrong rather than the product.

**Sixteen tokens, at the document and nowhere else.** The paper surfaces, the
inks, the two lines, the dot, and the link, which in light is a dark orange
that disappears on dark paper. Written in `tokens.json` beside everything else
and generated into two blocks: `[data-theme='dark']` for a choice, and
`@media (prefers-color-scheme: dark)` scoped to `:root:not([data-theme='light'])`
for Match the system. The `:not()` is the half that is easy to leave out and
impossible to notice on a light laptop: without it, somebody who chose Light
is overruled by their machine every evening. There is a test for that case
specifically.

**The panel does not move, and that is the point of the selector.** 17 settled
that the panel is a dark slab over a white article and over a black one, so it
is the one surface in Kona that must not follow a preference. The dark blocks
are written against `:root` alone, never `:host` or `.kona-tokens`, which is
what the panel's shadow root wears. Checked rather than reasoned about: with
the operating system dark, the panel in the page still reports
`--kona-paper: #f8f5ee` and its slab unchanged.

`color-scheme: dark` goes in the same blocks, for the half we do not paint:
the scrollbar, the caret, and anything native a form draws.

**And a defect it uncovered.** The account row never declared a background, a
border or a font, so it had been wearing the browser's own button all along:
default grey, default border, default font, in the row meant to be the
quietest thing in the nav. Light paper hid most of it. Dark did not.

### The way back to all the spaces was a caption

> i have to click the space rather than spaces to make a new i have to go back
> to the all spaces

The nav listed **Highlights** and **Archived** as rows, then `SPACES · 3` as a
faint, tiny, capitalised heading, then the spaces. The heading was a link to
the all-spaces view the whole time, and it looked exactly like every dead
section label on the web: eleven pixels, uppercase, the faintest ink in the
palette, no underline.

So the only route to the view that holds **New space** read as decoration.
There was a `← All spaces` button inside an open space, which is a second way
to find something that should not have needed finding.

It is a row now, like the two above it, with the count beside it and the
current state when it is open. The spaces themselves are indented under it in
the quieter ink, which is what they are: a list inside that view rather than
more destinations beside it.

### The promotional tile

440×280, the one size the store shows beside a listing. Drawn in
`harness/tile.html` from the real mark and the real tokens and photographed by
the same script as the screenshots, so it cannot drift away from the product
the way an image exported once from a design tool does.

It carries one idea, which is all a tile seen at a glance can: a passage
marked, and landing back on the exact words.

---

## Two tabs of the same library, and the row at the foot of the nav

> the your name and you rbacup doesnt persist across different tabs an
> currently looks bad

Two things, and the first is bigger than the row it was noticed on.

### The store told one page and no others

`watch` in the app's storage was a set of callbacks at module scope, which is
one page. Every write called it, and every write reached only the tab that did
the writing. So a second tab of the library held whatever the store said when
it was opened and never heard about anything after that: a name set in one
tab still read *Your name and backups* in the other, a space made in one never
appeared beside the others, a highlight deleted in one stayed in the list.
The same store, two tabs, two answers, and no way to tell which was right
except by reloading.

**Nothing the browser gives you covers both halves.** Highlights and spaces
are in IndexedDB, which fires no cross-tab event at all; identity is in
localStorage, which fires `storage` in the *other* tabs by itself. So both are
wired:

- A `BroadcastChannel` carries every write, which is what reaches the
  IndexedDB half.
- The `storage` event is listened for as well, filtered to Kona's own keys,
  because an unrelated key moving on the same origin is not a reason to
  re-read a library. A null key is, because that is the whole store being
  cleared.

Neither fires in the tab that did the writing, so there is no loop, and
posting is wrapped because a channel on a page that is going away can throw,
while telling *this* tab must not be lost.

Checked with two real tabs open on the same library: a name saved in one
appeared in the other without a reload, and a space made in one took the
other's list from three to four.

### And the row itself

Two things, both visible in the screenshot that came with the report.

**It wrapped.** `Your name and your backups` is the right description and one
word too long for the width the nav gives it, so it broke onto a second line,
pushed the row past its 48px and left the disc floating against the first
line of two. It is `Your name and backups` now, with one line enforced rather
than hoped for.

**The empty avatar was a dashed ring.** The reasoning behind it still holds,
an empty outline is better than the initials of nobody, but at 28px a dashed
ring reads as something still loading, and on dark paper it reads as a spinner
that never finishes. A quiet filled disc says the same thing calmly.

---

## 1.4.1, and the order a release goes in

`v1.4.0` was tagged on the off-switch commit, and the dark palette landed four
commits later. The web library was fine, because Pages deploys from `main`;
the zip attached to the release was not, and the thing it was missing was
precisely the one somebody would notice first, an appearance setting that does
nothing.

Nobody would have found that by reading the diff. It took asking what the
*released artefact* contained rather than what the branch did, which is a
different question and the one that matters once something is tagged. A tag is
a photograph, and the thing being photographed kept moving.

So: 1.4.1, the same code with the palette in it, notes in both the file that
ships with the build and the one the release body is written from, and the
store listing pointed at the new zip.

While bumping it: `package-lock.json` still said `1.2.0`, two releases behind.
`npm ci` does not complain about the root version, so nothing had ever failed
over it and nobody had looked.

---

## Making a deletion stick

Of the things left that need no server, one was a defect and the rest were
tidying. This is the defect.

### An absence is not a fact

The folder merge takes the union of both sides and the newer copy of anything
they both hold, which is 21's *latest change wins* and is exactly right for an
edit. A deletion is not an edit. It is an **absence**, and an absence is
indistinguishable from a record the other side has not been handed yet, so the
merge did the only thing it could with it and gave the highlight back. Delete
on the laptop, sync, and the desktop returns it. Delete on both and a third
machine returns it to both.

A tombstone turns the absence into a fact with a time on it, which is the one
shape the merge already knows how to compare: *deleted at* against *updated
at*, newer wins. That also settles the case nobody enjoys writing down, which
is deleted here and edited there: **the edit wins if it came later**, because
21 chose the author's rule over my recommendation that a deletion must never
silently beat an edit. It is written down in a test by name, so nobody has to
guess afterwards which of the two was built.

### Three things that are easy to get wrong

**It stays version 2.** The tombstones are an optional field in the file, so a
copy of Kona that has never heard of them reads it exactly as before. Bumping
the version would make an older copy refuse a file it can in fact read, and
the two halves of this product update at different speeds: the web app
deploys the moment something lands, the extension waits on a store review. A
folder they share has to stay readable by both for as long as that gap lasts.

**The tombstones go back into the file.** Otherwise a deletion reaches the
second machine and stops there, and the third hands it back to both of them.
There is a test with three sides in it for exactly that.

**They count towards the signature.** A pass that learns of a deletion and
nothing else changes no highlight and no space, so without this the file is
not rewritten and the deletion never travels. The same signature is what stops
two sides writing at each other forever, and it now has to do both jobs.

**And they are forgotten after six months**, because a list that only grows
would carry every tidy-up you ever did into every sync file. The cost is
stated rather than hidden: a folder nobody has opened in six months will hand
back what you deleted, because by then nothing left knows you deleted it.

### A test that was lying by arithmetic

The first three attempts failed and the reason is worth keeping. The existing
sync tests use `100`, `200`, `900` as timestamps, which is harmless for marks
because nothing prunes a mark. A tombstone is pruned against the present, so a
tombstone at `500` describes something deleted in 1970 and forgotten long
before the test runs. The engine was right and the fixture was describing a
different universe.

### The tidying

`editFinding` and `removeFinding` went: decision 20 cut findings out of the
product and they had no caller anywhere afterwards, including in the tests. A
note stands where they were, because the next person will wonder why a space
still has `findings` on it at all. It has them because a space made before 20
does, and the merge has to be able to read one.

What was left alone, and why, is in the loose ends of `DESIGN-LOG.md`:
renaming `conversationId` is a wire break between an extension and a web app
that are expected to be different versions of each other for a week at a time,
so it is a sequence across two releases rather than a change.

---

## A page is called a page

The last loose end that needed no server. `conversationId` and
`conversationTitle` were what the code called a page, on an ordinary article
as much as inside a chat, because the chat sites came first and the word
stuck. 201 occurrences across 41 files.

### The reason it had waited was the wrong reason

What the loose end said: the name is the middle of every storage key, so
renaming it is a data migration. On a closer look the key is built from the
**value**, so the rename touches no key at all. What it touches is the shape
of every stored record, which a read-time shim handles, and `store.ts`
already carries one of those for the query-string migration.

The real blocker is the bridge, and it is sharper than the one written down.
3c put the library on the web, so the two halves update at different speeds:
the web app deploys the moment something lands on `main`, the extension waits
on a store review that can take a week. They talk in whole `Mark` objects. So
for a week at a time a new library is handing marks to an old extension that
will key its storage by the page each mark says it is on, and sending only
the new name files every one of them under `undefined`.

### Which makes it a sequence, and this is the first half

`paged` in `types.ts` fills both names from whichever one arrived, and every
door into the library goes through it: the two stores, the backup reader, and
therefore the bridge and the folder sync, which only ever pass on what a store
gave them. Inside, nothing reads the old names.

It fills both rather than translating, which is the decision that makes the
rest easy: a mark held in memory already carries what an older Kona needs, so
every path that saves one, to storage, to a file, or down the bridge, is
compatible without having to know it.

The second half is the next release and is one commit: take the two
deprecated fields off `Mark`, stop filling them, and go on reading them for as
long as a backup somebody kept might still carry them.

### Two things it turned up

**`isMark` in the backup reader would have insisted on the new name.** That
does not fail loudly. It drops every highlight in an older file and reports an
empty library rather than an unreadable one, which is the worst of both: no
error to chase and nothing left. It takes either name now, and there is a test
that reads a file written the old way.

**Six functions in `store.ts` take a `pageId` parameter**, which after the
rename shadowed the `pageId` *function* imported at the top of the same file.
One of them calls it, in the migration that merges duplicate pages. Nothing
broke, because the two are in different scopes, but the trap was one edit
away; the import is aliased.

### Checked where it actually matters

In a browser, not only in tests. A highlight was made the ordinary way, its
stored record was rewritten to carry only the old names, exactly as a Kona
from before this would have left it, and the page was reloaded: it is found,
located and painted, and written back carrying both names. The ability that
must never degrade does not.

---

## Three things you could see

Asked to look at the interface rather than at a decision, so this is what
measuring it turned up.

**The left column had three left edges.** The mark at the top of the library
sat at 32, the nav text under it at 36, the account row at the foot at 34.
Nobody could have named it and everybody would have seen it: a column whose
items do not agree about where they start reads as slightly broken without
ever looking wrong. All three are at 36 now, written as the sum of the nav's
own insets so that moving the nav moves the mark with it.

The first attempt at that fixed the desktop and broke the phone. The mark
heads the nav column above the breakpoint and heads the content below it,
where there is no nav, and those are two different edges. It is in a
`min-width` query now, which is the honest way to say *only where there is a
nav to head*.

**The popup kept two different times.** Two ruled sections in a 320px window,
with 24px of air above one rule and 32px above the other, because the second
was added later and guessed.

**And the store screenshots showed Kona marking text badly.** The harness
selects the opening of a paragraph to make its highlights, and it cut at 96
characters, which landed inside `n²` and inside *splits*. So the pictures a
reviewer sees first had highlights ending mid-word and panel cards reading
*Sparse attention spl*. It cuts at the last whole word now, which is both
what a person's selection looks like and what the product claims to do.

---

## The extension, gone over properly

Asked for the extension to be perfect, so this is a pass over the thing
itself rather than over a decision: every control in the page, with a
keyboard rather than a mouse.

### There were states the keyboard could not leave

The panel is `role="dialog"` and the × was the only way out of it. Worse than
that, while a bar was up Escape did nothing at all, so a highlight you had
tapped left you with a bar you could not dismiss and a panel behind it you
could not close.

It is a cascade now, innermost first, one press per thing: the note editor
answers Escape, then a bar over a selection or over a highlight, then the
panel. Press it three times from the worst case and you are back to the page
with the resting mark. The three live in three different files, which is
exactly why the order is worth a test rather than a comment.

**What it does not do is close everything at once.** One press taking away
two things is the behaviour people learn to distrust, so the panel's handler
simply does not run while something nearer is up.

### Focus was a different ring on every platform

The pens, the two tabs, the close button and the Library link had no focus
style at all, so a keyboard landing on them got whatever the browser draws.
The rules that did exist only brightened a border, which is also what hover
does, so focus and hover were the same picture and there was no telling where
you were.

One rule now, in `shadow.css` where everything the page UI needs already
lives: a two-pixel accent ring on every button and link Kona draws. The note's
field keeps its own accent edge, which is the same signal in the shape a field
wants.

The pens are the reason this mattered. Marking a passage *is* the product, and
it was the one control you could not see yourself land on.

### What the pass did not find

Checked and left alone: every control in the panel has a name a screen reader
can read, the pens are named by their hue as `DEFINITIONS` asks, the panel's
head is symmetric, and the welcome page's column is consistent. The slab is
unaffected by dark mode, which 17 requires and which was already true.

Not checked here, and worth a person: the packed extension in a real Chrome,
with a real permission grant. The harness runs the same components against a
mock of the browser, which is the right tool for everything above and the
wrong one for the install.

---

## Refining it

Another pass over the extension, this time through the states a panel spends
most of its life in rather than the one it is photographed in.

### A scrollbar nobody asked for

`.kona-panel-card` is `width: 100%` with twelve pixels of padding and a border
on top of it, and nothing in the shadow root had ever said `border-box`. So
every card was twenty-six pixels wider than the list holding it. The list
scrolls on its y axis, which means the browser gives it an x axis too, and the
panel grew a horizontal scrollbar.

It had been there the whole time and was invisible until the block for a
highlight whose page has changed, which is inset and so ran out of room
soonest. Five elements in that stylesheet already said `border-box` one at a
time; it is said once at the top now, so the next `width: 100%` is simply
right.

### A tab with nowhere to go

2f describes a pair, *This page* and the space, appearing together only when a
space is active. A single tab is not a pair. It was drawn anyway, so a page
with nothing kept on it showed a switch that did nothing, above a list it was
already describing, as the second thing in the panel. The count it carried is
on the mark the panel rests as.

The empty panel is 133 pixels tall now rather than 174, which is most of a
quarter of it that was saying nothing.

### What the pass cleared

The welcome page end to end: nothing overflows, the ladder reads, *What
changed* is showing 1.4.3 correctly, and the Teams section says plainly that
shared spaces are not built. The note card keeps its vertical resize, which is
right for a note and cannot push it sideways. The bar, the pens and the note
card are all unaffected by the border-box baseline, which was the thing worth
checking before shipping it.

---

## The panel opens from the mark now

Reported from the real extension, on a GitHub page, with a screenshot of each
state: the mark rests at the bottom right, and clicking it threw the panel to
the **top** right. On a tall window that is most of the screen, and the eye has
to go and find the thing it just asked for.

`.kona-rest` was anchored `bottom: 24px` and `.kona-panel` `top: 24px`. Nothing
decided that. 2h settles the horizontal inset and the height, and never names
an end; what it does say is that *the resting mark takes the same inset both
ways*, which is the sentence this keeps. The panel is on `bottom: 24px` now and
grows up out of where the mark was.

The max-height is untouched, so a long list still stops an inset short of the
top and scrolls inside, which is 2h's "as tall as its content up to the
viewport height less the inset at each end" measured from the other end.
Checked at 760px, where the panel sits in the lower half, and at 420px, where
it fills the window between the two insets and the list scrolls.

Below 840px it was already a sheet at the foot of the screen, which is what
made the top anchor look so odd: the phone had the right answer and the desktop
did not. That rule's `top: auto` was there only to undo the base, and went with
it.

### A flake caught on the way

`tests/escape.test.tsx` passed alone and failed with the other forty-five files
running: those assertions wait on a Preact effect, render then attach then
re-render, and that chain outran `vi.waitFor`'s one-second default under load.
Fixed rather than re-run, because a flake is worse than a failure: it fails in
CI on somebody else's afternoon, and teaches everybody to press the button
again.

---

## The round trip, on all four surfaces

Told to stop worrying about versions and go at the product, so this is the
core promise exercised rather than reasoned about: mark a passage, leave,
come back, land on the exact words. On an ordinary article, and on each of the
three chat adapters.

**All four work, on the copies of their markup kept in `harness/`.** This first
said *all four work* and stopped there, which is a claim about the live sites
and was never checked on them. By December the copies had fallen behind what
ChatGPT and Gemini serve. Each files under its own key, `marks:web:<url>`,
`marks:claude:…`, `marks:gemini:…`, `marks:chatgpt:…`, each paints after a
reload, and the panel row flashes the passage when clicked.

### What it turned up

A passage selected across a line break in the page was stored with the page's
own indentation inside it. On screen that never shows, because HTML collapses
whitespace. It shows where the text is treated as text, and the Markdown
export is where it bites: the export puts `> ` in front of every line, so the
second line kept its eight spaces, and four spaces inside a block quote is an
indented code block. A passage came out set in a monospace box.

The two capture paths disagreed, and the one that did not tidy was the
ordinary one. `captureSelection`, the right-click path for a page Kona cannot
run in, collapsed whitespace from the day it was written; the bar in the page
did `quote.exact.trim()`, which tidies the ends and nothing in the middle.
`wordsFor` in `image.ts` had a third copy of the same regex.

One `collapseSpace` in `text.ts` now, used by both capture paths. It is kept
apart from `cleanPassage` beside it, which also strips quotation marks and a
trailing ellipsis: that is right for a passage arriving from a phone's share
sheet and wrong for one somebody selected here, because if they drew the
selection around the quotation marks then the quotation marks are part of what
they kept.

**What is deliberately untouched is `quote`.** That is what the matcher
anchors on, and it stays verbatim. Checked in a browser rather than inferred:
after the change the stored snapshot has no newline in it, `quote.exact` still
does, and the highlight still paints and still comes back after a reload.

---

## Picking a colour and writing a note, together

> when i write a note it defaults to yellow highlight and not able to choose
> color similarly if i highlight with clicking color it wont be able to letme
> add note withhout selecting again

Two halves of one thing: on the bar over a selection, the colour and the note
were alternatives rather than steps.

**Checked the second half before changing anything.** Marking with a pen
closes the bar, and the route back is tapping the highlight, which 10c
settled and which turns out to work: it reopens the bar, with Note on it. So
that half is discoverability rather than a defect, and the quiet-after-marking
behaviour stays as 2e left it.

**The first half is a real one.** Note has to make the highlight before it can
open a note on it, so it has to choose a pen, and it chose `pens[0]` — the
first in the case, which is yellow until somebody rearranges them. Mark nine
things in blue and the tenth, the one you had something to say about, still
came out yellow.

So: **the pen you marked with last**, kept per device beside the case, because
Free does not sync and which colour you happen to be using is the most local
thing in the product. `penToUse` falls back to the first pen when there is no
memory yet, and also when the remembered one has been retired — 12 rule 4 says
retiring a pen repaints nothing, so a colour can outlive the case, and handing
it back here would put a pen in your hand you deliberately put down.

**And the case is in the note card now**, so the colour can be changed while
you write. It saves at once: the mark already exists, and nothing in that card
is a draft except the words.

### A test that stopped a bad idea

The first version also ringed that pen in the selection bar, so you could see
which colour Note would use. `tests/bar.test.tsx` failed: it asserts that no
pen is ringed before anything is marked. It was right. On the bar for a
highlight you already made, a ringed pen means *this is the colour it is*;
ringing one over a selection to mean *this is the colour Note would use* gives
one mark two meanings. Dropped, and the comment where it would have gone says
why.

---

## One click to change the light

> make the ui bettter rightnpow if i have to switch light to dark or dark to
> lgiht i have to click 2 buttons also simplify ui experinece and make the ui
> better

**The switch is in the header now.** Light and dark used to be two of three
chips under Appearance in Settings, so changing it was: open Settings, find
the row, pick the chip, go back. Three of those four steps are the price of
keeping the switch somewhere other than where you are.

Settings keeps *Match the system*, because that one is a preference about
preferences and belongs with them. The header holds the other two, as one
button: a moon on light paper, a sun on dark.

**What the button reads is what is on screen, not what is stored.** Those are
different whenever the choice is to follow the system. Flipping the stored
word would turn `system` into `dark` on a dark phone, which is a click that
changes nothing at all, so `flipTheme` asks `effectiveTheme` what is actually
showing and names the opposite of that. `tests/theme.test.ts` is six tests and
that is the one it exists for.

The choice had to move up out of Settings for the two to agree: it lives in
`Library.tsx` and Settings takes it as a prop. A system change while *Match
the system* is chosen redraws the icon too, through `watchSystemTheme`, since
the switch has to keep telling the truth about a thing it does not control.

### Two fewer things on an empty library

**The filter row is gone until there is something to filter.** A library with
nothing in it was showing *Colour, Site, When, Select* directly above the
sentence saying there is nothing kept yet. They are shown once anything is
shown, and also while a filter is on even if it matches nothing, so a search
that empties the list keeps its own way out.

**On a phone the switch shares the first row.** The header wraps when the
search cannot have its width, and the switch comes after the search in the
DOM, so it took a third row and sat there alone. The search is ordered last
instead: the bars, the mark and the switch on row one, the search beneath.
Two rows for four controls instead of three, measured at 420px.

---

## Two of the three rooms were not following the choice

Going over the switch turned up something worse than the two clicks. The
notes for 1.4.1 say the choice changes "the library, the popup and the welcome
page". The library was true. The other two were not.

**The popup applied a key nothing ever wrote.** `src/core/theme.ts` has
`loadTheme`, `saveTheme` and `watchTheme` over extension storage, and the
popup reads all three on open. Nothing in the extension has ever called
`saveTheme`, so the stored value was always absent, which resolves to
`system`. The popup followed the OS and nothing else, and no amount of choosing
Dark anywhere could reach it.

**The welcome page did not read it at all.** Its `main.tsx` imported the
tokens and rendered. Two lines missing, and it was the one room of ours that
stayed cream whatever you had chosen.

So this is the fourth time a shipped claim has run ahead of the build, and the
three before it were caught by reading the copy. This one was caught by asking
what writes the key the popup reads. Worth keeping as a habit: for any
preference, ask who writes it, not just who reads it.

### The fix, and why there are two preferences

**The popup is where the extension's choice gets set.** It is the only page of
ours that is always one click away, so the switch goes in its title row, and
writing it repaints the popup and the welcome page together through
`watchTheme`.

It is a *separate* preference from the web library's, and it has to be. The
library's choice is `localStorage` on the library's origin; no extension API
hands a web page's storage over, and inventing a bridge message to keep two
theme keys in step would be plumbing for a preference. Two surfaces, two
switches, each honest about itself, and Settings now says so in a sentence
rather than leaving somebody to work out why their popup disagrees.

**One copy of the logic.** `effectiveTheme`, `flipTheme` and
`watchSystemTheme` moved to `src/core/showing.ts`, which is deliberately not
`theme.ts`: that file reaches for extension storage through `#imports`, and the
web library cannot import it at runtime. Arithmetic over `matchMedia` in one
file, storage in two, and `src/ui/ThemeSwitch.tsx` draws the button for both
homes with only the class name differing.

`tests/popupTheme.test.tsx` renders the real popup and clicks the real button,
including the case the old code could not have passed: a fresh install on a
dark phone, where one click has to mean light.

---

## The library, gone over as a design

> make the ui professional and clean

The one-click switch was a mechanism, and fixing a mechanism is not the same
as looking at the screen. This is the looking, done with twelve real
highlights in the library rather than against the empty state, because an
empty list hides every problem a list has.

### What the row was actually doing

`.lib-row` was declared twice, three hundred lines apart. The first gave it
padding and the hairline under it. The second, written later for the checkbox
that appears while you are selecting, made it a flex container. Nobody meant
the second to change the first, and it did: the line saying where a highlight
came from stopped sitting under the words and became a column beside them,
about 150px wide, while its own `padding-left: 24px` went on describing the
layout it no longer had.

What that looked like, measured rather than guessed: the line was 36px tall on
one row, 66px on the next, depending on how long the domain was, with
`Archive` and `Delete` wrapping to wherever there was room. Four ragged lines
in the worst case.

So: the passage and its line stack in a column of their own, the row is a flex
container for the checkbox and nothing else, and the line is one line, with
where it came from reading from the left and the two controls at the right
end. Every one of them is now 24px, and the passage, the note and the line all
start at the same x.

**What I did not do.** The obvious way to quieten two controls on twelve rows
is to reveal them on hover. There is a comment in this very stylesheet
explaining why not, and it is right: 10 wants archive at least as easy to
reach as delete, and a control revealed on hover is invisible at a glance on a
desktop and absent altogether on a touch screen. They were never too loud.
They were in the wrong place.

### The rest of the pass

**The dropdowns were borrowed from another program.** Site and When are
`<select>` elements wearing the pill class, with no `appearance: none`, so
they kept the platform's arrow and the platform's metrics while standing
between the colours and Select. Flattened, and the chevron is drawn here, on a
wrapper, in the page's own ink. All four controls are 34px now.

**A note is an edge, not a fill.** The note's background was three values off
the paper, so what it really contributed was a rounded right-hand corner that
made it look like a disabled input. `passage.css` already made this call for
the panel, in those words: a filled note there "reads as another card". It
reads as one in the library too, now the row has a hairline of its own.

**A tag is a filter, not a place.** Eight of them at the same size and weight
as Highlights, Archived and Spaces made the sidebar read as eleven equal
choices. Smaller and shorter.

**A space is one object.** The reorder arrows and Delete sat outside the
card's border, in the gap between one card and the next, aligned to nothing.
The frame moved to the item that holds the card, and they are a footer inside
it.

**On a phone the line wraps instead of truncating.** It truncated by exactly
one pixel at first, which cost "go" off "ago". Worse, the thing being cut on
the row that had one was `page has changed`, which is 13's whole word to the
reader about a highlight that has lost its landing. A second line costs less
than a fact.

### A test for the thing that caused it

`tests/oneRulePerThing.test.ts` fails if a selector is declared twice in the
same block. Not across blocks: the same selector at the top level and again
inside the phone's media query is how responsive CSS is written, and keying
only on the name made the check fire on eight innocent rules before it found
anything real. Keyed on the block, it found two more of the same accident:
`.lib-acct:hover` declared twice with identical contents, and `.lib-nav-foot`
split across thirteen hundred lines, one half giving it the sidebar's footer
and the other the positioning the account menu opens from. Both merged.

This is the kind of defect that is invisible in a diff, because each rule is
correct on its own. It is only visible on the screen, or from here.

---

## The surfaces over somebody else's page

> Keep going

The library had been gone over, so this is the other three: the popup, the
panel, and the note card. Looking at them in a real browser with real
highlights in them, the way the library pass was done, turned up something
that is not a design problem at all.

### Two bars, in the same place

Select a passage you have already highlighted, and Kona draws two bars on top
of each other. Measured: 257px of bar from x=335, 185px from x=496,
overlapping for 96 of them, 2px apart vertically, both at `z-index:
2147483647`. What the reader gets is a single mangled control with **Note** on
it twice and a **Delete** between them.

It needs one gesture on anything already marked. A triple-click: the first
click lands on a highlight with nothing selected, which opens that
highlight's bar (10c), and the selection that follows opens the selection bar.
Nothing closed the first. A click and then a drag does it too.

`panel.css` already knew there were two bars and said so in a comment about
`:has()`: *the selection bar before it, the bar for a highlight you tapped
after it*. It knew they could both exist. Nothing anywhere said they could not
both be on screen.

Both states are true at that moment, so hiding one in the view would be a lie
about which. The selection is the newer intention and wins, and
`cardAfterSelecting` is where that is said, with `tests/twoBars.test.ts` on
it.

The note card is left alone there, and the comment I first wrote said why: it
holds a draft. That reason was wrong. `Note.tsx` already saves on any
mousedown outside the card, deliberately, with its own comment about losing a
sentence being the worst small failure the screen has, so the pad closes
itself before a selection can ever be captured. The guard stays as the belt to
that braces; the comment now says that rather than claiming work it does not
do.

### The popup

**A long site name ran off the end of the window.** `a-fairly-long-subdomain.engineering.example.co.uk`
was legible as far as `example.co`, through the card's right border and past
the window's padding. A flex item is as wide as its content unless told
otherwise and a hostname has nowhere to break, so the fix is `min-width: 0`
and a word break. The permission is granted *for that name*: it is the last
text in that window that may be cut off.

**Three boxes, two of them switches.** The Library button was the same width,
fill, border and corner as the two switch cards above it, 43px to their 42,
and the line saying what is behind it was centred under the box while the
other two hints sat left: three boxes and two text alignments in a 320px
window. The hint moved inside the button and the button lost its box. The
subject of the popup is the permission at the top; a door should look like a
door.

While I was in there, `.pop-pause` and `.pop-open` were two rules with three
identical declarations, which is how they had come to disagree about the
rhythm in the first place. One rule.

### The panel

**"Put highlights in a space" was a button the width of the panel**, directly
under the name and directly above the list, although the rule that draws it
has said *only the quiet way to make one* (2d) since it was written. An offer
of a feature standing in front of the thing you opened the panel to read. The
words and the position are unchanged; the box is gone, and it starts on the
same 12px as the cards so the panel has one left edge.

**A tag you have not typed yet now looks like one.** On a highlight with no
tags the note card showed *Add a tag…* with nothing around it, and whether
that was a label, a heading or somewhere to type was anybody's guess. A dashed
pill beside the solid ones reads as the empty slot it is.

### The same test, pointed at the rest of them

`tests/oneRulePerThing.test.ts` had been reading the library's stylesheet
alone, because that was where the damage was. Pointed at all fourteen, it
found the same accident on the landing page: `.get .act` was told to push
itself to the bottom of a download card in one place and to be a wrapping flex
row 200 lines down. What the buttons actually did was the sum nobody wrote,
and they stacked only because they were separately told to be 100% wide, so a
row that cannot fit two items is a column with a row gap. Said once now, as a
grid, and every button is in the same place to the pixel.

It also found `--hl` declaring a theme in a second place: three `:root` blocks
mirroring the three at the top of the file, to add one colour. A token belongs
with the tokens.

The walk has a test of its own asserting it reads more than ten files and
names three of them, because a sweep that quietly finds nothing would pass
while checking nothing.

### And the dashes

Six left, in comments rather than in anything a reader sees: `panel.css` twice,
then `bridge.ts`, `palette.ts`, `passage.css` and the app's own `bridge.ts`.
Four had escaped an earlier sweep by sitting at the end of a line, where a
search for a dash with a space on either side does not reach. The two font
licences keep theirs, because they are not mine to edit.

---

## Taking the account row out

The row at the foot of the library nav was an account row with no account
behind it: a circle with your initials, the words *Your name and backups*,
and a menu that had to open by saying it was not what it looked like.

> Nothing to sign in to. An account would only be for keeping your devices
> in step, and that sync is not built yet.

That paragraph is the whole case against the row. It was written because the
row needed it, and a control needing a sentence that begins *this is not*
has already failed. 17b records the reversal.

### What was underneath

More than it looked. `saveMe` was the only way to set a name, and setting a
name was what made the ECDSA keypair of `identity.ts`; clearing the name
deleted the key. The key is what `spaceSign.ts` uses so a space coming back
can prove a contribution is really yours.

So the first read was that removing the row would take shared-space signing
with it. Grepping it settled the question the other way: `spaceSign.ts` was
imported by its own tests and by nothing else, in either half of the
product. The signing was designed and never wired, which is exactly what 1g
says about Team. The name reached `fileIntoActiveSpace`, where it set
`space.people` and `space.gathered`, and that parameter already defaulted to
null. The cost of removal was real but small, and it is written down in 17b
rather than left to be rediscovered.

### Where the menu went

Nothing in it was dropped. Two were places, so they are rows in the nav now,
under Pens: Settings and What's new. Saving a copy was already in Settings.
The install offers of 24 moved into Settings too, which keeps what 24 asked
for, one place rather than a banner, and the browser still withdraws the
offer once it is taken.

The amber state outlived the row. 23 allows no notifications at all, so a
sync that stopped still has exactly one route to the person; it is now a
line under the Settings row, next to the controls that fix it.

### The backup format did not change version

A backup carried the name and the private key. It no longer does, and the
field is typed `never` with a note. An older file still reads: its identity
is dropped rather than refused, which a test now covers. Bumping the version
would have made older copies of Kona refuse files they can in fact read, and
the two halves of the product update at different speeds.

---

## Alt-click takes the paragraph

The ask was a lasso: draw around some paragraphs and keep what falls inside.
26 has why that is the wrong literal feature and why hit-testing blocks is the
right one. What is worth recording here is what the harness said before any of
it was built.

### Triple-click already did half of it

A browser triple-click selects a paragraph, and Kona already raised its bar
when it did. So the gesture was not a missing capability. Highlighting that
paragraph in the harness and reading the mark back out of storage showed what
*was* missing:

```
exact:  "...so most tokens only talk to their neighbours.\n      \n      "
prefix: "the work.\n      \n      \n        "
```

The range runs past the closing tag and picks up the indentation between two
blocks. `collapseQuote` trims and collapses before matching, so this never
stopped a highlight being found again.

**And the claim written here next was wrong, which the next build found.** It
said the untrimmed range showed up in the library and in the Markdown export.
It does not: both of those read `snapshot`, which is `collapseSpace` of the
exact, and a text fragment link goes through `cleanPassage`, which collapses
too. Measuring the painted rectangles for a triple-click and for an Alt-click
over the same paragraph gave the same four rectangles to the pixel. Nobody
could ever see it. What the trimming is actually worth is one narrower thing:
a stored quote carrying page indentation misses the literal match and falls
through to the whitespace pass on a copy of the page wrapped differently. The
gesture's case is the click count, and the run in 26a.

The same paragraph, after: 215 characters instead of 217, clean at both ends.

### It sets the selection and stops

`selectWholeBlock` puts the range into the window selection and calls the
ordinary `captureSelection`. Everything after that, the bar, the pens, the
note pad, the active space, what gets stored, is the path that was already
there. Two ways in, one way through, so the two cannot drift apart.

`blockAt` and `rangeOverBlock` are in `src/core/block.ts` with no DOM
assumptions beyond a node and a root, which is why 13 of the tests are plain
assertions about ranges and the controller needed none.

### What the design skill found

Vercel's Web Interface Guidelines, run over the touched files. Four findings,
all fixed:

| Where | What |
| --- | --- |
| `bar.css` | no `touch-action: manipulation`, and the bar is a tap target drawn inside a page whose viewport meta Kona does not control |
| `panel.css`, `note.css` | transitions with no `prefers-reduced-motion` guard, while `site.css` has honoured it in three places from the start |
| the gesture | nothing in the product said it existed |

The last one is why the welcome page now names it, and why the demo passage
answers Alt-click as well as a drag. A page that teaches a gesture it does not
itself answer teaches that the gesture is broken.

It also flagged the gesture as having no keyboard accelerator. Left as it is,
with the reasoning in 26: the paragraph is reachable by drag and by
triple-click, so nothing became unreachable, and a letter-key shortcut inside
a content script that runs in ChatGPT would steal keystrokes from the thing
people are typing into.

## A run of paragraphs

26 left multi-paragraph as the next increment: Alt-click a second paragraph
and take everything from the first through it. This is that, and again the
useful part is what was measured rather than what was reasoned about.

### The race that did not happen

Growing a run means remembering which paragraph it started from. The obvious
place to forget that is `clearSelectionDraft`, which makes the rule the one
already on screen: while the bar is up another Alt-click grows the run, and
once it is down the next one starts again. The worry was ordering. A mousedown
collapses whatever is selected, and if a capture ran on that collapsed
selection *before* the click handler, the draft would be gone and the anchor
with it, so every second Alt-click would silently start again rather than
grow.

Instrumenting the harness page settled it in one click:

```
mousedown bar=1  mouseup bar=1  click bar=1  selchange/live bar=1  timeout0 bar=1
```

The `setTimeout(0)` that mouseup schedules lands *after* the click handler,
and no collapsed-selection capture runs in between: the bar is up through the
whole gesture. Tying the anchor to the draft is safe, and the more fragile
designs it would have taken to guard against that race were not needed.

### What it does, measured

| | |
| --- | --- |
| Alt-click a paragraph | 128 characters, clean at both ends |
| Alt-click a list item two blocks below | 246, same opening |
| Alt-click the list item between them | 181, the far end moved back |
| Alt-click the paragraph it started from | 128 again |
| plain click, then Alt-click the lower one | 64: the run had ended with the bar |
| then Alt-click upwards to the paragraph | 246, identical to going down |

Marking the three-block run stored 250 characters, opening on `A process has
its own memo` and closing on `locks around shared data.`

### The rough edge that is not this gesture's

A run across a list reads `contained.Threads` in the library, because that
list's markup has no whitespace between its items and `buildTextIndex`
concatenates text nodes. A drag across the same two items has always read the
same. Fixing it means a separator between blocks in the index, which moves
every stored offset and leaves every existing multi-block quote failing both
the literal match and the whitespace one. That is the main ability getting
worse for a cosmetic gain, so it stays, written down in 26a rather than
quietly.

### The welcome passage is two paragraphs

The step beside it names the run, so the demo has to answer the run. It keeps
its own anchor the way the controller does: 329 characters painted after the
first Alt-click, 482 after the second.

---

## Three things the list was not saying

Asked to make the library prettier, scoped to the library and to stay inside
the design. The useful part of that scope is that it rules out the move you
reach for first. Two of them, here.

**What the file had already said no to.** The row controls looked like the
obvious win: Archive and Delete on every row at once, twelve times down the
page, reading as a list of controls rather than a list of passages. The
standard fix is to hide them until the row is hovered, and the guidance Kona
keeps for exactly this question hands you the pattern with the touch and
keyboard cases already answered. The comment above that rule says not to, and
gives the reason: 10 wants archive at least as easy to reach as delete, and a
control revealed on hover is invisible at a glance even on a desktop. The rule
underneath it was already doing the real work, which is to colour them quietly
and bring them up when the row is reached for. Nothing to do. Reading the file
is what stopped a decision being reversed by someone who had forgotten making
it, which here was me.

**The pen, as a rail.** In the panel the pen is a dot and that is right: one
passage is in front of you and the colour has only to say which pen made it. A
library is a column of thirty, and there the colour is what you read *down*,
which wants a line and not a point. Nothing new was invented for it. The size
is the variable `passage.css` already exposes for a room to override, which is
the same mechanism the slab uses, so the change is three declarations and the
component is untouched. Set in two places on purpose: on the passage, to beat
the component's own value inside its own subtree, and on the row, because the
line saying where a highlight came from reads the same variable to work out
its indent and has to keep starting under the words.

**A link that admitted to being one.** The passage in the library is an `<a>`
and said nothing about it: pointing at the one thing on the screen that goes
somewhere did not change it, and focusing it drew Chrome's own ring while the
theme switch drew Kona's (this first said the pen squares and the row controls
did as well, and they did not until 17 December). It now draws
Kona's too. The hover went on the row rather than on the words, because the
passage fills its row and two overlapping hover states say the same thing
twice. An underline was the other option and is wrong here: a passage is four
lines of serif prose, and underlining the whole of it on the way past turns a
library into a page of hyperlinks.

**A hover that reads on both papers.** The row had no hover at all, so the
tint had to come from somewhere, and `--kona-paper-sunken` was what this app
used everywhere else for it. Measured against the two papers it is five values
from the dark one. Against light paper it reads; against dark it is
decoration. The ink at five per cent moves the right way in both without
either theme being named: lighter where the ink is light, darker where it is
dark. The nav rows were on the same token for the same purpose and got the
same fix, so the two hovers in this app are one rule.

*Corrected 17 December.* This said nothing moved. The words did: they sit ten
pixels further left than before and run twelve wider, because the rows gained
room for the tint and the list was pulled back out by more than the passage
was pushed in.

What this pass did not touch: no token changed, no decision changed, and the
DESIGN-LOG has nothing new in it. One file, and most of the diff is the
argument rather than the rules.

## The same pass over the slab

The panel and the bar, after the library. Less to do than expected, and the
reason is worth writing down: `shadow.css` rings every button and link in the
shadow root in the accent, so the whole surface already had the focus
indicator the library was missing. What it did not have was the pointer.

**The pens gave nothing back.** Four circles, the most-pressed controls Kona
has, and hovered and not hovered were the same twenty-three pixels of colour.
On a bar that appears over somebody else's page, where nothing around it is
Kona's and the thing is gone again in a second, that is the worst place in
the product to be silent. They now take a soft halo outside the circle, and
go in under a press.

Growing the pen was tried first, and the file had already answered it. The
rule two lines above says the in-use pen is *ringed rather than merely
bigger, so it reads as a state and not as the colour being slightly
different*. On screen it was exactly that: thirteen per cent of twenty-three
pixels is three, and three pixels reads as "is that bigger?" rather than as
an answer. The halo went outside rather than on the edge for the same reason
in reverse: two pixels of ink on the edge is already the pen you are marking
in, so a hover that borrowed the shape would say "this is the one" about
whichever pen the pointer happened to be over. Outside and soft against
inside and hard, and the two compose: the in-use pen hovered shows both.

**The panel's other tab had nothing either.** A pill with a border and a
pointer cursor that looked the same on and off. In a two-tab row that means
the only one you can act on is the only one that never answers. It takes the
lift `note.css` already gives its tags, because it is the same object.

**And one hard-coded white.** `.kona-bar-action` hovered to
`rgba(255, 255, 255, 0.06)` in a file that is tokens everywhere else. It is
the slab's own ink at six per cent now, which is the same quantity and the
same sentence the library's rows say. The action also has a press, deeper
than its hover, which it did not before.

What was left alone, having gone and looked at it. The note's field drops the
focus ring for a one-pixel accent border, which on paper is the weaker thing
and on screen is a whole box edge in orange that nobody could miss. The
note's pens hover by fading up from 55%, which the bar's pens cannot copy
because the bar draws its pens at full strength by rule. And the quiet line
offering a space is quiet on purpose, with three paragraphs above it saying
why.

One accident caught by its own test on the way: the transition belonged in
the rule that decides what a pen is, and had been written as a second
`.kona-bar-pen` eighty lines below the first. That is the exact shape
`oneRulePerThing` exists for.

## The last two rooms

The popup and the welcome page, which are the two surfaces somebody meets
before they have ever used Kona: the popup is where the permission is granted
and the welcome page opens by itself on install. Both are Kona's own paper,
and neither had had this pass.

**The permission row said nothing when pointed at.** The whole row is the
label, so the whole three-hundred-pixel band is the target, and the only
thing that looked clickable was the switch at its left end. Nothing in this
window matters more: until that switch is thrown Kona does nothing at all on
the page behind it. People aim at the switch because the row never told them
they did not have to. It lifts now, the ink at five per cent mixed into its
own raised fill rather than laid over it, because unlike the library's rows
this one has a fill to mix with.

**And the same `--kona-paper-sunken` hover, in the same shape.** The popup's
Library row had it too, and against this window's dark paper it is the five
values it was in the library: a hover you had to go looking for. Same fix,
and now the popup, the library and the slab all say it the same way.

**The welcome page had one hover rule in two hundred and thirty-nine lines.**
Its pens come up to full, which is what `note.css` does with the pens in the
note pad and the right answer for the same reason: they are faded at rest, so
the fade is what there is to answer with, and the ring still says which one
is chosen.

The button was the interesting one. Brightening the fill to `--kona-accent`
is the obvious hover for an accent button and is the one thing this button
must not do: the fill is a separate token from the accent *because text sits
on it*, and `--kona-accent-fill-ink` on the brighter value drops under the
contrast a line of normal text needs. A hover that makes the words harder to
read is not a hover. So the colour does not move at all and a ring answers
outside it, which is the shape the bar's pens already use for the same
sentence. The press goes in by two per cent.

**And Kona's ring, on a page that had Chrome's.** `shadow.css` has ringed the
whole content-script root since it was written and the library's passage got
it earlier today; this page had nothing of its own, so what a keyboard saw on
the one page the extension opens by itself was the browser's ring rather than
Kona's. One rule for every button and link in the page rather than four
named ones, because there is no control here where a ring would be wrong, and
the version that names each one is the version where the fifth control added
next year is the one with none.

Both files also got the reduced-motion block the slab's three stylesheets
have had all along. The popup's switch knob and the welcome button's press
are the only two things in either page that actually travel.

## 1.8.0, after reading all of it

*17 to 19 December.* No new feature asked for this. It came from going through
the whole product, trying each thing it says it does, and fixing what did not
hold. `RELEASE_NOTES.md` says it for somebody who uses Kona. This is the part
that matters to whoever builds next.

**The panel was open to the page it was on.** The layer sat in an open
shadow root under a fixed name and acted on clicks a script had made. It is a
closed root now, under a name picked afresh on every load, and only trusted
events count. `scripts/smoke.mjs` keeps a hostile page for it.

**What that did not close**, measured and not guessed: `window.find` reaches
text in a closed root, so an open panel can be read by the page it is on, and
a listener on the window from before Kona started hears what is typed in a
note. `user-select: none` was tried and did not stop the first. The way to
close both is an extension frame, which is in `TO-PRODUCTION.md`.

**A highlight placed wrongly is worse than one not placed (13, 19).** The
matcher had two ways of being wrong: the same words somewhere else, and a
paragraph that only resembles the one that was removed. Words found with less
than half of what surrounded them are now doubted and looked for again before
anything is painted. On old and new revisions of eight real pages, wrong
places went from 30 to 14 over three years and from 8 to 1 over one.

*Left:* the thresholds were fitted on those eight pages. A near copy of a
paragraph that has gone can still be taken for it.

**A link that cannot be aimed is not aimed.** The old links cut words in half
and missed about half the time. Links carry words worked out from the page
while marking. For a highlight from before that, whose words turn up all over
a page, the link opens the page: 2 of 455 old ones open at the wrong words,
where 13 did, and 33 open with nothing lit, where 18 did. Of 435 made now, 422
opened on the passage, 13 near it and none in the wrong place.

**Looking for what is not there has a budget.** An approximate look reads the
whole page, and a page with a clock on it asked for one every second. Looks
come in short slices with rests that grow with what they cost, and never again
on a page that has not changed. `LOOK_SLICE_MS` and its neighbours in
`controller.ts`.

**Two libraries (3c, 3e).** Restore and folder sync wrote to the web page's own
storage, which is empty wherever the extension is. Both go through the bridge.

**Chats.** ChatGPT and Gemini have moved their markup, and the adapters read
old and new. The fixtures in `tests/support/chatPages.ts` are written by hand
from other people's measurements. **No live account has been tried.**

**The keyboard.** `src/ui/focus.ts` holds one rule: when a thing closes, the
keyboard goes back where it was, and only if a keyboard was being used. That
has to be judged as focus arrives. Asked later, the Escape that closes the
panel makes the browser say yes for somebody who used a mouse all along.

**`npm run smoke`** loads the real build into a real Chrome and does what a
person would, in twenty-two steps. CI runs it. The unit tests run in an
imitation that draws nothing, and were all green on the day a backup could not
be read back in.

## Where it stands

| | |
| --- | --- |
| Tests | 1,065, and 22 steps in a real Chrome |
| What the product claims it can do | only what it does |
| Needs a server, so cannot be built | an account (5), sync and what privacy means then (6), two devices disagreeing (21), everything above Free (11) |
| Sync that does exist | through a folder you already keep in step, desktop Chrome, Edge and Brave only, and it merges by never deleting where 21 settled on the latest change winning |
| Needs hardware | the phone bar in practice (22), and the iOS container (9, 9a), which needs a Mac and Xcode |
| Frozen by decision | Team (1f, 1g), and the Electron app |
