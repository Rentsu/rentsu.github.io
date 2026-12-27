# rentsu.github.io

[Live portfolio](https://rentsu.github.io/) · [Poetry archive](https://rentsu.github.io/poetry/)

## Editing the site

- Edit the bio and homepage copy in [content/profile.json](content/profile.json).
- Edit each poem in [content/poetry](content/poetry/). Keep the notice, a single
  `# Title` line, and plain-text stanzas separated by blank lines. The first line
  becomes the homepage excerpt. The [index](content/poetry/index.json) sets the
  display order, anchor IDs and optional notes.
- Edit reusable HTML in [templates](templates/). Do not edit the generated
  `index.html` and `poetry/index.html` directly.

After editing, run the commands below and commit both generated pages with the
source changes. GitHub Pages serves the HTML directly; no client-side fetch is
needed for the bio or poems.

```sh
python3 scripts/render-content.py
python3 scripts/render-content.py --check
```

Run the regression tests with Node.js 22+ and Python 3 with `lxml` installed:

```sh
node --test tests/*.mjs tests/*.js
python3 -m unittest discover -s tests
```

## License

The [MIT License](LICENSE) covers Rentsu's original reusable code, including
HTML templates, CSS, JavaScript, build scripts, tests and technical documentation.

The [profile and poetry](content/NOTICE.txt), [personal photos](content/photos/NOTICE.txt)
and [branding](assets/branding/NOTICE.txt) are excluded. All rights reserved for
Rentsu's original personal and creative content, including excerpts and copies in
the generated HTML. Third-party materials and separately licensed projects keep
their own terms.
