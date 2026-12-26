# Reading

- Book covers, one per book, named after it (`the-hobbit.png`: lowercase, words joined by
  hyphens; the placeholder `book-*.png` files go as real covers replace them). 32 × 48 pixel
  art exported at 1×, with no title text. The page shows them at 4× on desktop and 3× on
  phones. Point a book's `data-cover` at its file.
- `snail.png`: the shelf snail, two 18 × 12 frames side by side (36 × 12), facing right, on a
  transparent background. Shown at 3×; the page mirrors it when it walks left.

Spine colours are not stored here: the page picks a different one for every book from a small
base palette, unless a book sets `data-colour="#rrggbb"`.
