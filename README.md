<p align="center"><img src="public/favicon.svg" width="96" alt="ForeBough"></p>

# ForeBough

ForeBough builds your family tree one question at a time. Pick how many generations to go back, then answer simple questions about your family: who your parents are, who they married, their brothers and sisters, their children. The tree draws itself as you answer, with you at the bottom.

**Every branch has a root. Own your heritage.**

## How it works

- Choose how far back to go, from your parents up to your 5x great-grandparents, and whether to also cover the brothers and sisters of your oldest generation.
- Answer one question at a time. Brothers, sisters and children are added with Yes, No and "Add another", never by counting.
- Children take their father's surname by default, and married women show their husband's surname after their own. Both can be changed.
- Couples who separated, new partners and half-siblings all have a place in the tree.
- Skip anything you do not know yet. Skipped questions come back in a second round once the whole tree is built, followed by birthdays.
- Click anyone in the tree to edit their name, nickname, man or woman, birth date and date of death.
- A bar under the tree shows how much of the whole tree is filled in.

The tree is saved in your own browser. Nothing is stored on a server.

## Coming next

A family crest, faint pictures of the places your family lived, and a print-ready poster and PDF in several sizes.

## Run it

ForeBough is a static page in `public/` behind a small Cloudflare Worker in `src/index.js` that asks for a password.

```
npx wrangler deploy                              # live on forebough.antreaskouloumis.com
npx wrangler secret put UNLOCK_CODE              # a password, OPEN for everyone, or CLOSED
npx wrangler delete forebough                    # take it offline
```

To try it locally, serve `public/` with any static server, for example `npx serve public`.

## License

All rights reserved. Made by [Antreas Kouloumis](https://www.antreaskouloumis.com).
