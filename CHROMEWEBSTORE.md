# Chrome Web Store listing for Kona

> Last updated: 2026-12-19 · Version 1.8.0

Everything needed to fill in the Developer Dashboard, so nothing has to be invented at
submission time. Exclude this file from the uploaded ZIP.

**Read this before copying anything out of it.** The shape of mistake that gets a listing
pulled rather than rejected is a sentence about something a person cannot do, and this
file has carried several. At 1.7.0 the description still sold sending a space as a file,
signed contributions, conclusions that cite sentences, reordering in the panel and a
shared folder that carried only some spaces, none of which any screen offered, under a
tick saying every line had been checked. So the rule is: **each sentence of the
description is done once, by hand, in the build being submitted, before it is ticked.**

## What to send, and what it is for

| Send | Where it is | What it is for |
| --- | --- | --- |
| `kona-1.8.0-chrome.zip` | the [v1.8.0 release](https://github.com/aniketpandey05/kona/releases/tag/v1.8.0), or `.output/` after `npm run zip` | The package itself. Prefer the release copy: CI built it from the tagged commit, so it is the one the source can be checked against |
| This file | `CHROMEWEBSTORE.md` | Every box on the submission form, already written |
| Five screenshots | `docs/screenshots/*.png` | `web-page`, `chat-panel`, `library`, `spaces`, `space`. All 1280×800, which is one of the two sizes the store takes |
| Two tiles | `docs/screenshots/` | `promo-tile.png` at 440×280, and `marquee.png` at 1400×560 for the carousel |
| The icon | `src/public/icon/128.png` | 128×128, and already inside the ZIP as well |

**What the store needs from you rather than from a file.**

- A Google account with the one-off $5 developer registration paid, and **2-Step
  Verification turned on**, which the store requires before it will publish anything.
- A publisher name, and a **contact email that has been verified** on the account page.
- An answer, if it asks, to whether you are a trader. That is a legal question about you
  and not about Kona.
- The privacy policy live at `https://aniketpandey05.github.io/kona/privacy.html`, which is
  served by GitHub Pages from this repository.
- A decision about whose account the listing lives on, because the account that publishes
  it owns it and moving a published extension between accounts is not a thing the store
  does readily.

**The one step that is easy to skip.** The reviewer instructions below are not
optional for this extension. Kona arrives allowed on no site at all, so a
reviewer who installs it and opens a page sees nothing happen, and the honest
conclusion from that is that it does not work. Paste them into the box.

## Store Listing

**Extension Name** and **Summary**

The dashboard does not let you type either one. It reads them out of the package, so they
are whatever `wxt.config.ts` said when the zip was built, and changing them means a new
version:

| | In the package now |
| --- | --- |
| Name | Kona |
| Summary (132 max) | Highlight, note and bookmark anything you read, then jump back to it. |

**Detailed Description**

Kona lets you highlight what matters as you read, and takes you back to it later.

Switch Kona on for a site, an article, documentation, a blog you keep coming back to,
select some text and pick a colour. ChatGPT, Claude and Gemini conversations can be
highlighted too. Add a note or a tag if you want one, and it all goes into one library you
can search.

Highlights come back where you left them. Kona finds a passage again by its words and the
words around it, so it survives a page being redrawn, text being added above it, and small
edits to the passage. If the words are gone, Kona tells you, and you still have the copy it
kept when you highlighted them.

What you can do with it:
• Highlight in four colours, or mix your own.
• Hold Alt and click to take a whole paragraph, and Alt-click another to take everything
between them.
• Add a note and tags to any highlight.
• Right-click a picture to keep a copy of it.
• Right-click a selection in a PDF to keep the words. Kona cannot draw inside the browser's
PDF viewer, so there is no mark on the page.
• See everything kept on a page in a small panel, and jump to any of it.
• Search your whole library, and filter it by colour, site, date or tag.
• Gather highlights about one question into a space, from any number of pages.
• In your library, right-click a passage and copy its link. Where the page can be opened
and still has the words, it opens there, for people without Kona too.
• Export everything to Markdown for Obsidian or Notion, or save a backup file you can read
back in.
• Keep the library in a folder you already sync, so another computer has it too.

How to start:
1. Open a page you want to keep something from and click the Kona icon. If you cannot see
it, it is behind the puzzle piece.
2. Switch on "Highlight on" that site, and allow it when Chrome asks. Nothing happens
before this.
3. Select some text and pick a colour from the small bar that appears.

While Kona's panel is open on a page, scripts on that page may be able to read what it
shows, and some pages can notice what you type in a note there. The library is the place
for anything private.

If you do not want the bar, press Escape and it goes away and leaves your selection alone.
There is a switch in the popup that turns Kona off on every site at once. Nothing is
deleted either way.

Your library is stored in your own browser. There is no account, no analytics, and no
server of ours. A new install can read no site at all, the AI chats included: you allow them
one at a time, and your browser's extensions page takes any of them back. When you install
it, Chrome mentions aniketpandey05.github.io, which is Kona's own library page. The only
request Kona makes because of something you read is for a picture you asked it to keep, when
the page will not hand over the copy it already has.

Free on the device you read on. Something not working? Tell us:
https://github.com/aniketpandey05/kona/issues

**Category**
Tools. *Productivity* was split up in 2023 and is not on the list any more.

**Single Purpose**
Highlights text on web pages and in AI chats, saves it with the user's notes, and navigates
back to the highlighted passage. Spaces are a view over those same saved highlights,
organising what the user has already marked, not a second feature.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ✅ Ready | `src/public/icon/128.png` |
| Screenshot 1 | 1280×800 | ✅ Ready | `docs/screenshots/web-page.png` |
| Screenshot 2 | 1280×800 | ✅ Ready | `docs/screenshots/chat-panel.png` |
| Screenshot 3 | 1280×800 | ✅ Ready | `docs/screenshots/library.png` |
| Screenshot 4 | 1280×800 | ✅ Ready | `docs/screenshots/spaces.png` |
| Screenshot 5 | 1280×800 | ✅ Ready | `docs/screenshots/space.png` |
| Small Promo Tile | 440×280 | ✅ Ready | `docs/screenshots/promo-tile.png` |
| Marquee | 1400×560 | ✅ Ready | `docs/screenshots/marquee.png` |
| Promo video | a YouTube link | ⬜ Needs recording | see below |

### Screenshot notes
All five are exactly 1280×800, which is one of the two sizes the store accepts; anything
else is rejected. They show the product in use rather than the popup, which is what the
review team wants to see, and between them they cover a highlight on an ordinary page,
the panel beside an article, the library, the spaces list, and one space. `chat-panel` is
named for what it once showed; none of them is a chat.

Both tiles are drawn the same way, in `harness/tile.html` and
`harness/marquee.html`, from the real mark and the real tokens, so they cannot
drift away from the product the way an image exported once from a design tool
does. Both are captured at exactly their size by the same script. The marquee
is optional and is only used if the store features Kona in the carousel on its
home page, which is a thing a listing without one cannot be picked for.

### The video

**The store takes a YouTube link, not a file.** So the recording and the
upload are a person's job, and the account the video lives on is a decision
worth making on purpose, because it is on the listing for as long as the
listing is.

What is here is the part that can be made repeatable: `harness/shot-page.html?demo`
runs the whole story on its own, at a pace somebody can watch, using the real
extension against a real page. Open it, hit record, and it does the same take
every time without depending on anybody's mouse hand. Record at 1280×800 and
you have the store's own screenshot size.

The beats, in order, about twenty seconds end to end:

| | |
| --- | --- |
| 0:00 | An ordinary article. Nothing of Kona on screen except the resting mark |
| 0:02 | A sentence is selected. The bar appears beside it |
| 0:04 | A colour is picked. The sentence is marked, and the resting mark counts up |
| 0:06 | Twice more, in two more colours, because the palette is the thing people ask about first |
| 0:13 | The panel opens. It lists what was kept on this page |
| 0:15 | The page is scrolled away to the end of the article |
| 0:18 | A row in the panel is clicked, and the page goes back to the exact words and flashes them |

That last beat is the product and is the only one worth protecting if the
video has to be cut shorter. Everything before it is setup.

If you narrate it, the one line that matters is the one the listing opens
with: *highlight anything you read, and land back on the exact words.*

`node scripts/screenshots.mjs` retakes all of them, tiles included, against a running
harness (`npx vite --config harness/vite.config.ts`). The harness is on the owner's
machine and not in the repository.

## Permissions Justification

Every entry below is phrased for a reviewer: what breaks without it.

Folder sync adds no permission. `showDirectoryPicker` is gated on a click and on the
folder the user chooses in the system dialog, so it needs nothing in the manifest.

| Permission | Why it is needed |
|---|---|
| `storage` | Holds the user's highlights, notes, tags and preferences on their own device. This is the entire contents of the product; without it nothing survives a page reload. |
| `unlimitedStorage` | A heavy reader accumulates thousands of highlights, each keeping a copy of its text so it survives the source being deleted. The default quota would silently start failing writes. |
| `activeTab` | When the toolbar button is clicked, the popup needs the current tab's address to show whether Kona is switched on for this site and to offer to switch it on. It is used only for that, only on a click. |
| `scripting` | Registers Kona's content script for each site the user allows, and only for those, because none is declared in the manifest. It also starts that script on the page they are already looking at, so allowing a site does not need a reload. |
| `contextMenus` | Two items. "Highlight with Kona" on a text selection, for sites whose own selection popup covers Kona's colour bar, and on PDF addresses, where no extension can draw and the menu is the only way to keep a passage. "Keep this picture with Kona" on an image. Outside PDFs both appear only on sites the user has allowed. |

**`host_permissions` is empty.** Kona can read no site at install, the AI chats included.
Chrome does still show one line, *Read and change your data on aniketpandey05.github.io*,
which comes from the content script in the table below: that address is Kona's own library
page. `chrome.management.getPermissionWarningsByManifest` is how to check it, because
loading the folder unpacked shows no prompt at all, which is how this file came to say for
a month that there was no warning.

| Host permission | Why it is needed |
|---|---|
| `optional_host_permissions: *://*/*` | **Never requested on install, and never requested in bulk.** Requested for exactly one site at a time, from the popup, on a click, while the user is looking at the page they want to keep something from. A site Kona has not been granted runs no Kona code at all, there is no content script on it. The browser's own extensions screen lists every site granted and takes any of them back; Kona keeps no second list that could disagree with it. |

| Content script | Why it is needed |
|---|---|
| `https://aniketpandey05.github.io/kona/*` | Kona's own web app, and the only match in the manifest. There is no account and no server, so the library on the web has to read what the extension saved on the same machine; this script is the bridge between the two. It runs on no other origin, only at the top level, and answers nothing that did not come from the page itself. |

**Remote code:** none. All code is bundled in the package; nothing is fetched or evaluated
at runtime.

## Privacy & Data Use

**What to tick on the data-use form.** The store asks you to declare what the
extension handles, and the honest answers are:

| Category | Declare | Why |
| --- | --- | --- |
| **Website content** | **Yes** | The passage you highlight, and a copy of it, are page content |
| **Personal communications** | **Yes** | A highlight taken from an AI chat is a message you wrote or received |
| **Web history** | **Yes** | Each highlight keeps the address and title of the page it came from, and when. Google counts the addresses somebody interacts with as browsing activity, so this is a yes even though no other page is recorded |
| Authentication information | No | Kona has no account and reads no credentials |
| Personally identifiable information | No | No name, address or identifier is collected |
| Location, health, financial, activity | No | None is read or stored |

Then the three affirmations, all of which are true: the data is **not sold** to
third parties, **not used** for anything unrelated to the single purpose, and
**not used** for creditworthiness or lending. Everything stays in the browser's
own storage on the device; there is no server to send it to.

**Privacy policy URL:** https://aniketpandey05.github.io/kona/privacy.html

**Declare it, even though nothing leaves the device.** Google's own user-data FAQ settles
it: extensions must disclose how they handle user data *even when that data is processed or
stored locally on the user's device*. Handling means collecting, using or sharing it, not
only sending it somewhere. The guess that gets an extension pulled is the one that
under-declares, and the three answers above cost nothing, because the privacy policy and
the listing both say where it goes.

Everything else on the form is *No*: personally identifiable information, health,
financial, authentication, location and user activity are not read or stored.

Three certifications to accept, all true: the data is not sold to third parties; it is
not used for any purpose unrelated to the single purpose above; and it is not used to
determine creditworthiness or for lending.

## Test instructions for the reviewer

**Paste this into the "Instructions for reviewers" box on the submission form.**
It matters more for Kona than for most extensions: because nothing is built in,
a fresh install can read **no site at all**, so a reviewer who installs it and
opens a page will see nothing happen. Without these steps the honest conclusion
is that the extension does not work.

> Kona can read no site when it is installed, so there is one step before it
> does anything. The one address Chrome mentions at install,
> aniketpandey05.github.io, is Kona's own library page.
>
> 1. Install Kona and open any article, blog post or documentation page.
> 2. Click the Kona icon in the toolbar. On a new install it is behind the
>    puzzle piece.
> 3. Turn on **Highlight on <this site>**. Chrome will ask you to allow the
>    site; allow it. Nothing happens before this.
> 4. Select a sentence on the page. A small dark bar appears beside it.
> 5. Click one of the four coloured dots. The sentence is highlighted and a
>    small Kona mark appears at the bottom right with a count.
> 6. Click that mark to open the panel. It lists what you have kept on this
>    page; clicking a row scrolls back to the passage and flashes it.
> 7. Reload the page. The highlight is still there, finding it again is what
>    Kona is for.
> 8. Click **Library** in the panel to open the web library at
>    `https://aniketpandey05.github.io/kona/app/`.
>
> Two more, if you want to see the rest: right-click a picture and choose
> **Keep this picture with Kona**, which stores a copy of it rather than a
> link to it. And in the popup, switch **Kona is on** off: the bar stops
> appearing on every site and nothing is drawn, while every highlight stays
> saved and comes back when you switch it on again.
>
> To test a chat site, do the same inside a conversation on chatgpt.com,
> claude.ai or gemini.google.com. They are not granted at install either.
> Kona shows nothing on their start pages, where there is nothing to keep.

---

## Pre-Submission Checklist

- [x] Manifest V3, no V2 APIs
- [x] Every icon size referenced exists at its true dimensions
- [x] Every permission has a specific justification above
- [x] Privacy policy written and served over HTTPS
- [x] No remote code, no analytics, and one kind of request, declared: a picture the user asks to keep
- [x] Builds clean, and every test passes
- [ ] Screenshots re-captured against the build being submitted
- [ ] Every sentence of the description done once, by hand, in the build being submitted
- [ ] **Highlight, reload and jump tried on a live ChatGPT, Claude and Gemini conversation, signed in.** The tests use pages written by hand in the shapes other people have measured, which cannot show that the sites still look like that
- [x] The manifest carries the real web-app origin, not a placeholder
- [x] ZIP built by CI from the tagged commit, `kona-1.8.0-chrome.zip`
- [ ] Privacy policy URL confirmed live, which needs the Pages deploy to have run
- [ ] $5 one-off developer registration paid
- [ ] 2-Step Verification on, contact email verified, publisher name set

- [x] Small promotional tile, 440×280, and the marquee at 1400×560, both drawn
      from the real mark and the real tokens rather than exported once from a
      design tool

- [ ] The promo video recorded and uploaded, and its YouTube link pasted into
      the listing. Optional, and the one asset nobody else can make for you,
      because the store wants a link rather than a file

The ZIP produced by `npm run zip` contains only the built extension, no `.git`, no
`node_modules`, no source, and not this file.

## Version History

| Version | Date | Summary |
|---|---|---|
| 1.8.0 | 2026-12-19 | A page can no longer open the panel or press anything in it. The new ChatGPT and Gemini layouts are read, as far as pages made to the same shape can show. Library links open at the words, and backup, restore and folder sync use the library on screen. |
| 1.7.0 | 2026-12-11 | Alt-click a second paragraph while the bar is up and the highlight runs from the first through it, as far as one screen reaches. |
| 1.6.0 | 2026-12-11 | Alt-click takes a whole paragraph, and the passage kept is exactly the paragraph rather than the paragraph plus the blank space after it. |
| 1.5.0 | 2026-12-10 | The account row left the library: there was nothing to sign in to, and it looked like somewhere you would. Settings and What's new are sidebar rows now, and Kona keeps no name for you. |
| 1.4.9 | 2026-12-02 | Two overlapping bars when you select something already highlighted, the whole site name in the popup, and a design pass over the popup, the panel and the note card. |
| 1.4.8 | 2026-12-02 | A design pass over the library: the line under each passage, the filter controls, notes, the sidebar's tags and the space cards. |
| 1.4.7 | 2026-12-02 | The popup and the welcome page follow a light or dark choice, which 1.4.1 claimed and neither did, and the switch that sets it is in the popup. |
| 1.4.6 | 2026-12-02 | Light and dark are one click from the library header, and an empty library no longer shows a row of filters above the sentence saying there is nothing to filter. |
| 1.4.5 | 2026-11-27 | Note keeps the colour you have been using rather than whichever pen sits first in the case, and the colour can be changed from inside the note card. |
| 1.4.4 | 2026-11-27 | The panel opens upward from the mark rather than jumping to the opposite corner. A passage that ran across a line break is kept as one line, which a Markdown export had been turning into a code block. No row of tabs with one tab in it. |
| 1.4.3 | 2026-11-21 | Escape closes what you are in, nearest first: the note, then the bar, then the panel, one press at a time. Every button Kona draws shows where the keyboard is, the colours in the bar included. |
| 1.4.2 | 2026-11-19 | A highlight you delete stays deleted when your library is kept in a folder you sync; it used to come back from the other machine, because an absence looked exactly like something that machine had not been told about yet. |
| 1.4.1 | 2026-11-18 | Dark works. Choosing Dark, or leaving Kona to match the system, now changes the library, the popup and the welcome page; before this the choice was saved and nothing read it. The panel inside a page stays dark over any article, as it always has. Two tabs of the library agree with each other: a name, a new space or a deletion in one shows up in the other without a reload. Spaces is a row in the sidebar rather than a heading above one, so there is an obvious way back to all of them. |
| 1.4.0 | 2026-11-17 | Pens you mix yourself, at any hue and strength; retiring one never repaints what it marked. A picture can be a highlight, kept as Kona's own copy so the library never fetches from the site it came from. A passage can be kept out of the browser's PDF viewer, where no extension can run, and Kona says what that costs. A page that changed under a highlight says so in the library as well as on the page. On a phone the bar sits at the foot of the screen. Spaces hold pages you have not read yet, and can be ordered, labelled and deleted. Delete and tags in the library. And Kona can be turned off: Escape for one selection, a switch in the popup for every site at once, with nothing deleted either way. |
| 1.3.0 | 2026-11-16 | Rebuilt from the design documents. Kona installs asking for nothing: no site is read until it is allowed, the AI chats included. One set of colours and type across the whole product. Spaces can be set from the panel, and while one is active the panel says in words where highlights are going; a highlight that does not belong comes back out in one tap. A space is the highlights gathered in it, the write-up and findings are gone. Archiving puts a highlight out of the way of the list without losing it. The library moved to the web, so there is one library rather than two. Highlights stay readable on dark pages, which they were not. |
| 1.1.0 | 2026-10-23 | Colour on phone captures, with filtering to match. Backups and appearance reachable from the header rather than the foot of the list. Shared text is tidied as it is stored. A conversation link shared to the app attaches itself to everything kept from that conversation. |
| 1.0.0 | 2026-10-21 | First public release. Highlighting with notes and tags on ChatGPT, Claude, Gemini and any site the user switches on; side panel; cross-chat search; one library with Markdown and backup export; light and dark themes. |
