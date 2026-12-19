# Kona

A browser extension that highlights text on web pages and in AI chats, saves it with
your notes, and takes you back to the exact spot later. Everything is stored in your own
browser. There is no account and no server.

The library is organised by the page you read, so highlights about one topic read across
five articles sit in five places. A **space** is where they sit in one: a name, the
question it is trying to settle, and the highlights gathered under it from anywhere.
That is the whole of it.

There is also a small phone app that keeps text you share to it from any Android app.

On Apple platforms Safari runs the extension itself, on iPhone and iPad as well as on a
Mac, and that build is in `apple/`.

> **Status:** released on GitHub, and on its way to the Chrome Web Store. Download it
> from [Releases](https://github.com/aniketpandey05/kona/releases/latest) or build it
> with the steps below. See [Not yet](#not-yet) for what is not built, so nothing here
> is a promise.

![The side panel beside an article, listing the passages kept from it](docs/screenshots/chat-panel.png)

## What it does

**While you read**
- **Kona installs able to read nothing at all.** Open a page worth keeping something from, click Kona in the toolbar, and allow that one site. The AI chats are not built in and are not special.
- Select text on an allowed site and pick a colour from the bar that appears. Hold **Alt** and click to take a whole paragraph instead, and Alt-click another to take everything between. That works on an ordinary page and inside a **ChatGPT**, **Claude** or **Gemini** conversation alike.
- Or right-click the selection and choose **Highlight with Kona**, handy on sites whose own selection popup covers ours.
- Tap a highlight you already made and the same bar comes back, now with delete.
- Add a note from that bar. Highlights with notes get a dotted underline. Tag it in the same box; tags pull related highlights together across sites.
- A panel lists this page's highlights. Click one to jump to it and light it up.
- Set a **space** from the panel and the panel says, in words, where your highlights are going. One that does not belong there comes back out in a tap.
- In a long chat, jumping to a highlight in a part the site hasn't loaded yet looks through the chat for you, up and then down, and stops the moment you scroll yourself.
- Deleting a highlight leaves an **Undo** for a few seconds.
- Highlighting waits while a reply is still being written.

**Afterwards**
- One library holds every highlight from every site, on the web rather than inside the extension, labelled with where it came from, filterable by colour, site and date, and searchable by text, note, page name or site.
- **Archive** a highlight to take it out of the library's default list without losing it. It stays searchable, stays painted on its page, and stays in its spaces. Bring it back in a click.
- Search finds the passage that says your thing in other words. Alongside the usual keyword ranking it measures which words keep turning up together in *your* highlights, and widens a query along those pairs, so a search for `downtime` turns up the one that only ever says `cutover`. It names the word that did it, and a library too small to have taught it anything claims nothing.
- Clicking a highlight opens that page at the words. With the extension in the same browser it goes to the tab that already has the page, waits for a page that draws itself late, and lights the passage up. Without it, the link does the landing.
- Every highlight in the library is a link, so right-click it and copy the address to hand it
  on. It is an ordinary URL text fragment aimed at the words, so it works for people who don't
  have Kona, and on a phone, for as long as the page is one they can open and still has the
  words. Where no words on the page would single the passage out, it opens the page.
- Export everything as Markdown from Settings, one section per page or chat, with your notes, your tags and a link on each passage, which drops straight into Obsidian or Notion.
- Export a backup file: your highlights with their notes, tags and colours, your spaces, your own pens and the pictures you kept. Read it in on another computer and it adds to what is there, never replacing anything newer.
- Or point Kona at a folder your machine already syncs (Drive, Dropbox, iCloud, OneDrive, Syncthing). It keeps one file there in step with your library, every few seconds while the library is open, so another computer looking at the same folder has the same highlights and spaces. Kona makes no network request to do it; it writes a file, and something you already trust carries it. Pictures are not in that file. They are in the backup.
- **Nothing is written to a folder until you say what it may carry**: everything you keep, or only the spaces you tick and the highlights in them. Everybody a folder is shared with can read what is in it, and Kona cannot see who that is.
- Picking a folder needs something only desktop Chrome, Edge and Brave have. In Firefox, in Safari and on a phone, the backup file is the way across.
- Or run **[the desktop app](#the-desktop-app)**, where a folder is a path rather than a permission. It keeps the folder in step on its own, on Windows, macOS and Linux alike, and it goes on doing it with the window shut.
- Light, dark or match-your-system for Kona's own rooms. The panel inside a page is always its own dark slab, because it floats over somebody else's article and has to stay legible over anything.

**When pages change**
- Highlights are found again by their text and its surroundings, so they survive re-renders, text added above them, small edits and changed message ids. A reply written again in other words is a different passage, and Kona says it cannot find the old one rather than marking something near it.
- A copy of the text is saved with each highlight, so you keep it even if the chat is deleted.
- If a chat site changes its layout, the mark in the corner and the panel say Kona no longer recognises the page, and it goes on highlighting the page as ordinary text.

## Screenshots

| Any web page, with a note | The library |
|---|---|
| ![Highlighting a blog post](docs/screenshots/web-page.png) | ![All highlights in one searchable list](docs/screenshots/library.png) |
| **Spaces** | **Archived** |
| ![Spaces, gathering highlights by what you want to find out](docs/screenshots/spaces.png) | ![Archived, out of the way and still searchable](docs/screenshots/archived.png) |

*Screenshots use a sample article and a seeded library.* All of them are captured at
1280x800 by `node scripts/screenshots.mjs`, from the same screens the extension and the
library draw.

## Download

Kona is on its way to the Chrome Web Store and is not on addons.mozilla.org, so the
builds come from the
[releases page](https://github.com/aniketpandey05/kona/releases/latest). Pick the one for
your browser, unzip it somewhere you will not delete by accident, and load it.

**Then allow a site.** Kona arrives able to read nothing, so it does nothing until you
open a page, click Kona in the toolbar, and switch that site on. On a new install the
toolbar button is behind the puzzle piece.

**Chrome, Edge, Brave**, the zip ending in `-chrome`

1. Unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**, top right.
3. Click **Load unpacked** and choose the unzipped folder.

The folder has to stay where it is: Chrome loads it from that path on every start, so
moving or deleting it uninstalls Kona. Developer mode is only needed because the
extension is not in the store yet.

**Firefox**, the zip ending in `-firefox`

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and choose the `manifest.json` inside the unzipped
   folder.

Firefox drops a temporary add-on when it quits, **and what you kept goes with it**. Save a
backup from Settings before you close it, or use another browser until the add-on is
signed.

### Updating

Until the stores carry it, Kona cannot update itself. To move to a newer version without
losing anything:

1. In the library, open **Settings** and save a backup. You should not need it.
2. Unzip the new version **over the folder you loaded the first time**, replacing what is
   in it.
3. On `chrome://extensions`, press the round arrow on Kona's card, then reload the tabs you
   are reading in.

The folder is the part that matters. Chrome knows an unpacked extension by where it is, so
loading the new version from a different folder gives you a second Kona with an empty
library. If that has happened, the first one still has yours. Have only one switched on at a
time, because the library cannot show two:

1. At `chrome://extensions`, switch the new one off. Open the library and download a backup
   from Settings.
2. Switch the old one off and the new one on. Reload the library, and read the backup in from
   Settings.
3. Once you have seen your highlights there, remove the old one.

**Android**; nothing to download. Chrome on Android has no extensions, so Kona is an
installable web app: open **<https://aniketpandey05.github.io/kona/app/>** and use
Chrome's *Add to Home screen*. [More about the phone app](#on-a-phone-android).

**iPhone, iPad, Mac**, not distributed yet. Safari extensions have to ship inside a
signed app built on a Mac; [`apple/README.md`](apple/README.md) covers what that takes.

**Windows, macOS, Linux**, the desktop app is not distributed yet either. There are no
signed installers, and an unsigned one is worse than none: Windows SmartScreen warns and
macOS Gatekeeper refuses. [What it does](#the-desktop-app).

### Once it is loaded

Open any page worth keeping something from, click the Kona button in the toolbar, and
switch that site on. The browser will ask you to allow it. Then select some text and a
bar appears with four colours on it.

The chat sites work the same way and get no head start: chatgpt.com, claude.ai and
gemini.google.com are allowed one at a time like anywhere else.

## On a phone (Android)

Chrome on Android has no extensions, and Google has not said it ever will. So the phone
version is a small installable web app instead of an extension, in `app/`.

Select text anywhere on the phone, a browser, Reddit, a PDF reader, tap **Share**, pick
**Kona**, and the passage is kept with its page and title. Give it a colour, a note and
tags, filter by either, search everything later, and **Open original** takes you back to the exact sentence
using a URL text fragment, which every modern browser understands without anything
installed.

Spaces are here too, and are the same thing they are on a desktop: a name, the question
it is trying to settle, and the highlights gathered under it. A backup carries the spaces
as well as the highlights, so moving to a new phone brings the lot.

```bash
npm run dev:app     # http://localhost:5179
npm run build:app   # a static site in .output/site/app
```

Every push publishes it to GitHub Pages, so it lives at
**https://aniketpandey05.github.io/kona/app/**. Open that on your phone and use
*Add to Home screen*. Android installs it as a real app: its own icon in the drawer, its
own window, its own entry in Settings. **Sharing only appears once it is installed**, which
is the step people miss.

Text shared from an app rather than a browser usually arrives without a link, because
there is nothing to link to, the conversation lives inside the app. Both ChatGPT and
Gemini can mint a public link for a whole conversation from their own share menu, share
that link to Kona as well, and it offers to attach itself to everything kept from that
conversation at once.

To hand it to someone as a file instead, [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap)
wraps the same site in an APK they can download and sideload. The Play Store takes that
APK too, for a one-off $25 developer account, though new personal accounts have to run a
closed test with 12 testers for 14 days before they are allowed to publish.

It keeps its own highlights, separate from the desktop ones; nothing syncs between them.
The backup file is the same format in both, so you can carry highlights across by hand.
This is the Android path and only that: Safari has never let a web app register as a
share target, so an iPhone cannot be shared to this way, and does not need to be,
because Safari has real extensions.

## On an iPhone, iPad or Mac (Safari)

Phones are the other way round from what you would expect. Chrome on Android has no
extensions and Google has not said it ever will; Safari has had them on iPhone and iPad
since iOS 15. So the Apple version is not a web app at all; it is this extension, built
from the same source, highlighting inside the page on a phone the way it does on a
desktop.

```bash
npm run build:safari   # .output/safari-mv3, builds on any OS
apple/package.sh       # wraps it in the app Apple requires; needs a Mac with Xcode
```

Safari 17.2 is the floor, because that is where the CSS Custom Highlight API landed, and
on an iPhone that is the iOS version too. Two things differ from Chrome: a phone has no
right-click, so **Highlight with Kona** is a Mac-only convenience, and Safari asks about
each site in its own prompt rather than Chrome's. As with the Android app, highlights
stay in the browser they were made in, and the backup file is what carries them across.

Every Safari extension ships inside an app, built with Xcode and signed, so this is the
one part of Kona that needs a Mac and a paid developer account.
[`apple/README.md`](apple/README.md) covers all of it, including which parts have not
been run on a Mac yet.

## The desktop app

```bash
npm run build:desktop
npm run start:desktop
```

Kona in a window of its own, on Windows, macOS and Linux. It exists for one reason: a
web page only runs while you are looking at it. The library can only keep a folder in step
while its tab is open, because Manifest V3 stops a background page after a few seconds of
quiet. That is not wrong, and it is not *my highlights are on both my machines without my
thinking about it*.

This is. Closing the window hides it to the tray instead of quitting, and the renderer
keeps running while it is hidden, so the folder stays in step while you are doing
something else. Start it with `--hidden`, which is what a launch-at-login entry should
do, and it syncs without ever showing a window at all.

The other half is that a folder here is a **path**, not a handle behind a permission.
There is no picker to be missing, and nothing has to be granted again after a restart. The
engine, the merge and the choice of what the folder carries are the same as everywhere
else, because `src/core` is shared, and the window renders the same UI as the phone app.

What it is not:

- **It is a peer on the folder, not a bridge into your browser.** It keeps its own
  library and meets your extension in the shared folder, the same way another computer
  would. On Chrome, Edge or Brave your extension is in that folder too and the loop is
  closed; from Firefox and Safari a backup file is still how highlights get there.
- **There are no installers yet.** It builds and runs from source, as above. Packaging
  and signing for three platforms is real work and none of it is done.
- **It does not reach a phone.** iOS and Android do not run this, and that is the gap
  Pro's sync is for.

`node scripts/desktop-check.mjs` launches the real app against a real folder with no
window shown, takes the sync file away, and checks it comes back with the highlights in
it, the claim that only running the thing can check.

## Spaces

The library keeps everything you ever marked, newest first. A **space** is the other thing
you need: one question, and the handful of highlights that bear on it.

Open **Spaces** from the library toolbar. Make one for whatever you are working out, a
migration, a literature review, a decision somebody will ask you to justify, then gather
the highlights that bear on it from anywhere in your library.

That is enough. A space has a question, a note for what you make of it, labels, a place for
pages you have not read yet, and the passages, in whatever order you put them.

![A space: its question, and the highlights gathered under it](docs/screenshots/space.png)

*A space, with two highlights gathered into it from two different sites.*

A space **points at** highlights. The highlight stays in the library and stays one
highlight: nothing is copied and nothing is moved, and the same highlight can be in
several spaces at once. Change its note anywhere and it is changed, because there is only
ever the one.

That gives three different verbs, each leaving more standing than the next. **Remove from
this space** takes it out of the space and nowhere else. **Archive** takes it out of the
library's default list and leaves it in every space. **Delete** is the only one that
removes it. Deleting a space leaves every highlight where it was.

All of it is stored on your own computer like everything else, and none of it needs an
account. Free keeps **five spaces**, and **fifteen highlights archived at a time**.

### Handing a space to someone, coming soon

> **Not built.** The merging is written and tested in `src/core/spaceShare.ts`, and
> nothing in the app offers it yet. What follows is the shape it will take, not something
> you can do today.

A space becomes a file: the question, the passages and the links. Whoever opens it gets
the lot, can add a passage, and can send it back.

Fitting an arriving space into a library that has its own ids is the fiddly part, and it
is handled: highlights are matched on the passage and the conversation it came from, not
on an id neither side agreed, so the same sentence does not arrive twice. Your own notes
are never overwritten by a visitor's. A file from somebody else is rebuilt field by field
rather than trusted, a claim may only cite highlights that came in the same file, and a
highlight with an address no link can be built from is dropped.

Two people cannot be in one space at the same moment this way. That is the part that
needs a server.

## The paid tier, as a demo

> **Frozen.** There is no account, no server and no way to pay, so no paid tier exists.
> Free is the product today.

The planned paid product is the same spaces *live*: everyone in one at once, instead of
passing a file around. That part needs a server, and it is the part that is not built.

`team/` is a working demo of it, not a product, and not connected to anything. It runs
the same `src/core` the extension does, over an invented company's highlights, and it
exists so the difference between free and paid can be seen rather than described.

```bash
npm run dev:team     # http://localhost:5180
npm run build:team   # into .output/site/team
```

It opens on the free plan, showing only your own highlights and saying how many of your
colleagues' are missing. Upgrading walks through checkout, and the same screens come back
with the whole workspace in them.

What a team works in is a **space**: one question, the evidence gathered under it, what
is still unknown, and the decision that came out. It writes itself up as a memo where
every claim cites the exact sentence it came from, and those citations work for someone
who has never installed Kona. A space with no question is just a shelf, like a prompt
library, which is the same object with nothing to settle.

`src/core/plans.ts` is the copy of record for what Kona costs and what each plan would hold;
the landing page mirrors it, and a test fails if the two disagree.

There is also an admin page showing the entitlement token the client would be caching,
because that is the part of billing worth getting right, a Stripe outage must never lock
a paying customer out of their own highlights.

Checkout is a local stand-in by default, so the demo runs with no account and no keys, and
says so on screen. Point `VITE_STRIPE_PAYMENT_LINK` at a test-mode Stripe payment link and
the same button hands off to Stripe instead.

[`docs/enterprise.md`](docs/enterprise.md) is the plan behind it: who buys it, the tiers,
the billing architecture, the security posture and the order it gets built in.

## Not yet

Written here so that nothing above has to be read as a promise. Each of these is decided
in `DESIGN-LOG.md` and built nowhere.

| | |
| --- | --- |
| **An account** | Free needs none and never will. An account is for keeping devices in step, and there is nothing to sign in to yet |
| **Sync** | Your library on more than one device, encrypted on the device so the server cannot read it. Until then: a backup file, or a folder your machine already syncs |
| **Paying** | No billing, no tiers enforced beyond the two free limits |
| **Search by meaning** | Search today is words, plus a thesaurus Kona learns from your own library. Embeddings are a paid feature and are not built |
| **Shared spaces** | Discussion on a passage, who gathered what, raising a question, polls. None of it is built, and none of it means anything with one person |
| **Handing a space over** | The merging is written; the way to reach it is not |
| **iPhone and iPad** | The Safari extension builds, and wrapping it for the App Store needs a Mac with Xcode. `apple/package.sh` has never been run |
| **The desktop app** | Frozen. It still builds and runs, and hosted sync is what closes the gap it was filling |
| **A custom domain** | Kona lives at `aniketpandey05.github.io/kona`. One line in `src/core/bridge.ts` when that changes |

`TO-PRODUCTION.md` says what each of these would cost, in the order they have to happen.

## Keyboard shortcuts

| Keys | What happens |
|---|---|
| `Alt`+click | Take the whole paragraph. Again on another, to take everything between them |
| `Alt+Shift+H` | Highlight the selected text in the colour you used last |
| `Alt+Shift+N` | Highlight it and open a note |
| `Alt+Shift+↓` / `↑` | Go to the next or previous highlight, with a "3 of 7" marker |
| `Ctrl+Enter` | Save the note you're writing |
| `Enter` on a highlight in the panel | Go to it and open its bar, for its colour, note and delete |
| `Esc` | Close the nearest thing: the bar, the note without saving, then the panel |

Selecting text is not a request to highlight it, so `Esc` takes the bar away
and leaves the selection alone. To stop Kona offering at all, there is a
switch in the popup: off means no bar and nothing painted, on every site, and
nothing is deleted, so your highlights come back the moment you turn it on.

## Privacy

Everything is stored in your browser. There is no account, no server of ours and no
analytics. **A new install can read no site**; you allow one at a time, from the toolbar,
and your browser's own extensions screen lists them and takes any of them back. The one
address it can reach from the start is `aniketpandey05.github.io`, Kona's own library page.
A browser store names it at install; loading the folder by hand shows nothing.

Two things touch the network. The library is a web page, so opening it downloads the page,
though nothing you keep is in that request. And when you keep a picture and the page will
not hand over the copy it already has, Kona asks for that picture again, without cookies and
without saying which page you were on. A backup, an export, a folder you point it at and a link
you copy all go where you put them.

A page cannot open Kona's panel or press anything in it. While you have the panel open, a
script on that page can still search for the words showing in it, so keep anything private to
the library. The [privacy policy](https://aniketpandey05.github.io/kona/privacy.html)
is the full list.

## Development

```bash
npm run dev       # Chrome with the extension loaded, rebuilding on save
npm run dev:site  # the landing page on localhost:5181
npm test          # unit tests for anchoring, ordering, search and backups
npm run compile   # type check
npm run build     # production build in .output/chrome-mv3

npm run build:desktop  # the Electron app into .output/desktop
npm run start:desktop  # run it
```

The published site is one GitHub Pages deploy with three things in it: the landing page at
the root, the phone app under `/app/`, and the Team demo under `/team/`.

```bash
npm run build:web     # all three, in the order that works
npm run preview:web   # serves the whole thing on one port, as it will be published
```

`build:web` clears `.output/site` once and then runs the three in order. The individual
builds do not clear it, because they share that directory, a `build:site` that emptied it
would take `/app/` and `/team/` with it, and nothing would say so until a link 404ed.

That same bundle is what `vercel.json` deploys, so the site can be served from Vercel and
GitHub Pages without the two drifting apart. The config skips Electron's binary download
during the build, since the site does not need it and it is 150MB of nothing.

Use `preview:web` rather than the individual dev servers whenever you want to click
between the three. Each `dev:` server only knows about its own folder, so a link to
`/team/` from the landing page's dev server falls back to the landing page itself, which
looks exactly like a broken demo and is not one.

| Piece | Where |
|---|---|
| Site-specific markup, the only part that should break when a site changes | `src/adapters/` |
| Which script runs on which host, and which hosts count as one site | `src/core/sites.ts` |
| Flattening a message's text and mapping offsets to DOM ranges | `src/core/textIndex.ts` |
| Storing a highlight as quote + surrounding context, and finding it again | `src/core/quote.ts` |
| Finding the right message by id, fingerprint or nearby position | `src/core/locate.ts` |
| Painting highlights with the CSS Custom Highlight API, without touching the page | `src/core/painter.ts` |
| Panel order, search, backups, deep links | `src/core/order.ts`, `search.ts`, `backup.ts`, `link.ts` |
| A space: the highlights gathered in it | `src/core/spaces.ts`, `activeSpace.ts` |
| Archiving, and the two free limits | `src/core/archive.ts` |
| Handing a space to someone, and fitting one that arrives into your library | `src/core/spaceShare.ts` |
| What Kona costs, the copy the extension and the site both use | `src/core/plans.ts` |
| The Android web app, shares `src/core` with the extension | `app/` |
| The desktop app, the same UI, with a folder that is a path | `desktop/` |
| The Team demo, the paid tier, on the same core | `team/` |
| The landing page, and the root of the published site | `site/` |
| Wrapping the Safari build in the app Apple requires around it | `apple/` |

| Page logic: selection, navigation, jumping, storage | `src/content/controller.ts` |
| Scrolling to the words, in whatever they scroll in | `src/content/landing.ts` |
| Panel, bar and note card (Preact, in a closed shadow root) | `src/ui/` |
| Welcome page, toolbar popup, background script, and the bridge to the library | `src/entrypoints/` |

The built extension bundles Preact; its notice ships inside the package as
`THIRD-PARTY-NOTICES.txt`. Nothing else Kona depends on ends up in the shipped code; the
rest is build tooling.

## Fixing a site that broke

When a site changes its layout, the panel shows a warning. The fix is usually a selector change in that site's adapter, for example `src/adapters/chatgpt.ts`. Each adapter answers the same few questions, where the messages are, which are yours, where a message's text lives, and whether a reply is still being written, so nothing outside that file should need touching.

## Releasing

```bash
npm run zip          # .output/kona-<version>-chrome.zip for the Chrome Web Store
npm run zip:firefox  # the same for addons.mozilla.org, plus a sources archive
npm run zip:safari   # the extension resources, for the App Store Connect upload
```

`CHROMEWEBSTORE.md` holds the listing copy, the permission justifications and the data-use
answers, so the submission form can be filled in from one place. The privacy policy is
served at <https://aniketpandey05.github.io/kona/privacy.html>.

### If your job is to submit it rather than to build it

**Do not run the zip commands above.** The release workflow already built the
package on CI from the tagged commit, which is the copy the source can be checked
against, and a zip built on somebody's laptop is not. Three steps:

1. Take `kona-<version>-chrome.zip` from
   [the latest release](https://github.com/aniketpandey05/kona/releases/latest).
   Only the `-chrome` one; the firefox, safari and sources zips go elsewhere.
2. Open `CHROMEWEBSTORE.md` and fill the form from it, top to bottom. The
   **Instructions for reviewers** are not optional: Kona installs allowed on no site
   at all, so a reviewer who skips them sees nothing happen and concludes it is broken.
3. Screenshots are in `docs/screenshots/`, five at 1280×800 plus the 440×280
   promotional tile. The 128×128 icon is `src/public/icon/128.png` and is in the zip
   as well.

What that doc cannot give you: the $5 one-off developer registration, 2-Step Verification
and a verified contact email on the account, and a decision about which account the listing
lives on, since the account that publishes it owns it.

---

© 2026 Aniket Pandey. All rights reserved. Releases up to and including 1.1.0 were
published under the AGPL, and those copies stay under it.
