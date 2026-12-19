# Kona for Teams: product, pricing and billing

> **Read this as of the date below it.** It is the plan as it stood on 28 October 2026 and
> is kept for the reasoning. What Kona costs and what each plan holds is `src/core/plans.ts`
> and nothing else: Pro became $30 a year or $3 a month, and Team has no price. No part of
> Team is built.

> Draft 2026-10-28. This is a **design document, not shipped code**. Nothing described
> here runs against a server, and no payment in it is real.
>
> There is a working demo of the Team tier in [`team/`](../team), `npm run dev:team`,
> which walks the whole thing: the free view, checkout, the shared workspace, research
> spaces with cited write-ups, seats and the audit log.
>
> One caveat worth keeping straight. The demo's search predates the real one and is now
> the weaker of the two: its meaning half widens a word using a list written for that
> dataset. The extension's own search, which shipped since, learns the same thing from
> the user's library instead, see §7. Both fuse the two rankings the same way, and both
> say on screen which words they used. The demo is built on the same `src/core` as the
> extension, so the highlights in it behave the way real ones do.
> [Build order](#9-build-order) says what gets built after.

## 1. The gap we are selling into

Individual AI use is solved. Team AI **memory** is not.

Every employee with a ChatGPT, Claude or Gemini seat produces a dozen genuinely useful
outputs a week: the prompt that finally worked, the analysis that settled an argument, the
migration plan, the clause that mattered. All of it lands in a private, per-person chat
history. It is not searchable by anyone else, not linkable, and gone when the chat is
deleted or the person leaves.

Enterprise AI plans solve a different problem. ChatGPT Enterprise, Claude for Work and
Gemini for Workspace give admins **control**, SSO, retention windows, a promise not to
train on your data. None of them answers the question a team actually asks:

> *Has anyone here already worked this out?*

The existing answer is "write it up in Confluence." That costs a context switch, so it
does not happen.

## 2. The wedge: a highlight is a curation signal

When someone highlights a passage they are saying *this part was worth keeping*, at the
moment of reading, for free, with no form to fill in. In a world of unlimited generated
text, human judgement about which part mattered is the scarce input.

Three properties make it a business rather than a feature:

1. **Capture costs one click**, inside the tool where the work happened. No new habit.
2. **Every highlight is a verifiable pointer.** Kona stores each one as a URL text
   fragment, so the link lands on the exact sentence and works for someone who has never
   installed Kona. Shared links are both the proof and the distribution.
3. **We capture less, not more.** We never need to ingest whole conversations, only the
   spans a human chose to keep.

Point 3 is the enterprise unlock. "Log every AI conversation your staff has" is a
compliance project with a security review attached. "Keep the passages your staff
deliberately saved" is a far smaller data surface, far easier to get approved, and more
useful per byte stored.

### What a team shares is not a folder

A shared folder of highlights is still the wrong unit. Folders are write-only: things go
in, nobody goes back. Teams do not have a filing problem; they have a *question* problem,
and the same question gets worked out three times by three people who never find out.

So the thing a team shares is a **space**: one question, the evidence gathered under it,
what is still unknown, and the decision that came out. Each piece of evidence is an
ordinary Kona highlight, which means two things fall out for free:

- **A claim can be checked.** Every finding in a space knows which highlights it rests on,
  and every highlight lands on the exact sentence it came from. Writing the space up
  produces a cited memo, and the citations work for a reader who has never installed Kona.
- **A space can be unfinished.** Two open questions is a reason to come back next week.
  That is the difference between something a team uses and something a team filled in once.

A space with no question is simply a shelf, a prompt library, the onboarding set. Same
object, so there is only one thing to explain.

## 3. Who buys

| | Who | Why they care | Buyer |
|---|---|---|---|
| **ICP 1** | 50-500 person tech companies that have rolled out AI seats | No visibility into what those seats produce; the same problem gets solved five times | CTO / Head of Engineering / Head of Ops |
| **ICP 2** | Consultancies and research shops, law, strategy, equity research, and academics writing a thesis or literature review | Citation to an exact source span *is* the work product, and most of the sources are not AI output at all | Practice lead / principal investigator |
| **ICP 3** | Regulated organisations with an AI policy | Need an evidence trail of which AI output was actually relied on for a decision | Compliance / AI governance lead |

ICP 1 is the self-serve wedge. ICP 2 pays the most per seat. ICP 3 is what makes the
audit-log work worth building.

## 4. Use cases, in the order customers reach for them

1. **A prompt and pattern library that curates itself.** The prompts and outputs people
   kept, tagged, searchable, with the chat they came from.
2. **Onboarding.** A new hire reads the team's actual reasoning instead of the wiki page
   nobody updated.
3. **Research with citations.** A space is written up as a memo where every claim carries
   the highlights it rests on, each landing on the exact sentence. For a consultancy that
   *is* the deliverable; for everyone else it is the difference between a conclusion and
   an assertion.
4. **AI governance.** An append-only record of which AI outputs were relied on, by whom,
   when, the thing an internal AI policy asks for and nobody can currently produce.
5. **Market and competitive intel.** A standing space per competitor or segment, filled
   by whoever happened to be reading, with the disagreements marked rather than averaged
   away.

## 5. Tiers

The line is **how far it reaches**, and it falls in two places. Free is one device:
everything Kona does, on the one you read on, forever. **Pro** is your devices, the same
library on all of them. **Team** is other people in it.

That is a change from how this was first written, which said nothing would ever move out
of Free. Two things have: sync, and sharing a space with somebody. Sync through a folder is
built and is in Free until there is a Pro; sharing a space is not built. Both are where the
line falls when the paid tiers exist rather than a gate closed now. Saying so is the point, a free tier that quietly
turns out to be the whole product leaves nothing to sell, and a paid tier announced after
people are relying on it is worse.

| | Free | Pro | Team | Enterprise |
|---|---|---|---|---|
| **Price** | $0 forever | $30 / year or $3 / mo | not set | from $25 / user / mo, annual, 50-seat min |
| **Reaches** | one device | your devices | your people | your organisation |
| Unlimited highlights, notes, tags | yes | yes | yes | yes |
| Whichever one device you read on, extension, phone or desktop | yes | yes | yes | yes |
| All exports (Markdown, backup file) | yes | yes | yes | yes |
| Local-only, no account | yes |, |, |, |
| Spaces: question, evidence, decision | yes | yes | yes | yes |
| Write-ups with every claim cited | yes | yes | yes | yes |
| Hybrid search, meaning learned from your own library | yes | yes | yes | yes |
| Every surface at once, on one library | | yes | yes | yes |
| Sync across your own devices, through a folder you already have | | yes | yes | yes |
| The desktop app keeping that folder in step with its window shut | | yes | yes | yes |
| The same pass by hand, where there is no folder picker | | yes | yes | yes |
| Sync with nothing to arrange, and where a folder cannot reach | | yes | yes | yes |
| Meaning from a model rather than your own corpus | | yes | yes | yes |
| Hand a space over as a file, and take it back | | | yes | yes |
| Discussion on a highlight, merged on the way back | | | yes | yes |
| Who found what and who concluded what | | | yes | yes |
| Contributions signed with a key, checked on the way in | | | yes | yes |
| Choose which spaces a shared folder carries | | | yes | yes |
| Search across everyone's highlights | | | yes | yes |
| A space that updates as people type, not as a sync client catches up | | | yes | yes |
| Replies as they are written, not when the file arrives | | | yes | yes |
| Per-person read and write, revocable | | | yes | yes |
| Names an organisation vouches for, and can revoke | | | yes | yes |
| Slack / Notion / Obsidian sync | | | yes | yes |
| Admin console, seat management | | | yes | yes |
| SSO (SAML / OIDC), SCIM provisioning | | | | yes |
| Audit log + export, retention, legal hold | | | | yes |
| Dedicated search index, inside the residency region | | | | yes |
| Data residency (US / EU), DPA, SLA | | | | yes |
| Self-host / VPC deployment | | | | yes |

Annual billing at two months free. Non-profits and students free on Team.

## 6. Billing architecture

Self-serve (Pro and Team) runs entirely on **Stripe**, so we build as little of this as
possible.

**Checkout and management**

- **Stripe Checkout**, hosted. Card details never touch our servers, which keeps us in
  PCI **SAQ-A** scope, the lightest there is, and the answer to the first question on
  every security questionnaire.
- **Stripe Billing** per-seat subscriptions; subscription `quantity` tracks active seats
  and Stripe handles proration on seat changes.
- **Stripe Customer Portal** for cards, invoices, plan changes and cancellation. No
  billing UI to build or maintain.
- **Stripe Tax** for VAT, GST and US sales tax.

**Entitlements, the part worth getting right**

The extension never talks to Stripe. It fetches a short-lived signed **entitlement token**
and caches it:

```
Stripe --webhook--> billing service --writes--> entitlements table
                                                (tenant, plan, seats,
                                                 status, period_end)
                                                        |
extension --GET /entitlement--> API --signs--> JWT (24h, asymmetric key)
          <---------------------------------------------+
```

- Webhooks consumed: `checkout.session.completed`,
  `customer.subscription.created|updated|deleted`, `invoice.paid`,
  `invoice.payment_failed`.
- Signature verified on every call; handling is **idempotent on event id**, because Stripe
  retries. A nightly reconciliation treats Stripe as the source of truth.
- The 24-hour token means a Stripe or API outage never locks a paying user out of their
  own highlights.
- Failed payment: 14-day grace, then the shared layer goes read-only. **We never delete
  anyone's data for non-payment**, the local copy is theirs regardless.

**Seats**

- Self-serve: an admin adds or removes members; we update subscription `quantity`.
- Enterprise: **SCIM** provisioning is the source of truth for seat count, reconciled to
  the contract annually rather than metered monthly.

**Enterprise invoicing**

- Annual contract, **Stripe Invoicing** with ACH or wire, PO number on the invoice,
  net-30/60. No credit card.
- Procurement will ask for: W-9, DPA, sub-processor list, security questionnaire, SOC 2
  report, certificate of insurance. Have all of them on one page before the first call.

**One geography note.** YC standardises on a Delaware C-corp, which means billing in USD
through Stripe US, the simple path. If domestic INR billing is ever needed, that is
Razorpay or Stripe India under the RBI e-mandate rules, and it should stay off the
critical path until a customer actually requires it.

## 7. Security posture

What a 200-person company's security review will ask, and the answer we want to have:

- **In transit and at rest.** TLS 1.2+ everywhere; AES-256 at rest with per-tenant key
  separation.
- **Client-side encryption for private highlights.** Highlights a user has not shared are
  encrypted with a key the server never holds, so we cannot read them. This is a real
  differentiator and the only version consistent with what the free tier promises. The
  honest trade-off: it breaks server-side search over private highlights, so that search
  runs on the client or against an encrypted index. Shared spaces are
  server-readable by necessity.
- **Search is hybrid, not keyword.** Lexical retrieval over the words actually written,
  a second retrieval over what those words mean, and the two rankings fused with
  reciprocal rank fusion. Keyword alone misses the passage that says the thing in other
  words; meaning alone drifts off what was typed. Fusing them keeps an exact match at the
  top and still surfaces the one that shares no vocabulary with the query, which is the
  difference between a real search and Ctrl-F.

  The free tier already does this, with no server and no model: it measures which words
  keep arriving together in that person's own highlights and widens a query along those
  pairs (`src/core/retrieve.ts`). That is a genuine second ranking, and its limit is
  genuine too; it can only relate words the person has actually seen together, and a
  library under eight highlights teaches it nothing, so below that it claims nothing.

  What the server buys is the half that cannot be measured locally: an embedding of each
  highlight, which knows that two words mean the same thing whether or not this person
  has ever kept them side by side. Each tenant gets its own index inside its residency
  region, and private highlights are indexed on the client, for the reason in the bullet
  above.
- **Least privilege at the browser.** Unchanged from today: Kona can only see the three
  chat sites plus whatever sites the user switches on, and any of them can be switched
  off again.
- **Audit log.** Append-only, exportable, covering highlight creation, sharing,
  membership and admin actions.
- **Compliance path.** SOC 2 Type II (start the observation window early; it is the long
  pole), GDPR with a signed DPA and published sub-processors, EU data residency, an annual
  third-party penetration test, a published vulnerability disclosure policy. ISO 27001
  only when a deal requires it.

## 8. Licensing: all rights reserved, 2026-11-02

**There is no licence.** The `LICENSE` file has been removed and Kona is
© 2026 Aniket Pandey, all rights reserved. No permission to use, copy, modify or
distribute it is granted to anybody, and `package.json` says `UNLICENSED`. The
repository stays public so the code can be read, which grants nothing further.

This replaces two earlier positions in quick succession, BSL with a wide commercial
grant, then BSL with a grant narrowed to one person on one device. The reason for ending
up here is that we are not taking contributions, so the main thing a licence was buying
no longer applies.

What it costs, written down so it is not rediscovered:

1. **Nobody may build it, including to try it.** BSL's non-production allowance was what
   kept evaluating Kona inside a company legal, and it is gone. The landing page still
   tells people to clone and run three commands, and four of its five platforms have no
   other way in. Either the page moves to distributing builds, or the invitation is
   withdrawn; it cannot stay as it is.
2. **Distributing a build is itself a grant.** A download button needs terms saying what
   the person may do with what they downloaded, however short. All rights reserved and a
   public download contradict each other, and nothing resolves that until there is a
   download.
3. **Releases up to 1.1.0 remain AGPL-3.0-or-later.** A licence already granted cannot be
   withdrawn, not by narrowing a grant, and not by deleting a file. Anyone holding
   1.1.0 keeps every AGPL right in it, including running it across a company for ever and
   redistributing it. That is now permanent and is the one thing here no future decision
   undoes. 1.1.0 predates sync, folder-shared spaces and the desktop app, which is the
   only reason it is small.
4. **No Change Date any more.** BSL would have converted to AGPL in 2030 whether we liked
   it or not. Nothing converts now; it stays closed until somebody decides otherwise.
5. **Something will be needed before anyone else is paid to work on it**, and before an
   enterprise security review that asks what terms the software is under, "none" is an
   answer that fails that review. That is a lawyer's job rather than an edit to this file.

## 9. Build order

Phase 0 is done and is all the YC application needs. Nothing from phase 1 on exists.

| Phase | What | Rough effort |
|---|---|---|
| **0, done** | This document, and the working demo in `team/`: free view, pricing, checkout, shared workspace, spaces with findings and cited write-ups, seats, admin and audit log. No server, no billing code, no real payment. | done |
| **1, private beta** | Accounts, tenants, shared spaces. Stripe Checkout + Portal, webhooks, entitlement tokens. Postgres and an API, TLS, encryption at rest. | 4-6 weeks |
| **2, Team GA** | Spaces with findings, open questions and generated write-ups. Permissions, comments, Slack/Notion sync, admin console, seat management, audit log v1. | 6-10 weeks |
| **3, Enterprise** | SAML/OIDC SSO, SCIM, audit log export, retention and legal hold, EU residency, SOC 2 observation window open, pen test, VDP, DPA. | 3-6 months |
| **4, on demand** | Self-host / VPC deployment, for the minority who require it. | as sold |

## 10. How big this gets

Bottom-up, from the only public anchor worth citing: OpenAI reported roughly **5 million
paying business users** across ChatGPT Business and Enterprise in August 2025, up from
3 million two months earlier. Microsoft 365 Copilot, Gemini for Workspace and Claude for
Work sit alongside it, and every one of those seats has the same problem.

Taking a deliberately conservative **20M paid enterprise AI-assistant seats by 2027**, at
the $14/seat/month this was first written with ($168/seat/year). Team has no price now, so
read these as the arithmetic rather than the forecast:

| Share of seats | Seats | ARR |
|---|---|---|
| 0.1% | 20,000 | $3.4M |
| 1% | 200,000 | $33.6M |
| 5% | 1,000,000 | $168M |

Enterprise seats at $25+ and the ICP 2 consultancies, who will pay more per seat than
anyone, sit on top of that. These are estimates built from one dated public figure, not
forecasts, the number that matters in the next three months is the first ten paying
teams, not this table.
