# What is left, and what shipping takes

Rewritten on 17 December 2026 against the code as it stands, and corrected on the 19th. `BUILD-LOG.md` says what was
done; this says what is not, and what each remaining thing costs.

**The short version.** Kona is a Free product: the extension, on one device, with no account
and no server. What stands between it and the Chrome Web Store is one thing nobody has done
yet, which is using it on real conversations, and a form. The paid half does not exist.

---

## 1. Ship Free

### Before anything is submitted

| Needed | Who | Why |
| --- | --- | --- |
| **Highlight, reload and jump on a live ChatGPT, Claude and Gemini conversation** | somebody signed in to each | The tests use pages written by hand in the shapes other people have measured. Those were found to be behind the real sites once already, and only the real sites can say whether they are again. This is the one thing on the list that can send the rest back |
| Five people using it for a week | you | Nobody outside has. Every serious fault so far was in something that worked when it was tried for a minute |
| New screenshots from the build being submitted | `npx vite --config harness/vite.config.ts`, then `node scripts/screenshots.mjs` | So that they show what installs. The harness is on the owner's machine and not in the repository |

### The form

| Needed | Cost |
| --- | --- |
| Chrome developer registration | $5, once |
| 2-Step Verification, a verified contact email, a publisher name, the trader question | an hour, and they are yours to answer |
| The listing | written, in `CHROMEWEBSTORE.md`, with the rule that each sentence is done once by hand before it is ticked |

### Two things that get harder after the first person installs it

**The extension's identity.** Chrome gives an unpacked extension an id made from the folder it
sits in, and the store gives it another. So somebody who loaded a zip by hand and later
installs from the store has two Konas, and the new one is empty until they read a backup in.
Putting the store's public `key` in the manifest makes the two the same. The key only exists
once there is a listing, so: create the listing as a draft, copy its key into
`wxt.config.ts`, and give people zips built after that. `README.md` has the upgrade steps
that work in the meantime.

**Where the library lives.** It is a page on `aniketpandey05.github.io`, which is shared with
anything else published under that account. A domain of its own means moving what the phone app has
stored in the browser, which cannot be done by a redirect. Cheaper at ten users than at a
thousand. One line in `src/core/bridge.ts` for the extension, and a way to carry the phone
library across for everybody else.

### After it is live

Set `CHROME_STORE_URL` in `src/core/plans.ts`. The landing page is built with an *Add to
Chrome* button when it has an address in it and with the loading steps when it does not.

---

## 2. iOS

The Safari extension builds in CI on every push. The wrap needs a Mac.

| Needed | Cost | Note |
| --- | --- | --- |
| A Mac with Xcode | borrowed is enough | |
| First run of `apple/package.sh` | a day, allowing for it failing | **It has never been run.** Expect to correct the generated target's `Resources` path, which the script checks for by name |
| TestFlight or App Store | $99 a year | Apple Developer Program |

And one question that needs a phone: 22 settled the bar as fixed to the bottom of the screen
and left open whether tapping it clears the selection on iOS. If it does, every in-page
option dies there and capture becomes the share route. `SELECTION_SETTLE_MS` is the number
to turn. It is the largest unknown in the product and costs an afternoon with an iPhone.

---

## 3. The paid half

Nothing here is started. Each needs the one above it.

1. **An account.** Sign-in by emailed link, in the web app, never in the extension, and
   possible to add after months of using Kona without one.
2. **Hosted sync, encrypted on the device.** Weeks. The server stores what it cannot read,
   with a key on your devices and in one recovery phrase. 21 says what happens when two
   devices disagree, and folder sync already runs that rule.
3. **Payment.** Stripe, on the web. Pro is $30 a year or $3 a month.
4. **Search by meaning**, with a model fetched once after signing in.
5. **Team.** Frozen until Pro has users. `team/` is a demo and shares only `src/core`.

---

## 4. Smaller things, honestly listed

- **An open panel can still be read by the page it is on.** A page can no longer open it or
  press anything in it. But the browser's own search, which any script may use, reaches the
  words showing in it, so a space opened on a page shows that page its passages and notes. It
  also finds the name of the space you are filing into, and a script listening before Kona
  starts hears what is typed into a note. The way to close all of it is to draw the panel and
  the note in a frame served by the extension. That is a change to every in-page screen.
  The notes, the policy and the listing say it plainly until then.
- **Deleting a space reaches this machine only.** A highlight you delete stays deleted on
  every computer using the same folder. A space does not: the others keep theirs.
- **Three application notes are in the public repository**: `FOUNDER-PROFILE.md`,
  `YC-ANSWERS.md` and `YCOMBINATOR.md`. Whether they stay is the owner's decision, and taking
  them out of the history as well is a separate one.
- **Terms for the download.** The code is all rights reserved and the builds are public, so
  nothing says what somebody may do with one. `docs/enterprise.md` section 8 has the
  problem; the wording is a lawyer's job.
- **`conversationId` is still what the code calls a page.** It is the middle of every storage
  key, so it is a migration and not a rename.
- **`src/core/identity.ts`, `spaceSign.ts` and the sharing half of `spaceShare.ts` are used by no screen.**
  Kept for Team.
- **Nothing has been run on a real iPhone, a real Mac, a screen reader, or Firefox signed by
  Mozilla.** Firefox unsigned forgets the library when it closes.
