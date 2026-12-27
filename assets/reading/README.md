# Reading

- Book covers, one per book, named after it (`the-hobbit.png`: lowercase, words joined by
  hyphens, no accents). 32 × 48 pixel
  art exported at 1×, with no title text. The page shows them at 4× on desktop and 3× on
  phones. Point a book's `data-cover` at its file.
- `snail.png`: the shelf snail, two 18 × 12 frames side by side (36 × 12), facing right, on a
  transparent background. Shown at 3×; the page mirrors it when it walks left.

Spine colours are not stored here: each book sets `data-colour="#rrggbb"`, or gets an automatic
one, different for every book.

To add a book, start a new one or update your page, run `python3 tools/add-book.py`: it copies
the cover here under the book's name, reads the spine colour from the cover's spine strip (its
left three columns) and writes the book's line in `index.html`.
