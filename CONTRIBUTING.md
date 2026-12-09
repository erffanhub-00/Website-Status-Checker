# Contributing

Keep the site dependency-free and update both `README.md` and `README_fa.md` when behavior changes.

Before opening a pull request, run:

```bash
python3 -m json.tool sites.json > /dev/null
node --check assets/js/app.js
node --test tests/*.test.js
```
