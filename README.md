# Onshape Wrapped

Your year in Onshape, as a page you can tap through: hours, edits, streaks, your signature feature, your top documents with pictures of your real parts, and a CAD personality. At the end you get a card to save and share.

![Five slides from the sample year: the cover, the top document, edits by month, the signature feature and the CAD personality](docs/preview.png)

The pictures above come from made-up data.

## Try it with sample data

You need [Node.js](https://nodejs.org) 20 or newer. No Onshape key is needed for this one.

```
npx github:parthkgupta11-hue/onshape-wrapped --demo
```

Open the HTML file it makes in any browser.

## Make your own

1. In Onshape, open **My account > Developer** and create an API key. It only needs permission to read your documents and your profile.
2. Run the tool, and paste the two halves of the key when it asks. They stay hidden as you type.

```
npx github:parthkgupta11-hue/onshape-wrapped
```

You can also set `ONSHAPE_ACCESS_KEY` and `ONSHAPE_SECRET_KEY` instead of typing them.

| Option | What it does |
| --- | --- |
| `--year 2025` | Wrap a different year |
| `--out my-year.html` | Choose where the page is saved |
| `--budget 800` | Allow more API calls (the default is 400) |
| `--base https://yourcompany.onshape.com` | Use a company Onshape address |

## API calls

Onshape limits API calls per year: [2,500 on Free, Standard and student plans](https://onshape-public.github.io/docs/auth/limits/) at the time of writing, and some school plans share that number across the whole class. So this tool:

- stops at 400 calls unless you raise `--budget`;
- saves answers in `~/.onshape-wrapped/cache`, so a second run costs only a few calls;
- reads a little of every document first, so a small budget still covers your whole year.

If some busy documents were only partly read, run it again and it picks up where it stopped. One year with 82 documents and about 14,000 edits took roughly 500 calls.

## Privacy

- The tool only reads. It never changes anything in Onshape.
- Your key goes to Onshape and nowhere else, and it is never saved.
- The page is one file on your computer. It loads two fonts from Google Fonts and sends nothing.
- Teammates show up only as a count. Their names, document names and pictures are left out.
- **Your own document names and pictures are in the page**, so look through it before you share the file. The cache folder also holds your edit history, including teammates' names. Delete it whenever you like.

## How the numbers work

- **Edits** are entries in each document's history that carry your name. Automatic updates and changes made by scripts through the API's assembly insert are left out.
- **Hours** are an estimate. Gaps between edits count as work if they are 15 minutes or shorter.
- **Signature feature** is the one you added most, not counting sketches, extrudes, planes and mates.
- Only the main workspace of each document is read, so work on other branches is missing.

## Work on it

```
npm run demo
npm test
```

There are no dependencies. `src/collect.mjs` reads from Onshape, `src/stats.mjs` does the counting, and `src/template.html` is the page.

A fan project. Not affiliated with Onshape, PTC or Spotify. MIT license.
