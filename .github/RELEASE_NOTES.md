Kona is an extension for highlighting a passage anywhere you read, and finding
it again on the exact words. It runs on ordinary pages and inside AI chats.

**Kona arrives able to read no site you visit.** You allow one at a time, from
the toolbar, while you are standing on the page you want to keep something
from. That includes ChatGPT, Claude and Gemini: they are not built in and are
not special. The one address it can reach from the start is Kona's own library
page, which is how the library there shows what you kept. A browser store
names it as you install; loading the folder by hand, as below, shows nothing.

### Installing

The attached files carry the version in their names, so this release's are
`kona-1.8.0-chrome.zip` and so on; a later release attaches its own.

Chrome, Edge and Brave: download the `-chrome` zip, unzip it, then
`chrome://extensions`, turn on developer mode, and **Load unpacked** on the
unzipped folder. Firefox: the `-firefox` zip, loaded as a temporary add-on
from `about:debugging`. **Firefox forgets a temporary add-on, and everything
you kept with it, when it closes**, so that is for a look and not for keeping
things in. The `-sources` zip beside it is what add-on review asks for and
nobody installing needs. Safari: the `-safari` zip holds the
extension's resources and still needs the Xcode wrap, which is described in
`apple/README.md`.

Your library lives on the web at
<https://aniketpandey05.github.io/kona/app/>, and on a free account nothing
leaves the device it was marked on.

### Updating

**Unzip the new version over the old one, in the same folder**, press the
reload arrow on Kona's card at `chrome://extensions`, then reload the tabs you
are reading in. Until a tab is reloaded the old Kona is still on it.

Chrome knows an unpacked extension by the folder it is in, so one loaded from
a new folder is a second Kona with an empty library. If that has happened, the
first one still has everything. Have only one of them switched on at a time,
because the library cannot show two:

1. At `chrome://extensions`, switch the new one off. Open the library, and
   download a backup from Settings.
2. Switch the old one off and the new one on. Reload the library, and read the
   backup in from Settings.
3. Once you have seen your highlights there, remove the old one.

### New in 1.8.0

**A page can no longer open Kona's panel, or press anything in it.** This is
the reason to update. The panel was drawn somewhere a script on the page could
reach, and it did what a script pressed. So on a site you had allowed,
anything running there, an advert included, could have opened it, read what
you had kept in your spaces from other sites, and deleted highlights. It is
closed to the page now, and only a press that came from you counts. We know of
nobody having done it.

**What a page can still find out.** While you have the panel open, a script on
that page can search for the words showing in it, so if you open a space
there, that includes passages and notes from other sites. At any time it can
find the name of the space you are filing into, and which of its own words you
marked. And one that was listening to the keyboard before Kona started can
notice what you type into a note. On a page you would not trust with that,
read your spaces and write the private notes in the library instead.

**ChatGPT and Gemini, as they are built now.** Both have been changing their
pages, and in the new ones Kona found no messages and offered no bar. It reads
the old layouts and the new, and where it can find no messages in a chat that
should have some, it says so in place of going quiet. In Claude, a shared
conversation and a project can be marked now as well. All of this was checked
on pages we built by hand to the same shape, and not on a live account, so if
a chat gives you trouble, *Something not working? Tell us* is in the popup.

**The first thing you kept on a chat site is there after a reload.** It used
to be filed as if the chat were an ordinary page, and then looked for where
chats are kept. Ones already filed wrongly are moved.

**A highlight in the library opens at the words.** Where Kona is installed it
takes you there itself, and waits for a page that draws itself late. Where it
is not, the link carries words your browser can find, worked out from the page
as you mark. On the long articles we tried, links made the old way missed
about half the time. One made before this version, with words that turn up in
several places, may open its page and stop there, where it used to open at the
wrong copy of them.

**A passage in a page that was edited is found more often**, and where the
paragraph it came from is gone, Kona is slower to settle for one that only
looks like it.

**The Markdown export links each passage**, not only each page, where the
passage has words a browser can find.

**A backup can be read back in, and a folder can be kept in step.** Both were
working on a library that belongs to the web page, which is empty wherever
Kona is installed, and both said they had worked. They use the one you see.
A backup carries your pictures and your own pens too.

**A folder asks what it may carry** before anything is written to it:
everything you keep, or only the spaces you tick. A file in it that cannot be
read is left alone and reported, and never written over. A space you delete
goes from your other computers using the folder too, unless one of them
changed it since. In a folder you share with somebody, it goes from yours
only.

**On Android, words you share into Kona stay on the phone.** They used to be
part of the address the app asked its web host for, so the host was sent them.
Open the app once, before you share anything else, to pick this up.

**The keyboard reaches all of it.** Escape closes the panel from inside it,
and a highlight in the panel can be opened, changed and deleted without a
mouse. When something closes, the keyboard goes back to where it was.

**On a narrow window the panel gets out of the way** when you go to a
passage, and the bar wraps instead of running off the edge. A small scroll no
longer takes the bar away: it goes when the words you selected do.

**Right-click, Highlight with Kona, works while Kona is switched off.** The
passage is kept, and painted when you switch it back on.

**The popup says why, where Kona cannot run**: on an extension store's pages,
and in the browser's own PDF viewer, where a right-click keeps the words.

**Chrome 105 is the oldest that can run it.** Kona has always needed it to
draw anything. Now an older one says so rather than installing a Kona that
does nothing.

**Words across two replies, and in a report beside a chat**, can be kept.

**A highlight whose words have gone no longer slows a page down.** Kona used
to search the whole page for it again every time the page changed. Three of
them, on a long page with a ticking clock, took about a quarter of its time.
They take about 5% now, where the same page with none lost takes 3%.

### New in 1.7.0

**A run of paragraphs, one click at a time.** Alt-click a paragraph, then
Alt-click another while the bar is still up, and the highlight reaches from
the first through the second. Another click moves that far end again, up the
page or down it. It is the same single passage a drag down the page would
have taken, so it is found again the same way.

**The run lasts as long as the bar does.** A plain click, Escape, a scroll,
or marking the passage ends it, and the next Alt-click starts a new one.
Nothing is remembered that is not on screen.

**The welcome page's passage is two paragraphs**, so the run is something you
can try there rather than only read about.

### New in 1.6.0

**Hold Alt and click a paragraph to take the whole of it.** One click instead
of a drag across four lines, and it works on a list item, a heading, a quote
or a code block just as well. Everything after the click is what it always
was: the same bar, the same pens, the same note.

**The passage that gets kept is exactly the paragraph.** A triple-click,
which is what you had to use before, ends its selection past the end of the
paragraph and takes the blank space after it along too. Nothing you look at
was ever any the worse for it; what it costs is a passage that is harder to
find again on a copy of the page whose markup is laid out differently.

**Nothing has gone.** Dragging works, triple-click works, and Alt-click is a
faster way to the same thing rather than the only way to it.

**The bar answers a tap immediately on a phone**, on pages that had not set
themselves up for phones, where it used to wait a third of a second first.

**Less movement if you have asked your system for less movement.** The
surfaces Kona draws over what you are reading now honour that setting, which
Kona's own pages already did.

### Changed in 1.5.0
**The account row is gone.** At the foot of the library sidebar sat a circle
with your initials, the words *Your name and backups*, and a menu behind
them. Kona has never had anywhere to sign in, so the menu opened by saying
so: *Nothing to sign in to. An account would only be for keeping your devices
in step, and that sync is not built yet.* A control that needs a sentence
explaining it is not what it looks like is the wrong control.

**Settings and What's new are rows in the sidebar**, under Pens, like every
other row there. **Saving a copy of everything** is in Settings, beside the
rest of what you keep, and so is the offer to install Kona or to get the
extension.

**Kona no longer keeps a name for you.** The name existed so that a space you
handed to somebody could record who gathered what. Handing a space to
somebody is part of Team, which is not built, so nothing ever read it. If you
had set one, it is simply no longer asked for.

**A sync that has stopped is still said**, in amber, directly under Settings.
Kona sends no notifications at all, so that line is the only way a folder
that stopped being written can reach you, and it has not moved far.

**Your backups still read.** A backup written by an earlier version carries a
name and a key; reading it now takes the highlights and the spaces and leaves
those behind. Nothing else about the file changed.

### Fixed in 1.4.9
**Two bars, on top of each other.** Select a passage you had already
highlighted, or click one and then drag a selection, and Kona drew the bar for
the highlight under the cursor and the bar for the new selection in the same
place, two pixels apart and overlapping for a third of their width: one
mangled control with **Note** on it twice and a **Delete** in the middle. The
selection is what you just did, so that is the bar you get, and the other one
closes.

**The popup shows the whole site name.** A long hostname ran through the right
edge of the card and off the end of a 320px window, legible as far as
`example.co` and then gone. That name is the one thing in the popup you are
being asked to allow, so it is the last thing that may be cut off; the card
grows by a line instead.

**Library, in the popup, is a way out rather than a third switch.** It was a
box of the same width, fill, border and corner as the two switches above it,
and the line saying what is behind it sat centred underneath while the other
two hints sat left. It is a quiet row now, with its own line inside it.

**The panel's highlights come before its offer of a space.** "Put highlights
in a space" was a bordered button the full width of the panel, directly above
the list, although the rule drawing it has said *only the quiet way to make
one* since it was written. Same words, same place, no box.

**A tag you have not typed yet looks like a tag.** On a highlight with no
tags, the note card showed the words *Add a tag…* with nothing around them.

### Fixed in 1.4.8

**The library reads as a list of passages again.** Where a highlight came from
and when had drifted into a narrow column beside the words, where it wrapped
to anywhere between two and four lines depending on how long the site's name
was, and **Archive** and **Delete** wrapped with it. That line sits under the
passage now, in line with the first word, as one line, with the two controls
at its right-hand end.

**Site and When were drawn by your browser rather than by Kona**, so they were
a different height and a different shape from the colours on their left and
**Select** on their right. All four match now.

**A note is marked by its edge**, not by a fill that was a shade off the paper
and gave it the rounded corner of a disabled text box.

**A space is one object**, with its ordering arrows and **Delete** inside it,
rather than loose in the gap underneath it.

**On a phone, that line wraps rather than cutting itself short.** On a
highlight whose page has changed, the words saying so were the part being cut.

### Fixed in 1.4.7

**The popup and the welcome page follow your choice now.** 1.4.1 said they
did. They did not: the popup read a setting that nothing in the extension
could write, so it was always absent and always resolved to *match the
system*, and the welcome page never read it at all. Both followed your
operating system whatever you had chosen, and there was no way to tell from
the outside that the setting was not reaching them.

**The switch that sets it is in the popup**, one click, beside the name. It is
a separate choice from the library's, because the library is a web page and no
extension can read a web page's storage. Settings says which is which rather
than leaving you to work out why the two disagree.

### Fixed in 1.4.6

**One click changes the light.** Light and dark were two of three chips under
Appearance in Settings, so switching meant opening Settings, finding the row,
picking the chip and coming back. There is a sun or a moon at the end of the
library header now, and it is the whole of it. **Match the system** stays in
Settings, because that one is a preference about preferences; and while it is
chosen, the switch still shows what is actually on screen and still changes it
in one press.

**Nothing to filter, no filters.** An empty library was showing *Colour, Site,
When* and *Select* directly above the sentence saying nothing is kept yet.
They appear once there is something to show, and stay while a filter is on
even if it matches nothing, so a search that empties the list keeps its own
way out.

### Fixed in 1.4.5

**Note keeps the colour you have been using.** Note has to make the highlight
before it can open a note on it, so it picks a pen for you, and it picked
whichever sat first in your case. Nine highlights in blue were followed by a
yellow one the moment you had something to say about one.

**And the colour is in the note card**, so you can change it while you write
rather than closing the note, tapping the highlight and starting again.

### Fixed in 1.4.4

**The panel opens from the mark.** It was anchored to the top of the window
while the mark that opens it sits at the bottom, so one click threw it to the
opposite corner. It grows upward from where you clicked now, on the same inset.

**A passage that ran across a line break** is kept as one line. It used to be
stored with the page's own indentation inside it, which looked fine on screen,
because HTML collapses it, and came out of a Markdown export as a code block.

**No row of tabs with one tab in it**, on a page where no space is set.

### Fixed in 1.4.3

**Escape closes what you are in.** Nearest first: the note you are writing,
then the bar, then the panel. One press at a time, so it never takes two
things away at once. Before this the panel could only be closed with its ×,
and while a bar was up Escape did nothing at all, which left states a
keyboard could not get out of.

**Every button shows where your keyboard is**, the colours in the bar
included. They had no focus style of their own and were leaving it to
whatever ring the browser happened to draw.

### Fixed in 1.4.2

**A deletion stays deleted.** If your library is kept in a folder you sync,
deleting a highlight on one machine used to leave the other machine free to
hand it back, because an absence looks exactly like something that machine
has not been told about yet. It is a fact with a time on it now, and the same
rule settles the awkward case: delete on one machine and edit on another, and
whichever happened later is what you keep.

### Fixed in 1.4.1

**Dark actually works.** Choosing Dark, or leaving Kona to match your system,
now changes the library, the popup and the welcome page. Before this the
choice was saved and nothing read it, so the chip lit and the paper stayed
cream. The panel you open inside a page stays dark over any article, as it
always has.

**Two tabs of your library agree with each other.** A name, a new space or a
deletion in one shows up in the other without reloading it.

**Spaces is a row in the sidebar** rather than a heading above one, so there
is an obvious way back to all of them, which is also where a new one is made.

### In 1.4.0

Every decision in the design documents that does not need a server is now
built.

**Pens.** Mix your own colour, with a hue and an opacity you pick. Changing
the case never repaints what you already marked, so a colour you retire is
still in your library and still something you can filter by.

**Pictures.** Right-click a chart and keep it. Kona stores its own copy, so
opening your library never fetches anything from the site it came from.

**PDFs.** Right-click a passage in the browser's own viewer and keep it.
Nothing of Kona can run in there, so there is no mark drawn and no way back
to the exact words, and Kona says so rather than pretending.

**A page that changed under a highlight** says so in the library as well as
on the page, so you can see what has gone without visiting each one.

**On a phone** the bar sits at the foot of the screen, where your thumb is
and where the phone's own menu over selected text can never reach it.

**Spaces** can hold a page you have not read yet, be ordered by hand, carry
their own labels, and be deleted. **Delete** is in the library now: one can be
undone, several at once ask first. **Tags** you add are listed and filter the
library.

**Turning Kona off.** Selecting text is not a request to highlight it, so
`Esc` takes the bar away and leaves your selection where it was. For longer
than a moment there is a switch in the popup: off means no bar and nothing
painted, on every site. Nothing is deleted, and your highlights come back the
moment you turn it on.

Still not here, and needing a server rather than more work: an account, sync
between devices, and shared spaces.
