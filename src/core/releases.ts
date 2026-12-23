/**
 * What changed, shipped with the build.
 *
 * Decision 4, and it is decision 6 that forces it. **Free sends nothing
 * anywhere**: no account, no server. Fetching a changelog would mean every
 * Free install contacting us, which reveals that somebody has Kona and when
 * they opened it, for the sake of a list of features. An extension updates
 * anyway, so the notes arrive with the update they describe, and they are
 * automatically right for the version actually running rather than for the
 * newest one that exists.
 *
 * So: no network, nothing to log. *Coming* is the only part that wants to be
 * fresher than this, and it waits for the next update like everything else.
 */
export interface Release {
  version: string;
  /** Written for somebody who uses Kona, not somebody who writes it. */
  notes: string[];
}

export const RELEASES: readonly Release[] = [
  {
    version: '1.8.0',
    notes: [
      'A page you are reading can no longer open the panel or press anything in it. Until now a script on a site you had allowed could have done both, and read what was there, your other spaces included. This is the reason to update.',
      'While you have the panel open, a page can still search for the words showing in it. It can find the name of the space you are filing into and which of its own words you marked, and some pages can notice what you type into a note. For anything private, use the library.',
      'ChatGPT and Gemini have been changing how their pages are built, and Kona could not see the messages in the new ones. It is built to read both now, and says so if it cannot. We checked that on pages made to the same shape, not on a live account, so tell us if a chat gives you trouble.',
      'The first thing you kept on a chat site used to be missing after a reload. It had been filed in the wrong place. New ones are filed properly and old ones are moved back where they belong.',
      'Clicking a highlight in the library takes you to the words through Kona where it is installed, and it waits for a page or a chat that draws itself late. The link for everywhere else is worked out while you mark, from the page itself.',
      'Reading a backup in, and keeping a folder in step, were both working on a different library from the one on screen, and it was empty. They work on yours now.',
      'A backup carries your pictures and your own pens as well as your highlights and spaces.',
      'A folder is asked about before anything is written to it: everything you keep, or only the spaces you tick.',
      'A space you delete goes from your other computers that use the same folder. In a folder shared with somebody else, it goes from yours only.',
      'On Android, words you share into Kona stay on the phone. They used to be part of the address asked of the web host. Open the app once before you share again.',
      'The Markdown export links each passage, not only each page.',
      'Escape closes the panel from inside it, and a highlight in it can be opened, changed and deleted from the keyboard.',
      'You can keep words that run from one reply into the next, and words in a report beside a chat.',
    ],
  },
  {
    version: '1.7.0',
    notes: [
      'Alt-click a second paragraph while the bar is up and the highlight reaches from the first one through it. Another click moves that end again, up the page or down it.',
      'A plain click, Escape, a scroll, or marking the passage ends the run, so the next Alt-click starts a new one.',
      'The passage on the welcome page is two paragraphs now, so the run is something you can try there rather than only read about.',
    ],
  },
  {
    version: '1.6.0',
    notes: [
      'Hold Alt and click a paragraph to take the whole of it, instead of dragging across it. Works on a list item, a heading or a quote too.',
      'A paragraph taken that way is stored as exactly the paragraph, with none of the blank space a triple-click keeps after it.',
      'The bar answers a tap straight away on a page that had not set itself up for phones, rather than a third of a second later.',
      'Kona stops fading things in and out for anybody whose system asks for less movement.',
    ],
  },
  {
    version: '1.5.0',
    notes: [
      'The account row is gone from the library. There has never been anywhere to sign in, and a row with your initials in a circle said otherwise every time you looked at it.',
      "Settings and What's new are rows in the sidebar now, under Pens, instead of behind that row.",
      'Saving a copy of everything is in Settings, where the rest of what you keep already was.',
      'Kona no longer keeps a name for you. Nothing asked for one and nothing could use it.',
      'A sync that has stopped is still said, in amber, under Settings.',
    ],
  },
  {
    version: '1.4.9',
    notes: [
      'Selecting a passage you had already highlighted drew two bars on top of each other, 2px apart, with Note on screen twice and a Delete between them. One bar now, the one for what you have just selected.',
      'The popup shows the whole site name. A long one ran through the edge of the card and off the end of the window, which is the one name in there you are being asked to allow.',
      'Library in the popup is a way out rather than a third switch: it was a box the same size, shape and colour as the two above it.',
      'The panel offers a space in a line of small text instead of a button the width of the panel, so the highlights you opened it for come first.',
      'A tag you have not typed yet looks like the tags you have, rather than like a label with nothing to type into.',
    ],
  },
  {
    version: '1.4.8',
    notes: [
      'The library is tidier to read down. Where a highlight came from and when now sits on one line under the passage, in line with the words, instead of in a narrow column beside them where it wrapped to as many as four.',
      'Archive and Delete sit at the end of that line rather than wherever the length of the site left room.',
      'Site and When look like the things next to them: they were drawn by the browser rather than by Kona.',
      'A note is marked by its edge now, not by a fill that was barely a shade off the paper.',
      'A space is one object, with its ordering and Delete inside it instead of floating underneath.',
    ],
  },
  {
    version: '1.4.7',
    notes: [
      'The popup and the welcome page follow a light or dark choice at last. 1.4.1 said they did; the popup was reading a setting that nothing could write, and the welcome page was not reading it at all, so both followed your system whatever you had picked.',
      'The switch that writes it is in the popup, one click, beside the name. It is separate from the library’s, because a web page’s storage is not something an extension can read, and Settings says so now.',
    ],
  },
  {
    version: '1.4.6',
    notes: [
      'Light and dark are one click, from the library header, instead of two through Settings. Match the system stays in Settings, where a preference about preferences belongs.',
      'An empty library no longer shows a row of filters above the sentence saying there is nothing to filter.',
    ],
  },
  {
    version: '1.4.5',
    notes: [
      'Note keeps the colour you have been using. It always made the highlight in whichever pen sat first in your case, so nine blue highlights were followed by a yellow one the moment you had something to say.',
      'And the colour is in the note card, so you can change it while you write rather than closing the note and starting again.',
    ],
  },
  {
    version: '1.4.4',
    notes: [
      'The panel opens upward from the mark you clicked, instead of jumping to the opposite corner of the window.',
      'A passage that ran across a line break in the page is kept as one line. It was stored with the page’s own indentation in it, which a Markdown export turned into a code block.',
      'On a page with no space set, the panel no longer draws a row of tabs with only one tab in it.',
    ],
  },
  {
    version: '1.4.3',
    notes: [
      'Escape closes whatever you are in, nearest first: the note you are writing, then the bar, then the panel. One press at a time, so it never takes away two things at once.',
      'Every button Kona draws now shows where your keyboard is, the colours in the bar included. They were leaving that to whatever ring your browser happened to draw.',
    ],
  },
  {
    version: '1.4.2',
    notes: [
      'A highlight you delete stays deleted when your library is kept in a folder you sync. It used to come back from the other machine, because a deletion looked exactly like something that machine had not been told about yet.',
    ],
  },
  {
    version: '1.4.1',
    notes: [
      'Dark actually works. Choosing Dark, or leaving Kona to match your system, now changes the library, the popup and the welcome page. Before this the choice was saved and nothing read it. The panel you open in a page stays dark over any article, as it always has.',
      'Two tabs of your library agree with each other. A name, a new space or a deletion in one shows up in the other without reloading it.',
      'Spaces is a row in the sidebar rather than a heading above one, so there is an obvious way back to all of them, which is also where a new one is made.',
    ],
  },
  {
    version: '1.4.0',
    notes: [
      'Pens: mix your own colour, with a hue and an opacity you choose. Changing the case never repaints what you already marked, and a colour you retire stays in your library and stays something you can filter by.',
      'Keep a picture, not just a passage. Kona stores its own copy, so opening your library never fetches anything from the site it came from.',
      'Keep a passage out of a PDF, by right-clicking it. Nothing of Kona can run in the browser’s PDF viewer, so there is no mark drawn and no landing, and it says so.',
      'A highlight whose page has changed says so in the library as well as on the page, so you can see what has gone without visiting each one.',
      'On a phone the bar sits at the foot of the screen, where your thumb is and where the phone’s own menu over selected text can never reach it.',
      'Spaces can hold a page you have not read yet, be put in the order you want, carry their own labels, and be deleted.',
      'Delete, in the library. A single one can be undone; several at once asks first.',
      'Tags you add are listed in the library and filter it.',
      'Turn Kona off. Press Escape and the bar goes away for that selection, or switch Kona off in the popup and it stops offering on every site at once. Nothing is deleted either way, and your highlights come straight back.',
    ],
  },
  {
    version: '1.3.0',
    notes: [
      'The panel, the bar and your notes are rebuilt: one set of colours and type across the whole of Kona, instead of each screen deciding its own.',
      'Spaces can be set from the panel. While a space is active the panel says so, in words, and a highlight that does not belong there comes back out in one tap.',
      'Kona now installs asking for nothing at all. No site is read until you allow it, including the AI chats.',
      'The library moved to the web, so there is one library rather than two that could disagree.',
      'Search moved there with it. A page’s highlights are already in front of you; everything else belongs where you can see all of it.',
      'Archiving: a highlight put out of the way of the list, still searchable, still painted on its page.',
      'Highlights stay readable on a dark page, which they did not before.',
    ],
  },
  {
    version: '1.1.0',
    notes: [
      'Highlights survive a page that has been edited since you marked it, and Kona says so plainly when a passage can no longer be found.',
      'Links land on the exact words, with no extension needed at the other end.',
    ],
  },
  {
    version: '1.0.0',
    notes: ['Highlight a passage anywhere you read, and find it again.'],
  },
];

/**
 * What is next, said without a date.
 *
 * A roadmap with dates on it is a promise made by somebody who does not know
 * yet. These are in the order they are likely to arrive, and that is all the
 * commitment they carry.
 */
export const COMING: readonly string[] = [
  'Your library on every device, kept in step, with the server unable to read a word of it.',
  'An account, which is what that sync attaches to and is needed for nothing else.',
  'Shared spaces, for deciding something with other people.',
  'Kona on iPhone and iPad, as one install that gives both the extension and the library.',
];
